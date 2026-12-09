-- Public storage bucket for church audio sermons and teachings published on /media
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'scms-public-audio',
  'scms-public-audio',
  true,
  52428800,
  array[
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/x-m4a',
    'audio/aac',
    'audio/wav',
    'audio/x-wav',
    'audio/ogg',
    'audio/opus',
    'audio/webm',
    'audio/flac'
  ]::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = true,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists scms_public_audio_read on storage.objects;
create policy scms_public_audio_read
on storage.objects for select
to anon, authenticated
using (bucket_id = 'scms-public-audio');

drop policy if exists scms_public_audio_insert on storage.objects;
create policy scms_public_audio_insert
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'scms-public-audio'
  and private.is_super_admin()
);

drop policy if exists scms_public_audio_delete on storage.objects;
create policy scms_public_audio_delete
on storage.objects for delete
to authenticated
using (
  bucket_id = 'scms-public-audio'
  and private.is_super_admin()
);
