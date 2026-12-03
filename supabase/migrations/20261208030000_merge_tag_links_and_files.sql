-- Merge tags can point to a web address or a file (Mike, 3 Dec 2026).
--
-- A merge tag an Admin adds now has a kind:
--   text  plain text, the same for everyone (as before)
--   link  a web address; the email shows it as a link
--   file  a file an Admin uploads (a PDF, a document, an image); the email
--         shows the file's name as a link to download it
-- Files are kept in the "email-files" storage bucket. Anyone with a file's
-- link can open it (that is how a recipient downloads it without signing
-- in), so it is only for material meant to be shared, never results.

alter table public.email_merge_tags
  add column kind text not null default 'text' check (kind in ('text', 'link', 'file')),
  add column file_name text check (file_name is null or (btrim(file_name) <> '' and char_length(file_name) <= 120)),
  add column file_path text check (file_path is null or file_path ~ '^[a-z0-9-]+/[A-Za-z0-9._-]{1,120}$'),
  add constraint email_merge_tags_kind_fields check (
    case kind
      when 'file' then file_name is not null and file_path is not null and value ~ '^https?://'
      when 'link' then file_name is null and file_path is null and value ~ '^https://'
      else file_name is null and file_path is null
    end
  );

-- The stored files: up to 4 MB each (the host's limit on one request is a
-- little more), common document and image types only. Only Admins upload or
-- remove them; anyone with a file's link can download it.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('email-files', 'email-files', true, 4194304, array[
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain',
      'text/csv',
      'image/png',
      'image/jpeg',
      'image/gif',
      'image/webp'
    ])
    on conflict (id) do nothing;

    execute $p$create policy "admins add email files" on storage.objects for insert to authenticated
      with check (bucket_id = 'email-files' and public.is_admin())$p$;
    execute $p$create policy "admins remove email files" on storage.objects for delete to authenticated
      using (bucket_id = 'email-files' and public.is_admin())$p$;
    execute $p$create policy "admins see email files" on storage.objects for select to authenticated
      using (bucket_id = 'email-files' and public.is_admin())$p$;
  end if;
end;
$$;
