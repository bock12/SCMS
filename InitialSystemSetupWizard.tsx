import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Church, Loader2, ShieldCheck } from 'lucide-react';
import { supabase } from './supabaseClient';

type SetupForm = {
  churchName: string;
  country: string;
  baseCurrencyCode: string;
  churchEmail: string;
  churchPhone: string;
  churchAddress: string;
  churchCity: string;
  branchName: string;
  branchCode: string;
  adminFirstName: string;
  adminLastName: string;
};

type CurrencyOption = { code: string; name: string };

const DRAFT_KEY = 'scms_initial_system_setup_draft_v1';

const DEFAULT_FORM: SetupForm = {
  churchName: 'Faith Healing Bible Church',
  country: 'Sierra Leone',
  baseCurrencyCode: 'SLE',
  churchEmail: '',
  churchPhone: '',
  churchAddress: '',
  churchCity: '',
  branchName: 'Peacock Farm Branch',
  branchCode: 'MAIN',
  adminFirstName: 'Sahr Boakai',
  adminLastName: 'Sesay'
};

const fieldClass =
  'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';

export const InitialSystemSetupWizard: React.FC<{
  authEmail: string;
  onComplete: () => Promise<void> | void;
}> = ({ authEmail, onComplete }) => {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<SetupForm>(() => {
    if (typeof window === 'undefined') return DEFAULT_FORM;
    try {
      const draft = window.localStorage.getItem(DRAFT_KEY);
      return draft ? { ...DEFAULT_FORM, ...JSON.parse(draft) } : DEFAULT_FORM;
    } catch {
      return DEFAULT_FORM;
    }
  });
  const [currencies, setCurrencies] = useState<CurrencyOption[]>([
    { code: 'SLE', name: 'Sierra Leonean Leone' }
  ]);
  const [loadingCurrencies, setLoadingCurrencies] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const steps = useMemo(() => ['Church profile', 'Main branch', 'Administrator'], []);

  useEffect(() => {
    let active = true;
    const loadCurrencies = async () => {
      try {
        const { data, error: queryError } = await supabase
          .from('currencies')
          .select('code,name')
          .eq('is_active', true)
          .order('code');
        if (queryError) throw queryError;
        if (active && Array.isArray(data) && data.length) {
          setCurrencies(data as CurrencyOption[]);
          if (!data.some((item: CurrencyOption) => item.code === form.baseCurrencyCode)) {
            setForm(current => ({ ...current, baseCurrencyCode: data[0].code }));
          }
        }
      } catch (loadError) {
        console.warn('Unable to load active currencies for initial setup:', loadError);
      } finally {
        if (active) setLoadingCurrencies(false);
      }
    };
    void loadCurrencies();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    } catch {
      // Draft persistence is best-effort; setup remains available without it.
    }
  }, [form]);

  const update = (key: keyof SetupForm, value: string) => {
    setForm(current => ({ ...current, [key]: value }));
  };

  const validateStep = () => {
    if (step === 0) {
      if (form.churchName.trim().length < 2 || form.country.trim().length < 2) {
        setError('Enter the church name and country to continue.');
        return false;
      }
      if (form.churchEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.churchEmail.trim())) {
        setError('Enter a valid church contact email address.');
        return false;
      }
    }
    if (step === 1 && (form.branchName.trim().length < 2 || !/^[A-Za-z0-9][A-Za-z0-9_-]{1,19}$/.test(form.branchCode.trim()))) {
      setError('Enter a main branch name and a branch code (2–20 letters, numbers, hyphens or underscores).');
      return false;
    }
    if (step === 2 && (!form.adminFirstName.trim() || !form.adminLastName.trim())) {
      setError('Enter the first administrator’s name.');
      return false;
    }
    setError(null);
    return true;
  };

  const handleContinue = () => {
    if (!validateStep()) return;
    setStep(current => Math.min(current + 1, steps.length - 1));
  };

  const handleSubmit = async () => {
    if (!validateStep()) return;
    setSubmitting(true);
    setError(null);
    try {
      const { error: setupError } = await supabase.rpc('complete_initial_system_setup', {
        p_church_name: form.churchName.trim(),
        p_main_branch_name: form.branchName.trim(),
        p_main_branch_code: form.branchCode.trim().toUpperCase(),
        p_country: form.country.trim(),
        p_base_currency_code: form.baseCurrencyCode,
        p_admin_first_name: form.adminFirstName.trim(),
        p_admin_last_name: form.adminLastName.trim(),
        p_church_email: form.churchEmail.trim() || null,
        p_church_phone: form.churchPhone.trim() || null,
        p_church_address: form.churchAddress.trim() || null,
        p_church_city: form.churchCity.trim() || null
      });
      if (setupError) throw setupError;
      window.localStorage.removeItem(DRAFT_KEY);
      await onComplete();
    } catch (submitError: any) {
      setError(submitError?.message || 'Initial system setup could not be completed. Your entries have been kept so you can retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderInput = (
    label: string,
    key: keyof SetupForm,
    options: { required?: boolean; placeholder?: string; type?: string } = {}
  ) => (
    <label className="block text-sm font-semibold text-slate-700">
      {label}{options.required ? ' *' : ''}
      <input
        className={fieldClass}
        type={options.type || 'text'}
        value={form[key]}
        placeholder={options.placeholder}
        required={options.required}
        onChange={event => update(key, event.target.value)}
      />
    </label>
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 flex items-center justify-center">
      <section className="w-full max-w-3xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-200/60">
        <header className="bg-gradient-to-br from-slate-950 via-indigo-950 to-indigo-800 px-6 py-8 text-white sm:px-9">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
            <Church size={25} />
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-indigo-200">SCMS first-time setup</p>
          <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Set up your church</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-indigo-100">
            Complete the church profile and main branch details. Your entries can be reviewed and changed before the system is initialized.
          </p>
          <div className="mt-6 flex items-center gap-2">
            {steps.map((label, index) => (
              <div key={label} className="flex flex-1 items-center gap-2">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${index <= step ? 'bg-white text-indigo-800' : 'bg-white/15 text-indigo-100'}`}>
                  {index < step ? <CheckCircle2 size={15} /> : index + 1}
                </span>
                <span className={`hidden text-xs font-bold sm:block ${index <= step ? 'text-white' : 'text-indigo-200'}`}>{label}</span>
                {index < steps.length - 1 && <span className="h-px flex-1 bg-white/20" />}
              </div>
            ))}
          </div>
        </header>

        <div className="space-y-6 px-6 py-7 sm:px-9">
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <div className="flex items-center gap-2 font-bold"><ShieldCheck size={17} /> Secure first administrator</div>
            <p className="mt-1 text-xs leading-relaxed">
              Signed in as <strong>{authEmail}</strong>. The administrator account was provisioned separately in Supabase Auth; this wizard will link it to the church and assign the first church-wide Super Admin role.
            </p>
          </div>

          {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</div>}

          {step === 0 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Church profile</h2>
                <p className="mt-1 text-sm text-slate-500">These details identify your church throughout SCMS.</p>
              </div>
              {renderInput('Church name', 'churchName', { required: true })}
              <div className="grid gap-4 sm:grid-cols-2">
                {renderInput('Country', 'country', { required: true })}
                <label className="block text-sm font-semibold text-slate-700">
                  Base currency *
                  <select className={fieldClass} value={form.baseCurrencyCode} onChange={event => update('baseCurrencyCode', event.target.value)} disabled={loadingCurrencies}>
                    {currencies.map(currency => <option key={currency.code} value={currency.code}>{currency.code} — {currency.name}</option>)}
                  </select>
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {renderInput('Church contact email', 'churchEmail', { type: 'email', placeholder: 'Optional' })}
                {renderInput('Church phone', 'churchPhone', { placeholder: 'Optional' })}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {renderInput('Address', 'churchAddress', { placeholder: 'Optional' })}
                {renderInput('City / town', 'churchCity', { placeholder: 'Optional' })}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Main branch</h2>
                <p className="mt-1 text-sm text-slate-500">SCMS starts with one main branch and can support additional branches later.</p>
              </div>
              {renderInput('Main branch name', 'branchName', { required: true })}
              <div className="max-w-sm">
                {renderInput('Branch code', 'branchCode', { required: true, placeholder: 'MAIN' })}
              </div>
              <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-500">
                The church address, city, phone and contact email will also be used as the initial main branch contact details. You can refine branch details later.
              </p>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">First administrator</h2>
                <p className="mt-1 text-sm text-slate-500">Confirm the person details associated with the signed-in Auth account.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {renderInput('First name', 'adminFirstName', { required: true })}
                {renderInput('Last name', 'adminLastName', { required: true })}
              </div>
              <label className="block text-sm font-semibold text-slate-700">
                Supabase Auth email
                <input className={`${fieldClass} bg-slate-50 text-slate-500`} value={authEmail} readOnly />
              </label>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-extrabold text-slate-900">Review before initialization</h3>
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  <div><dt className="text-xs text-slate-500">Church</dt><dd className="font-semibold">{form.churchName}</dd></div>
                  <div><dt className="text-xs text-slate-500">Main branch</dt><dd className="font-semibold">{form.branchName} ({form.branchCode.toUpperCase()})</dd></div>
                  <div><dt className="text-xs text-slate-500">Country / currency</dt><dd className="font-semibold">{form.country} · {form.baseCurrencyCode}</dd></div>
                  <div><dt className="text-xs text-slate-500">First Super Admin</dt><dd className="font-semibold">{form.adminFirstName} {form.adminLastName}</dd></div>
                </dl>
              </div>
              <p className="text-xs leading-relaxed text-slate-500">
                Completing setup creates the church record, main branch, your linked profile, a church-scoped Super Admin assignment, and the current calendar financial year with twelve monthly periods in one database transaction. This is a one-time initialization.
              </p>
            </div>
          )}

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <button type="button" onClick={() => { setError(null); setStep(current => Math.max(0, current - 1)); }} disabled={step === 0 || submitting} className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40">
              <ArrowLeft size={16} /> Back
            </button>
            <div className="flex items-center gap-2">
              <span className="hidden text-xs text-slate-400 sm:inline">Draft saved in this browser</span>
              {step < steps.length - 1 ? (
                <button type="button" onClick={handleContinue} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700">
                  Continue <ArrowRight size={16} />
                </button>
              ) : (
                <button type="button" onClick={handleSubmit} disabled={submitting || loadingCurrencies} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50">
                  {submitting ? <><Loader2 size={16} className="animate-spin" /> Initializing…</> : <><CheckCircle2 size={16} /> Complete setup</>}
                </button>
              )}
            </div>
          </footer>
        </div>
      </section>
    </main>
  );
};

export default InitialSystemSetupWizard;
