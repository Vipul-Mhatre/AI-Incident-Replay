import { query, closePool } from './pool';
import { runMigrations } from './migrate';

type Sev = 'critical' | 'high' | 'medium' | 'low';

const SERVICES = [
  { name: 'payment-api', description: 'Handles payment authorization and capture' },
  { name: 'checkout-api', description: 'Cart and checkout orchestration' },
  { name: 'frontend', description: 'Customer facing web application' },
  { name: 'authentication', description: 'Identity, sessions and tokens' },
  { name: 'orders-worker', description: 'Async order processing worker' },
];

function at(base: Date, offsetSeconds: number): Date {
  return new Date(base.getTime() + offsetSeconds * 1000);
}

function hoursAgo(h: number): Date {
  const d = new Date();
  d.setMilliseconds(0);
  return new Date(d.getTime() - h * 3600 * 1000);
}

async function serviceIds(): Promise<Record<string, string>> {
  const res = await query<{ id: string; name: string }>('SELECT id, name FROM services');
  return Object.fromEntries(res.rows.map((r) => [r.name, r.id]));
}

interface SeedEvent {
  offset: number;
  type: string;
  service: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  message: string;
  source: string;
  metadata: Record<string, unknown>;
}

interface SeedMetric {
  offset: number;
  metric: string;
  value: number;
  baseline: number;
  unit: string;
  service: string;
}

interface SeedIncident {
  title: string;
  service: string;
  severity: Sev;
  status: 'active' | 'investigating' | 'resolved' | 'closed';
  startHoursAgo: number;
  durationSeconds: number;
  detectOffset: number;
  rootCause: string | null;
  confidence: number | null;
  impact: string | null;
  blastRadius: unknown;
  events: SeedEvent[];
  metrics: SeedMetric[];
  deployments: { offset: number; service: string; version: string; status: string; completeOffset?: number }[];
  configChanges: { offset: number; service: string; key: string }[];
  analysis: null | {
    rootCause: string;
    confidence: number;
    severity: Sev;
    impact: string;
    evidence: { eventIndex: number; description: string; strength: number; type: string }[];
    causalChain: { from: number; to: number; relationship: string; confidence: number; explanation: string }[];
    alternatives: { hypothesis: string; confidence: number; reasonRejected: string }[];
    actions: { action: string; priority: string; risk: string; reason: string; automated: boolean }[];
    missing: string[];
  };
}

const INCIDENTS: SeedIncident[] = [
  {
    title: 'Payment API failure after v1.8.2 deployment',
    service: 'payment-api',
    severity: 'critical',
    status: 'resolved',
    startHoursAgo: 4,
    durationSeconds: 572,
    detectOffset: 67,
    rootCause:
      'Deployment v1.8.2 rewrote DATABASE_URL to a pooler-less endpoint, causing the connection pool to open a new connection per request and saturate PostgreSQL.',
    confidence: 87,
    impact: '31% of payment API requests returned HTTP 500 for 9m 32s.',
    blastRadius: {
      affectedServices: [
        { serviceName: 'payment-api', severity: 'critical', errorRate: 31.0 },
        { serviceName: 'checkout-api', severity: 'high', errorRate: 18.4 },
        { serviceName: 'frontend', severity: 'medium', errorRate: 6.2 },
        { serviceName: 'authentication', severity: 'low', errorRate: 0.3 },
      ],
      requestsAffectedPercent: 31,
      usersAffected: 8421,
      durationMinutes: 9.5,
      revenueRisk: 'high',
    },
    events: [
      { offset: 0, type: 'deployment_started', service: 'payment-api', severity: 'info', message: 'Deployment started: payment-api v1.8.2', source: 'zerops.deploy', metadata: { version: 'v1.8.2', previousVersion: 'v1.8.1', triggeredBy: 'ci-pipeline' } },
      { offset: 23, type: 'env_var_changed', service: 'payment-api', severity: 'medium', message: 'Environment variable changed: DATABASE_URL', source: 'zerops.env', metadata: { key: 'DATABASE_URL', redacted: true, changeType: 'modified' } },
      { offset: 27, type: 'deployment_completed', service: 'payment-api', severity: 'info', message: 'Deployment completed: payment-api v1.8.2', source: 'zerops.deploy', metadata: { version: 'v1.8.2', durationSeconds: 27 } },
      { offset: 30, type: 'database_error', service: 'payment-api', severity: 'high', message: 'Database connection errors increasing: "remaining connection slots are reserved"', source: 'app.logs', metadata: { errorSignature: 'PG_TOO_MANY_CONNECTIONS', count: 47 } },
      { offset: 36, type: 'connection_spike', service: 'payment-api', severity: 'high', message: 'Active database connections increased 42 -> 183 (4.3x)', source: 'postgres.metrics', metadata: { before: 42, after: 183, ratio: 4.36 } },
      { offset: 51, type: 'connection_pool_saturation', service: 'payment-api', severity: 'critical', message: 'Connection pool saturated at 100% capacity', source: 'postgres.metrics', metadata: { poolSize: 190, capacity: 190 } },
      { offset: 55, type: 'latency_increase', service: 'payment-api', severity: 'high', message: 'p95 latency increased 180ms -> 4200ms', source: 'app.metrics', metadata: { before: 180, after: 4200, unit: 'ms' } },
      { offset: 62, type: 'http_500_spike', service: 'payment-api', severity: 'critical', message: 'HTTP 500 rate increased 0.4% -> 31%', source: 'app.metrics', metadata: { before: 0.4, after: 31.0, unit: 'percent' } },
      { offset: 64, type: 'error_spike', service: 'checkout-api', severity: 'high', message: 'Downstream failures from payment-api: 18.4% error rate', source: 'app.metrics', metadata: { dependency: 'payment-api', errorRate: 18.4 } },
      { offset: 67, type: 'error_spike', service: 'payment-api', severity: 'critical', message: 'Incident detected: multi-signal anomaly window', source: 'detector', metadata: { signals: 5, window: '120s' } },
      { offset: 512, type: 'rollback', service: 'payment-api', severity: 'info', message: 'Rollback started: payment-api v1.8.2 -> v1.8.1', source: 'zerops.deploy', metadata: { from: 'v1.8.2', to: 'v1.8.1' } },
      { offset: 560, type: 'deployment_completed', service: 'payment-api', severity: 'info', message: 'Rollback completed, error rate returned to baseline', source: 'zerops.deploy', metadata: { version: 'v1.8.1' } },
    ],
    metrics: [
      { offset: -300, metric: 'http_5xx_rate', value: 0.4, baseline: 0.4, unit: 'percent', service: 'payment-api' },
      { offset: 0, metric: 'http_5xx_rate', value: 0.4, baseline: 0.4, unit: 'percent', service: 'payment-api' },
      { offset: 40, metric: 'http_5xx_rate', value: 9.7, baseline: 0.4, unit: 'percent', service: 'payment-api' },
      { offset: 62, metric: 'http_5xx_rate', value: 31.0, baseline: 0.4, unit: 'percent', service: 'payment-api' },
      { offset: 300, metric: 'http_5xx_rate', value: 28.4, baseline: 0.4, unit: 'percent', service: 'payment-api' },
      { offset: 560, metric: 'http_5xx_rate', value: 0.6, baseline: 0.4, unit: 'percent', service: 'payment-api' },
      { offset: 0, metric: 'db_connections', value: 42, baseline: 44, unit: 'count', service: 'payment-api' },
      { offset: 36, metric: 'db_connections', value: 183, baseline: 44, unit: 'count', service: 'payment-api' },
      { offset: 51, metric: 'db_connections', value: 190, baseline: 44, unit: 'count', service: 'payment-api' },
      { offset: 560, metric: 'db_connections', value: 46, baseline: 44, unit: 'count', service: 'payment-api' },
      { offset: 0, metric: 'latency_p95', value: 180, baseline: 175, unit: 'ms', service: 'payment-api' },
      { offset: 55, metric: 'latency_p95', value: 4200, baseline: 175, unit: 'ms', service: 'payment-api' },
      { offset: 560, metric: 'latency_p95', value: 190, baseline: 175, unit: 'ms', service: 'payment-api' },
      { offset: 40, metric: 'cpu_percent', value: 48, baseline: 45, unit: 'percent', service: 'payment-api' },
      { offset: 60, metric: 'memory_percent', value: 61, baseline: 58, unit: 'percent', service: 'payment-api' },
    ],
    deployments: [{ offset: 0, service: 'payment-api', version: 'v1.8.2', status: 'completed', completeOffset: 27 }],
    configChanges: [{ offset: 23, service: 'payment-api', key: 'DATABASE_URL' }],
    analysis: {
      rootCause:
        'The most likely root cause is the DATABASE_URL change shipped with deployment v1.8.2. The new value points at the direct PostgreSQL endpoint instead of the connection pooler, so each request opened its own connection and exhausted the server connection slots.',
      confidence: 87,
      severity: 'critical',
      impact: '31% of payment-api requests returned HTTP 500 for 9m 32s, cascading into an 18.4% error rate on checkout-api. Approximately 8,421 users were affected.',
      evidence: [
        { eventIndex: 1, description: 'DATABASE_URL changed 7 seconds before the first database connection errors appeared.', strength: 92, type: 'change' },
        { eventIndex: 4, description: 'Active database connections increased 4.3x (42 -> 183) with no corresponding increase in request volume.', strength: 88, type: 'anomaly' },
        { eventIndex: 3, description: 'Error signature PG_TOO_MANY_CONNECTIONS matches connection exhaustion, not application logic failure.', strength: 85, type: 'causal' },
        { eventIndex: 8, description: 'Blast radius follows the dependency graph: payment-api first, then its consumer checkout-api.', strength: 71, type: 'dependency' },
      ],
      causalChain: [
        { from: 0, to: 1, relationship: 'direct', confidence: 95, explanation: 'The deployment pipeline applied the new environment variable set.' },
        { from: 1, to: 4, relationship: 'direct', confidence: 88, explanation: 'Bypassing the pooler changes connection lifecycle from shared to per-request.' },
        { from: 4, to: 5, relationship: 'direct', confidence: 93, explanation: 'Unbounded connection growth reached the server connection ceiling.' },
        { from: 5, to: 6, relationship: 'direct', confidence: 86, explanation: 'Requests queued waiting for a free connection, inflating p95 latency.' },
        { from: 6, to: 7, relationship: 'direct', confidence: 90, explanation: 'Queued requests exceeded the client timeout and surfaced as HTTP 500.' },
        { from: 7, to: 8, relationship: 'indirect', confidence: 78, explanation: 'checkout-api calls payment-api synchronously and inherited the failures.' },
      ],
      alternatives: [
        { hypothesis: 'Connection pool size misconfiguration in application code', confidence: 9, reasonRejected: 'Pool configuration values were unchanged between v1.8.1 and v1.8.2; only the connection string differed.' },
        { hypothesis: 'Organic traffic spike saturating the database', confidence: 4, reasonRejected: 'Request volume stayed within 3% of the 7-day baseline throughout the incident window.' },
      ],
      actions: [
        { action: 'Roll back payment-api to v1.8.1', priority: 'immediate', risk: 'low', reason: 'v1.8.1 ran with a healthy 0.4% error rate for 6 days prior.', automated: false },
        { action: 'Restore DATABASE_URL to the pooler endpoint', priority: 'immediate', risk: 'low', reason: 'The change is the earliest divergence from the known-good state.', automated: false },
        { action: 'Verify max pool size against PostgreSQL max_connections', priority: 'high', risk: 'low', reason: 'Prevents recurrence if the pooler is bypassed again.', automated: false },
        { action: 'Monitor db_connections for 5 minutes after rollback', priority: 'medium', risk: 'low', reason: 'Confirms the connection count returns to the ~44 baseline.', automated: false },
      ],
      missing: [
        'Connection pool library configuration diff between v1.8.1 and v1.8.2',
        'PostgreSQL server-side log of rejected connection attempts',
      ],
    },
  },
  {
    title: 'Orders worker memory leak after v2.3.0',
    service: 'orders-worker',
    severity: 'high',
    status: 'resolved',
    startHoursAgo: 20,
    durationSeconds: 1500,
    detectOffset: 1260,
    rootCause:
      'Deployment v2.3.0 most likely introduced a memory leak in the order enrichment cache, driving heap growth, GC thrash, container OOM restarts and elevated error rates.',
    confidence: 64,
    impact: '3 container restarts and a 12% error rate spike over 25 minutes.',
    blastRadius: {
      affectedServices: [
        { serviceName: 'orders-worker', severity: 'high', errorRate: 12.0 },
        { serviceName: 'checkout-api', severity: 'medium', errorRate: 3.1 },
      ],
      requestsAffectedPercent: 12,
      usersAffected: 1240,
      durationMinutes: 25,
      revenueRisk: 'medium',
    },
    events: [
      { offset: 0, type: 'deployment_completed', service: 'orders-worker', severity: 'info', message: 'Deployment completed: orders-worker v2.3.0', source: 'zerops.deploy', metadata: { version: 'v2.3.0' } },
      { offset: 180, type: 'memory_increase', service: 'orders-worker', severity: 'low', message: 'Memory usage trending upward: 38% -> 52%', source: 'runtime.metrics', metadata: { before: 38, after: 52 } },
      { offset: 660, type: 'memory_increase', service: 'orders-worker', severity: 'medium', message: 'Memory usage 52% -> 81%, no plateau observed', source: 'runtime.metrics', metadata: { before: 52, after: 81 } },
      { offset: 900, type: 'latency_increase', service: 'orders-worker', severity: 'medium', message: 'GC pause frequency increased 6x, job latency p95 220ms -> 1900ms', source: 'runtime.metrics', metadata: { gcMultiplier: 6 } },
      { offset: 1140, type: 'container_restart', service: 'orders-worker', severity: 'high', message: 'Container restarted: OOMKilled', source: 'zerops.runtime', metadata: { reason: 'OOMKilled', restartCount: 1 } },
      { offset: 1200, type: 'error_spike', service: 'orders-worker', severity: 'high', message: 'Job failure rate increased 0.8% -> 12%', source: 'app.metrics', metadata: { before: 0.8, after: 12 } },
      { offset: 1260, type: 'error_spike', service: 'orders-worker', severity: 'high', message: 'Incident detected: repeated OOM restarts with error spike', source: 'detector', metadata: { signals: 3 } },
      { offset: 1440, type: 'rollback', service: 'orders-worker', severity: 'info', message: 'Rollback to v2.2.4', source: 'zerops.deploy', metadata: { to: 'v2.2.4' } },
    ],
    metrics: [
      { offset: 0, metric: 'memory_percent', value: 38, baseline: 40, unit: 'percent', service: 'orders-worker' },
      { offset: 180, metric: 'memory_percent', value: 52, baseline: 40, unit: 'percent', service: 'orders-worker' },
      { offset: 660, metric: 'memory_percent', value: 81, baseline: 40, unit: 'percent', service: 'orders-worker' },
      { offset: 1140, metric: 'memory_percent', value: 98, baseline: 40, unit: 'percent', service: 'orders-worker' },
      { offset: 1440, metric: 'memory_percent', value: 41, baseline: 40, unit: 'percent', service: 'orders-worker' },
      { offset: 900, metric: 'latency_p95', value: 1900, baseline: 220, unit: 'ms', service: 'orders-worker' },
      { offset: 1200, metric: 'error_rate', value: 12, baseline: 0.8, unit: 'percent', service: 'orders-worker' },
    ],
    deployments: [{ offset: -60, service: 'orders-worker', version: 'v2.3.0', status: 'completed', completeOffset: 0 }],
    configChanges: [],
    analysis: {
      rootCause:
        'A memory leak introduced by orders-worker v2.3.0 is the most likely root cause. Heap usage grew monotonically from deployment until OOM without any change in job volume.',
      confidence: 64,
      severity: 'high',
      impact: '3 OOM restarts and a job failure rate of 12% sustained for roughly 25 minutes.',
      evidence: [
        { eventIndex: 1, description: 'Memory growth began 3 minutes after deployment and never plateaued.', strength: 80, type: 'temporal' },
        { eventIndex: 3, description: 'GC pause frequency increased 6x, consistent with heap pressure rather than CPU contention.', strength: 74, type: 'anomaly' },
        { eventIndex: 4, description: 'Container terminated with OOMKilled rather than a crash or health-check failure.', strength: 82, type: 'causal' },
      ],
      causalChain: [
        { from: 0, to: 1, relationship: 'direct', confidence: 72, explanation: 'Memory growth starts immediately after the new version begins serving jobs.' },
        { from: 1, to: 2, relationship: 'direct', confidence: 85, explanation: 'Unbounded allocation continues at a steady rate.' },
        { from: 2, to: 3, relationship: 'direct', confidence: 78, explanation: 'Heap pressure forces more frequent garbage collection.' },
        { from: 3, to: 4, relationship: 'direct', confidence: 88, explanation: 'The container exceeded its memory limit and was OOMKilled.' },
        { from: 4, to: 5, relationship: 'direct', confidence: 80, explanation: 'In-flight jobs were lost on restart and reported as failures.' },
      ],
      alternatives: [
        { hypothesis: 'Increased job volume causing legitimate memory pressure', confidence: 21, reasonRejected: 'Queue depth and job throughput remained flat during the window.' },
        { hypothesis: 'Undersized container memory limit', confidence: 15, reasonRejected: 'The same limit was stable for 3 weeks on v2.2.4.' },
      ],
      actions: [
        { action: 'Roll back orders-worker to v2.2.4', priority: 'immediate', risk: 'low', reason: 'Restores the last known stable memory profile.', automated: false },
        { action: 'Capture a heap snapshot from a v2.3.0 canary', priority: 'high', risk: 'low', reason: 'Required to confirm the leaking allocation site.', automated: false },
        { action: 'Add a bounded LRU to the order enrichment cache', priority: 'medium', risk: 'medium', reason: 'The cache is the most recently modified allocation path.', automated: false },
      ],
      missing: ['Heap profile from the leaking process', 'Code diff for the enrichment cache module'],
    },
  },
  {
    title: 'Database saturation causing checkout timeouts',
    service: 'checkout-api',
    severity: 'medium',
    status: 'investigating',
    startHoursAgo: 2,
    durationSeconds: 0,
    detectOffset: 240,
    rootCause: null,
    confidence: null,
    impact: null,
    blastRadius: {
      affectedServices: [
        { serviceName: 'checkout-api', severity: 'medium', errorRate: 7.4 },
        { serviceName: 'frontend', severity: 'low', errorRate: 1.9 },
      ],
      requestsAffectedPercent: 7.4,
      usersAffected: 612,
      durationMinutes: 0,
      revenueRisk: 'medium',
    },
    events: [
      { offset: 0, type: 'unusual_traffic', service: 'checkout-api', severity: 'low', message: 'Inbound traffic increased 2.4x above 7-day baseline', source: 'edge.metrics', metadata: { ratio: 2.4 } },
      { offset: 60, type: 'query_latency_spike', service: 'checkout-api', severity: 'medium', message: 'Slow query detected: cart_items join exceeded 900ms', source: 'postgres.metrics', metadata: { query: 'SELECT ... FROM cart_items JOIN ...', p95: 900 } },
      { offset: 120, type: 'connection_pool_saturation', service: 'checkout-api', severity: 'medium', message: 'Connection pool at 90% capacity', source: 'postgres.metrics', metadata: { utilization: 90 } },
      { offset: 180, type: 'latency_increase', service: 'checkout-api', severity: 'medium', message: 'API p95 latency 240ms -> 1600ms', source: 'app.metrics', metadata: { before: 240, after: 1600 } },
      { offset: 220, type: 'request_failure', service: 'checkout-api', severity: 'medium', message: 'Upstream timeouts increased to 7.4% of requests', source: 'app.metrics', metadata: { rate: 7.4 } },
      { offset: 240, type: 'error_spike', service: 'checkout-api', severity: 'medium', message: 'Incident detected: latency and timeout correlation', source: 'detector', metadata: { signals: 4 } },
    ],
    metrics: [
      { offset: 0, metric: 'request_rate', value: 2400, baseline: 1000, unit: 'rpm', service: 'checkout-api' },
      { offset: 60, metric: 'query_latency_p95', value: 900, baseline: 110, unit: 'ms', service: 'checkout-api' },
      { offset: 120, metric: 'db_connections', value: 90, baseline: 48, unit: 'count', service: 'checkout-api' },
      { offset: 180, metric: 'latency_p95', value: 1600, baseline: 240, unit: 'ms', service: 'checkout-api' },
      { offset: 220, metric: 'error_rate', value: 7.4, baseline: 0.5, unit: 'percent', service: 'checkout-api' },
    ],
    deployments: [],
    configChanges: [],
    analysis: null,
  },
];

async function seedServices(): Promise<void> {
  for (const s of SERVICES) {
    await query(
      `INSERT INTO services (name, description) VALUES ($1, $2)
       ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description`,
      [s.name, s.description]
    );
  }
}

async function seedIncidents(): Promise<void> {
  const svc = await serviceIds();

  for (const inc of INCIDENTS) {
    const base = hoursAgo(inc.startHoursAgo);
    const resolvedAt = inc.status === 'resolved' ? at(base, inc.durationSeconds) : null;

    const existing = await query<{ id: string }>('SELECT id FROM incidents WHERE title = $1', [inc.title]);
    if (existing.rowCount && existing.rowCount > 0) {
      await query('DELETE FROM incidents WHERE id = $1', [existing.rows[0].id]);
    }

    const incRes = await query<{ id: string }>(
      `INSERT INTO incidents (title, service_id, severity, status, started_at, resolved_at, detected_at, root_cause, confidence, impact, blast_radius)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [
        inc.title,
        svc[inc.service],
        inc.severity,
        inc.status,
        base,
        resolvedAt,
        at(base, inc.detectOffset),
        inc.rootCause,
        inc.confidence,
        inc.impact,
        JSON.stringify(inc.blastRadius),
      ]
    );
    const incidentId = incRes.rows[0].id;

    const eventIds: string[] = [];
    for (const e of inc.events) {
      const r = await query<{ id: string }>(
        `INSERT INTO events (incident_id, timestamp, type, service_id, severity, message, source, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [incidentId, at(base, e.offset), e.type, svc[e.service], e.severity, e.message, e.source, JSON.stringify(e.metadata)]
      );
      eventIds.push(r.rows[0].id);
    }

    for (const m of inc.metrics) {
      await query(
        `INSERT INTO metrics (incident_id, timestamp, metric_name, value, baseline, unit, service_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [incidentId, at(base, m.offset), m.metric, m.value, m.baseline, m.unit, svc[m.service]]
      );
    }

    for (const d of inc.deployments) {
      await query(
        `INSERT INTO deployments (service_id, version, status, started_at, completed_at, environment, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          svc[d.service],
          d.version,
          d.status,
          at(base, d.offset),
          d.completeOffset !== undefined ? at(base, d.completeOffset) : null,
          'production',
          JSON.stringify({ incidentId }),
        ]
      );
    }

    for (const c of inc.configChanges) {
      await query(
        `INSERT INTO config_changes (service_id, key, previous_value, new_value, timestamp, source)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [svc[c.service], c.key, '••••••••', '••••••••', at(base, c.offset), 'zerops.env']
      );
    }

    if (inc.analysis) {
      const a = inc.analysis;
      await query(
        `INSERT INTO root_cause_analyses (incident_id, root_cause, confidence, severity, impact, evidence, causal_chain, alternative_hypotheses, recommended_actions, missing_information, model)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          incidentId,
          a.rootCause,
          a.confidence,
          a.severity,
          a.impact,
          JSON.stringify(a.evidence.map((e) => ({ eventId: eventIds[e.eventIndex], description: e.description, strength: e.strength, type: e.type }))),
          JSON.stringify(a.causalChain.map((c) => ({ fromEventId: eventIds[c.from], toEventId: eventIds[c.to], relationship: c.relationship, confidence: c.confidence, explanation: c.explanation }))),
          JSON.stringify(a.alternatives),
          JSON.stringify(a.actions),
          JSON.stringify(a.missing),
          'deterministic-correlation-v1',
        ]
      );
    }

    console.log(`Seeded incident: ${inc.title}`);
  }
}

export async function seed(): Promise<void> {
  await runMigrations({ keepOpen: true });
  await seedServices();
  await seedIncidents();
  console.log('Seed complete');
}

if (require.main === module) {
  seed()
    .then(() => closePool())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}