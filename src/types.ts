export type UserRole = 'citizen' | 'admin';

export interface CitizenProfile {
  id: string;
  username: string;
  trustScore: number; // 0..1
  totalReports: number;
  verifiedReports: number;
  fraudCount: number;
  redDotFlagged: boolean;
  lastReportAt: string;
}

export type LavaDecision =
  | 'AUTO_DISPATCH'
  | 'FRAUD_FLAGGED'
  | 'HUMAN_IN_LOOP'
  | 'MULTI_DEPT_ESCALATION';

export type ComplaintStatus =
  | 'open'
  | 'in_review'
  | 'flagged'
  | 'resolved'
  | 'rejected_fraud';

export interface WeatherSnapshot {
  source: string;
  tempC: number;
  humidity: number;
  rainMm: number;
  windKph: number;
  condition: string;
  riskScore: number; // 0..1 predicted pothole/flooding risk
}

export interface LayaClassification {
  model: string;
  category: string;
  department: string;
  secondaryDepartment?: string;
  urgency: 'Critical' | 'High' | 'Medium' | 'Low';
  weightedUrgency: string;
  multiDeptConflict: boolean;
  confidence: number;
  estimatedCostUsd: number;
  latencyMs: number;
  reasoning: string;
}

export interface SatelliteVerification {
  verdict: 'verified' | 'uncertain' | 'mismatch' | 'unavailable';
  confidence: number;
  notes: string;
  satelliteUrl: string;
  checkedAt: string;
}

export interface DuplicateMatch {
  duplicateFound: boolean;
  maxSimilarity: number;
  matchedComplaintId: string | null;
  vectorDimension: number;
}

export interface RedactionBox {
  type: 'face' | 'license_plate';
  ymin: number; // 0..1000
  xmin: number; // 0..1000
  ymax: number; // 0..1000
  xmax: number; // 0..1000
}

export interface ExplainabilityInfo {
  priorityReason: string;
  confidence: number;
  similarIncidentIds: string[];
  evidenceSummary: string[];
  extendedThinkingUsed: boolean;
  departmentConflictAnalysis?: string;
}

export interface Complaint {
  id: string;
  citizenId: string;
  citizenName: string;
  citizenTrustScore: number;
  citizenRedDot: boolean;
  title: string;
  description: string;
  category: string;
  department: string;
  urgency: 'Critical' | 'High' | 'Medium' | 'Low';
  weightedPriorityScore: number; // 0..100 weighted by trust score
  status: ComplaintStatus;
  lavaDecision: LavaDecision;
  lat: number;
  lng: number;
  address: string;
  h3Cell: string;
  channel: 'Web' | 'Voice' | 'WhatsApp/IVR' | 'Offline Sync';
  imageUrl?: string;
  redactedImageUrl?: string;
  facesBlurred: number;
  platesBlurred: number;
  voiceTranscript?: string;
  layaClassification: LayaClassification;
  satelliteVerification: SatelliteVerification;
  duplicateMatch: DuplicateMatch;
  weather: WeatherSnapshot;
  explainability: ExplainabilityInfo;
  emergencyCount: number;
  lastEmergencyAt?: string;
  crowdStillExists: number;
  crowdFixed: number;
  slaDeadline: string; // ISO date (5 days from creation)
  salaryDeductionUsd: number;
  deductionTriggered: boolean;
  escalationLevel: 'Officer' | 'Supervisor' | 'Commissioner';
  createdAt: string;
  resolvedAt?: string;
  assignedOfficer?: string;
}

export interface AuditLogEntry {
  id: string;
  complaintId: string;
  actorName: string;
  actorRole: UserRole | 'AI Agent';
  action: string;
  notes: string;
  createdAt: string;
}

export interface AgentTraceSpan {
  node: string;
  latencyMs: number;
  status: 'ok' | 'warning' | 'error';
  detail: string;
}

export interface AgentTraceRun {
  id: string;
  complaintId: string;
  workflowName: string;
  status: 'success' | 'flagged' | 'error';
  totalLatencyMs: number;
  estimatedCostUsd: number;
  spans: AgentTraceSpan[];
  errorMessage?: string;
  createdAt: string;
}

export interface SessionUser {
  role: UserRole;
  username: string;
  department?: string;
  citizenProfile?: CitizenProfile;
}

export interface SystemIntegrationStatus {
  geminiConfigured: boolean;
  googleMapsConfigured: boolean;
  supabaseConfigured: boolean;
  langsmithEnabled: boolean;
  pythonBackendFile: string;
  embeddingVectorsStored: number;
}
