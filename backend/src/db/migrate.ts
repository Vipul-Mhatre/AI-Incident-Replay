/**
 * PostgreSQL schema. Rendered diagram: docs/data-model.mmd
 *
 * ```mermaid
 * erDiagram
 *     SERVICES ||--o{ INCIDENTS : "owns"
 *     SERVICES ||--o{ EVENTS : "emits"
 *     SERVICES ||--o{ METRICS : "reports"
 *     SERVICES ||--o{ DEPLOYMENTS : "receives"
 *     SERVICES ||--o{ CONFIG_CHANGES : "receives"
 *     INCIDENTS ||--o{ EVENTS : "contains"
 *     INCIDENTS ||--o{ METRICS : "samples"
 *     INCIDENTS ||--o| ROOT_CAUSE_ANALYSES : "explained by"
 * ```
 *
 * This relational depth is why PostgreSQL is the system of record rather than a
 * document store: correlation walks events -> metrics -> deployments -> config
 * changes for a single incident window on every analysis.
 */
import { query, closePool } from '../db/pool';

const migrations = `
-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Services table
CREATE TABLE IF NOT EXISTS services (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(255) NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Incidents table
CREATE TABLE IF NOT EXISTS incidents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title VARCHAR(500) NOT NULL,
  service_id UUID NOT NULL REFERENCES services(id),
  severity VARCHAR(20) NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'investigating', 'resolved', 'closed')),
  started_at TIMESTAMPTZ NOT NULL,
  resolved_at TIMESTAMPTZ,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  root_cause TEXT,
  confidence DECIMAL(5,2),
  impact TEXT,
  blast_radius JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Events table
CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  timestamp TIMESTAMPTZ NOT NULL,
  type VARCHAR(50) NOT NULL,
  service_id UUID NOT NULL REFERENCES services(id),
  severity VARCHAR(20) NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  message TEXT NOT NULL,
  source VARCHAR(100) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}',
  correlation_links JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Metrics table
CREATE TABLE IF NOT EXISTS metrics (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  timestamp TIMESTAMPTZ NOT NULL,
  metric_name VARCHAR(100) NOT NULL,
  value DECIMAL(20,4) NOT NULL,
  baseline DECIMAL(20,4) NOT NULL,
  unit VARCHAR(20) NOT NULL,
  service_id UUID NOT NULL REFERENCES services(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Deployments table
CREATE TABLE IF NOT EXISTS deployments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  service_id UUID NOT NULL REFERENCES services(id),
  version VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('started', 'completed', 'failed', 'rolled_back')),
  started_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  environment VARCHAR(50) NOT NULL DEFAULT 'production',
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Config Changes table
CREATE TABLE IF NOT EXISTS config_changes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  service_id UUID NOT NULL REFERENCES services(id),
  key VARCHAR(255) NOT NULL,
  previous_value TEXT,
  new_value TEXT,
  timestamp TIMESTAMPTZ NOT NULL,
  source VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Root Cause Analyses table
CREATE TABLE IF NOT EXISTS root_cause_analyses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  root_cause TEXT NOT NULL,
  confidence DECIMAL(5,2) NOT NULL,
  severity VARCHAR(20) NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  impact TEXT NOT NULL,
  evidence JSONB NOT NULL DEFAULT '[]',
  causal_chain JSONB NOT NULL DEFAULT '[]',
  alternative_hypotheses JSONB NOT NULL DEFAULT '[]',
  recommended_actions JSONB NOT NULL DEFAULT '[]',
  missing_information JSONB NOT NULL DEFAULT '[]',
  analyzed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  model VARCHAR(100) NOT NULL
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_incidents_service_id ON incidents(service_id);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
CREATE INDEX IF NOT EXISTS idx_incidents_started_at ON incidents(started_at);
CREATE INDEX IF NOT EXISTS idx_events_incident_id ON events(incident_id);
CREATE INDEX IF NOT EXISTS idx_events_timestamp ON events(timestamp);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);
CREATE INDEX IF NOT EXISTS idx_metrics_incident_id ON metrics(incident_id);
CREATE INDEX IF NOT EXISTS idx_deployments_service_id ON deployments(service_id);
CREATE INDEX IF NOT EXISTS idx_deployments_started_at ON deployments(started_at);
CREATE INDEX IF NOT EXISTS idx_config_changes_service_id ON config_changes(service_id);
CREATE INDEX IF NOT EXISTS idx_config_changes_timestamp ON config_changes(timestamp);
CREATE INDEX IF NOT EXISTS idx_root_cause_analyses_incident_id ON root_cause_analyses(incident_id);

-- Updated at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers for updated_at
DROP TRIGGER IF EXISTS update_services_updated_at ON services;
CREATE TRIGGER update_services_updated_at
  BEFORE UPDATE ON services
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_incidents_updated_at ON incidents;
CREATE TRIGGER update_incidents_updated_at
  BEFORE UPDATE ON incidents
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
`;

export async function runMigrations(opts: { keepOpen?: boolean } = {}): Promise<void> {
  console.log('Running database migrations...');
  await query(migrations);
  console.log('Migrations completed successfully');
  if (!opts.keepOpen) {
    await closePool();
  }
}

if (require.main === module) {
  runMigrations().catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
}