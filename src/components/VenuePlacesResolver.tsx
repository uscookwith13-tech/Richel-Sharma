import { useEffect, useRef } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import type { GroundedVenue, ResolvedVenueLocation } from '../types';

interface VenuePlacesResolverProps {
  requestId: string;
  venues: GroundedVenue[];
  onResolved: (requestId: string, results: ResolvedVenueLocation[]) => void;
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const upper = msg.toUpperCase();
  return (
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('QUOTA') ||
    upper.includes('429')
  );
}

/**
 * Resolves grounded public official venues directly against Google Maps Platform
 * Places API (New) `Place.searchByText`, ensuring all coordinates, addresses,
 * Place IDs, and URIs originate strictly from Google Maps Platform.
 */
export function VenuePlacesResolver({
  requestId,
  venues,
  onResolved,
}: VenuePlacesResolverProps) {
  const placesLib = useMapsLibrary('places');
  const venuesRef = useRef<GroundedVenue[]>(venues);
  const onResolvedRef = useRef(onResolved);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: Promise<ResolvedVenueLocation[]> } | null>(
    null
  );

  useEffect(() => {
    venuesRef.current = venues;
    onResolvedRef.current = onResolved;
  });

  // Serialize to a primitive key so array/object references never retrigger fetches
  const venuesKey = venues.map((v) => `${v.id}:${v.searchQuery}`).join('|');

  useEffect(() => {
    if (!requestId || !venuesKey || !placesLib) return;

    const fullKey = `${requestId}::${venuesKey}`;
    if (lastFetchedKeyRef.current === fullKey) return;

    let cancelled = false;
    let activePromise: Promise<ResolvedVenueLocation[]>;

    if (inFlightRef.current?.key === fullKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      const targetVenues = venuesRef.current;

      activePromise = Promise.all(
        targetVenues.map(async (venue): Promise<ResolvedVenueLocation> => {
          try {
            const response = await placesLib.Place.searchByText({
              textQuery: venue.searchQuery,
              fields: [
                'id',
                'displayName',
                'formattedAddress',
                'location',
                'googleMapsURI',
                'websiteURI',
                'nationalPhoneNumber',
                'regularOpeningHours',
              ],
              maxResultCount: 1,
            });

            const place = response.places?.[0];
            if (!place || !place.location) {
              return {
                ...venue,
                status: 'not_found',
                errorMessage: 'No exact match returned on Google Maps for this venue.',
              };
            }

            let openNow: boolean | null = null;
            if (typeof place.isOpen === 'function') {
              try {
                const openStatus = await place.isOpen();
                if (typeof openStatus === 'boolean') openNow = openStatus;
              } catch {
                openNow = null;
              }
            }

            return {
              ...venue,
              placeId: place.id,
              displayName: place.displayName ?? venue.venueName,
              formattedAddress: place.formattedAddress ?? undefined,
              lat: place.location.lat(),
              lng: place.location.lng(),
              googleMapsURI: place.googleMapsURI ?? undefined,
              websiteURI: place.websiteURI ?? undefined,
              phoneNumber: place.nationalPhoneNumber ?? undefined,
              openNow,
              status: 'resolved',
            };
          } catch (err: unknown) {
            if (isQuotaError(err)) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
            console.error(`Places lookup failed for "${venue.searchQuery}":`, err);
            return {
              ...venue,
              status: 'error',
              errorMessage: isQuotaError(err)
                ? 'Google Maps quota reached while resolving this venue.'
                : 'Unable to verify this venue on Google Maps right now.',
            };
          }
        })
      );

      inFlightRef.current = { key: fullKey, promise: activePromise };
    }

    activePromise
      .then((resolved) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === fullKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = fullKey;
        onResolvedRef.current(requestId, resolved);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === fullKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = fullKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, requestId, venuesKey]);

  return null;
}
