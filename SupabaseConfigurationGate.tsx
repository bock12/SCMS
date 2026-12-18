import React from 'react';
import { AlertTriangle, CheckCircle2, Database, ShieldAlert, Terminal } from 'lucide-react';
import { supabaseConnectionConfig } from './supabaseIntegration';

function formatUrlStatus(status: typeof supabaseConnectionConfig.urlStatus): {
  label: string;
  tone: string;
} {
  switch (status) {
    case 'configured':
      return { label: 'Configured', tone: 'text-emerald-700' };
    case 'invalid':
      return { label: 'Invalid URL', tone: 'text-rose-700' };
    case 'placeholder':
      return { label: 'Placeholder value', tone: 'text-amber-700' };
    default:
      return { label: 'Missing', tone: 'text-rose-700' };
  }
}

function formatKeyStatus(status: typeof supabaseConnectionConfig.keyStatus): {
  label: string;
  tone: string;
} {
  switch (status) {
    case 'configured':
      return { label: 'Configured', tone: 'text-emerald-700' };
    case 'forbidden_secret':
      return { label: 'Blocked (secret key)', tone: 'text-rose-700' };
    case 'placeholder':
      return { label: 'Placeholder value', tone: 'text-amber-700' };
    default:
      return { label: 'Missing', tone: 'text-rose-700' };
  }
}

export const SupabaseConfigurationGate: React.FC = () => {
  const { issue, issueMessage, urlStatus, keyStatus } = supabaseConnectionConfig;
  const isSecretBlocked = issue === 'forbidden_secret_key';
  const urlBadge = formatUrlStatus(urlStatus);
  const keyBadge = formatKeyStatus(keyStatus);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-4 sm:p-8 font-sans">
      <main className="w-full max-w-2xl bg-white border border-slate-200 rounded-3xl shadow-xl shadow-slate-200/60 overflow-hidden">
        <div
          className={`px-6 py-8 sm:px-8 text-white ${
            isSecretBlocked
              ? 'bg-gradient-to-br from-rose-700 via-rose-800 to-slate-900'
              : 'bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900'
          }`}
        >
          <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center mb-4">
            {isSecretBlocked ? <ShieldAlert size={24} /> : <Database size={24} />}
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            {isSecretBlocked ? 'Unsafe database key blocked' : 'Connect your Supabase database'}
          </h1>
          <p className="mt-2 text-sm text-slate-200 leading-relaxed max-w-xl">
            {issueMessage ||
              'FaithConnect is configured to use a live Supabase database and does not load sample mock data automatically.'}
          </p>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <section aria-label="Environment checklist">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Required environment variables
            </h2>
            <dl className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-slate-50/70">
              <div className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm">
                <div>
                  <dt className="font-mono text-xs sm:text-sm font-bold text-slate-900">
                    VITE_SUPABASE_URL
                  </dt>
                  <dd className="text-xs text-slate-500 mt-0.5">
                    Project URL from Supabase Project Settings → API
                  </dd>
                </div>
                <span className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap ${urlBadge.tone}`}>
                  {urlStatus === 'configured' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                  {urlBadge.label}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm">
                <div>
                  <dt className="font-mono text-xs sm:text-sm font-bold text-slate-900">
                    VITE_SUPABASE_PUBLISHABLE_KEY
                  </dt>
                  <dd className="text-xs text-slate-500 mt-0.5">
                    Public publishable key (or legacy <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>)
                  </dd>
                </div>
                <span className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap ${keyBadge.tone}`}>
                  {keyStatus === 'configured' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                  {keyBadge.label}
                </span>
              </div>
            </dl>
          </section>

          <section aria-label="Setup steps" className="space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              How to connect
            </h2>
            <ol className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-6 h-6 rounded-lg bg-indigo-50 text-indigo-700 font-extrabold text-xs flex items-center justify-center mt-0.5">
                  1
                </span>
                <span>
                  Copy <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">.env.example</code> to{' '}
                  <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">.env.local</code> (or set these
                  variables in your hosting provider) and paste your Supabase project URL and public publishable key.
                  Never place a service-role or secret key in a browser variable.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-6 h-6 rounded-lg bg-indigo-50 text-indigo-700 font-extrabold text-xs flex items-center justify-center mt-0.5">
                  2
                </span>
                <span>
                  For a fresh Supabase project, apply{' '}
                  <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                    supabase/baseline/full_schema_install.sql
                  </code>{' '}
                  (see <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">SETUP.md</code>). Then create the first Auth user, authorize that confirmed identity with the first-admin template, sign in, and complete the church setup wizard.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex-shrink-0 w-6 h-6 rounded-lg bg-indigo-50 text-indigo-700 font-extrabold text-xs flex items-center justify-center mt-0.5">
                  3
                </span>
                <span>Restart the development server or rebuild and redeploy the app, then refresh this page.</span>
              </li>
            </ol>
          </section>

          {import.meta.env.DEV && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-xs text-slate-600 flex items-start gap-2.5">
              <Terminal size={15} className="text-slate-500 flex-shrink-0 mt-0.5" />
              <p>
                Need an isolated offline preview with sample data for UI testing? Add{' '}
                <code className="font-mono font-semibold text-slate-800">VITE_SUPABASE_INTEGRATION=mock</code> to{' '}
                <code className="font-mono font-semibold text-slate-800">.env.local</code> and restart the server.
              </p>
            </div>
          )}

          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              Check connection again
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
