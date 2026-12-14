import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listPublicWebsiteMinistries } from './publicMinistryService';

// Covers the anonymous RPC projection and the mock client's no-direct-table-read contract.
describe('WEB-CMS-003C public ministry directory boundary', () => {
  test('public website loads ministry data through the projection helper, not the operational table', () => {
    const publicSiteSrc = readFileSync(join(import.meta.dir, 'PublicChurchWebsite.tsx'), 'utf8');
    expect(publicSiteSrc).toContain('listPublicWebsiteMinistries(');
    expect(publicSiteSrc).not.toMatch(/\.from\(\s*['"]ministries['"]\s*\)/);
  });

  test('mock anonymous callers cannot read ministries directly and can use only the public projection RPC', async () => {
    const { supabase } = await import('./supabaseClient');
    await supabase.auth.signOut();

    const directRead = await supabase.from('ministries').select('*');
    expect(directRead.error?.code).toBe('42501');
    expect(directRead.data).toBeNull();

    const projection = await supabase.rpc('get_public_website_ministries');
    expect(projection.error).toBeNull();
    expect(Array.isArray(projection.data)).toBe(true);
    for (const row of projection.data || []) {
      expect(row.status).toBeUndefined();
      expect(row.leader_id).toBeUndefined();
      expect(row.created_at).toBeUndefined();
      expect(row.name).toBeTruthy();
    }
  });

  test('projection helper calls only the public RPC and normalizes approved display fields', async () => {
    const calls: string[] = [];
    const client = {
      rpc: async (name: string) => {
        calls.push(name);
        return {
          data: [{
            id: 'ministry-public-1',
            branch_id: 'branch-1',
            name: 'Youth Fellowship',
            description: 'A public fellowship description',
            category: 'Youth',
            meeting_time: 'Saturdays',
            leader_name: 'Public Coordinator',
            member_count: '12',
            entity_type: 'fellowship',
            type: 'social_fellowship',
            status: 'active',
            roles_and_responsibilities: ['Prayer', 'Bible study'],
            leader_id: 'must-not-be-injected',
            created_at: 'must-not-be-injected'
          }],
          error: null
        };
      },
      from: () => {
        throw new Error('Public ministry reads must use the projection RPC.');
      }
    };

    const ministries = await listPublicWebsiteMinistries(client);
    expect(calls).toEqual(['get_public_website_ministries']);
    expect(ministries).toHaveLength(1);
    expect(ministries[0]).toMatchObject({
      id: 'ministry-public-1',
      name: 'Youth Fellowship',
      member_count: 12,
      roles_and_responsibilities: ['Prayer', 'Bible study'],
      status: 'active'
    });
    expect((ministries[0] as any).leader_id).toBeUndefined();
    expect((ministries[0] as any).created_at).toBeUndefined();
  });

  test('projection helper fails closed on RPC error, malformed data, and network exception', async () => {
    expect(await listPublicWebsiteMinistries({
      rpc: async () => ({ data: null, error: { message: 'permission denied' } }),
      from: () => { throw new Error('must not query table'); }
    })).toEqual([]);

    expect(await listPublicWebsiteMinistries({
      rpc: async () => ({ data: { id: 'not-an-array' }, error: null }),
      from: () => { throw new Error('must not query table'); }
    })).toEqual([]);

    expect(await listPublicWebsiteMinistries({
      rpc: async () => { throw new Error('offline'); },
      from: () => { throw new Error('must not query table'); }
    })).toEqual([]);
  });
});
