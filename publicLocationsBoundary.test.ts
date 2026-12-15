import { beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listPublicWebsiteBranches, listPublicWebsiteDistricts } from './publicLocationsService';

const storageMap = new Map<string, string>();
const memoryStorage = {
  getItem(key: string) { return storageMap.get(key) ?? null; },
  setItem(key: string, value: string) { storageMap.set(key, String(value)); },
  removeItem(key: string) { storageMap.delete(key); },
  clear() { storageMap.clear(); },
  key(index: number) { return [...storageMap.keys()][index] ?? null; },
  get length() { return storageMap.size; }
};

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: memoryStorage
});

describe('WEB-CMS-003D public districts & branches boundary', () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  test('public website loads districts and branches through projection helpers, not operational tables', () => {
    const publicSiteSrc = readFileSync(join(import.meta.dir, 'PublicChurchWebsite.tsx'), 'utf8');
    expect(publicSiteSrc).toContain('listPublicWebsiteDistricts(');
    expect(publicSiteSrc).toContain('listPublicWebsiteBranches(');
    expect(publicSiteSrc).not.toMatch(/\.from\(\s*['"]districts['"]\s*\)/);
    expect(publicSiteSrc).not.toMatch(/\.from\(\s*['"]church_branches['"]\s*\)/);
  });

  test('mock anonymous callers are denied direct districts/church_branches reads and receive only safe public projections', async () => {
    const { supabase } = await import('./supabaseClient');
    await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });

    await supabase.from('districts').insert([
      {
        id: 'dist-inactive-pub',
        name: 'Inactive Public District',
        region: 'Private Region',
        country: 'Sierra Leone',
        description: 'Should not appear on public website',
        status: 'inactive'
      }
    ]);

    await supabase.from('church_branches').insert([
      {
        id: 'branch-inactive-pub',
        district_id: 'dist-1',
        name: 'Archived Sanctuary',
        code: 'ARCH-01',
        address: '10 Hidden Way',
        city: 'Freetown',
        state: 'Western Area',
        state_or_region: 'Western Area',
        country: 'Sierra Leone',
        status: 'archived',
        geofence_radius_meters: 250,
        is_main_branch: false
      },
      {
        id: 'branch-under-inactive-dist',
        district_id: 'dist-inactive-pub',
        name: 'Branch Under Inactive District',
        code: 'HID-02',
        address: '20 Hidden Way',
        city: 'Bo',
        state: 'Southern',
        state_or_region: 'Southern',
        country: 'Sierra Leone',
        status: 'active',
        geofence_radius_meters: 200,
        is_main_branch: false
      },
      {
        id: 'branch-unsafe-media-pub',
        district_id: null,
        name: 'Standalone Hope Chapel',
        code: 'INTERNAL-CODE-99',
        address: '45 King Street',
        city: 'Kenema',
        state: 'Eastern',
        state_or_region: 'Eastern',
        country: 'Sierra Leone',
        phone: '+232-76-000111',
        email: 'kenema@faithhealingbiblechurch.org',
        description: 'Standing congregation in Kenema.',
        image_url: 'javascript:alert(1)',
        gallery_images: ['https://cdn.example.org/branch/1.jpg', '//evil.example/hijack.jpg'],
        pastor_name: 'Pastor Samuel Koroma',
        pastor_title: 'Resident Pastor',
        pastor_bio: 'Shepherding the Eastern mission.',
        pastor_photo_url: 'vbscript:msgbox(1)',
        pastor_phone: '+232-76-000222',
        pastor_email: 'samuel@faithhealingbiblechurch.org',
        latitude: 7.8767,
        longitude: -11.1875,
        geofence_radius_meters: 150,
        status: 'active',
        is_main_branch: false
      }
    ]);

    await supabase.auth.signOut();

    const directDistricts = await supabase.from('districts').select('*');
    expect(directDistricts.error?.code).toBe('42501');
    expect(directDistricts.data).toBeNull();

    const directBranchInsert = await supabase.from('church_branches').insert({
      id: 'branch-anon-write-denied',
      name: 'Unauthorized Branch',
      code: 'ANON-1',
      address: '1 Main',
      city: 'Freetown',
      state: 'Western Area',
      is_main_branch: false
    });
    expect(directBranchInsert.error?.code).toBe('42501');
    expect(directBranchInsert.data).toBeNull();

    const publicDistricts = await supabase.rpc('get_public_website_districts');
    expect(publicDistricts.error).toBeNull();
    expect(Array.isArray(publicDistricts.data)).toBe(true);
    expect((publicDistricts.data || []).some((d: any) => d.id === 'dist-inactive-pub')).toBe(false);
    for (const row of publicDistricts.data || []) {
      expect(row.status).toBeUndefined();
      expect(row.created_at).toBeUndefined();
      expect(row.updated_at).toBeUndefined();
    }

    const publicBranches = await supabase.rpc('get_public_website_branches');
    expect(publicBranches.error).toBeNull();
    expect(Array.isArray(publicBranches.data)).toBe(true);
    expect((publicBranches.data || []).some((b: any) => b.id === 'branch-inactive-pub')).toBe(false);
    expect((publicBranches.data || []).some((b: any) => b.id === 'branch-under-inactive-dist')).toBe(false);

    const standalone = (publicBranches.data || []).find((b: any) => b.id === 'branch-unsafe-media-pub');
    expect(standalone).toBeDefined();
    expect(standalone.code).toBeUndefined();
    expect(standalone.geofence_radius_meters).toBeUndefined();
    expect(standalone.status).toBeUndefined();
    expect(standalone.created_at).toBeUndefined();
    expect(standalone.updated_at).toBeUndefined();
    expect(standalone.image_url).toBeNull();
    expect(standalone.pastor_photo_url).toBeNull();
    expect(standalone.gallery_images).toEqual(['https://cdn.example.org/branch/1.jpg']);
    expect(standalone.latitude).toBe(7.8767);
    expect(standalone.longitude).toBe(-11.1875);
  });

  test('authenticated callers keep operational table access while projection helpers strip unapproved fields', async () => {
    const { supabase } = await import('./supabaseClient');
    await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });

    const operationalDistricts = await supabase.from('districts').select('*');
    expect(operationalDistricts.error).toBeNull();
    expect(Array.isArray(operationalDistricts.data)).toBe(true);

    const operationalBranches = await supabase.from('church_branches').select('*');
    expect(operationalBranches.error).toBeNull();
    expect(Array.isArray(operationalBranches.data)).toBe(true);

    const calls: string[] = [];
    const customClient = {
      rpc: async (name: string) => {
        calls.push(name);
        if (name === 'get_public_website_districts') {
          return {
            data: [{
              id: 'dist-custom-1',
              name: 'Western Area District',
              region: 'Western',
              country: 'Sierra Leone',
              description: 'Freetown district',
              created_at: 'must-strip',
              status: 'active'
            }],
            error: null
          };
        }
        return {
          data: [{
            id: 'branch-custom-1',
            district_id: 'dist-custom-1',
            name: 'Central Temple',
            address: '1 Main Rd',
            city: 'Freetown',
            state_or_region: 'Western Area',
            country: 'Sierra Leone',
            image_url: 'javascript:alert(1)',
            gallery_images: ['https://cdn.example.org/safe.jpg', 'data:text/html;base64,PHNjcmlwdD4='],
            pastor_name: 'Rev. John Conteh',
            pastor_photo_url: '/pastors/john.jpg',
            latitude: 8.4657,
            longitude: -13.2317,
            is_main_branch: true,
            code: 'SECRET-CODE',
            geofence_radius_meters: 90,
            created_at: 'must-strip'
          }],
          error: null
        };
      },
      from: () => {
        throw new Error('Public location reads must use RPC projections only.');
      }
    };

    const districts = await listPublicWebsiteDistricts(customClient);
    const branches = await listPublicWebsiteBranches(customClient);
    expect(calls).toEqual(['get_public_website_districts', 'get_public_website_branches']);
    expect(districts).toHaveLength(1);
    expect((districts[0] as any).created_at).toBeUndefined();
    expect(branches).toHaveLength(1);
    expect(branches[0].image_url).toBeNull();
    expect(branches[0].gallery_images).toEqual(['https://cdn.example.org/safe.jpg']);
    expect(branches[0].pastor_photo_url).toBe('/pastors/john.jpg');
    expect((branches[0] as any).code).toBeUndefined();
    expect((branches[0] as any).geofence_radius_meters).toBeUndefined();
    expect((branches[0] as any).created_at).toBeUndefined();
  });

  test('location projection helpers fail closed on RPC error, malformed data, and network exception', async () => {
    const errClient = {
      rpc: async () => ({ data: null, error: { message: 'permission denied' } }),
      from: () => { throw new Error('must not query table'); }
    };
    expect(await listPublicWebsiteDistricts(errClient)).toEqual([]);
    expect(await listPublicWebsiteBranches(errClient)).toEqual([]);

    const malformedClient = {
      rpc: async () => ({ data: { bad: true }, error: null }),
      from: () => { throw new Error('must not query table'); }
    };
    expect(await listPublicWebsiteDistricts(malformedClient)).toEqual([]);
    expect(await listPublicWebsiteBranches(malformedClient)).toEqual([]);

    const throwClient = {
      rpc: async () => { throw new Error('offline'); },
      from: () => { throw new Error('must not query table'); }
    };
    expect(await listPublicWebsiteDistricts(throwClient)).toEqual([]);
    expect(await listPublicWebsiteBranches(throwClient)).toEqual([]);
  });
});
