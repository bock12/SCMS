import { supabase, type AppSupabaseClient } from './supabaseClient';
import { getChurchProfile, saveChurchProfile, normalizeGeofenceRadius } from './churchProfileService';
import type { ChurchProfile } from './types';

export type SetupStatusValue =
  | 'pending'
  | 'pending_admin'
  | 'pending_setup'
  | 'in_progress'
  | 'completed';

export type SetupStepNumber = 1 | 2 | 3 | 4 | 5 | 6;
export type SetupDateFormat = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';

export interface SetupCurrencyOption {
  code: string;
  name: string;
  symbol: string;
  minor_units: number;
}

export interface SetupDistrictInput {
  name: string;
  region: string;
  description: string;
}

export interface SetupDraftPayload {
  church_profile: {
    church_name: string;
    subtitle: string;
    senior_pastor_name: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    logo_url: string;
    website_url: string;
    mission: string;
  };
  main_branch: {
    name: string;
    code: string;
    address: string;
    city: string;
    state_or_region: string;
    phone: string;
    email: string;
  };
  regional_structure: {
    country: string;
    districts: SetupDistrictInput[];
    main_branch_district_name: string;
    structure_notes: string;
  };
  system_preferences: {
    base_currency_code: string;
    timezone: string;
    date_format: SetupDateFormat;
    financial_year: number;
  };
  admin_profile: {
    first_name: string;
    last_name: string;
    phone: string;
  };
}

export interface SetupAdminProfile {
  profileId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}

export interface InitialSetupStatus {
  status: SetupStatusValue;
  isCompleted: boolean;
  isBootstrapAdmin: boolean;
  requiresSetup: boolean;
  currentStep: 1 | 2 | 3 | 4 | 5;
  draftPayload: Record<string, unknown>;
  updatedAt: string | null;
  completedAt: string | null;
  adminProfile: SetupAdminProfile | null;
  availableCurrencies: SetupCurrencyOption[];
}

export interface CompletedSetupSummary {
  status: 'completed';
  alreadyCompleted: boolean;
  completedAt: string;
  churchName: string;
  mainBranchId: string | null;
  mainBranchName: string;
  mainBranchCode: string;
  districtCount: number;
  baseCurrencyCode: string;
  timezone: string;
  dateFormat: SetupDateFormat;
  financialYear: number;
  financialPeriodCount: number;
  assignedRole: string;
}

export interface SetupStepMeta {
  number: SetupStepNumber;
  title: string;
  description: string;
}

export const SETUP_STEPS: readonly SetupStepMeta[] = [
  { number: 1, title: 'Church profile', description: 'Identity, branding, and contact details' },
  { number: 2, title: 'Main branch', description: 'Headquarters campus and branch code' },
  { number: 3, title: 'Regional structure', description: 'Country and optional districts' },
  { number: 4, title: 'System preferences', description: 'Currency, timezone, and financial year' },
  { number: 5, title: 'Review', description: 'Confirm configuration before saving' },
  { number: 6, title: 'Completion', description: 'Church initialized and ready to use' }
] as const;

export const DATE_FORMAT_OPTIONS: readonly { value: SetupDateFormat; label: string }[] = [
  { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY' },
  { value: 'MM/DD/YYYY', label: 'MM/DD/YYYY' },
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD' }
] as const;

export const COMMON_TIMEZONES: readonly string[] = [
  'Africa/Freetown',
  'UTC',
  'Africa/Accra',
  'Africa/Monrovia',
  'Africa/Banjul',
  'Africa/Abidjan',
  'Africa/Lagos',
  'Africa/Douala',
  'Africa/Nairobi',
  'Africa/Kampala',
  'Africa/Kigali',
  'Africa/Johannesburg',
  'Africa/Cairo',
  'Europe/London',
  'Europe/Dublin',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Amsterdam',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'Australia/Sydney'
] as const;

export const FALLBACK_CURRENCIES: readonly SetupCurrencyOption[] = [
  { code: 'SLE', name: 'Sierra Leonean Leone', symbol: 'Le', minor_units: 2 },
  { code: 'USD', name: 'US Dollar', symbol: '$', minor_units: 2 },
  { code: 'GBP', name: 'British Pound Sterling', symbol: '£', minor_units: 2 },
  { code: 'EUR', name: 'Euro', symbol: '€', minor_units: 2 },
  { code: 'GHS', name: 'Ghanaian Cedi', symbol: 'GH₵', minor_units: 2 },
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', minor_units: 2 },
  { code: 'LRD', name: 'Liberian Dollar', symbol: 'L$', minor_units: 2 },
  { code: 'GMD', name: 'Gambian Dalasi', symbol: 'D', minor_units: 2 },
  { code: 'XOF', name: 'West African CFA Franc', symbol: 'CFA', minor_units: 0 },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh', minor_units: 2 },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R', minor_units: 2 },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', minor_units: 2 },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', minor_units: 2 }
] as const;

export const BRANDING_BUCKET = 'scms-public-branding';
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
export const ALLOWED_LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

const MIME_TO_EXTENSION: Record<string, 'png' | 'jpg' | 'webp'> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp'
};

const LOCAL_BRANDING_URL_RE =
  /^http:\/\/(127\.0\.0\.1|localhost)(:[0-9]{1,5})?\/storage\/v1\/object\/public\/scms-public-branding\/logo\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/i;
const HTTPS_AUTHORITY_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+(:[0-9]{1,5})?$/i;
const UNSAFE_URL_CHAR_RE = /[\s\u0000-\u001f\u007f<>"'\\]/;
const EMAIL_RE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]{2,}$/;
const BRANCH_CODE_RE = /^[A-Z0-9][A-Z0-9_-]{1,19}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function clampEditableStep(value: unknown): 1 | 2 | 3 | 4 | 5 {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 1) return 1;
  if (num >= 5) return 5;
  return Math.trunc(num) as 1 | 2 | 3 | 4 | 5;
}

function normalizeDateFormat(value: unknown): SetupDateFormat {
  if (value === 'MM/DD/YYYY' || value === 'YYYY-MM-DD' || value === 'DD/MM/YYYY') {
    return value;
  }
  return 'DD/MM/YYYY';
}

export function isValidSetupEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 160 && EMAIL_RE.test(trimmed);
}

export function isSafeSetupUrl(value: string, allowLocalBranding = false): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (UNSAFE_URL_CHAR_RE.test(trimmed)) return false;

  if (/^https:\/\//i.test(trimmed)) {
    const rawAuthority = trimmed.slice(8).split('/')[0] ?? '';
    if (!rawAuthority || rawAuthority.includes('@')) return false;
    if (!HTTPS_AUTHORITY_RE.test(rawAuthority)) return false;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }

  if (allowLocalBranding) {
    return LOCAL_BRANDING_URL_RE.test(trimmed);
  }

  return false;
}

export function isValidIanaTimezone(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 80 || /\s/.test(trimmed)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function formatSampleDate(dateFormat: SetupDateFormat, date = new Date(2026, 2, 24)): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  if (dateFormat === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
  if (dateFormat === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
  return `${dd}/${mm}/${yyyy}`;
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const hex = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-a${hex().slice(1)}-${hex()}${hex()}${hex()}`;
}

export function createEmptySetupDraft(currentYear = new Date().getFullYear()): SetupDraftPayload {
  const safeYear = currentYear >= 2000 && currentYear <= 2100 ? currentYear : 2026;
  return {
    church_profile: {
      church_name: '',
      subtitle: '',
      senior_pastor_name: '',
      email: '',
      phone: '',
      address: '',
      city: '',
      logo_url: '',
      website_url: '',
      mission: ''
    },
    main_branch: {
      name: '',
      code: 'MAIN',
      address: '',
      city: '',
      state_or_region: '',
      phone: '',
      email: ''
    },
    regional_structure: {
      country: '',
      districts: [],
      main_branch_district_name: '',
      structure_notes: ''
    },
    system_preferences: {
      base_currency_code: 'SLE',
      timezone: 'Africa/Freetown',
      date_format: 'DD/MM/YYYY',
      financial_year: safeYear
    },
    admin_profile: {
      first_name: '',
      last_name: '',
      phone: ''
    }
  };
}

export function mergeSetupDraft(
  raw: unknown,
  adminProfile?: SetupAdminProfile | null,
  currentYear = new Date().getFullYear()
): SetupDraftPayload {
  const base = createEmptySetupDraft(currentYear);
  const root = isPlainRecord(raw) ? raw : {};
  const church = isPlainRecord(root.church_profile) ? root.church_profile : {};
  const branch = isPlainRecord(root.main_branch) ? root.main_branch : {};
  const regional = isPlainRecord(root.regional_structure) ? root.regional_structure : {};
  const prefs = isPlainRecord(root.system_preferences) ? root.system_preferences : {};
  const admin = isPlainRecord(root.admin_profile) ? root.admin_profile : {};

  const districts: SetupDistrictInput[] = Array.isArray(regional.districts)
    ? regional.districts
        .filter(isPlainRecord)
        .slice(0, 50)
        .map((item) => ({
          name: readString(item.name),
          region: readString(item.region),
          description: readString(item.description)
        }))
    : [];

  const parsedYear = Number(prefs.financial_year);
  const financialYear =
    Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100
      ? parsedYear
      : base.system_preferences.financial_year;

  const rawCode = readString(branch.code, 'MAIN').trim().toUpperCase();
  const rawCurrency = readString(prefs.base_currency_code, 'SLE').trim().toUpperCase();
  const rawTimezone = readString(prefs.timezone, 'Africa/Freetown').trim();

  return {
    church_profile: {
      church_name: readString(church.church_name),
      subtitle: readString(church.subtitle),
      senior_pastor_name: readString(church.senior_pastor_name),
      email: readString(church.email),
      phone: readString(church.phone),
      address: readString(church.address),
      city: readString(church.city),
      logo_url: readString(church.logo_url),
      website_url: readString(church.website_url),
      mission: readString(church.mission)
    },
    main_branch: {
      name: readString(branch.name),
      code: rawCode || 'MAIN',
      address: readString(branch.address),
      city: readString(branch.city),
      state_or_region: readString(branch.state_or_region),
      phone: readString(branch.phone),
      email: readString(branch.email)
    },
    regional_structure: {
      country: readString(regional.country),
      districts,
      main_branch_district_name: readString(regional.main_branch_district_name),
      structure_notes: readString(regional.structure_notes)
    },
    system_preferences: {
      base_currency_code: /^[A-Z]{3}$/.test(rawCurrency) ? rawCurrency : 'SLE',
      timezone: rawTimezone || 'Africa/Freetown',
      date_format: normalizeDateFormat(prefs.date_format),
      financial_year: financialYear
    },
    admin_profile: {
      first_name: readString(admin.first_name) || adminProfile?.firstName || '',
      last_name: readString(admin.last_name) || adminProfile?.lastName || '',
      phone: Object.prototype.hasOwnProperty.call(admin, 'phone')
        ? readString(admin.phone)
        : adminProfile?.phone || ''
    }
  };
}

export function buildAllowlistedSetupPayload(
  draft: SetupDraftPayload,
  options: { dropBlankDistricts?: boolean } = {}
): SetupDraftPayload {
  const seenDistricts = new Set<string>();
  const districts: SetupDistrictInput[] = [];
  for (const item of draft.regional_structure.districts.slice(0, 50)) {
    const name = item.name.trim();
    const region = item.region.trim();
    const description = item.description.trim();
    if (options.dropBlankDistricts) {
      if (!name) continue;
      const key = name.toLowerCase();
      if (seenDistricts.has(key)) continue;
      seenDistricts.add(key);
    }
    districts.push({ name, region, description });
  }

  const branchDistrict = draft.regional_structure.main_branch_district_name.trim();
  const hasMatchingDistrict = districts.some(
    (d) => d.name.trim().toLowerCase() === branchDistrict.toLowerCase()
  );

  return {
    church_profile: {
      church_name: draft.church_profile.church_name.trim(),
      subtitle: draft.church_profile.subtitle.trim(),
      senior_pastor_name: draft.church_profile.senior_pastor_name.trim(),
      email: draft.church_profile.email.trim().toLowerCase(),
      phone: draft.church_profile.phone.trim(),
      address: draft.church_profile.address.trim(),
      city: draft.church_profile.city.trim(),
      logo_url: draft.church_profile.logo_url.trim(),
      website_url: draft.church_profile.website_url.trim(),
      mission: draft.church_profile.mission.trim()
    },
    main_branch: {
      name: draft.main_branch.name.trim(),
      code: (draft.main_branch.code.trim() || 'MAIN').toUpperCase(),
      address: draft.main_branch.address.trim(),
      city: draft.main_branch.city.trim(),
      state_or_region: draft.main_branch.state_or_region.trim(),
      phone: draft.main_branch.phone.trim(),
      email: draft.main_branch.email.trim().toLowerCase()
    },
    regional_structure: {
      country: draft.regional_structure.country.trim(),
      districts,
      main_branch_district_name:
        options.dropBlankDistricts && branchDistrict && !hasMatchingDistrict ? '' : branchDistrict,
      structure_notes: draft.regional_structure.structure_notes.trim()
    },
    system_preferences: {
      base_currency_code: draft.system_preferences.base_currency_code.trim().toUpperCase(),
      timezone: draft.system_preferences.timezone.trim(),
      date_format: normalizeDateFormat(draft.system_preferences.date_format),
      financial_year: Number(draft.system_preferences.financial_year)
    },
    admin_profile: {
      first_name: draft.admin_profile.first_name.trim(),
      last_name: draft.admin_profile.last_name.trim(),
      phone: draft.admin_profile.phone.trim()
    }
  };
}

export function validateSetupStep(
  step: 1 | 2 | 3 | 4 | 5,
  draft: SetupDraftPayload,
  availableCurrencies?: readonly SetupCurrencyOption[]
): string[] {
  const errors: string[] = [];

  if (step === 1 || step === 5) {
    const c = draft.church_profile;
    const a = draft.admin_profile;
    const name = c.church_name.trim();
    if (name.length < 2 || name.length > 160) {
      errors.push('Church name must be between 2 and 160 characters.');
    }
    if (c.subtitle.trim().length > 160) {
      errors.push('Church subtitle must not exceed 160 characters.');
    }
    if (c.senior_pastor_name.trim().length > 120) {
      errors.push('Senior pastor name must not exceed 120 characters.');
    }
    if (!isValidSetupEmail(c.email)) {
      errors.push('Enter a valid official church email address.');
    }
    if (c.phone.trim().length > 40) {
      errors.push('Church phone number must not exceed 40 characters.');
    }
    if (c.address.trim().length > 300) {
      errors.push('Church address must not exceed 300 characters.');
    }
    if (c.city.trim().length > 120) {
      errors.push('Church city must not exceed 120 characters.');
    }
    if (c.logo_url.trim() && !isSafeSetupUrl(c.logo_url, true)) {
      errors.push('Church logo must be an uploaded PNG/JPG/WebP image or a valid HTTPS URL.');
    }
    if (c.website_url.trim() && !isSafeSetupUrl(c.website_url, false)) {
      errors.push('Church website URL must start with https:// and be a valid address.');
    }
    if (c.mission.trim().length > 1000) {
      errors.push('Church mission statement must not exceed 1000 characters.');
    }
    if (a.first_name.trim().length < 1 || a.first_name.trim().length > 120) {
      errors.push('Administrator first name is required (max 120 characters).');
    }
    if (a.last_name.trim().length < 1 || a.last_name.trim().length > 120) {
      errors.push('Administrator last name is required (max 120 characters).');
    }
    if (a.phone.trim().length > 40) {
      errors.push('Administrator phone number must not exceed 40 characters.');
    }
  }

  if (step === 2 || step === 5) {
    const b = draft.main_branch;
    const name = b.name.trim();
    if (name.length < 2 || name.length > 160) {
      errors.push('Main branch name must be between 2 and 160 characters.');
    }
    const code = (b.code.trim() || 'MAIN').toUpperCase();
    if (!BRANCH_CODE_RE.test(code)) {
      errors.push('Main branch code must be 2 to 20 uppercase letters, digits, hyphens, or underscores.');
    }
    if (b.address.trim().length > 300) {
      errors.push('Main branch address must not exceed 300 characters.');
    }
    if (b.city.trim().length > 120) {
      errors.push('Main branch city must not exceed 120 characters.');
    }
    if (b.state_or_region.trim().length > 120) {
      errors.push('Main branch state or region must not exceed 120 characters.');
    }
    if (b.phone.trim().length > 40) {
      errors.push('Main branch phone must not exceed 40 characters.');
    }
    if (b.email.trim() && !isValidSetupEmail(b.email)) {
      errors.push('Main branch email must be a valid email address.');
    }
  }

  if (step === 3 || step === 5) {
    const r = draft.regional_structure;
    const country = r.country.trim();
    if (country.length < 2 || country.length > 120) {
      errors.push('Country must be between 2 and 120 characters.');
    }
    if (r.structure_notes.trim().length > 1000) {
      errors.push('Regional structure notes must not exceed 1000 characters.');
    }
    if (r.districts.length > 50) {
      errors.push('At most 50 districts can be added during initial setup.');
    }
    const seen = new Set<string>();
    const validNames = new Set<string>();
    r.districts.forEach((d, idx) => {
      const name = d.name.trim();
      const region = d.region.trim();
      const desc = d.description.trim();
      if (!name && !region && !desc) return;
      if (name.length < 2 || name.length > 120) {
        errors.push(`District ${idx + 1} name must be between 2 and 120 characters.`);
      } else {
        const key = name.toLowerCase();
        if (seen.has(key)) {
          errors.push(`Duplicate district name: "${name}".`);
        }
        seen.add(key);
        validNames.add(key);
      }
      if (region.length > 120) {
        errors.push(`District ${idx + 1} region must not exceed 120 characters.`);
      }
      if (desc.length > 500) {
        errors.push(`District ${idx + 1} description must not exceed 500 characters.`);
      }
    });
    const selected = r.main_branch_district_name.trim();
    if (selected && !validNames.has(selected.toLowerCase())) {
      errors.push('Select a main branch district from the listed districts, or choose none.');
    }
  }

  if (step === 4 || step === 5) {
    const p = draft.system_preferences;
    const code = p.base_currency_code.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) {
      errors.push('Select a valid 3-letter base currency.');
    } else if (
      availableCurrencies &&
      availableCurrencies.length > 0 &&
      !availableCurrencies.some((c) => c.code.trim().toUpperCase() === code)
    ) {
      errors.push('Selected base currency is not in the active currency catalog.');
    }
    if (!isValidIanaTimezone(p.timezone)) {
      errors.push('Select a valid timezone (for example Africa/Freetown or UTC).');
    }
    if (!DATE_FORMAT_OPTIONS.some((opt) => opt.value === p.date_format)) {
      errors.push('Select DD/MM/YYYY, MM/DD/YYYY, or YYYY-MM-DD as the date format.');
    }
    const yr = Number(p.financial_year);
    if (!Number.isInteger(yr) || yr < 2000 || yr > 2100) {
      errors.push('Financial year must be a 4-digit calendar year between 2000 and 2100.');
    }
  }

  return errors;
}

export function isMissingSetupRpcError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: unknown; message?: unknown; details?: unknown };
  const code = typeof err.code === 'string' ? err.code : '';
  if (code === 'PGRST202' || code === '42883') return true;
  const msg = `${typeof err.message === 'string' ? err.message : ''} ${
    typeof err.details === 'string' ? err.details : ''
  }`.toLowerCase();
  return (
    msg.includes('get_initial_setup_status') &&
    (msg.includes('could not find the function') || msg.includes('does not exist'))
  );
}

function parseSetupStatus(raw: unknown): InitialSetupStatus {
  const row = isPlainRecord(raw) ? raw : {};
  const rawStatus = readString(row.status, 'pending');
  const status: SetupStatusValue =
    rawStatus === 'completed' ||
    rawStatus === 'pending_setup' ||
    rawStatus === 'in_progress' ||
    rawStatus === 'pending_admin'
      ? rawStatus
      : 'pending';

  const adminRaw = isPlainRecord(row.admin_profile) ? row.admin_profile : null;
  const adminProfile: SetupAdminProfile | null = adminRaw
    ? {
        profileId: readString(adminRaw.profile_id),
        firstName: readString(adminRaw.first_name),
        lastName: readString(adminRaw.last_name),
        email: readString(adminRaw.email),
        phone: readString(adminRaw.phone)
      }
    : null;

  const currencies: SetupCurrencyOption[] = Array.isArray(row.available_currencies)
    ? row.available_currencies
        .filter(isPlainRecord)
        .map((item) => ({
          code: readString(item.code).trim().toUpperCase(),
          name: readString(item.name),
          symbol: readString(item.symbol) || readString(item.code).trim().toUpperCase(),
          minor_units: Number.isFinite(Number(item.minor_units)) ? Number(item.minor_units) : 2
        }))
        .filter((item) => item.code.length === 3 && item.name.length > 0)
    : [];

  return {
    status,
    isCompleted: row.is_completed === true,
    isBootstrapAdmin: row.is_bootstrap_admin === true,
    requiresSetup: row.requires_setup !== false && row.is_completed !== true,
    currentStep: clampEditableStep(row.current_step),
    draftPayload: isPlainRecord(row.draft_payload) ? row.draft_payload : {},
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
    completedAt: typeof row.completed_at === 'string' ? row.completed_at : null,
    adminProfile,
    availableCurrencies: currencies.length > 0 ? currencies : [...FALLBACK_CURRENCIES]
  };
}

function parseCompletedSummary(raw: unknown): CompletedSetupSummary {
  const row = isPlainRecord(raw) ? raw : {};
  return {
    status: 'completed',
    alreadyCompleted: row.already_completed === true,
    completedAt: readString(row.completed_at, new Date().toISOString()),
    churchName: readString(row.church_name),
    mainBranchId: typeof row.main_branch_id === 'string' ? row.main_branch_id : null,
    mainBranchName: readString(row.main_branch_name),
    mainBranchCode: readString(row.main_branch_code, 'MAIN'),
    districtCount: Number.isFinite(Number(row.district_count)) ? Number(row.district_count) : 0,
    baseCurrencyCode: readString(row.base_currency_code, 'SLE').trim().toUpperCase(),
    timezone: readString(row.timezone, 'UTC'),
    dateFormat: normalizeDateFormat(row.date_format),
    financialYear: Number.isFinite(Number(row.financial_year))
      ? Number(row.financial_year)
      : new Date().getFullYear(),
    financialPeriodCount: Number.isFinite(Number(row.financial_period_count))
      ? Number(row.financial_period_count)
      : 12,
    assignedRole: readString(row.assigned_role, 'super_admin')
  };
}

export async function getInitialSetupStatus(
  client: AppSupabaseClient = supabase
): Promise<InitialSetupStatus> {
  const { data, error } = await client.rpc('get_initial_setup_status');
  if (error) throw error;
  return parseSetupStatus(data);
}

export async function saveInitialSetupDraft(
  step: 1 | 2 | 3 | 4 | 5,
  draft: SetupDraftPayload,
  client: AppSupabaseClient = supabase
): Promise<{ status: 'in_progress'; currentStep: 1 | 2 | 3 | 4 | 5; updatedAt: string }> {
  const payload = buildAllowlistedSetupPayload(draft, { dropBlankDistricts: false });
  const { data, error } = await client.rpc('save_initial_setup_draft', {
    p_step: clampEditableStep(step),
    p_draft: payload
  });
  if (error) throw error;
  const row = isPlainRecord(data) ? data : {};
  return {
    status: 'in_progress',
    currentStep: clampEditableStep(row.current_step ?? step),
    updatedAt: readString(row.updated_at, new Date().toISOString())
  };
}

export async function completeInitialChurchSetup(
  draft: SetupDraftPayload,
  idempotencyKey: string,
  client: AppSupabaseClient = supabase
): Promise<CompletedSetupSummary> {
  const payload = buildAllowlistedSetupPayload(draft, { dropBlankDistricts: true });
  const { data, error } = await client.rpc('complete_initial_church_setup', {
    p_payload: payload,
    p_idempotency_key: idempotencyKey
  });
  if (error) throw error;
  return parseCompletedSummary(data);
}

async function hasMatchingImageSignature(file: File, mime: string): Promise<boolean> {
  if (typeof file.slice !== 'function') return true;
  const slice = file.slice(0, 12);
  if (typeof slice.arrayBuffer !== 'function') return true;
  const bytes = new Uint8Array(await slice.arrayBuffer());
  if (bytes.length < 4) return false;
  if (mime === 'image/png') {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  if (mime === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

export async function uploadChurchBrandingLogo(
  file: File,
  client: AppSupabaseClient = supabase
): Promise<string> {
  if (!file || file.size <= 0) {
    throw new Error('Choose a valid PNG, JPG, or WebP image file.');
  }
  if (file.size > MAX_LOGO_BYTES) {
    throw new Error('Logo image must be 2 MB or smaller.');
  }
  const mime = (file.type || '').toLowerCase().trim();
  const ext = MIME_TO_EXTENSION[mime];
  if (!ext || !(ALLOWED_LOGO_MIME_TYPES as readonly string[]).includes(mime)) {
    throw new Error('Only PNG, JPG, and WebP images are supported for church logos.');
  }
  const signatureOk = await hasMatchingImageSignature(file, mime);
  if (!signatureOk) {
    throw new Error('The selected file contents do not match a valid PNG, JPG, or WebP image.');
  }
  if (!client.storage || typeof client.storage.from !== 'function') {
    throw new Error('Storage uploads are not available in this session. Enter an HTTPS logo URL instead.');
  }

  const objectPath = `logo/${generateIdempotencyKey()}.${ext}`;
  const bucket = client.storage.from(BRANDING_BUCKET);
  const { error: uploadError } = await bucket.upload(objectPath, file, {
    contentType: mime,
    upsert: false,
    cacheControl: '3600'
  });
  if (uploadError) {
    throw new Error(uploadError.message || 'Unable to upload logo image.');
  }
  const { data: urlData } = bucket.getPublicUrl(objectPath);
  const publicUrl = typeof urlData?.publicUrl === 'string' ? urlData.publicUrl.trim() : '';
  if (!isSafeSetupUrl(publicUrl, true)) {
    throw new Error('Uploaded logo returned an unexpected storage URL.');
  }
  return publicUrl;
}

export async function syncChurchSettingsFromDatabase(
  client: AppSupabaseClient = supabase
): Promise<ChurchProfile | null> {
  try {
    const [{ data, error }, { data: branch, error: branchError }] = await Promise.all([
      client
        .from('church_settings')
        .select(
          'church_name,subtitle,senior_pastor_name,email,phone,address,city,country,logo_url,website_url,mission,primary_color,secondary_color,service_times,base_currency_code,timezone,date_format,regional_structure_notes'
        )
        .eq('id', 1)
        .maybeSingle(),
      client
        .from('church_branches')
        .select('address,city,country,phone,email,latitude,longitude,geofence_radius_meters,pastor_name')
        .eq('is_main_branch', true)
        .eq('status', 'active')
        .maybeSingle()
    ]);
    if (error || branchError || !isPlainRecord(data)) return null;
    const branchRecord = isPlainRecord(branch) ? branch : {};
    const churchName = readString(data.church_name).trim();
    if (!churchName) return null;

    const current = getChurchProfile();
    const rawLogo = readString(data.logo_url).trim();
    const safeLogo = rawLogo && isSafeSetupUrl(rawLogo, true) ? rawLogo : '';
    const rawWebsite = readString(data.website_url).trim();
    const safeWebsite = rawWebsite && isSafeSetupUrl(rawWebsite, false) ? rawWebsite : '';
    const rawPrimary = readString(data.primary_color).trim();
    const rawSecondary = readString(data.secondary_color).trim();
    const serviceTimes = Array.isArray(data.service_times)
      ? data.service_times.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [];

    const merged: ChurchProfile = {
      ...current,
      name: churchName,
      main_title: churchName,
      subtle_title: readString(data.subtitle).trim(),
      senior_pastor: readString(data.senior_pastor_name).trim() || readString(branchRecord.pastor_name).trim(),
      email: readString(data.email).trim(),
      phone: readString(data.phone).trim(),
      address: readString(branchRecord.address).trim() || readString(data.address).trim(),
      city: readString(branchRecord.city).trim() || readString(data.city).trim(),
      state_country: readString(branchRecord.country).trim() || readString(data.country).trim() || current.state_country,
      logo_url: safeLogo,
      website: safeWebsite,
      mission_statement: readString(data.mission).trim(),
      latitude: branchRecord.latitude == null ? current.latitude : Number(branchRecord.latitude),
      longitude: branchRecord.longitude == null ? current.longitude : Number(branchRecord.longitude),
      geofence_radius_meters: branchRecord.geofence_radius_meters == null
        ? current.geofence_radius_meters
        : normalizeGeofenceRadius(branchRecord.geofence_radius_meters),
      primary_color: HEX_COLOR_RE.test(rawPrimary) ? rawPrimary : current.primary_color,
      secondary_color: HEX_COLOR_RE.test(rawSecondary) ? rawSecondary : current.secondary_color,
      service_times: serviceTimes,
      base_currency_code: readString(data.base_currency_code).trim().toUpperCase() || 'SLE',
      timezone: readString(data.timezone).trim() || 'UTC',
      date_format: normalizeDateFormat(data.date_format),
      regional_structure_notes: readString(data.regional_structure_notes).trim()
    };

    saveChurchProfile(merged);
    return merged;
  } catch (err) {
    console.warn('Could not sync church settings from database', err);
    return null;
  }
}

export async function saveChurchProfileToDatabase(
  profile: ChurchProfile,
  client: AppSupabaseClient = supabase
): Promise<void> {
  const payload = {
    name: profile.name,
    subtle_title: profile.subtle_title ?? '',
    senior_pastor: profile.senior_pastor,
    email: profile.email,
    phone: profile.phone,
    address: profile.address,
    city: profile.city,
    state_country: profile.state_country,
    logo_url: profile.logo_url,
    website: profile.website ?? '',
    mission_statement: profile.mission_statement ?? '',
    primary_color: profile.primary_color ?? '',
    secondary_color: profile.secondary_color ?? '',
    latitude: profile.latitude,
    longitude: profile.longitude,
    geofence_radius_meters: normalizeGeofenceRadius(profile.geofence_radius_meters),
    service_times: profile.service_times ?? [],
    base_currency_code: profile.base_currency_code ?? 'SLE',
    timezone: profile.timezone ?? 'Africa/Freetown',
    date_format: normalizeDateFormat(profile.date_format),
    regional_structure_notes: profile.regional_structure_notes ?? ''
  };
  const { error } = await client.rpc('update_church_profile_settings', {
    p_profile: payload
  });
  if (error) throw error;
}
