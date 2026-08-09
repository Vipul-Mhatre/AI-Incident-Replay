import { describe, it, expect } from 'vitest';
import { deterministicAnalysis, AnalysisInput } from './analysis';
import { correlateIncident } from './correlation';
import type { Event, Incident } from '../types';

const SVC = { 'svc-payment': 'payment-api' };
const t0 = new Date('2026-01-01T14:02:11Z');
const at = (s: number) => new Date(t0.getTime() + s * 1000);

const incident: Incident = {
  id: 'inc-1',
  title: 'Payment API failure',
  serviceId: 'svc-payment',
  severity: 'critical',
  status: 'active',
  startedAt: t0,
  detectedAt: at(67),
  createdAt: t0,
  updatedAt: t0,
};

function ev(id: string, offset: number, type: Event['type'], severity: Event['severity']): Event {
  return {
    id,
    incidentId: 'inc-1',
    timestamp: at(offset),
    type,
    serviceId: 'svc-payment',
    severity,
    message: `${type} occurred`,
    source: 'test',
    metadata: type === 'env_var_changed' ? { key: 'DATABASE_URL' } : {},
  };
}

const events: Event[] = [
  ev('e0', 0, 'deployment_started', 'info'),
  ev('e1', 23, 'env_var_changed', 'medium'),
  ev('e2', 30, 'database_error', 'high'),
  ev('e3', 36, 'connection_spike', 'high'),
  ev('e4', 62, 'http_500_spike', 'critical'),
];

const input: AnalysisInput = {
  incident,
  events,
  metrics: [],
  deployments: [],
  configChanges: [],
  serviceNames: SVC,
};

describe('deterministic fallback analysis', () => {
  const correlation = correlateIncident(events, [], SVC);
  const result = deterministicAnalysis(input, correlation, 'no provider configured');

  it('never asserts causation as settled fact', () => {
    expect(result.rootCause).toMatch(/most likely/i);
    expect(result.rootCause).not.toMatch(/\bcaused the outage\b/i);
  });

  it('always produces at least one piece of evidence', () => {
    expect(result.evidence.length).toBeGreaterThan(0);
  });

  it('only references event IDs that actually exist', () => {
    const valid = new Set(events.map((e) => e.id));
    for (const e of result.evidence) {
      expect(valid.has(e.eventId)).toBe(true);
    }
    for (const link of result.causalChain) {
      expect(valid.has(link.fromEventId)).toBe(true);
      expect(valid.has(link.toEventId)).toBe(true);
    }
  });

  it('never marks a recommended action as automated', () => {
    expect(result.recommendedActions.length).toBeGreaterThan(0);
    for (const a of result.recommendedActions) {
      expect(a.automated).toBe(false);
    }
  });

  it('recommends restoring the changed configuration key', () => {
    const actions = result.recommendedActions.map((a) => a.action).join(' ');
    expect(actions).toMatch(/DATABASE_URL|previous value/i);
  });

  it('flags itself as degraded so the UI can disclose it', () => {
    expect(result.degraded).toBe(true);
    expect(result.degradedReason).toBe('no provider configured');
  });

  it('caps confidence below the level reserved for model-backed analysis', () => {
    expect(result.confidence).toBeLessThanOrEqual(75);
  });

  it('degrades safely when there is no correlated signal at all', () => {
    const empty = deterministicAnalysis(
      { ...input, events: [] },
      null,
      'no events'
    );
    expect(empty.confidence).toBe(0);
    expect(empty.rootCause).toMatch(/insufficient/i);
    expect(empty.recommendedActions.length).toBeGreaterThan(0);
  });
});