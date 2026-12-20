import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudRain,
  EyeOff,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  RefreshCw,
  Satellite,
  Upload,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { CitizenProfile, Complaint, SessionUser, WeatherSnapshot } from '../types.ts';
import { applyPrivacyRedaction, imageUrlToDataUrl } from '../utils/redaction.ts';
import { CivicMap } from './CivicMap.tsx';
import { CountdownTimer } from './CountdownTimer.tsx';

type CitizenTab = 'report' | 'cases' | 'map' | 'weather' | 'offline';

interface OfflineDraft {
  id: string;
  description: string;
  lat: number;
  lng: number;
  address: string;
  imageDataUrl?: string;
  redactedImageUrl?: string;
  facesBlurred: number;
  platesBlurred: number;
  savedAt: string;
}

const SAMPLE_EVIDENCE = [
  {
    label: 'Pothole near pipeline',
    url: '/src/assets/images/evidence_pothole_1797722953764.jpg',
    description: 'Deep asphalt pothole right next to an active water pipeline excavation trench on a busy two-lane road.',
    lat: 18.5204,
    lng: 73.8567,
    address: 'JM Road, Pune, India',
  },
  {
    label: 'Flooded storm drain',
    url: '/src/assets/images/evidence_flooding_1797722954548.jpg',
    description: 'Heavy rain caused waterlogging around a blocked roadside storm drain at a city intersection.',
    lat: 19.076,
    lng: 72.8777,
    address: 'Kurla West Junction, Mumbai, India',
  },
  {
    label: 'Overflowing garbage',
    url: '/src/assets/images/evidence_garbage_1797722952544.jpg',
    description: 'Municipal waste dumpsters overflowing onto the sidewalk corner beside parked vehicles.',
    lat: 12.9716,
    lng: 77.5946,
    address: 'MG Road Lane, Bengaluru, India',
  },
  {
    label: 'Burst water main',
    url: '/src/assets/images/evidence_pipeline_1797722954242.jpg',
    description: 'Underground water pipeline ruptured and spraying across the cracked pavement beside work zone cones.',
    lat: 28.6139,
    lng: 77.209,
    address: 'Connaught Outer Circle, New Delhi, India',
  },
];

const OFFLINE_KEY = 'civicresolve_offline_queue_v1';

interface CitizenPortalProps {
  user: SessionUser;
  complaints: Complaint[];
  onRefresh: () => Promise<void>;
  onLogout: () => void;
  onUpdateCitizen: (profile: CitizenProfile) => void;
}

export function CitizenPortal({
  user,
  complaints,
  onRefresh,
  onLogout,
  onUpdateCitizen,
}: CitizenPortalProps) {
  const [tab, setTab] = useState<CitizenTab>('report');
  const [offlineMode, setOfflineMode] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineDraft[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(OFFLINE_KEY) || '[]');
    } catch {
      return [];
    }
  });

  // Form state
  const [description, setDescription] = useState(
    'A deep pothole opened beside a water pipeline construction trench and traffic cones are leaning into the lane.'
  );
  const [channel, setChannel] = useState<'Web' | 'Voice' | 'WhatsApp/IVR'>('Web');
  const [lat, setLat] = useState(18.5204);
  const [lng, setLng] = useState(73.8567);
  const [address, setAddress] = useState('JM Road near Deccan Gymkhana, Pune');
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);

  // Evidence + privacy redaction state
  const [originalImage, setOriginalImage] = useState<string>('');
  const [redactedImage, setRedactedImage] = useState<string>('');
  const [facesBlurred, setFacesBlurred] = useState(0);
  const [platesBlurred, setPlatesBlurred] = useState(0);
  const [redacting, setRedacting] = useState(false);

  // Voice recording + TTS state
  const [isRecording, setIsRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Submit & result state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<Complaint | null>(null);
  const [syncingOffline, setSyncingOffline] = useState(false);

  const profile = user.citizenProfile;

  useEffect(() => {
    localStorage.setItem(OFFLINE_KEY, JSON.stringify(offlineQueue));
  }, [offlineQueue]);

  // Fetch live weather whenever location changes
  useEffect(() => {
    let cancelled = false;
    setWeatherLoading(true);
    fetch(`/api/weather?lat=${lat}&lng=${lng}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data && typeof data.tempC === 'number') {
          setWeather(data as WeatherSnapshot);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setWeatherLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lat, lng]);

  const runRedaction = async (dataUrl: string) => {
    setOriginalImage(dataUrl);
    setRedactedImage(dataUrl);
    setFacesBlurred(0);
    setPlatesBlurred(0);
    setRedacting(true);
    try {
      const resp = await fetch('/api/ai/redact-detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: dataUrl }),
      });
      const data = await resp.json();
      if (resp.ok && Array.isArray(data.boxes) && data.boxes.length > 0) {
        const res = await applyPrivacyRedaction(dataUrl, data.boxes);
        setRedactedImage(res.redactedDataUrl);
        setFacesBlurred(res.facesBlurred);
        setPlatesBlurred(res.platesBlurred);
      }
    } catch {
      // Keep original image if detection endpoint fails
    } finally {
      setRedacting(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      if (url) void runRedaction(url);
    };
    reader.readAsDataURL(file);
  };

  const handleSelectSample = async (sample: (typeof SAMPLE_EVIDENCE)[number]) => {
    setDescription(sample.description);
    setLat(sample.lat);
    setLng(sample.lng);
    setAddress(sample.address);
    try {
      const dataUrl = await imageUrlToDataUrl(sample.url, 900);
      await runRedaction(dataUrl);
    } catch {
      setSubmitError('Failed to load sample evidence photo.');
    }
  };

  const toggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result || '');
          const b64 = dataUrl.split(',')[1] || '';
          if (!b64) return;
          setTranscribing(true);
          try {
            const resp = await fetch('/api/ai/voice-transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ audioBase64: b64, mimeType: blob.type || 'audio/webm' }),
            });
            const data = await resp.json();
            if (resp.ok && data.transcript) {
              setVoiceTranscript(data.transcript);
              setDescription(data.transcript);
              setChannel('Voice');
            } else {
              setSubmitError(data.error || 'Voice transcription unavailable.');
            }
          } catch {
            setSubmitError('Failed to transcribe voice audio.');
          } finally {
            setTranscribing(false);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setSubmitError('Microphone permission denied. Please enable microphone access or type your complaint.');
    }
  };

  const speakConfirmation = async (text: string) => {
    setTtsLoading(true);
    setTtsError(null);
    try {
      const resp = await fetch('/api/ai/voice-tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.data) {
        setTtsError(data.error || 'Voice playback unavailable.');
        return;
      }
      const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.data}`);
      await audio.play();
    } catch {
      setTtsError('Could not play AI voice confirmation.');
    } finally {
      setTtsLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (!description.trim()) {
      setSubmitError('Please describe the civic issue.');
      return;
    }

    if (offlineMode || !navigator.onLine) {
      const draft: OfflineDraft = {
        id: `OFF-${Date.now().toString(36).toUpperCase()}`,
        description,
        lat,
        lng,
        address,
        imageDataUrl: originalImage || undefined,
        redactedImageUrl: redactedImage || undefined,
        facesBlurred,
        platesBlurred,
        savedAt: new Date().toISOString(),
      };
      setOfflineQueue((prev) => [draft, ...prev]);
      setTab('offline');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          citizenName: user.username,
          description,
          lat,
          lng,
          address,
          channel,
          imageDataUrl: originalImage || undefined,
          redactedImageUrl: redactedImage || undefined,
          facesBlurred,
          platesBlurred,
          voiceTranscript: voiceTranscript || undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setSubmitError(data.error || 'Failed to submit complaint.');
      } else {
        setLastResult(data.complaint as Complaint);
        if (data.citizen) onUpdateCitizen(data.citizen as CitizenProfile);
        await onRefresh();
      }
    } catch {
      setSubmitError('Network error while contacting AI verification pipeline.');
    } finally {
      setSubmitting(false);
    }
  };

  const syncOfflineQueue = async () => {
    if (offlineQueue.length === 0) return;
    setSyncingOffline(true);
    const remaining: OfflineDraft[] = [];
    for (const draft of offlineQueue) {
      try {
        const resp = await fetch('/api/complaints', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            citizenName: user.username,
            description: draft.description,
            lat: draft.lat,
            lng: draft.lng,
            address: draft.address,
            channel: 'Offline Sync',
            imageDataUrl: draft.imageDataUrl,
            redactedImageUrl: draft.redactedImageUrl,
            facesBlurred: draft.facesBlurred,
            platesBlurred: draft.platesBlurred,
          }),
        });
        if (!resp.ok) remaining.push(draft);
      } catch {
        remaining.push(draft);
      }
    }
    setOfflineQueue(remaining);
    setSyncingOffline(false);
    await onRefresh();
  };

  const triggerEmergency = async (id: string) => {
    await fetch(`/api/complaints/${id}/emergency`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorName: user.username }),
    });
    await onRefresh();
  };

  const voteCrowd = async (id: string, vote: 'still_exists' | 'fixed') => {
    await fetch(`/api/complaints/${id}/crowd-verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vote }),
    });
    await onRefresh();
  };

  const myCases = complaints.filter(
    (c) => c.citizenName.toLowerCase() === user.username.toLowerCase()
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setTab('report')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            CivicResolve
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {(
              [
                ['report', 'Report Issue'],
                ['cases', 'My Cases'],
                ['map', 'City Map'],
                ['weather', 'Weather & Risk'],
                ['offline', 'Offline Queue'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  tab === key
                    ? 'border-blue-700 text-slate-900'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={onLogout}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Sign Out
          </button>
        </div>
      </header>

      {/* Mobile Tab Row */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto">
        {(
          [
            ['report', 'Report'],
            ['cases', 'My Cases'],
            ['map', 'Map'],
            ['weather', 'Weather'],
            ['offline', `Offline (${offlineQueue.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              tab === key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 py-8 space-y-6">
        {/* Citizen Account Context Strip */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 text-sm">
              {profile?.redDotFlagged && (
                <span
                  className="w-2.5 h-2.5 rounded-full bg-red-600 shrink-0"
                  title="Prior fraud history"
                />
              )}
              <span className="font-semibold text-slate-900">Citizen: {user.username}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="font-mono text-xs text-slate-600 tabular-nums">
                Reliability {Math.round((profile?.trustScore ?? 0.85) * 100)}%
              </span>
              {profile?.redDotFlagged && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-xs font-semibold text-red-700">
                    Red Dot — Fraud History (priorities weighted lower)
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Submit text, photo, or voice complaints with live Google Maps satellite verification and automatic face/plate redaction.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setOfflineMode((v) => !v)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              offlineMode
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {offlineMode ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
            {offlineMode ? 'Offline Mode On' : 'Online Mode'}
          </button>
        </div>

        {/* TAB 1: REPORT ISSUE */}
        {tab === 'report' && (
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={handleSubmit}
              className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="font-display text-xl font-bold text-slate-900">
                    Submit Evidence-Driven Complaint
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">
                    Laya classifies immediately at low cost. Lava checks duplicates, satellite imagery, and trust history.
                  </p>
                </div>
                <select
                  aria-label="Submission channel"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as 'Web' | 'Voice' | 'WhatsApp/IVR')}
                  className="text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
                >
                  <option value="Web">Web Portal</option>
                  <option value="Voice">Voice Intake</option>
                  <option value="WhatsApp/IVR">WhatsApp / IVR</option>
                </select>
              </div>

              {/* Description + Voice Input */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="desc" className="text-xs font-semibold text-slate-700">
                    Complaint Description (Multilingual supported)
                  </label>
                  <button
                    type="button"
                    onClick={() => void toggleRecording()}
                    disabled={transcribing}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      isRecording
                        ? 'bg-red-600 text-white hover:bg-red-700'
                        : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    {transcribing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : isRecording ? (
                      <MicOff className="w-3.5 h-3.5" />
                    ) : (
                      <Mic className="w-3.5 h-3.5" />
                    )}
                    {transcribing
                      ? 'Transcribing...'
                      : isRecording
                        ? 'Stop & Transcribe'
                        : 'AI Voice Input'}
                  </button>
                </div>
                <textarea
                  id="desc"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the issue, nearby infrastructure (e.g. pipeline, school, hospital), and severity..."
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {voiceTranscript && (
                  <p className="text-[11px] text-slate-500">
                    Transcribed voice note attached.
                  </p>
                )}
              </div>

              {/* Photo Evidence Upload & Sample Gallery */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    Photo Evidence (auto-blurs faces &amp; vehicle plates)
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Photo
                    <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                  </label>
                </div>

                {/* Quick sample evidence cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {SAMPLE_EVIDENCE.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => void handleSelectSample(s)}
                      className="group text-left border border-slate-200 hover:border-blue-500 rounded-lg overflow-hidden bg-slate-50 transition-colors"
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden bg-slate-200">
                        <img
                          src={s.url}
                          alt={s.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      </div>
                      <div className="px-2 py-1.5 text-[11px] font-medium text-slate-700 truncate">
                        {s.label}
                      </div>
                    </button>
                  ))}
                </div>

                {redacting && (
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                    Scanning photo for faces and vehicle number plates to apply privacy blur...
                  </div>
                )}

                {originalImage && (
                  <div className="grid sm:grid-cols-2 gap-3 pt-2">
                    <div className="space-y-1">
                      <div className="text-[11px] font-medium text-slate-500">Original Upload</div>
                      <img
                        src={originalImage}
                        alt="Original uploaded evidence"
                        className="w-full aspect-[4/3] object-cover rounded-lg border border-slate-200"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-700 inline-flex items-center gap-1">
                          <EyeOff className="w-3 h-3" /> Privacy-Redacted Copy
                        </span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {facesBlurred} face · {platesBlurred} plate
                        </span>
                      </div>
                      <img
                        src={redactedImage}
                        alt="Privacy redacted civic evidence"
                        className="w-full aspect-[4/3] object-cover rounded-lg border border-slate-300"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Coordinates summary */}
              <div className="grid sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="address" className="text-xs font-semibold text-slate-700">
                    Location Address
                  </label>
                  <input
                    id="address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 text-xs text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">GPS Coordinates</label>
                  <div className="px-3 py-2 text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg tabular-nums">
                    {lat.toFixed(4)}, {lng.toFixed(4)}
                  </div>
                </div>
              </div>

              {submitError && (
                <div role="alert" className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {submitError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="text-[11px] text-slate-500">
                  Verifies via Google Maps Satellite, image embeddings, and Laya triage.
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {offlineMode
                    ? 'Save to Offline Queue'
                    : submitting
                      ? 'Running AI Verification...'
                      : 'Submit & Verify Complaint'}
                </button>
              </div>
            </form>

            {/* Right Column: Live Map Picker + Weather + Latest AI Result */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-blue-700" />
                    Pin Location (Click map or search worldwide)
                  </span>
                </div>
                <CivicMap
                  center={{ lat, lng }}
                  zoom={15}
                  selectedPin={{ lat, lng }}
                  heightClass="h-[280px]"
                  initialMapType="hybrid"
                  onPickLocation={(newLat, newLng, label) => {
                    setLat(newLat);
                    setLng(newLng);
                    if (label) setAddress(label);
                    else setAddress(`${newLat.toFixed(4)}, ${newLng.toFixed(4)}`);
                  }}
                />
                {/* Live Weather Strip */}
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
                  <div className="flex items-center gap-2 text-slate-700">
                    <CloudRain className="w-4 h-4 text-slate-500" />
                    {weatherLoading ? (
                      <span>Loading weather...</span>
                    ) : weather ? (
                      <span className="tabular-nums">
                        {weather.tempC}°C · {weather.condition} · Rain {weather.rainMm}mm · Humidity {weather.humidity}%
                      </span>
                    ) : (
                      <span>Weather unavailable</span>
                    )}
                  </div>
                  {weather && (
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                        weather.riskScore >= 0.7
                          ? 'text-red-700'
                          : weather.riskScore >= 0.4
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      Risk {Math.round(weather.riskScore * 100)}%
                    </span>
                  )}
                </div>
              </div>

              {/* Live AI Triage Output Card */}
              {lastResult && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-mono text-[11px] text-slate-500">{lastResult.id}</div>
                      <h2 className="font-display text-base font-bold text-slate-900 mt-0.5">
                        {lastResult.title}
                      </h2>
                    </div>
                    <button
                      type="button"
                      disabled={ttsLoading}
                      onClick={() =>
                        void speakConfirmation(
                          `Complaint ${lastResult.id} received. Laya classified it as ${lastResult.category} and routed it to ${lastResult.department}. Lava decision is ${lastResult.lavaDecision.replace(/_/g, ' ')}. Satellite verification is ${lastResult.satelliteVerification.verdict}.`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg whitespace-nowrap shrink-0"
                    >
                      {ttsLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                      AI Voice Readback
                    </button>
                  </div>
                  {ttsError && <p className="text-[11px] text-red-600">{ttsError}</p>}

                  <div className="grid grid-cols-2 gap-3 text-xs border-t border-slate-100 pt-3">
                    <div>
                      <div className="text-slate-500">Laya Classification</div>
                      <div className="font-semibold text-slate-900 mt-0.5">{lastResult.category}</div>
                      <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        Est. cost ${lastResult.layaClassification.estimatedCostUsd.toFixed(5)} · {Math.round(lastResult.layaClassification.confidence * 100)}% conf
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Lava Agent Decision</div>
                      <div
                        className={`font-semibold mt-0.5 ${
                          lastResult.lavaDecision === 'FRAUD_FLAGGED'
                            ? 'text-red-700'
                            : lastResult.lavaDecision === 'MULTI_DEPT_ESCALATION'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {lastResult.lavaDecision.replace(/_/g, ' ')}
                      </div>
                      <div className="text-[11px] text-slate-500">{lastResult.department}</div>
                    </div>
                  </div>

                  {/* Satellite Verification Thumbnail */}
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                    <div className="space-y-1">
                      <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                        <Satellite className="w-3 h-3" /> Google Satellite Check
                      </div>
                      <img
                        src={lastResult.satelliteVerification.satelliteUrl}
                        alt="Satellite verification tile"
                        referrerPolicy="no-referrer"
                        onError={(ev) => {
                          (ev.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                        className="w-full aspect-[16/10] object-cover rounded-lg border border-slate-200 bg-slate-100"
                      />
                    </div>
                    <div className="space-y-1.5 text-xs">
                      <div className="font-semibold text-slate-800 capitalize">
                        Verdict: {lastResult.satelliteVerification.verdict}
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        {lastResult.satelliteVerification.notes}
                      </p>
                      <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        Embedding sim: {lastResult.duplicateMatch.maxSimilarity.toFixed(2)}
                        {lastResult.duplicateMatch.duplicateFound ? ' (Duplicate!)' : ' (Unique)'}
                      </div>
                    </div>
                  </div>

                  {lastResult.explainability.departmentConflictAnalysis && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 leading-relaxed">
                      <span className="font-semibold text-slate-900">Joint Department Reasoning: </span>
                      {lastResult.explainability.departmentConflictAnalysis}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: MY CASES */}
        {tab === 'cases' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-slate-900">
                My Submitted Cases ({myCases.length})
              </h2>
              <button
                type="button"
                onClick={() => void onRefresh()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </button>
            </div>

            {myCases.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                <p className="text-sm font-medium text-slate-800">No complaints submitted under {user.username} yet.</p>
                <button
                  type="button"
                  onClick={() => setTab('report')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg"
                >
                  File First Complaint
                </button>
              </div>
            ) : (
              <div className="grid gap-4">
                {myCases.map((c) => (
                  <div
                    key={c.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row gap-5"
                  >
                    {c.redactedImageUrl && (
                      <img
                        src={c.redactedImageUrl}
                        alt={c.title}
                        referrerPolicy="no-referrer"
                        className="w-full md:w-44 aspect-[4/3] object-cover rounded-lg border border-slate-200 shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono text-slate-700">{c.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{c.department}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{c.status.replace(/_/g, ' ')}</span>
                        {c.citizenRedDot && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1.5 font-semibold text-red-700">
                              <span className="w-2 h-2 rounded-full bg-red-600" />
                              Fraud Flagged
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900">{c.title}</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">{c.description}</p>

                      <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100">
                        <CountdownTimer
                          deadlineIso={c.slaDeadline}
                          status={c.status}
                          deductionUsd={c.salaryDeductionUsd}
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void triggerEmergency(c.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg whitespace-nowrap"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Emergency ({c.emergencyCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => void voteCrowd(c.id, 'still_exists')}
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                          >
                            Still Exists ({c.crowdStillExists})
                          </button>
                          <button
                            type="button"
                            onClick={() => void voteCrowd(c.id, 'fixed')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Fixed ({c.crowdFixed})
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PUBLIC CITY MAP & CROWD VERIFY */}
        {tab === 'map' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">Global Civic Incident Map</h2>
                <p className="text-xs text-slate-500">
                  Zoom from world view down to streets and satellite imagery. Red pins mark fraud alerts or overdue SLA breaches.
                </p>
              </div>
            </div>
            <CivicMap
              center={{ lat: 18.5204, lng: 73.8567 }}
              zoom={4}
              complaints={complaints}
              heightClass="h-[520px]"
              initialMapType="roadmap"
            />
          </div>
        )}

        {/* TAB 4: WEATHER & PREDICTIVE RISK */}
        {tab === 'weather' && (
          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">Live Local Weather Telemetry</h2>
              <p className="text-xs text-slate-500">
                Coordinates: <span className="font-mono">{lat.toFixed(4)}, {lng.toFixed(4)}</span> · Source: {weather?.source || 'Loading'}
              </p>
              {weather ? (
                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div>
                    <div className="text-xs text-slate-500">Temperature</div>
                    <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums mt-0.5">{weather.tempC}°C</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Condition</div>
                    <div className="text-lg font-semibold text-slate-900 mt-0.5">{weather.condition}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Rainfall / Humidity</div>
                    <div className="font-mono text-sm font-medium text-slate-800 tabular-nums mt-0.5">
                      {weather.rainMm} mm · {weather.humidity}%
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Predicted Pothole/Flood Risk</div>
                    <div className="font-mono text-sm font-semibold text-blue-700 tabular-nums mt-0.5">
                      {Math.round(weather.riskScore * 100)}% (XGBoost model)
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Fetching live weather...</p>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h2 className="font-display text-lg font-bold text-slate-900">Quick Global Weather Jump</h2>
              <p className="text-xs text-slate-500">Select any global city to inspect real-time weather and infrastructure risk.</p>
              <div className="grid grid-cols-2 gap-2 pt-2">
                {[
                  { name: 'Pune, India', lat: 18.5204, lng: 73.8567 },
                  { name: 'Mumbai, India', lat: 19.076, lng: 72.8777 },
                  { name: 'London, UK', lat: 51.5072, lng: -0.1276 },
                  { name: 'New York, USA', lat: 40.7128, lng: -74.006 },
                  { name: 'Tokyo, Japan', lat: 35.6762, lng: 139.6503 },
                  { name: 'Singapore', lat: 1.3521, lng: 103.8198 },
                ].map((city) => (
                  <button
                    key={city.name}
                    type="button"
                    onClick={() => {
                      setLat(city.lat);
                      setLng(city.lng);
                      setAddress(city.name);
                    }}
                    className="px-3 py-2 text-xs font-medium text-left text-slate-800 border border-slate-200 hover:border-blue-500 rounded-lg transition-colors"
                  >
                    {city.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: OFFLINE QUEUE */}
        {tab === 'offline' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Offline Submission Queue ({offlineQueue.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Drafts saved locally in browser storage sync automatically when connectivity returns.
                </p>
              </div>
              <button
                type="button"
                disabled={offlineQueue.length === 0 || syncingOffline}
                onClick={() => void syncOfflineQueue()}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-lg whitespace-nowrap"
              >
                {syncingOffline ? 'Syncing...' : 'Sync All Now'}
              </button>
            </div>

            {offlineQueue.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No queued offline reports. Toggle &ldquo;Offline Mode On&rdquo; in the top strip to test saving a complaint offline.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {offlineQueue.map((d) => (
                  <div key={d.id} className="p-4 flex items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="font-mono text-[11px] text-slate-500">{d.id} · {d.address}</div>
                      <div className="text-xs text-slate-800 truncate">{d.description}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOfflineQueue((prev) => prev.filter((item) => item.id !== d.id))}
                      className="text-xs text-red-600 hover:underline whitespace-nowrap"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
