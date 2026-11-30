import { describe, expect, test } from 'bun:test';
import { buildPostedFinanceReport } from './financeReportService';
import type { FinanceJournal, FinanceJournalLedger } from './financeJournalService';

function journal(overrides: Partial<FinanceJournal> = {}): FinanceJournal {
  return {
    id: 'posted-receipt', entry_number: 1, period_id: 'period-1', branch_id: 'branch-1',
    entry_date: '2026-11-15', description: 'Tithe receipt', reference: 'R-1',
    currency_code: 'SLE', exchange_rate_to_base: 1, base_currency_code: 'SLE',
    status: 'posted', source_type: 'financial_document', source_id: 'doc-1',
    source_document_status: 'approved', posted_at: '2026-11-15T10:00:00Z',
    total_debits: 100, total_credits: 100, base_total_debits: 100, base_total_credits: 100,
    can_post: false,
    lines: [
      { id: 'cash', line_number: 1, account_id: 'cash', account_code: '1000', account_name: 'Cash', account_type: 'asset', normal_balance: 'debit', fund_id: null, branch_id: 'branch-1', profile_id: null, description: null, debit_amount: 100, credit_amount: 0, base_debit_amount: 100, base_credit_amount: 0 },
      { id: 'income', line_number: 2, account_id: 'income', account_code: '4000', account_name: 'Tithe Income', account_type: 'income', normal_balance: 'credit', fund_id: 'fund-1', branch_id: 'branch-1', profile_id: null, description: null, debit_amount: 0, credit_amount: 100, base_debit_amount: 0, base_credit_amount: 100 }
    ],
    ...overrides
  };
}

const ledger = (...journals: FinanceJournal[]): FinanceJournalLedger => ({
  actor_profile_id: 'finance-user', journals, account_balances: []
});

describe('canonical dashboard giving metric', () => {
  test('counts posted income only for the selected reporting period', () => {
    const report = buildPostedFinanceReport(ledger(
      journal(),
      journal({ id: 'draft', status: 'draft', entry_date: '2026-11-16' }),
      journal({ id: 'last-month', entry_date: '2026-10-31' }),
      journal({
        id: 'posted-payment',
        entry_date: '2026-11-17',
        lines: [
          { id: 'expense', line_number: 1, account_id: 'expense', account_code: '6000', account_name: 'Utilities', account_type: 'expense', normal_balance: 'debit', fund_id: null, branch_id: 'branch-1', profile_id: null, description: null, debit_amount: 20, credit_amount: 0, base_debit_amount: 20, base_credit_amount: 0 },
          { id: 'cash-out', line_number: 2, account_id: 'cash', account_code: '1000', account_name: 'Cash', account_type: 'asset', normal_balance: 'debit', fund_id: null, branch_id: 'branch-1', profile_id: null, description: null, debit_amount: 0, credit_amount: 20, base_debit_amount: 0, base_credit_amount: 20 }
        ]
      })
    ), 'month', new Date('2026-11-18T12:00:00Z'));

    expect(report.currency_summaries.reduce((sum, item) => sum + item.revenue, 0)).toBe(100);
  });
});
