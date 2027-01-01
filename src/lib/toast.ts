import { useEffect } from "react";

// Notifications globales : toast.success("…"), toast.error("…"), toast.info("…") depuis n'importe quel fichier.
export type ToastKind = "success" | "error" | "info";
export type ToastItem = { id: number; kind: ToastKind; text: string };

type Listener = (t: ToastItem) => void;
const listeners = new Set<Listener>();
let seq = 0;

function push(kind: ToastKind, text: string) {
  const t = text.trim();
  if (!t) return;
  const item = { id: ++seq, kind, text: t };
  listeners.forEach((l) => l(item));
}

export const toast = {
  success: (text: string) => push("success", text),
  error: (text: string) => push("error", text),
  info: (text: string) => push("info", text),
};

export const onToast = (l: Listener) => { listeners.add(l); return () => { listeners.delete(l); }; };

const ERR_RE = /impossible|erreur|échec|echec|refus|invalide|incorrect|introuvable|non enregistr|indisponible|interdit|trop de/i;

// Affiche en notification tout message texte qui apparaît dans un composant (ex. « Lien copié »).
export function useToastOn(text: string | null | undefined) {
  useEffect(() => {
    if (!text) return;
    if (ERR_RE.test(text)) toast.error(text); else toast.success(text);
  }, [text]);
}
