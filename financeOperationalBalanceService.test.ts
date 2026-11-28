import { describe, expect, test } from 'bun:test';
import { getFinanceOperationalBalances } from './financeOperationalBalanceService';
import { createEmptyMockFinanceState, createMockFinanceRpc, type MockFinanceState } from './mockFinanceRpc';

describe('financeOperationalBalanceService', () => {
  test('requests operational balances for the selected authorized scope', async () => {
    let rpcName = '';
    let args: Record<string, unknown> = {};
    const client = {
      rpc: async (name: string, rpcArgs: Record<string, unknown>) => {
        rpcName = name;
        args = rpcArgs;
        return {
          data: {
            actor_profile_id: 'profile-a',
            scope_type: 'district',
            scope_id: 'district-a',
            accounts: [{
              financial_account_id: 'financial-account-a',
              chart_account_id: 'chart-account-a',
              branch_id: 'branch-a',
              district_id: 'district-a',
              account_name: 'Main Bank',
              is_active: true,
              operational_account_type: 'bank',
              mapping_count: 2,
              mapping_is_ambiguous: true,
              mapping_warning: 'Multiple operational accounts share this chart account.',
              currency_code: 'SLE',
              provider_name: 'Bank',
              account_reference: null,
              chart_account_code: '1020',
              chart_account_name: 'Bank',
              normal_balance: 'debit',
              base_currency_code: 'SLE',
              debit_total: 1250,
              credit_total: 250,
              balance: 1000
            }]
          },
          error: null
        };
      }
    };

    const result = await getFinanceOperationalBalances(
      { type: 'district', id: 'district-a' }, client
    );

    expect(rpcName).toBe('get_finance_scope_operational_balances');
    expect(args).toEqual({ p_scope_type: 'district', p_scope_id: 'district-a' });
    expect(result.data?.accounts[0]).toMatchObject({
      operational_account_type: 'bank',
      base_currency_code: 'SLE',
      balance: 1000,
      mapping_count: 2,
      mapping_is_ambiguous: true
    });
  });

  test('preserves database authorization errors', async () => {
    const client = {
      rpc: async () => ({
        data: null,
        error: { message: 'Insufficient permission', code: '42501' }
      })
    };
    const result = await getFinanceOperationalBalances(
      { type: 'branch', id: 'branch-a' }, client
    );
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('42501');
  });

  test('computes posted operational account balances and duplicate-mapping warnings via mockFinanceRpc', async () => {
    const state: MockFinanceState = {
      ...createEmptyMockFinanceState(),
      profiles: [{ id: 'officer-1', auth_user_id: 'auth-1', branch_id: 'branch-1', status: 'active' }],
      permissions: [
        { profile_id: 'officer-1', permission: 'view_finances', branch_id: null },
        { profile_id: 'officer-1', permission: 'view_finances', branch_id: 'branch-1' }
      ],
      districts: [{ id: 'district-1', name: 'Western District', status: 'active' }],
      branches: [{ id: 'branch-1', district_id: 'district-1', name: 'Main Branch', status: 'active' }],
      currencies: ['SLE'],
      baseCurrencyCode: 'SLE',
      chartAccounts: [
        { id: 'coa-cash', code: '1010', name: 'Cash on Hand', account_type: 'asset', normal_balance: 'debit', is_active: true, is_control_account: false },
        { id: 'coa-bank', code: '1020', name: 'Bank Account', account_type: 'asset', normal_balance: 'debit', is_active: true, is_control_account: false }
      ],
      financialAccounts: [
        { id: 'fa-cash', chart_account_id: 'coa-cash', branch_id: 'branch-1', district_id: 'district-1', name: 'Branch Cash', account_type: 'cash', currency_code: 'SLE', is_active: true },
        { id: 'fa-bank-1', chart_account_id: 'coa-bank', branch_id: 'branch-1', district_id: 'district-1', name: 'Branch Bank A', account_type: 'bank', currency_code: 'SLE', is_active: true },
        { id: 'fa-bank-2', chart_account_id: 'coa-bank', branch_id: 'branch-1', district_id: 'district-1', name: 'Branch Bank B', account_type: 'bank', currency_code: 'SLE', is_active: true }
      ],
      journals: [
        { id: 'je-1', status: 'posted', branch_id: 'branch-1', district_id: 'district-1', currency_code: 'SLE', base_currency_code: 'SLE' },
        { id: 'je-draft', status: 'draft', branch_id: 'branch-1', district_id: 'district-1', currency_code: 'SLE', base_currency_code: 'SLE' }
      ],
      journalLines: [
        { id: 'jl-1', journal_entry_id: 'je-1', account_id: 'coa-cash', base_debit_amount: 500, base_credit_amount: 120 },
        { id: 'jl-draft', journal_entry_id: 'je-draft', account_id: 'coa-cash', base_debit_amount: 999, base_credit_amount: 0 }
      ]
    };
    const rpc = createMockFinanceRpc(
      { load: () => structuredClone(state), save: () => undefined },
      () => ({ userId: 'auth-1' })
    );

    const result = await getFinanceOperationalBalances({ type: 'branch', id: 'branch-1' }, rpc as any);
    expect(result.error).toBeNull();
    expect(result.data?.accounts).toHaveLength(3);
    const cashRow = result.data?.accounts.find(a => a.financial_account_id === 'fa-cash');
    expect(cashRow?.balance).toBe(380);
    const bankRow = result.data?.accounts.find(a => a.financial_account_id === 'fa-bank-1');
    expect(bankRow?.mapping_is_ambiguous).toBe(true);
    expect(bankRow?.mapping_count).toBe(2);
  });
});
