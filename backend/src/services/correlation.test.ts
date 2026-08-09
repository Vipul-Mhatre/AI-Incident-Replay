import { describe, it, expect } from 'vitest';
import { correlateIncident, buildCausalChain, findTerminalSymptom } from './correlation';
import type { Event, Metric } from '../types';

const SVC = {
  'svc-payment': 'payment-api',
  'svc-checkout': 'checkout-api',
  'svc-auth': 'authentication',
};

const t0 = new Date('2026-01-01T14:02:11Z');
const at = (s: number) => new Date(t0.getTime() + s * 1000);

function ev(
  id: string,
  offset: number,
  type: Event['type'],
  severity: Event['severity'],
  serviceId = 'svc-payment',
  metadata: Record<string, unknown> = {}
): Event {
  return {
    id,
    incidentId: 'inc-1',
    timestamp: at(offset),
    type,
    serviceId,
    severity,
    message: `${type} on ${SVC[serviceId as keyof typeof SVC]}`,
    source: 'test',
    metadata,
  };
}

/** The canonical DATABASE_URL scenario. */
const events: Event[] = [
  ev('e0', 0, 'deployment_started', 'info'),
  ev('e1', 23, 'env_var_changed', 'medium', 'svc-payment', { key: 'DATABASE_URL' }),
  ev('e2', 27, 'deployment_completed', 'info'),
  ev('e3', 30, 'database_error', 'high'),
  ev('e4', 36, 'connection_spike', 'high'),
  ev('e5', 51, 'connection_pool_saturation', 'critical'),
  ev('e6', 55, 'latency_increase', 'high'),
  ev('e7', 62, 'http_500_spike', 'critical'),
  ev('e8', 64, 'error_spike', 'high', 'svc-checkout'),
];

const metrics: Metric[] = [
  {
    id: 'm1',
    incidentId: 'inc-1',
    timestamp: at(36),
    metricName: 'db_connections',
    value: 183,
    baseline: 42,
    unit: 'count',
    serviceId: 'svc-payment',
  },
];

describe('correlation engine', () => {
  it('identifies the user-facing failure as the target symptom', () => {
    const target = findTerminalSymptom(events);
    expect(target).not.toBeNull();
    expect(['http_500_spike', 'error_spike']).toContain(target!.type);
  });

  it('ranks the configuration change as leading evidence', () => {
    const result = correlateIncident(events, metrics, SVC);
    expect(result).not.toBeNull();

    const topFive = result!.ranked.slice(0, 5).map((r) => r.event.id);
    expect(topFive).toContain('e1');

    // The change event must outrank the deployment_completed noise event.
    const rankOf = (id: string) => result!.ranked.findIndex((r) => r.event.id === id);
    expect(rankOf('e1')).toBeLessThan(rankOf('e2'));
  });

  it('never treats an effect that follows the failure as a cause', () => {
    const withLateEvent = [...events, ev('e9', 400, 'config_updated', 'medium')];
    const result = correlateIncident(withLateEvent, metrics, SVC);
    // e9 occurs long after the target symptom, so it must be filtered out entirely.
    expect(result!.ranked.find((r) => r.event.id === 'e9')).toBeUndefined();
  });

  it('scores change events above symptom events on the change axis', () => {
    const result = correlateIncident(events, metrics, SVC);
    const change = result!.ranked.find((r) => r.event.id === 'e1')!;
    const symptom = result!.ranked.find((r) => r.event.id === 'e6')!;
    expect(change.factors.change).toBeGreaterThan(symptom.factors.change);
  });

  it('boosts anomaly score when a metric deviates far from baseline', () => {
    const result = correlateIncident(events, metrics, SVC);
    const spike = result!.ranked.find((r) => r.event.id === 'e4')!;
    // 42 -> 183 is a relative deviation of (183-42)/42 = 3.36, which against the
    // 4x saturation point yields ~0.84 — well above the 0.7 'high severity' floor.
    expect(spike.factors.anomaly).toBeGreaterThan(0.8);

    // A modest deviation must score materially lower on the same axis.
    const mild = correlateIncident(
      events,
      [{ ...metrics[0], value: 50, baseline: 42 }],
      SVC
    )!.ranked.find((r) => r.event.id === 'e4')!;
    expect(mild.factors.anomaly).toBeLessThan(spike.factors.anomaly);
  });

  it('collects the changes that preceded the failure', () => {
    const result = correlateIncident(events, metrics, SVC);
    const types = result!.changesBeforeFailure.map((e) => e.type);
    expect(types).toContain('env_var_changed');
    expect(types).toContain('deployment_started');
  });

  it('builds a causal chain that terminates at the observed failure', () => {
    const chain = buildCausalChain(events, metrics, SVC);
    expect(chain.length).toBeGreaterThan(0);

    const last = chain[chain.length - 1];
    expect(['http_500_spike', 'error_spike']).toContain(last.to.type);

    // Every hop must move forward in time.
    for (const link of chain) {
      expect(link.from.timestamp.getTime()).toBeLessThanOrEqual(link.to.timestamp.getTime());
    }
  });

  it('returns null when there are no events', () => {
    expect(correlateIncident([], [], SVC)).toBeNull();
  });

  it('prefers a real change over a symptom as the root cause candidate', () => {
    const result = correlateIncident(events, metrics, SVC);
    expect(result!.rootCauseCandidate?.id).toBe('e1'); // env_var_changed
  });

  it('prefers the most specific change over a generic deployment marker', () => {
    const result = correlateIncident(events, metrics, SVC);
    const candidate = result!.rootCauseCandidate!;
    // "DATABASE_URL changed" is actionable; "deployment completed" is not.
    expect(candidate.type).toBe('env_var_changed');
    expect(candidate.metadata.key).toBe('DATABASE_URL');
  });

  it('falls back to the earliest non-symptom when nothing changed', () => {
    // A saturation incident with no deployment or config change at all.
    const noChange: Event[] = [
      ev('s0', 0, 'unusual_traffic', 'low'),
      ev('s1', 60, 'query_latency_spike', 'medium'),
      ev('s2', 120, 'connection_pool_saturation', 'medium'),
      ev('s3', 180, 'latency_increase', 'medium'),
      ev('s4', 220, 'request_failure', 'medium'),
      ev('s5', 240, 'error_spike', 'medium'),
    ];

    const result = correlateIncident(noChange, [], SVC);
    const candidate = result!.rootCauseCandidate!;

    // Must not blame a downstream symptom for the failure.
    expect(['request_failure', 'error_spike', 'latency_increase']).not.toContain(candidate.type);
    // Should surface the head of the cascade instead.
    expect(['unusual_traffic', 'query_latency_spike', 'connection_pool_saturation']).toContain(
      candidate.type
    );
  });

  it('scores a dependent service lower than the failing service itself', () => {
    const result = correlateIncident(events, metrics, SVC);
    const sameService = result!.ranked.find((r) => r.event.id === 'e5')!;
    const otherService = result!.ranked.find((r) => r.event.id === 'e8');
    if (otherService) {
      expect(sameService.factors.dependency).toBeGreaterThanOrEqual(
        otherService.factors.dependency
      );
    }
  });
});