-- ============================================================
-- INSCRIPTION D'UN NOUVEAU MEMBRE PAR LIEN À USAGE UNIQUE
-- À exécuter UNE FOIS dans Supabase > SQL Editor > New query > Run
-- (peut être relancé sans risque, y compris par-dessus la première version)
--
--  * on génère un lien PAR PERSONNE : dès qu'elle envoie sa demande, son lien
--    EXPIRE (il ne marche plus jamais) ;
--  * TOUS les champs sont obligatoires (vérifiés côté serveur) ;
--  * la demande arrive en liste d'attente : RIEN n'est ajouté aux membres tant
--    qu'un administrateur ou un responsable n'a pas cliqué sur « Valider » ;
--  * le public n'a aucun accès direct aux tables : tout passe par 2 fonctions
--    (signup_info, signup_submit) qui vérifient chaque champ ;
--  * limite anti-abus : 60 demandes par heure et 500 en attente au maximum ;
--  * un doublon (téléphone ou e-mail déjà membre / déjà en attente) est SIGNALÉ au
--    personnel par un ⚠ ; la personne voit toujours « demande envoyée » (on ne lui
--    révèle jamais qui est déjà membre).
-- Nécessite : schema.sql, member_fields.sql et member_fields_2.sql.
-- ============================================================

-- 0) Nettoyage de la première version (lien unique réutilisable)
drop function if exists public.get_signup_link();
drop function if exists public.regenerate_signup_link();
drop function if exists public.set_signup_link_active(boolean);
drop table if exists public.member_signup_link;

-- 1) Les liens à usage unique
create table if not exists public.member_signup_links (
  id         uuid primary key default gen_random_uuid(),
  token      text not null unique default encode(gen_random_bytes(24), 'hex'),
  label      text check (char_length(label) <= 80),   -- pour qui (facultatif, pour s'y retrouver)
  revoked    boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  used_at    timestamptz,                             -- rempli à l'envoi : le lien expire
  request_id uuid
);
create index if not exists member_signup_links_open_idx on public.member_signup_links (created_at desc) where used_at is null;

alter table public.member_signup_links enable row level security;

drop policy if exists signup_links_staff_read on public.member_signup_links;
create policy signup_links_staff_read on public.member_signup_links
  for select to authenticated using (public.is_staff());

drop policy if exists signup_links_staff_insert on public.member_signup_links;
create policy signup_links_staff_insert on public.member_signup_links
  for insert to authenticated with check (public.is_staff());

drop policy if exists signup_links_staff_update on public.member_signup_links;
create policy signup_links_staff_update on public.member_signup_links
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists signup_links_staff_delete on public.member_signup_links;
create policy signup_links_staff_delete on public.member_signup_links
  for delete to authenticated using (public.is_staff());

-- 2) Les demandes en attente
create table if not exists public.member_requests (
  id            uuid primary key default gen_random_uuid(),
  first_name    text not null check (char_length(first_name) between 1 and 80),
  last_name     text not null check (char_length(last_name) between 1 and 80),
  email         text not null check (char_length(email) <= 120),
  phone         text not null check (phone ~ '^[0-9+ ().-]{6,30}$'),
  locality      text not null check (char_length(locality) <= 120),
  room_number   text check (char_length(room_number) <= 20),
  study_field   text check (char_length(study_field) <= 120),
  study_level   text,
  ufr           text,
  blood_group   text,
  gender        text,
  scholarship   text check (scholarship in ('Oui', 'Non')),
  function_name text check (char_length(function_name) <= 120),
  medical_notes text check (char_length(medical_notes) <= 300),
  duplicate_note text check (char_length(duplicate_note) <= 200),   -- ⚠ doublon détecté (pour le personnel)
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at    timestamptz not null default now(),
  decided_at    timestamptz,
  decided_by    uuid,
  member_id     uuid
);
alter table public.member_requests add column if not exists duplicate_note text;   -- si la table existait déjà
create index if not exists member_requests_status_idx on public.member_requests (status, created_at desc);

alter table public.member_requests enable row level security;

drop policy if exists member_requests_staff_read on public.member_requests;
create policy member_requests_staff_read on public.member_requests
  for select to authenticated using (public.is_staff());

drop policy if exists member_requests_staff_update on public.member_requests;
create policy member_requests_staff_update on public.member_requests
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists member_requests_staff_delete on public.member_requests;
create policy member_requests_staff_delete on public.member_requests
  for delete to authenticated using (public.is_staff());
-- Pas de politique d'insertion : seule signup_submit() peut créer une demande.

-- Clé de comparaison d'un numéro : les 9 derniers chiffres (« +221 77 123 45 67 », « 00221771234567 »
-- et « 77 123 45 67 » sont le même numéro).
create or replace function public.phone_key(p text)
returns text
language sql immutable set search_path = public
as $$
  select case when length(d) >= 9 then right(d, 9) else d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x;
$$;
revoke all on function public.phone_key(text) from public, anon, authenticated;

-- 3) Côté public (sans connexion)
-- state : ok (utilisable) | used (déjà utilisé : expiré) | invalid (inconnu ou désactivé)
create or replace function public.signup_info(p_token text)
returns json
language plpgsql stable security definer set search_path = public
as $$
declare l public.member_signup_links%rowtype;
begin
  select * into l from public.member_signup_links where token = p_token;
  if not found or l.revoked then
    return json_build_object('ok', false, 'state', 'invalid');
  end if;
  if l.used_at is not null then
    return json_build_object('ok', false, 'state', 'used');
  end if;
  return json_build_object('ok', true, 'state', 'ok');
end;
$$;

create or replace function public.signup_submit(p_token text, p_data jsonb)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  l         public.member_signup_links%rowtype;
  v_first   text := btrim(coalesce(p_data->>'first_name', ''));
  v_last    text := btrim(coalesce(p_data->>'last_name', ''));
  v_email   text := lower(btrim(coalesce(p_data->>'email', '')));
  v_phone   text := btrim(coalesce(p_data->>'phone', ''));
  v_loc     text := btrim(coalesce(p_data->>'locality', ''));
  v_room    text := nullif(btrim(coalesce(p_data->>'room_number', '')), '');
  v_field   text := nullif(btrim(coalesce(p_data->>'study_field', '')), '');
  v_level   text := nullif(btrim(coalesce(p_data->>'study_level', '')), '');
  v_ufr     text := nullif(btrim(coalesce(p_data->>'ufr', '')), '');
  v_blood   text := nullif(btrim(coalesce(p_data->>'blood_group', '')), '');
  v_gender  text := nullif(btrim(coalesce(p_data->>'gender', '')), '');
  v_schol   text := nullif(btrim(coalesce(p_data->>'scholarship', '')), '');
  v_med     text := nullif(btrim(coalesce(p_data->>'medical_notes', '')), '');
  v_fn_raw  text := coalesce(p_data->>'function_name', '');
  v_fn_list text[] := '{}';
  v_item    text;
  v_digits  text;
  v_dup     text;
  v_req     uuid;
begin
  -- Le lien est verrouillé pendant l'envoi : impossible de l'utiliser deux fois en même temps
  select * into l from public.member_signup_links where token = p_token for update;
  if not found or l.revoked then
    return json_build_object('ok', false, 'message', 'Lien invalide ou désactivé. Demande un nouveau lien à un responsable.');
  end if;
  if l.used_at is not null then
    return json_build_object('ok', false, 'used', true, 'message', 'Ce lien a déjà été utilisé.');
  end if;

  -- Anti-abus
  if (select count(*) from public.member_requests where created_at > now() - interval '1 hour') >= 60
     or (select count(*) from public.member_requests where status = 'pending') >= 500 then
    return json_build_object('ok', false, 'message', 'Trop de demandes en ce moment. Réessaie plus tard ou contacte un responsable.');
  end if;

  -- TOUS les champs sont obligatoires
  if v_first = '' or v_last = '' or v_email = '' or v_phone = '' or v_loc = ''
     or v_room is null or v_field is null or v_level is null or v_ufr is null
     or v_blood is null or v_gender is null or v_schol is null or v_med is null
     or btrim(v_fn_raw) = '' then
    return json_build_object('ok', false, 'message', 'Tous les champs sont obligatoires.');
  end if;

  -- Formats et valeurs autorisées
  if length(v_first) > 80 or length(v_last) > 80 then
    return json_build_object('ok', false, 'message', 'Prénom et nom : 80 caractères maximum.');
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 120 then
    return json_build_object('ok', false, 'message', 'Adresse e-mail invalide.');
  end if;
  if v_phone !~ '^[0-9+ ().-]{6,30}$' then
    return json_build_object('ok', false, 'message', 'Numéro de téléphone invalide (chiffres, espaces et + uniquement).');
  end if;
  if v_loc <> all (array['HORS CAMPUS', 'DAROUL MOURCHID', 'Village A', 'Village B', 'Village C', 'Village D', 'Village E', 'Village F', 'Village G', 'Village H', 'Village I', 'Village J', 'Village K', 'Village L', 'Village M', 'Village N', 'Village O', 'Village P', 'Village Q']) then
    return json_build_object('ok', false, 'message', 'Logement au campus invalide : choisis dans la liste.');
  end if;
  if length(v_room) > 20 then
    return json_build_object('ok', false, 'message', 'Numéro de chambre trop long.');
  end if;
  if length(v_field) > 120 then
    return json_build_object('ok', false, 'message', 'Filière trop longue.');
  end if;
  if v_level <> all (array['Licence 1','Licence 2','Licence 3','Master 1','Master 2','Doctorat 1','Doctorat 2','Doctorat 3','Docteur','Autre']) then
    return json_build_object('ok', false, 'message', 'Niveau d''étude invalide.');
  end if;
  if v_ufr <> all (array['SAT','SJP','SEFS','SEG','S2ATA','CRAC','IPSL','2S','Formation','LSH','Autre']) then
    return json_build_object('ok', false, 'message', 'UFR invalide.');
  end if;
  if v_blood <> all (array['A+','A-','B+','B-','AB+','AB-','O+','O-','Inconnu']) then
    return json_build_object('ok', false, 'message', 'Groupe sanguin invalide.');
  end if;
  if v_gender <> all (array['Masculin','Féminin']) then
    return json_build_object('ok', false, 'message', 'Sexe invalide.');
  end if;
  if v_schol <> all (array['Oui','Non']) then
    return json_build_object('ok', false, 'message', 'Réponse « Boursier » invalide.');
  end if;
  if length(v_med) > 300 then
    return json_build_object('ok', false, 'message', 'Maladie / allergies : 300 caractères maximum.');
  end if;

  foreach v_item in array string_to_array(v_fn_raw, ',') loop
    v_item := btrim(v_item);
    if v_item = '' then continue; end if;
    if v_item <> all (array['CA','CTC','CL','CIPS','SANTE','ACTION SOCIALE','PF','Membre simple']) then
      return json_build_object('ok', false, 'message', 'Poste invalide.');
    end if;
    if not (v_item = any (v_fn_list)) then
      v_fn_list := v_fn_list || v_item;
    end if;
  end loop;
  if coalesce(cardinality(v_fn_list), 0) = 0 then
    return json_build_object('ok', false, 'message', 'Choisis au moins un poste (ou « Membre simple »).');
  end if;

  -- Doublon (téléphone ou e-mail déjà membre, ou déjà en attente) : la demande est
  -- QUAND MÊME enregistrée, avec un avertissement pour le personnel. La personne,
  -- elle, voit toujours « demande envoyée » : on ne lui révèle jamais qui est membre.
  v_digits := public.phone_key(v_phone);
  select 'Déjà membre : ' || m.first_name || ' ' || m.last_name into v_dup
    from public.members m
   where lower(btrim(coalesce(m.email, ''))) = v_email
      or (length(v_digits) >= 6 and public.phone_key(m.phone) = v_digits)
   limit 1;
  if v_dup is null then
    select 'Demande déjà en attente : ' || r.first_name || ' ' || r.last_name into v_dup
      from public.member_requests r
     where r.status = 'pending'
       and (lower(r.email) = v_email or public.phone_key(r.phone) = v_digits)
     limit 1;
  end if;

  insert into public.member_requests
    (first_name, last_name, email, phone, locality, room_number, study_field, study_level,
     ufr, blood_group, gender, scholarship, function_name, medical_notes, duplicate_note)
  values
    (v_first, v_last, v_email, v_phone, v_loc, v_room, v_field, v_level,
     v_ufr, v_blood, v_gender, v_schol, array_to_string(v_fn_list, ', '), v_med, v_dup)
  returning id into v_req;

  -- Le lien expire : il ne pourra plus jamais être utilisé
  update public.member_signup_links set used_at = now(), request_id = v_req where id = l.id;

  return json_build_object('ok', true);
end;
$$;

-- 4) Côté administration (connecté) : validation et refus
create or replace function public.approve_member_request(p_id uuid)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  r public.member_requests%rowtype;
  v_member uuid;
begin
  if not public.is_staff() then
    raise exception 'Réservé aux administrateurs et aux responsables.';
  end if;
  select * into r from public.member_requests where id = p_id and status = 'pending' for update;
  if not found then
    return json_build_object('ok', false, 'message', 'Demande introuvable ou déjà traitée.');
  end if;

  insert into public.members
    (first_name, last_name, email, phone, locality, room_number, study_field, study_level,
     ufr, blood_group, gender, scholarship, function_name, medical_notes, status)
  values
    (r.first_name, r.last_name, r.email, r.phone, r.locality, r.room_number, r.study_field, r.study_level,
     r.ufr, r.blood_group, r.gender, r.scholarship, r.function_name, r.medical_notes, 'active')
  returning id into v_member;

  update public.member_requests
     set status = 'approved', decided_at = now(), decided_by = auth.uid(), member_id = v_member
   where id = r.id;

  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (auth.uid(), 'member_request_approved', 'members', v_member,
          jsonb_build_object('member', r.first_name || ' ' || r.last_name));

  return json_build_object('ok', true, 'member_id', v_member);
end;
$$;

create or replace function public.reject_member_request(p_id uuid)
returns json
language plpgsql security definer set search_path = public
as $$
declare r public.member_requests%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Réservé aux administrateurs et aux responsables.';
  end if;
  update public.member_requests
     set status = 'rejected', decided_at = now(), decided_by = auth.uid()
   where id = p_id and status = 'pending'
   returning * into r;
  if not found then
    return json_build_object('ok', false, 'message', 'Demande introuvable ou déjà traitée.');
  end if;
  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (auth.uid(), 'member_request_rejected', 'members', r.id,
          jsonb_build_object('person', r.first_name || ' ' || r.last_name));
  return json_build_object('ok', true);
end;
$$;

-- 5) Droits
revoke all on function public.signup_info(text)                from public;
revoke all on function public.signup_submit(text, jsonb)       from public;
grant execute on function public.signup_info(text)             to anon, authenticated;
grant execute on function public.signup_submit(text, jsonb)    to anon, authenticated;

revoke all on function public.approve_member_request(uuid)     from public, anon;
revoke all on function public.reject_member_request(uuid)      from public, anon;
grant execute on function public.approve_member_request(uuid)  to authenticated;
grant execute on function public.reject_member_request(uuid)   to authenticated;