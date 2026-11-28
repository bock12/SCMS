begin;

create or replace function public.update_finance_financial_account(
  p_account_id uuid,
  p_account jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.financial_accounts%rowtype;
  v_name text;
  v_type text;
  v_currency text;
  v_chart_account_id uuid;
  v_provider_name text;
  v_account_reference text;
  v_is_active boolean;
  v_has_references boolean := false;
  v_updated public.financial_accounts%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'No active member profile is linked to this account';
  end if;

  if p_account_id is null or p_account is null or jsonb_typeof(p_account) <> 'object' then
    raise exception 'Financial account ID and update payload are required';
  end if;

  select * into v_existing
  from public.financial_accounts fa
  where fa.id = p_account_id
  for update;
  if not found then
    raise exception 'Financial account does not exist';
  end if;

  if v_existing.branch_id is not null then
    if not private.has_permission('manage_finances', v_existing.branch_id) then
      raise exception 'Insufficient permission to update financial accounts in this branch';
    end if;
  elsif v_existing.district_id is not null then
    if not private.has_permission_for_district('manage_finances', v_existing.district_id) then
      raise exception 'Insufficient permission to update financial accounts in this district';
    end if;
  else
    if not private.has_permission('manage_finances', null) then
      raise exception 'Insufficient permission to update church-wide financial accounts';
    end if;
  end if;

  v_name := trim(coalesce(p_account->>'name', v_existing.name));
  v_type := coalesce(nullif(trim(coalesce(p_account->>'account_type', '')), ''), v_existing.account_type);
  v_currency := upper(trim(coalesce(nullif(p_account->>'currency_code', ''), v_existing.currency_code)));
  v_chart_account_id := coalesce(
    nullif(trim(coalesce(p_account->>'chart_account_id', '')), '')::uuid,
    v_existing.chart_account_id
  );
  v_provider_name := case
    when p_account ? 'provider_name' then nullif(trim(coalesce(p_account->>'provider_name', '')), '')
    else v_existing.provider_name
  end;
  v_account_reference := case
    when p_account ? 'account_reference' then nullif(trim(coalesce(p_account->>'account_reference', '')), '')
    else v_existing.account_reference
  end;
  v_is_active := coalesce((p_account->>'is_active')::boolean, v_existing.is_active);

  if v_name = '' or v_type not in ('cash', 'bank', 'mobile_money', 'clearing')
    or not exists (select 1 from public.currencies c where c.code = v_currency and c.is_active)
    or not exists (
      select 1 from public.chart_of_accounts coa
      where coa.id = v_chart_account_id and coa.is_active
        and coa.account_type = 'asset' and not coa.is_control_account
    ) then
    raise exception 'Financial account requires a name, valid account type, active currency and active non-control asset chart account';
  end if;

  v_has_references := exists (
    select 1 from public.financial_documents fd where fd.financial_account_id = p_account_id
  ) or exists (
    select 1 from public.financial_transfers ft
    where ft.source_financial_account_id = p_account_id
       or ft.destination_financial_account_id = p_account_id
  ) or exists (
    select 1 from public.payment_channels pc where pc.financial_account_id = p_account_id
  );

  if v_has_references and (
    v_existing.chart_account_id is distinct from v_chart_account_id
    or v_existing.account_type is distinct from v_type
    or upper(v_existing.currency_code) is distinct from v_currency
  ) then
    raise exception 'Cannot change chart account, account type, or currency after transactions or payment channels reference this account; you may rename it, update provider details, or deactivate it instead';
  end if;

  update public.financial_accounts
  set name = v_name,
      account_type = v_type,
      currency_code = v_currency,
      chart_account_id = v_chart_account_id,
      provider_name = v_provider_name,
      account_reference = v_account_reference,
      is_active = v_is_active
  where id = p_account_id
  returning * into v_updated;

  return jsonb_build_object(
    'updated', true,
    'account', jsonb_build_object(
      'id', v_updated.id,
      'chart_account_id', v_updated.chart_account_id,
      'branch_id', v_updated.branch_id,
      'district_id', v_updated.district_id,
      'name', v_updated.name,
      'account_type', v_updated.account_type,
      'currency_code', v_updated.currency_code,
      'provider_name', v_updated.provider_name,
      'account_reference', v_updated.account_reference,
      'is_active', v_updated.is_active
    )
  );
end;
$$;

create or replace function public.delete_finance_financial_account(
  p_account_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_existing public.financial_accounts%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  v_profile_id := private.current_profile_id();
  if v_profile_id is null then
    raise exception 'No active member profile is linked to this account';
  end if;

  if p_account_id is null then
    raise exception 'Financial account ID is required';
  end if;

  select * into v_existing
  from public.financial_accounts fa
  where fa.id = p_account_id
  for update;
  if not found then
    raise exception 'Financial account does not exist';
  end if;

  if v_existing.branch_id is not null then
    if not private.has_permission('manage_finances', v_existing.branch_id) then
      raise exception 'Insufficient permission to delete financial accounts in this branch';
    end if;
  elsif v_existing.district_id is not null then
    if not private.has_permission_for_district('manage_finances', v_existing.district_id) then
      raise exception 'Insufficient permission to delete financial accounts in this district';
    end if;
  else
    if not private.has_permission('manage_finances', null) then
      raise exception 'Insufficient permission to delete church-wide financial accounts';
    end if;
  end if;

  if exists (select 1 from public.financial_documents fd where fd.financial_account_id = p_account_id)
    or exists (
      select 1 from public.financial_transfers ft
      where ft.source_financial_account_id = p_account_id
         or ft.destination_financial_account_id = p_account_id
    )
    or exists (select 1 from public.payment_channels pc where pc.financial_account_id = p_account_id) then
    raise exception 'Cannot delete this financial account because it is referenced by existing financial documents, transfers, or payment channels. Deactivate it instead.';
  end if;

  delete from public.financial_accounts where id = p_account_id;

  return jsonb_build_object('deleted', true, 'id', p_account_id);
end;
$$;

revoke all on function public.update_finance_financial_account(uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.delete_finance_financial_account(uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.update_finance_financial_account(uuid, jsonb)
  to authenticated;
grant execute on function public.delete_finance_financial_account(uuid)
  to authenticated;

commit;
