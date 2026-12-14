// Filières officielles par UFR (utilisées dans l'inscription, la mise à jour de la fiche et la fiche membre).
// Pour ajouter une filière : l'ajouter ici ET dans supabase/filiere_list.sql (mise en forme automatique).
export const FILIERES_PAR_UFR: Record<string, string[]> = {
  "SAT": [
    "Informatique – Systèmes d'information",
    "Informatique – Réseaux",
    "Mathématiques appliquées",
    "Physique appliquée",
    "Mathématiques appliquées aux sciences sociales (MASS)",
    "Mathématiques appliquées à la finance",
    "Génie informatique",
    "Réseaux et télécommunications",
    "Méthodes Informatiques Appliquées à la Gestion des Entreprises",
    "Énergies renouvelables",
    "Ingénierie électronique et télécommunication (MIETEL)",
    "Océan-Atmosphère-Climat et Chimie de l'Eau (OA2CE)",
    "Modélisation mathématique",
    "Modèles statistiques",
    "Cryptologie, codage et sécurité",
    "Sciences des données (Data Science)",
    "Développement de systèmes d'information",
    "Réseaux et systèmes distribués",
    "Gestion de données et ingénierie logicielle"
  ],
  "SEG": [
    "Sciences économiques",
    "Analyse économique et quantitative",
    "Économétrie bancaire et financière",
    "Sciences de gestion",
    "Management",
    "Finance-Comptabilité",
    "Agro-Business",
    "Développement et Management des Unités Commerciales (DMUC)",
    "Méthodes Informatiques Appliquées à la Gestion des Entreprises",
    "Gestion",
    "Gestion et informatique de l'entreprise",
    "Entrepreneuriat et accompagnement",
    "Étude, recherche et conseil en management",
    "Analyse économique et politiques de développement"
  ],
  "SJP": [
    "Droit public",
    "Droit privé",
    "Science politique",
    "Assistance juridique (LIPAJ)",
    "Assistant juridique et juriste-conseil",
    "Droit économique des affaires",
    "Droit public général",
    "Droit de la décentralisation et gestion des collectivités locales",
    "Études internationales",
    "Politique publique, gouvernance et développement durable",
    "Ingénierie juridique",
    "Ingénierie fiscale",
    "Contentieux",
    "Droit du cyberespace africain",
    "Juriste d'affaires"
  ],
  "CRAC": [
    "Communication",
    "Infographie",
    "Langues et cultures africaines",
    "Métiers des arts et de la culture",
    "Socio-anthropologie",
    "Art dramatique",
    "Métiers du patrimoine",
    "Gestion du patrimoine",
    "Médiation culturelle",
    "Sciences sociales des religions",
    "Communication des entreprises et organisations",
    "Communication publique et territoriale",
    "Communication multimédia et technologies numériques",
    "Communication marketing et publicité",
    "Réalisation documentaire",
    "Gestion des industries culturelles",
    "Patrimoine culturel immatériel"
  ],
  "LSH": [
    "Anglais",
    "Espagnol",
    "Français",
    "Langues étrangères appliquées",
    "Affaires et commerce international",
    "Tourisme",
    "Géographie",
    "Écosystèmes et environnement",
    "Espaces et sociétés",
    "Sociologie",
    "Famille et éducation",
    "Développement",
    "Travail et organisations",
    "Assistanat",
    "Secrétariat médical",
    "Assistanat administratif",
    "Traduction et interprétation",
    "Management des entreprises touristiques et hôtelières",
    "Ingénierie de développement local",
    "Ornithologie, conservation et développement"
  ],
  "S2ATA": [
    "Productions végétales et agronomie (PVA)",
    "Productions animales et élevage (PAE)",
    "Aquaculture (AQUA)",
    "Technologies agro-alimentaires (T2A)",
    "Production et transformation des produits agricoles (PTPA)",
    "Prévention et gestion des risques liés à la sécurité alimentaire (PGRSA)"
  ],
  "SEFS": [
    "Sciences de l'éducation",
    "Sciences et techniques des activités physiques et sportives (STAPS)",
    "Éducation et motricité",
    "Management du sport",
    "Droit du sport",
    "Nutrition du sport",
    "Informatique du sport"
  ],
  "2S": [
    "Sciences infirmières",
    "Sciences obstétricales",
    "Techniques médicales",
    "Biophysique",
    "Biophotonique et imagerie moléculaire",
    "Santé publique et médecine sociale",
    "Alimentation, nutrition et santé",
    "Médecine",
    "Chirurgie générale"
  ],
  "IPSL": [
    "Cycle préparatoire intégré (CPI)",
    "Génie civil",
    "Génie informatique et télécommunication (GIT)",
    "Génie électromécanique (GEM)"
  ]
};

export const FILIERE_AUTRE = "Autre filière";

// Filières proposées pour une UFR (liste vide : saisie libre, ex. « Formation » ou « Autre »).
export const filieresFor = (ufr: string | null | undefined): string[] => FILIERES_PAR_UFR[(ufr || "").trim()] ?? [];
export const allFilieres = (): string[] => [...new Set(Object.values(FILIERES_PAR_UFR).flat())];