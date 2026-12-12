import { ChurchProfile } from './types';

const STORAGE_KEY = 'faithconnect_church_profile_v1';

export const MIN_GEOFENCE_RADIUS_METERS = 50;
export const MAX_GEOFENCE_RADIUS_METERS = 500;
export const DEFAULT_GEOFENCE_RADIUS_METERS = 250;

export function normalizeGeofenceRadius(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_GEOFENCE_RADIUS_METERS;
  return Math.min(MAX_GEOFENCE_RADIUS_METERS, Math.max(MIN_GEOFENCE_RADIUS_METERS, Math.round(num)));
}

export const DEFAULT_CHURCH_PROFILE: ChurchProfile = {
  name: 'FaithConnect Grace Cathedral',
  main_title: 'FaithConnect',
  subtle_title: 'Grace Cathedral',
  senior_pastor: 'Rev. Sarah Johnson & Pastor David Miller',
  phone: '+232 76 543 210',
  email: 'grace@faithconnect.church',
  address: '120 Grace Way, Off Circular Road, Freetown',
  city: 'Freetown',
  state_country: 'Sierra Leone',
  logo_url: 'https://images.unsplash.com/photo-1548625361-185b1e6002f2?auto=format&fit=crop&q=80&w=200&h=200',
  latitude: 8.484,
  longitude: -13.229,
  geofence_radius_meters: DEFAULT_GEOFENCE_RADIUS_METERS,
  website: 'https://faithconnect.church',
  mission_statement: 'Empowering believer communities, promoting transformation, and spreading love and hope worldwide.',
  primary_color: '#4f46e5',
  secondary_color: '#10b981',
  service_times: [
    'Sunday Morning Celebration: 9:00 AM & 11:30 AM',
    'Wednesday Midweek Communion & Bible Study: 7:00 PM',
    'Friday Night Intercessory Prayer Vigil: 10:00 PM'
  ]
};

const MAX_LOGO_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_LOGO_DATA_URL_LENGTH = 600_000;
const ALLOWED_RASTER_EXTENSIONS = /\.(png|jpe?g|webp|gif|bmp|avif|ico)$/i;
const ALLOWED_DATA_IMAGE_URL = /^data:image\/(png|jpeg|jpg|webp|gif|bmp|avif|x-icon|vnd\.microsoft\.icon|svg\+xml);(charset=[^;,]+;)?base64,[a-z0-9+/=\s]+$/i;

export function sanitizeChurchLogoUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (ALLOWED_DATA_IMAGE_URL.test(trimmed)) return trimmed.replace(/\s+/g, '');
  return '';
}

function utf8ToBase64(text: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(text, 'utf8').toString('base64');
  }
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function sanitizeSvgDataUrl(svgText: string): string {
  const cleaned = svgText
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*("\s*(?:javascript|vbscript):[^"]*"|'\s*(?:javascript|vbscript):[^']*')/gi, '')
    .trim();

  if (!/<svg[\s>]/i.test(cleaned)) {
    throw new Error('The selected SVG file does not contain valid SVG image markup.');
  }

  const encoded = `data:image/svg+xml;base64,${utf8ToBase64(cleaned)}`;
  if (encoded.length > MAX_LOGO_DATA_URL_LENGTH) {
    throw new Error('The SVG logo is too large after encoding. Please use a simpler SVG under 400KB.');
  }
  return encoded;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function inferImageMimeType(file: File): string {
  const mime = (file.type || '').toLowerCase().trim();
  if (mime.startsWith('image/')) return mime;
  const name = (file.name || '').toLowerCase();
  if (/\.png$/.test(name)) return 'image/png';
  if (/\.jpe?g$/.test(name)) return 'image/jpeg';
  if (/\.webp$/.test(name)) return 'image/webp';
  if (/\.gif$/.test(name)) return 'image/gif';
  if (/\.bmp$/.test(name)) return 'image/bmp';
  if (/\.avif$/.test(name)) return 'image/avif';
  if (/\.ico$/.test(name)) return 'image/x-icon';
  if (/\.svg$/.test(name)) return 'image/svg+xml';
  return 'image/png';
}

async function readFileAsDataUrl(file: Blob, fallbackMimeType = 'image/png'): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Unable to read image file contents.'));
        }
      };
      reader.onerror = () => reject(new Error('Failed to read the selected logo image file.'));
      reader.readAsDataURL(file);
    });
  }
  const buffer = await file.arrayBuffer();
  const mime = file.type && file.type.startsWith('image/') ? file.type : fallbackMimeType;
  return `data:${mime};base64,${bytesToBase64(new Uint8Array(buffer))}`;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode the selected image. Try a PNG, JPG, WEBP, or SVG file.'));
    img.src = src;
  });
}

function compressRasterImage(img: HTMLImageElement, maxDimension: number, preferWebp: boolean): string | null {
  if (typeof document === 'undefined') return null;
  const srcWidth = img.naturalWidth || img.width || maxDimension;
  const srcHeight = img.naturalHeight || img.height || maxDimension;
  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight, 1));
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  const candidates: string[] = [];
  if (preferWebp) {
    const webp = canvas.toDataURL('image/webp', 0.86);
    if (webp.startsWith('data:image/webp')) {
      candidates.push(webp);
    }
  }
  const png = canvas.toDataURL('image/png');
  if (png.startsWith('data:image/png')) {
    candidates.push(png);
  }
  if (!candidates.some(c => c.length <= MAX_LOGO_DATA_URL_LENGTH)) {
    const jpeg = canvas.toDataURL('image/jpeg', 0.82);
    if (jpeg.startsWith('data:image/jpeg')) {
      candidates.push(jpeg);
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.length - b.length);
  return candidates[0];
}

export async function optimizeChurchLogoFile(
  file: File
): Promise<{ dataUrl: string; byteLength: number; wasCompressed: boolean }> {
  const mime = (file.type || '').toLowerCase();
  const fileName = (file.name || '').toLowerCase();
  const isSvg = mime === 'image/svg+xml' || /\.svg$/i.test(fileName);
  const isImage = mime.startsWith('image/') || isSvg || ALLOWED_RASTER_EXTENSIONS.test(fileName);

  if (!isImage) {
    throw new Error('Please choose a valid image file (PNG, JPG, WEBP, GIF, or SVG).');
  }
  if (file.size > MAX_LOGO_UPLOAD_BYTES) {
    throw new Error('Logo image file must be less than 10MB.');
  }

  if (isSvg) {
    const svgText = await file.text();
    const dataUrl = sanitizeSvgDataUrl(svgText);
    return { dataUrl, byteLength: dataUrl.length, wasCompressed: false };
  }

  const resolvedMime = inferImageMimeType(file);
  if (typeof Image !== 'undefined' && typeof document !== 'undefined') {
    let objectUrl: string | null = null;
    try {
      const hasObjectUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
      const src = hasObjectUrl ? (objectUrl = URL.createObjectURL(file)) : await readFileAsDataUrl(file, resolvedMime);
      const img = await loadHtmlImage(src);

      for (const maxDim of [512, 320, 224]) {
        const compressed = compressRasterImage(img, maxDim, true);
        if (compressed && compressed.length <= MAX_LOGO_DATA_URL_LENGTH) {
          return {
            dataUrl: compressed,
            byteLength: compressed.length,
            wasCompressed: compressed.length < file.size
          };
        }
      }
    } finally {
      if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
    }
  }

  const rawDataUrl = sanitizeChurchLogoUrl(await readFileAsDataUrl(file, resolvedMime));
  if (!rawDataUrl) {
    throw new Error('Unable to process this image format. Try uploading a PNG, JPG, WEBP, or SVG logo.');
  }
  if (rawDataUrl.length > MAX_LOGO_DATA_URL_LENGTH) {
    throw new Error('Logo image is still too large after processing. Try a smaller PNG or JPG file.');
  }
  return { dataUrl: rawDataUrl, byteLength: rawDataUrl.length, wasCompressed: false };
}

export function getChurchProfile(): ChurchProfile {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) {
      applyChurchTheme(DEFAULT_CHURCH_PROFILE);
      return DEFAULT_CHURCH_PROFILE;
    }
    const parsed = JSON.parse(raw);
    const hasLogoKey = parsed && Object.prototype.hasOwnProperty.call(parsed, 'logo_url');
    const resolvedLogo = hasLogoKey
      ? (parsed.logo_url === '' ? '' : sanitizeChurchLogoUrl(parsed.logo_url))
      : DEFAULT_CHURCH_PROFILE.logo_url;
    const profile: ChurchProfile = {
      ...DEFAULT_CHURCH_PROFILE,
      ...parsed,
      logo_url: resolvedLogo,
      geofence_radius_meters: normalizeGeofenceRadius(
        parsed?.geofence_radius_meters ?? DEFAULT_CHURCH_PROFILE.geofence_radius_meters
      )
    };
    applyChurchTheme(profile);
    return profile;
  } catch (e) {
    console.error('Failed to load church profile from localStorage:', e);
    applyChurchTheme(DEFAULT_CHURCH_PROFILE);
    return DEFAULT_CHURCH_PROFILE;
  }
}

export function saveChurchProfile(profile: ChurchProfile): void {
  const normalizedProfile: ChurchProfile = {
    ...profile,
    logo_url: profile.logo_url ? sanitizeChurchLogoUrl(profile.logo_url) : '',
    geofence_radius_meters: normalizeGeofenceRadius(profile.geofence_radius_meters)
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizedProfile));
    }
  } catch (e: any) {
    console.error('Failed to save church profile to localStorage:', e);
    throw new Error(
      e?.name === 'QuotaExceededError'
        ? 'Browser storage is full, so the church settings could not be saved. Try uploading a smaller logo image or using an image URL.'
        : 'Unable to save church settings in this browser.'
    );
  }
  applyChurchTheme(normalizedProfile);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('church-profile-updated', { detail: normalizedProfile }));
  }
}

export function getConfiguredGeofenceRadius(): number {
  return normalizeGeofenceRadius(getChurchProfile().geofence_radius_meters);
}

export function applyChurchTheme(profile: ChurchProfile): void {
  if (typeof document === 'undefined') return;

  const primary = profile.primary_color || '#4f46e5';
  const secondary = profile.secondary_color || '#10b981';

  let styleEl = document.getElementById('church-dynamic-theme');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'church-dynamic-theme';
    document.head.appendChild(styleEl);
  }

  styleEl.textContent = `
    :root {
      --church-primary-color: ${primary};
      --church-secondary-color: ${secondary};
    }

    /* Primary Theme Color Overrides */
    .bg-indigo-600,
    .bg-indigo-700,
    button.bg-indigo-600,
    a.bg-indigo-600,
    button.bg-indigo-700,
    a.bg-indigo-700,
    .custom-theme-primary-bg {
      background-color: ${primary} !important;
    }

    .hover\\:bg-indigo-700:hover,
    .hover\\:bg-indigo-800:hover {
      background-color: ${primary}ee !important;
    }

    .text-indigo-600,
    .text-indigo-700,
    .text-indigo-800,
    .text-indigo-900,
    .hover\\:text-indigo-600:hover,
    .custom-theme-primary-text {
      color: ${primary} !important;
    }

    .border-indigo-600,
    .border-indigo-500,
    .focus\\:border-indigo-500:focus {
      border-color: ${primary} !important;
    }

    .bg-indigo-50,
    .bg-indigo-50\\/80,
    .bg-indigo-50\\/60 {
      background-color: color-mix(in srgb, ${primary} 12%, transparent) !important;
    }

    .bg-indigo-100 {
      background-color: color-mix(in srgb, ${primary} 22%, transparent) !important;
    }

    .border-indigo-200,
    .border-indigo-100 {
      border-color: color-mix(in srgb, ${primary} 30%, transparent) !important;
    }

    /* Secondary Theme Color Overrides */
    .bg-emerald-600,
    .bg-emerald-500,
    button.bg-emerald-500,
    button.bg-emerald-600,
    a.bg-emerald-600,
    .custom-theme-secondary-bg {
      background-color: ${secondary} !important;
    }

    .hover\\:bg-emerald-600:hover,
    .hover\\:bg-emerald-700:hover {
      background-color: ${secondary}ee !important;
    }

    .text-emerald-600,
    .text-emerald-700,
    .text-emerald-800,
    .text-emerald-900,
    .custom-theme-secondary-text {
      color: ${secondary} !important;
    }

    .bg-emerald-50,
    .bg-emerald-100 {
      background-color: color-mix(in srgb, ${secondary} 15%, transparent) !important;
    }

    .border-emerald-200,
    .border-emerald-500 {
      border-color: color-mix(in srgb, ${secondary} 40%, transparent) !important;
    }
  `;
}

export interface GpsLocationResult {
  lat: number;
  lng: number;
  source: 'device' | 'ip';
  accuracy?: number;
  warning?: string;
}

export interface PlaceSearchResult {
  displayName: string;
  lat: number;
  lng: number;
}

export function parseCoordinatesInput(raw: string): { lat: number; lng: number } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Support Google Maps URLs containing @lat,lng or q=lat,lng
  const urlMatch = trimmed.match(/(?:@|[?&](?:q|query)=)(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i);
  if (urlMatch) {
    const lat = Number(urlMatch[1]);
    const lng = Number(urlMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }

  // Support plain "lat, lng" or "lat lng"
  const pairMatch = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (pairMatch) {
    const lat = Number(pairMatch[1]);
    const lng = Number(pairMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }

  return null;
}

export async function searchLocationByQuery(query: string): Promise<PlaceSearchResult[]> {
  const cleaned = query.trim();
  if (!cleaned) return [];

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&q=${encodeURIComponent(cleaned)}`,
      {
        signal: controller.signal,
        headers: {
          Accept: 'application/json'
        }
      }
    );
    if (!res.ok) {
      throw new Error(`Location search failed (${res.status})`);
    }
    const items = await res.json();
    if (!Array.isArray(items)) return [];
    return items
      .map((item: any) => ({
        displayName: String(item.display_name || ''),
        lat: Number(Number(item.lat).toFixed(6)),
        lng: Number(Number(item.lon).toFixed(6))
      }))
      .filter(r => r.displayName && Number.isFinite(r.lat) && Number.isFinite(r.lng));
  } finally {
    window.clearTimeout(timeout);
  }
}

async function fetchIpLocationFallback(): Promise<{ lat: number; lng: number } | null> {
  const endpoints = [
    async () => {
      const controller = new AbortController();
      const t = window.setTimeout(() => controller.abort(), 4500);
      try {
        const res = await fetch('https://ipapi.co/json/', { signal: controller.signal });
        if (!res.ok) return null;
        const data = await res.json();
        const lat = Number(data?.latitude);
        const lng = Number(data?.longitude);
        return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
      } finally {
        window.clearTimeout(t);
      }
    },
    async () => {
      const controller = new AbortController();
      const t = window.setTimeout(() => controller.abort(), 4500);
      try {
        const res = await fetch('https://ipwho.is/', { signal: controller.signal });
        if (!res.ok) return null;
        const data = await res.json();
        if (data?.success === false) return null;
        const lat = Number(data?.latitude);
        const lng = Number(data?.longitude);
        return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
      } finally {
        window.clearTimeout(t);
      }
    }
  ];

  for (const attempt of endpoints) {
    try {
      const coords = await attempt();
      if (coords) {
        return {
          lat: Number(coords.lat.toFixed(6)),
          lng: Number(coords.lng.toFixed(6))
        };
      }
    } catch {
      // Try next IP provider
    }
  }
  return null;
}

export class GpsAccessError extends Error {
  code: 'PERMISSION_DENIED' | 'POLICY_BLOCKED' | 'TIMEOUT' | 'UNAVAILABLE' | 'UNSUPPORTED';
  constructor(
    message: string,
    code: 'PERMISSION_DENIED' | 'POLICY_BLOCKED' | 'TIMEOUT' | 'UNAVAILABLE' | 'UNSUPPORTED'
  ) {
    super(message);
    this.name = 'GpsAccessError';
    this.code = code;
  }
}

export async function getNetworkApproximateLocation(): Promise<GpsLocationResult> {
  const ipCoords = await fetchIpLocationFallback();
  if (!ipCoords) {
    throw new GpsAccessError(
      'Approximate network location lookup failed. Search a venue or paste coordinates manually.',
      'UNAVAILABLE'
    );
  }
  return {
    ...ipCoords,
    source: 'ip',
    warning: 'Using approximate network (IP) location — verify and fine-tune the pin on the map.'
  };
}

export async function getGeolocationPermissionStatus(): Promise<PermissionState | 'unsupported'> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unsupported';
  }
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
    return status.state;
  } catch {
    return 'unsupported';
  }
}

export async function getCurrentGpsLocation(): Promise<GpsLocationResult> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new GpsAccessError(
      'Device GPS API (navigator.geolocation) is not supported in this browser.',
      'UNSUPPORTED'
    );
  }

  return new Promise((resolve, reject) => {
    let settled = false;

    const handleFailure = async (geoErr?: GeolocationPositionError) => {
      if (settled) return;
      settled = true;

      const errMsg = String(geoErr?.message || '').toLowerCase();
      const isPolicyBlocked =
        errMsg.includes('permissions policy') ||
        errMsg.includes('feature policy') ||
        errMsg.includes('disabled in this document');

      if (geoErr?.code === 1) {
        if (isPolicyBlocked) {
          reject(
            new GpsAccessError(
              'Geolocation is currently blocked by the embedded frame Permissions Policy. Reload the preview or open the app in a standalone tab to allow device GPS access.',
              'POLICY_BLOCKED'
            )
          );
          return;
        }
        reject(
          new GpsAccessError(
            'Device GPS permission was denied. Allow Location access in your browser site settings (address bar lock/tune icon) and try again.',
            'PERMISSION_DENIED'
          )
        );
        return;
      }

      const reason =
        geoErr?.code === 3
          ? 'Device GPS timed out before acquiring a satellite or Wi-Fi fix.'
          : geoErr?.message || 'Device GPS signal is currently unavailable.';

      const ipCoords = await fetchIpLocationFallback();
      if (ipCoords) {
        resolve({
          ...ipCoords,
          source: 'ip',
          warning: `${reason} Showing approximate network location instead—verify the pin on the map.`
        });
        return;
      }

      reject(
        new GpsAccessError(
          `${reason} Search an address, pick a preset, or paste coordinates directly.`,
          geoErr?.code === 3 ? 'TIMEOUT' : 'UNAVAILABLE'
        )
      );
    };

    try {
      // Call getCurrentPosition synchronously inside user click flow so the browser displays its native permission prompt
      navigator.geolocation.getCurrentPosition(
        pos => {
          if (settled) return;
          settled = true;
          resolve({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            source: 'device',
            accuracy: typeof pos.coords.accuracy === 'number' ? Math.round(pos.coords.accuracy) : undefined
          });
        },
        err => {
          // If high-accuracy timed out or failed transiently (not permission denied), retry once with standard accuracy
          if (err && err.code !== 1) {
            navigator.geolocation.getCurrentPosition(
              pos => {
                if (settled) return;
                settled = true;
                resolve({
                  lat: Number(pos.coords.latitude.toFixed(6)),
                  lng: Number(pos.coords.longitude.toFixed(6)),
                  source: 'device',
                  accuracy: typeof pos.coords.accuracy === 'number' ? Math.round(pos.coords.accuracy) : undefined
                });
              },
              retryErr => {
                void handleFailure(retryErr || err);
              },
              { enableHighAccuracy: false, timeout: 6000, maximumAge: 180000 }
            );
            return;
          }
          void handleFailure(err);
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
      );
    } catch (syncErr: any) {
      if (!settled) {
        settled = true;
        reject(new GpsAccessError(syncErr?.message || 'Unable to invoke device GPS.', 'UNAVAILABLE'));
      }
    }
  });
}

export interface GeofenceVerificationResult {
  allowed: boolean;
  distanceMeters: number;
  radiusMeters: number;
  effectiveAllowanceMeters: number;
  userLat: number;
  userLng: number;
  accuracy?: number;
  targetLat: number;
  targetLng: number;
  targetSource: 'event' | 'branch' | 'church_profile';
  locationSource: 'device';
}

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000; // Earth mean radius in meters
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatDistanceLabel(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

/**
 * Acquires precise device GPS only (no IP fallback) for geofence attendance verification.
 */
export async function getDeviceGpsPreciseOnly(): Promise<GpsLocationResult> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new GpsAccessError(
      'Device GPS API (navigator.geolocation) is not supported in this browser.',
      'UNSUPPORTED'
    );
  }

  return new Promise((resolve, reject) => {
    let settled = false;

    const handleErr = (geoErr?: GeolocationPositionError) => {
      if (settled) return;
      settled = true;

      const errMsg = String(geoErr?.message || '').toLowerCase();
      const isPolicyBlocked =
        errMsg.includes('permissions policy') ||
        errMsg.includes('feature policy') ||
        errMsg.includes('disabled in this document');

      if (geoErr?.code === 1) {
        if (isPolicyBlocked) {
          reject(
            new GpsAccessError(
              'Geolocation is blocked by the embedded frame Permissions Policy. Reload the preview or open the app in a standalone tab to check in with device GPS.',
              'POLICY_BLOCKED'
            )
          );
          return;
        }
        reject(
          new GpsAccessError(
            'Device GPS permission was denied. Allow Location access in your browser site settings and try checking in again.',
            'PERMISSION_DENIED'
          )
        );
        return;
      }

      if (geoErr?.code === 3) {
        reject(
          new GpsAccessError(
            'Device GPS timed out before locking onto your location. Ensure Location / GPS is turned on and try again.',
            'TIMEOUT'
          )
        );
        return;
      }

      reject(
        new GpsAccessError(
          geoErr?.message || 'Unable to confirm your device GPS position. Please enable GPS and try again.',
          'UNAVAILABLE'
        )
      );
    };

    try {
      navigator.geolocation.getCurrentPosition(
        pos => {
          if (settled) return;
          settled = true;
          resolve({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            source: 'device',
            accuracy: typeof pos.coords.accuracy === 'number' ? Math.round(pos.coords.accuracy) : undefined
          });
        },
        err => {
          if (err && err.code !== 1) {
            navigator.geolocation.getCurrentPosition(
              pos => {
                if (settled) return;
                settled = true;
                resolve({
                  lat: Number(pos.coords.latitude.toFixed(6)),
                  lng: Number(pos.coords.longitude.toFixed(6)),
                  source: 'device',
                  accuracy: typeof pos.coords.accuracy === 'number' ? Math.round(pos.coords.accuracy) : undefined
                });
              },
              retryErr => handleErr(retryErr || err),
              { enableHighAccuracy: false, timeout: 7000, maximumAge: 30000 }
            );
            return;
          }
          handleErr(err);
        },
        { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 }
      );
    } catch (syncErr: any) {
      if (!settled) {
        settled = true;
        reject(new GpsAccessError(syncErr?.message || 'Unable to invoke device GPS.', 'UNAVAILABLE'));
      }
    }
  });
}

export async function verifyGeofencePresence(
  targetLat: number,
  targetLng: number,
  targetSource: 'event' | 'branch' | 'church_profile' = 'event',
  radiusMeters: number = getConfiguredGeofenceRadius()
): Promise<GeofenceVerificationResult> {
  if (
    !Number.isFinite(targetLat) ||
    !Number.isFinite(targetLng) ||
    Math.abs(targetLat) > 90 ||
    Math.abs(targetLng) > 180
  ) {
    throw new GpsAccessError('Event premises GPS coordinates are invalid or not configured.', 'UNAVAILABLE');
  }

  const normalizedRadius = normalizeGeofenceRadius(radiusMeters);
  const deviceLoc = await getDeviceGpsPreciseOnly();
  const distanceMeters = calculateDistanceMeters(
    deviceLoc.lat,
    deviceLoc.lng,
    targetLat,
    targetLng
  );
  // Match the database's conservative rule: the reported uncertainty circle must
  // fit wholly inside the configured radius (distance + reported accuracy <= radius).
  const accuracyMeters = typeof deviceLoc.accuracy === 'number' && Number.isFinite(deviceLoc.accuracy)
    ? deviceLoc.accuracy
    : Number.POSITIVE_INFINITY;
  const effectiveAllowanceMeters = Math.max(0, normalizedRadius - accuracyMeters);
  const allowed = distanceMeters <= effectiveAllowanceMeters;

  return {
    allowed,
    distanceMeters,
    radiusMeters: normalizedRadius,
    effectiveAllowanceMeters,
    userLat: deviceLoc.lat,
    userLng: deviceLoc.lng,
    accuracy: deviceLoc.accuracy,
    targetLat,
    targetLng,
    targetSource,
    locationSource: 'device'
  };
}

export const PRESET_COLOR_THEMES = [
  { name: 'Royal Indigo & Emerald', primary: '#4f46e5', secondary: '#10b981' },
  { name: 'Deep Navy & Warm Gold', primary: '#1e3a8a', secondary: '#f59e0b' },
  { name: 'Majestic Purple & Amber', primary: '#7e22ce', secondary: '#d97706' },
  { name: 'Grace Teal & Crimson', primary: '#0d9488', secondary: '#e11d48' },
  { name: 'Classic Slate & Sapphire', primary: '#334155', secondary: '#2563eb' }
];

export const PRESET_CHURCH_LOGOS = [
  {
    name: 'Classic Grace Cross',
    url: 'https://images.unsplash.com/photo-1548625361-185b1e6002f2?auto=format&fit=crop&q=80&w=200&h=200'
  },
  {
    name: 'Golden Cathedral Emblem',
    url: 'https://images.unsplash.com/photo-1519817650390-64a93db51149?auto=format&fit=crop&q=80&w=200&h=200'
  },
  {
    name: 'Modern Faith Shield',
    url: 'https://images.unsplash.com/photo-1438232992991-995b7058bbb3?auto=format&fit=crop&q=80&w=200&h=200'
  },
  {
    name: 'Dove of Peace',
    url: 'https://images.unsplash.com/photo-1544427920-c49ccfb85579?auto=format&fit=crop&q=80&w=200&h=200'
  }
];

export const PRESET_GPS_LOCATIONS = [
  { name: 'Freetown Main Cathedral (Sierra Leone)', lat: 8.484, lng: -13.229 },
  { name: 'Bo District Worship Hub', lat: 7.9647, lng: -11.7383 },
  { name: 'Kenema Outreach Center', lat: 7.8767, lng: -11.1875 },
  { name: 'Makeni Regional Campus', lat: 8.8858, lng: -12.0442 },
  { name: 'Accra Victory Center (Ghana)', lat: 5.6037, lng: -0.1870 },
  { name: 'Lagos Cathedral (Nigeria)', lat: 6.5244, lng: 3.3792 },
  { name: 'London Faith Chapel (UK)', lat: 51.5074, lng: -0.1278 },
  { name: 'New York Grace Temple (USA)', lat: 40.7128, lng: -74.0060 }
];
