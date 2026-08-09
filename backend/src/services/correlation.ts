import { Event, EventType, Metric, CorrelationScore } from '../types';

/**
 * Deterministic correlation engine.
 *
 * Runs BEFORE the LLM. Its job is to reduce a noisy event stream into a small,
 * ranked set of evidence so the model reasons over signal instead of noise.
 *
 * ```mermaid
 * flowchart LR
 *     ev["Every event"] --> t["temporal 0.30"]
 *     ev --> c["causal 0.25"]
 *     ev --> d["dependency 0.15"]
 *     ev --> a["anomaly 0.20"]
 *     ev --> ch["change 0.10"]
 *     t --> s["Weighted score 0-100"]
 *     c --> s
 *     d --> s
 *     a --> s
 *     ch --> s
 *     s --> f{"Occurs after
 *              the failure?"}
 *     f -->|"yes"| drop["Discarded — an effect
 *                        cannot precede its cause"]
 *     f -->|"no"| rank["Ranked candidates"]
 * ```
 *
 * Full diagram: docs/analysis-pipeline.mmd
 */

const WEIGHTS = {
  temporal: 0.3,
  causal: 0.25,
  dependency: 0.15,
  anomaly: 0.2,
  change: 0.1,
} as const;

/** Event types that represent an actual human/system-initiated change. */
const CHANGE_EVENTS: EventType[] = [
  'deployment_started',
  'deployment_completed',
  'deployment_failed',
  'rollback',
  'env_var_changed',
  'secret_changed',
  'config_updated',
  'permission_change',
  'scaling_event',
];

/** Event types that represent an observed symptom rather than a cause. */
const SYMPTOM_EVENTS: EventType[] = [
  'error_spike',
  'http_500_spike',
  'latency_increase',
  'request_failure',
  'query_latency_spike',
  'database_error',
  'auth_failures',
];

/**
 * How plausibly can an event of type A cause an event of type B?
 * Encodes SRE domain knowledge so the model is not asked to invent it.
 */
const CAUSAL_MATRIX: Partial<Record<EventType, Partial<Record<EventType, number>>>> = {
  env_var_changed: {
    database_error: 0.95,
    connection_spike: 0.9,
    connection_pool_saturation: 0.85,
    error_spike: 0.8,
    http_500_spike: 0.75,
    auth_failures: 0.7,
    latency_increase: 0.6,
  },
  secret_changed: {
    auth_failures: 0.95,
    database_error: 0.85,
    error_spike: 0.7,
    http_500_spike: 0.65,
  },
  config_updated: {
    connection_pool_saturation: 0.8,
    latency_increase: 0.65,
    error_spike: 0.6,
    memory_increase: 0.55,
  },
  deployment_started: {
    env_var_changed: 0.9,
    config_updated: 0.85,
    container_restart: 0.8,
    memory_increase: 0.6,
    error_spike: 0.6,
    latency_increase: 0.55,
  },
  deployment_completed: {
    memory_increase: 0.7,
    error_spike: 0.65,
    latency_increase: 0.6,
    cpu_increase: 0.55,
    database_error: 0.5,
  },
  connection_spike: {
    connection_pool_saturation: 0.95,
    query_latency_spike: 0.8,
    database_error: 0.8,
    latency_increase: 0.7,
  },
  connection_pool_saturation: {
    latency_increase: 0.9,
    request_failure: 0.85,
    http_500_spike: 0.8,
    error_spike: 0.75,
  },
  memory_increase: {
    container_restart: 0.9,
    latency_increase: 0.7,
    error_spike: 0.6,
  },
  cpu_increase: {
    latency_increase: 0.75,
    request_failure: 0.6,
  },
  container_restart: {
    error_spike: 0.8,
    request_failure: 0.75,
    http_500_spike: 0.7,
  },
  query_latency_spike: {
    latency_increase: 0.85,
    request_failure: 0.7,
    http_500_spike: 0.6,
    // Slow queries hold connections open for longer, draining the pool.
    connection_pool_saturation: 0.7,
  },
  database_error: {
    http_500_spike: 0.85,
    error_spike: 0.8,
    request_failure: 0.75,
  },
  latency_increase: {
    request_failure: 0.8,
    http_500_spike: 0.7,
  },
  unusual_traffic: {
    connection_spike: 0.7,
    query_latency_spike: 0.65,
    cpu_increase: 0.65,
    latency_increase: 0.6,
    connection_pool_saturation: 0.65,
    request_failure: 0.55,
  },
  scaling_event: {
    connection_spike: 0.6,
    latency_increase: 0.5,
  },
};

/** Static dependency graph. In a fuller build this comes from service discovery. */
const SERVICE_DEPENDENCIES: Record<string, string[]> = {
  'checkout-api': ['payment-api', 'authentication', 'orders-worker'],
  frontend: ['checkout-api', 'authentication', 'payment-api'],
  'payment-api': ['authentication'],
  'orders-worker': ['payment-api'],
  authentication: [],
};

export interface CorrelationOptions {
  /** Seconds. Events further apart than this score 0 on temporal proximity. */
  windowSeconds?: number;
}

/**
 * Temporal proximity: how close is the candidate cause to the observed failure?
 * Causes must PRECEDE effects — an event after the failure scores near zero.
 */
function temporalScore(candidate: Event, target: Event, windowSeconds: number): number {
  const deltaSeconds = (target.timestamp.getTime() - candidate.timestamp.getTime()) / 1000;

  // Effect cannot precede its cause. Allow 2s of clock skew.
  if (deltaSeconds < -2) return 0;
  if (deltaSeconds > windowSeconds) return 0;

  // Exponential decay: 0s -> 1.0, half-life at 25% of the window.
  const halfLife = windowSeconds * 0.25;
  return Math.exp(-Math.max(deltaSeconds, 0) / halfLife);
}

/** Causal relevance from the domain matrix. */
function causalScore(candidate: Event, target: Event): number {
  return CAUSAL_MATRIX[candidate.type]?.[target.type] ?? 0.05;
}

/** Does the failing service actually depend on the candidate's service? */
function dependencyScore(
  candidateService: string,
  targetService: string,
  depth = 0
): number {
  if (candidateService === targetService) return 1;
  if (depth > 2) return 0;

  const deps = SERVICE_DEPENDENCIES[targetService] ?? [];
  if (deps.includes(candidateService)) return 0.8 - depth * 0.2;

  for (const dep of deps) {
    const score = dependencyScore(candidateService, dep, depth + 1);
    if (score > 0) return score * 0.7;
  }
  return 0.1;
}

/** How far did the metric attached to this event deviate from baseline? */
function anomalyScore(event: Event, metrics: Metric[]): number {
  const severityFloor: Record<string, number> = {
    critical: 0.9,
    high: 0.7,
    medium: 0.45,
    low: 0.25,
    info: 0.1,
  };
  let score = severityFloor[event.severity] ?? 0.1;

  const nearby = metrics.filter(
    (m) => Math.abs(m.timestamp.getTime() - event.timestamp.getTime()) < 15_000
  );
  for (const m of nearby) {
    if (m.baseline === 0) continue;
    const ratio = Math.abs(m.value - m.baseline) / Math.abs(m.baseline);
    // 4x deviation saturates the score.
    score = Math.max(score, Math.min(ratio / 4, 1));
  }
  return Math.min(score, 1);
}

/** Did something actually change, or is this just another symptom? */
function changeScore(event: Event): number {
  if (CHANGE_EVENTS.includes(event.type)) return 1;
  if (SYMPTOM_EVENTS.includes(event.type)) return 0.15;
  return 0.4;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Score every event as a candidate cause for `target`.
 * Returns a ranked list, highest evidence first.
 */
export function scoreCandidates(
  events: Event[],
  target: Event,
  serviceNames: Record<string, string>,
  metrics: Metric[] = [],
  options: CorrelationOptions = {}
): CorrelationScore[] {
  const windowSeconds = options.windowSeconds ?? 600;
  const targetService = serviceNames[target.serviceId] ?? target.serviceId;

  return events
    .filter((e) => e.id !== target.id)
    .map((e) => {
      const candidateService = serviceNames[e.serviceId] ?? e.serviceId;
      const factors = {
        temporal: round(temporalScore(e, target, windowSeconds)),
        causal: round(causalScore(e, target)),
        dependency: round(dependencyScore(candidateService, targetService)),
        anomaly: round(anomalyScore(e, metrics)),
        change: round(changeScore(e)),
      };

      const weighted =
        factors.temporal * WEIGHTS.temporal +
        factors.causal * WEIGHTS.causal +
        factors.dependency * WEIGHTS.dependency +
        factors.anomaly * WEIGHTS.anomaly +
        factors.change * WEIGHTS.change;

      // A candidate with zero temporal proximity is not evidence at all.
      const score = factors.temporal === 0 ? 0 : Math.round(weighted * 100);

      return { eventId: e.id, score, factors };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
}

/**
 * Pick the event that best represents "the failure the user noticed".
 * Prefers the highest-severity user-facing symptom.
 */
export function findTerminalSymptom(events: Event[]): Event | null {
  const symptoms = events.filter((e) => SYMPTOM_EVENTS.includes(e.type));
  const pool = symptoms.length > 0 ? symptoms : events;
  if (pool.length === 0) return null;

  const rank: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
  return [...pool].sort((a, b) => {
    const r = (rank[b.severity] ?? 0) - (rank[a.severity] ?? 0);
    if (r !== 0) return r;
    return b.timestamp.getTime() - a.timestamp.getTime();
  })[0];
}

export interface CorrelationResult {
  target: Event;
  ranked: Array<{ event: Event; score: number; factors: CorrelationScore['factors'] }>;
  changesBeforeFailure: Event[];
  strongestChange: Event | null;
  /**
   * Best available explanation for the failure, chosen with a preference for
   * genuine causes over symptoms. See pickRootCauseCandidate.
   */
  rootCauseCandidate: Event | null;
}

/**
 * How specific and actionable is a given change event?
 *
 * "Deployment completed" tells an engineer almost nothing on its own, whereas
 * "DATABASE_URL changed" names the exact thing to revert. When several changes
 * cluster together we surface the most informative one.
 */
const CHANGE_SPECIFICITY: Partial<Record<EventType, number>> = {
  env_var_changed: 5,
  secret_changed: 5,
  config_updated: 4,
  permission_change: 4,
  rollback: 3,
  scaling_event: 3,
  deployment_started: 2,
  deployment_failed: 2,
  deployment_completed: 1,
};

/**
 * Choose the event most defensible as a root cause.
 *
 * Ranking alone is not enough: the highest-scoring candidate is often just the
 * symptom nearest in time to the failure (a timeout right before "incident
 * detected"). Naming that as the root cause is circular. So we prefer, in order:
 *
 *   1. the most specific explicit change (a named config key beats a deploy marker)
 *   2. the earliest non-symptom event in the strongest-scoring band — the origin
 *      of the cascade rather than its tail
 *   3. the top-ranked event, as a last resort
 */
export function pickRootCauseCandidate(
  ranked: Array<{ event: Event; score: number }>
): Event | null {
  if (ranked.length === 0) return null;

  const changes = ranked.filter((r) => CHANGE_EVENTS.includes(r.event.type));
  if (changes.length > 0) {
    const bestScore = changes[0].score;
    // Among comparably-scoring changes, prefer the most specific, then the earliest.
    const band = changes.filter((r) => r.score >= bestScore - 20);
    return [...band].sort((a, b) => {
      const spec =
        (CHANGE_SPECIFICITY[b.event.type] ?? 0) - (CHANGE_SPECIFICITY[a.event.type] ?? 0);
      if (spec !== 0) return spec;
      return a.event.timestamp.getTime() - b.event.timestamp.getTime();
    })[0].event;
  }

  const top = ranked[0].score;
  // Consider anything within 25 points of the leader to be in the same band.
  const band = ranked.filter((r) => r.score >= top - 25);

  const nonSymptoms = band.filter((r) => !SYMPTOM_EVENTS.includes(r.event.type));
  const pool = nonSymptoms.length > 0 ? nonSymptoms : band;

  // Earliest event in the band is the head of the cascade.
  return [...pool].sort(
    (a, b) => a.event.timestamp.getTime() - b.event.timestamp.getTime()
  )[0].event;
}

/**
 * Full correlation pass over an incident. This output is what gets handed to the LLM.
 */
export function correlateIncident(
  events: Event[],
  metrics: Metric[],
  serviceNames: Record<string, string>,
  options: CorrelationOptions = {}
): CorrelationResult | null {
  const sorted = [...events].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  const target = findTerminalSymptom(sorted);
  if (!target) return null;

  const scores = scoreCandidates(sorted, target, serviceNames, metrics, options);
  const byId = new Map(sorted.map((e) => [e.id, e]));

  const ranked = scores
    .map((s) => {
      const event = byId.get(s.eventId);
      return event ? { event, score: s.score, factors: s.factors } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const changesBeforeFailure = sorted.filter(
    (e) => CHANGE_EVENTS.includes(e.type) && e.timestamp.getTime() <= target.timestamp.getTime()
  );

  const strongestChange =
    ranked.find((r) => CHANGE_EVENTS.includes(r.event.type))?.event ?? null;

  const rootCauseCandidate = pickRootCauseCandidate(ranked);

  return { target, ranked, changesBeforeFailure, strongestChange, rootCauseCandidate };
}

/**
 * Build a causal chain by walking backwards from the symptom through the
 * highest-scoring plausible predecessor at each step.
 */
export function buildCausalChain(
  events: Event[],
  metrics: Metric[],
  serviceNames: Record<string, string>
): Array<{ from: Event; to: Event; confidence: number }> {
  const sorted = [...events].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  const target = findTerminalSymptom(sorted);
  if (!target) return [];

  const chain: Array<{ from: Event; to: Event; confidence: number }> = [];
  const visited = new Set<string>([target.id]);
  let current = target;

  for (let hop = 0; hop < 8; hop++) {
    const candidates = scoreCandidates(
      sorted.filter((e) => !visited.has(e.id)),
      current,
      serviceNames,
      metrics,
      { windowSeconds: 300 }
    );

    const best = candidates.find((c) => c.factors.causal >= 0.5);
    if (!best) break;

    const fromEvent = sorted.find((e) => e.id === best.eventId);
    if (!fromEvent) break;

    chain.unshift({ from: fromEvent, to: current, confidence: best.score });
    visited.add(fromEvent.id);
    current = fromEvent;
  }

  return chain;
}

export const __internal = { temporalScore, causalScore, dependencyScore, anomalyScore, changeScore };