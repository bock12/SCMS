import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { getFinanceTransferReconciliation, type FinanceTransferReconciliation, type FinanceTransferReconciliationRow } from './financeTransferReconciliationService';
import type { FinanceOwnershipScope } from './financeConfigurationService';

interface FinanceTransferReconciliationWorkspaceProps {
  scope: FinanceOwnershipScope;
}

const statusLabel: Record<FinanceTransferReconciliationRow['reconciliation_status'], string> = {
  rejected: 'Rejected',
  not_posted: 'Not posted',
  not_required: 'Not required',
  counterpart_outside_scope: 'Counterpart outside scope',
  matched: 'Matched',
  mismatch: 'Mismatch'
};

const statusClass: Record<FinanceTransferReconciliationRow['reconciliation_status'], string> = {
  rejected: 'bg-rose-50 text-rose-700',
  not_posted: 'bg-amber-50 text-amber-700',
  not_required: 'bg-slate-100 text-slate-600',
  counterpart_outside_scope: 'bg-indigo-50 text-indigo-700',
  matched: 'bg-emerald-50 text-emerald-700',
  mismatch: 'bg-rose-100 text-rose-800'
};

const formatAmount = (amount: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(amount || 0));

export const FinanceTransferReconciliationWorkspace: React.FC<FinanceTransferReconciliationWorkspaceProps> = ({ scope }) => {
  const [reconciliation, setReconciliation] = useState<FinanceTransferReconciliation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await getFinanceTransferReconciliation(scope);
    if (result.error) {
      setError(result.error.message);
      setReconciliation(null);
    } else {
      setReconciliation(result.data);
    }
    setLoading(false);
  }, [scope.type, scope.id]);

  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    const refresh = () => { void reload(); };
    window.addEventListener('finance_transfers_updated', refresh);
    window.addEventListener('finance_documents_updated', refresh);
    return () => {
      window.removeEventListener('finance_transfers_updated', refresh);
      window.removeEventListener('finance_documents_updated', refresh);
    };
  }, [reload]);

  const transfers = reconciliation?.transfers || [];
  const summaries = reconciliation?.clearing_summary || [];

  return (
    <section aria-label="Transfer reconciliation" className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-black text-slate-900">Transfer reconciliation</h3>
          <p className="mt-1 text-xs text-slate-500">Compare posted branch journals and review inter-branch clearing balances. Reconciliation is read-only.</p>
        </div>
        <button type="button" onClick={() => void reload()} disabled={loading}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 disabled:opacity-50">
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle size={16} />{error}</div>}
      {loading ? <p className="text-sm text-slate-500">Loading reconciliation…</p> : !error && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Transfers in scope</p>
              <p className="mt-1 text-2xl font-black text-slate-900">{transfers.length}</p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">Matched</p>
              <p className="mt-1 text-2xl font-black text-emerald-800">{transfers.filter(row => row.reconciliation_status === 'matched').length}</p>
            </div>
            <div className="rounded-xl bg-rose-50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-rose-700">Mismatches</p>
              <p className="mt-1 text-2xl font-black text-rose-800">{transfers.filter(row => row.reconciliation_status === 'mismatch').length}</p>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-black uppercase tracking-wide text-slate-600">Inter-branch clearing summary</h4>
            {summaries.length === 0 ? <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">No posted inter-branch clearing balances are available in this scope.</p> :
              <div className="grid gap-3 md:grid-cols-2">
                {summaries.map(summary => (
                  <article key={summary.base_currency_code} className="rounded-xl border border-slate-200 p-3">
                    <p className="font-black text-slate-900">{summary.base_currency_code}</p>
                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                      <dt className="text-slate-500">Due from branches</dt><dd className="text-right font-bold">{formatAmount(summary.due_from_balance, summary.base_currency_code)}</dd>
                      <dt className="text-slate-500">Due to branches</dt><dd className="text-right font-bold">{formatAmount(summary.due_to_balance, summary.base_currency_code)}</dd>
                      <dt className="text-slate-500">Matched elimination</dt><dd className="text-right font-bold text-emerald-700">{formatAmount(summary.elimination_amount, summary.base_currency_code)}</dd>
                      <dt className="text-slate-500">Remaining due from</dt><dd className="text-right font-bold">{formatAmount(summary.remaining_due_from, summary.base_currency_code)}</dd>
                      <dt className="text-slate-500">Remaining due to</dt><dd className="text-right font-bold">{formatAmount(summary.remaining_due_to, summary.base_currency_code)}</dd>
                    </dl>
                  </article>
                ))}
              </div>}
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-black uppercase tracking-wide text-slate-600">Journal matching</h4>
            {transfers.length === 0 ? <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">No transfers are available for reconciliation.</p> :
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr><th className="px-3 py-3">Transfer</th><th className="px-3 py-3">Branches</th><th className="px-3 py-3">Amount</th><th className="px-3 py-3">Sending journal</th><th className="px-3 py-3">Receiving journal</th><th className="px-3 py-3">Reconciliation</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transfers.map(row => (
                      <tr key={row.transfer_id}>
                        <td className="px-3 py-3"><span className="font-bold text-slate-900">#{row.transfer_number}</span><p className="mt-1 text-slate-500">{row.transaction_date}</p></td>
                        <td className="px-3 py-3"><span>{row.source_branch_name}</span><p className="my-0.5 text-slate-400">to</p><span>{row.destination_branch_name}</span></td>
                        <td className="px-3 py-3 font-bold">{formatAmount(row.amount, row.currency_code)}</td>
                        <td className="px-3 py-3">{row.source_entry_number ? `JE #${row.source_entry_number}` : '—'}<p className="mt-1 text-slate-500">{row.source_journal_status || 'No journal'}</p></td>
                        <td className="px-3 py-3">{row.destination_entry_number ? `JE #${row.destination_entry_number}` : '—'}<p className="mt-1 text-slate-500">{row.destination_journal_status || 'No journal'}</p></td>
                        <td className="px-3 py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${statusClass[row.reconciliation_status]}`}>{statusLabel[row.reconciliation_status]}</span>{row.reconciliation_status === 'matched' && <p className="mt-1 flex items-center gap-1 text-emerald-700"><CheckCircle2 size={12} />{formatAmount(row.elimination_base_amount, row.base_currency_code)} eliminated</p>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>}
          </div>
        </>
      )}
    </section>
  );
};
