-- Enable Supabase Realtime replication on public.streams and public.stream_chat_messages
-- so live broadcast status transitions (e.g., live -> ended) propagate immediately to connected viewers.

begin;

do $enable_streams_realtime$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'streams'
    ) then
      alter publication supabase_realtime add table public.streams;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'stream_chat_messages'
    ) then
      alter publication supabase_realtime add table public.stream_chat_messages;
    end if;
  end if;
end;
$enable_streams_realtime$;

commit;
