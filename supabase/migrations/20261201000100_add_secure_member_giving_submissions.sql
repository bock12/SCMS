begin;

-- Member giving is a submission workflow, not an accounting transaction.
-- No financial document or journal is created until an authorized verifier
-- explicitly verifies the submission through the canonical finance RPC.
create table if not exists public.member_giving_submissions (
  id uuid primary key default gen_random_uuid(),
  member_profile_id uuid not null references public.profiles(id) on delete restrict,
  branch_id uuid not null references public.church_branches(id) on delete restrict,
  giving_type text not null,
  amount numeric(20,4) not null,
  currency_code char(3) not null references public.currencies(code),
  payment_method text not null,
  payment_reference text,
  fund_id uuid references public.funds(id) on delete restrict,
  member_note text,
  status text not null default 'pending_verification',
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by_profile_id uuid references public.profiles(id) on delete restrict,
  review_note text,
  financial_document_id uuid references public.financial_documents(id) on delete restrict,
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint member_giving_type_check
    check (giving_type in ('tithe','offering','donation','pledge','other')),
  constraint member_giving_amount_positive check (amount > 0),
  constraint member_giving_payment_method_check
    check (payment_method in ('cash','bank_transfer','mobile_money','card','cheque','other')),
  constraint member_giving_status_check
    check (status in ('pending_verification','verified','rejected')),
  constraint member_giving_review_state_check
    check (
      (status = 'pending_verification' and reviewed_at is null and reviewed_by_profile_id is null
        and financial_document_id is null)
      or (status = 'verified' and reviewed_at is not null and reviewed_by_profile_id is not null
        and financial_document_id is not null)
      or (status = 'rejected' and reviewed_at is not null and reviewed_by_profile_id is not null
        and financial_document_id is null)
    )
);

create unique index if not exists uq_member_giving_member_idempotency
  on public.member_giving_submissions(member_profile_id, idempotency_key);
create unique index if not exists uq_member_giving_financial_document
  on public.member_giving_submissions(financial_document_id)
  where financial_document_id is not null;
create index if not exists ix_member_giving_branch_status_submitted
  on public.member_giving_submissions(branch_id, status, submitted_at desc);
create index if not exists ix_member_giving_member_submitted
  on public.member_giving_submissions(member_profile_id, submitted_at desc);

alter table public.member_giving_submissions enable row level security;
revoke all on public.member_giving_submissions from anon, authenticated, service_role;

create or replace function public.submit_member_giving(
  p_giving_type text,
  p_amount numeric,
  p_currency_code char(3),
  p_payment_method text,
  p_payment_reference text,
  p_fund_id uuid default null,
  p_member_note text default null,
  p_idempotency_key uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
  v_submission public.member_giving_submissions%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  select * into v_profile
  from public.profiles
  where auth_user_id = (select auth.uid())
  for update;
  if not found or v_profile.portal_access_status <> 'active'
     or v_profile.membership_status <> 'active'
     or v_profile.record_status <> 'active' then
    raise exception 'An active member portal and membership record are required';
  end if;
  if v_profile.branch_id is null then
    raise exception 'A branch assignment is required before submitting giving';
  end if;
  if not exists (
    select 1 from public.church_branches b
    where b.id = v_profile.branch_id and b.status = 'active'
  ) then
    raise exception 'Giving can only be submitted for an active church branch';
  end if;
  if p_idempotency_key is null then
    raise exception 'A submission idempotency key is required';
  end if;
  if p_giving_type not in ('tithe','offering','donation','pledge','other')
     or p_amount is null or p_amount <= 0
     or p_currency_code is null
     or not exists (select 1 from public.currencies c where c.code = p_currency_code and c.is_active)
     or p_payment_method not in ('cash','bank_transfer','mobile_money','card','cheque','other')
     or length(trim(coalesce(p_payment_reference,''))) > 160
     or length(trim(coalesce(p_member_note,''))) > 1000 then
    raise exception 'Giving details are invalid';
  end if;
  if p_payment_method = 'card' then
    raise exception 'Card giving submissions require a connected payment provider and cannot be manually submitted';
  end if;
  if p_payment_method in ('bank_transfer','mobile_money','cheque')
     and nullif(trim(coalesce(p_payment_reference,'')), '') is null then
    raise exception 'A payment reference is required for this payment method';
  end if;
  if p_fund_id is not null and not exists (
    select 1 from public.funds f
    where f.id = p_fund_id and f.is_active
      and (f.branch_id = v_profile.branch_id
        or (f.branch_id is null and (f.district_id is null or f.district_id = (
          select b.district_id from public.church_branches b where b.id = v_profile.branch_id
        ))))
  ) then
    raise exception 'Selected giving fund is inactive or outside the member branch scope';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_profile.id::text || ':' || p_idempotency_key::text, 0)
  );
  select * into v_submission
  from public.member_giving_submissions
  where member_profile_id = v_profile.id and idempotency_key = p_idempotency_key;
  if found then
    if v_submission.giving_type is distinct from p_giving_type
      or v_submission.amount is distinct from p_amount
      or v_submission.currency_code is distinct from p_currency_code
      or v_submission.payment_method is distinct from p_payment_method
      or v_submission.payment_reference is distinct from nullif(trim(coalesce(p_payment_reference,'')),'')
      or v_submission.fund_id is distinct from p_fund_id
      or v_submission.member_note is distinct from nullif(trim(coalesce(p_member_note,'')), '') then
      raise exception 'This submission key was already used with different giving details';
    end if;
    return jsonb_build_object(
      'submission_id', v_submission.id,
      'status', v_submission.status,
      'submitted_at', v_submission.submitted_at,
      'idempotent_replay', true
    );
  end if;

  insert into public.member_giving_submissions (
    member_profile_id, branch_id, giving_type, amount, currency_code,
    payment_method, payment_reference, fund_id, member_note, idempotency_key
  ) values (
    v_profile.id, v_profile.branch_id, p_giving_type, p_amount, p_currency_code,
    p_payment_method, nullif(trim(coalesce(p_payment_reference,'')), ''),
    p_fund_id, nullif(trim(coalesce(p_member_note,'')), ''), p_idempotency_key
  ) returning * into v_submission;

  return jsonb_build_object(
    'submission_id', v_submission.id,
    'status', v_submission.status,
    'submitted_at', v_submission.submitted_at,
    'idempotent_replay', false
  );
end;
$$;

create or replace function public.get_my_giving_submissions()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_submissions jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  v_profile_id := private.current_profile_id();
  if v_profile_id is null then raise exception 'No member profile is linked to this account'; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = v_profile_id
      and p.portal_access_status = 'active'
      and p.membership_status = 'active'
      and p.record_status = 'active'
  ) then
    raise exception 'An active member portal and membership record are required';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'giving_type', s.giving_type, 'amount', s.amount,
    'currency_code', s.currency_code, 'payment_method', s.payment_method,
    'payment_reference', s.payment_reference, 'fund_id', s.fund_id,
    'status', s.status, 'submitted_at', s.submitted_at,
    'reviewed_at', s.reviewed_at, 'review_note', s.review_note,
    'financial_document_id', s.financial_document_id,
    'document_number', fd.document_number
  ) order by s.submitted_at desc, s.id desc), '[]'::jsonb)
  into v_submissions
  from public.member_giving_submissions s
  left join public.financial_documents fd on fd.id = s.financial_document_id
  where s.member_profile_id = v_profile_id;

  return jsonb_build_object('submissions', v_submissions);
end;
$$;

create or replace function public.get_finance_giving_submissions(
  p_scope_type text,
  p_scope_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_rows jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  v_profile_id := private.current_profile_id();
  if v_profile_id is null then raise exception 'No member profile is linked to this account'; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = v_profile_id and p.portal_access_status = 'active'
      and p.membership_status = 'active' and p.record_status = 'active'
  ) then raise exception 'An active member portal and membership record are required'; end if;
  if p_scope_type not in ('church','district','branch') then raise exception 'Invalid finance scope'; end if;

  if p_scope_type = 'church' then
    if p_scope_id is not null or not (
      private.has_permission('view_finances', null)
      or private.has_permission('manage_finances', null)
      or private.has_permission('approve_finances', null)
    ) then raise exception 'Insufficient permission for church giving submissions'; end if;
  elsif p_scope_type = 'district' then
    if p_scope_id is null or not (
      private.has_permission_for_district('view_finances', p_scope_id)
      or private.has_permission_for_district('manage_finances', p_scope_id)
      or private.has_permission_for_district('approve_finances', p_scope_id)
    ) then raise exception 'Insufficient permission for district giving submissions'; end if;
  else
    if p_scope_id is null or not (
      private.has_permission('view_finances', p_scope_id)
      or private.has_permission('manage_finances', p_scope_id)
      or private.has_permission('approve_finances', p_scope_id)
    ) then raise exception 'Insufficient permission for branch giving submissions'; end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'member_profile_id', s.member_profile_id,
    'member_name', trim(coalesce(p.first_name,'') || ' ' || coalesce(p.last_name,'')),
    'branch_id', s.branch_id, 'giving_type', s.giving_type,
    'amount', s.amount, 'currency_code', s.currency_code,
    'payment_method', s.payment_method, 'payment_reference', s.payment_reference,
    'fund_id', s.fund_id, 'member_note', s.member_note,
    'status', s.status, 'submitted_at', s.submitted_at,
    'reviewed_at', s.reviewed_at, 'review_note', s.review_note,
    'financial_document_id', s.financial_document_id
  ) order by s.submitted_at asc, s.id), '[]'::jsonb)
  into v_rows
  from public.member_giving_submissions s
  join public.profiles p on p.id = s.member_profile_id
  where (s.status = 'pending_verification' or s.reviewed_at >= now() - interval '30 days')
    and (
      (p_scope_type = 'church' and true)
      or (p_scope_type = 'district' and exists (
        select 1 from public.church_branches b where b.id = s.branch_id and b.district_id = p_scope_id
      ))
      or (p_scope_type = 'branch' and s.branch_id = p_scope_id)
    );

  return jsonb_build_object('submissions', v_rows);
end;
$$;

create or replace function public.review_member_giving_submission(
  p_submission_id uuid,
  p_decision text,
  p_review_note text default null,
  p_financial_account_id uuid default null,
  p_income_account_id uuid default null,
  p_exchange_rate_to_base numeric default 1,
  p_idempotency_key uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_submission public.member_giving_submissions%rowtype;
  v_result jsonb;
  v_document_id uuid;
  v_fund_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  v_actor_id := private.current_profile_id();
  if v_actor_id is null then raise exception 'No member profile is linked to this account'; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = v_actor_id and p.portal_access_status = 'active'
      and p.membership_status = 'active' and p.record_status = 'active'
  ) then raise exception 'An active member portal and membership record are required'; end if;
  if p_decision not in ('verified','rejected') then raise exception 'Decision must be verified or rejected'; end if;
  if length(trim(coalesce(p_review_note,''))) > 1000 then raise exception 'Review note is too long'; end if;

  select * into v_submission
  from public.member_giving_submissions
  where id = p_submission_id
  for update;
  if not found then raise exception 'Giving submission not found'; end if;
  if not private.has_permission('manage_finances', v_submission.branch_id) then
    raise exception 'Insufficient permission to review giving submissions in this branch';
  end if;
  if v_submission.status <> 'pending_verification' then
    raise exception 'Only pending giving submissions can be reviewed';
  end if;

  if p_decision = 'rejected' then
    update public.member_giving_submissions
    set status = 'rejected', reviewed_at = now(),
        reviewed_by_profile_id = v_actor_id,
        review_note = nullif(trim(coalesce(p_review_note,'')), ''),
        updated_at = now()
    where id = p_submission_id;
    return jsonb_build_object('submission_id', p_submission_id, 'status', 'rejected');
  end if;

  if p_financial_account_id is null or p_income_account_id is null or p_idempotency_key is null then
    raise exception 'Financial account, income account and idempotency key are required to verify giving';
  end if;

  -- The existing canonical receipt RPC creates the financial document and
  -- balanced pending journal atomically. Its authorization, scope, account,
  -- period and currency validations remain authoritative.
  v_result := public.create_finance_scope_document_transaction(
    'branch', v_submission.branch_id, 'receipt', v_submission.submitted_at::date,
    v_submission.member_profile_id,
    (select trim(coalesce(first_name,'') || ' ' || coalesce(last_name,'')) from public.profiles where id = v_submission.member_profile_id),
    v_submission.amount, v_submission.currency_code, v_submission.payment_method,
    p_financial_account_id, p_income_account_id, v_submission.fund_id,
    v_submission.payment_reference,
    'Verified member giving submission: ' || v_submission.giving_type,
    p_exchange_rate_to_base, p_idempotency_key
  );
  v_document_id := (v_result->>'document_id')::uuid;
  if v_document_id is null then raise exception 'Canonical receipt creation did not return a document'; end if;

  insert into public.giving_records (
    financial_document_id, giver_profile_id, giver_name, giving_type, fund_id
  )
  select v_document_id, p.id,
    trim(coalesce(p.first_name,'') || ' ' || coalesce(p.last_name,'')),
    v_submission.giving_type, v_submission.fund_id
  from public.profiles p where p.id = v_submission.member_profile_id
  on conflict do nothing;

  update public.member_giving_submissions
  set status = 'verified', reviewed_at = now(),
      reviewed_by_profile_id = v_actor_id,
      review_note = nullif(trim(coalesce(p_review_note,'')), ''),
      financial_document_id = v_document_id,
      updated_at = now()
  where id = p_submission_id;

  return jsonb_build_object(
    'submission_id', p_submission_id,
    'status', 'verified',
    'financial_document_id', v_document_id,
    'document_number', v_result->>'document_number',
    'receipt_status', v_result->>'status'
  );
end;
$$;

revoke all on function public.submit_member_giving(text,numeric,char,text,text,uuid,text,uuid)
  from public, anon, service_role;
revoke all on function public.get_my_giving_submissions()
  from public, anon, service_role;
revoke all on function public.get_finance_giving_submissions(text,uuid)
  from public, anon, service_role;
revoke all on function public.review_member_giving_submission(uuid,text,text,uuid,uuid,numeric,uuid)
  from public, anon, service_role;

grant execute on function public.submit_member_giving(text,numeric,char,text,text,uuid,text,uuid)
  to authenticated;
grant execute on function public.get_my_giving_submissions()
  to authenticated;
grant execute on function public.get_finance_giving_submissions(text,uuid)
  to authenticated;
grant execute on function public.review_member_giving_submission(uuid,text,text,uuid,uuid,numeric,uuid)
  to authenticated;

commit;
