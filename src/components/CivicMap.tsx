import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Search, Layers, Crosshair } from 'lucide-react';
import type { Complaint } from '../types.ts';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

interface SearchBoxProps {
  onSelectLocation: (lat: number, lng: number, address: string) => void;
}

interface PlacesSuggestionLike {
  placePrediction?: {
    placeId?: string;
    text: { text: string };
    toPlace: () => {
      fetchFields: (opts: { fields: string[] }) => Promise<void>;
      location?: { lat: (() => number) | number; lng: (() => number) | number };
      formattedAddress?: string;
      displayName?: string;
      viewport?: unknown;
    };
  };
}

function PlacesAutocompleteBar({ onSelectLocation }: SearchBoxProps) {
  const placesLib = useMapsLibrary('places');
  const map = useMap();
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlacesSuggestionLike[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const sessionTokenRef = useRef<unknown>(null);
  const lastKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!placesLib) return;
    const trimmed = query.trim();
    if (!trimmed) {
      lastKeyRef.current = null;
      setSuggestions([]);
      setSearchError(null);
      return;
    }
    if (lastKeyRef.current === trimmed) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastKeyRef.current = trimmed;
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib as unknown as {
        AutocompleteSessionToken: new () => unknown;
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions: (req: {
            input: string;
            sessionToken: unknown;
          }) => Promise<{ suggestions?: PlacesSuggestionLike[] }>;
        };
      };
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      })
        .then((res: { suggestions?: PlacesSuggestionLike[] }) => {
          if (cancelled) return;
          setSuggestions(res.suggestions || []);
          setSearchError(null);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setSearchError('Search unavailable — click directly on the map to pin coordinates.');
          setSuggestions([]);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, query]);

  const handleSelect = useCallback(
    async (suggestion: PlacesSuggestionLike) => {
      if (!suggestion.placePrediction) return;
      const place = suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName', 'viewport'] });
        const loc = place.location;
        if (loc) {
          const lat = typeof loc.lat === 'function' ? loc.lat() : loc.lat;
          const lng = typeof loc.lng === 'function' ? loc.lng() : loc.lng;
          const addr = place.formattedAddress || place.displayName || suggestion.placePrediction.text.text;
          onSelectLocation(lat, lng, addr);
          if (map) {
            if (place.viewport) {
              (map as unknown as { fitBounds: (v: unknown) => void }).fitBounds(place.viewport);
            } else {
              map.panTo({ lat, lng });
              map.setZoom(16);
            }
          }
        }
        setQuery(suggestion.placePrediction.text.text);
        setSuggestions([]);
        sessionTokenRef.current = null;
      } catch {
        setSearchError('Could not load place coordinates.');
      }
    },
    [map, onSelectLocation]
  );

  return (
    <div className="relative flex-1 max-w-md">
      <div className="flex items-center gap-2 bg-white/95 backdrop-blur border border-slate-300 rounded-lg px-3 py-2 shadow-sm">
        <Search className="w-4 h-4 text-slate-400 shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search any city, road, or building worldwide..."
          className="w-full text-xs text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
        />
      </div>
      {searchError && (
        <div className="mt-1 px-2.5 py-1.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
          {searchError}
        </div>
      )}
      {suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden z-30 max-h-56 overflow-y-auto">
          {suggestions.map((s) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onClick={() => void handleSelect(s)}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 border-b border-slate-100 last:border-0"
                >
                  {pred.text.text}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ComplaintMarker({
  complaint,
  onSelect,
}: {
  complaint: Complaint;
  onSelect?: (c: Complaint) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  const bg =
    complaint.lavaDecision === 'FRAUD_FLAGGED' || complaint.citizenRedDot
      ? '#DC2626'
      : complaint.deductionTriggered
        ? '#B91C1C'
        : complaint.status === 'resolved'
          ? '#16A34A'
          : '#1D4ED8';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: complaint.lat, lng: complaint.lng }}
        title={complaint.title}
        onClick={() => {
          setOpen(true);
          onSelect?.(complaint);
        }}
      >
        <Pin background={bg} borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={1.05} />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => setOpen(false)} maxWidth={240}>
          <div className="p-1 text-slate-900 space-y-1">
            <div className="font-mono text-[11px] text-slate-500">{complaint.id}</div>
            <div className="text-xs font-semibold leading-snug">{complaint.title}</div>
            <div className="text-[11px] text-slate-600">{complaint.department}</div>
            <div className="text-[11px] text-slate-500">
              {complaint.lavaDecision.replace(/_/g, ' ')}
              {complaint.citizenRedDot ? ' · Red Dot Fraud History' : ''}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function CameraController({ center, zoom }: { center: { lat: number; lng: number }; zoom: number }) {
  const map = useMap();
  const prevRef = useRef<string>('');
  useEffect(() => {
    if (!map) return;
    const key = `${center.lat.toFixed(4)},${center.lng.toFixed(4)},${zoom}`;
    if (prevRef.current === key) return;
    prevRef.current = key;
    map.panTo(center);
    if (zoom) map.setZoom(zoom);
  }, [map, center.lat, center.lng, zoom]);
  return null;
}

interface CivicMapProps {
  center: { lat: number; lng: number };
  zoom?: number;
  selectedPin?: { lat: number; lng: number } | null;
  complaints?: Complaint[];
  onPickLocation?: (lat: number, lng: number, label?: string) => void;
  onSelectComplaint?: (c: Complaint) => void;
  heightClass?: string;
  initialMapType?: 'roadmap' | 'satellite' | 'hybrid';
  showSearch?: boolean;
}

export function CivicMap({
  center,
  zoom = 5,
  selectedPin,
  complaints = [],
  onPickLocation,
  onSelectComplaint,
  heightClass = 'h-[420px]',
  initialMapType = 'hybrid',
  showSearch = true,
}: CivicMapProps) {
  const [mapType, setMapType] = useState<'roadmap' | 'satellite' | 'hybrid'>(initialMapType);

  if (!MAPS_API_KEY) {
    return (
      <div
        className={`${heightClass} w-full rounded-lg border border-slate-200 bg-slate-100 flex flex-col items-center justify-center p-6 text-center`}
      >
        <p className="text-sm font-medium text-slate-800">Google Maps API key unavailable</p>
        <p className="text-xs text-slate-500 mt-1 max-w-sm">
          Enable Google Maps Platform to explore interactive world maps, street zoom, and live satellite verification tiles.
        </p>
      </div>
    );
  }

  return (
    <div className={`relative w-full ${heightClass} rounded-lg overflow-hidden border border-slate-200 bg-slate-100`}>
      <APIProvider apiKey={MAPS_API_KEY} libraries={['marker', 'places']}>
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={center}
          defaultZoom={zoom}
          mapTypeId={mapType}
          gestureHandling="greedy"
          disableDefaultUI={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={(e) => {
            if (onPickLocation && e.detail.latLng) {
              onPickLocation(e.detail.latLng.lat, e.detail.latLng.lng);
            }
          }}
        >
          <CameraController center={center} zoom={zoom} />

          {selectedPin && (
            <AdvancedMarker position={selectedPin} title="Selected complaint location">
              <Pin background="#0F172A" borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={1.15} />
            </AdvancedMarker>
          )}

          {complaints.map((c) => (
            <ComplaintMarker key={c.id} complaint={c} onSelect={onSelectComplaint} />
          ))}

          {/* Top toolbar overlay: search + maptype switch + GPS */}
          <div className="absolute top-3 left-3 right-3 flex flex-wrap items-start justify-between gap-2 pointer-events-none z-20">
            {showSearch ? (
              <div className="pointer-events-auto flex-1 min-w-[220px]">
                <PlacesAutocompleteBar
                  onSelectLocation={(lat, lng, addr) => {
                    onPickLocation?.(lat, lng, addr);
                  }}
                />
              </div>
            ) : (
              <div />
            )}

            <div className="pointer-events-auto flex items-center gap-1 bg-white/95 backdrop-blur border border-slate-300 rounded-lg p-1 shadow-sm">
              <Layers className="w-3.5 h-3.5 text-slate-500 ml-1.5 mr-0.5" />
              {(['roadmap', 'satellite', 'hybrid'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMapType(t)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md capitalize whitespace-nowrap transition-colors ${
                    mapType === t
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {t}
                </button>
              ))}
              {onPickLocation && (
                <button
                  type="button"
                  title="Use my current GPS location"
                  onClick={() => {
                    navigator.geolocation?.getCurrentPosition((pos) => {
                      onPickLocation(pos.coords.latitude, pos.coords.longitude, 'Current GPS Location');
                    });
                  }}
                  className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-slate-100 rounded-md transition-colors"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </GoogleMap>
      </APIProvider>
    </div>
  );
}
