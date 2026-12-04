-- Files in emails (Mike, 3 Dec 2026). In the email editor an Admin selects
-- some words, chooses "Attach file", and the words become a link to download
-- the file. Files are kept in the "email-files" storage bucket. Anyone with a
-- file's link can open it (that is how a recipient downloads it without
-- signing in), so it is only for material meant to be shared, never results.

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
