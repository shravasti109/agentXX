import { GoogleGenAI } from '@google/genai';
import type { LayaClassification, RedactionBox } from '../src/types.ts';

const apiKey = process.env.GEMINI_API_KEY || '';

export const ai = new GoogleGenAI({
  apiKey,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client required for gemini-3.5-transcribe and gemini-3.8-flash-lite-tts
export const audioAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function parseBase64DataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  if (!dataUrl) return null;
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: 'image/jpeg', data: dataUrl };
}

/**
 * Laya Instant Classification + Optional Extended Thinking for Multi-Department Conflicts
 */
export async function runLayaClassification(params: {
  description: string;
  address: string;
  citizenTrustScore: number;
  citizenRedDot: boolean;
  weatherSummary?: string;
  imageDataUrl?: string;
}): Promise<{
  laya: LayaClassification;
  title: string;
  priorityReason: string;
  conflictAnalysis?: string;
  extendedThinkingUsed: boolean;
}> {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_API_KEY is not configured in Secrets.');
  }
  const t0 = Date.now();
  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [];

  const parsedImg = params.imageDataUrl ? parseBase64DataUrl(params.imageDataUrl) : null;
  if (parsedImg && parsedImg.data.length > 50) {
    inputBlocks.push({
      type: 'image',
      mime_type: parsedImg.mimeType,
      data: parsedImg.data,
    });
  }

  const needsDeepThinking =
    /pipeline|construction|drain|water|electric|cable|bridge|school|hospital/i.test(params.description) &&
    params.description.split(/\s+/).length >= 8;

  inputBlocks.push({
    type: 'text',
    text: `You are Laya, a fast, low-cost municipal civic complaint intake classifier.
Analyze this citizen report and return structured triage data.
Location: ${params.address || 'Unknown coordinates'}
Weather context: ${params.weatherSummary || 'Normal'}
Citizen trust score (0-1): ${params.citizenTrustScore.toFixed(2)} (prior fraud flag: ${params.citizenRedDot ? 'YES' : 'NO'})
Complaint description: "${params.description}"

Identify:
- A crisp 4-8 word case title
- Primary category (e.g., Road Damage / Pothole, Drainage & Flooding, Water Pipeline Leak, Sanitation & Waste, Electrical & Streetlight, Public Safety)
- Responsible primary municipal department
- Whether there is a multi-department conflict (for example, a pothole right next to a water pipeline construction site needs both Water & Roads)
- Secondary department if conflict exists
- Objective urgency (Critical, High, Medium, or Low)
- Clear explainability reasoning for officers (why urgency & department were chosen)
- If multiDeptConflict is true, write a concise conflictAnalysis explaining root cause & joint routing.`,
  });

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: inputBlocks,
    store: false,
    generation_config: {
      thinking_level: needsDeepThinking ? 'high' : 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          category: { type: 'string' },
          department: { type: 'string' },
          secondaryDepartment: { type: 'string' },
          urgency: { type: 'string', enum: ['Critical', 'High', 'Medium', 'Low'] },
          multiDeptConflict: { type: 'boolean' },
          confidence: { type: 'number' },
          reasoning: { type: 'string' },
          priorityReason: { type: 'string' },
          conflictAnalysis: { type: 'string' },
        },
        required: [
          'title',
          'category',
          'department',
          'urgency',
          'multiDeptConflict',
          'confidence',
          'reasoning',
          'priorityReason',
        ],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Laya model returned an empty classification response.');
  }
  const parsed = JSON.parse(rawText) as {
    title: string;
    category: string;
    department: string;
    secondaryDepartment?: string;
    urgency: 'Critical' | 'High' | 'Medium' | 'Low';
    multiDeptConflict: boolean;
    confidence: number;
    reasoning: string;
    priorityReason: string;
    conflictAnalysis?: string;
  };

  const latencyMs = Date.now() - t0;
  const weightedUrgency =
    params.citizenRedDot || params.citizenTrustScore < 0.45
      ? `${parsed.urgency} -> Downgraded (Low Trust History)`
      : parsed.urgency;

  return {
    title: parsed.title,
    priorityReason: parsed.priorityReason,
    conflictAnalysis: parsed.conflictAnalysis,
    extendedThinkingUsed: needsDeepThinking,
    laya: {
      model: needsDeepThinking ? 'laya-helium-extended' : 'laya-helium-fast',
      category: parsed.category,
      department: parsed.department,
      secondaryDepartment: parsed.secondaryDepartment,
      urgency: parsed.urgency,
      weightedUrgency,
      multiDeptConflict: parsed.multiDeptConflict,
      confidence: Math.max(0.5, Math.min(0.99, Number(parsed.confidence) || 0.86)),
      estimatedCostUsd: needsDeepThinking ? 0.00072 : 0.00018,
      latencyMs,
      reasoning: parsed.reasoning,
    },
  };
}

/**
 * Privacy Redaction Box Detector: finds faces & vehicle license plates (0..1000 normalized coords)
 */
export async function detectRedactionBoxes(imageDataUrl: string): Promise<RedactionBox[]> {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_API_KEY is not configured in Secrets.');
  }
  const parsed = parseBase64DataUrl(imageDataUrl);
  if (!parsed) return [];

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    store: false,
    generation_config: { thinking_level: 'low' },
    input: [
      {
        type: 'image',
        mime_type: parsed.mimeType,
        data: parsed.data,
      },
      {
        type: 'text',
        text: `Detect every visible human face and every visible vehicle license plate / number plate in this image for privacy blurring.
Return normalized bounding boxes using 0 to 1000 integers where (0,0) is top-left and (1000,1000) is bottom-right.
If none are visible, return an empty array.`,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          boxes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                type: { type: 'string', enum: ['face', 'license_plate'] },
                ymin: { type: 'integer' },
                xmin: { type: 'integer' },
                ymax: { type: 'integer' },
                xmax: { type: 'integer' },
              },
              required: ['type', 'ymin', 'xmin', 'ymax', 'xmax'],
            },
          },
        },
        required: ['boxes'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) return [];
  const data = JSON.parse(text) as { boxes: RedactionBox[] };
  return (data.boxes || []).filter(
    (b) => b.ymax > b.ymin && b.xmax > b.xmin && b.xmin >= 0 && b.ymin >= 0 && b.xmax <= 1000 && b.ymax <= 1000
  );
}

/**
 * Satellite Image Evidence Verification: compares citizen photo against real Google Maps Satellite tile
 */
export async function verifyEvidenceWithSatellite(params: {
  citizenImageDataUrl: string;
  satelliteImageBase64?: string;
  description: string;
  address: string;
}): Promise<{
  verdict: 'verified' | 'uncertain' | 'mismatch';
  confidence: number;
  notes: string;
}> {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_API_KEY is not configured in Secrets.');
  }
  const parsedCitizen = parseBase64DataUrl(params.citizenImageDataUrl);
  if (!parsedCitizen) {
    return { verdict: 'uncertain', confidence: 0.5, notes: 'No citizen photo supplied for visual check.' };
  }

  const input: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [
    {
      type: 'image',
      mime_type: parsedCitizen.mimeType,
      data: parsedCitizen.data,
    },
  ];

  if (params.satelliteImageBase64) {
    input.push({
      type: 'image',
      mime_type: 'image/png',
      data: params.satelliteImageBase64,
    });
  }

  input.push({
    type: 'text',
    text: params.satelliteImageBase64
      ? `Image 1 is a citizen-uploaded civic complaint photo. Image 2 is a Google Maps overhead satellite view of the reported GPS location (${params.address}).
Complaint claim: "${params.description}".
Verify whether Image 1 is plausible, real-world civic evidence consistent with Image 2's environment (roads, intersections, urban density, parks, buildings, water, open ground). Also check if Image 1 appears blatantly fake, AI-generated, a meme, a screenshot of a screen, or unrelated to the outdoor claim.
Return:
- verdict: "verified" if authentic & consistent, "mismatch" if fake/unrelated/contradicts satellite terrain, "uncertain" if ambiguous due to camera angle or tree cover.
- confidence: 0.0 to 1.0
- notes: 1-2 crisp sentences explaining the visual check.`
      : `Image 1 is a citizen-uploaded civic complaint photo claimed at (${params.address}).
Complaint claim: "${params.description}".
No satellite tile was available, so inspect Image 1 directly for authenticity (is it a real outdoor civic issue photo, or a fake image, meme, indoor photo, or screen capture?).
Return verdict ("verified", "uncertain", or "mismatch"), confidence (0-1), and concise 1-2 sentence notes.`,
  });

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    store: false,
    generation_config: { thinking_level: 'medium' },
    input,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          verdict: { type: 'string', enum: ['verified', 'uncertain', 'mismatch'] },
          confidence: { type: 'number' },
          notes: { type: 'string' },
        },
        required: ['verdict', 'confidence', 'notes'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Empty satellite verification output.');
  }
  return JSON.parse(text) as {
    verdict: 'verified' | 'uncertain' | 'mismatch';
    confidence: number;
    notes: string;
  };
}

/**
 * Real Multimodal Embedding via gemini-embedding-2 (used for FAISS-style cosine duplicate search)
 */
export async function generateEvidenceEmbedding(params: {
  description: string;
  imageDataUrl?: string;
}): Promise<number[]> {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_API_KEY is not configured in Secrets.');
  }
  const contents: Array<string | { inlineData: { data: string; mimeType: string } }> = [
    params.description.slice(0, 600) || 'civic complaint evidence',
  ];
  if (params.imageDataUrl) {
    const parsed = parseBase64DataUrl(params.imageDataUrl);
    if (parsed && parsed.data.length > 50) {
      contents.push({
        inlineData: {
          data: parsed.data,
          mimeType: parsed.mimeType,
        },
      });
    }
  }
  const result = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents,
  });
  // Average returned embedding vectors if both text & image returned separately
  const embeddings = result.embeddings || [];
  if (embeddings.length === 0 || !embeddings[0]?.values) {
    throw new Error('Embedding model returned no vector values.');
  }
  if (embeddings.length === 1) {
    return embeddings[0].values;
  }
  const dim = embeddings[0].values.length;
  const combined = new Array<number>(dim).fill(0);
  for (const emb of embeddings) {
    const vals = emb.values || [];
    for (let i = 0; i < dim; i++) {
      combined[i] += (vals[i] || 0) / embeddings.length;
    }
  }
  return combined;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

/**
 * Audio Transcription (gemini-3.5-transcribe on v1beta)
 */
export async function transcribeAudioComplaint(audioBase64: string, mimeType: string): Promise<string> {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_API_KEY is not configured in Secrets.');
  }
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: audioBase64,
        mime_type: mimeType || 'audio/webm',
      },
      {
        type: 'text',
        text: 'Transcribe this citizen civic complaint clearly and accurately. Output only the transcript.',
      },
    ],
    store: false,
  });
  return interaction.output_text?.trim() || '';
}

/**
 * Voice Confirmation Speech Synthesis (gemini-3.8-flash-lite-tts on v1beta)
 */
export async function synthesizeVoiceConfirmation(message: string): Promise<{ data: string; mimeType: string }> {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_API_KEY is not configured in Secrets.');
  }
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: message,
        annotations: [
          {
            type: 'speech_metadata',
            style: 'Calm, helpful civic service operator',
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: 'en-US',
          voice: 'Kore',
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('TTS model returned no audio data.');
  }
  return { data: audio.data, mimeType: audio.mime_type || 'audio/wav' };
}
