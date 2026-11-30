import { describe, expect, test } from 'bun:test';
import {
  getFinanceGivingSubmissions,
  getMyGivingSubmissions,
  reviewMemberGivingSubmission,
  submitMemberGiving
} from './memberGivingService';

describe('member giving service RPC boundary', () => {
  test('submits a normalized giving submission without creating a financial document client-side', async () => {
    let called = '';
    let args: Record<string, unknown> = {};
    const client = {
      async rpc(name: string, payload: Record<string, unknown> = {}) {
        called = name;
        args = payload;
        return { data: { submission_id: 'giving-1', status: 'pending_verification', submitted_at: '2026-11-30T10:00:00Z', idempotent_replay: false }, error: null };
      }
    };
    const result = await submitMemberGiving({
      givingType: 'offering', amount: 25, currencyCode: ' sle ',
      paymentMethod: 'mobile_money', paymentReference: ' MM-001 ',
      fundId: 'fund-1', memberNote: ' Sender verified ',
      idempotencyKey: 'giving-key'
    }, client);
    expect(result.error).toBeNull();
    expect(called).toBe('submit_member_giving');
    expect(args).toEqual({
      p_giving_type: 'offering', p_amount: 25, p_currency_code: 'SLE',
      p_payment_method: 'mobile_money', p_payment_reference: 'MM-001',
      p_fund_id: 'fund-1', p_member_note: 'Sender verified',
      p_idempotency_key: 'giving-key'
    });
  });

  test('loads only the authenticated member giving history RPC', async () => {
    let called = '';
    const client = { async rpc(name: string) { called = name; return { data: { submissions: [] }, error: null }; } };
    const result = await getMyGivingSubmissions(client);
    expect(called).toBe('get_my_giving_submissions');
    expect(result.data?.submissions).toEqual([]);
  });

  test('requests finance submissions in the selected scope and passes verification controls', async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
    const client = {
      async rpc(name: string, args: Record<string, unknown> = {}) {
        calls.push({ name, args });
        return { data: { submissions: [] }, error: null };
      }
    };
    await getFinanceGivingSubmissions({ type: 'branch', id: 'branch-1' }, client);
    await reviewMemberGivingSubmission({
      submissionId: 'giving-1', decision: 'verified', reviewNote: 'Confirmed',
      financialAccountId: 'cash-1', incomeAccountId: 'income-1',
      exchangeRateToBase: 1, idempotencyKey: 'receipt-key'
    }, client);
    expect(calls[0]).toEqual({
      name: 'get_finance_giving_submissions',
      args: { p_scope_type: 'branch', p_scope_id: 'branch-1' }
    });
    expect(calls[1].name).toBe('review_member_giving_submission');
    expect(calls[1].args).toMatchObject({
      p_submission_id: 'giving-1', p_decision: 'verified',
      p_review_note: 'Confirmed', p_financial_account_id: 'cash-1',
      p_income_account_id: 'income-1', p_idempotency_key: 'receipt-key'
    });
  });
});
