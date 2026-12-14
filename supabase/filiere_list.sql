-- ============================================================
-- LISTE OFFICIELLE DES FILIÈRES + MISE EN FORME AUTOMATIQUE
-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor > New query > Run
-- (peut être relancé sans risque ; REMPLACE filiere_format.sql)
--
--  * Si la filière saisie correspond à une filière de la liste (sans tenir compte des
--    majuscules/minuscules ni des espaces en trop), elle est enregistrée EXACTEMENT comme dans la liste
--    (ex. « informatique – réseaux » -> « Informatique – Réseaux », « DROIT PUBLIC » -> « Droit public »).
--  * Sinon (filière hors liste) : 1re lettre de chaque mot en majuscule, le reste en minuscules.
--  * Les filières DÉJÀ enregistrées sont corrigées ci-dessous.
-- ============================================================

create table if not exists public.official_filieres (
  name text primary key
);
alter table public.official_filieres enable row level security;  -- aucune politique : privée

delete from public.official_filieres;
insert into public.official_filieres (name) values
  ('Affaires et commerce international')
  ,('Agro-Business')
  ,('Alimentation, nutrition et santé')
  ,('Analyse économique et politiques de développement')
  ,('Analyse économique et quantitative')
  ,('Anglais')
  ,('Aquaculture (AQUA)')
  ,('Art dramatique')
  ,('Assistanat')
  ,('Assistanat administratif')
  ,('Assistance juridique (LIPAJ)')
  ,('Assistant juridique et juriste-conseil')
  ,('Biophotonique et imagerie moléculaire')
  ,('Biophysique')
  ,('Chirurgie générale')
  ,('Communication')
  ,('Communication des entreprises et organisations')
  ,('Communication marketing et publicité')
  ,('Communication multimédia et technologies numériques')
  ,('Communication publique et territoriale')
  ,('Contentieux')
  ,('Cryptologie, codage et sécurité')
  ,('Cycle préparatoire intégré (CPI)')
  ,('Droit de la décentralisation et gestion des collectivités locales')
  ,('Droit du cyberespace africain')
  ,('Droit du sport')
  ,('Droit privé')
  ,('Droit public')
  ,('Droit public général')
  ,('Droit économique des affaires')
  ,('Développement')
  ,('Développement de systèmes d''information')
  ,('Développement et Management des Unités Commerciales (DMUC)')
  ,('Entrepreneuriat et accompagnement')
  ,('Espaces et sociétés')
  ,('Espagnol')
  ,('Famille et éducation')
  ,('Finance-Comptabilité')
  ,('Français')
  ,('Gestion')
  ,('Gestion de données et ingénierie logicielle')
  ,('Gestion des industries culturelles')
  ,('Gestion du patrimoine')
  ,('Gestion et informatique de l''entreprise')
  ,('Génie civil')
  ,('Génie informatique')
  ,('Génie informatique et télécommunication (GIT)')
  ,('Génie électromécanique (GEM)')
  ,('Géographie')
  ,('Infographie')
  ,('Informatique du sport')
  ,('Informatique – Réseaux')
  ,('Informatique – Systèmes d''information')
  ,('Ingénierie de développement local')
  ,('Ingénierie fiscale')
  ,('Ingénierie juridique')
  ,('Ingénierie électronique et télécommunication (MIETEL)')
  ,('Juriste d''affaires')
  ,('Langues et cultures africaines')
  ,('Langues étrangères appliquées')
  ,('Management')
  ,('Management des entreprises touristiques et hôtelières')
  ,('Management du sport')
  ,('Mathématiques appliquées')
  ,('Mathématiques appliquées aux sciences sociales (MASS)')
  ,('Mathématiques appliquées à la finance')
  ,('Modèles statistiques')
  ,('Modélisation mathématique')
  ,('Médecine')
  ,('Médiation culturelle')
  ,('Méthodes Informatiques Appliquées à la Gestion des Entreprises')
  ,('Métiers des arts et de la culture')
  ,('Métiers du patrimoine')
  ,('Nutrition du sport')
  ,('Océan-Atmosphère-Climat et Chimie de l''Eau (OA2CE)')
  ,('Ornithologie, conservation et développement')
  ,('Patrimoine culturel immatériel')
  ,('Physique appliquée')
  ,('Politique publique, gouvernance et développement durable')
  ,('Production et transformation des produits agricoles (PTPA)')
  ,('Productions animales et élevage (PAE)')
  ,('Productions végétales et agronomie (PVA)')
  ,('Prévention et gestion des risques liés à la sécurité alimentaire (PGRSA)')
  ,('Réalisation documentaire')
  ,('Réseaux et systèmes distribués')
  ,('Réseaux et télécommunications')
  ,('Santé publique et médecine sociale')
  ,('Science politique')
  ,('Sciences de gestion')
  ,('Sciences de l''éducation')
  ,('Sciences des données (Data Science)')
  ,('Sciences et techniques des activités physiques et sportives (STAPS)')
  ,('Sciences infirmières')
  ,('Sciences obstétricales')
  ,('Sciences sociales des religions')
  ,('Sciences économiques')
  ,('Secrétariat médical')
  ,('Socio-anthropologie')
  ,('Sociologie')
  ,('Techniques médicales')
  ,('Technologies agro-alimentaires (T2A)')
  ,('Tourisme')
  ,('Traduction et interprétation')
  ,('Travail et organisations')
  ,('Économétrie bancaire et financière')
  ,('Écosystèmes et environnement')
  ,('Éducation et motricité')
  ,('Énergies renouvelables')
  ,('Étude, recherche et conseil en management')
  ,('Études internationales');

create or replace function public.fmt_study_field(p text)
returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  v_clean text := regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g');
  v_official text;
begin
  if v_clean = '' then return null; end if;
  select name into v_official from public.official_filieres where lower(name) = lower(v_clean) limit 1;
  if v_official is not null then return v_official; end if;
  return initcap(lower(v_clean));
end;
$$;

create or replace function public.trg_format_study_field()
returns trigger
language plpgsql set search_path = public
as $$
begin
  new.study_field := public.fmt_study_field(new.study_field);
  return new;
end;
$$;

-- Tables absentes (fonctionnalité pas encore installée) : ignorées
do $$
declare t text;
begin
  foreach t in array array['members', 'member_requests'] loop
    if to_regclass('public.' || t) is not null
       and exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = t and column_name = 'study_field') then
      execute format('drop trigger if exists trg_format_study_field on public.%I', t);
      execute format('create trigger trg_format_study_field before insert or update of study_field on public.%I for each row execute function public.trg_format_study_field()', t);
      execute format('update public.%I set study_field = public.fmt_study_field(study_field) where study_field is distinct from public.fmt_study_field(study_field)', t);
      raise notice 'Filières mises en forme : %', t;
    else
      raise notice 'Table % (ou colonne study_field) absente : ignorée', t;
    end if;
  end loop;
end $$;

