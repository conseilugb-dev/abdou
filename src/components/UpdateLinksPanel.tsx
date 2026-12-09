import { FormEvent, useCallback, useEffect, useState } from "react";
import { Link2, Share2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import { siteUrl } from "../lib/site";

type Lnk = { id: string; token: string; label: string | null; created_at: string; expires_at: string; last_used_at: string | null; updates_count: number };

const fmt = (v: string) => new Date(v).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
const fmtDay = (v: string) => new Date(v).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const urlOf = (token: string) => `${siteUrl()}/ma-fiche/${token}`;
const textOf = (l: Lnk) =>
  `Salam, mets à jour ta fiche de membre (tu auras besoin de ton e-mail et de ton numéro de téléphone enregistrés au Conseil) : ${urlOf(l.token)}`;
const hint = (message: string) =>
  /does not exist|schema cache|could not find|relation/i.test(message)
    ? "Fonction pas encore installée : lancez supabase/member_self_update.sql dans Supabase (SQL Editor)."
    : message;

// Onglet « Mise à jour des fiches » : liens que les membres utilisent pour corriger leurs propres informations.
export default function UpdateLinksPanel() {
  const [links, setLinks] = useState<Lnk[] | null>(null);
  const [label, setLabel] = useState("");
  const [days, setDays] = useState(14);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from("member_update_links")
      .select("id,token,label,created_at,expires_at,last_used_at,updates_count")
      .eq("revoked", false)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(50);
    if (err) { setError(hint(err.message)); setLinks([]); return; }
    setLinks((data as Lnk[]) || []);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError("");
    setMsg("");
    const expires_at = new Date(Date.now() + days * 86400000).toISOString();
    const { error: err } = await supabase.from("member_update_links").insert({ label: label.trim() || null, expires_at });
    setCreating(false);
    if (err) { setError(hint(err.message)); return; }
    setLabel("");
    setMsg(`Lien créé, valable ${days} jours. Tu peux l'envoyer à tous les membres concernés.`);
    await load();
  }

  async function copy(l: Lnk) {
    try { await navigator.clipboard.writeText(urlOf(l.token)); setMsg("Lien copié ✔"); }
    catch { setMsg("Copie impossible sur ce navigateur."); }
  }
  async function share(l: Lnk) {
    try { await navigator.share({ title: "Mise à jour de la fiche membre", text: textOf(l) }); } catch { /* annulé */ }
  }
  async function revoke(l: Lnk) {
    if (!window.confirm("Désactiver ce lien ? Il ne marchera plus.")) return;
    const { error: err } = await supabase.from("member_update_links").update({ revoked: true }).eq("id", l.id);
    if (err) setError(hint(err.message)); else { setMsg("Lien désactivé."); await load(); }
  }

  return (
    <div>
      {error && <div className="error-box" role="alert" style={{ marginBottom: 12 }}>{error}</div>}

      <h3 style={{ margin: "4px 0 6px" }}>Créer un lien de mise à jour</h3>
      <p className="muted" style={{ margin: "0 0 8px", fontSize: 14 }}>
        Chaque membre ouvre le lien, saisit <b>son e-mail et son téléphone</b> (les deux doivent correspondre à sa fiche), retrouve sa fiche,
        modifie ce qui est autorisé puis confirme. Ce lien peut être envoyé à plusieurs membres.
      </p>
      <p className="muted" style={{ margin: "0 0 12px", fontSize: 13 }}>
        <b>Modifiable :</b> e-mail, téléphone, logement, chambre, filière, niveau, UFR, groupe sanguin, boursier, maladie/allergies.
        <br /><b>Non modifiable :</b> nom, prénom, sexe, poste. Chaque modification est inscrite au journal.
      </p>
      <form onSubmit={create} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={{ flex: "1 1 200px", minWidth: 0, margin: 0 }}>
          <span style={{ fontSize: 12.5 }}>Nom du lien <span className="muted" style={{ display: "inline" }}>(facultatif)</span></span>
          <input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder="Ex. Mise à jour décembre" autoComplete="off" />
        </label>
        <label style={{ margin: 0 }}>
          <span style={{ fontSize: 12.5 }}>Valable</span>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>7 jours</option>
            <option value={14}>14 jours</option>
            <option value={30}>30 jours</option>
          </select>
        </label>
        <button className="primary" disabled={creating}><Link2 size={16} style={{ verticalAlign: "-3px", marginRight: 6 }} />{creating ? "Création…" : "Générer un lien"}</button>
      </form>

      <h3 style={{ margin: "18px 0 4px" }}>Liens actifs{links ? ` (${links.length})` : ""}</h3>
      {links === null && <p role="status">Chargement…</p>}
      {links && links.length === 0 && !error && <p className="muted" style={{ margin: 0 }}>Aucun lien actif. Génère-en un ci-dessus.</p>}
      {links?.map((l) => (
        <div key={l.id} style={{ borderBottom: "1px solid var(--line-soft)", padding: "9px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{l.label || "Lien sans nom"}</div>
              <div className="muted" style={{ fontSize: 12 }}>
                expire le {fmtDay(l.expires_at)} · {l.updates_count} mise(s) à jour{l.last_used_at ? ` · dernière le ${fmt(l.last_used_at)}` : ""}
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" className="primary" onClick={() => void copy(l)}>Copier</button>
              <a className="secondary" target="_blank" rel="noreferrer" style={{ textDecoration: "none" }} href={`https://wa.me/?text=${encodeURIComponent(textOf(l))}`}>WhatsApp</a>
              {canShare && <button type="button" className="secondary" aria-label="Partager" onClick={() => void share(l)}><Share2 size={16} /></button>}
              <button type="button" className="secondary" onClick={() => void revoke(l)}>Désactiver</button>
            </div>
          </div>
        </div>
      ))}

      {msg && <p role="status" style={{ margin: "10px 0 0", fontSize: 13.5, fontWeight: 600 }}>{msg}</p>}
    </div>
  );
}