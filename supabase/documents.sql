-- ============================================================
-- DOCUMENTS (comptes rendus, PDF téléchargeables) — tableau de bord
-- À exécuter UNE FOIS dans Supabase > SQL Editor > New query > Run
-- (peut être relancé sans risque)
--
--  * taille maximale : 2 Mo par fichier (contrôlée aussi côté Supabase) ;
--  * formats : PDF, Word, Excel, PowerPoint, JPG, PNG ;
--  * lecture / téléchargement : tout utilisateur connecté ayant un profil actif ;
--  * ajout et suppression : administrateurs et responsables ;
--  * le stockage est PRIVÉ : les téléchargements passent par des liens
--    temporaires (60 secondes), aucun lien public permanent.
-- ============================================================

-- 1) Fonction : l'utilisateur connecté a-t-il un profil actif ?
create or replace function public.is_app_user()
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.profiles where id = auth.uid() and is_active = true); $$;

revoke all on function public.is_app_user() from public, anon;
grant execute on function public.is_app_user() to authenticated;

-- 2) Table des documents
create table if not exists public.documents (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(btrim(title)) between 1 and 120),
  file_name    text not null check (char_length(file_name) between 1 and 200),
  storage_path text not null unique,
  mime_type    text not null,
  size_bytes   integer not null check (size_bytes between 1 and 2097152),
  uploaded_by  uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);

create index if not exists documents_created_idx on public.documents (created_at desc);

alter table public.documents enable row level security;

drop policy if exists documents_read on public.documents;
create policy documents_read on public.documents
  for select to authenticated using (public.is_app_user());

drop policy if exists documents_staff_insert on public.documents;
create policy documents_staff_insert on public.documents
  for insert to authenticated with check (public.is_staff() and uploaded_by = auth.uid());

drop policy if exists documents_staff_delete on public.documents;
create policy documents_staff_delete on public.documents
  for delete to authenticated using (public.is_staff());

-- 3) Stockage privé, 2 Mo maximum, formats limités
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents', 'documents', false, 2097152,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg',
    'image/png'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = 2097152,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists documents_files_read on storage.objects;
create policy documents_files_read on storage.objects
  for select to authenticated using (bucket_id = 'documents' and public.is_app_user());

drop policy if exists documents_files_insert on storage.objects;
create policy documents_files_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'documents' and public.is_staff());

drop policy if exists documents_files_delete on storage.objects;
create policy documents_files_delete on storage.objects
  for delete to authenticated using (bucket_id = 'documents' and public.is_staff());