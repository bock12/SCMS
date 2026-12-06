import type { ChurchBranch, ChurchEvent } from './types';

export interface CoordinatesPair {
  lat: number;
  lng: number;
}

export interface CoordinateValidationResult {
  valid: boolean;
  latitude: number | null;
  longitude: number | null;
  error?: string;
}

export type ResolvedEventLocationSource =
  | 'event'
  | 'branch'
  | 'address'
  | 'unconfigured';

export interface ResolvedEventLocation {
  source: ResolvedEventLocationSource;
  coordinates: CoordinatesPair | null;
  hasCoordinates: boolean;
  isConfigured: boolean;
  displayLocation: string;
  sourceLabel: string;
  googleMapsHref: string | null;
  hostingBranch: ChurchBranch | null;
}

function isBlankCoordinateValue(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
}

/**
 * Validates an optional latitude/longitude pair.
 * Both coordinates must either be empty together or finite WGS84 coordinates within [-90, 90] and [-180, 180].
 */
export function validateOptionalCoordinatePair(
  latInput: unknown,
  lngInput: unknown
): CoordinateValidationResult {
  const latEmpty = isBlankCoordinateValue(latInput);
  const lngEmpty = isBlankCoordinateValue(lngInput);

  if (latEmpty && lngEmpty) {
    return { valid: true, latitude: null, longitude: null };
  }

  if (latEmpty !== lngEmpty) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Both latitude and longitude must be provided together, or both left empty.'
    };
  }

  const lat = Number(latInput);
  const lng = Number(lngInput);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Latitude must be a finite number between -90 and 90.'
    };
  }

  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Longitude must be a finite number between -180 and 180.'
    };
  }

  return {
    valid: true,
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6))
  };
}

/**
 * Extracts a validated coordinate pair only when both latitude and longitude are present and valid.
 */
export function getValidCoordinatePair(
  latitude: unknown,
  longitude: unknown
): CoordinatesPair | null {
  const validated = validateOptionalCoordinatePair(latitude, longitude);
  if (!validated.valid || validated.latitude === null || validated.longitude === null) {
    return null;
  }
  return {
    lat: validated.latitude,
    lng: validated.longitude
  };
}

/**
 * Formats a branch's physical address from street, city, and state/region fields.
 */
export function formatBranchAddress(
  branch?: Pick<ChurchBranch, 'address' | 'city' | 'state' | 'state_or_region'> | null
): string {
  if (!branch) return '';
  const stateValue = branch.state || branch.state_or_region || '';
  return [branch.address, branch.city, stateValue]
    .map(part => String(part || '').trim())
    .filter(Boolean)
    .join(', ');
}

/**
 * Resolves an event's physical location and GPS coordinates strictly in this priority order:
 * 1. Event-specific GPS coordinates, if configured.
 * 2. Hosting branch GPS coordinates (matching event.branch_id only — never another branch or church-wide settings).
 * 3. Manually entered event address, if available (without fabricating GPS coordinates).
 * 4. Explicit unconfigured status ("Location not configured").
 */
export function resolveEventLocation(params: {
  event: Pick<ChurchEvent, 'branch_id' | 'location' | 'latitude' | 'longitude'>;
  branch?: ChurchBranch | null;
  branchesById?: Map<string, ChurchBranch> | Record<string, ChurchBranch> | null;
  overrideLocation?: string | null;
}): ResolvedEventLocation {
  const { event, branch, branchesById, overrideLocation } = params;

  const eventBranchId = event.branch_id ? String(event.branch_id).trim() : '';
  let hostingBranch: ChurchBranch | null = null;
  if (eventBranchId) {
    if (branch && branch.id === eventBranchId) {
      hostingBranch = branch;
    } else if (branchesById instanceof Map) {
      hostingBranch = branchesById.get(eventBranchId) || null;
    } else if (branchesById && typeof branchesById === 'object') {
      hostingBranch = branchesById[eventBranchId] || null;
    }
  }

  const manualAddress = String(overrideLocation ?? event.location ?? '').trim();
  const branchAddress = formatBranchAddress(hostingBranch);
  const resolvedAddress = manualAddress || branchAddress;

  // Priority 1: Event-specific GPS coordinates
  const eventCoords = getValidCoordinatePair(event.latitude, event.longitude);
  if (eventCoords) {
    return {
      source: 'event',
      coordinates: eventCoords,
      hasCoordinates: true,
      isConfigured: true,
      displayLocation: resolvedAddress || hostingBranch?.name || 'Event Venue',
      sourceLabel: 'Event Venue Pin',
      googleMapsHref: `https://www.google.com/maps/search/?api=1&query=${eventCoords.lat},${eventCoords.lng}`,
      hostingBranch
    };
  }

  // Priority 2: Hosting branch GPS coordinates (strictly matching event.branch_id)
  const branchCoords = hostingBranch
    ? getValidCoordinatePair(hostingBranch.latitude, hostingBranch.longitude)
    : null;
  if (branchCoords && hostingBranch) {
    return {
      source: 'branch',
      coordinates: branchCoords,
      hasCoordinates: true,
      isConfigured: true,
      displayLocation: resolvedAddress || hostingBranch.name || 'Hosting Branch Premises',
      sourceLabel: `${hostingBranch.name} GPS`,
      googleMapsHref: `https://www.google.com/maps/search/?api=1&query=${branchCoords.lat},${branchCoords.lng}`,
      hostingBranch
    };
  }

  // Priority 3: Manually entered event address (without inventing GPS coordinates)
  if (manualAddress) {
    return {
      source: 'address',
      coordinates: null,
      hasCoordinates: false,
      isConfigured: true,
      displayLocation: manualAddress,
      sourceLabel: 'Venue Address Only',
      googleMapsHref: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(manualAddress)}`,
      hostingBranch
    };
  }

  // Priority 4: Location has not been configured
  return {
    source: 'unconfigured',
    coordinates: null,
    hasCoordinates: false,
    isConfigured: false,
    displayLocation: 'Location not configured',
    sourceLabel: 'Not Configured',
    googleMapsHref: null,
    hostingBranch
  };
}
