-- Public broadcast projection must be callable by visitors without exposing streams table access.
begin;

do $$
declare
  v_function regprocedure := 'public.get_public_church_broadcasts()'::regprocedure;
  v_result record;
begin
  if not has_function_privilege('anon', v_function, 'EXECUTE') then
    raise exception 'anon must be able to execute the public broadcast projection';
  end if;

  if not has_function_privilege('authenticated', v_function, 'EXECUTE') then
    raise exception 'authenticated must be able to execute the public broadcast projection';
  end if;

  if has_table_privilege('anon', 'public.streams', 'SELECT') then
    raise exception 'anon must not have direct SELECT access to public.streams';
  end if;

  if has_table_privilege('authenticated', 'public.streams', 'SELECT') then
    -- Authenticated SELECT is governed by existing RLS and is intentionally retained.
    null;
  end if;

  if exists (
    select 1
    from information_schema.parameters p
    where p.specific_schema = 'public'
      and p.specific_name = (
        select specific_name
        from information_schema.routines
        where routine_schema = 'public'
          and routine_name = 'get_public_church_broadcasts'
        limit 1
      )
      and p.parameter_name ilike '%secret%'
  ) then
    raise exception 'Public broadcast projection must not accept secret parameters';
  end if;
end;
$$;

rollback;
