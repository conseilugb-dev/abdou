-- ============================================================
-- MISE À JOUR DE SA PROPRE FICHE PAR LIEN
-- À exécuter UNE FOIS dans Supabase > SQL Editor > New query > Run
-- (peut être relancé sans risque)
--
--  1. l'administration génère un lien (valable 14 jours par défaut) ;
--  2. le membre saisit son e-mail ET son numéro de téléphone ;
--  3. le serveur vérifie que les DEUX correspondent au MÊME membre actif ;
--  4. le membre voit sa fiche et peut modifier les informations autorisées :
--       e-mail, téléphone, logement, chambre, filière, niveau, UFR,
--       groupe sanguin, boursier, maladie/allergies.
--     Nom, prénom, sexe et poste ne sont PAS modifiables (à demander à un responsable) ;
--  5. il confirme : les modifications sont enregistrées et inscrites au journal.
--
-- Protections :
--  * le public n'a aucun accès direct aux tables : tout passe par 3 fonctions ;
--  * anti-devinette : 5 échecs par heure pour une même adresse e-mail, 40 échecs
--    par 10 minutes pour un même lien (même avec les bonnes informations ensuite,
--    la personne doit attendre) ;
--  * réponse identique quel que soit l'échec : on ne révèle jamais qui est membre ;
--  * chaque modification est inscrite au journal (audit_logs) avec l'ancienne et
--    la nouvelle valeur (pour la maladie/allergies : seulement « modifié »).
-- Nécessite : schema.sql, member_fields.sql et member_fields_2.sql.
-- ============================================================

-- Clé de comparaison d'un numéro : les 9 derniers chiffres (« +221 77 123 45 67 »,
-- « 00221771234567 » et « 77 123 45 67 » sont le même numéro).
create or replace function public.phone_key(p text)
returns text
language sql immutable set search_path = public
as $$
  select case when length(d) >= 9 then right(d, 9) else d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x;
$$;
revoke all on function public.phone_key(text) from public, anon, authenticated;

-- 1) Les liens de mise à jour (créés par le personnel)
create table if not exists public.member_update_links (
  id            uuid primary key default gen_random_uuid(),
  token         text not null unique default encode(gen_random_bytes(24), 'hex'),
  label         text check (char_length(label) <= 80),
  revoked       boolean not null default false,
  created_at    timestamptz not null default now(),
  created_by    uuid default auth.uid(),
  expires_at    timestamptz not null default (now() + interval '14 days'),
  last_used_at  timestamptz,
  updates_count integer not null default 0
);
alter table public.member_update_links enable row level security;

drop policy if exists update_links_staff_read on public.member_update_links;
create policy update_links_staff_read on public.member_update_links
  for select to authenticated using (public.is_staff());
drop policy if exists update_links_staff_insert on public.member_update_links;
create policy update_links_staff_insert on public.member_update_links
  for insert to authenticated with check (public.is_staff());
drop policy if exists update_links_staff_update on public.member_update_links;
create policy update_links_staff_update on public.member_update_links
  for update to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists update_links_staff_delete on public.member_update_links;
create policy update_links_staff_delete on public.member_update_links
  for delete to authenticated using (public.is_staff());

-- 2) Échecs de vérification (anti-devinette). Aucune politique : privé.
create table if not exists public.member_update_failures (
  id         bigint generated always as identity primary key,
  link_id    uuid,
  email_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists member_update_failures_email_idx on public.member_update_failures (email_hash, created_at desc);
create index if not exists member_update_failures_link_idx  on public.member_update_failures (link_id, created_at desc);
alter table public.member_update_failures enable row level security;

-- 3) Vérification d'identité (interne : jamais appelée directement par le public)
--    o_state : ok | invalid | expired | bad | locked | nomatch | ambiguous
create or replace function public._selfupdate_check(
  p_token text, p_email text, p_phone text,
  out o_state text, out o_member uuid, out o_link uuid
)
language plpgsql security definer set search_path = public
as $$
declare
  l       public.member_update_links%rowtype;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_key   text := public.phone_key(p_phone);
  v_n     int;
  v_id    uuid;
begin
  select * into l from public.member_update_links where token = p_token;
  if not found or l.revoked then o_state := 'invalid'; return; end if;
  if l.expires_at <= now() then o_state := 'expired'; return; end if;
  o_link := l.id;

  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 120
     or coalesce(p_phone, '') !~ '^[0-9+ ().-]{6,30}$' or length(v_key) < 9 then
    o_state := 'bad'; return;
  end if;

  -- Anti-devinette : refuse tout (même les bonnes informations) après trop d'échecs
  if (select count(*) from public.member_update_failures where link_id = l.id and created_at > now() - interval '10 minutes') >= 40
     or (select count(*) from public.member_update_failures where email_hash = md5(v_email) and created_at > now() - interval '1 hour') >= 5 then
    o_state := 'locked'; return;
  end if;

  select count(*), (array_agg(m.id))[1] into v_n, v_id
    from public.members m
   where m.status = 'active'
     and lower(btrim(coalesce(m.email, ''))) = v_email
     and public.phone_key(m.phone) = v_key;

  if v_n = 1 then o_state := 'ok'; o_member := v_id; return; end if;
  if v_n > 1 then o_state := 'ambiguous'; return; end if;

  insert into public.member_update_failures (link_id, email_hash) values (l.id, md5(v_email));
  delete from public.member_update_failures where created_at < now() - interval '2 days';
  o_state := 'nomatch';
end;
$$;
revoke all on function public._selfupdate_check(text, text, text) from public, anon, authenticated;

create or replace function public._selfupdate_message(p_state text)
returns text
language sql immutable set search_path = public
as $$
  select case p_state
    when 'invalid'   then 'Lien invalide ou désactivé. Demande un nouveau lien à un responsable.'
    when 'expired'   then 'Ce lien a expiré. Demande un nouveau lien à un responsable.'
    when 'bad'       then 'Vérifie ton adresse e-mail et ton numéro de téléphone.'
    when 'locked'    then 'Trop de tentatives. Réessaie dans une heure ou contacte un responsable.'
    when 'ambiguous' then 'Ton dossier doit être vérifié par un responsable. Contacte-le.'
    else 'Ces informations ne correspondent à aucun membre actif. Utilise l''e-mail et le numéro enregistrés au Conseil, ou contacte un responsable.'
  end;
$$;
revoke all on function public._selfupdate_message(text) from public, anon, authenticated;

-- 4) Côté public (sans connexion)
create or replace function public.selfupdate_info(p_token text)
returns json
language plpgsql stable security definer set search_path = public
as $$
declare l public.member_update_links%rowtype;
begin
  select * into l from public.member_update_links where token = p_token;
  if not found or l.revoked then return json_build_object('ok', false, 'state', 'invalid'); end if;
  if l.expires_at <= now() then return json_build_object('ok', false, 'state', 'expired'); end if;
  return json_build_object('ok', true, 'state', 'ok');
end;
$$;

-- Étapes 2-3-4 : vérifie l'identité puis renvoie la fiche (uniquement les champs concernés)
create or replace function public.selfupdate_get(p_token text, p_email text, p_phone text)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  c record;
  m public.members%rowtype;
begin
  select * into c from public._selfupdate_check(p_token, p_email, p_phone);
  if c.o_state <> 'ok' then
    return json_build_object('ok', false, 'code', c.o_state, 'message', public._selfupdate_message(c.o_state));
  end if;
  select * into m from public.members where id = c.o_member;
  return json_build_object('ok', true, 'member', json_build_object(
    'first_name', m.first_name, 'last_name', m.last_name, 'gender', m.gender, 'function_name', m.function_name,
    'email', m.email, 'phone', m.phone, 'locality', m.locality, 'room_number', m.room_number,
    'study_field', m.study_field, 'study_level', m.study_level, 'ufr', m.ufr,
    'blood_group', m.blood_group, 'scholarship', m.scholarship, 'medical_notes', m.medical_notes));
end;
$$;

-- Étape 5 : le membre confirme. L'identité est revérifiée avec l'e-mail et le téléphone d'ORIGINE.
create or replace function public.selfupdate_save(p_token text, p_email text, p_phone text, p_data jsonb)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  c        record;
  m        public.members%rowtype;
  v_email  text := lower(btrim(coalesce(p_data->>'email', '')));
  v_phone  text := btrim(coalesce(p_data->>'phone', ''));
  v_loc    text := btrim(coalesce(p_data->>'locality', ''));
  v_room   text := btrim(coalesce(p_data->>'room_number', ''));
  v_field  text := btrim(coalesce(p_data->>'study_field', ''));
  v_level  text := btrim(coalesce(p_data->>'study_level', ''));
  v_ufr    text := btrim(coalesce(p_data->>'ufr', ''));
  v_blood  text := btrim(coalesce(p_data->>'blood_group', ''));
  v_schol  text := btrim(coalesce(p_data->>'scholarship', ''));
  v_med    text := btrim(coalesce(p_data->>'medical_notes', ''));
  ch       jsonb := '{}'::jsonb;
begin
  select * into c from public._selfupdate_check(p_token, p_email, p_phone);
  if c.o_state <> 'ok' then
    return json_build_object('ok', false, 'code', c.o_state, 'message', public._selfupdate_message(c.o_state));
  end if;

  -- Tous les champs modifiables sont obligatoires
  if v_email = '' or v_phone = '' or v_loc = '' or v_room = '' or v_field = '' or v_level = ''
     or v_ufr = '' or v_blood = '' or v_schol = '' or v_med = '' then
    return json_build_object('ok', false, 'code', 'missing', 'message', 'Tous les champs sont obligatoires.');
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 120 then
    return json_build_object('ok', false, 'code', 'invalid', 'message', 'Adresse e-mail invalide.');
  end if;
  if v_phone !~ '^[0-9+ ().-]{6,30}$' or length(public.phone_key(v_phone)) < 9 then
    return json_build_object('ok', false, 'code', 'invalid', 'message', 'Numéro de téléphone invalide (au moins 9 chiffres).');
  end if;
  if v_loc <> all (array['HORS CAMPUS','DAROUL MOURCHID','Village A','Village B','Village C','Village D','Village E','Village F','Village G','Village H','Village I','Village J','Village K','Village L','Village M','Village N','Village O','Village P','Village Q']) then
    return json_build_object('ok', false, 'code', 'invalid', 'message', 'Logement au campus invalide : choisis dans la liste.');
  end if;
  if length(v_room) > 20 then
    return json_build_object('ok', false, 'code', 'invalid', 'message', 'Numéro de chambre trop long.');
  end if;
  if length(v_field) > 120 then
    return json_build_object('ok', false, 'code', 'invalid', 'message', 'Filière trop longue.');
  end if;
  if v_level <> all (array['Licence 1','Licence 2','Licence 3','Master 1','Master 2','Doctorat 1','Doctorat 2','Doctorat 3','Docteur','Autre']) then
    return json_build_object('ok', false, 'code', 'invalid', 'message', 'Niveau d''étude invalide.');
  end if;
  if v_ufr <> all (array['SAT','SJP','SEFS','SEG','S2ATA','CRAC','IPSL','2S','Formation','LSH','Autre']) then
    return json_build_object('ok', false, 'code', 'invalid', 'message', 'UFR invalide.');
  end if;
  if v_blood <> all (array['A+','A-','B+','B-','AB+','AB-','O+','O-','Inconnu']) then
    return json_build_object('ok', false, 'code', 'invalid', 'message', 'Groupe sanguin invalide.');
  end if;
  if v_schol <> all (array['Oui','Non']) then
    return json_build_object('ok', false, 'code', 'invalid', 'message', 'Réponse « Boursier » invalide.');
  end if;
  if length(v_med) > 300 then
    return json_build_object('ok', false, 'code', 'invalid', 'message', 'Maladie / allergies : 300 caractères maximum.');
  end if;

  -- L'e-mail ou le numéro ne doit pas appartenir à un AUTRE membre
  if exists (
       select 1 from public.members o
        where o.id <> c.o_member
          and (lower(btrim(coalesce(o.email, ''))) = v_email or public.phone_key(o.phone) = public.phone_key(v_phone))
     ) then
    return json_build_object('ok', false, 'code', 'conflict',
      'message', 'Cet e-mail ou ce numéro est déjà utilisé par un autre membre. Contacte un responsable.');
  end if;

  select * into m from public.members where id = c.o_member for update;

  -- Ce qui change réellement (ancienne valeur, nouvelle valeur)
  if lower(btrim(coalesce(m.email, ''))) <> v_email then ch := ch || jsonb_build_object('email', jsonb_build_array(m.email, v_email)); end if;
  if btrim(coalesce(m.phone, '')) <> v_phone         then ch := ch || jsonb_build_object('phone', jsonb_build_array(m.phone, v_phone)); end if;
  if m.locality      is distinct from v_loc   then ch := ch || jsonb_build_object('locality',      jsonb_build_array(m.locality, v_loc)); end if;
  if m.room_number   is distinct from v_room  then ch := ch || jsonb_build_object('room_number',   jsonb_build_array(m.room_number, v_room)); end if;
  if m.study_field   is distinct from v_field then ch := ch || jsonb_build_object('study_field',   jsonb_build_array(m.study_field, v_field)); end if;
  if m.study_level   is distinct from v_level then ch := ch || jsonb_build_object('study_level',   jsonb_build_array(m.study_level, v_level)); end if;
  if m.ufr           is distinct from v_ufr   then ch := ch || jsonb_build_object('ufr',           jsonb_build_array(m.ufr, v_ufr)); end if;
  if m.blood_group   is distinct from v_blood then ch := ch || jsonb_build_object('blood_group',   jsonb_build_array(m.blood_group, v_blood)); end if;
  if m.scholarship   is distinct from v_schol then ch := ch || jsonb_build_object('scholarship',   jsonb_build_array(m.scholarship, v_schol)); end if;
  if m.medical_notes is distinct from v_med   then ch := ch || jsonb_build_object('medical_notes', jsonb_build_array('', 'modifié')); end if;

  if ch = '{}'::jsonb then
    return json_build_object('ok', true, 'changed', 0);
  end if;

  -- Seuls les champs autorisés sont écrits : nom, prénom, sexe, poste et statut ne bougent jamais
  update public.members
     set email         = case when lower(btrim(coalesce(email, ''))) = v_email then email else v_email end,
         phone         = v_phone,
         locality      = v_loc,
         room_number   = v_room,
         study_field   = v_field,
         study_level   = v_level,
         ufr           = v_ufr,
         blood_group   = v_blood,
         scholarship   = v_schol,
         medical_notes = v_med,
         updated_at    = now()
   where id = c.o_member;

  update public.member_update_links
     set last_used_at = now(), updates_count = updates_count + 1
   where id = c.o_link;

  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (null, 'member_self_update', 'members', c.o_member,
          jsonb_build_object('source', 'self_update_link',
                             'member', m.first_name || ' ' || m.last_name,
                             'fields', (select jsonb_agg(k) from jsonb_object_keys(ch) k),
                             'changes', ch - 'medical_notes'));

  return json_build_object('ok', true, 'changed', (select count(*) from jsonb_object_keys(ch)));
end;
$$;

-- 5) Droits
revoke all on function public.selfupdate_info(text)                    from public;
revoke all on function public.selfupdate_get(text, text, text)         from public;
revoke all on function public.selfupdate_save(text, text, text, jsonb) from public;
grant execute on function public.selfupdate_info(text)                    to anon, authenticated;
grant execute on function public.selfupdate_get(text, text, text)         to anon, authenticated;
grant execute on function public.selfupdate_save(text, text, text, jsonb) to anon, authenticated;