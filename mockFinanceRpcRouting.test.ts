import { beforeEach, describe, expect, test } from 'bun:test';

const values = new Map<string, string>();
const memoryStorage = {
  getItem(key: string) { return values.get(key) ?? null; },
  setItem(key: string, value: string) { values.set(key, String(value)); },
  removeItem(key: string) { values.delete(key); },
  clear() { values.clear(); },
  key(index: number) { return [...values.keys()][index] ?? null; },
  get length() { return values.size; }
};

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: memoryStorage
});

const { supabase } = await import('./supabaseClient');

beforeEach(() => {
  memoryStorage.clear();
});

describe('supabaseClient mock finance RPC routing', () => {

  test('fails closed for transaction creation through the public mock client when finance setup is missing', async () => {
    const signIn = await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });
    expect(signIn.error).toBeNull();

    const branches = await supabase.from('church_branches').select('id').limit(1);
    const branchId = branches.data?.[0]?.id ?? 'branch-main';

    const result = await supabase.rpc('create_financial_document_transaction_idempotent', {
      p_document_type: 'receipt',
      p_transaction_date: '2026-12-04',
      p_branch_id: branchId,
      p_profile_id: null,
      p_party_name: 'Unconfigured receipt',
      p_amount: 100,
      p_currency_code: 'SLL',
      p_payment_method: 'cash',
      p_financial_account_id: 'missing-cash-account',
      p_category_account_id: 'missing-income-account',
      p_fund_id: null,
      p_external_reference: null,
      p_description: 'Must not be recorded without accounting setup',
      p_exchange_rate_to_base: 1,
      p_idempotency_key: '00000000-0000-4000-8000-000000000099'
    });

    expect(result.data).toBeNull();
    expect(result.error).not.toBeNull();
    expect(result.error?.message).not.toContain('Mock RPC function not implemented');
  });

  test('routes requisition and event-budget RPCs to mockFinanceRpc instead of failing as unimplemented', async () => {
    const signIn = await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });
    expect(signIn.error).toBeNull();

    const branches = await supabase.from('church_branches').select('id').limit(1);
    const branchId = branches.data?.[0]?.id ?? 'branch-main';

    const routedRpcs: Array<[string, Record<string, unknown>]> = [
      ['get_requisition_approval_configuration', { p_branch_id: branchId }],
      ['save_requisition_approval_policy', { p_branch_id: branchId }],
      ['get_department_requisitions', { p_branch_id: branchId }],
      ['get_department_requisition_submission_options', { p_branch_id: branchId }],
      ['submit_department_requisition', { p_branch_id: branchId }],
      ['decide_department_requisition_approval', {}],
      ['create_department_requisition_payment', {}],
      ['get_department_requisition_payment_summary', { p_branch_id: branchId }],
      ['get_event_budget_submission_options', { p_event_id: 'missing-event' }],
      ['get_my_event_budgets', {}],
      ['submit_event_budget_for_approval', {}],
      ['decide_event_budget_approval', {}],
      ['create_event_budget_payment', {}],
      ['get_event_budgets', { p_branch_id: branchId }],
      ['get_finance_scope_event_budgets', { p_scope_type: 'branch', p_scope_id: branchId }],
      ['get_payment_channel_configuration', { p_scope_type: 'branch', p_scope_id: branchId }],
      ['save_payment_channel', { p_scope_type: 'branch', p_scope_id: branchId, p_channel: {} }],
      ['set_payment_channel_status', { p_channel_id: 'missing-channel', p_is_active: false }],
      ['delete_payment_channel', { p_channel_id: 'missing-channel' }],
      ['get_member_giving_channels', { p_branch_id: branchId }],
      ['submit_member_giving', {}],
      ['get_my_giving_submissions', {}],
      ['get_finance_giving_submissions', { p_scope_type: 'branch', p_scope_id: branchId }],
      ['review_member_giving_submission', {}],
      ['create_financial_document_transaction_idempotent', {}],
      ['create_finance_scope_document_transaction', { p_scope_type: 'branch', p_scope_id: branchId }],
      ['decide_financial_document_approval', {}],
      ['post_finance_journal_entry', {}],
      ['get_finance_scope_documents', { p_scope_type: 'branch', p_scope_id: branchId }],
      ['get_finance_scope_journals', { p_scope_type: 'branch', p_scope_id: branchId }]
    ];

    for (const [fnName, args] of routedRpcs) {
      const result = await supabase.rpc(fnName, args);
      if (result.error) {
        expect(result.error.message).not.toContain('Mock RPC function not implemented');
      }
    }

    const summary = await supabase.rpc('get_department_requisition_payment_summary', { p_branch_id: branchId });
    expect(summary.error).toBeNull();
    expect(Array.isArray(summary.data)).toBe(true);

    const givingChannels = await supabase.rpc('get_member_giving_channels', { p_branch_id: branchId });
    expect(givingChannels.error).toBeNull();
    expect(Array.isArray(givingChannels.data?.channels)).toBe(true);

    const scopedBudgets = await supabase.rpc('get_finance_scope_event_budgets', {
      p_scope_type: 'church',
      p_scope_id: null
    });
    expect(scopedBudgets.error).toBeNull();
    expect(Array.isArray(scopedBudgets.data?.budgets)).toBe(true);
  });
});
