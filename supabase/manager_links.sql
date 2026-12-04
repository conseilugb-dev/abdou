-- ============================================================
-- LIEN RESPONSABLE PAR ACTIVITÉ (sans mot de passe)
<<<<<<< HEAD
-- À exécuter dans Supabase > SQL Editor > New query > Run
-- (peut être relancé sans risque, y compris par-dessus l'ancienne version)
--
--  * un lien secret est généré automatiquement pour chaque activité ;
--  * il ouvre UNIQUEMENT la feuille d'appel de CETTE activité, de 1 h avant
--    le début jusqu'à 3 h après la fin ;
--  * chaque responsable indique son nom : il est enregistré avec chaque pointage ;
--  * « Terminer l'appel » verrouille la feuille ; seul l'administrateur
--    (connecté) peut la rouvrir ;
--  * scan des cartes et invités possibles avec le lien ;
--  * toutes les actions sont inscrites au journal (audit_logs).
-- Nécessite : activity_guests.sql, member_cards.sql et member_fields.sql (colonne ufr).
-- ============================================================

-- 1) Tables et colonnes
=======
-- À exécuter UNE FOIS dans Supabase > SQL Editor > New query > Run
-- (peut être relancé sans risque)
--
-- Principe :
--  * à la création d'une activité, un lien secret est généré automatiquement ;
--  * le lien est donné aux 2 responsables de l'activité ; il ouvre UNIQUEMENT
--    la feuille d'appel de CETTE activité (rien d'autre sur le site) ;
--  * le lien ne fonctionne que de 1 h avant le début jusqu'à 3 h après la fin
--    (sans heure de fin : 4 h après le début) ;
--  * l'administrateur peut désactiver ou régénérer le lien à tout moment ;
--  * chaque modification de présence faite par ce lien est inscrite au journal ;
--  * le lien ne donne accès qu'aux prénoms/noms : jamais téléphone, e-mail, etc.
-- ============================================================

-- 1) Table des liens (aucune lecture directe depuis le navigateur)
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
create table if not exists public.activity_manager_links (
  activity_id uuid primary key references public.activities(id) on delete cascade,
  token       text not null unique default encode(gen_random_bytes(24), 'hex'),
  revoked     boolean not null default false,
  created_at  timestamptz not null default now(),
  last_used_at timestamptz
);
<<<<<<< HEAD
alter table public.activity_manager_links add column if not exists finished_at timestamptz;
alter table public.activity_manager_links add column if not exists finished_by text;
alter table public.activity_manager_links enable row level security;
-- Volontairement AUCUNE politique : tout passe par les fonctions ci-dessous.

-- Nom du responsable qui a pointé (rempli uniquement par les fonctions du lien)
alter table public.attendance add column if not exists recorded_by_name text;

create or replace function public.trg_attendance_actor()
returns trigger
language plpgsql set search_path = public
as $$
begin
  -- Toute modification qui ne vient pas du lien responsable (ex. l'admin corrige
  -- dans la page Présences) efface l'ancien nom pour ne pas afficher un faux « pointé par ».
  if coalesce(current_setting('mj.ml', true), '') <> '1' then
    new.recorded_by_name := null;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_attendance_actor on public.attendance;
create trigger trg_attendance_actor
  before insert or update on public.attendance
  for each row execute function public.trg_attendance_actor();

=======
alter table public.activity_manager_links enable row level security;
-- Volontairement AUCUNE politique : tout passe par les fonctions ci-dessous.

>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
-- 2) Un lien est créé automatiquement pour chaque nouvelle activité
create or replace function public.trg_create_manager_link()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.activity_manager_links (activity_id)
  values (new.id)
  on conflict (activity_id) do nothing;
  return new;
end;
$$;
<<<<<<< HEAD
=======

>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
drop trigger if exists trg_activities_manager_link on public.activities;
create trigger trg_activities_manager_link
  after insert on public.activities
  for each row execute function public.trg_create_manager_link();

<<<<<<< HEAD
=======
-- ... et pour les activités déjà existantes
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
insert into public.activity_manager_links (activity_id)
select id from public.activities
on conflict (activity_id) do nothing;

<<<<<<< HEAD
-- 3) Anciennes versions (signatures différentes) : supprimées pour qu'on ne puisse
--    pas contourner l'obligation de donner son nom ni le verrouillage.
drop function if exists public.ml_mark(text, uuid, text);
drop function if exists public.ml_scan(text, text);
drop function if exists public.ml_add_guest(text, text, text);
drop function if exists public.ml_remove_guest(text, uuid);
drop function if exists public.ml_open_activity(text);

-- 4) Outils internes
=======
-- 3) Fenêtre d'utilisation du lien : ok / early / late / cancelled
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
create or replace function public.ml_window_state(p_status text, p_start timestamptz, p_end timestamptz)
returns text
language plpgsql stable set search_path = public
as $$
begin
  if p_status = 'annulée' then
    return 'cancelled';
  end if;
  if now() < p_start - interval '1 hour' then
    return 'early';
  end if;
  if now() > coalesce(p_end, p_start + interval '4 hours') + interval '3 hours' then
    return 'late';
  end if;
  return 'ok';
end;
$$;

<<<<<<< HEAD
-- Nom du responsable nettoyé (60 caractères max, espaces simplifiés)
create or replace function public.ml_clean_actor(p text)
returns text
language sql immutable
as $$
  select left(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g'), 60);
$$;

-- Vérifie le lien et la fenêtre horaire. o_message est NULL quand le lien est utilisable.
create or replace function public.ml_open_activity(
  p_token text,
  out o_activity_id uuid,
  out o_message text,
  out o_locked boolean,
  out o_locked_by text
)
language plpgsql stable security definer set search_path = public
as $$
declare
  l       public.activity_manager_links%rowtype;
  a       public.activities%rowtype;
  v_state text;
begin
  o_locked := false;
  select * into l from public.activity_manager_links where token = p_token;
  if not found or l.revoked then
    o_message := 'Lien invalide ou désactivé.';
    return;
  end if;
  select * into a from public.activities where id = l.activity_id;
  v_state := public.ml_window_state(a.status::text, a.start_datetime, a.end_datetime);
  if v_state = 'cancelled' then
    o_message := 'Cette activité est annulée.';
  elsif v_state = 'early' then
    o_message := 'Le lien s''ouvre 1 heure avant le début.';
  elsif v_state = 'late' then
    o_message := 'Le lien est expiré : l''activité est terminée.';
  else
    o_activity_id := a.id;
    o_locked := (l.finished_at is not null);
    o_locked_by := l.finished_by;
  end if;
end;
$$;

-- 5) Feuille d'appel (lecture, sans connexion)
=======
-- 4) Feuille d'appel (appelée avec le lien, sans connexion)
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
create or replace function public.ml_sheet(p_token text)
returns json
language plpgsql stable security definer set search_path = public
as $$
declare
  l       public.activity_manager_links%rowtype;
  a       public.activities%rowtype;
  v_state text;
begin
  select * into l from public.activity_manager_links where token = p_token;
  if not found or l.revoked then
    return json_build_object('found', false);
  end if;

  select * into a from public.activities where id = l.activity_id;
  v_state := public.ml_window_state(a.status::text, a.start_datetime, a.end_datetime);

  if v_state <> 'ok' then
    return json_build_object('found', true, 'name', a.name, 'start', a.start_datetime, 'state', v_state);
  end if;

  return json_build_object(
    'found', true,
    'name',  a.name,
    'start', a.start_datetime,
    'state', 'ok',
<<<<<<< HEAD
    'description', a.description,
    'locked', (l.finished_at is not null),
    'locked_by', l.finished_by,
    'locked_at', l.finished_at,
=======
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
    'members', (
      select coalesce(json_agg(json_build_object(
               'id', m.id,
               'first_name', m.first_name,
               'last_name', m.last_name,
<<<<<<< HEAD
               'ufr', m.ufr,
=======
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
               'status', att.status::text
             ) order by m.last_name, m.first_name), '[]'::json)
      from public.members m
      left join public.attendance att
        on att.member_id = m.id and att.activity_id = a.id
      where m.status = 'active'
    )
  );
end;
$$;

<<<<<<< HEAD
-- 6) Marquer un membre (Présent / Absent)
create or replace function public.ml_mark(p_token text, p_member_id uuid, p_status text, p_actor text)
=======
-- 5) Marquer un membre (Présent / Absent / Excusé) avec le lien
create or replace function public.ml_mark(p_token text, p_member_id uuid, p_status text)
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
returns json
language plpgsql security definer set search_path = public
as $$
declare
<<<<<<< HEAD
  v_act       uuid;
  v_msg       text;
  v_locked    boolean;
  v_locked_by text;
  v_actor     text := public.ml_clean_actor(p_actor);
  m           public.members%rowtype;
begin
  if p_status not in ('Présent', 'Absent') then
    return json_build_object('ok', false, 'message', 'Statut invalide.');
  end if;
  if length(v_actor) < 2 then
    return json_build_object('ok', false, 'message', 'Indique ton nom avant de pointer.');
  end if;

  select o_activity_id, o_message, o_locked, o_locked_by
    into v_act, v_msg, v_locked, v_locked_by
    from public.ml_open_activity(p_token);
  if v_msg is not null then
    return json_build_object('ok', false, 'message', v_msg);
  end if;
  if v_locked then
    return json_build_object('ok', false, 'locked', true,
      'message', 'Appel terminé et verrouillé' || coalesce(' par ' || v_locked_by, '') || '.');
=======
  l       public.activity_manager_links%rowtype;
  a       public.activities%rowtype;
  m       public.members%rowtype;
  v_state text;
begin
  if p_status not in ('Présent', 'Absent', 'Excusé') then
    return json_build_object('ok', false, 'message', 'Statut invalide.');
  end if;

  select * into l from public.activity_manager_links where token = p_token;
  if not found or l.revoked then
    return json_build_object('ok', false, 'message', 'Lien invalide ou désactivé.');
  end if;

  select * into a from public.activities where id = l.activity_id;
  v_state := public.ml_window_state(a.status::text, a.start_datetime, a.end_datetime);
  if v_state = 'cancelled' then
    return json_build_object('ok', false, 'message', 'Cette activité est annulée.');
  elsif v_state = 'early' then
    return json_build_object('ok', false, 'message', 'Le lien s''ouvre 1 heure avant le début.');
  elsif v_state = 'late' then
    return json_build_object('ok', false, 'message', 'Le lien est expiré : l''activité est terminée.');
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
  end if;

  select * into m from public.members where id = p_member_id and status = 'active';
  if not found then
    return json_build_object('ok', false, 'message', 'Membre introuvable.');
  end if;

<<<<<<< HEAD
  perform set_config('mj.ml', '1', true);

  insert into public.attendance (activity_id, member_id, status, method, check_in_at, recorded_by, recorded_by_name)
  values (v_act, m.id, p_status::public.attendance_status, 'manual',
          case when p_status = 'Présent' then now() else null end, null, v_actor)
  on conflict (activity_id, member_id)
  do update set status           = excluded.status,
                method           = 'manual',
                check_in_at      = case when excluded.status = 'Présent'
                                        then coalesce(public.attendance.check_in_at, now())
                                        else null end,
                recorded_by_name = excluded.recorded_by_name,
                updated_at       = now();

  update public.activity_manager_links set last_used_at = now() where activity_id = v_act;

  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (null, 'attendance_via_manager_link', 'attendance', v_act,
          jsonb_build_object('by', v_actor, 'member_id', m.id,
                             'member', m.first_name || ' ' || m.last_name, 'status', p_status));
=======
  insert into public.attendance (activity_id, member_id, status, method, check_in_at, recorded_by)
  values (a.id, m.id, p_status::public.attendance_status, 'manual',
          case when p_status = 'Présent' then now() else null end, null)
  on conflict (activity_id, member_id)
  do update set status      = excluded.status,
                method      = 'manual',
                check_in_at = case when excluded.status = 'Présent'
                                   then coalesce(public.attendance.check_in_at, now())
                                   else null end,
                updated_at  = now();

  update public.activity_manager_links set last_used_at = now() where activity_id = a.id;

  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (null, 'attendance_via_manager_link', 'attendance', a.id,
          jsonb_build_object('member_id', m.id,
                             'member', m.first_name || ' ' || m.last_name,
                             'status', p_status));
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819

  return json_build_object('ok', true, 'status', p_status);
end;
$$;

<<<<<<< HEAD
-- 7) Scan de la carte d'un membre (le QR contient le jeton personnel du membre)
create or replace function public.ml_scan(p_token text, p_card_token text, p_actor text)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_act       uuid;
  v_msg       text;
  v_locked    boolean;
  v_locked_by text;
  v_actor     text := public.ml_clean_actor(p_actor);
  m           public.members%rowtype;
  v_status    text;
begin
  if length(v_actor) < 2 then
    return json_build_object('ok', false, 'message', 'Indique ton nom avant de pointer.');
  end if;

  select o_activity_id, o_message, o_locked, o_locked_by
    into v_act, v_msg, v_locked, v_locked_by
    from public.ml_open_activity(p_token);
  if v_msg is not null then
    return json_build_object('ok', false, 'message', v_msg);
  end if;
  if v_locked then
    return json_build_object('ok', false, 'locked', true,
      'message', 'Appel terminé et verrouillé' || coalesce(' par ' || v_locked_by, '') || '.');
  end if;

  select * into m from public.members where qr_token = p_card_token;
  if not found then
    return json_build_object('ok', false, 'message', 'Carte inconnue ou désactivée.');
  end if;
  if m.status <> 'active' then
    return json_build_object('ok', false, 'name', m.first_name || ' ' || m.last_name, 'ufr', m.ufr,
                             'message', 'Ancien membre : carte non valide.');
  end if;

  select status::text into v_status
  from public.attendance where activity_id = v_act and member_id = m.id;

  if v_status = 'Présent' then
    return json_build_object('ok', true, 'already', true, 'member_id', m.id, 'ufr', m.ufr,
                             'name', m.first_name || ' ' || m.last_name, 'message', 'Déjà pointé(e).');
  end if;

  perform set_config('mj.ml', '1', true);

  insert into public.attendance (activity_id, member_id, status, method, check_in_at, recorded_by, recorded_by_name)
  values (v_act, m.id, 'Présent', 'qr', now(), null, v_actor)
  on conflict (activity_id, member_id)
  do update set status = 'Présent', method = 'qr',
                check_in_at = coalesce(public.attendance.check_in_at, now()),
                recorded_by_name = excluded.recorded_by_name,
                updated_at = now();

  update public.activity_manager_links set last_used_at = now() where activity_id = v_act;

  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (null, 'attendance_scan_via_manager_link', 'attendance', v_act,
          jsonb_build_object('by', v_actor, 'member_id', m.id,
                             'member', m.first_name || ' ' || m.last_name, 'status', 'Présent'));

  return json_build_object('ok', true, 'already', false, 'member_id', m.id, 'ufr', m.ufr,
                           'name', m.first_name || ' ' || m.last_name, 'message', 'Présence enregistrée.');
end;
$$;

-- 8) Invités : liste (lecture possible même après verrouillage), ajout, retrait
create or replace function public.ml_guests(p_token text)
returns json
language plpgsql stable security definer set search_path = public
as $$
declare
  v_act uuid;
  v_msg text;
  v_locked boolean;
  v_locked_by text;
begin
  select o_activity_id, o_message, o_locked, o_locked_by
    into v_act, v_msg, v_locked, v_locked_by
    from public.ml_open_activity(p_token);
  if v_msg is not null then
    return json_build_object('ok', false, 'message', v_msg);
  end if;
  return json_build_object('ok', true, 'guests', (
    select coalesce(json_agg(json_build_object('id', g.id, 'first_name', g.first_name, 'last_name', g.last_name)
                             order by g.created_at), '[]'::json)
    from public.activity_guests g where g.activity_id = v_act
  ));
end;
$$;

create or replace function public.ml_add_guest(p_token text, p_first_name text, p_last_name text, p_actor text)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_act       uuid;
  v_msg       text;
  v_locked    boolean;
  v_locked_by text;
  v_actor     text := public.ml_clean_actor(p_actor);
  v_first     text := btrim(coalesce(p_first_name, ''));
  v_last      text := btrim(coalesce(p_last_name, ''));
begin
  if length(v_actor) < 2 then
    return json_build_object('ok', false, 'message', 'Indique ton nom avant d''ajouter un invité.');
  end if;

  select o_activity_id, o_message, o_locked, o_locked_by
    into v_act, v_msg, v_locked, v_locked_by
    from public.ml_open_activity(p_token);
  if v_msg is not null then
    return json_build_object('ok', false, 'message', v_msg);
  end if;
  if v_locked then
    return json_build_object('ok', false, 'locked', true,
      'message', 'Appel terminé et verrouillé' || coalesce(' par ' || v_locked_by, '') || '.');
  end if;
  if v_first = '' or v_last = '' or length(v_first) > 80 or length(v_last) > 80 then
    return json_build_object('ok', false, 'message', 'Nom et prénom obligatoires (80 caractères maximum).');
  end if;

  insert into public.activity_guests (activity_id, first_name, last_name, created_by)
  values (v_act, v_first, v_last, null);

  update public.activity_manager_links set last_used_at = now() where activity_id = v_act;

  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (null, 'guest_added_via_manager_link', 'guests', v_act,
          jsonb_build_object('by', v_actor, 'guest', v_first || ' ' || v_last));

  return json_build_object('ok', true);
exception when unique_violation then
  return json_build_object('ok', false, 'message', 'Cette personne est déjà dans la liste de cette activité.');
end;
$$;

create or replace function public.ml_remove_guest(p_token text, p_guest_id uuid, p_actor text)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_act       uuid;
  v_msg       text;
  v_locked    boolean;
  v_locked_by text;
  v_actor     text := public.ml_clean_actor(p_actor);
  v_name      text;
begin
  if length(v_actor) < 2 then
    return json_build_object('ok', false, 'message', 'Indique ton nom avant de retirer un invité.');
  end if;

  select o_activity_id, o_message, o_locked, o_locked_by
    into v_act, v_msg, v_locked, v_locked_by
    from public.ml_open_activity(p_token);
  if v_msg is not null then
    return json_build_object('ok', false, 'message', v_msg);
  end if;
  if v_locked then
    return json_build_object('ok', false, 'locked', true,
      'message', 'Appel terminé et verrouillé' || coalesce(' par ' || v_locked_by, '') || '.');
  end if;

  delete from public.activity_guests
  where id = p_guest_id and activity_id = v_act
  returning first_name || ' ' || last_name into v_name;

  if v_name is null then
    return json_build_object('ok', false, 'message', 'Invité introuvable.');
  end if;

  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (null, 'guest_removed_via_manager_link', 'guests', v_act,
          jsonb_build_object('by', v_actor, 'guest', v_name));

  return json_build_object('ok', true);
end;
$$;

-- 9) Terminer l'appel : verrouille la feuille
create or replace function public.ml_finish(p_token text, p_actor text)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_act       uuid;
  v_msg       text;
  v_locked    boolean;
  v_locked_by text;
  v_actor     text := public.ml_clean_actor(p_actor);
begin
  if length(v_actor) < 2 then
    return json_build_object('ok', false, 'message', 'Indique ton nom avant de terminer l''appel.');
  end if;

  select o_activity_id, o_message, o_locked, o_locked_by
    into v_act, v_msg, v_locked, v_locked_by
    from public.ml_open_activity(p_token);
  if v_msg is not null then
    return json_build_object('ok', false, 'message', v_msg);
  end if;
  if v_locked then
    return json_build_object('ok', true, 'already', true, 'locked_by', v_locked_by);
  end if;

  update public.activity_manager_links
     set finished_at = now(), finished_by = v_actor
   where activity_id = v_act;

  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (null, 'attendance_finished_via_manager_link', 'attendance', v_act,
          jsonb_build_object('by', v_actor));

  return json_build_object('ok', true, 'locked_by', v_actor);
end;
$$;

-- 10) Côté administration (connecté) : voir / régénérer / désactiver / rouvrir
=======
-- 6) Côté administration (connecté) : voir / régénérer / désactiver le lien
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
create or replace function public.get_manager_link(p_activity_id uuid)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  l public.activity_manager_links%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Réservé aux administrateurs et aux responsables.';
  end if;
  insert into public.activity_manager_links (activity_id)
  values (p_activity_id)
  on conflict (activity_id) do nothing;
  select * into l from public.activity_manager_links where activity_id = p_activity_id;
<<<<<<< HEAD
  return json_build_object('token', l.token, 'revoked', l.revoked, 'last_used_at', l.last_used_at,
                           'finished_at', l.finished_at, 'finished_by', l.finished_by);
=======
  return json_build_object('token', l.token, 'revoked', l.revoked, 'last_used_at', l.last_used_at);
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
end;
$$;

create or replace function public.regenerate_manager_link(p_activity_id uuid)
returns json
language plpgsql security definer set search_path = public
as $$
declare
<<<<<<< HEAD
  l public.activity_manager_links%rowtype;
=======
  v_token text := encode(gen_random_bytes(24), 'hex');
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
begin
  if not public.is_staff() then
    raise exception 'Réservé aux administrateurs et aux responsables.';
  end if;
  update public.activity_manager_links
<<<<<<< HEAD
     set token = encode(gen_random_bytes(24), 'hex'), revoked = false, last_used_at = null
   where activity_id = p_activity_id
   returning * into l;
  return json_build_object('token', l.token, 'revoked', l.revoked, 'last_used_at', l.last_used_at,
                           'finished_at', l.finished_at, 'finished_by', l.finished_by);
=======
     set token = v_token, revoked = false, last_used_at = null
   where activity_id = p_activity_id;
  return json_build_object('token', v_token, 'revoked', false, 'last_used_at', null);
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
end;
$$;

create or replace function public.set_manager_link_revoked(p_activity_id uuid, p_revoked boolean)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Réservé aux administrateurs et aux responsables.';
  end if;
  update public.activity_manager_links set revoked = p_revoked where activity_id = p_activity_id;
end;
$$;

<<<<<<< HEAD
create or replace function public.reopen_manager_link(p_activity_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Réservé aux administrateurs et aux responsables.';
  end if;
  update public.activity_manager_links
     set finished_at = null, finished_by = null
   where activity_id = p_activity_id;
  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (auth.uid(), 'attendance_reopened', 'attendance', p_activity_id, '{}'::jsonb);
end;
$$;

-- 11) Droits
revoke all on function public.trg_attendance_actor()                          from public, anon, authenticated;
revoke all on function public.trg_create_manager_link()                       from public, anon, authenticated;
revoke all on function public.ml_window_state(text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.ml_clean_actor(text)                            from public, anon, authenticated;
revoke all on function public.ml_open_activity(text)                          from public, anon, authenticated;

revoke all on function public.ml_sheet(text)                                  from public;
revoke all on function public.ml_mark(text, uuid, text, text)                 from public;
revoke all on function public.ml_scan(text, text, text)                       from public;
revoke all on function public.ml_guests(text)                                 from public;
revoke all on function public.ml_add_guest(text, text, text, text)            from public;
revoke all on function public.ml_remove_guest(text, uuid, text)               from public;
revoke all on function public.ml_finish(text, text)                           from public;
grant execute on function public.ml_sheet(text)                               to anon, authenticated;
grant execute on function public.ml_mark(text, uuid, text, text)             to anon, authenticated;
grant execute on function public.ml_scan(text, text, text)                   to anon, authenticated;
grant execute on function public.ml_guests(text)                             to anon, authenticated;
grant execute on function public.ml_add_guest(text, text, text, text)        to anon, authenticated;
grant execute on function public.ml_remove_guest(text, uuid, text)           to anon, authenticated;
grant execute on function public.ml_finish(text, text)                       to anon, authenticated;

revoke all on function public.get_manager_link(uuid)                          from public, anon;
revoke all on function public.regenerate_manager_link(uuid)                   from public, anon;
revoke all on function public.set_manager_link_revoked(uuid, boolean)         from public, anon;
revoke all on function public.reopen_manager_link(uuid)                       from public, anon;
grant execute on function public.get_manager_link(uuid)                       to authenticated;
grant execute on function public.regenerate_manager_link(uuid)                to authenticated;
grant execute on function public.set_manager_link_revoked(uuid, boolean)      to authenticated;
grant execute on function public.reopen_manager_link(uuid)                    to authenticated;
=======
-- 7) Droits
revoke all on function public.trg_create_manager_link()                      from public, anon, authenticated;
revoke all on function public.ml_window_state(text, timestamptz, timestamptz) from public;
revoke all on function public.ml_sheet(text)                                  from public;
revoke all on function public.ml_mark(text, uuid, text)                       from public;
revoke all on function public.get_manager_link(uuid)                          from public, anon;
revoke all on function public.regenerate_manager_link(uuid)                   from public, anon;
revoke all on function public.set_manager_link_revoked(uuid, boolean)         from public, anon;

grant execute on function public.ml_window_state(text, timestamptz, timestamptz) to anon, authenticated;
grant execute on function public.ml_sheet(text)                               to anon, authenticated;
grant execute on function public.ml_mark(text, uuid, text)                    to anon, authenticated;
grant execute on function public.get_manager_link(uuid)                       to authenticated;
grant execute on function public.regenerate_manager_link(uuid)                to authenticated;
grant execute on function public.set_manager_link_revoked(uuid, boolean)      to authenticated;
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
