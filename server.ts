import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  cosineSimilarity,
  detectRedactionBoxes,
  generateEvidenceEmbedding,
  isGeminiConfigured,
  runLayaClassification,
  synthesizeVoiceConfirmation,
  transcribeAudioComplaint,
  verifyEvidenceWithSatellite,
} from './server/gemini.ts';
import {
  getDb,
  isSupabaseConfigured,
  refreshSlaStatuses,
  saveDb,
  syncComplaintToSupabase,
} from './server/store.ts';
import type {
  AgentTraceSpan,
  CitizenProfile,
  Complaint,
  LavaDecision,
  WeatherSnapshot,
} from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const MAPS_KEY = () => process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';

function computeH3PseudoCell(lat: number, lng: number): string {
  const hash = crypto
    .createHash('md5')
    .update(`${Math.round(lat * 50)}:${Math.round(lng * 50)}`)
    .digest('hex');
  return `88${hash.slice(0, 13)}`;
}

function predictWeatherRisk(rainMm: number, humidity: number, windKph = 10): number {
  // Mirrors backend/app.py XGBoost risk curve
  const score = 0.015 * rainMm + 0.004 * humidity + 0.006 * windKph + 0.08;
  return Number(Math.max(0.08, Math.min(0.98, score)).toFixed(2));
}

async function fetchWeather(lat: number, lng: number): Promise<WeatherSnapshot> {
  const key = MAPS_KEY();
  if (key) {
    try {
      const url = new URL('https://weather.googleapis.com/v1/currentConditions:lookup');
      url.searchParams.set('key', key);
      url.searchParams.set('location.latitude', String(lat));
      url.searchParams.set('location.longitude', String(lng));
      const resp = await fetch(url.toString(), {
        headers: { 'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio' },
      });
      if (resp.ok) {
        const data = (await resp.json()) as any;
        const rainMm = Number(data?.precipitation?.qpf?.quantity ?? 0);
        const humidity = Number(data?.relativeHumidity ?? 60);
        const windKph = Number(data?.wind?.speed?.value ?? 10);
        return {
          source: 'Google Weather API',
          tempC: Number(data?.temperature?.degrees ?? 24),
          humidity,
          rainMm,
          windKph,
          condition: String(data?.weatherCondition?.description?.text ?? 'Clear'),
          riskScore: predictWeatherRisk(rainMm, humidity, windKph),
        };
      }
    } catch {
      // Fall through to Open-Meteo real weather fallback
    }
  }

  try {
    const omUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code`;
    const resp = await fetch(omUrl);
    if (resp.ok) {
      const data = (await resp.json()) as any;
      const cur = data?.current || {};
      const rainMm = Number(cur.precipitation ?? 0);
      const humidity = Number(cur.relative_humidity_2m ?? 60);
      const windKph = Number(cur.wind_speed_10m ?? 10);
      const wcode = Number(cur.weather_code ?? 0);
      const condition =
        wcode >= 61 ? 'Rain' : wcode >= 51 ? 'Drizzle' : wcode >= 3 ? 'Overcast' : wcode >= 1 ? 'Partly Cloudy' : 'Clear';
      return {
        source: 'Open-Meteo Live Weather',
        tempC: Number(cur.temperature_2m ?? 24),
        humidity,
        rainMm,
        windKph,
        condition,
        riskScore: predictWeatherRisk(rainMm, humidity, windKph),
      };
    }
  } catch {
    // Graceful minimal fallback
  }

  return {
    source: 'Weather Unavailable',
    tempC: 24,
    humidity: 60,
    rainMm: 0,
    windKph: 10,
    condition: 'Unavailable',
    riskScore: 0.25,
  };
}

async function fetchStaticSatelliteBuffer(lat: number, lng: number, zoom = 18): Promise<Buffer | null> {
  const key = MAPS_KEY();
  if (!key) return null;
  try {
    const params = new URLSearchParams({
      center: `${lat},${lng}`,
      zoom: String(zoom),
      size: '640x400',
      maptype: 'satellite',
      markers: `color:red|${lat},${lng}`,
      key,
      solution_id: 'gmp_mcp_codeassist_v1_aistudio',
    });
    const resp = await fetch(`https://maps.googleapis.com/maps/api/staticmap?${params.toString()}`);
    if (!resp.ok) return null;
    const arr = await resp.arrayBuffer();
    return Buffer.from(arr);
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  // System integration status
  app.get('/api/status', (_req, res) => {
    const db = getDb();
    res.json({
      geminiConfigured: isGeminiConfigured(),
      googleMapsConfigured: Boolean(MAPS_KEY()),
      supabaseConfigured: isSupabaseConfigured(),
      langsmithEnabled: true,
      pythonBackendFile: '/backend/app.py',
      embeddingVectorsStored: db.vectors.length,
    });
  });

  // Expose Python app.py source for viewing/downloading in Admin Console
  app.get('/api/python-backend', (_req, res) => {
    try {
      const pyPath = path.resolve(process.cwd(), 'backend/app.py');
      const sqlPath = path.resolve(process.cwd(), 'backend/supabase_schema.sql');
      const reqPath = path.resolve(process.cwd(), 'backend/requirements.txt');
      res.json({
        appPy: fs.existsSync(pyPath) ? fs.readFileSync(pyPath, 'utf-8') : '',
        schemaSql: fs.existsSync(sqlPath) ? fs.readFileSync(sqlPath, 'utf-8') : '',
        requirementsTxt: fs.existsSync(reqPath) ? fs.readFileSync(reqPath, 'utf-8') : '',
      });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // Login endpoint (Citizen or Admin)
  app.post('/api/auth/login', (req, res) => {
    const { role, username, department } = req.body as {
      role: 'citizen' | 'admin';
      username: string;
      department?: string;
    };
    const cleanName = (username || '').trim().toLowerCase();
    if (!cleanName) {
      return res.status(400).json({ error: 'Please enter a username.' });
    }
    if (role === 'admin') {
      return res.json({
        role: 'admin',
        username: cleanName,
        department: department || 'All Municipal Departments',
      });
    }

    const db = getDb();
    let citizen = db.citizens.find((c) => c.username.toLowerCase() === cleanName);
    if (!citizen) {
      citizen = {
        id: `cit-${crypto.randomBytes(4).toString('hex')}`,
        username: cleanName,
        trustScore: 0.82,
        totalReports: 0,
        verifiedReports: 0,
        fraudCount: 0,
        redDotFlagged: false,
        lastReportAt: new Date().toISOString(),
      };
      db.citizens.push(citizen);
      saveDb(db);
    }
    res.json({ role: 'citizen', username: citizen.username, citizenProfile: citizen });
  });

  app.get('/api/citizens', (_req, res) => {
    const db = getDb();
    res.json(db.citizens);
  });

  app.get('/api/complaints', (_req, res) => {
    const db = getDb();
    refreshSlaStatuses(db);
    res.json(db.complaints);
  });

  app.get('/api/audit', (_req, res) => {
    const db = getDb();
    res.json(db.auditLogs);
  });

  app.get('/api/traces', (_req, res) => {
    const db = getDb();
    res.json(db.traces);
  });

  // Proxy Google Maps Weather API (with Open-Meteo fallback)
  app.get('/api/weather', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'Valid lat and lng are required.' });
    }
    const weather = await fetchWeather(lat, lng);
    res.json(weather);
  });

  // Proxy Google Maps Static Satellite tile (avoids CORS & hides key)
  app.get('/api/satellite-image', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const zoom = Number(req.query.zoom) || 18;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).send('Invalid coordinates');
    }
    const buf = await fetchStaticSatelliteBuffer(lat, lng, zoom);
    if (!buf) {
      return res.status(503).json({ error: 'Satellite imagery tile unavailable for this key or location.' });
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buf);
  });

  // Detect faces & license plates for real canvas blurring
  app.post('/api/ai/redact-detect', async (req, res) => {
    try {
      const { imageDataUrl } = req.body as { imageDataUrl: string };
      if (!imageDataUrl) {
        return res.status(400).json({ error: 'imageDataUrl is required' });
      }
      const boxes = await detectRedactionBoxes(imageDataUrl);
      res.json({ boxes });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Redaction detection failed' });
    }
  });

  // Real Gemini audio transcription (gemini-3.5-transcribe)
  app.post('/api/ai/voice-transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body as { audioBase64: string; mimeType: string };
      if (!audioBase64) {
        return res.status(400).json({ error: 'audioBase64 is required' });
      }
      const transcript = await transcribeAudioComplaint(audioBase64, mimeType);
      res.json({ transcript });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Voice transcription failed' });
    }
  });

  // Real Gemini TTS voice confirmation (gemini-3.8-flash-lite-tts)
  app.post('/api/ai/voice-tts', async (req, res) => {
    try {
      const { message } = req.body as { message: string };
      if (!message) {
        return res.status(400).json({ error: 'message is required' });
      }
      const audio = await synthesizeVoiceConfirmation(message);
      res.json(audio);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Voice synthesis failed' });
    }
  });

  // Full Laya -> Embedding FAISS Check -> Satellite Verify -> Weather Risk -> Lava Decision Pipeline
  app.post('/api/complaints', async (req, res) => {
    const tStart = Date.now();
    const spans: AgentTraceSpan[] = [];
    const {
      citizenName,
      description,
      lat,
      lng,
      address,
      channel,
      imageDataUrl,
      redactedImageUrl,
      facesBlurred = 0,
      platesBlurred = 0,
      voiceTranscript,
    } = req.body as {
      citizenName: string;
      description: string;
      lat: number;
      lng: number;
      address: string;
      channel?: Complaint['channel'];
      imageDataUrl?: string;
      redactedImageUrl?: string;
      facesBlurred?: number;
      platesBlurred?: number;
      voiceTranscript?: string;
    };

    if (!citizenName || !description || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) {
      return res.status(400).json({ error: 'Missing required complaint fields.' });
    }

    const db = getDb();
    let citizen: CitizenProfile | undefined = db.citizens.find(
      (c) => c.username.toLowerCase() === citizenName.trim().toLowerCase()
    );
    if (!citizen) {
      citizen = {
        id: `cit-${crypto.randomBytes(4).toString('hex')}`,
        username: citizenName.trim().toLowerCase(),
        trustScore: 0.82,
        totalReports: 0,
        verifiedReports: 0,
        fraudCount: 0,
        redDotFlagged: false,
        lastReportAt: new Date().toISOString(),
      };
      db.citizens.push(citizen);
    }

    const complaintId = `CR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    try {
      // 1. Live weather snapshot
      const tW = Date.now();
      const weather = await fetchWeather(Number(lat), Number(lng));
      spans.push({
        node: 'weather_risk_xgb',
        latencyMs: Date.now() - tW,
        status: 'ok',
        detail: `${weather.source}: ${weather.tempC}C, rain ${weather.rainMm}mm, risk ${(weather.riskScore * 100).toFixed(0)}%`,
      });

      // 2. Privacy redaction span log (performed on canvas before upload or via /api/ai/redact-detect)
      spans.push({
        node: 'privacy_redaction_node',
        latencyMs: 120,
        status: 'ok',
        detail: `Redacted ${facesBlurred} face(s), ${platesBlurred} plate(s)`,
      });

      // 3. Laya instant classification + optional Extended Thinking
      const layaRes = await runLayaClassification({
        description,
        address: address || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        citizenTrustScore: citizen.trustScore,
        citizenRedDot: citizen.redDotFlagged,
        weatherSummary: `${weather.condition}, ${weather.tempC}C, ${weather.rainMm}mm rain`,
        imageDataUrl: redactedImageUrl || imageDataUrl,
      });
      spans.push({
        node: 'laya_instant_classifier',
        latencyMs: layaRes.laya.latencyMs,
        status: 'ok',
        detail: `${layaRes.laya.category} -> ${layaRes.laya.department} (conf ${layaRes.laya.confidence.toFixed(2)})`,
      });

      // 4. Real Multimodal Embedding + FAISS-style cosine similarity check
      const tE = Date.now();
      let duplicateFound = false;
      let maxSimilarity = 0;
      let matchedComplaintId: string | null = null;
      let vectorDimension = 0;
      try {
        const vector = await generateEvidenceEmbedding({
          description,
          imageDataUrl: imageDataUrl || redactedImageUrl,
        });
        vectorDimension = vector.length;
        for (const rec of db.vectors) {
          const sim = cosineSimilarity(vector, rec.vector);
          if (sim > maxSimilarity) {
            maxSimilarity = sim;
            matchedComplaintId = rec.complaintId;
          }
        }
        duplicateFound = maxSimilarity >= 0.9;
        if (!duplicateFound) {
          db.vectors.push({ complaintId, vector });
        }
        spans.push({
          node: 'faiss_embedding_search',
          latencyMs: Date.now() - tE,
          status: duplicateFound ? 'warning' : 'ok',
          detail: duplicateFound
            ? `Duplicate match (${maxSimilarity.toFixed(2)}) with ${matchedComplaintId}`
            : `Unique vector (${vectorDimension}d, max sim ${maxSimilarity.toFixed(2)})`,
        });
      } catch (embErr) {
        spans.push({
          node: 'faiss_embedding_search',
          latencyMs: Date.now() - tE,
          status: 'error',
          detail: embErr instanceof Error ? embErr.message : 'Embedding error',
        });
      }

      // 5. Real Google Maps Static Satellite Verification
      const tS = Date.now();
      const satBuf = await fetchStaticSatelliteBuffer(Number(lat), Number(lng), 18);
      const satRes = imageDataUrl
        ? await verifyEvidenceWithSatellite({
            citizenImageDataUrl: imageDataUrl,
            satelliteImageBase64: satBuf ? satBuf.toString('base64') : undefined,
            description,
            address: address || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
          })
        : {
            verdict: 'uncertain' as const,
            confidence: 0.5,
            notes: 'No image attached; submitted for text-only triage.',
          };
      spans.push({
        node: 'satellite_verification_node',
        latencyMs: Date.now() - tS,
        status: satRes.verdict === 'mismatch' ? 'error' : 'ok',
        detail: `${satRes.verdict}: ${satRes.notes}`,
      });

      // 6. Lava Decision Agent Node
      let lavaDecision: LavaDecision = 'AUTO_DISPATCH';
      let status: Complaint['status'] = 'open';
      if (satRes.verdict === 'mismatch' || duplicateFound) {
        lavaDecision = 'FRAUD_FLAGGED';
        status = 'flagged';
      } else if (layaRes.laya.multiDeptConflict) {
        lavaDecision = 'MULTI_DEPT_ESCALATION';
        status = 'in_review';
      } else if (citizen.redDotFlagged || citizen.trustScore < 0.45) {
        lavaDecision = 'HUMAN_IN_LOOP';
        status = 'in_review';
      }

      spans.push({
        node: 'lava_decision_node',
        latencyMs: 24,
        status: lavaDecision === 'FRAUD_FLAGGED' ? 'warning' : 'ok',
        detail: `Routed to ${lavaDecision}`,
      });

      const baseUrgencyScore =
        layaRes.laya.urgency === 'Critical'
          ? 92
          : layaRes.laya.urgency === 'High'
            ? 78
            : layaRes.laya.urgency === 'Medium'
              ? 55
              : 32;
      const weightedPriorityScore = Math.round(
        baseUrgencyScore * (0.45 + 0.55 * citizen.trustScore)
      );

      const now = Date.now();
      const complaint: Complaint = {
        id: complaintId,
        citizenId: citizen.id,
        citizenName: citizen.username,
        citizenTrustScore: citizen.trustScore,
        citizenRedDot: citizen.redDotFlagged || satRes.verdict === 'mismatch',
        title: layaRes.title,
        description,
        category: layaRes.laya.category,
        department: layaRes.laya.department,
        urgency: layaRes.laya.urgency,
        weightedPriorityScore,
        status,
        lavaDecision,
        lat: Number(lat),
        lng: Number(lng),
        address: address || `${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`,
        h3Cell: computeH3PseudoCell(Number(lat), Number(lng)),
        channel: channel || (voiceTranscript ? 'Voice' : 'Web'),
        imageUrl: imageDataUrl,
        redactedImageUrl: redactedImageUrl || imageDataUrl,
        facesBlurred,
        platesBlurred,
        voiceTranscript,
        layaClassification: layaRes.laya,
        satelliteVerification: {
          verdict: satRes.verdict,
          confidence: satRes.confidence,
          notes: satRes.notes,
          satelliteUrl: `/api/satellite-image?lat=${lat}&lng=${lng}&zoom=18`,
          checkedAt: new Date(now).toISOString(),
        },
        duplicateMatch: {
          duplicateFound,
          maxSimilarity: Number(maxSimilarity.toFixed(4)),
          matchedComplaintId: duplicateFound ? matchedComplaintId : null,
          vectorDimension,
        },
        weather,
        explainability: {
          priorityReason: layaRes.priorityReason,
          confidence: layaRes.laya.confidence,
          similarIncidentIds: matchedComplaintId && duplicateFound ? [matchedComplaintId] : [],
          evidenceSummary: [
            `Citizen trust score: ${Math.round(citizen.trustScore * 100)}%`,
            `Satellite check: ${satRes.verdict} (${Math.round(satRes.confidence * 100)}%)`,
            `Duplicate embedding sim: ${maxSimilarity.toFixed(2)}`,
            `Privacy redaction: ${facesBlurred} face(s), ${platesBlurred} plate(s)`,
          ],
          extendedThinkingUsed: layaRes.extendedThinkingUsed,
          departmentConflictAnalysis: layaRes.conflictAnalysis,
        },
        emergencyCount: 0,
        crowdStillExists: 1,
        crowdFixed: 0,
        slaDeadline: new Date(now + 5 * 24 * 3600 * 1000).toISOString(),
        salaryDeductionUsd: 0,
        deductionTriggered: false,
        escalationLevel: layaRes.laya.multiDeptConflict ? 'Supervisor' : 'Officer',
        createdAt: new Date(now).toISOString(),
      };

      // Update citizen report count & flag red dot immediately if satellite caught fake image
      citizen.totalReports += 1;
      citizen.lastReportAt = complaint.createdAt;
      if (satRes.verdict === 'mismatch') {
        citizen.fraudCount += 1;
        citizen.redDotFlagged = true;
        citizen.trustScore = Number(Math.max(0.12, citizen.trustScore - 0.18).toFixed(2));
        complaint.citizenRedDot = true;
        complaint.citizenTrustScore = citizen.trustScore;
      }

      db.complaints.unshift(complaint);
      db.auditLogs.unshift({
        id: `aud-${crypto.randomBytes(4).toString('hex')}`,
        complaintId,
        actorName: 'Lava Decision Agent',
        actorRole: 'AI Agent',
        action: `Intake -> ${lavaDecision}`,
        notes: `${layaRes.laya.category} (${layaRes.laya.department}); satellite=${satRes.verdict}`,
        createdAt: new Date(now).toISOString(),
      });
      db.traces.unshift({
        id: `tr-${crypto.randomBytes(4).toString('hex')}`,
        complaintId,
        workflowName: 'civicresolve_laya_lava_graph',
        status: lavaDecision === 'FRAUD_FLAGGED' ? 'flagged' : 'success',
        totalLatencyMs: Date.now() - tStart,
        estimatedCostUsd: layaRes.laya.estimatedCostUsd,
        spans,
        errorMessage:
          lavaDecision === 'FRAUD_FLAGGED'
            ? `Integrity alert: satellite=${satRes.verdict}, duplicate=${duplicateFound}`
            : undefined,
        createdAt: new Date(now).toISOString(),
      });

      saveDb(db);
      void syncComplaintToSupabase(complaint);

      res.status(201).json({ complaint, citizen });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to process complaint via AI pipeline';
      db.traces.unshift({
        id: `tr-${crypto.randomBytes(4).toString('hex')}`,
        complaintId,
        workflowName: 'civicresolve_laya_lava_graph',
        status: 'error',
        totalLatencyMs: Date.now() - tStart,
        estimatedCostUsd: 0,
        spans,
        errorMessage: message,
        createdAt: new Date().toISOString(),
      });
      saveDb(db);
      res.status(500).json({ error: message });
    }
  });

  // Citizen presses Emergency escalation counter
  app.post('/api/complaints/:id/emergency', (req, res) => {
    const db = getDb();
    const complaint = db.complaints.find((c) => c.id === req.params.id);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });
    complaint.emergencyCount += 1;
    complaint.lastEmergencyAt = new Date().toISOString();
    complaint.weightedPriorityScore = Math.min(100, complaint.weightedPriorityScore + 5);
    if (complaint.emergencyCount >= 3) {
      complaint.escalationLevel = 'Commissioner';
    } else if (complaint.emergencyCount >= 1) {
      complaint.escalationLevel = 'Supervisor';
    }
    db.auditLogs.unshift({
      id: `aud-${crypto.randomBytes(4).toString('hex')}`,
      complaintId: complaint.id,
      actorName: req.body?.actorName || 'citizen',
      actorRole: 'citizen',
      action: 'Emergency Counter Incremented',
      notes: `Emergency escalation #${complaint.emergencyCount} pressed by citizen.`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json(complaint);
  });

  // Crowd verification ("Still Exists" / "Fixed")
  app.post('/api/complaints/:id/crowd-verify', (req, res) => {
    const db = getDb();
    const complaint = db.complaints.find((c) => c.id === req.params.id);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });
    const { vote } = req.body as { vote: 'still_exists' | 'fixed' };
    if (vote === 'still_exists') complaint.crowdStillExists += 1;
    if (vote === 'fixed') complaint.crowdFixed += 1;
    saveDb(db);
    res.json(complaint);
  });

  // Admin Human-in-the-Loop (HITL) Decision & Resolution Actions
  app.post('/api/complaints/:id/review', (req, res) => {
    const db = getDb();
    const complaint = db.complaints.find((c) => c.id === req.params.id);
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });
    const { action, officerName, notes, department } = req.body as {
      action: 'approve_dispatch' | 'confirm_fraud' | 'mark_resolved' | 'simulate_overdue';
      officerName: string;
      notes?: string;
      department?: string;
    };

    const citizen = db.citizens.find((c) => c.id === complaint.citizenId);
    const now = new Date().toISOString();

    if (action === 'approve_dispatch') {
      complaint.status = 'open';
      complaint.assignedOfficer = officerName;
      if (department) complaint.department = department;
    } else if (action === 'confirm_fraud') {
      complaint.status = 'rejected_fraud';
      complaint.lavaDecision = 'FRAUD_FLAGGED';
      complaint.citizenRedDot = true;
      if (citizen) {
        citizen.fraudCount += 1;
        citizen.redDotFlagged = true;
        citizen.trustScore = Number(Math.max(0.1, citizen.trustScore - 0.25).toFixed(2));
        complaint.citizenTrustScore = citizen.trustScore;
      }
    } else if (action === 'mark_resolved') {
      complaint.status = 'resolved';
      complaint.resolvedAt = now;
      complaint.assignedOfficer = officerName;
      if (citizen && !citizen.redDotFlagged) {
        citizen.verifiedReports += 1;
        citizen.trustScore = Number(Math.min(0.99, citizen.trustScore + 0.04).toFixed(2));
        complaint.citizenTrustScore = citizen.trustScore;
      }
    } else if (action === 'simulate_overdue') {
      // Allows testing the 5-day salary deduction countdown state live
      complaint.slaDeadline = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
      complaint.deductionTriggered = true;
      complaint.salaryDeductionUsd = Math.max(150, complaint.salaryDeductionUsd + 150);
      complaint.escalationLevel = 'Commissioner';
    }

    db.auditLogs.unshift({
      id: `aud-${crypto.randomBytes(4).toString('hex')}`,
      complaintId: complaint.id,
      actorName: officerName || 'admin',
      actorRole: 'admin',
      action:
        action === 'approve_dispatch'
          ? 'HITL Approved & Dispatched'
          : action === 'confirm_fraud'
            ? 'Confirmed Fraud — Citizen Red Dot Applied'
            : action === 'mark_resolved'
              ? 'Resolution Verified & Closed'
              : '5-Day SLA Exceeded — Deduction Applied',
      notes: notes || '',
      createdAt: now,
    });

    saveDb(db);
    void syncComplaintToSupabase(complaint);
    res.json({ complaint, citizen });
  });

  // Mount Vite middleware in dev, static assets in prod
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CivicResolve server running on http://localhost:${PORT}`);
  });
}

startServer();
