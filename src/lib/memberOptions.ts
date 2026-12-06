// Listes de choix du formulaire d'inscription (identiques à celles de la fiche membre
// et aux valeurs acceptées par supabase/member_signup.sql).
export const SEXES = ["Masculin", "Féminin"];
export const POSTES = ["CA", "CTC", "CL", "CIPS", "SANTE", "ACTION SOCIALE", "PF", "Membre simple"];
export const UFRS = ["SAT", "SJP", "SEFS", "SEG", "S2ATA", "CRAC", "IPSL", "2S", "Formation", "LSH", "Autre"];
export const NIVEAUX = ["Licence 1", "Licence 2", "Licence 3", "Master 1", "Master 2", "Doctorat 1", "Doctorat 2", "Doctorat 3", "Docteur", "Autre"];
export const GROUPES_SANGUINS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

// Téléphone : chiffres, espaces, + ( ) . - (6 à 30 caractères)
export const PHONE_RE = /^[0-9+ ().-]{6,30}$/;
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;