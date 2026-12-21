import { describe, expect, test } from 'bun:test';
import {
  createUnconfiguredSupabaseClient,
  isForbiddenSupabaseSecretKey,
  resolveSupabaseConnectionConfig,
  shouldUseSupabaseMockMode
} from './supabaseConfig';
import { inspectSupabaseContract } from './scripts/check-supabase-connectivity.mjs';
import { buildFreshInstallArtifacts } from './scripts/build-supabase-fresh-install.mjs';
import { readFileSync } from 'node:fs';
import path from 'node:path';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.sig_abcdefghijklmnopqrstuvwxyz`;
}

const VALID_URL = 'https://abcdefghijklmno.supabase.co';
const VALID_PUBLISHABLE_KEY = 'sb_publishable_abcdefghijklmnopqrstuvwxyz123456';
const VALID_ANON_JWT = makeFakeJwt({ role: 'anon', ref: 'abcdefghijklmno' });
const FORBIDDEN_SERVICE_ROLE_JWT = makeFakeJwt({ role: 'service_role', ref: 'abcdefghijklmno' });
const FORBIDDEN_SECRET_KEY = 'sb_secret_abcdefghijklmnopqrstuvwxyz123456';

describe('resolveSupabaseConnectionConfig', () => {
  test('fails closed into unconfigured mode in browser runtime when credentials are missing', () => {
    const cfg = resolveSupabaseConnectionConfig({}, { isTestRuntime: false });
    expect(cfg.mode).toBe('unconfigured');
    expect(cfg.isConfigured).toBe(false);
    expect(cfg.isMockMode).toBe(false);
    expect(cfg.isUnconfigured).toBe(true);
    expect(cfg.issue).toBe('missing_credentials');
    expect(cfg.urlStatus).toBe('missing');
    expect(cfg.keyStatus).toBe('missing');
  });

  test('defaults to unified supabase mode whenever valid URL and publishable key are supplied without extra flags', () => {
    const cfg = resolveSupabaseConnectionConfig(
      {
        VITE_SUPABASE_URL: `${VALID_URL}/`,
        VITE_SUPABASE_PUBLISHABLE_KEY: VALID_PUBLISHABLE_KEY
      },
      { isTestRuntime: false }
    );
    expect(cfg.mode).toBe('supabase');
    expect(cfg.isConfigured).toBe(true);
    expect(cfg.isMockMode).toBe(false);
    expect(cfg.isUnconfigured).toBe(false);
    expect(cfg.url).toBe(VALID_URL);
    expect(cfg.keySource).toBe('publishable');
    expect(cfg.issue).toBeNull();
  });

  test('accepts legacy anon JWT and legacy VITE_SUPABASE_INTEGRATION=finance or enabled uniformly', () => {
    for (const legacyFlag of ['finance', 'enabled', 'live', '']) {
      const cfg = resolveSupabaseConnectionConfig(
        {
          VITE_SUPABASE_URL: VALID_URL,
          VITE_SUPABASE_ANON_KEY: VALID_ANON_JWT,
          VITE_SUPABASE_INTEGRATION: legacyFlag
        },
        { isTestRuntime: false }
      );
      expect(cfg.mode).toBe('supabase');
      expect(cfg.isConfigured).toBe(true);
      expect(cfg.keySource).toBe('anon');
    }
  });

  test('allows localhost HTTP URLs for local Supabase CLI and rejects unsafe or malformed URLs', () => {
    const local = resolveSupabaseConnectionConfig(
      {
        VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
        VITE_SUPABASE_PUBLISHABLE_KEY: VALID_PUBLISHABLE_KEY
      },
      { isTestRuntime: false }
    );
    expect(local.mode).toBe('supabase');

    for (const badUrl of [
      'http://example-remote.supabase.co',
      'javascript:alert(1)',
      'not-a-url',
      'https://user:pass@abcdefghijklmno.supabase.co'
    ]) {
      const cfg = resolveSupabaseConnectionConfig(
        {
          VITE_SUPABASE_URL: badUrl,
          VITE_SUPABASE_PUBLISHABLE_KEY: VALID_PUBLISHABLE_KEY
        },
        { isTestRuntime: false }
      );
      expect(cfg.mode).toBe('unconfigured');
      expect(cfg.issue).toBe('invalid_url');
      expect(cfg.urlStatus).toBe('invalid');
    }
  });

  test('rejects placeholder URLs and placeholder keys from .env.example', () => {
    const badUrl = resolveSupabaseConnectionConfig(
      {
        VITE_SUPABASE_URL: 'https://your-project-ref.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: VALID_PUBLISHABLE_KEY
      },
      { isTestRuntime: false }
    );
    expect(badUrl.mode).toBe('unconfigured');
    expect(badUrl.issue).toBe('placeholder_url');

    const badKey = resolveSupabaseConnectionConfig(
      {
        VITE_SUPABASE_URL: VALID_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: 'your-supabase-publishable-key'
      },
      { isTestRuntime: false }
    );
    expect(badKey.mode).toBe('unconfigured');
    expect(badKey.issue).toBe('placeholder_key');
  });

  test('blocks sb_secret_ keys and service_role JWTs even when paired with a valid URL', () => {
    expect(isForbiddenSupabaseSecretKey(FORBIDDEN_SECRET_KEY)).toBe(true);
    expect(isForbiddenSupabaseSecretKey(FORBIDDEN_SERVICE_ROLE_JWT)).toBe(true);
    expect(isForbiddenSupabaseSecretKey(VALID_PUBLISHABLE_KEY)).toBe(false);
    expect(isForbiddenSupabaseSecretKey(VALID_ANON_JWT)).toBe(false);

    for (const secretKey of [FORBIDDEN_SECRET_KEY, FORBIDDEN_SERVICE_ROLE_JWT]) {
      const cfg = resolveSupabaseConnectionConfig(
        {
          VITE_SUPABASE_URL: VALID_URL,
          VITE_SUPABASE_PUBLISHABLE_KEY: secretKey
        },
        { isTestRuntime: false }
      );
      expect(cfg.mode).toBe('unconfigured');
      expect(cfg.isConfigured).toBe(false);
      expect(cfg.issue).toBe('forbidden_secret_key');
      expect(cfg.keyStatus).toBe('forbidden_secret');
      expect(cfg.publishableKey).toBe('');
    }
  });

  test('activates mock mode when explicitly opted in via VITE_SUPABASE_INTEGRATION=mock', () => {
    const cfg = resolveSupabaseConnectionConfig(
      { VITE_SUPABASE_INTEGRATION: 'mock' },
      { isTestRuntime: false }
    );
    expect(cfg.mode).toBe('mock');
    expect(cfg.isMockMode).toBe(true);
    expect(cfg.isConfigured).toBe(false);
    expect(cfg.isUnconfigured).toBe(false);
  });

  test('allows explicit mock adapter only in Vite development and automated tests', () => {
    const requested = resolveSupabaseConnectionConfig(
      { VITE_SUPABASE_INTEGRATION: 'mock' },
      { isTestRuntime: false }
    );
    expect(shouldUseSupabaseMockMode(requested, {
      MODE: 'development', DEV: true, VITE_SUPABASE_INTEGRATION: 'mock'
    }, false)).toBe(true);
    expect(shouldUseSupabaseMockMode(requested, {
      MODE: 'production', DEV: false, VITE_SUPABASE_INTEGRATION: 'mock'
    }, false)).toBe(false);
    expect(shouldUseSupabaseMockMode(requested, {
      MODE: 'development', DEV: true
    }, false)).toBe(false);
    expect(shouldUseSupabaseMockMode(requested, {}, true)).toBe(true);
  });

  test('defaults to mock mode inside automated test runtime only when no credentials or flags are provided', () => {
    const inTest = resolveSupabaseConnectionConfig({}, { isTestRuntime: true });
    expect(inTest.mode).toBe('mock');

    const withBadUrlInTest = resolveSupabaseConnectionConfig(
      { VITE_SUPABASE_URL: 'javascript:alert(1)' },
      { isTestRuntime: true }
    );
    expect(withBadUrlInTest.mode).toBe('unconfigured');
  });
});

describe('createUnconfiguredSupabaseClient', () => {
  test('fails closed on queries, RPCs, auth mutations, functions, and storage without returning mock data', async () => {
    const client = createUnconfiguredSupabaseClient('Missing DB');

    const session = await client.auth.getSession();
    expect(session.data.session).toBeNull();
    expect(session.error).toBeNull();

    const signIn = await client.auth.signInWithPassword();
    expect(signIn.error?.code).toBe('SUPABASE_NOT_CONFIGURED');

    const query = await client.from('profiles').select('*').eq('id', '123').order('created_at');
    expect(query.data).toBeNull();
    expect(query.error?.code).toBe('SUPABASE_NOT_CONFIGURED');

    const rpc = await client.rpc('get_public_website_events');
    expect(rpc.data).toBeNull();
    expect(rpc.error?.code).toBe('SUPABASE_NOT_CONFIGURED');

    const fn = await client.functions.invoke('member-portal-access');
    expect(fn.data).toBeNull();
    expect(fn.error?.code).toBe('SUPABASE_NOT_CONFIGURED');

    const upload = await client.storage.from('scms-public-audio').upload();
    expect(upload.data).toBeNull();
    expect(upload.error?.code).toBe('SUPABASE_NOT_CONFIGURED');
  });
});

describe('Supabase schema & connectivity artifacts', () => {
  test('fresh-install SQL and migration manifest are current and account for every migration', async () => {
    const { sql, manifest } = await buildFreshInstallArtifacts();
    const diskSql = readFileSync(path.join(process.cwd(), 'supabase/baseline/full_schema_install.sql'), 'utf8');
    const diskManifest = readFileSync(path.join(process.cwd(), 'supabase/baseline/migration-manifest.json'), 'utf8');
    expect(diskSql).toBe(sql);
    expect(diskManifest).toBe(JSON.stringify(manifest, null, 2) + '\n');
    expect(manifest.includedCount).toBeGreaterThanOrEqual(110);
  });

  test('every frontend RPC, table, bucket, and Edge Function exists in the fresh-install schema', () => {
    const report = inspectSupabaseContract();
    expect(report.hasAuthTrigger).toBe(true);
    expect(report.missingRpcs).toEqual([]);
    expect(report.missingTables).toEqual([]);
    expect(report.missingBuckets).toEqual([]);
    expect(report.missingEdgeFunctions).toEqual([]);
    expect(report.rpcCount).toBeGreaterThanOrEqual(150);
  });
});
