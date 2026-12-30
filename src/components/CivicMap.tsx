import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import {
  Check,
  Copy,
  ExternalLink,
  Navigation,
  X,
} from 'lucide-react';
import type {
  AllocationCategory,
  MapTypeOption,
  ResolvedVenueLocation,
  RouteSummary,
  TravelModeOption,
} from '../types';
import { RouteOverlay } from './RouteOverlay';

interface CivicMapProps {
  officialName: string | null;
  venues: ResolvedVenueLocation[];
  selectedVenueId: string | null;
  onSelectVenue: (id: string) => void;
  userLocation: { lat: number; lng: number } | null;
  routeEnabled: boolean;
  travelMode: TravelModeOption;
  onToggleRoute: () => void;
  onChangeTravelMode: (mode: TravelModeOption) => void;
  mapType: MapTypeOption;
  onChangeMapType: (type: MapTypeOption) => void;
  routeSummary: RouteSummary | null;
  routeError: string | null;
  routeLoading: boolean;
  onRouteSummaryChange: (summary: RouteSummary | null) => void;
  onRouteErrorChange: (error: string | null) => void;
  onRouteLoadingChange: (loading: boolean) => void;
}

const DEFAULT_CENTER = { lat: 38.8977, lng: -77.0365 };
const DEFAULT_ZOOM = 3;

const CATEGORY_STYLE: Record<
  AllocationCategory,
  { bg: string; border: string; label: string; badgeText: string }
> = {
  net: {
    bg: 'bg-blue-700',
    border: 'border-white',
    label: 'Official Seat',
    badgeText: 'NET',
  },
  district: {
    bg: 'bg-amber-700',
    border: 'border-white',
    label: 'District Office',
    badgeText: 'DST',
  },
  active: {
    bg: 'bg-emerald-700',
    border: 'border-white',
    label: 'Active Venue',
    badgeText: 'ACT',
  },
};

function getInitials(name: string | null): string {
  if (!name) return 'OF';
  const parts = name
    .replace(/[^a-zA-Z\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'OF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(millis: number): string {
  const totalMins = Math.max(1, Math.round(millis / 60000));
  if (totalMins < 60) return `${totalMins} min`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

interface VenueMarkerProps {
  venue: ResolvedVenueLocation;
  officialName: string | null;
  isSelected: boolean;
  isInfoOpen: boolean;
  onSelect: () => void;
  onCloseInfo: () => void;
}

function VenueMarker({
  venue,
  officialName,
  isSelected,
  isInfoOpen,
  onSelect,
  onCloseInfo,
}: VenueMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const style = CATEGORY_STYLE[venue.category];

  if (venue.lat === undefined || venue.lng === undefined) return null;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: venue.lat, lng: venue.lng }}
        onClick={onSelect}
        title={`${venue.displayName ?? venue.venueName} — ${style.label}`}
        zIndex={isSelected ? 40 : 10}
      >
        <div className="relative flex flex-col items-center cursor-pointer select-none">
          {isSelected && (
            <span
              className="gps-lock-ring absolute top-0 left-1/2 -ml-5 w-10 h-10 rounded-full border-2 border-blue-600/70 bg-blue-500/15 pointer-events-none"
              aria-hidden="true"
            />
          )}
          <div
            className={`relative w-10 h-10 rounded-full ${style.bg} border-2 ${style.border} shadow-md flex items-center justify-center text-white text-xs font-bold tracking-tight transition-transform duration-150 ${
              isSelected ? 'scale-110 ring-2 ring-slate-900/20' : 'hover:scale-105'
            }`}
          >
            {getInitials(officialName)}
          </div>
          <div
            className={`mt-1 px-1.5 py-0.5 rounded bg-white/95 border border-slate-300 shadow-sm text-[11px] font-semibold text-slate-900 whitespace-nowrap max-w-[160px] truncate ${
              isSelected ? 'block' : 'hidden sm:block'
            }`}
          >
            {venue.label}
          </div>
        </div>
      </AdvancedMarker>

      {isInfoOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={280} onCloseClick={onCloseInfo}>
          <div className="p-1 text-slate-900 font-sans">
            <div className="text-[11px] font-medium text-slate-500">
              {style.label} · {venue.cityRegion}
            </div>
            <div className="mt-0.5 text-sm font-semibold text-slate-900 leading-snug">
              {venue.displayName ?? venue.venueName}
            </div>
            {venue.formattedAddress && (
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                {venue.formattedAddress}
              </p>
            )}
            <div className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500">
              {venue.lat.toFixed(5)}, {venue.lng.toFixed(5)}
            </div>
            {venue.googleMapsURI && (
              <a
                href={venue.googleMapsURI}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 underline"
              >
                Open in Google Maps
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface CameraControllerProps {
  selectedVenue: ResolvedVenueLocation | null;
  resolvedVenuesKey: string;
  resolvedVenues: ResolvedVenueLocation[];
  userLocation: { lat: number; lng: number } | null;
  routeEnabled: boolean;
}

function CameraController({
  selectedVenue,
  resolvedVenuesKey,
  resolvedVenues,
  userLocation,
  routeEnabled,
}: CameraControllerProps) {
  const map = useMap();
  const lastCameraKeyRef = useRef<string>('');

  const selectedKey =
    selectedVenue && selectedVenue.lat !== undefined && selectedVenue.lng !== undefined
      ? `${selectedVenue.id}:${selectedVenue.lat.toFixed(5)},${selectedVenue.lng.toFixed(5)}`
      : '';

  useEffect(() => {
    if (!map || routeEnabled) return;

    const userKey = userLocation
      ? `${userLocation.lat.toFixed(4)},${userLocation.lng.toFixed(4)}`
      : '';
    const cameraKey = `${selectedKey}|${resolvedVenuesKey}|${userKey}`;
    if (lastCameraKeyRef.current === cameraKey) return;
    lastCameraKeyRef.current = cameraKey;

    if (selectedVenue && selectedVenue.lat !== undefined && selectedVenue.lng !== undefined) {
      map.panTo({ lat: selectedVenue.lat, lng: selectedVenue.lng });
      const currentZoom = map.getZoom() ?? DEFAULT_ZOOM;
      if (currentZoom < 14) {
        map.setZoom(16);
      }
      return;
    }

    if (resolvedVenues.length > 1) {
      const bounds = new google.maps.LatLngBounds();
      resolvedVenues.forEach((v) => {
        if (v.lat !== undefined && v.lng !== undefined) {
          bounds.extend({ lat: v.lat, lng: v.lng });
        }
      });
      map.fitBounds(bounds, 80);
    } else if (userLocation) {
      map.panTo(userLocation);
      map.setZoom(13);
    }
  }, [map, selectedKey, resolvedVenuesKey, routeEnabled, userLocation, selectedVenue, resolvedVenues]);

  return null;
}

export function CivicMap({
  officialName,
  venues,
  selectedVenueId,
  onSelectVenue,
  userLocation,
  routeEnabled,
  travelMode,
  onToggleRoute,
  onChangeTravelMode,
  mapType,
  onChangeMapType,
  routeSummary,
  routeError,
  routeLoading,
  onRouteSummaryChange,
  onRouteErrorChange,
  onRouteLoadingChange,
}: CivicMapProps) {
  const loadingStatus = useApiLoadingStatus();
  const [infoOpenId, setInfoOpenId] = useState<string | null>(null);
  const [copiedCoords, setCopiedCoords] = useState(false);

  const resolvedVenues = venues.filter(
    (v) => v.status === 'resolved' && v.lat !== undefined && v.lng !== undefined
  );
  const resolvedVenuesKey = resolvedVenues
    .map((v) => `${v.id}:${v.lat?.toFixed(4)},${v.lng?.toFixed(4)}`)
    .join('|');

  const selectedVenue =
    resolvedVenues.find((v) => v.id === selectedVenueId) ?? resolvedVenues[0] ?? null;

  const handleCopyCoords = useCallback(() => {
    if (!selectedVenue || selectedVenue.lat === undefined || selectedVenue.lng === undefined) {
      return;
    }
    const text = `${selectedVenue.lat.toFixed(6)}, ${selectedVenue.lng.toFixed(6)}`;
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopiedCoords(true);
        window.setTimeout(() => setCopiedCoords(false), 1800);
      },
      () => {
        setCopiedCoords(false);
      }
    );
  }, [selectedVenue]);

  if (
    loadingStatus === APILoadingStatus.FAILED ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="w-full h-full bg-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md bg-white border border-slate-200 rounded-lg p-6 text-center">
          <h2 className="text-base font-semibold text-slate-900">
            Map could not be loaded
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Google Maps Platform failed to initialize. Verify your network connection or API key status and reload the page.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-slate-200 overflow-hidden">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        defaultCenter={DEFAULT_CENTER}
        defaultZoom={DEFAULT_ZOOM}
        mapTypeId={mapType}
        gestureHandling="greedy"
        disableDefaultUI={false}
        mapTypeControl={false}
        streetViewControl={true}
        fullscreenControl={false}
        zoomControl={true}
        className="w-full h-full"
      >
        <CameraController
          selectedVenue={selectedVenue}
          resolvedVenuesKey={resolvedVenuesKey}
          resolvedVenues={resolvedVenues}
          userLocation={userLocation}
          routeEnabled={routeEnabled}
        />

        {resolvedVenues.map((venue) => (
          <VenueMarker
            key={venue.id}
            venue={venue}
            officialName={officialName}
            isSelected={selectedVenue?.id === venue.id}
            isInfoOpen={infoOpenId === venue.id}
            onSelect={() => {
              onSelectVenue(venue.id);
              setInfoOpenId(venue.id);
            }}
            onCloseInfo={() => setInfoOpenId(null)}
          />
        ))}

        {userLocation && (
          <AdvancedMarker
            position={userLocation}
            title="Your current location"
            zIndex={50}
          >
            <div className="w-4 h-4 rounded-full bg-slate-900 border-2 border-white shadow-md" />
          </AdvancedMarker>
        )}

        <RouteOverlay
          originLat={userLocation?.lat ?? null}
          originLng={userLocation?.lng ?? null}
          destLat={selectedVenue?.lat ?? null}
          destLng={selectedVenue?.lng ?? null}
          travelMode={travelMode}
          enabled={routeEnabled && Boolean(userLocation) && Boolean(selectedVenue)}
          onSummaryChange={onRouteSummaryChange}
          onErrorChange={onRouteErrorChange}
          onLoadingChange={onRouteLoadingChange}
        />
      </GoogleMap>

      {/* Subtle GPS reticle framing the locked official venue */}
      {selectedVenue && !routeEnabled && (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          aria-hidden="true"
        >
          <svg
            width="92"
            height="92"
            viewBox="0 0 92 92"
            fill="none"
            className="text-slate-900/35"
          >
            <path d="M18 4H4V18" stroke="currentColor" strokeWidth="1.5" />
            <path d="M74 4H88V18" stroke="currentColor" strokeWidth="1.5" />
            <path d="M18 88H4V74" stroke="currentColor" strokeWidth="1.5" />
            <path d="M74 88H88V74" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </div>
      )}

      {/* Map Layer Selector */}
      <div
        role="group"
        aria-label="Map layer"
        className="absolute top-3 right-3 z-20 inline-flex items-center p-1 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg shadow-sm"
      >
        {(['roadmap', 'satellite', 'terrain', 'hybrid'] as MapTypeOption[]).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onChangeMapType(option)}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              mapType === option
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {option === 'roadmap' ? 'Map' : option}
          </button>
        ))}
      </div>

      {/* Exact Coordinate Lock & Directions Bar */}
      {selectedVenue && selectedVenue.lat !== undefined && selectedVenue.lng !== undefined && (
        <div className="absolute left-3 right-3 sm:right-auto bottom-3 z-20 sm:max-w-[460px] bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg shadow-sm p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <span>{CATEGORY_STYLE[selectedVenue.category].label}</span>
                {selectedVenue.cityRegion && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{selectedVenue.cityRegion}</span>
                  </>
                )}
              </div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900 truncate">
                {selectedVenue.displayName ?? selectedVenue.venueName}
              </div>
            </div>
            {infoOpenId !== selectedVenue.id && (
              <button
                type="button"
                onClick={() => setInfoOpenId(selectedVenue.id)}
                className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
              >
                Details
              </button>
            )}
          </div>

          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-xs font-medium tabular-nums text-slate-800 whitespace-nowrap">
                {selectedVenue.lat.toFixed(6)}, {selectedVenue.lng.toFixed(6)}
              </span>
              <button
                type="button"
                onClick={handleCopyCoords}
                aria-label="Copy coordinates"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {copiedCoords ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleRoute}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  routeEnabled
                    ? 'bg-blue-700 text-white hover:bg-blue-800'
                    : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                }`}
              >
                {routeEnabled ? (
                  <>
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    Clear Route
                  </>
                ) : (
                  <>
                    <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                    Directions
                  </>
                )}
              </button>

              {selectedVenue.googleMapsURI && (
                <a
                  href={selectedVenue.googleMapsURI}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  Maps
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>

          {routeEnabled && (
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                {(['DRIVING', 'WALKING', 'TRANSIT'] as TravelModeOption[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChangeTravelMode(mode)}
                    className={`px-2 py-1 text-[11px] font-medium rounded capitalize whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      travelMode === mode
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode.toLowerCase()}
                  </button>
                ))}
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-700">
                {routeLoading && 'Calculating…'}
                {!routeLoading && routeError && (
                  <span className="font-sans text-rose-700">{routeError}</span>
                )}
                {!routeLoading && !routeError && routeSummary && (
                  <span>
                    {formatDistance(routeSummary.distanceMeters)} ·{' '}
                    {formatDuration(routeSummary.durationMillis)}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
