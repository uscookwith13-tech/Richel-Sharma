export type AllocationCategory = 'net' | 'district' | 'active';
export type AllocationFilter = 'all' | 'net' | 'active';
export type SidebarTab = 'locator' | 'directory' | 'saved';
export type MapTypeOption = 'roadmap' | 'satellite' | 'terrain' | 'hybrid';
export type TravelModeOption = 'DRIVING' | 'WALKING' | 'TRANSIT';

export interface GroundedVenue {
  id: string;
  label: string;
  category: AllocationCategory;
  venueName: string;
  cityRegion: string;
  searchQuery: string;
  description: string;
  scheduleNote?: string;
}

export interface CitationSource {
  title: string;
  url: string;
}

export interface OfficialLookupResult {
  query: string;
  fullName: string;
  title: string;
  partyOrBody: string;
  jurisdiction: string;
  currentRoleStatus: string;
  summary: string;
  lastVerifiedLabel: string;
  venues: GroundedVenue[];
  sources: CitationSource[];
}

export interface ResolvedVenueLocation extends GroundedVenue {
  placeId?: string;
  displayName?: string;
  formattedAddress?: string;
  lat?: number;
  lng?: number;
  googleMapsURI?: string;
  websiteURI?: string;
  phoneNumber?: string;
  openNow?: boolean | null;
  status: 'pending' | 'resolved' | 'not_found' | 'error';
  errorMessage?: string;
}

export interface DirectoryEntry {
  id: string;
  name: string;
  role: string;
  jurisdiction: string;
  region: string;
}

export interface SavedLookup {
  query: string;
  fullName: string;
  title: string;
  jurisdiction: string;
  savedAt: number;
}

export interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
  travelMode: TravelModeOption;
}
