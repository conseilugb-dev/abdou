// Cotisation mensuelle : change ici le montant, le lien Wave ou le numéro si besoin.
export const COTISATION_MONTANT = 500;
export const WAVE_LIEN = "https://pay.wave.com/m/M_sn_DpimFDOPqK78/c/sn/";
export const WAVE_NUMERO = "78 394 15 09";
export const WAVE_MARCHAND = "Diop et Cons";

// Orange Money : simple numéro (pas de compte marchand, donc pas de QR de paiement).
export const OM_NUMERO = "78 394 15 09";
export const OM_NOM = "Abdou DIOP";
export type Methode = "wave" | "orange_money";
export const METHODE_LABEL: Record<string, string> = { wave: "Wave", orange_money: "Orange Money", cash: "Espèces" };
export const methodLabel = (m?: string | null) => METHODE_LABEL[m || "wave"] || "Wave";
