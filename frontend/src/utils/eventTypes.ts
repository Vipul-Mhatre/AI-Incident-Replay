export type EventCategory =
  | 'deployment'
  | 'configuration'
  | 'application'
  | 'database'
  | 'infrastructure'
  | 'security';

interface CategoryMeta {
  label: string;
  color: string;
  glyph: string;
}

export const CATEGORY_META: Record<EventCategory, CategoryMeta> = {
  deployment: { label: 'Deployment', color: '#6c63ff', glyph: '▲' },
  configuration: { label: 'Configuration', color: '#f59e0b', glyph: '◆' },
  application: { label: 'Application', color: '#ef4444', glyph: '●' },
  database: { label: 'Database', color: '#38bdf8', glyph: '■' },
  infrastructure: { label: 'Infrastructure', color: '#a78bfa', glyph: '◼' },
  security: { label: 'Security', color: '#22c55e', glyph: '⬟' },
};

const TYPE_TO_CATEGORY: Record<string, EventCategory> = {
  deployment_started: 'deployment',
  deployment_completed: 'deployment',
  deployment_failed: 'deployment',
  rollback: 'deployment',

  env_var_changed: 'configuration',
  secret_changed: 'configuration',
  config_updated: 'configuration',

  error_spike: 'application',
  http_500_spike: 'application',
  latency_increase: 'application',
  request_failure: 'application',

  connection_spike: 'database',
  query_latency_spike: 'database',
  connection_pool_saturation: 'database',
  database_error: 'database',

  cpu_increase: 'infrastructure',
  memory_increase: 'infrastructure',
  container_restart: 'infrastructure',
  scaling_event: 'infrastructure',

  auth_failures: 'security',
  unusual_traffic: 'security',
  permission_change: 'security',
};

export function categoryOf(type: string): EventCategory {
  return TYPE_TO_CATEGORY[type] ?? 'application';
}

export function metaOf(type: string): CategoryMeta {
  return CATEGORY_META[categoryOf(type)];
}

export function humanType(type: string): string {
  return type
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function severityColor(severity: string): string {
  switch (severity) {
    case 'critical':
      return '#ef4444';
    case 'high':
      return '#f59e0b';
    case 'medium':
      return '#38bdf8';
    case 'low':
      return '#22c55e';
    default:
      return '#64748b';
  }
}

/**
 * Confidence bands drive how the causality graph colours each edge.
 * This matters: the product must never imply correlation equals causation.
 */
export function confidenceBand(score: number): {
  label: string;
  color: string;
} {
  if (score >= 80) return { label: 'Confirmed', color: '#22c55e' };
  if (score >= 60) return { label: 'Strong correlation', color: '#f59e0b' };
  if (score >= 35) return { label: 'Possible correlation', color: '#fb923c' };
  return { label: 'Unrelated', color: '#64748b' };
}