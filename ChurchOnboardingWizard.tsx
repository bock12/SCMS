import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  LogOut,
  Plus,
  Save,
  Trash2,
  Upload
} from 'lucide-react';
import {
  COMMON_TIMEZONES,
  DATE_FORMAT_OPTIONS,
  SETUP_STEPS,
  completeInitialChurchSetup,
  formatSampleDate,
  generateIdempotencyKey,
  isSafeSetupUrl,
  mergeSetupDraft,
  saveInitialSetupDraft,
  uploadChurchBrandingLogo,
  validateSetupStep,
  type CompletedSetupSummary,
  type InitialSetupStatus,
  type SetupDateFormat,
  type SetupDistrictInput,
  type SetupDraftPayload,
  type SetupStepNumber
} from './initialSetupService';

interface ChurchOnboardingWizardProps {
  initialStatus: InitialSetupStatus;
  onSignOut: () => Promise<void> | void;
  onEnterDashboard: (summary: CompletedSetupSummary) => Promise<void> | void;
}

const INPUT_CLASS =
  'w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15';

const LABEL_CLASS = 'block text-sm font-medium text-slate-700 mb-1.5';

function formatSavedTime(iso: string | null): string {
  if (!iso) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const ChurchOnboardingWizard: React.FC<ChurchOnboardingWizardProps> = ({
  initialStatus,
  onSignOut,
  onEnterDashboard
}) => {
  const initialDraft = useMemo(
    () => mergeSetupDraft(initialStatus.draftPayload, initialStatus.adminProfile),
    [initialStatus.draftPayload, initialStatus.adminProfile]
  );

  const [draft, setDraft] = useState<SetupDraftPayload>(initialDraft);
  const [step, setStep] = useState<SetupStepNumber>(initialStatus.currentStep);
  const [customTimezoneMode, setCustomTimezoneMode] = useState<boolean>(
    () => !COMMON_TIMEZONES.includes(initialDraft.system_preferences.timezone)
  );
  const [confirmed, setConfirmed] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    initialStatus.status === 'in_progress' ? initialStatus.updatedAt : null
  );
  const [savingDraft, setSavingDraft] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [enteringDashboard, setEnteringDashboard] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const [completedSummary, setCompletedSummary] = useState<CompletedSetupSummary | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);

  const currentStepMeta = SETUP_STEPS[step - 1] ?? SETUP_STEPS[0];
  const isCompleted = completedSummary !== null;

  const namedDistricts = useMemo(
    () => draft.regional_structure.districts.map((d) => d.name.trim()).filter((n) => n.length > 0),
    [draft.regional_structure.districts]
  );

  const safePreviewLogoUrl = useMemo(() => {
    const trimmed = draft.church_profile.logo_url.trim();
    return trimmed && isSafeSetupUrl(trimmed, true) ? trimmed : '';
  }, [draft.church_profile.logo_url]);

  const mutateDraft = (updater: (prev: SetupDraftPayload) => SetupDraftPayload) => {
    setDraft(updater);
    setIsDirty(true);
    setNotice(null);
    if (errors.length > 0) setErrors([]);
    idempotencyKeyRef.current = null;
  };

  const updateChurch = <K extends keyof SetupDraftPayload['church_profile']>(
    field: K,
    value: SetupDraftPayload['church_profile'][K]
  ) => {
    if (field === 'logo_url') setLogoLoadFailed(false);
    mutateDraft((prev) => ({
      ...prev,
      church_profile: { ...prev.church_profile, [field]: value }
    }));
  };

  const updateAdmin = <K extends keyof SetupDraftPayload['admin_profile']>(
    field: K,
    value: SetupDraftPayload['admin_profile'][K]
  ) => {
    mutateDraft((prev) => ({
      ...prev,
      admin_profile: { ...prev.admin_profile, [field]: value }
    }));
  };

  const updateBranch = <K extends keyof SetupDraftPayload['main_branch']>(
    field: K,
    value: SetupDraftPayload['main_branch'][K]
  ) => {
    mutateDraft((prev) => ({
      ...prev,
      main_branch: { ...prev.main_branch, [field]: value }
    }));
  };

  const updateRegional = <K extends keyof SetupDraftPayload['regional_structure']>(
    field: K,
    value: SetupDraftPayload['regional_structure'][K]
  ) => {
    mutateDraft((prev) => ({
      ...prev,
      regional_structure: { ...prev.regional_structure, [field]: value }
    }));
  };

  const updatePreferences = <K extends keyof SetupDraftPayload['system_preferences']>(
    field: K,
    value: SetupDraftPayload['system_preferences'][K]
  ) => {
    mutateDraft((prev) => ({
      ...prev,
      system_preferences: { ...prev.system_preferences, [field]: value }
    }));
  };

  const handleAddDistrict = () => {
    if (draft.regional_structure.districts.length >= 50) return;
    updateRegional('districts', [
      ...draft.regional_structure.districts,
      { name: '', region: '', description: '' }
    ]);
  };

  const handleUpdateDistrict = (index: number, field: keyof SetupDistrictInput, value: string) => {
    mutateDraft((prev) => {
      const next = prev.regional_structure.districts.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item
      );
      const prevName = prev.regional_structure.districts[index]?.name.trim().toLowerCase() ?? '';
      const selected = prev.regional_structure.main_branch_district_name.trim();
      const updatedSelected =
        field === 'name' && selected && selected.toLowerCase() === prevName ? value.trim() : selected;
      return {
        ...prev,
        regional_structure: {
          ...prev.regional_structure,
          districts: next,
          main_branch_district_name: updatedSelected
        }
      };
    });
  };

  const handleRemoveDistrict = (index: number) => {
    mutateDraft((prev) => {
      const removedName = prev.regional_structure.districts[index]?.name.trim().toLowerCase() ?? '';
      const next = prev.regional_structure.districts.filter((_, idx) => idx !== index);
      const selected = prev.regional_structure.main_branch_district_name.trim();
      return {
        ...prev,
        regional_structure: {
          ...prev.regional_structure,
          districts: next,
          main_branch_district_name:
            selected && selected.toLowerCase() === removedName ? '' : selected
        }
      };
    });
  };

  const handleCopyChurchContacts = () => {
    mutateDraft((prev) => ({
      ...prev,
      main_branch: {
        ...prev.main_branch,
        address: prev.church_profile.address,
        city: prev.church_profile.city,
        phone: prev.church_profile.phone,
        email: prev.church_profile.email
      }
    }));
    setNotice('Copied church address, city, phone, and email to the main branch.');
  };

  const handleLogoFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setErrors([]);
    setNotice(null);
    setUploadingLogo(true);
    try {
      const uploadedUrl = await uploadChurchBrandingLogo(file);
      updateChurch('logo_url', uploadedUrl);
      setLogoLoadFailed(false);
      setNotice('Church logo uploaded.');
    } catch (err: any) {
      setErrors([err?.message || 'Unable to upload the selected logo image.']);
    } finally {
      setUploadingLogo(false);
    }
  };

  const persistDraft = async (targetStep: 1 | 2 | 3 | 4 | 5, showNotice: boolean) => {
    if (isCompleted) return true;
    setSavingDraft(true);
    try {
      const result = await saveInitialSetupDraft(targetStep, draft);
      setLastSavedAt(result.updatedAt);
      setIsDirty(false);
      if (showNotice) {
        setNotice('Draft saved. You can leave and resume setup later from any device.');
      }
      return true;
    } catch (err: any) {
      setErrors([err?.message || 'Unable to save setup draft. Please try again.']);
      return false;
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSaveDraftClick = async () => {
    if (step >= 6) return;
    setErrors([]);
    setNotice(null);
    await persistDraft(step as 1 | 2 | 3 | 4 | 5, true);
  };

  const handleContinue = async () => {
    if (step >= 5) return;
    setNotice(null);
    const stepErrors = validateSetupStep(step as 1 | 2 | 3 | 4, draft, initialStatus.availableCurrencies);
    if (stepErrors.length > 0) {
      setErrors(stepErrors);
      return;
    }
    setErrors([]);
    const nextStep = (step + 1) as 2 | 3 | 4 | 5;
    const saved = await persistDraft(nextStep, false);
    if (saved) {
      setStep(nextStep);
    }
  };

  const handleBack = () => {
    if (step <= 1 || isCompleted) return;
    setErrors([]);
    setNotice(null);
    setStep((step - 1) as SetupStepNumber);
  };

  const handleJumpToStep = (target: SetupStepNumber) => {
    if (isCompleted || target === 6 || target === step) return;
    setErrors([]);
    setNotice(null);
    setStep(target);
  };

  const handleCompleteSetup = async () => {
    if (submitting || isCompleted) return;
    setNotice(null);
    const allErrors = validateSetupStep(5, draft, initialStatus.availableCurrencies);
    if (allErrors.length > 0) {
      setErrors(allErrors);
      return;
    }
    if (!confirmed) {
      setErrors(['Confirm that the reviewed details are accurate before completing setup.']);
      return;
    }

    setErrors([]);
    setSubmitting(true);
    try {
      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current = generateIdempotencyKey();
      }
      const summary = await completeInitialChurchSetup(draft, idempotencyKeyRef.current);
      setCompletedSummary(summary);
      setIsDirty(false);
      setStep(6);
    } catch (err: any) {
      setErrors([
        err?.message ||
          'Setup could not be completed. No partial records were saved; review your entries and try again.'
      ]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnterDashboardClick = async () => {
    if (!completedSummary || enteringDashboard) return;
    setEnteringDashboard(true);
    try {
      await onEnterDashboard(completedSummary);
    } catch (err: any) {
      setErrors([err?.message || 'Unable to load the dashboard. Refresh the page to continue.']);
      setEnteringDashboard(false);
    }
  };

  const handleSignOutClick = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  const adminDisplayName = `${draft.admin_profile.first_name || initialStatus.adminProfile?.firstName || ''} ${
    draft.admin_profile.last_name || initialStatus.adminProfile?.lastName || ''
  }`.trim() || 'Provisioned administrator';
  const adminEmail = initialStatus.adminProfile?.email || '';
  const selectedCurrency = initialStatus.availableCurrencies.find(
    (c) => c.code === draft.system_preferences.base_currency_code
  );
  const savedTimeLabel = formatSavedTime(lastSavedAt);
  const draftStatusText = isCompleted
    ? 'Setup completed and locked'
    : savingDraft
      ? 'Saving draft...'
      : isDirty
        ? 'Unsaved changes'
        : savedTimeLabel
          ? `Draft saved ${savedTimeLabel}`
          : 'Not saved yet';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans flex flex-col">
      <header className="h-16 bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-semibold text-sm flex-shrink-0">
              FC
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">Church setup</p>
            </div>
          </div>

          <p className="text-sm text-slate-600 tabular-nums truncate">
            <span className="font-medium text-slate-900">Step {step} of 6</span>
            <span className="hidden sm:inline"> · {currentStepMeta.title}</span>
          </p>

          <button
            type="button"
            onClick={handleSignOutClick}
            disabled={signingOut || submitting}
            aria-label={signingOut ? 'Signing out' : 'Sign out'}
            className="min-h-[44px] inline-flex items-center gap-2 px-3 rounded-xl text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <LogOut size={16} />
            <span className="hidden sm:inline">{signingOut ? 'Signing out...' : 'Sign out'}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-10">
        {/* Compact mobile step picker */}
        <div className="lg:hidden mb-6 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="mobile-setup-step" className="text-sm font-medium text-slate-700">
              Current section
            </label>
            <span className="text-xs text-slate-500 tabular-nums">{draftStatusText}</span>
          </div>
          <select
            id="mobile-setup-step"
            value={step}
            disabled={isCompleted}
            onChange={(e) => handleJumpToStep(Number(e.target.value) as SetupStepNumber)}
            className={INPUT_CLASS}
          >
            {SETUP_STEPS.map((item) => (
              <option key={item.number} value={item.number} disabled={item.number === 6 && !isCompleted}>
                {item.number}. {item.title}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8 items-start">
          {/* Desktop left step rail */}
          <aside className="hidden lg:block sticky top-24 bg-white border border-slate-200 rounded-2xl p-4">
            <nav aria-label="Onboarding steps" className="space-y-1">
              {SETUP_STEPS.map((item) => {
                const isActive = item.number === step;
                const isDone = isCompleted || item.number < step;
                const isLocked = (item.number === 6 && !isCompleted) || (isCompleted && item.number !== 6);
                return (
                  <button
                    key={item.number}
                    type="button"
                    disabled={isLocked}
                    aria-current={isActive ? 'step' : undefined}
                    onClick={() => handleJumpToStep(item.number)}
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 font-semibold'
                        : isLocked
                          ? 'text-slate-400 cursor-not-allowed'
                          : 'text-slate-700 hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold tabular-nums flex-shrink-0 ${
                        isDone && !isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : isActive
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isDone && !isActive ? <Check size={14} /> : item.number}
                    </span>
                    <span className="text-sm truncate">{item.title}</span>
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-slate-200 mt-5 pt-4">
              <p className="text-xs font-medium text-slate-500">Provisioned administrator</p>
              <p className="text-sm font-medium text-slate-900 mt-1 truncate">{adminDisplayName}</p>
              {adminEmail && <p className="text-xs text-slate-500 mt-0.5 truncate">{adminEmail}</p>}
            </div>

            <div className="border-t border-slate-200 mt-4 pt-4">
              <p className="text-xs text-slate-500 tabular-nums">{draftStatusText}</p>
            </div>
          </aside>

          {/* Main flat single-elevation surface */}
          <main className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 min-w-0">
            <div className="mb-8">
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                {step === 6 ? 'Your church is ready' : currentStepMeta.title}
              </h1>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                {step === 1 &&
                  'Enter the official details for your church and review your administrator profile.'}
                {step === 2 &&
                  'Define the primary campus or headquarters branch that members and leadership connect to first.'}
                {step === 3 &&
                  'Set your country and optionally add initial districts to organize multiple branches.'}
                {step === 4 &&
                  'Choose the default currency, timezone, date format, and opening calendar financial year.'}
                {step === 5 &&
                  'Verify every section below. Confirming initializes your database records and locks initial setup.'}
                {step === 6 &&
                  'Initial configuration has been saved and your Super Admin role is now active.'}
              </p>
            </div>

            {errors.length > 0 && (
              <div
                role="alert"
                className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-800 flex items-start gap-3"
              >
                <AlertCircle size={18} className="text-rose-600 flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  {errors.length === 1 ? (
                    <p>{errors[0]}</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1">
                      {errors.map((err, idx) => (
                        <li key={idx}>{err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {notice && errors.length === 0 && (
              <div
                role="status"
                className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2.5"
              >
                <CheckCircle2 size={16} className="text-emerald-600 flex-shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            {/* Step 1: Church profile */}
            {step === 1 && (
              <div className="space-y-8">
                <section aria-labelledby="setup-logo-heading">
                  <h2 id="setup-logo-heading" className="text-sm font-semibold text-slate-900 mb-3">
                    Church logo
                  </h2>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="w-16 h-16 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden flex-shrink-0">
                      {safePreviewLogoUrl && !logoLoadFailed ? (
                        <img
                          src={safePreviewLogoUrl}
                          alt="Church logo preview"
                          referrerPolicy="no-referrer"
                          onError={() => setLogoLoadFailed(true)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Building2 size={24} className="text-slate-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleLogoFileChange}
                          className="hidden"
                          aria-label="Upload church logo"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={uploadingLogo}
                          className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {uploadingLogo ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                          {uploadingLogo ? 'Uploading...' : 'Upload logo'}
                        </button>
                        {draft.church_profile.logo_url.trim() && (
                          <button
                            type="button"
                            onClick={() => updateChurch('logo_url', '')}
                            className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl text-sm font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        Optional. PNG, JPG, or WebP up to 2 MB, or paste a direct HTTPS image URL below.
                      </p>
                    </div>
                  </div>
                  <div className="mt-4">
                    <label htmlFor="church-logo-url" className={LABEL_CLASS}>
                      Logo image URL (optional)
                    </label>
                    <input
                      id="church-logo-url"
                      type="url"
                      value={draft.church_profile.logo_url}
                      onChange={(e) => updateChurch('logo_url', e.target.value)}
                      placeholder="https://example.org/logo.png"
                      className={INPUT_CLASS}
                    />
                  </div>
                </section>

                <div className="border-t border-slate-200 pt-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="sm:col-span-2">
                    <label htmlFor="church-name" className={LABEL_CLASS}>
                      Church name <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="church-name"
                      type="text"
                      required
                      maxLength={160}
                      value={draft.church_profile.church_name}
                      onChange={(e) => updateChurch('church_name', e.target.value)}
                      placeholder="Enter your official church name"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="church-subtitle" className={LABEL_CLASS}>
                      Subtitle or tagline
                    </label>
                    <input
                      id="church-subtitle"
                      type="text"
                      maxLength={160}
                      value={draft.church_profile.subtitle}
                      onChange={(e) => updateChurch('subtitle', e.target.value)}
                      placeholder="Optional"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="church-pastor" className={LABEL_CLASS}>
                      Senior pastor
                    </label>
                    <input
                      id="church-pastor"
                      type="text"
                      maxLength={120}
                      value={draft.church_profile.senior_pastor_name}
                      onChange={(e) => updateChurch('senior_pastor_name', e.target.value)}
                      placeholder="Optional"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="church-email" className={LABEL_CLASS}>
                      Official church email <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="church-email"
                      type="email"
                      required
                      maxLength={160}
                      value={draft.church_profile.email}
                      onChange={(e) => updateChurch('email', e.target.value)}
                      placeholder="office@yourchurch.org"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="church-phone" className={LABEL_CLASS}>
                      Phone number
                    </label>
                    <input
                      id="church-phone"
                      type="tel"
                      maxLength={40}
                      value={draft.church_profile.phone}
                      onChange={(e) => updateChurch('phone', e.target.value)}
                      placeholder="+232 ..."
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="church-address" className={LABEL_CLASS}>
                      Street address
                    </label>
                    <input
                      id="church-address"
                      type="text"
                      maxLength={300}
                      value={draft.church_profile.address}
                      onChange={(e) => updateChurch('address', e.target.value)}
                      placeholder="Street and neighborhood"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="church-city" className={LABEL_CLASS}>
                      City
                    </label>
                    <input
                      id="church-city"
                      type="text"
                      maxLength={120}
                      value={draft.church_profile.city}
                      onChange={(e) => updateChurch('city', e.target.value)}
                      placeholder="City or town"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="church-website" className={LABEL_CLASS}>
                      Website URL
                    </label>
                    <input
                      id="church-website"
                      type="url"
                      maxLength={500}
                      value={draft.church_profile.website_url}
                      onChange={(e) => updateChurch('website_url', e.target.value)}
                      placeholder="https://yourchurch.org"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="church-mission" className={LABEL_CLASS}>
                      Mission statement
                    </label>
                    <textarea
                      id="church-mission"
                      rows={3}
                      maxLength={1000}
                      value={draft.church_profile.mission}
                      onChange={(e) => updateChurch('mission', e.target.value)}
                      placeholder="Brief statement of the church's mission (optional)"
                      className={`${INPUT_CLASS} resize-y`}
                    />
                  </div>
                </div>

                <section aria-labelledby="setup-admin-heading" className="border-t border-slate-200 pt-8">
                  <h2 id="setup-admin-heading" className="text-base font-semibold text-slate-900">
                    Provisioned administrator
                  </h2>
                  <p className="text-sm text-slate-600 mt-1 mb-5">
                    You may confirm your display name and phone number. Your verified sign-in email stays locked to your Supabase Authentication account.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label htmlFor="admin-first-name" className={LABEL_CLASS}>
                        First name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="admin-first-name"
                        type="text"
                        required
                        maxLength={120}
                        value={draft.admin_profile.first_name}
                        onChange={(e) => updateAdmin('first_name', e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label htmlFor="admin-last-name" className={LABEL_CLASS}>
                        Last name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="admin-last-name"
                        type="text"
                        required
                        maxLength={120}
                        value={draft.admin_profile.last_name}
                        onChange={(e) => updateAdmin('last_name', e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label htmlFor="admin-email-readonly" className={LABEL_CLASS}>
                        Verified sign-in email
                      </label>
                      <input
                        id="admin-email-readonly"
                        type="email"
                        value={adminEmail}
                        readOnly
                        disabled
                        className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600 cursor-not-allowed"
                      />
                    </div>
                    <div>
                      <label htmlFor="admin-phone" className={LABEL_CLASS}>
                        Phone number
                      </label>
                      <input
                        id="admin-phone"
                        type="tel"
                        maxLength={40}
                        value={draft.admin_profile.phone}
                        onChange={(e) => updateAdmin('phone', e.target.value)}
                        placeholder="Optional"
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* Step 2: Main branch */}
            {step === 2 && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-600">
                    Your administrator profile will be linked to this branch once setup completes.
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyChurchContacts}
                    className="min-h-[44px] inline-flex items-center gap-2 px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <Copy size={15} />
                    Copy church contact details
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="branch-name" className={LABEL_CLASS}>
                      Branch name <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="branch-name"
                      type="text"
                      required
                      maxLength={160}
                      value={draft.main_branch.name}
                      onChange={(e) => updateBranch('name', e.target.value)}
                      placeholder="e.g. Central Sanctuary"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="branch-code" className={LABEL_CLASS}>
                      Branch code <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="branch-code"
                      type="text"
                      required
                      maxLength={20}
                      value={draft.main_branch.code}
                      onChange={(e) =>
                        updateBranch('code', e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                      }
                      placeholder="MAIN"
                      className={`${INPUT_CLASS} font-mono`}
                    />
                    <p className="text-xs text-slate-500 mt-1">
                      2–20 uppercase letters, numbers, hyphens, or underscores.
                    </p>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="branch-address" className={LABEL_CLASS}>
                      Street address
                    </label>
                    <input
                      id="branch-address"
                      type="text"
                      maxLength={300}
                      value={draft.main_branch.address}
                      onChange={(e) => updateBranch('address', e.target.value)}
                      placeholder="Street and neighborhood"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="branch-city" className={LABEL_CLASS}>
                      City
                    </label>
                    <input
                      id="branch-city"
                      type="text"
                      maxLength={120}
                      value={draft.main_branch.city}
                      onChange={(e) => updateBranch('city', e.target.value)}
                      placeholder="City or town"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="branch-region" className={LABEL_CLASS}>
                      State or region
                    </label>
                    <input
                      id="branch-region"
                      type="text"
                      maxLength={120}
                      value={draft.main_branch.state_or_region}
                      onChange={(e) => updateBranch('state_or_region', e.target.value)}
                      placeholder="Optional"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="branch-phone" className={LABEL_CLASS}>
                      Branch phone
                    </label>
                    <input
                      id="branch-phone"
                      type="tel"
                      maxLength={40}
                      value={draft.main_branch.phone}
                      onChange={(e) => updateBranch('phone', e.target.value)}
                      placeholder="Optional"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="branch-email" className={LABEL_CLASS}>
                      Branch email
                    </label>
                    <input
                      id="branch-email"
                      type="email"
                      maxLength={160}
                      value={draft.main_branch.email}
                      onChange={(e) => updateBranch('email', e.target.value)}
                      placeholder="Optional"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Step 3: Regional structure */}
            {step === 3 && (
              <div className="space-y-8">
                <div className="max-w-md">
                  <label htmlFor="regional-country" className={LABEL_CLASS}>
                    Country <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="regional-country"
                    type="text"
                    required
                    maxLength={120}
                    value={draft.regional_structure.country}
                    onChange={(e) => updateRegional('country', e.target.value)}
                    placeholder="e.g. Sierra Leone"
                    className={INPUT_CLASS}
                  />
                </div>

                <section aria-labelledby="setup-districts-heading" className="border-t border-slate-200 pt-8">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                      <h2 id="setup-districts-heading" className="text-base font-semibold text-slate-900">
                        Districts (optional)
                      </h2>
                      <p className="text-sm text-slate-600 mt-0.5">
                        Add districts now if your church groups branches by region, or add them later from the admin console.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddDistrict}
                      disabled={draft.regional_structure.districts.length >= 50}
                      className="min-h-[44px] inline-flex items-center gap-2 px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Plus size={16} />
                      Add district
                    </button>
                  </div>

                  {draft.regional_structure.districts.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4 border-t border-b border-slate-100">
                      No districts added yet. You can continue with a single-branch church structure.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
                      {draft.regional_structure.districts.map((district, index) => (
                        <div key={index} className="py-5 space-y-4">
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-sm font-medium text-slate-700 tabular-nums">
                              District {index + 1}
                            </p>
                            <button
                              type="button"
                              onClick={() => handleRemoveDistrict(index)}
                              className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                            >
                              <Trash2 size={14} />
                              Remove
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label htmlFor={`district-name-${index}`} className={LABEL_CLASS}>
                                District name <span className="text-rose-600">*</span>
                              </label>
                              <input
                                id={`district-name-${index}`}
                                type="text"
                                maxLength={120}
                                value={district.name}
                                onChange={(e) => handleUpdateDistrict(index, 'name', e.target.value)}
                                placeholder="e.g. Western Area"
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label htmlFor={`district-region-${index}`} className={LABEL_CLASS}>
                                Region or zone
                              </label>
                              <input
                                id={`district-region-${index}`}
                                type="text"
                                maxLength={120}
                                value={district.region}
                                onChange={(e) => handleUpdateDistrict(index, 'region', e.target.value)}
                                placeholder="Optional"
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label htmlFor={`district-desc-${index}`} className={LABEL_CLASS}>
                                Description
                              </label>
                              <input
                                id={`district-desc-${index}`}
                                type="text"
                                maxLength={500}
                                value={district.description}
                                onChange={(e) => handleUpdateDistrict(index, 'description', e.target.value)}
                                placeholder="Optional"
                                className={INPUT_CLASS}
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {namedDistricts.length > 0 && (
                    <div className="mt-6 max-w-md">
                      <label htmlFor="main-branch-district" className={LABEL_CLASS}>
                        Assign main branch to a district (optional)
                      </label>
                      <select
                        id="main-branch-district"
                        value={draft.regional_structure.main_branch_district_name}
                        onChange={(e) => updateRegional('main_branch_district_name', e.target.value)}
                        className={INPUT_CLASS}
                      >
                        <option value="">Not assigned</option>
                        {namedDistricts.map((name, idx) => (
                          <option key={`${name}-${idx}`} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </section>

                <div className="border-t border-slate-200 pt-8">
                  <label htmlFor="structure-notes" className={LABEL_CLASS}>
                    Other structure notes (optional)
                  </label>
                  <textarea
                    id="structure-notes"
                    rows={3}
                    maxLength={1000}
                    value={draft.regional_structure.structure_notes}
                    onChange={(e) => updateRegional('structure_notes', e.target.value)}
                    placeholder="Optional notes about zones, circuits, dioceses, or reporting lines"
                    className={`${INPUT_CLASS} resize-y`}
                  />
                </div>
              </div>
            )}

            {/* Step 4: System preferences */}
            {step === 4 && (
              <div className="space-y-6 max-w-2xl">
                <div>
                  <label htmlFor="pref-currency" className={LABEL_CLASS}>
                    Base currency <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="pref-currency"
                    value={draft.system_preferences.base_currency_code}
                    onChange={(e) => updatePreferences('base_currency_code', e.target.value)}
                    className={INPUT_CLASS}
                  >
                    {initialStatus.availableCurrencies.map((currency) => (
                      <option key={currency.code} value={currency.code}>
                        {currency.code} — {currency.name} ({currency.symbol})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="pref-timezone-select" className={LABEL_CLASS}>
                    Timezone <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="pref-timezone-select"
                    value={customTimezoneMode ? '__custom__' : draft.system_preferences.timezone}
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setCustomTimezoneMode(true);
                      } else {
                        setCustomTimezoneMode(false);
                        updatePreferences('timezone', e.target.value);
                      }
                    }}
                    className={INPUT_CLASS}
                  >
                    {COMMON_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                    <option value="__custom__">Other (enter IANA timezone)</option>
                  </select>
                  {customTimezoneMode && (
                    <div className="mt-3">
                      <label htmlFor="pref-timezone-custom" className="sr-only">
                        Custom IANA timezone
                      </label>
                      <input
                        id="pref-timezone-custom"
                        type="text"
                        maxLength={80}
                        value={draft.system_preferences.timezone}
                        onChange={(e) => updatePreferences('timezone', e.target.value)}
                        placeholder="e.g. Africa/Dakar"
                        className={INPUT_CLASS}
                      />
                    </div>
                  )}
                </div>

                <div>
                  <span className={LABEL_CLASS}>
                    Date format <span className="text-rose-600">*</span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" role="radiogroup" aria-label="Date format">
                    {DATE_FORMAT_OPTIONS.map((option) => {
                      const active = draft.system_preferences.date_format === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => updatePreferences('date_format', option.value as SetupDateFormat)}
                          className={`min-h-[52px] rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="block text-sm font-medium tabular-nums">{option.label}</span>
                          <span className="block text-xs text-slate-500 mt-0.5 tabular-nums">
                            {formatSampleDate(option.value)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="max-w-xs">
                  <label htmlFor="pref-financial-year" className={LABEL_CLASS}>
                    Opening financial year <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="pref-financial-year"
                    type="number"
                    min={2000}
                    max={2100}
                    step={1}
                    value={draft.system_preferences.financial_year}
                    onChange={(e) => updatePreferences('financial_year', Number(e.target.value))}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                    Creates the calendar financial year (1 January – 31 December) with 12 open monthly periods.
                  </p>
                </div>
              </div>
            )}

            {/* Step 5: Review */}
            {step === 5 && (
              <div className="divide-y divide-slate-200">
                <section className="pb-6">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-base font-semibold text-slate-900">Church profile and administrator</h2>
                    <button
                      type="button"
                      onClick={() => handleJumpToStep(1)}
                      className="text-sm font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 mt-4 text-sm">
                    <div>
                      <dt className="text-slate-500">Church name</dt>
                      <dd className="text-slate-900 font-medium mt-0.5">{draft.church_profile.church_name.trim() || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Subtitle</dt>
                      <dd className="text-slate-900 mt-0.5">{draft.church_profile.subtitle.trim() || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Senior pastor</dt>
                      <dd className="text-slate-900 mt-0.5">{draft.church_profile.senior_pastor_name.trim() || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Official email</dt>
                      <dd className="text-slate-900 mt-0.5 break-all">{draft.church_profile.email.trim() || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Phone</dt>
                      <dd className="text-slate-900 mt-0.5">{draft.church_profile.phone.trim() || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Address</dt>
                      <dd className="text-slate-900 mt-0.5">
                        {[draft.church_profile.address.trim(), draft.church_profile.city.trim()].filter(Boolean).join(', ') || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Administrator</dt>
                      <dd className="text-slate-900 font-medium mt-0.5">{adminDisplayName}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Verified sign-in email</dt>
                      <dd className="text-slate-900 mt-0.5 break-all">{adminEmail || '—'}</dd>
                    </div>
                  </dl>
                </section>

                <section className="py-6">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-base font-semibold text-slate-900">Main branch</h2>
                    <button
                      type="button"
                      onClick={() => handleJumpToStep(2)}
                      className="text-sm font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 mt-4 text-sm">
                    <div>
                      <dt className="text-slate-500">Branch name</dt>
                      <dd className="text-slate-900 font-medium mt-0.5">{draft.main_branch.name.trim() || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Branch code</dt>
                      <dd className="text-slate-900 font-mono mt-0.5">{draft.main_branch.code.trim() || 'MAIN'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Location</dt>
                      <dd className="text-slate-900 mt-0.5">
                        {[
                          draft.main_branch.address.trim(),
                          draft.main_branch.city.trim(),
                          draft.main_branch.state_or_region.trim()
                        ]
                          .filter(Boolean)
                          .join(', ') || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Contact</dt>
                      <dd className="text-slate-900 mt-0.5 break-all">
                        {[draft.main_branch.phone.trim(), draft.main_branch.email.trim()].filter(Boolean).join(' · ') || '—'}
                      </dd>
                    </div>
                  </dl>
                </section>

                <section className="py-6">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-base font-semibold text-slate-900">Regional structure</h2>
                    <button
                      type="button"
                      onClick={() => handleJumpToStep(3)}
                      className="text-sm font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 mt-4 text-sm">
                    <div>
                      <dt className="text-slate-500">Country</dt>
                      <dd className="text-slate-900 font-medium mt-0.5">{draft.regional_structure.country.trim() || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Districts</dt>
                      <dd className="text-slate-900 mt-0.5">
                        {namedDistricts.length > 0 ? namedDistricts.join(', ') : 'None (single-branch start)'}
                      </dd>
                    </div>
                    {draft.regional_structure.main_branch_district_name.trim() && (
                      <div>
                        <dt className="text-slate-500">Main branch district</dt>
                        <dd className="text-slate-900 mt-0.5">
                          {draft.regional_structure.main_branch_district_name.trim()}
                        </dd>
                      </div>
                    )}
                    {draft.regional_structure.structure_notes.trim() && (
                      <div className="sm:col-span-2">
                        <dt className="text-slate-500">Structure notes</dt>
                        <dd className="text-slate-900 mt-0.5 whitespace-pre-line">
                          {draft.regional_structure.structure_notes.trim()}
                        </dd>
                      </div>
                    )}
                  </dl>
                </section>

                <section className="py-6">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-base font-semibold text-slate-900">System preferences</h2>
                    <button
                      type="button"
                      onClick={() => handleJumpToStep(4)}
                      className="text-sm font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 mt-4 text-sm">
                    <div>
                      <dt className="text-slate-500">Base currency</dt>
                      <dd className="text-slate-900 font-medium mt-0.5">
                        {selectedCurrency
                          ? `${selectedCurrency.code} — ${selectedCurrency.name}`
                          : draft.system_preferences.base_currency_code}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Timezone</dt>
                      <dd className="text-slate-900 mt-0.5">{draft.system_preferences.timezone}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Date format</dt>
                      <dd className="text-slate-900 mt-0.5 tabular-nums">
                        {draft.system_preferences.date_format} ({formatSampleDate(draft.system_preferences.date_format)})
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Financial year</dt>
                      <dd className="text-slate-900 mt-0.5 tabular-nums">
                        {draft.system_preferences.financial_year} (12 open monthly periods)
                      </dd>
                    </div>
                  </dl>
                </section>

                <div className="pt-6">
                  <label htmlFor="confirm-setup-checkbox" className="flex items-start gap-3 cursor-pointer">
                    <input
                      id="confirm-setup-checkbox"
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => {
                        setConfirmed(e.target.checked);
                        if (errors.length > 0) setErrors([]);
                      }}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                    />
                    <span className="text-sm text-slate-700 leading-relaxed">
                      I confirm these details are accurate and understand that completing setup records the initial church configuration, activates my church-wide Super Admin role, and permanently locks this onboarding workflow.
                    </span>
                  </label>
                </div>
              </div>
            )}

            {/* Step 6: Completion */}
            {step === 6 && completedSummary && (
              <div className="space-y-8">
                <div className="flex items-center gap-3 text-emerald-700">
                  <CheckCircle2 size={24} className="flex-shrink-0" />
                  <p className="text-sm font-medium">
                    {completedSummary.alreadyCompleted
                      ? 'Initial setup was already recorded for this submission.'
                      : 'All database records were initialized in a single transaction and logged.'}
                  </p>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 border-t border-slate-200 pt-6 text-sm">
                  <div>
                    <dt className="text-slate-500">Church</dt>
                    <dd className="text-slate-900 font-medium mt-0.5">{completedSummary.churchName}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Main branch</dt>
                    <dd className="text-slate-900 font-medium mt-0.5">
                      {completedSummary.mainBranchName}{' '}
                      <span className="font-mono text-slate-500">({completedSummary.mainBranchCode})</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Active districts</dt>
                    <dd className="text-slate-900 mt-0.5 tabular-nums">{completedSummary.districtCount}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Base currency</dt>
                    <dd className="text-slate-900 mt-0.5">{completedSummary.baseCurrencyCode}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Timezone and date format</dt>
                    <dd className="text-slate-900 mt-0.5 tabular-nums">
                      {completedSummary.timezone} · {completedSummary.dateFormat}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Financial year</dt>
                    <dd className="text-slate-900 mt-0.5 tabular-nums">
                      {completedSummary.financialYear} ({completedSummary.financialPeriodCount} open monthly periods)
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Assigned role</dt>
                    <dd className="text-slate-900 font-medium mt-0.5">Super Admin (church-wide)</dd>
                  </div>
                </dl>

                <section className="border-t border-slate-200 pt-6">
                  <h2 className="text-base font-semibold text-slate-900">Recommended next steps</h2>
                  <ul className="mt-3 space-y-2 text-sm text-slate-600 list-disc pl-5">
                    <li>Review and configure your chart of accounts in the Finance workspace.</li>
                    <li>Create church funds and designated giving accounts before recording entries.</li>
                    <li>Set approval policies and thresholds for documents, requisitions, and transfers.</li>
                  </ul>
                </section>

                <div className="border-t border-slate-200 pt-6 flex justify-end">
                  <button
                    type="button"
                    onClick={handleEnterDashboardClick}
                    disabled={enteringDashboard}
                    className="min-h-[44px] inline-flex items-center gap-2 px-6 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {enteringDashboard ? <Loader2 size={16} className="animate-spin" /> : null}
                    {enteringDashboard ? 'Opening dashboard...' : 'Enter SCMS Dashboard'}
                    {!enteringDashboard && <ArrowRight size={16} />}
                  </button>
                </div>
              </div>
            )}

            {/* Footer actions (steps 1-5) */}
            {step <= 5 && (
              <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  {step > 1 && (
                    <button
                      type="button"
                      onClick={handleBack}
                      disabled={savingDraft || submitting}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <ArrowLeft size={16} />
                      Back
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleSaveDraftClick}
                    disabled={savingDraft || submitting}
                    className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {savingDraft ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                    {savingDraft ? 'Saving...' : 'Save draft'}
                  </button>

                  {step < 5 ? (
                    <button
                      type="button"
                      onClick={handleContinue}
                      disabled={savingDraft || uploadingLogo}
                      className="min-h-[44px] inline-flex items-center gap-2 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                    >
                      Continue
                      <ArrowRight size={16} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleCompleteSetup}
                      disabled={submitting || savingDraft || !confirmed}
                      className="min-h-[44px] inline-flex items-center gap-2 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {submitting ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                      {submitting ? 'Completing setup...' : 'Complete setup'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
