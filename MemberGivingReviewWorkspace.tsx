import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock3, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { getFinanceScopeTransactionOptions, type FinanceOwnershipScope } from './financeConfigurationService';
import { getFinanceGivingSubmissions, reviewMemberGivingSubmission, type MemberGivingSubmission } from './memberGivingService';

interface Props {
  scope: FinanceOwnershipScope;
  canReview: boolean;
}

const amountLabel = (currency: string, amount: number) =>
  `${currency} ${Number(amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const MemberGivingReviewWorkspace: React.FC<Props> = ({ scope, canReview }) => {
  const [submissions, setSubmissions] = useState<MemberGivingSubmission[]>([]);
  const [financialAccounts, setFinancialAccounts] = useState<Array<Record<string, any>>>([]);
  const [chartAccounts, setChartAccounts] = useState<Array<Record<string, any>>>([]);
  const [accountBySubmission, setAccountBySubmission] = useState<Record<string, string>>({});
  const [incomeBySubmission, setIncomeBySubmission] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [queue, options] = await Promise.all([
      getFinanceGivingSubmissions(scope),
      getFinanceScopeTransactionOptions(scope)
    ]);
    if (queue.error) {
      setSubmissions([]);
      setError(queue.error.message);
    } else {
      setSubmissions(queue.data?.submissions || []);
    }
    if (options.error) {
      setFinancialAccounts([]);
      setChartAccounts([]);
      setError(current => current || options.error!.message);
    } else {
      setFinancialAccounts(options.data?.financialAccounts || []);
      setChartAccounts(options.data?.chartAccounts || []);
    }
    setLoading(false);
  }, [scope.type, scope.id]);

  useEffect(() => {
    void reload();
    const handleUpdate = () => { void reload(); };
    window.addEventListener('finance_giving_submissions_updated', handleUpdate);
    return () => window.removeEventListener('finance_giving_submissions_updated', handleUpdate);
  }, [reload]);

  const incomeAccounts = useMemo(
    () => chartAccounts.filter(account => account.is_active && account.account_type === 'income' && !account.is_control_account),
    [chartAccounts]
  );
  const pending = submissions.filter(item => item.status === 'pending_verification');
  const resolved = submissions.filter(item => item.status !== 'pending_verification');

  const decide = async (submission: MemberGivingSubmission, decision: 'verified' | 'rejected') => {
    setError(null);
    setNotice(null);
    if (decision === 'verified' && (!accountBySubmission[submission.id] || !incomeBySubmission[submission.id])) {
      setError('Select a compatible financial account and income account before verifying this submission.');
      return;
    }
    setBusyId(submission.id);
    const result = await reviewMemberGivingSubmission({
      submissionId: submission.id,
      decision,
      reviewNote: reviewNotes[submission.id] || null,
      financialAccountId: decision === 'verified' ? accountBySubmission[submission.id] : null,
      incomeAccountId: decision === 'verified' ? incomeBySubmission[submission.id] : null,
      idempotencyKey: decision === 'verified'
        ? (typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `giving-verify-${Date.now()}-${submission.id}`)
        : null
    });
    if (result.error) {
      setError(result.error.message);
      setBusyId(null);
      return;
    }
    setNotice(decision === 'verified'
      ? `Giving verified and linked to receipt ${result.data?.document_number ? `#${result.data.document_number}` : ''}. The receipt journal remains subject to the normal posting workflow.`
      : 'Giving submission rejected. No accounting receipt was created.');
    await reload();
    window.dispatchEvent(new Event('finance_documents_updated'));
    window.dispatchEvent(new Event('finance_giving_submissions_updated'));
    setBusyId(null);
  };

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black text-slate-900">
            <ShieldCheck size={19} className="text-emerald-700" />
            Member Giving Verification
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Confirm payment references before creating official receipts through the canonical finance workflow.
          </p>
        </div>
        <button type="button" onClick={() => void reload()} disabled={loading}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {!canReview && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Read-only queue. Reviewing submissions requires manage_finances permission for this scope.</p>}

      {loading ? <p className="py-8 text-center text-sm text-slate-500">Loading member giving submissions…</p> : (
        <>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-lg bg-amber-50 px-3 py-2 font-bold text-amber-800">{pending.length} pending verification</span>
            <span className="rounded-lg bg-slate-100 px-3 py-2 font-bold text-slate-600">{resolved.length} recently reviewed</span>
          </div>

          {pending.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
              <CheckCircle2 className="mx-auto mb-2 text-emerald-600" size={24} />
              No member giving submissions are waiting for verification.
            </div>
          ) : pending.map(submission => {
            const accounts = financialAccounts.filter(account =>
              account.is_active && account.currency_code === submission.currency_code);
            return (
              <article key={submission.id} className="space-y-3 rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-black text-slate-900">{submission.member_name || 'Church member'}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {submission.giving_type} · {submission.payment_method.replace('_', ' ')} · {new Date(submission.submitted_at).toLocaleString()}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-slate-700">
                      Reference: {submission.payment_reference || 'Not provided'}
                    </p>
                    {submission.member_note && <p className="mt-1 text-xs text-slate-500">{submission.member_note}</p>}
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-black text-slate-900">{amountLabel(submission.currency_code, submission.amount)}</div>
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[10px] font-black uppercase text-amber-800">
                      <Clock3 size={11} /> Pending
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="text-xs font-bold text-slate-600">
                    Deposit / Cash Account
                    <select value={accountBySubmission[submission.id] || ''}
                      onChange={event => setAccountBySubmission(current => ({ ...current, [submission.id]: event.target.value }))}
                      disabled={!canReview || !accounts.length}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900">
                      <option value="">Select compatible account</option>
                      {accounts.map(account => <option key={account.id} value={account.id}>{account.name} · {account.currency_code}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-bold text-slate-600">
                    Giving Income Account
                    <select value={incomeBySubmission[submission.id] || ''}
                      onChange={event => setIncomeBySubmission(current => ({ ...current, [submission.id]: event.target.value }))}
                      disabled={!canReview || !incomeAccounts.length}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900">
                      <option value="">Select income account</option>
                      {incomeAccounts.map(account => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
                    </select>
                  </label>
                </div>
                <label className="block text-xs font-bold text-slate-600">
                  Review note
                  <textarea value={reviewNotes[submission.id] || ''}
                    onChange={event => setReviewNotes(current => ({ ...current, [submission.id]: event.target.value }))}
                    maxLength={1000} rows={2} disabled={!canReview}
                    placeholder="Record the reference check or reason for rejection"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm font-normal text-slate-900" />
                </label>
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" disabled={!canReview || busyId === submission.id}
                    onClick={() => void decide(submission, 'rejected')}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                    <XCircle size={14} /> Reject
                  </button>
                  <button type="button" disabled={!canReview || busyId === submission.id || !accounts.length || !incomeAccounts.length}
                    onClick={() => void decide(submission, 'verified')}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                    <CheckCircle2 size={14} /> {busyId === submission.id ? 'Saving…' : 'Verify & Create Receipt'}
                  </button>
                </div>
              </article>
            );
          })}

          {resolved.length > 0 && (
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <h3 className="text-xs font-black uppercase tracking-wide text-slate-500">Recently reviewed</h3>
              {resolved.map(item => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <span className="font-semibold text-slate-700">{item.member_name || 'Church member'} · {item.giving_type} · {amountLabel(item.currency_code, item.amount)}</span>
                  <span className={item.status === 'verified' ? 'font-black uppercase text-emerald-700' : 'font-black uppercase text-rose-700'}>{item.status}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
};
