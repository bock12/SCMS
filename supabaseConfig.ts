export type DatabaseConnectionMode = 'supabase' | 'mock' | 'unconfigured';

export type SupabaseConfigIssue =
  | 'missing_credentials'
  | 'invalid_url'
  | 'placeholder_url'
  | 'placeholder_key'
  | 'forbidden_secret_key';

export interface SupabaseEnvLike {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_INTEGRATION?: string;
  /** Deprecated legacy flags kept only for backward-compatible type checking. */
  VITE_SUPABASE_MEMBER_INTEGRATION?: string;
  VITE_SUPABASE_AUTH?: string;
  MODE?: string;
  DEV?: boolean;
}

export interface SupabaseConnectionConfig {
  mode: DatabaseConnectionMode;
  url: string;
  publishableKey: string;
  keySource: 'publishable' | 'anon' | 'none';
  hasUrl: boolean;
  hasKey: boolean;
  isConfigured: boolean;
  isMockMode: boolean;
  isUnconfigured: boolean;
  issue: SupabaseConfigIssue | null;
  issueMessage: string | null;
  urlStatus: 'configured' | 'missing' | 'invalid' | 'placeholder';
  keyStatus: 'configured' | 'missing' | 'placeholder' | 'forbidden_secret';
}

const PLACEHOLDER_URL_PATTERNS = [
  'your-project',
  'your_project',
  'project-ref',
  'project_ref',
  'example.supabase.co',
  'placeholder',
  'replace-with',
  'replace_with'
];

const PLACEHOLDER_KEY_PATTERNS = [
  'your-supabase',
  'your_supabase',
  'your-publishable',
  'your-anon',
  'your_anon',
  'replace-with',
  'replace_with',
  'replace-me',
  'changeme',
  'placeholder'
];

const SECRET_KEY_PREFIXES = ['sb_secret_', 'sbp_'];

function decodeJwtPayloadRole(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    const decoded =
      typeof atob === 'function'
        ? atob(padded)
        : typeof Buffer !== 'undefined'
          ? Buffer.from(padded, 'base64').toString('utf8')
          : '';
    if (!decoded) return null;
    const parsed = JSON.parse(decoded) as { role?: unknown };
    return typeof parsed?.role === 'string' ? parsed.role.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

export function isForbiddenSupabaseSecretKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (SECRET_KEY_PREFIXES.some(prefix => lower.startsWith(prefix))) {
    return true;
  }
  const jwtRole = decodeJwtPayloadRole(trimmed);
  return jwtRole === 'service_role' || jwtRole === 'supabase_admin' || jwtRole === 'postgres';
}

function isPlaceholderValue(value: string, patterns: string[]): boolean {
  const lower = value.trim().toLowerCase();
  if (!lower) return false;
  return patterns.some(pattern => lower.includes(pattern));
}

function validateSupabaseUrl(rawUrl: string): 'missing' | 'placeholder' | 'invalid' | 'configured' {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'missing';
  if (isPlaceholderValue(trimmed, PLACEHOLDER_URL_PATTERNS)) return 'placeholder';
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]');
    if (!isHttps && !isLocalHttp) return 'invalid';
    if (!parsed.hostname || (!parsed.hostname.includes('.') && !isLocalHttp)) return 'invalid';
    if (parsed.username || parsed.password) return 'invalid';
    return 'configured';
  } catch {
    return 'invalid';
  }
}

function validateSupabaseKey(rawKey: string): 'missing' | 'placeholder' | 'forbidden_secret' | 'configured' {
  const trimmed = rawKey.trim();
  if (!trimmed) return 'missing';
  if (isForbiddenSupabaseSecretKey(trimmed)) return 'forbidden_secret';
  if (isPlaceholderValue(trimmed, PLACEHOLDER_KEY_PATTERNS)) return 'placeholder';
  if (trimmed.length < 20 || /\s/.test(trimmed)) return 'placeholder';
  return 'configured';
}

const TEST_FILE_PATTERN = /\.(?:test|spec)\.[cm]?[jt]sx?$/i;

export function detectAutomatedTestRuntime(env?: SupabaseEnvLike): boolean {
  if (env?.MODE?.trim().toLowerCase() === 'test') return true;
  const globalObj = globalThis as {
    Bun?: { main?: string };
    process?: { env?: Record<string, string | undefined>; argv?: string[] };
  };
  const proc = globalObj.process;
  if (!proc) return false;
  const nodeEnv = proc.env?.NODE_ENV?.trim().toLowerCase();
  const bunEnv = proc.env?.BUN_ENV?.trim().toLowerCase();
  if (
    nodeEnv === 'test' ||
    bunEnv === 'test' ||
    proc.env?.VITEST === 'true' ||
    Boolean(proc.env?.JEST_WORKER_ID)
  ) {
    return true;
  }
  // Bun's test runner preserves a pre-set NODE_ENV (e.g. "development" in
  // container environments) and sets Bun.main / process.argv[1] to the active
  // test file. This never matches browser bundles, Vite dev, or Vite builds.
  if (globalObj.Bun) {
    const entry = globalObj.Bun.main || proc.argv?.[1] || '';
    if (TEST_FILE_PATTERN.test(entry)) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves the single authoritative database connectivity mode for SCMS.
 *
 * - Defaults to `supabase` whenever a valid URL and browser-safe publishable/anon
 *   key are provided (legacy `finance`, `enabled`, `live`, or omitted flags all
 *   activate the unified Supabase connection).
 * - Enters `mock` ONLY when explicitly requested via `VITE_SUPABASE_INTEGRATION=mock`
 *   (or during automated headless unit tests when no live credentials are supplied).
 * - Fails closed into `unconfigured` when credentials are missing, placeholders,
 *   malformed, or contain a forbidden server-side secret/service-role key.
 */

/** Mock persistence is permitted only in automated tests or an explicitly opted-in Vite development session. */
export function shouldUseSupabaseMockMode(
  config: SupabaseConnectionConfig,
  env: SupabaseEnvLike = {},
  isTestRuntime = detectAutomatedTestRuntime(env)
): boolean {
  if (!config.isMockMode) return false;
  if (isTestRuntime) return true;
  const isDevelopment = env.DEV === true || env.MODE?.trim().toLowerCase() === 'development';
  const explicitlyRequested = env.VITE_SUPABASE_INTEGRATION?.trim().toLowerCase() === 'mock';
  return isDevelopment && explicitlyRequested;
}

export function resolveSupabaseConnectionConfig(
  env: SupabaseEnvLike = {},
  options: { allowTestRuntimeMock?: boolean; isTestRuntime?: boolean } = {}
): SupabaseConnectionConfig {
  const url = (env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const publishableRaw = (env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  const anonRaw = (env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  const publishableKey = publishableRaw || anonRaw;
  const keySource: SupabaseConnectionConfig['keySource'] = publishableRaw
    ? 'publishable'
    : anonRaw
      ? 'anon'
      : 'none';

  const integrationFlag = (env.VITE_SUPABASE_INTEGRATION ?? '').trim().toLowerCase();
  const urlStatus = validateSupabaseUrl(url);
  const keyStatus = validateSupabaseKey(publishableKey);

  const allowTestRuntimeMock = options.allowTestRuntimeMock !== false;
  const isTestRuntime = options.isTestRuntime ?? detectAutomatedTestRuntime(env);

  if (integrationFlag === 'mock') {
    return {
      mode: 'mock',
      url: '',
      publishableKey: '',
      keySource: 'none',
      hasUrl: Boolean(url),
      hasKey: Boolean(publishableKey),
      isConfigured: false,
      isMockMode: true,
      isUnconfigured: false,
      issue: null,
      issueMessage: null,
      urlStatus,
      keyStatus
    };
  }

  if (keyStatus === 'forbidden_secret') {
    return {
      mode: 'unconfigured',
      url: '',
      publishableKey: '',
      keySource: 'none',
      hasUrl: Boolean(url),
      hasKey: true,
      isConfigured: false,
      isMockMode: false,
      isUnconfigured: true,
      issue: 'forbidden_secret_key',
      issueMessage:
        'A Supabase secret or service-role key was detected in browser configuration and blocked. Replace it with the public publishable (or anon) key from Supabase Project Settings → API.'
      ,
      urlStatus,
      keyStatus
    };
  }

  if (urlStatus === 'configured' && keyStatus === 'configured') {
    return {
      mode: 'supabase',
      url,
      publishableKey,
      keySource,
      hasUrl: true,
      hasKey: true,
      isConfigured: true,
      isMockMode: false,
      isUnconfigured: false,
      issue: null,
      issueMessage: null,
      urlStatus,
      keyStatus
    };
  }

  if (allowTestRuntimeMock && isTestRuntime && integrationFlag === '' && !url && !publishableKey) {
    return {
      mode: 'mock',
      url: '',
      publishableKey: '',
      keySource: 'none',
      hasUrl: false,
      hasKey: false,
      isConfigured: false,
      isMockMode: true,
      isUnconfigured: false,
      issue: null,
      issueMessage: null,
      urlStatus,
      keyStatus
    };
  }

  let issue: SupabaseConfigIssue = 'missing_credentials';
  let issueMessage =
    'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local or your deployment environment, then restart.';

  if (urlStatus === 'invalid') {
    issue = 'invalid_url';
    issueMessage =
      'VITE_SUPABASE_URL must be a valid HTTPS Supabase project URL (or http://localhost / http://127.0.0.1 for local Supabase).';
  } else if (urlStatus === 'placeholder') {
    issue = 'placeholder_url';
    issueMessage =
      'VITE_SUPABASE_URL still contains a placeholder value. Replace it with your Supabase Project URL from Project Settings → API.';
  } else if (keyStatus === 'placeholder') {
    issue = 'placeholder_key';
    issueMessage =
      'VITE_SUPABASE_PUBLISHABLE_KEY still contains a placeholder or incomplete value. Replace it with the public publishable key from Project Settings → API.';
  }

  return {
    mode: 'unconfigured',
    url: '',
    publishableKey: '',
    keySource: 'none',
    hasUrl: Boolean(url),
    hasKey: Boolean(publishableKey),
    isConfigured: false,
    isMockMode: false,
    isUnconfigured: true,
    issue,
    issueMessage,
    urlStatus,
    keyStatus
  };
}

export const DEFAULT_UNCONFIGURED_MESSAGE =
  'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to connect.';

/**
 * Fail-closed client stand-in used when Supabase credentials are missing or
 * rejected and explicit mock mode was not requested. Never serves mock rows.
 */
export function createUnconfiguredSupabaseClient(message = DEFAULT_UNCONFIGURED_MESSAGE) {
  const makeError = () => ({
    code: 'SUPABASE_NOT_CONFIGURED',
    message
  });

  const makeFailure = () => ({
    data: null,
    error: makeError(),
    count: null,
    status: 503,
    statusText: 'Service Unavailable'
  });

  const createQueryBuilder = (): any => {
    const builder: any = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'then') {
            return (resolve: (value: any) => any, reject?: (reason?: any) => any) =>
              Promise.resolve(makeFailure()).then(resolve, reject);
          }
          if (prop === 'catch') {
            return (onRejected: (reason?: any) => any) => Promise.resolve(makeFailure()).catch(onRejected);
          }
          if (prop === 'finally') {
            return (onFinally: () => void) => Promise.resolve(makeFailure()).finally(onFinally);
          }
          if (prop === Symbol.toStringTag) return 'UnconfiguredQueryBuilder';
          return () => builder;
        }
      }
    );
    return builder;
  };

  const createChannel = () => {
    const channel: any = {
      on() {
        return channel;
      },
      subscribe(callback?: (status: string) => void) {
        if (callback) callback('CLOSED');
        return channel;
      },
      async track() {
        return 'error';
      },
      async untrack() {
        return 'ok';
      },
      presenceState() {
        return {};
      }
    };
    return channel;
  };

  return {
    auth: {
      async getSession() {
        return { data: { session: null }, error: null };
      },
      async getUser() {
        return { data: { user: null }, error: null };
      },
      async signInWithPassword() {
        return { data: { user: null, session: null }, error: makeError() };
      },
      async signInWithOtp() {
        return { data: { user: null, session: null }, error: makeError() };
      },
      async signUp() {
        return { data: { user: null, session: null }, error: makeError() };
      },
      async signOut() {
        return { error: null };
      },
      async resetPasswordForEmail() {
        return { data: null, error: makeError() };
      },
      async updateUser() {
        return { data: { user: null }, error: makeError() };
      },
      onAuthStateChange() {
        return {
          data: {
            subscription: {
              id: 'unconfigured',
              unsubscribe() {}
            }
          }
        };
      }
    },
    from() {
      return createQueryBuilder();
    },
    async rpc() {
      return makeFailure();
    },
    functions: {
      async invoke() {
        return { data: null, error: makeError() };
      }
    },
    storage: {
      from() {
        return {
          async upload() {
            return { data: null, error: makeError() };
          },
          async download() {
            return { data: null, error: makeError() };
          },
          async remove() {
            return { data: null, error: makeError() };
          },
          async createSignedUrl() {
            return { data: null, error: makeError() };
          },
          getPublicUrl() {
            return { data: { publicUrl: '' } };
          }
        };
      }
    },
    channel() {
      return createChannel();
    },
    removeChannel() {
      return Promise.resolve('ok');
    },
    getChannels() {
      return [];
    }
  };
}
