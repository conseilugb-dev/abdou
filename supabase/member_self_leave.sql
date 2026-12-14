-- ============================================================
-- DÉPART D'UN MEMBRE VIA LE LIEN DE MISE À JOUR
-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor > New query > Run
-- (peut être relancé sans risque)
--
-- Nécessite : member_self_update.sql ET member_archive.sql déjà exécutés.
--
--  * le membre s'identifie (e-mail + téléphone, comme pour la mise à jour),
--    puis déclare qu'il a quitté le Conseil ;
--  * sa fiche passe en « inactive » (ancien membre) : rien n'est supprimé,
--    l'historique de présences est conservé ;
--  * la date d'archivage est remplie automatiquement, le motif est facultatif ;
--  * un responsable peut le réactiver depuis Membres > Anciens membres.
-- ============================================================

create or replace function public.selfupdate_leave(p_token text, p_email text, p_phone text, p_reason text)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  c        record;
  m        public.members%rowtype;
  v_reason text := left(btrim(coalesce(p_reason, '')), 150);
  v_full   text;
begin
  select * into c from public._selfupdate_check(p_token, p_email, p_phone);
  if c.o_state <> 'ok' then
    return json_build_object('ok', false, 'code', c.o_state, 'message', public._selfupdate_message(c.o_state));
  end if;

  select * into m from public.members where id = c.o_member for update;
  if m.status <> 'active' then
    return json_build_object('ok', true, 'already', true);
  end if;

  v_full := 'Départ déclaré par le membre (lien de mise à jour)'
            || case when v_reason <> '' then ' : ' || v_reason else '' end;

  update public.members
     set status = 'inactive',
         archive_reason = left(v_full, 200),
         updated_at = now()
   where id = c.o_member;

  update public.member_update_links
     set last_used_at = now()
   where id = c.o_link;

  insert into public.audit_logs (user_id, action, module, record_id, details)
  values (null, 'member_self_leave', 'members', c.o_member,
          jsonb_build_object('source', 'self_update_link',
                             'member', m.first_name || ' ' || m.last_name,
                             'reason', nullif(v_reason, '')));

  return json_build_object('ok', true, 'already', false);
end;
$$;

revoke all on function public.selfupdate_leave(text, text, text, text) from public;
grant execute on function public.selfupdate_leave(text, text, text, text) to anon, authenticated;