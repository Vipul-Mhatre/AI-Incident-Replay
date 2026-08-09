import { query } from '../db/pool';
import { serviceNameMap } from './repository';

export type ScenarioKey = 'database_config' | 'memory_leak' | 'db_saturation';

interface ScenarioEvent {
  offset: number;
  type: string;
  service: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  message: string;
  source: string;
  metadata: Record<string, unknown>;
}

interface Scenario {
  key: ScenarioKey;
  label: string;
  description: string;
  title: string;
  service: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  durationSeconds: number;
  detectOffset: number;
  events: ScenarioEvent[];
  metrics: Array<{ offset: number; metric: string; value: number; baseline: number; unit: string; service: string }>;
  deployments: Array<{ offset: number; service: string; version: string; status: string }>;
  configChanges: Array<{ offset: number; service: string; key: string }>;
  blastRadius: unknown;
}

export const SCENARIOS: Scenario[] = [
  {
    key: 'database_config',
    label: 'Simulate Database Failure',
    description: 'A deployment rewrites DATABASE_URL and saturates the connection pool.',
    title: 'Payment API failure after configuration change',
    service: 'payment-api',
    severity: 'critical',
    durationSeconds: 0,
    detectOffset: 67,
    events: [
      { offset: 0, type: 'deployment_started', service: 'payment-api', severity: 'info', message: 'Deployment started: payment-api v1.9.0', source: 'zerops.deploy', metadata: { version: 'v1.9.0', triggeredBy: 'simulator' } },
      { offset: 23, type: 'env_var_changed', service: 'payment-api', severity: 'medium', message: 'Environment variable changed: DATABASE_URL', source: 'zerops.env', metadata: { key: 'DATABASE_URL', redacted: true } },
      { offset: 27, type: 'deployment_completed', service: 'payment-api', severity: 'info', message: 'Deployment completed: payment-api v1.9.0', source: 'zerops.deploy', metadata: { version: 'v1.9.0' } },
      { offset: 30, type: 'database_error', service: 'payment-api', severity: 'high', message: 'Database connection errors: "remaining connection slots are reserved"', source: 'app.logs', metadata: { errorSignature: 'PG_TOO_MANY_CONNECTIONS', count: 51 } },
      { offset: 36, type: 'connection_spike', service: 'payment-api', severity: 'high', message: 'Active database connections increased 44 -> 187 (4.3x)', source: 'postgres.metrics', metadata: { before: 44, after: 187, ratio: 4.25 } },
      { offset: 51, type: 'connection_pool_saturation', service: 'payment-api', severity: 'critical', message: 'Connection pool saturated at 100% capacity', source: 'postgres.metrics', metadata: { utilization: 100 } },
      { offset: 55, type: 'latency_increase', service: 'payment-api', severity: 'high', message: 'p95 latency increased 175ms -> 4100ms', source: 'app.metrics', metadata: { before: 175, after: 4100 } },
      { offset: 62, type: 'http_500_spike', service: 'payment-api', severity: 'critical', message: 'HTTP 500 rate increased 0.4% -> 29.6%', source: 'app.metrics', metadata: { before: 0.4, after: 29.6 } },
      { offset: 64, type: 'error_spike', service: 'checkout-api', severity: 'high', message: 'Downstream failures from payment-api: 17.1% error rate', source: 'app.metrics', metadata: { dependency: 'payment-api' } },
      { offset: 67, type: 'error_spike', service: 'payment-api', severity: 'critical', message: 'Incident detected: multi-signal anomaly window', source: 'detector', metadata: { signals: 5 } },
    ],
    metrics: [
      { offset: 0, metric: 'http_5xx_rate', value: 0.4, baseline: 0.4, unit: 'percent', service: 'payment-api' },
      { offset: 40, metric: 'http_5xx_rate', value: 8.9, baseline: 0.4, unit: 'percent', service: 'payment-api' },
      { offset: 62, metric: 'http_5xx_rate', value: 29.6, baseline: 0.4, unit: 'percent', service: 'payment-api' },
      { offset: 0, metric: 'db_connections', value: 44, baseline: 44, unit: 'count', service: 'payment-api' },
      { offset: 36, metric: 'db_connections', value: 187, baseline: 44, unit: 'count', service: 'payment-api' },
      { offset: 51, metric: 'db_connections', value: 190, baseline: 44, unit: 'count', service: 'payment-api' },
      { offset: 55, metric: 'latency_p95', value: 4100, baseline: 175, unit: 'ms', service: 'payment-api' },
      { offset: 40, metric: 'cpu_percent', value: 47, baseline: 45, unit: 'percent', service: 'payment-api' },
    ],
    deployments: [{ offset: 0, service: 'payment-api', version: 'v1.9.0', status: 'completed' }],
    configChanges: [{ offset: 23, service: 'payment-api', key: 'DATABASE_URL' }],
    blastRadius: {
      affectedServices: [
        { serviceName: 'payment-api', severity: 'critical', errorRate: 29.6 },
        { serviceName: 'checkout-api', severity: 'high', errorRate: 17.1 },
        { serviceName: 'frontend', severity: 'medium', errorRate: 5.8 },
        { serviceName: 'authentication', severity: 'low', errorRate: 0.3 },
      ],
      requestsAffectedPercent: 29.6,
      usersAffected: 7940,
      durationMinutes: 0,
      revenueRisk: 'high',
    },
  },
  {
    key: 'memory_leak',
    label: 'Simulate Memory Leak',
    description: 'A new build leaks heap until the container is OOM killed.',
    title: 'Orders worker OOM restarts after deployment',
    service: 'orders-worker',
    severity: 'high',
    durationSeconds: 0,
    detectOffset: 300,
    events: [
      { offset: 0, type: 'deployment_completed', service: 'orders-worker', severity: 'info', message: 'Deployment completed: orders-worker v2.4.0', source: 'zerops.deploy', metadata: { version: 'v2.4.0' } },
      { offset: 60, type: 'memory_increase', service: 'orders-worker', severity: 'low', message: 'Memory usage trending upward: 40% -> 58%', source: 'runtime.metrics', metadata: { before: 40, after: 58 } },
      { offset: 150, type: 'memory_increase', service: 'orders-worker', severity: 'medium', message: 'Memory usage 58% -> 84%, no plateau observed', source: 'runtime.metrics', metadata: { before: 58, after: 84 } },
      { offset: 210, type: 'latency_increase', service: 'orders-worker', severity: 'medium', message: 'GC pause frequency increased 5x, job latency p95 210ms -> 1750ms', source: 'runtime.metrics', metadata: { gcMultiplier: 5 } },
      { offset: 260, type: 'container_restart', service: 'orders-worker', severity: 'high', message: 'Container restarted: OOMKilled', source: 'zerops.runtime', metadata: { reason: 'OOMKilled' } },
      { offset: 285, type: 'error_spike', service: 'orders-worker', severity: 'high', message: 'Job failure rate increased 0.7% -> 11.4%', source: 'app.metrics', metadata: { before: 0.7, after: 11.4 } },
      { offset: 300, type: 'error_spike', service: 'orders-worker', severity: 'high', message: 'Incident detected: OOM restart with error spike', source: 'detector', metadata: { signals: 3 } },
    ],
    metrics: [
      { offset: 0, metric: 'memory_percent', value: 40, baseline: 40, unit: 'percent', service: 'orders-worker' },
      { offset: 60, metric: 'memory_percent', value: 58, baseline: 40, unit: 'percent', service: 'orders-worker' },
      { offset: 150, metric: 'memory_percent', value: 84, baseline: 40, unit: 'percent', service: 'orders-worker' },
      { offset: 260, metric: 'memory_percent', value: 99, baseline: 40, unit: 'percent', service: 'orders-worker' },
      { offset: 210, metric: 'latency_p95', value: 1750, baseline: 210, unit: 'ms', service: 'orders-worker' },
      { offset: 285, metric: 'error_rate', value: 11.4, baseline: 0.7, unit: 'percent', service: 'orders-worker' },
    ],
    deployments: [{ offset: 0, service: 'orders-worker', version: 'v2.4.0', status: 'completed' }],
    configChanges: [],
    blastRadius: {
      affectedServices: [
        { serviceName: 'orders-worker', severity: 'high', errorRate: 11.4 },
        { serviceName: 'checkout-api', severity: 'medium', errorRate: 2.8 },
      ],
      requestsAffectedPercent: 11.4,
      usersAffected: 1105,
      durationMinutes: 0,
      revenueRisk: 'medium',
    },
  },
  {
    key: 'db_saturation',
    label: 'Simulate Traffic Saturation',
    description: 'Traffic growth saturates the pool and cascades into timeouts.',
    title: 'Checkout timeouts under database saturation',
    service: 'checkout-api',
    severity: 'medium',
    durationSeconds: 0,
    detectOffset: 240,
    events: [
      { offset: 0, type: 'unusual_traffic', service: 'checkout-api', severity: 'low', message: 'Inbound traffic increased 2.6x above 7-day baseline', source: 'edge.metrics', metadata: { ratio: 2.6 } },
      { offset: 60, type: 'query_latency_spike', service: 'checkout-api', severity: 'medium', message: 'Slow query detected: cart_items join exceeded 940ms', source: 'postgres.metrics', metadata: { p95: 940 } },
      { offset: 120, type: 'connection_pool_saturation', service: 'checkout-api', severity: 'medium', message: 'Connection pool at 92% capacity', source: 'postgres.metrics', metadata: { utilization: 92 } },
      { offset: 180, type: 'latency_increase', service: 'checkout-api', severity: 'medium', message: 'API p95 latency 235ms -> 1680ms', source: 'app.metrics', metadata: { before: 235, after: 1680 } },
      { offset: 220, type: 'request_failure', service: 'checkout-api', severity: 'medium', message: 'Upstream timeouts increased to 8.1% of requests', source: 'app.metrics', metadata: { rate: 8.1 } },
      { offset: 240, type: 'error_spike', service: 'checkout-api', severity: 'medium', message: 'Incident detected: latency and timeout correlation', source: 'detector', metadata: { signals: 4 } },
    ],
    metrics: [
      { offset: 0, metric: 'request_rate', value: 2600, baseline: 1000, unit: 'rpm', service: 'checkout-api' },
      { offset: 60, metric: 'query_latency_p95', value: 940, baseline: 110, unit: 'ms', service: 'checkout-api' },
      { offset: 120, metric: 'db_connections', value: 92, baseline: 48, unit: 'count', service: 'checkout-api' },
      { offset: 180, metric: 'latency_p95', value: 1680, baseline: 235, unit: 'ms', service: 'checkout-api' },
      { offset: 220, metric: 'error_rate', value: 8.1, baseline: 0.5, unit: 'percent', service: 'checkout-api' },
    ],
    deployments: [],
    configChanges: [],
    blastRadius: {
      affectedServices: [
        { serviceName: 'checkout-api', severity: 'medium', errorRate: 8.1 },
        { serviceName: 'frontend', severity: 'low', errorRate: 2.1 },
      ],
      requestsAffectedPercent: 8.1,
      usersAffected: 680,
      durationMinutes: 0,
      revenueRisk: 'medium',
    },
  },
];

export function listScenarios() {
  return SCENARIOS.map((s) => ({ key: s.key, label: s.label, description: s.description }));
}

/**
 * Generates a fresh incident anchored to the current clock. The generated
 * incident flows through exactly the same correlation + AI pipeline as seeded
 * data — nothing about the analysis is pre-baked.
 */
export async function simulateIncident(key: ScenarioKey): Promise<{ incidentId: string; steps: string[] }> {
  const scenario = SCENARIOS.find((s) => s.key === key);
  if (!scenario) throw new Error(`Unknown scenario: ${key}`);

  const svc = await serviceNameMap();
  const byName = Object.fromEntries(Object.entries(svc).map(([id, name]) => [name, id]));

  const base = new Date(Date.now() - scenario.detectOffset * 1000);
  const at = (o: number) => new Date(base.getTime() + o * 1000);
  const steps: string[] = [];

  const incRes = await query<{ id: string }>(
    `INSERT INTO incidents (title, service_id, severity, status, started_at, detected_at, blast_radius)
     VALUES ($1,$2,$3,'active',$4,$5,$6) RETURNING id`,
    [
      `${scenario.title} (simulated)`,
      byName[scenario.service],
      scenario.severity,
      base,
      at(scenario.detectOffset),
      JSON.stringify(scenario.blastRadius),
    ]
  );
  const incidentId = incRes.rows[0].id;

  for (const e of scenario.events) {
    await query(
      `INSERT INTO events (incident_id, timestamp, type, service_id, severity, message, source, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [incidentId, at(e.offset), e.type, byName[e.service], e.severity, e.message, e.source, JSON.stringify(e.metadata)]
    );
  }
  steps.push(`${scenario.events.length} events ingested`);

  for (const m of scenario.metrics) {
    await query(
      `INSERT INTO metrics (incident_id, timestamp, metric_name, value, baseline, unit, service_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [incidentId, at(m.offset), m.metric, m.value, m.baseline, m.unit, byName[m.service]]
    );
  }
  steps.push(`${scenario.metrics.length} metric samples recorded`);

  for (const d of scenario.deployments) {
    await query(
      `INSERT INTO deployments (service_id, version, status, started_at, completed_at, environment, metadata)
       VALUES ($1,$2,$3,$4,$5,'production',$6)`,
      [byName[d.service], d.version, d.status, at(d.offset), at(d.offset + 27), JSON.stringify({ simulated: true })]
    );
  }
  if (scenario.deployments.length > 0) steps.push('Deployment event recorded');

  for (const c of scenario.configChanges) {
    await query(
      `INSERT INTO config_changes (service_id, key, previous_value, new_value, timestamp, source)
       VALUES ($1,$2,'••••••••','••••••••',$3,'zerops.env')`,
      [byName[c.service], c.key, at(c.offset)]
    );
  }
  if (scenario.configChanges.length > 0) steps.push('Configuration change recorded');

  steps.push('Incident detected');

  return { incidentId, steps };
}