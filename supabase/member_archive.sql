-- ============================================================
-- ARCHIVES DES ANCIENS MEMBRES
-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor > New query > Run
-- (peut être relancé sans risque)
--
--  * un membre « ancien » (masqué) n'est jamais supprimé : il reste dans la base
--    avec tout son historique de présences ;
--  * on enregistre la DATE d'archivage (automatique) et un MOTIF facultatif ;
--  * réactiver un membre efface la date et le motif ;
--  * les archives se téléchargent en Excel depuis Membres > Anciens membres.
-- ============================================================

alter table public.members add column if not exists archived_at    timestamptz;
alter table public.members add column if not exists archive_reason text
  check (archive_reason is null or char_length(archive_reason) <= 200);

-- Anciens membres déjà masqués : on retient la dernière modification comme date d'archivage
update public.members
   set archived_at = updated_at
 where status = 'inactive' and archived_at is null;

-- Remplissage automatique de la date
create or replace function public.trg_members_archive()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if new.status = 'inactive' then
    if tg_op = 'INSERT' or old.status is distinct from 'inactive' or new.archived_at is null then
      new.archived_at := now();
    end if;
  else
    new.archived_at := null;
    new.archive_reason := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_members_archive on public.members;
create trigger trg_members_archive
  before insert or update on public.members
  for each row execute function public.trg_members_archive();

revoke all on function public.trg_members_archive() from public, anon, authenticated;

create index if not exists members_archived_idx on public.members (archived_at desc) where status = 'inactive';