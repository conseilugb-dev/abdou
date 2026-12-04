// Adresse publique du site : elle sert à fabriquer les liens (carte de membre, QR).
// Depuis « localhost » ou un réseau local, on utilise l'adresse en ligne, car un
// lien « localhost » ne s'ouvre pas sur le téléphone des membres.
export const PUBLIC_SITE_URL = "https://conseil-ugb-presence.netlify.app";

export function siteUrl(): string {
  const host = window.location.hostname;
  const local = /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  return local ? PUBLIC_SITE_URL : window.location.origin;
}





// Devise affichée dans le pied de page (police Fraunces, en italique).
// Remplace-la par la devise ou l'invocation de la commission ; mets "" pour la masquer.
export const MOTTO = "Noppi ,  teey , maandu ";

// ---------------------------------------------------------------------------
// Description d'une activité : un seul texte libre, enregistré dans la colonne
// `description` existante (aucun changement de base de données).
// ---------------------------------------------------------------------------

// Texte gris affiché dans le champ tant qu'il est vide.
export const DESCRIPTION_PLACEHOLDER = "1. Ordre du jour\n2. Notes\n3. Informations importantes";

// Texte lisible. Les descriptions enregistrées avec l'ancien format à titres « ## »
// sont converties en rubriques numérotées ; tout autre texte est gardé tel quel.
export function descriptionForDisplay(text: string | null | undefined): string {
  const src = (text || "").replace(/\r\n/g, "\n").trim();
  if (!src) return "";
  if (!/^##[ \t]*(ordre|note|info)/im.test(src)) return src;
  return src.replace(/^##[ \t]*(.+?)[ \t]*$/gm, (_m, title: string) => {
    const t = title.toLowerCase();
    if (t.startsWith("ordre")) return `1. ${title}`;
    if (t.startsWith("note")) return `2. ${title}`;
    if (t.startsWith("info")) return `3. ${title}`;
    return title;
  });
}

// Aperçu d'une ligne pour les listes.
export function descriptionPreview(text: string | null | undefined): string {
  return descriptionForDisplay(text).replace(/\s+/g, " ").trim();
}

// Texte complet (info-bulle).
export function descriptionToPlain(text: string | null | undefined): string {
  return descriptionForDisplay(text);
}