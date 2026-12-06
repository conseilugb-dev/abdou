-- ============================================================
-- INVITÉS : NUMÉRO DE TÉLÉPHONE (FACULTATIF)
-- À exécuter UNE FOIS dans Supabase > SQL Editor > New query > Run
-- (peut être relancé sans risque) — AVANT de mettre le site à jour.
--
--  * ajoute la colonne « phone » aux invités (vide = pas de numéro) ;
--  * le lien responsable (ml_add_guest / ml_guests) accepte et renvoie le numéro ;
--  * le numéro est un contact personnel : seuls les administrateurs et les
--    responsables connectés peuvent lire la table des invités.
-- Nécessite : activity_guests.sql et manager_links.sql déjà exécutés.
-- ============================================================

alter table public.activity_guests add column if not exists phone text;

alter table public.activity_guests drop constraint if exists activity_guests_phone_chk;
alter table public.activity_guests
  add constraint activity_guests_phone_chk
  check (phone is null or phone ~ '^[0-9+ ().-]{6,30}$');

-- Lecture réservée au personnel (le numéro de téléphone est une donnée personnelle)
drop policy if exists guests_auth_read on public.activity_guests;
drop policy if exists guests_staff_read on public.activity_guests;
create policy guests_staff_read on public.activity_guests
  for select to authenticated using (public.is_staff());

-- Ancienne version (sans numéro) supprimée pour éviter toute ambiguïté
drop function if exists public.ml_add_guest(text, text, text, text);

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
    select coalesce(json_agg(json_build_object('id', g.id, 'first_name', g.first_name, 'last_name', g.last_name, 'phone', g.phone)
                             order by g.created_at), '[]'::json)
    from public.activity_guests g where g.activity_id = v_act
  ));
end;
$$;

create or replace function public.ml_add_guest(p_token text, p_first_name text, p_last_name text, p_phone text, p_actor text)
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
  v_phone     text := nullif(btrim(coalesce(p_phone, '')), '');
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
  if v_phone is not null and v_phone !~ '^[0-9+ ().-]{6,30}$' then
    return json_build_object('ok', false, 'message', 'Numéro de téléphone invalide (chiffres, espaces et + uniquement).');
  end if;

  insert into public.activity_guests (activity_id, first_name, last_name, phone, created_by)
  values (v_act, v_first, v_last, v_phone, null);

  update public.activity_manager_links set last_used_at = now() where activity_id = v_act;

  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (null, 'guest_added_via_manager_link', 'guests', v_act,
          jsonb_build_object('by', v_actor, 'guest', v_first || ' ' || v_last));

  return json_build_object('ok', true);
exception when unique_violation then
  return json_build_object('ok', false, 'message', 'Cette personne est déjà dans la liste de cette activité.');
end;
$$;

revoke all on function public.ml_guests(text)                                   from public;
revoke all on function public.ml_add_guest(text, text, text, text, text)        from public;
grant execute on function public.ml_guests(text)                                to anon, authenticated;
grant execute on function public.ml_add_guest(text, text, text, text, text)     to anon, authenticated;