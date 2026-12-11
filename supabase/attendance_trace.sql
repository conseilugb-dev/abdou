-- ============================================================
-- QUI A POINTÉ ? (scan, coché à la main, auto-pointage, lien responsable)
-- À exécuter UNE FOIS dans Supabase > SQL Editor > New query > Run
-- (peut être relancé sans risque)
--
-- Pour chaque pointage on sait maintenant :
--   * le MODE :  Scan (carte QR)  |  Coché à la main  |  Auto-pointage (le membre
--                lui-même avec le QR de l'activité)  |  via le lien responsable ;
--   * l'AUTEUR : le compte connecté qui a pointé, ou le nom saisi sur le lien responsable.
--
-- L'auteur est enregistré par la BASE (impossible à falsifier depuis le navigateur) :
-- c'est la dernière personne qui a changé le statut (Présent / Absent) du membre.
-- Les pointages faits AVANT cette mise à jour n'ont pas d'auteur connu pour les
-- « cochés » (le mode, lui, était déjà enregistré).
-- Nécessite : schema.sql (et manager_links.sql pour les liens responsables).
-- ============================================================

alter table public.attendance add column if not exists recorded_by_name text;

-- 1) L'auteur est posé par la base, jamais par le navigateur
create or replace function public.trg_attendance_stamp()
returns trigger
language plpgsql set search_path = public
as $$
begin
  -- On ne touche à l'auteur que si le statut ou le mode change réellement :
  -- re-cliquer sur « Présent » alors que c'est déjà fait ne « vole » pas le pointage.
  if tg_op = 'INSERT'
     or new.status is distinct from old.status
     or new.method is distinct from old.method then
    if coalesce(current_setting('mj.ml', true), '') = '1' then
      new.recorded_by := null;            -- lien responsable : c'est le nom saisi qui compte
    elsif auth.uid() is not null then
      new.recorded_by := auth.uid();      -- compte connecté (page Présences, scan de carte)
    else
      new.recorded_by := null;            -- auto-pointage du membre (QR de l'activité)
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_attendance_stamp on public.attendance;
create trigger trg_attendance_stamp
  before insert or update on public.attendance
  for each row execute function public.trg_attendance_stamp();

revoke all on function public.trg_attendance_stamp() from public, anon, authenticated;

-- 2) Le journal d'une activité (réservé aux administrateurs et responsables)
--    source : scan | scan_lien | auto | coche | coche_lien | coche_inconnu
create or replace function public.activity_attendance_log(p_activity_id uuid)
returns json
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Réservé aux administrateurs et aux responsables.';
  end if;

  return (
    select coalesce(json_agg(json_build_object(
             'member_id', a.member_id,
             'status',    a.status::text,
             'method',    a.method,
             'source',    case
                            when a.method = 'qr'  and a.recorded_by is not null      then 'scan'
                            when a.method = 'qr'  and a.recorded_by_name is not null then 'scan_lien'
                            when a.method = 'qr'                                     then 'auto'
                            when a.recorded_by is not null                           then 'coche'
                            when a.recorded_by_name is not null                      then 'coche_lien'
                            else 'coche_inconnu'
                          end,
             'by',        coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
                                   p.email, a.recorded_by_name),
             'at',        coalesce(a.check_in_at, a.updated_at)
           ) order by a.updated_at), '[]'::json)
    from public.attendance a
    left join public.profiles p on p.id = a.recorded_by
    where a.activity_id = p_activity_id
  );
end;
$$;

revoke all on function public.activity_attendance_log(uuid) from public, anon;
grant execute on function public.activity_attendance_log(uuid) to authenticated;