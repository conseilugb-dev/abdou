import { useEffect, useState } from "react";
import { CheckCircle2, Info, XCircle, X } from "lucide-react";
import { onToast, type ToastItem } from "../lib/toast";

// Notifications discrètes en bas de l'écran : se ferment seules, ou d'un clic.
export default function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => onToast((t) => {
    setItems((cur) => [...cur.filter((x) => x.text !== t.text).slice(-2), t]);
    window.setTimeout(() => setItems((cur) => cur.filter((x) => x.id !== t.id)), t.kind === "error" ? 4500 : 2500);
  }), []);

  if (!items.length) return null;
  return (
    <div className="tq-wrap" role="region" aria-label="Notifications" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`tq tq-${t.kind}`} role={t.kind === "error" ? "alert" : "status"} onClick={() => setItems((cur) => cur.filter((x) => x.id !== t.id))}>
          {t.kind === "success" ? <CheckCircle2 size={18} /> : t.kind === "error" ? <XCircle size={18} /> : <Info size={18} />}
          <span>{t.text}</span>
          <X size={14} className="tq-x" aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}
