-- Align manual incoming receipts with the established UI and mock workflow.
-- Receipts are approved immediately; outgoing payments still require a matching
-- financial-document policy, amount band and any configured approval steps.
begin;

create or replace function private.submit_financial_document_for_approval(p_document_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.financial_documents%rowtype;
  v_profile_id uuid;
  v_base_currency char(3);
  v_policy public.approval_policies%rowtype;
  v_band public.approval_policy_bands%rowtype;
  v_request_id uuid;
  v_amount_base numeric(20,4);
  v_steps_count integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'No member profile is linked to this account';
  end if;

  select * into v_doc
  from public.financial_documents
  where id = p_document_id
  for update;
  if not found then raise exception 'Financial document not found'; end if;
  if v_doc.status not in ('draft','rejected') then
    raise exception 'Only draft or rejected documents can be submitted';
  end if;
  if v_doc.journal_entry_id is not null then
    raise exception 'Document is already linked to a journal entry';
  end if;
  if v_doc.created_by_profile_id is distinct from v_profile_id
     and not private.has_permission_for_finance_scope('manage_finances', v_doc.branch_id, v_doc.district_id) then
    raise exception 'Insufficient permission to submit this document';
  end if;

  select base_currency_code into v_base_currency
  from public.church_settings where id = 1;
  if v_base_currency is null then
    raise exception 'Church settings must be configured before financial operations';
  end if;
  if v_doc.base_currency_code <> v_base_currency then
    raise exception 'Document base currency does not match church base currency';
  end if;
  if v_doc.currency_code = v_base_currency and v_doc.exchange_rate_to_base <> 1 then
    raise exception 'Exchange rate must be 1 for the base currency';
  end if;

  if v_doc.financial_account_id is not null and not exists (
    select 1 from public.financial_accounts fa
    where fa.id = v_doc.financial_account_id
      and fa.is_active
      and fa.currency_code = v_doc.currency_code
      and (
        (v_doc.branch_id is not null and (
          fa.branch_id = v_doc.branch_id
          or (fa.branch_id is null and (fa.district_id is null or fa.district_id is not distinct from v_doc.district_id))
        ))
        or (v_doc.branch_id is null and v_doc.district_id is not null and (
          fa.branch_id is null and (fa.district_id = v_doc.district_id or fa.district_id is null)
        ))
        or (v_doc.branch_id is null and v_doc.district_id is null and (
          fa.branch_id is null and fa.district_id is null
        ))
      )
  ) then
    raise exception 'Financial account is inactive or incompatible with document scope or currency';
  end if;

  -- Incoming receipts are approved at entry; only outgoing payments require an
  -- approver decision. Keep the shared currency/account/scope validation above.
  if v_doc.document_type = 'receipt' then
    update public.financial_documents
    set status = 'approved',
        approved_at = now(),
        approved_by_profile_id = null,
        approval_request_id = null
    where id = p_document_id;
    return null;
  end if;

  v_amount_base := round(v_doc.amount * v_doc.exchange_rate_to_base, 4);

  select * into v_policy
  from public.approval_policies p
  where p.transaction_type = 'financial_document'
    and p.is_active
    and p.effective_from <= current_date
    and (p.effective_to is null or p.effective_to >= current_date)
    and (
      (v_doc.branch_id is not null and (
        p.branch_id = v_doc.branch_id
        or (p.branch_id is null and (p.district_id is null or p.district_id is not distinct from v_doc.district_id))
      ))
      or (v_doc.branch_id is null and v_doc.district_id is not null and (
        p.branch_id is null and (p.district_id = v_doc.district_id or p.district_id is null)
      ))
      or (v_doc.branch_id is null and v_doc.district_id is null and (
        p.branch_id is null and p.district_id is null
      ))
    )
  order by (p.branch_id is not null) desc, (p.district_id is not null) desc, p.version desc
  limit 1;
  if not found then
    raise exception 'No active financial-document approval policy is configured for this scope';
  end if;

  select * into v_band
  from public.approval_policy_bands b
  where b.policy_id = v_policy.id
    and v_amount_base >= b.min_amount_base
    and (b.max_amount_base is null or v_amount_base < b.max_amount_base)
  limit 1;
  if not found then
    raise exception 'No approval threshold band covers this transaction amount';
  end if;

  select count(*) into v_steps_count
  from public.approval_policy_steps
  where band_id = v_band.id;

  if v_steps_count = 0 then
    update public.financial_documents
    set status = 'approved',
        approved_at = now(),
        approved_by_profile_id = null,
        approval_request_id = null
    where id = p_document_id;
    return null;
  end if;

  insert into public.approval_requests (
    transaction_type, target_id, branch_id, district_id, policy_id, policy_version,
    band_id, amount_base, submitted_by_profile_id, policy_snapshot
  )
  values (
    'financial_document', p_document_id, v_doc.branch_id, v_doc.district_id,
    v_policy.id, v_policy.version, v_band.id, v_amount_base,
    v_profile_id,
    jsonb_build_object(
      'policy_name', v_policy.name,
      'policy_version', v_policy.version,
      'min_amount_base', v_band.min_amount_base,
      'max_amount_base', v_band.max_amount_base,
      'steps', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'step_number', s.step_number,
          'required_permission_key', s.required_permission_key,
          'required_approvals', s.required_approvals,
          'prohibit_submitter_approval', s.prohibit_submitter_approval
        ) order by s.step_number), '[]'::jsonb)
        from public.approval_policy_steps s where s.band_id = v_band.id
      )
    )
  )
  returning id into v_request_id;

  insert into public.approval_request_steps (
    approval_request_id, step_number, required_permission_key,
    required_approvals, prohibit_submitter_approval
  )
  select v_request_id, step_number, required_permission_key,
    required_approvals, prohibit_submitter_approval
  from public.approval_policy_steps
  where band_id = v_band.id
  order by step_number;

  update public.financial_documents
  set status = 'pending_approval',
      approval_request_id = v_request_id,
      approved_at = null,
      approved_by_profile_id = null
  where id = p_document_id;

  return v_request_id;
end;
$$;

revoke all on function private.submit_financial_document_for_approval(uuid)
  from public, anon, authenticated, service_role;

commit;
