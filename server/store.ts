import fs from 'fs';
import path from 'path';
import type {
  AgentTraceRun,
  AuditLogEntry,
  CitizenProfile,
  Complaint,
} from '../src/types.ts';

interface VectorRecord {
  complaintId: string;
  vector: number[];
}

export interface DatabaseState {
  citizens: CitizenProfile[];
  complaints: Complaint[];
  auditLogs: AuditLogEntry[];
  traces: AgentTraceRun[];
  vectors: VectorRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'civicresolve_db.json');

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

function createSeedData(): DatabaseState {
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();

  const citizens: CitizenProfile[] = [
    {
      id: 'cit-maya',
      username: 'maya.patel',
      trustScore: 0.94,
      totalReports: 11,
      verifiedReports: 10,
      fraudCount: 0,
      redDotFlagged: false,
      lastReportAt: iso(now - 6 * HOUR),
    },
    {
      id: 'cit-arjun',
      username: 'arjun.verma',
      trustScore: 0.86,
      totalReports: 7,
      verifiedReports: 6,
      fraudCount: 0,
      redDotFlagged: false,
      lastReportAt: iso(now - 2 * DAY),
    },
    {
      id: 'cit-dev',
      username: 'dev.kulkarni',
      trustScore: 0.31,
      totalReports: 6,
      verifiedReports: 1,
      fraudCount: 3,
      redDotFlagged: true,
      lastReportAt: iso(now - 14 * HOUR),
    },
  ];

  const complaints: Complaint[] = [
    {
      id: 'CR-40821A',
      citizenId: 'cit-maya',
      citizenName: 'maya.patel',
      citizenTrustScore: 0.94,
      citizenRedDot: false,
      title: 'Deep pothole beside water pipeline trench',
      description:
        'A wide crater opened on 4th Avenue directly beside the active water pipeline excavation barrier. Commuter buses are swerving into oncoming lanes and runoff water is pooling inside the hole.',
      category: 'Road & Pipeline Conflict',
      department: 'Water & Roads Joint Taskforce',
      urgency: 'Critical',
      weightedPriorityScore: 95,
      status: 'in_review',
      lavaDecision: 'MULTI_DEPT_ESCALATION',
      lat: 18.5204,
      lng: 73.8567,
      address: 'JM Road near Deccan Gymkhana, Pune',
      h3Cell: '88608b5523fffff',
      channel: 'Web',
      imageUrl: '/src/assets/images/evidence_pothole_1797722953764.jpg',
      redactedImageUrl: '/src/assets/images/evidence_pothole_1797722953764.jpg',
      facesBlurred: 2,
      platesBlurred: 1,
      layaClassification: {
        model: 'laya-helium-extended',
        category: 'Road & Pipeline Conflict',
        department: 'Water & Roads Joint Taskforce',
        secondaryDepartment: 'Roads & Public Works',
        urgency: 'Critical',
        weightedUrgency: 'Critical',
        multiDeptConflict: true,
        confidence: 0.93,
        estimatedCostUsd: 0.00072,
        latencyMs: 612,
        reasoning:
          'Surface collapse overlaps active underground utility trench; single-department patching risks repeat failure.',
      },
      satelliteVerification: {
        verdict: 'verified',
        confidence: 0.91,
        notes: 'Satellite imagery confirms multi-lane arterial road with adjacent median work zone matching uploaded street photo.',
        satelliteUrl: '/api/satellite-image?lat=18.5204&lng=73.8567&zoom=18',
        checkedAt: iso(now - 6 * HOUR),
      },
      duplicateMatch: {
        duplicateFound: false,
        maxSimilarity: 0.42,
        matchedComplaintId: null,
        vectorDimension: 768,
      },
      weather: {
        source: 'Baseline Cache',
        tempC: 26,
        humidity: 78,
        rainMm: 14.2,
        windKph: 16,
        condition: 'Light Rain',
        riskScore: 0.84,
      },
      explainability: {
        priorityReason:
          'High traffic corridor + active water excavation + 14.2mm recent rainfall raised structural collapse risk.',
        confidence: 0.93,
        similarIncidentIds: ['CR-40799C'],
        evidenceSummary: [
          'Citizen reliability score: 94% (10/11 verified)',
          'Satellite view matches arterial asphalt road corridor',
          'Faces & vehicle plate auto-redacted prior to archival',
        ],
        extendedThinkingUsed: true,
        departmentConflictAnalysis:
          'Repair requires Water Supply Board pressure isolation and backfill inspection before Roads & Public Works lays hot-mix asphalt. Routed as Joint Taskforce ticket with shared SLA.',
      },
      emergencyCount: 2,
      lastEmergencyAt: iso(now - 1 * HOUR),
      crowdStillExists: 14,
      crowdFixed: 0,
      slaDeadline: iso(now + 2 * DAY + 11 * HOUR),
      salaryDeductionUsd: 0,
      deductionTriggered: false,
      escalationLevel: 'Supervisor',
      createdAt: iso(now - 2 * DAY - 13 * HOUR),
      assignedOfficer: 'R. Deshmukh',
    },
    {
      id: 'CR-40755F',
      citizenId: 'cit-arjun',
      citizenName: 'arjun.verma',
      citizenTrustScore: 0.86,
      citizenRedDot: false,
      title: 'Blocked storm drain flooding intersection',
      description:
        'Heavy afternoon rain caused ankle-deep standing water across the pedestrian crossing because the curb storm grate is completely jammed with debris and silt.',
      category: 'Drainage & Flooding',
      department: 'Stormwater & Drainage',
      urgency: 'Critical',
      weightedPriorityScore: 91,
      status: 'open',
      lavaDecision: 'AUTO_DISPATCH',
      lat: 19.076,
      lng: 72.8777,
      address: 'Kurla West Junction, Mumbai',
      h3Cell: '88608b0e11fffff',
      channel: 'Voice',
      voiceTranscript:
        'The storm drain near Kurla West crossing is blocked and water is already covering the whole lane after rain.',
      imageUrl: '/src/assets/images/evidence_flooding_1797722954548.jpg',
      redactedImageUrl: '/src/assets/images/evidence_flooding_1797722954548.jpg',
      facesBlurred: 1,
      platesBlurred: 1,
      layaClassification: {
        model: 'laya-helium-fast',
        category: 'Drainage & Flooding',
        department: 'Stormwater & Drainage',
        urgency: 'Critical',
        weightedUrgency: 'Critical',
        multiDeptConflict: false,
        confidence: 0.96,
        estimatedCostUsd: 0.00018,
        latencyMs: 380,
        reasoning: 'Active roadway waterlogging around clogged curb grate during wet weather forecast.',
      },
      satelliteVerification: {
        verdict: 'verified',
        confidence: 0.89,
        notes: 'Urban intersection geometry and surrounding dense mid-rise blocks align with ground evidence.',
        satelliteUrl: '/api/satellite-image?lat=19.076&lng=72.8777&zoom=18',
        checkedAt: iso(now - 5 * DAY - 9 * HOUR),
      },
      duplicateMatch: {
        duplicateFound: false,
        maxSimilarity: 0.37,
        matchedComplaintId: null,
        vectorDimension: 768,
      },
      weather: {
        source: 'Baseline Cache',
        tempC: 27,
        humidity: 91,
        rainMm: 38.5,
        windKph: 24,
        condition: 'Heavy Rain',
        riskScore: 0.92,
      },
      explainability: {
        priorityReason:
          'Overdue 5-day SLA breach triggered automatic salary deduction notice and supervisor escalation.',
        confidence: 0.96,
        similarIncidentIds: [],
        evidenceSummary: [
          'Voice complaint transcribed and linked to geo-tagged photo',
          'Rainfall telemetry shows 38.5mm/24h accumulation',
          '19 nearby citizens confirmed hazard still exists',
        ],
        extendedThinkingUsed: false,
      },
      emergencyCount: 4,
      lastEmergencyAt: iso(now - 3 * HOUR),
      crowdStillExists: 19,
      crowdFixed: 1,
      slaDeadline: iso(now - 9 * HOUR), // Already overdue past 5 days!
      salaryDeductionUsd: 150,
      deductionTriggered: true,
      escalationLevel: 'Commissioner',
      createdAt: iso(now - 5 * DAY - 9 * HOUR),
      assignedOfficer: 'S. Nair',
    },
    {
      id: 'CR-40809D',
      citizenId: 'cit-dev',
      citizenName: 'dev.kulkarni',
      citizenTrustScore: 0.31,
      citizenRedDot: true,
      title: 'Overflowing dumpsters on alley corner',
      description:
        'Commercial trash bags overflowing behind brick building blocking sidewalk access. Claimed to be newly dumped this morning at central plaza.',
      category: 'Sanitation & Waste',
      department: 'Municipal Sanitation',
      urgency: 'Medium',
      weightedPriorityScore: 28,
      status: 'flagged',
      lavaDecision: 'FRAUD_FLAGGED',
      lat: 12.9716,
      lng: 77.5946,
      address: 'MG Road Service Lane, Bengaluru',
      h3Cell: '8861892425fffff',
      channel: 'WhatsApp/IVR',
      imageUrl: '/src/assets/images/evidence_garbage_1797722952544.jpg',
      redactedImageUrl: '/src/assets/images/evidence_garbage_1797722952544.jpg',
      facesBlurred: 3,
      platesBlurred: 0,
      layaClassification: {
        model: 'laya-helium-fast',
        category: 'Sanitation & Waste',
        department: 'Municipal Sanitation',
        urgency: 'Medium',
        weightedUrgency: 'Medium -> Downgraded (Low Trust History)',
        multiDeptConflict: false,
        confidence: 0.88,
        estimatedCostUsd: 0.00018,
        latencyMs: 344,
        reasoning: 'Waste accumulation detected, but weighted down due to prior verified fraud history.',
      },
      satelliteVerification: {
        verdict: 'mismatch',
        confidence: 0.79,
        notes: 'Reported coordinate points to a wide open park boulevard; uploaded photo depicts a narrow brick alley.',
        satelliteUrl: '/api/satellite-image?lat=12.9716&lng=77.5946&zoom=18',
        checkedAt: iso(now - 14 * HOUR),
      },
      duplicateMatch: {
        duplicateFound: true,
        maxSimilarity: 0.94,
        matchedComplaintId: 'CR-40112B',
        vectorDimension: 768,
      },
      weather: {
        source: 'Baseline Cache',
        tempC: 24,
        humidity: 58,
        rainMm: 0.4,
        windKph: 11,
        condition: 'Partly Cloudy',
        riskScore: 0.22,
      },
      explainability: {
        priorityReason:
          'Image embedding matched an earlier closed report (94% similarity) and citizen has 3 prior fraud flags.',
        confidence: 0.88,
        similarIncidentIds: ['CR-40112B'],
        evidenceSummary: [
          'Citizen flagged with red fraud history dot (31% trust)',
          'FAISS / embedding cosine similarity: 0.94 (duplicate alert)',
          'Satellite environment check returned mismatch',
        ],
        extendedThinkingUsed: false,
      },
      emergencyCount: 0,
      crowdStillExists: 0,
      crowdFixed: 3,
      slaDeadline: iso(now + 4 * DAY + 10 * HOUR),
      salaryDeductionUsd: 0,
      deductionTriggered: false,
      escalationLevel: 'Officer',
      createdAt: iso(now - 14 * HOUR),
    },
    {
      id: 'CR-40799C',
      citizenId: 'cit-maya',
      citizenName: 'maya.patel',
      citizenTrustScore: 0.94,
      citizenRedDot: false,
      title: 'Burst underground water main spraying roadway',
      description:
        'High-pressure municipal water pipe ruptured next to the concrete sidewalk and work zone cones, wasting thousands of liters and cracking surrounding asphalt.',
      category: 'Water Pipeline Leak',
      department: 'Water Supply Board',
      urgency: 'Critical',
      weightedPriorityScore: 93,
      status: 'open',
      lavaDecision: 'AUTO_DISPATCH',
      lat: 28.6139,
      lng: 77.209,
      address: 'Connaught Outer Circle, New Delhi',
      h3Cell: '883da11567fffff',
      channel: 'Web',
      imageUrl: '/src/assets/images/evidence_pipeline_1797722954242.jpg',
      redactedImageUrl: '/src/assets/images/evidence_pipeline_1797722954242.jpg',
      facesBlurred: 2,
      platesBlurred: 1,
      layaClassification: {
        model: 'laya-helium-fast',
        category: 'Water Pipeline Leak',
        department: 'Water Supply Board',
        urgency: 'Critical',
        weightedUrgency: 'Critical',
        multiDeptConflict: false,
        confidence: 0.95,
        estimatedCostUsd: 0.00018,
        latencyMs: 395,
        reasoning: 'Active pressurized water main leak posing immediate asphalt undermining and utility loss.',
      },
      satelliteVerification: {
        verdict: 'verified',
        confidence: 0.87,
        notes: 'Commercial avenue curb layout matches satellite footprint.',
        satelliteUrl: '/api/satellite-image?lat=28.6139&lng=77.209&zoom=18',
        checkedAt: iso(now - 1 * DAY),
      },
      duplicateMatch: {
        duplicateFound: false,
        maxSimilarity: 0.49,
        matchedComplaintId: null,
        vectorDimension: 768,
      },
      weather: {
        source: 'Baseline Cache',
        tempC: 21,
        humidity: 63,
        rainMm: 0.0,
        windKph: 9,
        condition: 'Clear',
        riskScore: 0.51,
      },
      explainability: {
        priorityReason: 'Pressurized utility rupture with risk of sinkhole formation under active bus corridor.',
        confidence: 0.95,
        similarIncidentIds: [],
        evidenceSummary: [
          'Citizen reliability score: 94%',
          '2 worker faces & 1 plate auto-redacted',
          'Active work-zone signage confirmed in frame',
        ],
        extendedThinkingUsed: false,
      },
      emergencyCount: 1,
      lastEmergencyAt: iso(now - 10 * HOUR),
      crowdStillExists: 8,
      crowdFixed: 0,
      slaDeadline: iso(now + 3 * DAY + 20 * HOUR),
      salaryDeductionUsd: 0,
      deductionTriggered: false,
      escalationLevel: 'Officer',
      createdAt: iso(now - 1 * DAY - 4 * HOUR),
      assignedOfficer: 'A. Sharma',
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud-1',
      complaintId: 'CR-40821A',
      actorName: 'Lava Decision Agent',
      actorRole: 'AI Agent',
      action: 'Multi-Department Escalation',
      notes: 'Extended Thinking flagged overlapping Water Supply & Roads ownership.',
      createdAt: iso(now - 2 * DAY - 12 * HOUR),
    },
    {
      id: 'aud-2',
      complaintId: 'CR-40755F',
      actorName: 'SLA Accountability Engine',
      actorRole: 'AI Agent',
      action: '5-Day SLA Missed — Salary Deduction Triggered',
      notes: '$150 penalty logged for Stormwater & Drainage queue; escalated to Commissioner.',
      createdAt: iso(now - 9 * HOUR),
    },
    {
      id: 'aud-3',
      complaintId: 'CR-40809D',
      actorName: 'Lava Decision Agent',
      actorRole: 'AI Agent',
      action: 'Fraud Flagged for HITL Review',
      notes: 'Image similarity 0.94 + satellite mismatch + citizen prior fraud history.',
      createdAt: iso(now - 14 * HOUR),
    },
  ];

  const traces: AgentTraceRun[] = [
    {
      id: 'tr-40821a',
      complaintId: 'CR-40821A',
      workflowName: 'civicresolve_laya_lava_graph',
      status: 'success',
      totalLatencyMs: 1480,
      estimatedCostUsd: 0.00072,
      createdAt: iso(now - 2 * DAY - 13 * HOUR),
      spans: [
        { node: 'privacy_redaction_node', latencyMs: 280, status: 'ok', detail: 'Blurred 2 faces, 1 vehicle plate' },
        { node: 'laya_instant_classifier', latencyMs: 612, status: 'ok', detail: 'Road & Pipeline Conflict (conf 0.93)' },
        { node: 'faiss_embedding_search', latencyMs: 112, status: 'ok', detail: 'Max cosine sim 0.42 (unique)' },
        { node: 'satellite_verification_node', latencyMs: 365, status: 'ok', detail: 'Verified urban arterial road' },
        { node: 'lava_decision_node', latencyMs: 111, status: 'ok', detail: 'Routed: MULTI_DEPT_ESCALATION' },
      ],
    },
    {
      id: 'tr-40809d',
      complaintId: 'CR-40809D',
      workflowName: 'civicresolve_laya_lava_graph',
      status: 'flagged',
      totalLatencyMs: 1124,
      estimatedCostUsd: 0.00018,
      createdAt: iso(now - 14 * HOUR),
      spans: [
        { node: 'privacy_redaction_node', latencyMs: 210, status: 'ok', detail: 'Blurred 3 faces, 0 plates' },
        { node: 'laya_instant_classifier', latencyMs: 344, status: 'ok', detail: 'Sanitation & Waste (weighted down)' },
        { node: 'faiss_embedding_search', latencyMs: 95, status: 'warning', detail: 'Duplicate alert: sim 0.94 -> CR-40112B' },
        { node: 'satellite_verification_node', latencyMs: 390, status: 'error', detail: 'Mismatch: open park vs brick alley' },
        { node: 'lava_decision_node', latencyMs: 85, status: 'warning', detail: 'Routed: FRAUD_FLAGGED (HITL)' },
      ],
      errorMessage: 'Evidence integrity violation detected across embedding similarity and satellite terrain check.',
    },
  ];

  return { citizens, complaints, auditLogs, traces, vectors: [] };
}

let cachedDb: DatabaseState | null = null;

export function getDb(): DatabaseState {
  if (cachedDb) return cachedDb;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      cachedDb = JSON.parse(raw) as DatabaseState;
      refreshSlaStatuses(cachedDb);
      return cachedDb;
    } catch {
      // Fallback to fresh seed if corrupted
    }
  }
  cachedDb = createSeedData();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: DatabaseState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  cachedDb = db;
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
}

export function refreshSlaStatuses(db: DatabaseState): void {
  const now = Date.now();
  for (const c of db.complaints) {
    if (c.status !== 'resolved' && c.status !== 'rejected_fraud') {
      const deadline = new Date(c.slaDeadline).getTime();
      if (now > deadline) {
        c.deductionTriggered = true;
        if (c.salaryDeductionUsd < 150) {
          c.salaryDeductionUsd = 150;
        }
        c.escalationLevel = 'Commissioner';
      }
    }
  }
}

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/**
 * Best-effort async mirror to Supabase REST API if user configured SUPABASE_URL & key.
 */
export async function syncComplaintToSupabase(complaint: Complaint): Promise<void> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    await fetch(`${url.replace(/\/$/, '')}/rest/v1/complaints`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        id: complaint.id,
        citizen_id: complaint.citizenId,
        citizen_name: complaint.citizenName,
        title: complaint.title,
        description: complaint.description,
        category: complaint.category,
        department: complaint.department,
        urgency: complaint.urgency,
        status: complaint.status,
        lava_decision: complaint.lavaDecision,
        lat: complaint.lat,
        lng: complaint.lng,
        address: complaint.address,
        emergency_count: complaint.emergencyCount,
        salary_deduction_usd: complaint.salaryDeductionUsd,
        sla_deadline: complaint.slaDeadline,
      }),
    });
  } catch {
    // Non-fatal mirror failure; local DB remains authoritative.
  }
}
