-- Affiche la FILIÈRE dans le lien d'appel (feuille d'appel des responsables).
-- À exécuter une seule fois dans Supabase > SQL Editor.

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
    'description', a.description,
    'locked', (l.finished_at is not null),
    'locked_by', l.finished_by,
    'locked_at', l.finished_at,
    'members', (
      select coalesce(json_agg(json_build_object(
               'id', m.id,
               'first_name', m.first_name,
               'last_name', m.last_name,
               'ufr', m.ufr,
               'study_field', m.study_field,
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
    return json_build_object('ok', false, 'name', m.first_name || ' ' || m.last_name, 'ufr', m.ufr, 'study_field', m.study_field,
                             'message', 'Ancien membre : carte non valide.');
  end if;

  select status::text into v_status
  from public.attendance where activity_id = v_act and member_id = m.id;

  if v_status = 'Présent' then
    return json_build_object('ok', true, 'already', true, 'member_id', m.id, 'ufr', m.ufr, 'study_field', m.study_field,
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

  return json_build_object('ok', true, 'already', false, 'member_id', m.id, 'ufr', m.ufr, 'study_field', m.study_field,
                           'name', m.first_name || ' ' || m.last_name, 'message', 'Présence enregistrée.');
end;
$$;