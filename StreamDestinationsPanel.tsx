import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Edit,
  KeyRound,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Square,
  Trash2,
  X
} from 'lucide-react';
import type {
  Stream,
  StreamCredentialBackend,
  StreamDestination,
  StreamDestinationProvider,
  StreamDestinationStatus
} from './types';
import {
  DESTINATION_PROVIDER_META,
  STREAMS_UPDATED_EVENT,
  deleteStreamDestination,
  listStreamDestinations,
  rotateStreamDestinationCredential,
  saveStreamDestination,
  setStreamDestinationStatus,
  validateDestinationIngestEndpoint,
  validateMaskedHintInput,
  validateSecretReferenceInput
} from './liveBroadcastService';

interface StreamDestinationsPanelProps {
  stream: Stream;
  canManageDestinations: boolean;
  compact?: boolean;
}

const STATUS_DISPLAY: Record<
  StreamDestinationStatus,
  { label: string; dotClass: string; textClass: string }
> = {
  live: { label: 'Live', dotClass: 'bg-rose-600 animate-pulse', textClass: 'text-rose-700' },
  ready: { label: 'Ready', dotClass: 'bg-emerald-600', textClass: 'text-emerald-700' },
  idle: { label: 'Idle', dotClass: 'bg-slate-400', textClass: 'text-slate-600' },
  error: { label: 'Error', dotClass: 'bg-amber-600', textClass: 'text-amber-800' },
  stopped: { label: 'Stopped', dotClass: 'bg-slate-500', textClass: 'text-slate-700' }
};

const BACKEND_LABELS: Record<StreamCredentialBackend, string> = {
  edge_secret: 'Supabase Edge Secret',
  vault: 'Supabase Vault',
  livekit_ingress: 'LiveKit Ingress'
};

export const StreamDestinationsPanel: React.FC<StreamDestinationsPanelProps> = ({
  stream,
  canManageDestinations,
  compact = false
}) => {
  const [destinations, setDestinations] = useState<StreamDestination[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Add/Edit form state
  const [showForm, setShowForm] = useState(false);
  const [editingDest, setEditingDest] = useState<StreamDestination | null>(null);
  const [formProvider, setFormProvider] = useState<StreamDestinationProvider>('youtube');
  const [formName, setFormName] = useState('');
  const [formIngestEndpoint, setFormIngestEndpoint] = useState('');
  const [formPlaybackUrl, setFormPlaybackUrl] = useState('');
  const [formExternalId, setFormExternalId] = useState('');
  const [formIsPrimary, setFormIsPrimary] = useState(false);
  const [formBackend, setFormBackend] = useState<StreamCredentialBackend>('edge_secret');
  const [formSecretRef, setFormSecretRef] = useState('');
  const [formMaskedHint, setFormMaskedHint] = useState('');

  // Rotation form state
  const [rotatingDest, setRotatingDest] = useState<StreamDestination | null>(null);
  const [rotateBackend, setRotateBackend] = useState<StreamCredentialBackend>('edge_secret');
  const [rotateSecretRef, setRotateSecretRef] = useState('');
  const [rotateMaskedHint, setRotateMaskedHint] = useState('');
  const [rotatingSaving, setRotatingSaving] = useState(false);

  // Inline health error reporter & delete confirmation
  const [errorPromptId, setErrorPromptId] = useState<string | null>(null);
  const [errorDraft, setErrorDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadDestinations = async () => {
    setLoading(true);
    try {
      const rows = await listStreamDestinations(stream.id);
      setDestinations(rows);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load broadcast destinations.');
      setDestinations([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDestinations();
    const handleSync = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (!detail?.streamId || detail.streamId === stream.id) {
        void loadDestinations();
      }
    };
    window.addEventListener(STREAMS_UPDATED_EVENT, handleSync);
    return () => window.removeEventListener(STREAMS_UPDATED_EVENT, handleSync);
  }, [stream.id]);

  const providerMeta = DESTINATION_PROVIDER_META[formProvider];
  const ingestValidation = validateDestinationIngestEndpoint(formProvider, formIngestEndpoint);
  const secretValidation = validateSecretReferenceInput(formBackend, formSecretRef);
  const hintValidation = validateMaskedHintInput(formMaskedHint);

  const rotateSecretValidation = validateSecretReferenceInput(rotateBackend, rotateSecretRef, {
    required: true
  });
  const rotateHintValidation = validateMaskedHintInput(rotateMaskedHint);

  const openCreateForm = (presetProvider: StreamDestinationProvider = 'youtube') => {
    const meta = DESTINATION_PROVIDER_META[presetProvider];
    setEditingDest(null);
    setFormProvider(presetProvider);
    setFormName(
      presetProvider === 'obs_whip'
        ? 'OBS Sanctuary WHIP Feed'
        : presetProvider === 'obs_rtmp'
          ? 'OBS Backup RTMP Feed'
          : presetProvider === 'youtube'
            ? 'YouTube Live Primary'
            : presetProvider === 'cms_livekit'
              ? 'Sanctuary Interactive Stage'
              : 'Custom RTMP CDN'
    );
    setFormIngestEndpoint('');
    setFormPlaybackUrl(presetProvider === 'youtube' ? stream.stream_url || stream.embed_url || '' : '');
    setFormExternalId('');
    setFormIsPrimary(destinations.length === 0);
    setFormBackend(meta.defaultBackend);
    setFormSecretRef('');
    setFormMaskedHint('');
    setRotatingDest(null);
    setErrorMsg(null);
    setShowForm(true);
  };

  const openEditForm = (dest: StreamDestination) => {
    setEditingDest(dest);
    setFormProvider(dest.provider);
    setFormName(dest.destination_name);
    setFormIngestEndpoint(dest.ingest_endpoint || '');
    setFormPlaybackUrl(dest.playback_url || '');
    setFormExternalId(dest.external_stream_id || '');
    setFormIsPrimary(Boolean(dest.is_primary));
    setFormBackend(dest.credential_backend || DESTINATION_PROVIDER_META[dest.provider].defaultBackend);
    setFormSecretRef('');
    setFormMaskedHint(dest.masked_key_hint || '');
    setRotatingDest(null);
    setErrorMsg(null);
    setShowForm(true);
  };

  const handleProviderChange = (nextProvider: StreamDestinationProvider) => {
    setFormProvider(nextProvider);
    if (!editingDest) {
      setFormBackend(DESTINATION_PROVIDER_META[nextProvider].defaultBackend);
    }
  };

  const handleSaveDestination = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);

    if (!formName.trim()) {
      setErrorMsg('Destination name is required.');
      return;
    }
    if (!ingestValidation.valid) {
      setErrorMsg(ingestValidation.error || 'Invalid ingest endpoint URL.');
      return;
    }
    if (!secretValidation.valid) {
      setErrorMsg(secretValidation.error || 'Invalid server-side secret reference.');
      return;
    }
    if (!hintValidation.valid) {
      setErrorMsg(hintValidation.error || 'Invalid masked key hint.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveStreamDestination({
        id: editingDest?.id || null,
        stream_id: stream.id,
        provider: formProvider,
        destination_name: formName.trim(),
        playback_url: formPlaybackUrl.trim() || null,
        ingest_endpoint: formIngestEndpoint.trim() || null,
        external_stream_id: formExternalId.trim() || null,
        is_primary: formIsPrimary,
        credential_backend: formBackend,
        secret_reference: formSecretRef.trim() || null,
        masked_key_hint: formMaskedHint.trim() || null
      });
      setShowForm(false);
      setEditingDest(null);
      setNotice(
        editingDest
          ? `Updated destination "${saved.destination_name}".`
          : `Added destination "${saved.destination_name}".`
      );
      await loadDestinations();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save destination configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (
    dest: StreamDestination,
    nextStatus: StreamDestinationStatus,
    errDetail?: string | null
  ) => {
    setBusyId(dest.id);
    setErrorMsg(null);
    setNotice(null);
    try {
      const updated = await setStreamDestinationStatus(dest.id, nextStatus, errDetail);
      setDestinations(prev => prev.map(item => (item.id === dest.id ? updated : item)));
      setErrorPromptId(null);
      setErrorDraft('');
      setNotice(
        nextStatus === 'error'
          ? `Recorded health failure for "${dest.destination_name}". Other destinations and YouTube embed remain independent.`
          : `"${dest.destination_name}" marked ${STATUS_DISPLAY[nextStatus].label}.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to update destination status.');
    } finally {
      setBusyId(null);
    }
  };

  const openRotateModal = (dest: StreamDestination) => {
    setShowForm(false);
    setRotatingDest(dest);
    setRotateBackend(dest.credential_backend || DESTINATION_PROVIDER_META[dest.provider].defaultBackend);
    setRotateSecretRef('');
    setRotateMaskedHint('');
    setErrorMsg(null);
    setNotice(null);
  };

  const handleRotateCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rotatingDest) return;
    setErrorMsg(null);
    setNotice(null);

    if (!rotateSecretValidation.valid || !rotateSecretValidation.normalized) {
      setErrorMsg(rotateSecretValidation.error || 'Enter a valid new server-side secret reference.');
      return;
    }
    if (!rotateHintValidation.valid) {
      setErrorMsg(rotateHintValidation.error || 'Invalid masked key hint.');
      return;
    }

    setRotatingSaving(true);
    try {
      const updated = await rotateStreamDestinationCredential({
        destination_id: rotatingDest.id,
        credential_backend: rotateBackend,
        secret_reference: rotateSecretValidation.normalized,
        masked_key_hint: rotateMaskedHint.trim() || null
      });
      setDestinations(prev => prev.map(item => (item.id === updated.id ? updated : item)));
      setRotatingDest(null);
      setNotice(`Rotated credential reference for "${updated.destination_name}". Previous active key reference was revoked.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Credential rotation failed.');
    } finally {
      setRotatingSaving(false);
    }
  };

  const handleDeleteDestination = async (dest: StreamDestination) => {
    setBusyId(dest.id);
    setErrorMsg(null);
    setNotice(null);
    try {
      await deleteStreamDestination(dest.id, stream.id);
      setConfirmDeleteId(null);
      setDestinations(prev => prev.filter(item => item.id !== dest.id));
      setNotice(`Removed destination "${dest.destination_name}".`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to remove destination.');
    } finally {
      setBusyId(null);
    }
  };

  const copyValue = async (key: string, value: string, label: string) => {
    if (typeof window === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setNotice(`Copied ${label}.`);
      setTimeout(() => {
        setCopiedKey(prev => (prev === key ? null : prev));
      }, 2000);
    } catch {
      setErrorMsg('Clipboard access is unavailable in this browser context.');
    }
  };

  return (
    <section className={`bg-white rounded-2xl ${compact ? '' : 'sm:rounded-3xl'} border border-slate-200 p-4 sm:p-6 space-y-4 min-w-0`}>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm sm:text-base font-black text-slate-900">
              Independent Destinations &amp; OBS Studio Ingress
            </h3>
            <span className="text-[11px] font-bold text-slate-500 tabular-nums">
              {destinations.length} configured
            </span>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Route to YouTube Live, OBS Studio (WHIP / RTMP), or LiveKit independently. A destination error never disrupts YouTube Embed playback or other active feeds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadDestinations()}
            disabled={loading}
            className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin text-indigo-600' : ''} />
            <span>Refresh</span>
          </button>
          {canManageDestinations && (
            <button
              type="button"
              onClick={() => openCreateForm('youtube')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} />
              <span>Add Destination</span>
            </button>
          )}
        </div>
      </div>

      {!canManageDestinations && (
        <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600 flex items-start gap-2">
          <ShieldCheck size={15} className="text-slate-500 shrink-0 mt-0.5" />
          <span>
            Read-only view: creating, activating, or rotating destination credentials requires the{' '}
            <span className="font-bold text-slate-800">manage_stream_destinations</span> permission.
          </span>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            <span className="break-words">{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="p-1 text-emerald-700 cursor-pointer shrink-0">
            <X size={14} />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={15} className="text-rose-600 shrink-0" />
            <span className="break-words">{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="p-1 text-rose-700 cursor-pointer shrink-0">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Credential Rotation Drawer/Form */}
      {rotatingDest && canManageDestinations && (
        <form
          onSubmit={handleRotateCredential}
          className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black text-slate-900">
                Rotate Credential Reference · {rotatingDest.destination_name}
              </h4>
              <p className="text-[11px] text-slate-600">
                Revokes the previous active secret reference and links a new server-side reference. Raw stream keys are never stored in browser or database columns.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRotatingDest(null)}
              aria-label="Close rotation form"
              className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-white text-slate-500 flex items-center justify-center cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="rotate-cred-backend" className="font-bold text-slate-700 block mb-1">
                Credential Backend
              </label>
              <select
                id="rotate-cred-backend"
                value={rotateBackend}
                onChange={e => setRotateBackend(e.target.value as StreamCredentialBackend)}
                className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-semibold focus:border-indigo-500 focus:outline-none"
              >
                <option value="edge_secret">Supabase Edge Secret</option>
                <option value="vault">Supabase Vault</option>
                <option value="livekit_ingress">LiveKit Ingress</option>
              </select>
            </div>

            <div>
              <label htmlFor="rotate-secret-ref" className="font-bold text-slate-700 block mb-1">
                New Secret Reference *
              </label>
              <input
                id="rotate-secret-ref"
                type="text"
                required
                value={rotateSecretRef}
                onChange={e => setRotateSecretRef(e.target.value)}
                placeholder={
                  rotateBackend === 'edge_secret'
                    ? 'edge_secret:YOUTUBE_KEY_V2'
                    : rotateBackend === 'vault'
                      ? 'vault:youtube_main_v2'
                      : 'livekit_ingress:lk_ing_v2'
                }
                className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="rotate-masked-hint" className="font-bold text-slate-700 block mb-1">
                Masked Preview Hint
              </label>
              <input
                id="rotate-masked-hint"
                type="text"
                value={rotateMaskedHint}
                onChange={e => setRotateMaskedHint(e.target.value)}
                placeholder="e.g. ••••4c9e"
                className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {rotateSecretRef.trim() && !rotateSecretValidation.valid && (
            <p className="text-[11px] font-semibold text-rose-700">{rotateSecretValidation.error}</p>
          )}
          {rotateMaskedHint.trim() && !rotateHintValidation.valid && (
            <p className="text-[11px] font-semibold text-rose-700">{rotateHintValidation.error}</p>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setRotatingDest(null)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={rotatingSaving || !rotateSecretValidation.valid || !rotateHintValidation.valid}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {rotatingSaving ? 'Rotating…' : 'Confirm Credential Rotation'}
            </button>
          </div>
        </form>
      )}

      {/* Add / Edit Destination Form */}
      {showForm && canManageDestinations && (
        <form
          onSubmit={handleSaveDestination}
          className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3.5 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-black text-slate-900">
              {editingDest ? `Edit ${editingDest.destination_name}` : 'Configure Broadcast Destination'}
            </h4>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingDest(null);
              }}
              aria-label="Close destination form"
              className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-white text-slate-500 flex items-center justify-center cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="dest-provider-select" className="font-bold text-slate-700 block mb-1">
                Destination Provider *
              </label>
              <select
                id="dest-provider-select"
                value={formProvider}
                onChange={e => handleProviderChange(e.target.value as StreamDestinationProvider)}
                className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-semibold focus:border-indigo-500 focus:outline-none"
              >
                <option value="youtube">YouTube Live</option>
                <option value="obs_whip">OBS Studio (WHIP / WebRTC)</option>
                <option value="obs_rtmp">OBS Studio (RTMP / RTMPS)</option>
                <option value="cms_livekit">CMS LiveKit Stage</option>
                <option value="custom_rtmp">Custom RTMP / CDN</option>
              </select>
            </div>

            <div>
              <label htmlFor="dest-name-input" className="font-bold text-slate-700 block mb-1">
                Destination Name *
              </label>
              <input
                id="dest-name-input"
                type="text"
                required
                value={formName}
                onChange={e => setFormName(e.target.value)}
                placeholder="e.g. YouTube Main Channel or OBS Sanctuary"
                className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-semibold focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl border border-slate-200 bg-white text-[11px] text-slate-600 leading-relaxed">
            <span className="font-bold text-slate-800">{providerMeta.label} Setup: </span>
            {providerMeta.guidance}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="dest-ingest-input" className="font-bold text-slate-700 block mb-1">
                {providerMeta.endpointLabel}
              </label>
              <input
                id="dest-ingest-input"
                type="text"
                value={formIngestEndpoint}
                onChange={e => setFormIngestEndpoint(e.target.value)}
                placeholder={providerMeta.endpointPlaceholder}
                className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:border-indigo-500 focus:outline-none"
              />
              {formIngestEndpoint.trim() && !ingestValidation.valid && (
                <p className="mt-1 text-[11px] font-semibold text-rose-700">{ingestValidation.error}</p>
              )}
            </div>

            <div>
              <label htmlFor="dest-playback-input" className="font-bold text-slate-700 block mb-1">
                Public Playback URL (Optional)
              </label>
              <input
                id="dest-playback-input"
                type="url"
                value={formPlaybackUrl}
                onChange={e => setFormPlaybackUrl(e.target.value)}
                placeholder={providerMeta.playbackPlaceholder}
                className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="dest-backend-select" className="font-bold text-slate-700 block mb-1">
                Secret Storage Backend
              </label>
              <select
                id="dest-backend-select"
                value={formBackend}
                onChange={e => setFormBackend(e.target.value as StreamCredentialBackend)}
                className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-semibold focus:border-indigo-500 focus:outline-none"
              >
                <option value="edge_secret">Supabase Edge Secret</option>
                <option value="vault">Supabase Vault</option>
                <option value="livekit_ingress">LiveKit Ingress</option>
              </select>
            </div>

            <div>
              <label htmlFor="dest-secret-ref-input" className="font-bold text-slate-700 block mb-1">
                {editingDest ? 'New Secret Reference (Optional)' : 'Server Secret Reference (Optional)'}
              </label>
              <input
                id="dest-secret-ref-input"
                type="text"
                value={formSecretRef}
                onChange={e => setFormSecretRef(e.target.value)}
                placeholder={providerMeta.secretExample}
                className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:border-indigo-500 focus:outline-none"
              />
              {formSecretRef.trim() && !secretValidation.valid && (
                <p className="mt-1 text-[11px] font-semibold text-rose-700">{secretValidation.error}</p>
              )}
            </div>

            <div>
              <label htmlFor="dest-masked-hint-input" className="font-bold text-slate-700 block mb-1">
                Masked Key Preview
              </label>
              <input
                id="dest-masked-hint-input"
                type="text"
                value={formMaskedHint}
                onChange={e => setFormMaskedHint(e.target.value)}
                placeholder="e.g. ••••8a2c"
                className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:border-indigo-500 focus:outline-none"
              />
              {formMaskedHint.trim() && !hintValidation.valid && (
                <p className="mt-1 text-[11px] font-semibold text-rose-700">{hintValidation.error}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label htmlFor="dest-external-id-input" className="font-bold text-slate-700 block mb-1">
                External Broadcast / Ingress ID (Optional)
              </label>
              <input
                id="dest-external-id-input"
                type="text"
                value={formExternalId}
                onChange={e => setFormExternalId(e.target.value)}
                placeholder="e.g. yt_bc_12345 or lk_ing_sanctuary"
                className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <label className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={formIsPrimary}
                onChange={e => setFormIsPrimary(e.target.checked)}
                className="w-4 h-4 text-indigo-600 rounded border-slate-300"
              />
              <span className="font-bold text-slate-700">Set as Primary Output Destination</span>
            </label>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingDest(null);
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !ingestValidation.valid || !secretValidation.valid || !hintValidation.valid}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving…' : editingDest ? 'Update Destination' : 'Save Destination'}
            </button>
          </div>
        </form>
      )}

      {/* Destinations List */}
      {loading ? (
        <div className="py-6 text-center text-xs text-slate-400">
          Loading broadcast destinations…
        </div>
      ) : destinations.length === 0 ? (
        <div className="p-5 rounded-2xl border border-dashed border-slate-300 text-center space-y-3">
          <p className="text-xs font-bold text-slate-800">
            No independent destinations configured yet
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Add YouTube Live or OBS Studio (WHIP / RTMP) destinations to track encoder health and rotate protected credentials separately from passive member embeds.
          </p>
          {canManageDestinations && (
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => openCreateForm('youtube')}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
              >
                + YouTube Live
              </button>
              <button
                type="button"
                onClick={() => openCreateForm('obs_whip')}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
              >
                + OBS Studio (WHIP)
              </button>
              <button
                type="button"
                onClick={() => openCreateForm('obs_rtmp')}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
              >
                + OBS Studio (RTMP)
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {destinations.map(dest => {
            const statusMeta = STATUS_DISPLAY[dest.status] || STATUS_DISPLAY.idle;
            const meta = DESTINATION_PROVIDER_META[dest.provider];
            const isBusy = busyId === dest.id;

            return (
              <div
                key={dest.id}
                className="p-3.5 sm:p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-3 min-w-0"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                        <span className={`w-2 h-2 rounded-full ${statusMeta.dotClass}`} />
                        <span className={statusMeta.textClass}>{statusMeta.label}</span>
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-xs font-semibold text-slate-600">
                        {meta?.label || dest.provider}
                      </span>
                      {dest.is_primary && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-xs font-bold text-indigo-700">Primary</span>
                        </>
                      )}
                    </div>
                    <h4 className="text-sm font-black text-slate-900 break-words">
                      {dest.destination_name}
                    </h4>
                  </div>

                  {canManageDestinations && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {dest.status !== 'live' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(dest, 'live')}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Radio size={12} />
                          <span>Activate</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(dest, 'stopped')}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Square size={11} />
                          <span>Stop</span>
                        </button>
                      )}

                      {dest.status === 'error' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(dest, 'ready')}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw size={12} />
                          <span>Reset Ready</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setErrorPromptId(errorPromptId === dest.id ? null : dest.id);
                            setErrorDraft(dest.last_error || '');
                          }}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          Report Error
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openRotateModal(dest)}
                        title="Rotate Credential Reference"
                        className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <KeyRound size={12} />
                        <span>Rotate Key</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditForm(dest)}
                        aria-label={`Edit ${dest.destination_name}`}
                        className="min-w-[36px] min-h-[36px] p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                      >
                        <Edit size={13} />
                      </button>

                      {confirmDeleteId === dest.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteDestination(dest)}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(dest.id)}
                          aria-label={`Remove ${dest.destination_name}`}
                          className="min-w-[36px] min-h-[36px] p-2 rounded-xl border border-slate-200 bg-white hover:text-rose-600 hover:border-rose-200 text-slate-500 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {dest.last_error && (
                  <div className="p-2.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-start gap-2">
                    <AlertCircle size={14} className="text-amber-700 shrink-0 mt-0.5" />
                    <span className="break-words">{dest.last_error}</span>
                  </div>
                )}

                {errorPromptId === dest.id && canManageDestinations && (
                  <div className="p-3 rounded-xl border border-amber-200 bg-white space-y-2 text-xs">
                    <label htmlFor={`dest-err-${dest.id}`} className="font-bold text-slate-700 block">
                      Record Destination Health Error (isolated to this destination)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        id={`dest-err-${dest.id}`}
                        type="text"
                        value={errorDraft}
                        onChange={e => setErrorDraft(e.target.value)}
                        placeholder="e.g. YouTube RTMP handshake timeout"
                        className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:border-indigo-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(dest, 'error', errorDraft || 'Encoder connection error')}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                      >
                        Mark Error
                      </button>
                      <button
                        type="button"
                        onClick={() => setErrorPromptId(null)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {dest.ingest_endpoint && (
                    <div className="p-2.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">
                          {dest.provider === 'obs_whip' ? 'OBS WHIP URL' : 'Ingest Endpoint'}
                        </span>
                        <span className="font-mono text-[11px] text-slate-800 truncate block">
                          {dest.ingest_endpoint}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyValue(`ingest-${dest.id}`, dest.ingest_endpoint || '', 'ingest endpoint URL')}
                        className="min-w-[34px] min-h-[34px] p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 shrink-0 inline-flex items-center justify-center cursor-pointer"
                        title="Copy ingest endpoint"
                      >
                        {copiedKey === `ingest-${dest.id}` ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                      </button>
                    </div>
                  )}

                  {dest.playback_url && (
                    <div className="p-2.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">Playback URL</span>
                        <span className="font-mono text-[11px] text-slate-800 truncate block">
                          {dest.playback_url}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyValue(`play-${dest.id}`, dest.playback_url || '', 'playback URL')}
                        className="min-w-[34px] min-h-[34px] p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 shrink-0 inline-flex items-center justify-center cursor-pointer"
                        title="Copy playback URL"
                      >
                        {copiedKey === `play-${dest.id}` ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 font-semibold">
                  <span>
                    Credential:{' '}
                    {dest.credential_id ? (
                      <span className="text-slate-700 font-mono">
                        {dest.credential_backend ? BACKEND_LABELS[dest.credential_backend] : 'Protected Ref'}
                        {' · '}
                        {dest.masked_key_hint || '••••ref'}
                        {dest.rotated_from_credential_id ? ' (Rotated)' : ''}
                      </span>
                    ) : (
                      <span className="text-slate-500">Not linked (public/passive only)</span>
                    )}
                  </span>
                  {dest.external_stream_id && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">ID: {dest.external_stream_id}</span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
