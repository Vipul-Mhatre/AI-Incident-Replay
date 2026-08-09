import { Event, Metric, Deployment, ConfigChange, Incident } from '../types';
import { CorrelationResult } from './correlation';

export const SYSTEM_PROMPT = `You are an SRE incident investigator analyzing a production incident.

Your job is NOT merely to summarize events. Determine the most plausible causal chain.

Consider:
- temporal relationships (what happened immediately before the failure)
- configuration changes and deployments
- metric anomalies relative to baseline
- error signatures and what class of failure they indicate
- service dependency relationships
- blast radius
- alternative explanations

CRITICAL RULES:
1. Never state an uncertain conclusion as fact. Write "X is the most likely root cause", not "X caused the outage".
2. Every conclusion must be backed by evidence drawn from the supplied events. Never invent events, metrics or timestamps.
3. Correlation is not causation. If two things merely co-occur, say so.
4. If confidence is below 70, you MUST provide at least two alternative hypotheses.
5. Only reference event IDs that appear in the supplied data.
6. Never recommend an action that destroys data, rotates secrets automatically, or executes commands. Recommendations are human-approved suggestions only.
7. If key data is missing, list it in missingInformation rather than guessing.

You have been given a pre-computed correlation ranking produced by a deterministic
engine. Each candidate has an evidence score (0-100) and its component factors.
Treat this as strong prior signal, but you may disagree if the event semantics warrant it.

Respond with ONLY valid JSON matching this exact schema, no markdown fences:
{
  "rootCause": string,
  "confidence": number,
  "severity": "critical" | "high" | "medium" | "low",
  "impact": string,
  "evidence": [{ "eventId": string, "description": string, "strength": number, "type": "temporal"|"causal"|"dependency"|"anomaly"|"change" }],
  "causalChain": [{ "fromEventId": string, "toEventId": string, "relationship": "direct"|"indirect"|"contributing", "confidence": number, "explanation": string }],
  "alternativeHypotheses": [{ "hypothesis": string, "confidence": number, "reasonRejected": string }],
  "recommendedActions": [{ "action": string, "priority": "immediate"|"high"|"medium"|"low", "risk": "low"|"medium"|"high", "reason": string, "automated": false }],
  "missingInformation": [string]
}`;

function fmt(d: Date): string {
  return d.toISOString().replace('T', ' ').substring(0, 19) + 'Z';
}

function rel(d: Date, base: Date): string {
  const s = Math.round((d.getTime() - base.getTime()) / 1000);
  return `${s >= 0 ? '+' : ''}${s}s`;
}

export function buildUserPrompt(params: {
  incident: Incident;
  events: Event[];
  metrics: Metric[];
  deployments: Deployment[];
  configChanges: ConfigChange[];
  serviceNames: Record<string, string>;
  correlation: CorrelationResult | null;
}): string {
  const { incident, events, metrics, deployments, configChanges, serviceNames, correlation } = params;
  const base = incident.startedAt;
  const svc = (id: string) => serviceNames[id] ?? id;

  const lines: string[] = [];

  lines.push('## INCIDENT');
  lines.push(`id: ${incident.id}`);
  lines.push(`title: ${incident.title}`);
  lines.push(`primary service: ${svc(incident.serviceId)}`);
  lines.push(`window: ${fmt(incident.startedAt)} -> ${incident.resolvedAt ? fmt(incident.resolvedAt) : 'ongoing'}`);
  lines.push('');

  lines.push('## EVENTS (chronological, t0 = incident start)');
  for (const e of [...events].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())) {
    lines.push(
      `- [${e.id}] ${fmt(e.timestamp)} (${rel(e.timestamp, base)}) ` +
        `type=${e.type} service=${svc(e.serviceId)} severity=${e.severity} source=${e.source}`
    );
    lines.push(`    ${e.message}`);
    if (Object.keys(e.metadata ?? {}).length > 0) {
      lines.push(`    metadata: ${JSON.stringify(e.metadata)}`);
    }
  }
  lines.push('');

  if (metrics.length > 0) {
    lines.push('## METRICS (value vs baseline)');
    const grouped = new Map<string, Metric[]>();
    for (const m of metrics) {
      const key = `${svc(m.serviceId)}.${m.metricName}`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(m);
    }
    for (const [key, series] of grouped) {
      const pts = series
        .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
        .map((m) => `${rel(m.timestamp, base)}=${m.value}${m.unit}`)
        .join(' ');
      const baseline = series[0].baseline;
      lines.push(`- ${key} (baseline ${baseline}${series[0].unit}): ${pts}`);
    }
    lines.push('');
  }

  lines.push('## DEPLOYMENTS');
  if (deployments.length === 0) {
    lines.push('- none in window');
  } else {
    for (const d of deployments) {
      lines.push(`- ${svc(d.serviceId)} ${d.version} status=${d.status} at ${fmt(d.startedAt)} (${rel(d.startedAt, base)})`);
    }
  }
  lines.push('');

  lines.push('## CONFIGURATION CHANGES (values redacted by policy)');
  if (configChanges.length === 0) {
    lines.push('- none in window');
  } else {
    for (const c of configChanges) {
      lines.push(`- ${svc(c.serviceId)} key=${c.key} at ${fmt(c.timestamp)} (${rel(c.timestamp, base)}) source=${c.source}`);
    }
  }
  lines.push('');

  if (correlation) {
    lines.push('## DETERMINISTIC CORRELATION RANKING');
    lines.push(`observed failure to explain: [${correlation.target.id}] ${correlation.target.message}`);
    lines.push('');
    lines.push('candidates ranked by evidence score:');
    for (const r of correlation.ranked.slice(0, 10)) {
      const f = r.factors;
      lines.push(
        `- score=${r.score} [${r.event.id}] ${r.event.type} :: ${r.event.message}`
      );
      lines.push(
        `    factors: temporal=${f.temporal} causal=${f.causal} dependency=${f.dependency} anomaly=${f.anomaly} change=${f.change}`
      );
    }
    lines.push('');
    lines.push(
      `changes detected before failure: ${
        correlation.changesBeforeFailure.length === 0
          ? 'none'
          : correlation.changesBeforeFailure.map((e) => `${e.type}(${rel(e.timestamp, base)})`).join(', ')
      }`
    );
    lines.push('');
  }

  lines.push('Analyze this incident and return the JSON object described in your instructions.');

  return lines.join('\n');
}