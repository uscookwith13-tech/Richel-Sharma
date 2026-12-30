import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  List,
  MapPin,
  Search,
  Trash2,
} from 'lucide-react';
import { TopBar } from './components/TopBar';
import { CivicMap } from './components/CivicMap';
import { VenuePlacesResolver } from './components/VenuePlacesResolver';
import { FEATURED_OFFICIALS } from './data/directory';
import type {
  AllocationFilter,
  MapTypeOption,
  OfficialLookupResult,
  ResolvedVenueLocation,
  RouteSummary,
  SavedLookup,
  SidebarTab,
  TravelModeOption,
} from './types';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
const SAVED_STORAGE_KEY = 'netallocation_saved_lookups_v1';

function loadSavedLookups(): SavedLookup[] {
  try {
    const raw = localStorage.getItem(SAVED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedLookup =>
          Boolean(item) &&
          typeof item.query === 'string' &&
          typeof item.fullName === 'string' &&
          typeof item.title === 'string'
      )
      .slice(0, 24);
  } catch {
    return [];
  }
}

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [activeTab, setActiveTab] = useState<SidebarTab>('locator');
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');

  const [searchInput, setSearchInput] = useState('');
  const [allocationFilter, setAllocationFilter] = useState<AllocationFilter>('all');
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [lookupResult, setLookupResult] = useState<OfficialLookupResult | null>(null);
  const [lookupRequestId, setLookupRequestId] = useState('');
  const [resolvedVenues, setResolvedVenues] = useState<ResolvedVenueLocation[]>([]);
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);

  const [savedLookups, setSavedLookups] = useState<SavedLookup[]>(() => loadSavedLookups());
  const [directoryFilter, setDirectoryFilter] = useState('');

  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocatingUser, setIsLocatingUser] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  const [routeEnabled, setRouteEnabled] = useState(false);
  const [travelMode, setTravelMode] = useState<TravelModeOption>('DRIVING');
  const [mapType, setMapType] = useState<MapTypeOption>('roadmap');
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedLookups));
    } catch {
      // Ignore storage write errors
    }
  }, [savedLookups]);

  const performLookup = useCallback(
    async (rawQuery: string, modeHint: AllocationFilter = allocationFilter) => {
      const cleaned = rawQuery.trim();
      if (cleaned.length < 2) {
        setSearchError('Enter a politician name or official title.');
        return;
      }

      setActiveTab('locator');
      setSearchInput(cleaned);
      setIsSearching(true);
      setSearchError(null);
      setRouteEnabled(false);
      setRouteSummary(null);
      setRouteError(null);
      setLocationNotice(null);

      try {
        const response = await fetch('/api/politician-lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: cleaned,
            mode: modeHint === 'active' ? 'active' : 'net',
          }),
        });

        const payload = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(
            payload?.error || 'Could not locate public official records right now.'
          );
        }

        const data = payload as OfficialLookupResult;
        const reqId = `${Date.now()}-${data.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        setLookupResult(data);
        setLookupRequestId(reqId);
        setResolvedVenues(
          data.venues.map((v) => ({
            ...v,
            status: 'pending',
          }))
        );
        setSelectedVenueId(data.venues[0]?.id ?? null);
        setMobileView('map');
      } catch (err: unknown) {
        setSearchError(
          err instanceof Error ? err.message : 'Unable to complete official lookup.'
        );
      } finally {
        setIsSearching(false);
      }
    },
    [allocationFilter]
  );

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    void performLookup(searchInput, allocationFilter);
  };

  const handleVenuesResolved = useCallback(
    (reqId: string, results: ResolvedVenueLocation[]) => {
      setResolvedVenues((prev) => {
        if (reqId !== lookupRequestId) return prev;
        return results;
      });
      setSelectedVenueId((current) => {
        const firstResolved = results.find((v) => v.status === 'resolved');
        if (!current) return firstResolved?.id ?? null;
        const stillValid = results.find((v) => v.id === current && v.status === 'resolved');
        return stillValid?.id ?? firstResolved?.id ?? current;
      });
    },
    [lookupRequestId]
  );

  const filteredVenues = useMemo(() => {
    if (allocationFilter === 'all') return resolvedVenues;
    if (allocationFilter === 'net') {
      return resolvedVenues.filter((v) => v.category === 'net' || v.category === 'district');
    }
    return resolvedVenues.filter((v) => v.category === 'active');
  }, [resolvedVenues, allocationFilter]);

  const filteredDirectory = useMemo(() => {
    const q = directoryFilter.trim().toLowerCase();
    if (!q) return FEATURED_OFFICIALS;
    return FEATURED_OFFICIALS.filter(
      (entry) =>
        entry.name.toLowerCase().includes(q) ||
        entry.role.toLowerCase().includes(q) ||
        entry.jurisdiction.toLowerCase().includes(q) ||
        entry.region.toLowerCase().includes(q)
    );
  }, [directoryFilter]);

  const isCurrentSaved = useMemo(() => {
    if (!lookupResult) return false;
    return savedLookups.some(
      (item) => item.fullName.toLowerCase() === lookupResult.fullName.toLowerCase()
    );
  }, [lookupResult, savedLookups]);

  const handleToggleSave = () => {
    if (!lookupResult) return;
    setSavedLookups((prev) => {
      const exists = prev.some(
        (item) => item.fullName.toLowerCase() === lookupResult.fullName.toLowerCase()
      );
      if (exists) {
        return prev.filter(
          (item) => item.fullName.toLowerCase() !== lookupResult.fullName.toLowerCase()
        );
      }
      return [
        {
          query: lookupResult.fullName,
          fullName: lookupResult.fullName,
          title: lookupResult.title,
          jurisdiction: lookupResult.jurisdiction,
          savedAt: Date.now(),
        },
        ...prev,
      ].slice(0, 24);
    });
  };

  const handleRemoveSaved = (fullName: string) => {
    setSavedLookups((prev) => prev.filter((item) => item.fullName !== fullName));
  };

  const requestUserLocation = useCallback((enableRouteAfter = false) => {
    if (!navigator.geolocation) {
      setLocationNotice('Location access is not supported by this browser.');
      return;
    }
    setIsLocatingUser(true);
    setLocationNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setIsLocatingUser(false);
        setMobileView('map');
        if (enableRouteAfter) {
          setRouteEnabled(true);
        }
      },
      () => {
        setIsLocatingUser(false);
        setLocationNotice(
          'Location permission was denied. Allow location access in your browser to center on your position or calculate routes.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  const handleToggleRoute = useCallback(() => {
    if (routeEnabled) {
      setRouteEnabled(false);
      return;
    }
    if (!userLocation) {
      requestUserLocation(true);
      return;
    }
    setRouteEnabled(true);
  }, [routeEnabled, userLocation, requestUserLocation]);

  const mapContent = MAPS_API_KEY ? (
    <APIProvider
      apiKey={MAPS_API_KEY}
      language="en"
      region="US"
      libraries={['places', 'marker', 'routes']}
    >
      {lookupResult && lookupResult.venues.length > 0 && (
        <VenuePlacesResolver
          requestId={lookupRequestId}
          venues={lookupResult.venues}
          onResolved={handleVenuesResolved}
        />
      )}
      <CivicMap
        officialName={lookupResult?.fullName ?? null}
        venues={filteredVenues}
        selectedVenueId={selectedVenueId}
        onSelectVenue={(id) => {
          setSelectedVenueId(id);
          setMobileView('map');
        }}
        userLocation={userLocation}
        routeEnabled={routeEnabled}
        travelMode={travelMode}
        onToggleRoute={handleToggleRoute}
        onChangeTravelMode={setTravelMode}
        mapType={mapType}
        onChangeMapType={setMapType}
        routeSummary={routeSummary}
        routeError={routeError}
        routeLoading={routeLoading}
        onRouteSummaryChange={setRouteSummary}
        onRouteErrorChange={setRouteError}
        onRouteLoadingChange={setRouteLoading}
      />
    </APIProvider>
  ) : (
    <div className="w-full h-full bg-slate-100 flex items-center justify-center p-8">
      <div className="max-w-md bg-white border border-slate-200 rounded-lg p-6 text-center">
        <h2 className="text-base font-semibold text-slate-900">
          Google Maps key not configured
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Enable Google Maps Platform to display live maps and resolve exact public office coordinates.
        </p>
      </div>
    </div>
  );

  return (
    <div className="h-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <TopBar
        activeTab={activeTab}
        savedCount={savedLookups.length}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setMobileView('list');
        }}
        onLocateUser={() => requestUserLocation(false)}
        isLocatingUser={isLocatingUser}
      />

      {/* Mobile View Switcher */}
      <div className="md:hidden flex items-center justify-between px-4 py-2 bg-white border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-4 text-xs font-medium">
          {(['locator', 'directory', 'saved'] as SidebarTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setActiveTab(tab);
                setMobileView('list');
              }}
              className={`capitalize whitespace-nowrap cursor-pointer ${
                activeTab === tab ? 'text-blue-700 font-semibold' : 'text-slate-500'
              }`}
            >
              {tab === 'saved' && savedLookups.length > 0 ? `Saved (${savedLookups.length})` : tab}
            </button>
          ))}
        </div>
        <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
          <button
            type="button"
            onClick={() => setMobileView('list')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
              mobileView === 'list' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <List className="w-3.5 h-3.5" aria-hidden="true" />
            Panel
          </button>
          <button
            type="button"
            onClick={() => setMobileView('map')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
              mobileView === 'map' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
            Map
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <main className="flex-1 min-h-0 flex flex-col md:flex-row relative">
        {/* Left Workspace Rail */}
        <aside
          className={`${
            mobileView === 'map' ? 'hidden md:flex' : 'flex'
          } flex-col w-full md:w-[400px] lg:w-[420px] shrink-0 h-full bg-white border-r border-slate-200 min-h-0`}
        >
          {/* Persistent Search & Allocation Mode Filter */}
          <div className="p-4 border-b border-slate-200 shrink-0">
            <form onSubmit={handleSearchSubmit} className="relative">
              <label htmlFor="official-search" className="sr-only">
                Search politician or public office
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    id="official-search"
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search politician name or office..."
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearching}
                  className="px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 active:bg-blue-900 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  {isSearching ? 'Locating…' : 'Locate'}
                </button>
              </div>
            </form>

            {/* Interactive Allocation Layer Tabs */}
            <div className="mt-3 flex items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Allocation layer"
                className="inline-flex items-center p-1 bg-slate-100 rounded-md w-full"
              >
                {(
                  [
                    { id: 'all', label: 'All Layers' },
                    { id: 'net', label: 'Net Allocation' },
                    { id: 'active', label: 'Active Allocation' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={allocationFilter === item.id}
                    onClick={() => setAllocationFilter(item.id)}
                    className={`flex-1 px-2 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      allocationFilter === item.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {locationNotice && (
              <p className="mt-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                {locationNotice}
              </p>
            )}

            {searchError && (
              <p className="mt-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-md px-3 py-2">
                {searchError}
              </p>
            )}
          </div>

          {/* Scrollable Workspace Content */}
          <div className="flex-1 overflow-y-auto workspace-scroll min-h-0">
            {activeTab === 'locator' && (
              <div className="p-4">
                {isSearching && (
                  <div className="space-y-4" aria-live="polite" aria-label="Searching official records">
                    <div className="space-y-2 pb-4 border-b border-slate-100">
                      <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
                      <div className="h-4 w-64 bg-slate-100 rounded animate-pulse" />
                      <div className="h-3 w-full bg-slate-100 rounded animate-pulse mt-3" />
                      <div className="h-3 w-5/6 bg-slate-100 rounded animate-pulse" />
                    </div>
                    {[0, 1, 2].map((idx) => (
                      <div key={idx} className="py-3 border-b border-slate-100 space-y-2">
                        <div className="h-3 w-28 bg-slate-100 rounded animate-pulse" />
                        <div className="h-4 w-56 bg-slate-200 rounded animate-pulse" />
                        <div className="h-3 w-44 bg-slate-100 rounded animate-pulse" />
                      </div>
                    ))}
                  </div>
                )}

                {!isSearching && !lookupResult && (
                  <div>
                    <h1 className="text-xl font-bold tracking-tight text-slate-900">
                      Public Official Locator
                    </h1>
                    <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                      Search any politician or officeholder worldwide to pinpoint their verified government seats, constituency offices, and scheduled civic venues on Google Maps.
                    </p>

                    <div className="mt-5 pt-4 border-t border-slate-200">
                      <div className="flex items-center justify-between">
                        <h2 className="text-xs font-semibold text-slate-900">
                          Featured Officials
                        </h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('directory')}
                          className="text-xs font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
                        >
                          Browse all
                        </button>
                      </div>
                      <ul className="mt-2 divide-y divide-slate-100">
                        {FEATURED_OFFICIALS.slice(0, 6).map((official) => (
                          <li key={official.id}>
                            <button
                              type="button"
                              onClick={() => void performLookup(official.name)}
                              className="w-full py-3 flex items-start justify-between gap-3 text-left hover:bg-slate-50 -mx-2 px-2 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                            >
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-slate-900 truncate">
                                  {official.name}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5 truncate">
                                  {official.role} · {official.jurisdiction}
                                </div>
                              </div>
                              <MapPin
                                className="w-4 h-4 text-slate-400 shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <p className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
                      For public accountability and safety, this directory maps only official public offices, parliament seats, and publicly reported civic venues — never private residences or personal live locations.
                    </p>
                  </div>
                )}

                {!isSearching && lookupResult && (
                  <div>
                    {/* Official Profile Header */}
                    <div className="pb-4 border-b border-slate-200">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h1 className="text-lg font-bold tracking-tight text-slate-900">
                            {lookupResult.fullName}
                          </h1>
                          <p className="mt-0.5 text-sm font-medium text-slate-700">
                            {lookupResult.title}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleToggleSave}
                          aria-label={isCurrentSaved ? 'Remove from saved' : 'Save official'}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        >
                          {isCurrentSaved ? (
                            <>
                              <BookmarkCheck className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                              Saved
                            </>
                          ) : (
                            <>
                              <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                              Save
                            </>
                          )}
                        </button>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span>{lookupResult.partyOrBody}</span>
                        <span aria-hidden="true">·</span>
                        <span>{lookupResult.jurisdiction}</span>
                        <span aria-hidden="true">·</span>
                        <span>{lookupResult.currentRoleStatus}</span>
                      </div>

                      {lookupResult.summary && (
                        <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                          {lookupResult.summary}
                        </p>
                      )}
                    </div>

                    {/* Verified Venue Locations */}
                    <div className="pt-4">
                      <div className="flex items-center justify-between">
                        <h2 className="text-xs font-semibold text-slate-900">
                          Public Locations ({filteredVenues.length})
                        </h2>
                        <span className="text-[11px] text-slate-500">
                          Checked {lookupResult.lastVerifiedLabel}
                        </span>
                      </div>

                      {filteredVenues.length === 0 ? (
                        <div className="mt-3 py-6 text-center border border-slate-200 rounded-md bg-slate-50 px-4">
                          <p className="text-xs text-slate-600">
                            No venues in this layer for {lookupResult.fullName}.
                          </p>
                          <button
                            type="button"
                            onClick={() => setAllocationFilter('all')}
                            className="mt-2 text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                          >
                            Show all layers
                          </button>
                        </div>
                      ) : (
                        <ul className="mt-2 divide-y divide-slate-200">
                          {filteredVenues.map((venue) => {
                            const isSelected = selectedVenueId === venue.id;
                            const categoryText =
                              venue.category === 'active'
                                ? 'Active Allocation'
                                : venue.category === 'district'
                                ? 'District Office'
                                : 'Net Allocation';
                            const accentText =
                              venue.category === 'active'
                                ? 'text-emerald-700'
                                : venue.category === 'district'
                                ? 'text-amber-700'
                                : 'text-blue-700';

                            return (
                              <li key={venue.id}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedVenueId(venue.id);
                                    setMobileView('map');
                                  }}
                                  className={`w-full py-3.5 px-3 -mx-3 rounded-md text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className={`font-semibold ${accentText}`}>
                                      {categoryText} · {venue.label}
                                    </span>
                                    {venue.openNow !== undefined && venue.openNow !== null && (
                                      <span className="text-slate-500">
                                        {venue.openNow ? 'Open now' : 'Closed'}
                                      </span>
                                    )}
                                  </div>

                                  <div className="mt-1 text-sm font-semibold text-slate-900">
                                    {venue.displayName ?? venue.venueName}
                                  </div>

                                  {venue.status === 'pending' && (
                                    <p className="mt-1 text-xs text-slate-500">
                                      Resolving exact location on Google Maps…
                                    </p>
                                  )}

                                  {venue.formattedAddress && (
                                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                                      {venue.formattedAddress}
                                    </p>
                                  )}

                                  {venue.description && (
                                    <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                                      {venue.description}
                                    </p>
                                  )}

                                  {venue.scheduleNote && (
                                    <p className="mt-1 text-xs text-slate-700 font-medium">
                                      {venue.scheduleNote}
                                    </p>
                                  )}

                                  {venue.lat !== undefined && venue.lng !== undefined && (
                                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                                      <span>
                                        {venue.lat.toFixed(5)}, {venue.lng.toFixed(5)}
                                      </span>
                                      {venue.placeId && (
                                        <span className="truncate max-w-[140px]">
                                          {venue.placeId}
                                        </span>
                                      )}
                                    </div>
                                  )}

                                  {(venue.status === 'not_found' || venue.status === 'error') &&
                                    venue.errorMessage && (
                                      <p className="mt-1 text-xs text-amber-800">
                                        {venue.errorMessage}
                                      </p>
                                    )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>

                    {/* Grounded Web Sources */}
                    {lookupResult.sources.length > 0 && (
                      <div className="mt-5 pt-4 border-t border-slate-200">
                        <h2 className="text-xs font-semibold text-slate-900">
                          Public Sources
                        </h2>
                        <ul className="mt-2 space-y-1.5">
                          {lookupResult.sources.map((src) => (
                            <li key={src.url}>
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs text-blue-700 hover:text-blue-900 hover:underline max-w-full"
                              >
                                <span className="truncate">{src.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <p className="mt-5 pt-4 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
                      Public offices and reported civic venues only. Coordinates and addresses are resolved live from Google Maps Platform.
                    </p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'directory' && (
              <div className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">
                    Global Public Directory
                  </h2>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {filteredDirectory.length} entries
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Select an official to resolve their verified offices and civic venues live on Google Maps.
                </p>

                <input
                  type="text"
                  value={directoryFilter}
                  onChange={(e) => setDirectoryFilter(e.target.value)}
                  placeholder="Filter by name, office, or region…"
                  className="mt-3 w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />

                <ul className="mt-3 divide-y divide-slate-100">
                  {filteredDirectory.map((entry) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        onClick={() => void performLookup(entry.name)}
                        className="w-full py-3 px-2 -mx-2 flex items-start justify-between gap-3 text-left hover:bg-slate-50 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {entry.name}
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5 truncate">
                            {entry.role}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {entry.jurisdiction} · {entry.region}
                          </div>
                        </div>
                        <span className="text-xs font-medium text-blue-700 whitespace-nowrap shrink-0 mt-1">
                          Locate
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {activeTab === 'saved' && (
              <div className="p-4">
                <h2 className="text-base font-bold text-slate-900">Saved Officials</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Re-open any saved official to fetch fresh venue locations from Google Maps.
                </p>

                {savedLookups.length === 0 ? (
                  <div className="mt-6 py-8 px-4 text-center border border-slate-200 rounded-md bg-slate-50">
                    <p className="text-sm font-medium text-slate-800">
                      No saved officials yet
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Search for a politician or browse the directory, then click Save.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('directory')}
                      className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                    >
                      Browse Directory
                    </button>
                  </div>
                ) : (
                  <ul className="mt-3 divide-y divide-slate-100">
                    {savedLookups.map((item) => (
                      <li
                        key={item.fullName}
                        className="py-3 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => void performLookup(item.query)}
                          className="flex-1 min-w-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                        >
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {item.fullName}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 truncate">
                            {item.title} · {item.jurisdiction}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveSaved(item.fullName)}
                          aria-label={`Remove ${item.fullName}`}
                          className="p-2 text-slate-400 hover:text-rose-700 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Quiet Footer */}
          <footer className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 shrink-0 flex items-center justify-between text-[11px] text-slate-500">
            <span>netallocation.com · activeallocation.com</span>
            <span>Civic Records</span>
          </footer>
        </aside>

        {/* Right Full-Bleed Interactive Google Map */}
        <section
          aria-label="Interactive Google Map"
          className={`${
            mobileView === 'list' ? 'hidden md:block' : 'block'
          } flex-1 min-h-0 h-full relative`}
        >
          {mapContent}
        </section>
      </main>
    </div>
  );
}
