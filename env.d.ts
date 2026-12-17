/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** Legacy Supabase anon key fallback. Prefer VITE_SUPABASE_PUBLISHABLE_KEY. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /**
   * Optional explicit override. Set to `mock` ONLY for isolated offline UI
   * testing with browser-local sample data. Omit in normal Supabase setups.
   */
  readonly VITE_SUPABASE_INTEGRATION?: string;
  /** @deprecated All modules share the single unified Supabase connection. */
  readonly VITE_SUPABASE_MEMBER_INTEGRATION?: string;
  /** @deprecated All modules share the single unified Supabase Auth session. */
  readonly VITE_SUPABASE_AUTH?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
