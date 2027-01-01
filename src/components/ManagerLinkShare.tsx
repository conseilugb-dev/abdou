import { useEffect, useState } from "react";
import { useToastOn } from "../lib/toast";
import { Share2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import { siteUrl } from "../lib/site";

type Info = {
  token: string;
  revoked: boolean;
  last_used_at: string | null;
  finished_at?: string | null;
  finished_by?: string | null;
  auto_locked?: boolean;
  auto_close_at?: string | null;
};

type Props = {
  activity: { id: string; name: string; start_datetime: string };
  onClose: () => void;
};

const fmt = (v: string) => new Date(v).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });

export default function ManagerLinkShare({ activity, onClose }: Props) {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  useToastOn(msg);

  useEffect(() => {
    let alive = true;
    supabase.rpc("get_manager_link", { p_activity_id: activity.id }).then(({ data, error: err }) => {
      if (!alive) return;
      if (err) setError("Lien indisponible : " + err.message + " (as-tu exécuté supabase/manager_links.sql ?)");
      else setInfo(data as Info);
    });
    return () => {
      alive = false;
    };
  }, [activity.id]);

  const link = info ? `${siteUrl()}/m/${info.token}` : "";
  const text = `Lien pour faire l'appel — ${activity.name} (${fmt(activity.start_datetime)}) : ${link}`;
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const locked = !!info && (!!info.finished_at || !!info.auto_locked);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setMsg("Lien copié ✔");
    } catch {
      setMsg("Copie impossible : sélectionne le lien ci-dessus et copie-le à la main.");
    }
  }

  async function share() {
    try {
      await navigator.share({ title: `Appel — ${activity.name}`, text });
    } catch {
      /* partage annulé par l'utilisateur */
    }
  }

  async function run(action: () => Promise<{ error: { message: string } | null }>, ok: () => void) {
    setMsg("");
    const { error: err } = await action();
    if (err) setMsg(err.message);
    else ok();
  }

  function regenerate() {
    if (!window.confirm("Générer un nouveau lien ? L'ancien lien cessera immédiatement de fonctionner.")) return;
    setMsg("");
    supabase.rpc("regenerate_manager_link", { p_activity_id: activity.id }).then(({ data, error: err }) => {
      if (err) setMsg(err.message);
      else {
        setInfo((prev) => ({ ...(prev as Info), ...(data as Info) }));
        setMsg("Nouveau lien généré. Pense à le renvoyer aux responsables.");
      }
    });
  }

  function reopen() {
    if (!info || !window.confirm("Rouvrir l'appel ? Les responsables pourront de nouveau modifier les pointages avec leur lien.")) return;
    void run(
      async () => await supabase.rpc("reopen_manager_link", { p_activity_id: activity.id }),
      () => setInfo({ ...info, finished_at: null, finished_by: null, auto_locked: false })
    );
  }

  function toggle() {
    if (!info) return;
    void run(
      async () => await supabase.rpc("set_manager_link_revoked", { p_activity_id: activity.id, p_revoked: !info.revoked }),
      () => setInfo({ ...info, revoked: !info.revoked })
    );
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ width: "min(460px,100%)" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Lien à partager</h2>
          <button type="button" className="icon-btn" aria-label="Fermer" onClick={onClose}>×</button>
        </div>

        <p style={{ margin: "0 0 8px", fontWeight: 700 }}>{activity.name}</p>

        {error && <div className="error-box" role="alert">{error}</div>}
        {!info && !error && <p role="status">Chargement…</p>}

        {info && (
          <>
            <p className="muted" style={{ margin: "0 0 10px" }}>
              Envoie ce lien aux responsables de l'activité : il ouvre la feuille d'appel sans mot de passe, uniquement pour
              cette activité, de 1 h avant le début jusqu'à 3 h après la fin. Ne le publie pas.
            </p>

            {info.revoked && <div className="error-box" role="alert">Ce lien est désactivé.</div>}
            {!info.finished_at && info.auto_locked && (
              <div className="error-box" role="status">
                🔒 Appel clôturé automatiquement{info.auto_close_at ? ` le ${new Date(info.auto_close_at).toLocaleString("fr-FR")}` : ""}.
              </div>
            )}
            {info.finished_at && (
              <div className="error-box" role="status">
                🔒 Appel verrouillé par {info.finished_by || "un responsable"} le {new Date(info.finished_at).toLocaleString("fr-FR")}.
              </div>
            )}

            <input
              readOnly
              value={link}
              aria-label="Lien responsable"
              onFocus={(e) => e.currentTarget.select()}
              style={{ width: "100%", boxSizing: "border-box", fontSize: 12.5, marginBottom: 12 }}
            />

            <div style={{ display: "grid", gap: 8 }}>
              <button type="button" className="primary full" disabled={info.revoked} onClick={() => void copy()}>
                Copier le lien
              </button>
              <a
                className="secondary full"
                style={{ textDecoration: "none", textAlign: "center", pointerEvents: info.revoked ? "none" : undefined, opacity: info.revoked ? 0.5 : 1 }}
                target="_blank"
                rel="noreferrer"
                href={`https://wa.me/?text=${encodeURIComponent(text)}`}
              >
                Envoyer par WhatsApp
              </a>
              {canShare && (
                <button type="button" className="secondary full" disabled={info.revoked} onClick={() => void share()}>
                  <Share2 size={16} style={{ verticalAlign: "-3px", marginRight: 6 }} />
                  Partager…
                </button>
              )}
              {locked && (
                <button type="button" className="primary full" onClick={reopen}>Rouvrir l'appel</button>
              )}
              <button type="button" className="secondary full" onClick={toggle}>
                {info.revoked ? "Réactiver le lien" : "Désactiver le lien"}
              </button>
              <button type="button" className="secondary full" onClick={regenerate}>Générer un nouveau lien</button>
            </div>

            {msg && <p role="status" style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 600 }}>{msg}</p>}
            <p className="muted" style={{ margin: "10px 0 0", fontSize: 12 }}>
              {info.last_used_at ? `Dernière utilisation : ${new Date(info.last_used_at).toLocaleString("fr-FR")}` : "Jamais utilisé."}
            </p>
          </>
        )}
      </div>
    </div>
  );
}