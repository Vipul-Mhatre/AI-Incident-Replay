export interface Service {
  id: string;
  name: string;
  description?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Incident {
  id: string;
  title: string;
  serviceId: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  status: 'active' | 'investigating' | 'resolved' | 'closed';
  startedAt: Date;
  resolvedAt?: Date;
  detectedAt: Date;
  rootCause?: string;
  confidence?: number;
  impact?: string;
  blastRadius?: BlastRadius;
  createdAt: Date;
  updatedAt: Date;
}

export interface BlastRadius {
  affectedServices: AffectedService[];
  requestsAffectedPercent: number;
  usersAffected: number;
  durationMinutes: number;
  revenueRisk: 'high' | 'medium' | 'low';
}

export interface AffectedService {
  serviceId: string;
  serviceName: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  errorRate: number;
}

export interface Event {
  id: string;
  incidentId: string;
  timestamp: Date;
  type: EventType;
  serviceId: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  message: string;
  source: string;
  metadata: Record<string, unknown>;
  correlationLinks?: CorrelationLink[];
}

export type EventType = 
  | 'deployment_started'
  | 'deployment_completed'
  | 'deployment_failed'
  | 'rollback'
  | 'container_restart'
  | 'env_var_changed'
  | 'secret_changed'
  | 'config_updated'
  | 'error_spike'
  | 'http_500_spike'
  | 'latency_increase'
  | 'request_failure'
  | 'connection_spike'
  | 'query_latency_spike'
  | 'connection_pool_saturation'
  | 'database_error'
  | 'cpu_increase'
  | 'memory_increase'
  | 'scaling_event'
  | 'auth_failures'
  | 'unusual_traffic'
  | 'permission_change';

export interface CorrelationLink {
  targetEventId: string;
  relationship: 'causes' | 'correlates' | 'precedes' | 'follows';
  strength: number;
  evidence: string;
}

export interface Metric {
  id: string;
  incidentId: string;
  timestamp: Date;
  metricName: string;
  value: number;
  baseline: number;
  unit: string;
  serviceId: string;
}

export interface Deployment {
  id: string;
  serviceId: string;
  version: string;
  status: 'started' | 'completed' | 'failed' | 'rolled_back';
  startedAt: Date;
  completedAt?: Date;
  environment: string;
  metadata: Record<string, unknown>;
}

export interface ConfigChange {
  id: string;
  serviceId: string;
  key: string;
  previousValue: string;
  newValue: string;
  timestamp: Date;
  source: string;
}

export interface RootCauseAnalysis {
  id: string;
  incidentId: string;
  rootCause: string;
  confidence: number;
  severity: 'critical' | 'high' | 'medium' | 'low';
  impact: string;
  evidence: EvidenceItem[];
  causalChain: CausalLink[];
  alternativeHypotheses: AlternativeHypothesis[];
  recommendedActions: RecommendedAction[];
  missingInformation: string[];
  analyzedAt: Date;
  model: string;
}

export interface EvidenceItem {
  eventId: string;
  description: string;
  strength: number;
  type: 'temporal' | 'causal' | 'dependency' | 'anomaly' | 'change';
}

export interface CausalLink {
  fromEventId: string;
  toEventId: string;
  relationship: 'direct' | 'indirect' | 'contributing';
  confidence: number;
  explanation: string;
}

export interface AlternativeHypothesis {
  hypothesis: string;
  confidence: number;
  reasonRejected: string;
}

export interface RecommendedAction {
  action: string;
  priority: 'immediate' | 'high' | 'medium' | 'low';
  risk: 'low' | 'medium' | 'high';
  reason: string;
  automated: boolean;
}

export interface IncidentReplayData {
  incident: Incident;
  events: Event[];
  metrics: Metric[];
  deployments: Deployment[];
  configChanges: ConfigChange[];
  analysis?: RootCauseAnalysis;
}

export interface CorrelationScore {
  eventId: string;
  score: number;
  factors: {
    temporal: number;
    causal: number;
    dependency: number;
    anomaly: number;
    change: number;
  };
}