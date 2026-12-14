-- WEB-CMS-003A (WEB-SEC-03): Revoke anonymous direct SELECT access on public.streams.
-- Retains public.get_public_media_broadcasts() and public.get_public_media_recordings()
-- as the sole anonymous broadcast/recording read paths while keeping authenticated
-- operational stream reads intact.

begin;

drop policy if exists streams_anon_public_read on public.streams;

do $drop_anon_streams_policies$
declare
  v_policy record;
begin
  for v_policy in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'streams'
      and cmd = 'SELECT'
      and roles = array['anon']::name[]
  loop
    execute format('drop policy if exists %I on public.streams', v_policy.policyname);
  end loop;
end;
$drop_anon_streams_policies$;

revoke all on table public.streams from public, anon;

revoke all on function public.get_public_media_broadcasts() from public, service_role;
grant execute on function public.get_public_media_broadcasts() to anon, authenticated;

revoke all on function public.get_public_media_recordings() from public, service_role;
grant execute on function public.get_public_media_recordings() to anon, authenticated;

commit;
