import { query } from '../db/pool';
import {
  Incident,
  Event,
  Metric,
  Deployment,
  ConfigChange,
  RootCauseAnalysis,
  Service,
} from '../types';

interface IncidentRow {
  id: string;
  title: string;
  service_id: string;
  service_name: string;
  severity: Incident['severity'];
  status: Incident['status'];
  started_at: Date;
  resolved_at: Date | null;
  detected_at: Date;
  root_cause: string | null;
  confidence: string | null;
  impact: string | null;
  blast_radius: Incident['blastRadius'] | null;
  created_at: Date;
  updated_at: Date;
  event_count?: string;
}

export interface IncidentWithService extends Incident {
  serviceName: string;
  eventCount?: number;
}

function mapIncident(r: IncidentRow): IncidentWithService {
  return {
    id: r.id,
    title: r.title,
    serviceId: r.service_id,
    serviceName: r.service_name,
    severity: r.severity,
    status: r.status,
    startedAt: r.started_at,
    resolvedAt: r.resolved_at ?? undefined,
    detectedAt: r.detected_at,
    rootCause: r.root_cause ?? undefined,
    confidence: r.confidence !== null ? Number(r.confidence) : undefined,
    impact: r.impact ?? undefined,
    blastRadius: r.blast_radius ?? undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    eventCount: r.event_count !== undefined ? Number(r.event_count) : undefined,
  };
}

export async function listServices(): Promise<Service[]> {
  const res = await query<{ id: string; name: string; description: string | null; created_at: Date; updated_at: Date }>(
    'SELECT * FROM services ORDER BY name'
  );
  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description ?? undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function serviceNameMap(): Promise<Record<string, string>> {
  const services = await listServices();
  return Object.fromEntries(services.map((s) => [s.id, s.name]));
}

export async function listIncidents(filters: { status?: string; severity?: string } = {}): Promise<IncidentWithService[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.status) {
    params.push(filters.status);
    clauses.push(`i.status = $${params.length}`);
  }
  if (filters.severity) {
    params.push(filters.severity);
    clauses.push(`i.severity = $${params.length}`);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

  const res = await query<IncidentRow>(
    `SELECT i.*, s.name AS service_name,
            (SELECT COUNT(*) FROM events e WHERE e.incident_id = i.id) AS event_count
     FROM incidents i
     JOIN services s ON s.id = i.service_id
     ${where}
     ORDER BY i.started_at DESC
     LIMIT 100`,
    params
  );
  return res.rows.map(mapIncident);
}

export async function getIncident(id: string): Promise<IncidentWithService | null> {
  const res = await query<IncidentRow>(
    `SELECT i.*, s.name AS service_name
     FROM incidents i JOIN services s ON s.id = i.service_id
     WHERE i.id = $1`,
    [id]
  );
  return res.rows[0] ? mapIncident(res.rows[0]) : null;
}

export async function getEvents(incidentId: string): Promise<Event[]> {
  const res = await query<{
    id: string;
    incident_id: string;
    timestamp: Date;
    type: Event['type'];
    service_id: string;
    severity: Event['severity'];
    message: string;
    source: string;
    metadata: Record<string, unknown>;
    correlation_links: Event['correlationLinks'];
  }>('SELECT * FROM events WHERE incident_id = $1 ORDER BY timestamp ASC', [incidentId]);

  return res.rows.map((r) => ({
    id: r.id,
    incidentId: r.incident_id,
    timestamp: r.timestamp,
    type: r.type,
    serviceId: r.service_id,
    severity: r.severity,
    message: r.message,
    source: r.source,
    metadata: r.metadata ?? {},
    correlationLinks: r.correlation_links ?? [],
  }));
}

export async function getMetrics(incidentId: string): Promise<Metric[]> {
  const res = await query<{
    id: string;
    incident_id: string;
    timestamp: Date;
    metric_name: string;
    value: string;
    baseline: string;
    unit: string;
    service_id: string;
  }>('SELECT * FROM metrics WHERE incident_id = $1 ORDER BY timestamp ASC', [incidentId]);

  return res.rows.map((r) => ({
    id: r.id,
    incidentId: r.incident_id,
    timestamp: r.timestamp,
    metricName: r.metric_name,
    value: Number(r.value),
    baseline: Number(r.baseline),
    unit: r.unit,
    serviceId: r.service_id,
  }));
}

export async function getDeploymentsInWindow(
  serviceIds: string[],
  from: Date,
  to: Date
): Promise<Deployment[]> {
  if (serviceIds.length === 0) return [];
  const res = await query<{
    id: string;
    service_id: string;
    version: string;
    status: Deployment['status'];
    started_at: Date;
    completed_at: Date | null;
    environment: string;
    metadata: Record<string, unknown>;
  }>(
    `SELECT * FROM deployments
     WHERE service_id = ANY($1::uuid[]) AND started_at BETWEEN $2 AND $3
     ORDER BY started_at ASC`,
    [serviceIds, from, to]
  );

  return res.rows.map((r) => ({
    id: r.id,
    serviceId: r.service_id,
    version: r.version,
    status: r.status,
    startedAt: r.started_at,
    completedAt: r.completed_at ?? undefined,
    environment: r.environment,
    metadata: r.metadata ?? {},
  }));
}

export async function getConfigChangesInWindow(
  serviceIds: string[],
  from: Date,
  to: Date
): Promise<ConfigChange[]> {
  if (serviceIds.length === 0) return [];
  const res = await query<{
    id: string;
    service_id: string;
    key: string;
    previous_value: string | null;
    new_value: string | null;
    timestamp: Date;
    source: string;
  }>(
    `SELECT * FROM config_changes
     WHERE service_id = ANY($1::uuid[]) AND timestamp BETWEEN $2 AND $3
     ORDER BY timestamp ASC`,
    [serviceIds, from, to]
  );

  // Values are always redacted at the boundary. Secrets never reach the client.
  return res.rows.map((r) => ({
    id: r.id,
    serviceId: r.service_id,
    key: r.key,
    previousValue: '••••••••',
    newValue: '••••••••',
    timestamp: r.timestamp,
    source: r.source,
  }));
}

export async function getAnalysis(incidentId: string): Promise<RootCauseAnalysis | null> {
  const res = await query<{
    id: string;
    incident_id: string;
    root_cause: string;
    confidence: string;
    severity: RootCauseAnalysis['severity'];
    impact: string;
    evidence: RootCauseAnalysis['evidence'];
    causal_chain: RootCauseAnalysis['causalChain'];
    alternative_hypotheses: RootCauseAnalysis['alternativeHypotheses'];
    recommended_actions: RootCauseAnalysis['recommendedActions'];
    missing_information: string[];
    analyzed_at: Date;
    model: string;
  }>(
    'SELECT * FROM root_cause_analyses WHERE incident_id = $1 ORDER BY analyzed_at DESC LIMIT 1',
    [incidentId]
  );

  const r = res.rows[0];
  if (!r) return null;

  return {
    id: r.id,
    incidentId: r.incident_id,
    rootCause: r.root_cause,
    confidence: Number(r.confidence),
    severity: r.severity,
    impact: r.impact,
    evidence: r.evidence ?? [],
    causalChain: r.causal_chain ?? [],
    alternativeHypotheses: r.alternative_hypotheses ?? [],
    recommendedActions: r.recommended_actions ?? [],
    missingInformation: r.missing_information ?? [],
    analyzedAt: r.analyzed_at,
    model: r.model,
  };
}

export async function saveAnalysis(
  incidentId: string,
  a: Omit<RootCauseAnalysis, 'id' | 'incidentId'>
): Promise<RootCauseAnalysis> {
  await query('DELETE FROM root_cause_analyses WHERE incident_id = $1', [incidentId]);

  const res = await query<{ id: string }>(
    `INSERT INTO root_cause_analyses
       (incident_id, root_cause, confidence, severity, impact, evidence, causal_chain,
        alternative_hypotheses, recommended_actions, missing_information, model)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING id`,
    [
      incidentId,
      a.rootCause,
      a.confidence,
      a.severity,
      a.impact,
      JSON.stringify(a.evidence),
      JSON.stringify(a.causalChain),
      JSON.stringify(a.alternativeHypotheses),
      JSON.stringify(a.recommendedActions),
      JSON.stringify(a.missingInformation),
      a.model,
    ]
  );

  await query(
    'UPDATE incidents SET root_cause = $1, confidence = $2, impact = $3 WHERE id = $4',
    [a.rootCause, a.confidence, a.impact, incidentId]
  );

  return { ...a, id: res.rows[0].id, incidentId };
}

export interface WhatChangedSummary {
  deployments: number;
  environmentVariables: number;
  infrastructure: number;
  databaseConfiguration: number;
  dependencies: number;
  items: Array<{
    category: string;
    label: string;
    timestamp: Date;
    secondsBeforeIncident: number;
    serviceId: string;
  }>;
}

export async function getWhatChanged(
  incident: Incident,
  events: Event[],
  deployments: Deployment[],
  configChanges: ConfigChange[]
): Promise<WhatChangedSummary> {
  const ref = incident.detectedAt.getTime();
  const items: WhatChangedSummary['items'] = [];

  for (const d of deployments) {
    items.push({
      category: 'deployment',
      label: `${d.version} (${d.status})`,
      timestamp: d.startedAt,
      secondsBeforeIncident: Math.round((ref - d.startedAt.getTime()) / 1000),
      serviceId: d.serviceId,
    });
  }

  for (const c of configChanges) {
    const isDatabase = /DATABASE|DB_|POSTGRES|PG_/i.test(c.key);
    items.push({
      category: isDatabase ? 'database_configuration' : 'environment_variable',
      label: c.key,
      timestamp: c.timestamp,
      secondsBeforeIncident: Math.round((ref - c.timestamp.getTime()) / 1000),
      serviceId: c.serviceId,
    });
  }

  for (const e of events) {
    if (e.type === 'scaling_event' || e.type === 'container_restart') {
      items.push({
        category: 'infrastructure',
        label: e.message,
        timestamp: e.timestamp,
        secondsBeforeIncident: Math.round((ref - e.timestamp.getTime()) / 1000),
        serviceId: e.serviceId,
      });
    }
  }

  items.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

  return {
    deployments: items.filter((i) => i.category === 'deployment').length,
    environmentVariables: items.filter((i) => i.category === 'environment_variable').length,
    infrastructure: items.filter((i) => i.category === 'infrastructure').length,
    databaseConfiguration: items.filter((i) => i.category === 'database_configuration').length,
    dependencies: 0,
    items,
  };
}