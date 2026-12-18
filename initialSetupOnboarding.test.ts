import { beforeEach, describe, expect, test } from 'bun:test';
import {
  BRANDING_BUCKET,
  buildAllowlistedSetupPayload,
  completeInitialChurchSetup,
  createEmptySetupDraft,
  formatSampleDate,
  getInitialSetupStatus,
  isMissingSetupRpcError,
  isSafeSetupUrl,
  mergeSetupDraft,
  saveInitialSetupDraft,
  syncChurchSettingsFromDatabase,
  uploadChurchBrandingLogo,
  validateSetupStep
} from './initialSetupService';
import {
  configureMockInitialSetupForTest,
  mockSupabaseClient,
  setMockAuthSessionForTest
} from './supabaseMockClient';
import { getChurchProfile } from './churchProfileService';
import type { AppSupabaseClient } from './supabaseClient';

const mockClient = mockSupabaseClient as unknown as AppSupabaseClient;

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      }
    }
  });
}

function buildValidDraft() {
  const draft = createEmptySetupDraft(2026);
  draft.church_profile = {
    church_name: 'Hope Community Fellowship',
    subtitle: 'Central Assembly',
    senior_pastor_name: 'Rev. Daniel Conteh',
    email: 'office@hope.example',
    phone: '+232 76 111 222',
    address: '24 Unity Road',
    city: 'Freetown',
    logo_url: 'https://cdn.hope.example/logo.png',
    website_url: 'https://hope.example',
    mission: 'Serving our city with compassion.'
  };
  draft.main_branch = {
    name: 'Central Sanctuary',
    code: 'MAIN',
    address: '24 Unity Road',
    city: 'Freetown',
    state_or_region: 'Western Area',
    phone: '+232 76 111 222',
    email: 'central@hope.example'
  };
  draft.regional_structure = {
    country: 'Sierra Leone',
    districts: [
      { name: 'Western Area', region: 'West', description: 'Freetown churches' },
      { name: 'Southern Region', region: 'South', description: 'Bo and surrounding towns' }
    ],
    main_branch_district_name: 'Western Area',
    structure_notes: 'Two founding districts.'
  };
  draft.system_preferences = {
    base_currency_code: 'SLE',
    timezone: 'Africa/Freetown',
    date_format: 'DD/MM/YYYY',
    financial_year: 2026
  };
  draft.admin_profile = {
    first_name: 'Jordan',
    last_name: 'Taylor',
    phone: '+232 76 999 000'
  };
  return draft;
}

describe('ADR-0003 initialSetupService helpers', () => {
  test('isSafeSetupUrl enforces HTTPS and permits local branding storage only when opted in', () => {
    expect(isSafeSetupUrl('https://cdn.hope.example/logo.png')).toBe(true);
    expect(isSafeSetupUrl('https://hope.example:8443/about')).toBe(true);
    expect(isSafeSetupUrl('javascript:alert(1)', true)).toBe(false);
    expect(isSafeSetupUrl('data:image/svg+xml;base64,PHN2Zz4=', true)).toBe(false);
    expect(isSafeSetupUrl('http://evil.example/logo.png', true)).toBe(false);
    expect(isSafeSetupUrl('https://user:pass@hope.example/logo.png')).toBe(false);
    expect(isSafeSetupUrl('https://localhost/logo.png')).toBe(false);
    expect(isSafeSetupUrl('https://hope.example/a b.png')).toBe(false);

    const localLogo =
      'http://127.0.0.1:54321/storage/v1/object/public/scms-public-branding/logo/abc_123.png';
    expect(isSafeSetupUrl(localLogo, false)).toBe(false);
    expect(isSafeSetupUrl(localLogo, true)).toBe(true);
    expect(
      isSafeSetupUrl(
        'http://127.0.0.1:54321/storage/v1/object/public/scms-public-branding/logo/x.svg',
        true
      )
    ).toBe(false);
  });

  test('formatSampleDate matches all three supported formats', () => {
    const sample = new Date(2026, 2, 24);
    expect(formatSampleDate('DD/MM/YYYY', sample)).toBe('24/03/2026');
    expect(formatSampleDate('MM/DD/YYYY', sample)).toBe('03/24/2026');
    expect(formatSampleDate('YYYY-MM-DD', sample)).toBe('2026-03-24');
  });

  test('mergeSetupDraft falls back to provisioned admin profile and clamps invalid values', () => {
    const merged = mergeSetupDraft(
      {
        church_profile: { church_name: 'City Chapel', injected: 'ignored' },
        main_branch: { code: 'hq_1' },
        system_preferences: { financial_year: 1800, date_format: 'BAD' }
      },
      {
        profileId: 'prof-1',
        firstName: 'Jordan',
        lastName: 'Taylor',
        email: 'admin@city.example',
        phone: '+232 70 000 000'
      },
      2026
    );
    expect(merged.church_profile.church_name).toBe('City Chapel');
    expect((merged.church_profile as Record<string, unknown>).injected).toBeUndefined();
    expect(merged.main_branch.code).toBe('HQ_1');
    expect(merged.system_preferences.financial_year).toBe(2026);
    expect(merged.system_preferences.date_format).toBe('DD/MM/YYYY');
    expect(merged.admin_profile).toEqual({
      first_name: 'Jordan',
      last_name: 'Taylor',
      phone: '+232 70 000 000'
    });
  });

  test('validateSetupStep catches missing fields, duplicate districts, and unsafe URLs', () => {
    const empty = createEmptySetupDraft(2026);
    expect(validateSetupStep(1, empty).length).toBeGreaterThanOrEqual(4);
    expect(validateSetupStep(2, empty).length).toBeGreaterThanOrEqual(1);
    expect(validateSetupStep(3, empty).length).toBeGreaterThanOrEqual(1);

    const valid = buildValidDraft();
    expect(validateSetupStep(5, valid)).toEqual([]);

    valid.church_profile.logo_url = 'javascript:alert(1)';
    expect(validateSetupStep(1, valid)).toContain(
      'Church logo must be an uploaded PNG/JPG/WebP image or a valid HTTPS URL.'
    );
    valid.church_profile.logo_url = '';

    valid.regional_structure.districts.push({ name: 'western area', region: '', description: '' });
    expect(validateSetupStep(3, valid).some((e) => e.includes('Duplicate district'))).toBe(true);

    const stripped = buildAllowlistedSetupPayload(valid, { dropBlankDistricts: true });
    expect(stripped.regional_structure.districts.length).toBe(2);
    expect(Object.keys(stripped.admin_profile).sort()).toEqual(['first_name', 'last_name', 'phone']);
  });

  test('isMissingSetupRpcError detects PGRST202 and 42883 only', () => {
    expect(isMissingSetupRpcError({ code: 'PGRST202', message: 'not found' })).toBe(true);
    expect(isMissingSetupRpcError({ code: '42883', message: 'does not exist' })).toBe(true);
    expect(
      isMissingSetupRpcError({ message: 'Could not find the function public.get_initial_setup_status' })
    ).toBe(true);
    expect(isMissingSetupRpcError({ code: '42501', message: 'permission denied' })).toBe(false);
  });

  test('uploadChurchBrandingLogo rejects SVG, oversized files, and mismatched headers, and ignores filename', async () => {
    let uploadedBucket = '';
    let uploadedPath = '';
    const fakeClient = {
      storage: {
        from(bucket: string) {
          uploadedBucket = bucket;
          return {
            async upload(path: string) {
              uploadedPath = path;
              return { data: { path }, error: null };
            },
            getPublicUrl(path: string) {
              return { data: { publicUrl: `https://proj.supabase.co/storage/v1/object/public/${bucket}/${path}` } };
            }
          };
        }
      }
    } as unknown as AppSupabaseClient;

    const svgFile = new File(['<svg></svg>'], 'logo.svg', { type: 'image/svg+xml' });
    await expect(uploadChurchBrandingLogo(svgFile, fakeClient)).rejects.toThrow(/PNG, JPG, and WebP/i);

    const spoofedPng = new File(['not a png header'], 'logo.png', { type: 'image/png' });
    await expect(uploadChurchBrandingLogo(spoofedPng, fakeClient)).rejects.toThrow(/do not match/i);

    const huge = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' });
    await expect(uploadChurchBrandingLogo(huge, fakeClient)).rejects.toThrow(/2 MB/i);

    const validPngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const validPng = new File([validPngBytes], '../../evil name.png', { type: 'image/png' });
    const url = await uploadChurchBrandingLogo(validPng, fakeClient);
    expect(uploadedBucket).toBe(BRANDING_BUCKET);
    expect(uploadedPath).toMatch(/^logo\/[a-zA-Z0-9-]+\.png$/);
    expect(uploadedPath).not.toContain('evil');
    expect(url).toContain(uploadedPath);
  });
});

describe('ADR-0003 mock Supabase RPC lifecycle & security rules', () => {
  const adminUid = '11111111-1111-4111-8111-111111111111';
  const otherUid = '22222222-2222-4222-8222-222222222222';
  const idemKey = '33333333-3333-4333-8333-333333333333';
  const otherKey = '44444444-4444-4444-8444-444444444444';

  beforeEach(() => {
    installMemoryLocalStorage();
  });

  test('defaults mock database to completed so existing tests keep normal portal access', async () => {
    setMockAuthSessionForTest({ id: otherUid, email: 'member@hope.example' });
    const status = await getInitialSetupStatus(mockClient);
    expect(status.isCompleted).toBe(true);
    expect(status.requiresSetup).toBe(false);
    expect(status.isBootstrapAdmin).toBe(false);
  });

  test('blocks direct table access to system_installation_setup and unauthenticated RPC calls', async () => {
    const direct = await mockClient.from('system_installation_setup').select('*');
    expect(direct.error?.code).toBe('42501');
    expect(direct.data).toBeNull();

    setMockAuthSessionForTest(null);
    await expect(getInitialSetupStatus(mockClient)).rejects.toMatchObject({ code: '42501' });
  });

  test('enforces full lifecycle: isolation, draft save/resume, rejection, atomic completion, idempotency, lock', async () => {
    configureMockInitialSetupForTest({
      status: 'pending_admin',
      clearExistingOrg: true
    });

    // Unprovisioned user gets no authority
    setMockAuthSessionForTest({ id: adminUid, email: 'admin@hope.example' });
    const unprovisioned = await getInitialSetupStatus(mockClient);
    expect(unprovisioned.isCompleted).toBe(false);
    expect(unprovisioned.isBootstrapAdmin).toBe(false);
    await expect(saveInitialSetupDraft(1, createEmptySetupDraft(2026), mockClient)).rejects.toMatchObject({
      code: '42501'
    });

    // Provision first admin (pending setup-only, no role assignment yet)
    configureMockInitialSetupForTest({
      status: 'pending_setup',
      bootstrapAdmin: {
        authUserId: adminUid,
        email: 'admin@hope.example',
        firstName: 'Jordan',
        lastName: 'Taylor'
      },
      draftPayload: {
        church_profile: { church_name: 'Pre-filled Church' }
      }
    });

    // Non-bootstrap user never receives draft_payload or admin_profile
    setMockAuthSessionForTest({ id: otherUid, email: 'other@hope.example' });
    const { data: rawOther } = await mockClient.rpc('get_initial_setup_status');
    expect(rawOther.is_bootstrap_admin).toBe(false);
    expect(rawOther.draft_payload).toBeUndefined();
    expect(rawOther.admin_profile).toBeUndefined();
    await expect(saveInitialSetupDraft(2, createEmptySetupDraft(2026), mockClient)).rejects.toMatchObject({
      code: '42501'
    });

    // Provisioned admin sees draft & currencies, can save draft
    setMockAuthSessionForTest({ id: adminUid, email: 'admin@hope.example' });
    const adminStatus = await getInitialSetupStatus(mockClient);
    expect(adminStatus.isBootstrapAdmin).toBe(true);
    expect(adminStatus.availableCurrencies.some((c) => c.code === 'SLE')).toBe(true);
    expect(adminStatus.availableCurrencies.some((c) => c.code === 'USD')).toBe(true);

    const draft = buildValidDraft();
    const saved = await saveInitialSetupDraft(3, draft, mockClient);
    expect(saved.status).toBe('in_progress');
    expect(saved.currentStep).toBe(3);

    const resumed = await getInitialSetupStatus(mockClient);
    expect(resumed.status).toBe('in_progress');
    expect(resumed.currentStep).toBe(3);
    expect((resumed.draftPayload.church_profile as Record<string, string>).church_name).toBe(
      'Hope Community Fellowship'
    );

    // Reject unsupported admin_profile.email and unsafe URLs without altering setup status
    const badEmailRes = await mockClient.rpc('complete_initial_church_setup', {
      p_payload: { ...draft, admin_profile: { email: 'spoof@evil.example' } },
      p_idempotency_key: idemKey
    });
    expect(badEmailRes.error?.code).toBe('22023');

    const badUrlRes = await mockClient.rpc('complete_initial_church_setup', {
      p_payload: { ...draft, church_profile: { ...draft.church_profile, logo_url: 'javascript:alert(1)' } },
      p_idempotency_key: idemKey
    });
    expect(badUrlRes.error?.code).toBe('22023');

    // Valid completion
    const summary = await completeInitialChurchSetup(draft, idemKey, mockClient);
    expect(summary.status).toBe('completed');
    expect(summary.alreadyCompleted).toBe(false);
    expect(summary.churchName).toBe('Hope Community Fellowship');
    expect(summary.mainBranchCode).toBe('MAIN');
    expect(summary.districtCount).toBe(2);
    expect(summary.financialPeriodCount).toBe(12);
    expect(summary.assignedRole).toBe('super_admin');

    // Idempotent replay with same key succeeds
    const replay = await completeInitialChurchSetup(draft, idemKey, mockClient);
    expect(replay.alreadyCompleted).toBe(true);

    // New key, draft edits, and replay by another user are permanently rejected
    await expect(completeInitialChurchSetup(draft, otherKey, mockClient)).rejects.toMatchObject({
      code: '42501'
    });
    await expect(saveInitialSetupDraft(1, draft, mockClient)).rejects.toMatchObject({
      code: '42501'
    });
    setMockAuthSessionForTest({ id: otherUid, email: 'other@hope.example' });
    await expect(completeInitialChurchSetup(draft, idemKey, mockClient)).rejects.toMatchObject({
      code: '42501'
    });

    // church_settings syncs cleanly over legacy localStorage defaults
    setMockAuthSessionForTest({ id: adminUid, email: 'admin@hope.example' });
    const synced = await syncChurchSettingsFromDatabase(mockClient);
    expect(synced?.name).toBe('Hope Community Fellowship');
    expect(synced?.timezone).toBe('Africa/Freetown');
    expect(synced?.base_currency_code).toBe('SLE');
    expect(getChurchProfile().name).toBe('Hope Community Fellowship');
  });
});
