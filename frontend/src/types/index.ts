export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type EventSeverity = Severity | 'info';
export type IncidentStatus = 'active' | 'investigating' | 'resolved' | 'closed';

export interface AffectedService {
  serviceName: string;
  severity: Severity;
  errorRate: number;
}

export interface BlastRadius {
  affectedServices: AffectedService[];
  requestsAffectedPercent: number;
  usersAffected: number;
  durationMinutes: number;
  revenueRisk: 'high' | 'medium' | 'low';
}

export interface Incident {
  id: string;
  title: string;
  serviceId: string;
  serviceName: string;
  severity: Severity;
  status: IncidentStatus;
  startedAt: string;
  resolvedAt?: string;
  detectedAt: string;
  rootCause?: string;
  confidence?: number;
  impact?: string;
  blastRadius?: BlastRadius;
  eventCount?: number;
}

export interface IncidentEvent {
  id: string;
  incidentId: string;
  timestamp: string;
  type: string;
  serviceId: string;
  severity: EventSeverity;
  message: string;
  source: string;
  metadata: Record<string, unknown>;
}

export interface Metric {
  id: string;
  timestamp: string;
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
  status: string;
  startedAt: string;
  completedAt?: string;
  environment: string;
}

export interface ConfigChange {
  id: string;
  serviceId: string;
  key: string;
  previousValue: string;
  newValue: string;
  timestamp: string;
  source: string;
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

export interface Analysis {
  id: string;
  incidentId: string;
  rootCause: string;
  confidence: number;
  severity: Severity;
  impact: string;
  evidence: EvidenceItem[];
  causalChain: CausalLink[];
  alternativeHypotheses: AlternativeHypothesis[];
  recommendedActions: RecommendedAction[];
  missingInformation: string[];
  analyzedAt: string;
  model: string;
}

export interface WhatChangedItem {
  category: string;
  label: string;
  timestamp: string;
  secondsBeforeIncident: number;
  serviceId: string;
}

export interface WhatChanged {
  deployments: number;
  environmentVariables: number;
  infrastructure: number;
  databaseConfiguration: number;
  dependencies: number;
  items: WhatChangedItem[];
}

export interface IncidentDetail {
  incident: Incident;
  events: IncidentEvent[];
  metrics: Metric[];
  deployments: Deployment[];
  configChanges: ConfigChange[];
  services: Record<string, string>;
  whatChanged: WhatChanged;
  analysis: Analysis | null;
}

export interface CorrelationFactors {
  temporal: number;
  causal: number;
  dependency: number;
  anomaly: number;
  change: number;
}

export interface RankedEvidence {
  eventId: string;
  score: number;
  factors: CorrelationFactors;
  event: IncidentEvent;
}

export interface EvidenceResponse {
  target: IncidentEvent | null;
  ranked: RankedEvidence[];
  changesBeforeFailure: IncidentEvent[];
  strongestChange: IncidentEvent | null;
}

export interface Scenario {
  key: string;
  label: string;
  description: string;
}