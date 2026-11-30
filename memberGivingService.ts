import { financeSupabase } from './financeSupabaseClient';
import type { FinancialPaymentMethod } from './financeTransactionService';

export type MemberGivingType = 'tithe' | 'offering' | 'donation' | 'pledge' | 'other';
export type MemberGivingStatus = 'pending_verification' | 'verified' | 'rejected';

export interface SubmitMemberGivingInput {
  givingType: MemberGivingType;
  amount: number;
  currencyCode: string;
  paymentMethod: FinancialPaymentMethod;
  paymentReference?: string | null;
  fundId?: string | null;
  memberNote?: string | null;
  idempotencyKey: string;
}

export interface MemberGivingSubmission {
  id: string;
  member_profile_id?: string;
  branch_id?: string;
  giving_type: MemberGivingType;
  amount: number;
  currency_code: string;
  payment_method: FinancialPaymentMethod;
  payment_reference: string | null;
  fund_id: string | null;
  member_note?: string | null;
  status: MemberGivingStatus;
  submitted_at: string;
  reviewed_at?: string | null;
  review_note?: string | null;
  financial_document_id?: string | null;
  document_number?: number | null;
  member_name?: string;
}

type RpcResponse<T> = { data: T | null; error: { message: string; code?: string } | null };
type RpcClient = { rpc: (name: string, args?: Record<string, unknown>) => Promise<RpcResponse<any>> };
const defaultRpcClient = financeSupabase as unknown as RpcClient;

export async function submitMemberGiving(
  input: SubmitMemberGivingInput,
  client: RpcClient = defaultRpcClient
): Promise<RpcResponse<{ submission_id: string; status: MemberGivingStatus; submitted_at: string; idempotent_replay: boolean }>> {
  return client.rpc('submit_member_giving', {
    p_giving_type: input.givingType,
    p_amount: input.amount,
    p_currency_code: input.currencyCode.trim().toUpperCase(),
    p_payment_method: input.paymentMethod,
    p_payment_reference: input.paymentReference?.trim() || null,
    p_fund_id: input.fundId ?? null,
    p_member_note: input.memberNote?.trim() || null,
    p_idempotency_key: input.idempotencyKey
  });
}

export async function getMyGivingSubmissions(
  client: RpcClient = defaultRpcClient
): Promise<RpcResponse<{ submissions: MemberGivingSubmission[] }>> {
  return client.rpc('get_my_giving_submissions');
}

export async function getFinanceGivingSubmissions(
  scope: { type: 'church' | 'district' | 'branch'; id: string | null },
  client: RpcClient = defaultRpcClient
): Promise<RpcResponse<{ submissions: MemberGivingSubmission[] }>> {
  return client.rpc('get_finance_giving_submissions', {
    p_scope_type: scope.type,
    p_scope_id: scope.id
  });
}

export async function reviewMemberGivingSubmission(
  input: {
    submissionId: string;
    decision: 'verified' | 'rejected';
    reviewNote?: string | null;
    financialAccountId?: string | null;
    incomeAccountId?: string | null;
    exchangeRateToBase?: number;
    idempotencyKey?: string | null;
  },
  client: RpcClient = defaultRpcClient
): Promise<RpcResponse<{
  submission_id: string;
  status: MemberGivingStatus;
  financial_document_id?: string;
  document_number?: number;
  receipt_status?: string;
}>> {
  return client.rpc('review_member_giving_submission', {
    p_submission_id: input.submissionId,
    p_decision: input.decision,
    p_review_note: input.reviewNote?.trim() || null,
    p_financial_account_id: input.financialAccountId ?? null,
    p_income_account_id: input.incomeAccountId ?? null,
    p_exchange_rate_to_base: input.exchangeRateToBase ?? 1,
    p_idempotency_key: input.idempotencyKey ?? null
  });
}
