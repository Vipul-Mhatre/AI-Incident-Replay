import { z } from 'zod';
import {
  Event,
  Metric,
  Deployment,
  ConfigChange,
  Incident,
  RootCauseAnalysis,
  EvidenceItem,
  CausalLink,
  AlternativeHypothesis,
  RecommendedAction,
} from '../types';
import { correlateIncident, buildCausalChain, CorrelationResult } from './correlation';
import { complete, AIUnavailableError } from './aiProvider';
import { SYSTEM_PROMPT, buildUserPrompt } from './prompt';

const AnalysisSchema = z.object({
  rootCause: z.string().min(20).max(2000),
  confidence: z.number().min(0).max(100),
  severity: z.enum(['critical', 'high', 'medium', 'low']),
  impact: z.string().min(5).max(1000),
  evidence: z
    .array(
      z.object({
        eventId: z.string(),
        description: z.string().min(5).max(500),
        strength: z.number().min(0).max(100),
        type: z.enum(['temporal', 'causal', 'dependency', 'anomaly', 'change']),
      })
    )
    .min(1),
  causalChain: z.array(
    z.object({
      fromEventId: z.string(),
      toEventId: z.string(),
      relationship: z.enum(['direct', 'indirect', 'contributing']),
      confidence: z.number().min(0).max(100),
      explanation: z.string().min(5).max(500),
    })
  ),
  alternativeHypotheses: z.array(
    z.object({
      hypothesis: z.string().min(5).max(500),
      confidence: z.number().min(0).max(100),
      reasonRejected: z.string().min(5).max(500),
    })
  ),
  recommendedActions: z
    .array(
      z.object({
        action: z.string().min(5).max(300),
        priority: z.enum(['immediate', 'high', 'medium', 'low']),
        risk: z.enum(['low', 'medium', 'high']),
        reason: z.string().min(5).max(500),
        automated: z.boolean().optional().default(false),
      })
    )
    .min(1),
  missingInformation: z.array(z.string().max(300)).default([]),
});

export type ValidatedAnalysis = z.infer<typeof AnalysisSchema>;

/** Phrases that assert causation as settled fact. Softened before display. */
const OVERCONFIDENT_PATTERNS: Array<[RegExp, string]> = [
  [/\bcaused the (outage|incident|failure)\b/gi, 'is the most likely cause of the $1'],
  [/\bthis (definitely|certainly|clearly) \b/gi, 'this most likely '],
  [/\bwas caused by\b/gi, 'was most likely caused by'],
  [/\bproves\b/gi, 'strongly indicates'],
];

function softenClaims(text: string): string {
  let out = text;
  for (const [pattern, replacement] of OVERCONFIDENT_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

function stripFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.substring(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

/**
 * Guard against hallucinated event IDs. Anything the model invented is dropped
 * rather than shown to an engineer during an incident.
 */
function pruneUnknownEvents(analysis: ValidatedAnalysis, validIds: Set<string>): ValidatedAnalysis {
  return {
    ...analysis,
    evidence: analysis.evidence.filter((e) => validIds.has(e.eventId)),
    causalChain: analysis.causalChain.filter(
      (c) => validIds.has(c.fromEventId) && validIds.has(c.toEventId)
    ),
  };
}

export interface AnalysisInput {
  incident: Incident;
  events: Event[];
  metrics: Metric[];
  deployments: Deployment[];
  configChanges: ConfigChange[];
  serviceNames: Record<string, string>;
}

export interface AnalysisOutput extends Omit<RootCauseAnalysis, 'id' | 'incidentId'> {
  degraded: boolean;
  degradedReason?: string;
}

/**
 * Deterministic analysis. Runs when no AI provider is configured or every
 * provider fails. Produces a genuinely useful result from the correlation
 * engine alone, so the product never shows an empty state during an incident.
 */
export function deterministicAnalysis(
  input: AnalysisInput,
  correlation: CorrelationResult | null,
  reason: string
): AnalysisOutput {
  const { incident, events, metrics, serviceNames } = input;
  const svc = (id: string) => serviceNames[id] ?? id;

  if (!correlation || correlation.ranked.length === 0) {
    return {
      rootCause:
        'Insufficient correlated signal to propose a root cause. The incident window contains no events that precede the observed failure with a plausible causal relationship.',
      confidence: 0,
      severity: incident.severity,
      impact: incident.impact ?? 'Impact could not be quantified from the available telemetry.',
      evidence: [],
      causalChain: [],
      alternativeHypotheses: [],
      recommendedActions: [
        {
          action: 'Widen the incident window and re-run analysis',
          priority: 'high',
          risk: 'low',
          reason: 'The causal trigger may fall outside the current correlation window.',
          automated: false,
        },
      ],
      missingInformation: ['Events preceding the incident window', 'Baseline metrics for the affected service'],
      analyzedAt: new Date(),
      model: 'deterministic-correlation-v1',
      degraded: true,
      degradedReason: reason,
    };
  }

  const top = correlation.ranked[0];
  const primary = correlation.rootCauseCandidate ?? correlation.strongestChange ?? top.event;
  const primaryScore =
    correlation.ranked.find((r) => r.event.id === primary.id)?.score ?? top.score;
  const chain = buildCausalChain(events, metrics, serviceNames);

  const deltaSeconds = Math.round(
    (correlation.target.timestamp.getTime() - primary.timestamp.getTime()) / 1000
  );

  const isChange = correlation.changesBeforeFailure.some((e) => e.id === primary.id);

  // Be explicit about the nature of the finding. Without a recorded change, the
  // honest conclusion is "this is where the cascade begins", not "this caused it".
  const rootCause = isChange
    ? `The most likely root cause is: ${primary.message} on ${svc(primary.serviceId)}. ` +
      `It occurred ${deltaSeconds}s before the observed failure (${correlation.target.message}) ` +
      `and scores ${primaryScore}/100 on combined temporal, causal, dependency and anomaly evidence.`
    : `No configuration or deployment change was recorded before this incident, so it does not ` +
      `appear to be change-induced. The earliest anomaly in the causal cascade is: ${primary.message} ` +
      `on ${svc(primary.serviceId)}, ${deltaSeconds}s before the observed failure ` +
      `(${correlation.target.message}). This is the most likely origin of the failure, but without ` +
      `a recorded change the underlying trigger remains unconfirmed.`;

  const evidence: EvidenceItem[] = correlation.ranked.slice(0, 5).map((r) => {
    const f = r.factors;
    const dominant = (Object.entries(f).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'temporal') as EvidenceItem['type'];
    const offset = Math.round(
      (correlation.target.timestamp.getTime() - r.event.timestamp.getTime()) / 1000
    );
    return {
      eventId: r.event.id,
      description: `${r.event.message} — ${offset}s before the failure on ${svc(r.event.serviceId)}.`,
      strength: r.score,
      type: dominant,
    };
  });

  const causalChain: CausalLink[] = chain.map((link) => ({
    fromEventId: link.from.id,
    toEventId: link.to.id,
    relationship: link.confidence >= 60 ? 'direct' : 'contributing',
    confidence: link.confidence,
    explanation: `${link.from.type} plausibly precipitates ${link.to.type} based on the observed ${Math.round(
      (link.to.timestamp.getTime() - link.from.timestamp.getTime()) / 1000
    )}s interval and service topology.`,
  }));

  const alternativeHypotheses: AlternativeHypothesis[] = correlation.ranked
    .slice(1, 3)
    .map((r) => ({
      hypothesis: r.event.message,
      confidence: r.score,
      reasonRejected: `Scores ${top.score - r.score} points lower than the leading hypothesis on combined evidence.`,
    }));

  const recommendedActions: RecommendedAction[] = [];
  if (primary.type.startsWith('deployment') || primary.type === 'rollback') {
    recommendedActions.push({
      action: `Prepare a rollback of ${svc(primary.serviceId)} to the previous version`,
      priority: 'immediate',
      risk: 'low',
      reason: 'The deployment is the earliest change preceding the failure.',
      automated: false,
    });
  }
  if (primary.type === 'env_var_changed' || primary.type === 'config_updated' || primary.type === 'secret_changed') {
    recommendedActions.push({
      action: `Restore the previous value of ${String(primary.metadata?.key ?? 'the changed configuration key')}`,
      priority: 'immediate',
      risk: 'low',
      reason: 'The configuration change is the earliest divergence from the known-good state.',
      automated: false,
    });
  }
  recommendedActions.push({
    action: `Monitor ${svc(incident.serviceId)} error rate and latency for 5 minutes after remediation`,
    priority: 'medium',
    risk: 'low',
    reason: 'Confirms the failure signature clears rather than merely pausing.',
    automated: false,
  });

  const confidence = Math.min(top.score, 75);

  return {
    rootCause,
    confidence,
    severity: incident.severity,
    impact: incident.impact ?? `Observed failure: ${correlation.target.message}`,
    evidence,
    causalChain,
    alternativeHypotheses,
    recommendedActions,
    missingInformation: [
      'LLM reasoning unavailable — this analysis is derived from the deterministic correlation engine only.',
      ...(isChange
        ? []
        : [
            'No deployment or configuration change was recorded in the incident window. Confirm whether an unmonitored change occurred.',
            'Upstream traffic source and query plan history would help distinguish organic load from a regression.',
          ]),
    ],
    analyzedAt: new Date(),
    model: 'deterministic-correlation-v1',
    degraded: true,
    degradedReason: reason,
  };
}

/**
 * Full analysis pipeline. Rendered diagram: docs/analysis-pipeline.mmd
 *
 * ```mermaid
 * flowchart TD
 *     load["Load incident context"] --> corr["Correlation engine
 *                                             temporal · causal · dependency
 *                                             anomaly · change"]
 *     corr -->|"ranked evidence only"| invoke{"Call LLM
 *                                              provider chain"}
 *     invoke -->|"success"| valid{"Schema valid?"}
 *     invoke -->|"all fail"| det["Deterministic analysis
 *                                confidence capped at 75%"]
 *     valid -->|"no"| det
 *     valid -->|"yes"| prune["Prune hallucinated event IDs"]
 *     prune --> empty{"Evidence references
 *                      real events?"}
 *     empty -->|"no"| det
 *     empty -->|"yes"| soften["Soften overconfident language"]
 *     soften --> alt{"Confidence < 70%?"}
 *     alt -->|"yes"| force["Force ≥2 alternatives"]
 *     alt -->|"no"| safe["Force automated=false"]
 *     force --> safe
 *     det --> safe
 *     safe --> save[("Persist to PostgreSQL")]
 * ```
 *
 * Every path that can fail routes to the deterministic fallback rather than an
 * empty state — the product must never go blank during an incident.
 */
export async function analyzeIncident(input: AnalysisInput): Promise<AnalysisOutput> {
  const correlation = correlateIncident(input.events, input.metrics, input.serviceNames);
  const validIds = new Set(input.events.map((e) => e.id));

  let raw: { text: string; model: string };
  try {
    raw = await complete({
      system: SYSTEM_PROMPT,
      user: buildUserPrompt({ ...input, correlation }),
    });
  } catch (err) {
    const reason =
      err instanceof AIUnavailableError ? err.message : `Unexpected AI error: ${String(err)}`;
    return deterministicAnalysis(input, correlation, reason);
  }

  let parsed: ValidatedAnalysis;
  try {
    const json = JSON.parse(stripFences(raw.text));
    parsed = AnalysisSchema.parse(json);
  } catch (err) {
    const reason = `AI returned malformed output: ${err instanceof Error ? err.message : String(err)}`;
    return deterministicAnalysis(input, correlation, reason);
  }

  parsed = pruneUnknownEvents(parsed, validIds);

  if (parsed.evidence.length === 0) {
    return deterministicAnalysis(
      input,
      correlation,
      'AI produced no evidence referencing real events in this incident.'
    );
  }

  // Safety rule: low confidence must be accompanied by alternatives.
  let alternatives = parsed.alternativeHypotheses;
  if (parsed.confidence < 70 && alternatives.length < 2 && correlation) {
    const filler = correlation.ranked.slice(1, 3).map((r) => ({
      hypothesis: r.event.message,
      confidence: r.score,
      reasonRejected: 'Lower combined evidence score than the leading hypothesis.',
    }));
    alternatives = [...alternatives, ...filler].slice(0, 3);
  }

  return {
    rootCause: softenClaims(parsed.rootCause),
    confidence: Math.round(parsed.confidence),
    severity: parsed.severity,
    impact: softenClaims(parsed.impact),
    evidence: parsed.evidence,
    causalChain: parsed.causalChain,
    alternativeHypotheses: alternatives,
    // Enforce human approval regardless of what the model asked for.
    recommendedActions: parsed.recommendedActions.map((a) => ({ ...a, automated: false })),
    missingInformation: parsed.missingInformation,
    analyzedAt: new Date(),
    model: raw.model,
    degraded: false,
  };
}