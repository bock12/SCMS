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


  test('creates receipt and payment through the public client without touching legacy financial records', async () => {
    const signIn = await supabase.auth.signInWithPassword({
      email: 'admin@faithconnect.church',
      password: 'password123'
    });
    expect(signIn.error).toBeNull();

    const branches = await supabase.from('church_branches').select('id,district_id').limit(1);
    const branch = branches.data?.[0];
    expect(branch?.id).toBeTruthy();
    const branchId = branch!.id;

    const legacyBefore = await supabase.from('financial_records').select('*');
    expect(legacyBefore.error).toBeNull();

    // Seed only the isolated, test-owned canonical finance store. The public
    // client continues to resolve identity and permissions from mock roles.
    memoryStorage.setItem('scms_mock_finance_v2', JSON.stringify({
      profiles: [],
      permissions: [],
      branches: [],
      districts: [],
      ministries: [],
      requisitions: [],
      requisitionItems: [],
      currencies: ['SLL'],
      baseCurrencyCode: 'SLL',
      financialAccounts: [{
        id: 'test-cash-account',
        branch_id: branchId,
        district_id: branch!.district_id ?? null,
        name: 'Test Cash',
        account_type: 'cash',
        currency_code: 'SLL',
        is_active: true,
        chart_account_id: 'test-cash-chart'
      }],
      chartAccounts: [
        { id: 'test-cash-chart', code: '1010', name: 'Cash', account_type: 'asset', is_active: true },
        { id: 'test-income-chart', code: '4000', name: 'Offering Income', account_type: 'income', is_active: true },
        { id: 'test-expense-chart', code: '5000', name: 'Utilities Expense', account_type: 'expense', is_active: true }
      ],
      funds: [],
      paymentChannels: [],
      givingSubmissions: [],
      givingRecords: [],
      periods: [{
        id: 'test-period',
        financial_year_id: 'test-year',
        name: '2026',
        start_date: '2026-01-01',
        end_date: '2026-12-31',
        status: 'open',
        year_status: 'open'
      }],
      financialYears: [{
        id: 'test-year',
        year_number: 2026,
        start_date: '2026-01-01',
        end_date: '2026-12-31',
        status: 'open'
      }],
      approvalPolicyBands: [{
        id: 'test-band',
        policy_id: 'test-policy',
        min_amount_base: 0,
        max_amount_base: null
      }],
      approvalPolicySteps: [{
        id: 'test-step',
        band_id: 'test-band',
        step_number: 1,
        required_permission_key: 'approve_finances',
        required_approvals: 1,
        prohibit_submitter_approval: true
      }],
      approvalPolicies: [{
        id: 'test-policy',
        name: 'Test branch policy',
        transaction_type: 'financial_document',
        branch_id: branchId,
        district_id: branch!.district_id ?? null,
        version: 1,
        effective_from: '2026-01-01',
        is_active: true
      }],
      events: [],
      budgets: [],
      budgetLines: [],
      documents: [],
      transfers: [],
      branchClearingAccounts: [],
      journals: [],
      journalLines: [],
      approvalRequests: [],
      approvalSteps: [],
      approvalDecisions: [],
      nextId: 1
    }));

    const seededConfiguration = await supabase.rpc('get_finance_configuration', { p_branch_id: branchId });
    expect(seededConfiguration.error).toBeNull();
    expect(seededConfiguration.data?.currencies).toContain('SLL');

    const receiptArgs = {
      p_document_type: 'receipt',
      p_transaction_date: '2026-12-05',
      p_branch_id: branchId,
      p_profile_id: null,
      p_party_name: 'Sunday Congregation',
      p_amount: 450,
      p_currency_code: 'SLL',
      p_payment_method: 'cash',
      p_financial_account_id: 'test-cash-account',
      p_category_account_id: 'test-income-chart',
      p_fund_id: null,
      p_external_reference: 'TEST-RECEIPT-001',
      p_description: 'Sunday tithes and offerings',
      p_exchange_rate_to_base: 1,
      p_idempotency_key: '00000000-0000-4000-8000-000000000101'
    };
    const receipt = await supabase.rpc('create_financial_document_transaction_idempotent', receiptArgs);
    expect(receipt.error).toBeNull();
    expect(receipt.data?.status).toBe('approved');
    expect(receipt.data?.approval_request_id).toBeNull();

    const receiptReplay = await supabase.rpc('create_financial_document_transaction_idempotent', receiptArgs);
    expect(receiptReplay.error).toBeNull();
    expect(receiptReplay.data?.document_id).toBe(receipt.data?.document_id);

    const paymentArgs = {
      ...receiptArgs,
      p_document_type: 'payment',
      p_party_name: 'Utility Provider',
      p_amount: 125,
      p_category_account_id: 'test-expense-chart',
      p_external_reference: 'TEST-PAYMENT-001',
      p_description: 'Electricity bill',
      p_idempotency_key: '00000000-0000-4000-8000-000000000102'
    };
    const payment = await supabase.rpc('create_financial_document_transaction_idempotent', paymentArgs);
    expect(payment.error).toBeNull();
    expect(payment.data?.status).toBe('pending_approval');
    expect(payment.data?.approval_request_id).toBeTruthy();

    const paymentReplay = await supabase.rpc('create_financial_document_transaction_idempotent', paymentArgs);
    expect(paymentReplay.error).toBeNull();
    expect(paymentReplay.data?.document_id).toBe(payment.data?.document_id);

    const canonical = JSON.parse(memoryStorage.getItem('scms_mock_finance_v2') || '{}');
    expect(canonical.documents).toHaveLength(2);
    expect(canonical.journals).toHaveLength(2);
    expect(canonical.journalLines).toHaveLength(4);
    expect(canonical.approvalRequests).toHaveLength(1);
    for (const journal of canonical.journals) {
      const lines = canonical.journalLines.filter((line: any) => line.journal_entry_id === journal.id);
      const debits = lines.reduce((total: number, line: any) => total + Number(line.debit_amount || 0), 0);
      const credits = lines.reduce((total: number, line: any) => total + Number(line.credit_amount || 0), 0);
      expect(debits).toBe(credits);
    }

    const legacyAfter = await supabase.from('financial_records').select('*');
    expect(legacyAfter.error).toBeNull();
    expect(legacyAfter.data).toEqual(legacyBefore.data);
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
