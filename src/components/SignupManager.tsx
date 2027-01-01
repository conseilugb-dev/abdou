import { FormEvent, useCallback, useEffect, useState } from "react";
import { useToastOn } from "../lib/toast";
import { createPortal } from "react-dom";
import { Link2, Share2, UserPlus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { siteUrl } from "../lib/site";
import UpdateLinksPanel from "./UpdateLinksPanel";

type Lnk = { id: string; token: string; label: string | null; created_at: string };
type Req = {
  id: string; first_name: string; last_name: string; email: string; phone: string;
  locality: string; room_number: string | null; study_field: string | null; study_level: string | null;
  ufr: string | null; blood_group: string | null; gender: string | null; scholarship: string | null;
  function_name: string | null; medical_notes: string | null; duplicate_note: string | null; created_at: string;
};

const fmt = (v: string) => new Date(v).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
const urlOf = (token: string) => `${siteUrl()}/inscription/${token}`;
const textOf = (l: Lnk) =>
  `${l.label ? `Salam ${l.label}, i` : "I"}nscris-toi comme nouveau membre en remplissant ce formulaire (lien personnel, à usage unique) : ${urlOf(l.token)}`;
const hint = (message: string) =>
  /does not exist|schema cache|could not find|relation/i.test(message)
    ? "Fonction pas encore installée : lancez supabase/member_signup.sql dans Supabase (SQL Editor)."
    : message;

// Bouton « Inscription par lien » + fenêtre : un lien à usage unique par personne, et les demandes à valider.
export default function SignupManager({ onChanged }: { onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(0);

  const refreshCount = useCallback(async () => {
    const { count } = await supabase.from("member_requests").select("id", { count: "exact", head: true }).eq("status", "pending");
    setPending(count || 0);
  }, []);

  // Le compteur se met à jour tout seul (toutes les 30 s et quand on revient sur la page)
  useEffect(() => {
    void refreshCount();
    const timer = window.setInterval(() => void refreshCount(), 30000);
    const onShow = () => { if (document.visibilityState === "visible") void refreshCount(); };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, [refreshCount]);

  return (
    <>
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        <UserPlus size={18} /> Liens à partager
        {pending > 0 && (
          <span aria-label={`${pending} demande(s) en attente`} style={{ background: "#b42318", color: "#fff", borderRadius: 99, padding: "1px 8px", fontSize: 12, fontWeight: 800, marginLeft: 6 }}>
            {pending}
          </span>
        )}
      </button>
      {open && (
        <Modal
          onClose={() => { setOpen(false); void refreshCount(); }}
          onApproved={() => { onChanged(); void refreshCount(); }}
          onCountChange={setPending}
        />
      )}
    </>
  );
}

function Modal({ onClose, onApproved, onCountChange }: { onClose: () => void; onApproved: () => void; onCountChange: (n: number) => void }) {
  const [links, setLinks] = useState<Lnk[] | null>(null);
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [label, setLabel] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  useToastOn(msg);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notStaff, setNotStaff] = useState(false);
  const [tab, setTab] = useState<"signup" | "update">("signup");
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const loadLinks = useCallback(async () => {
    const { data, error: err } = await supabase
      .from("member_signup_links")
      .select("id,token,label,created_at")
      .is("used_at", null)
      .eq("revoked", false)
      .order("created_at", { ascending: false })
      .limit(50);
    if (err) { setError(hint(err.message)); setLinks([]); return; }
    setLinks((data as Lnk[]) || []);
  }, []);

  const loadReqs = useCallback(async () => {
    const { data, error: err } = await supabase.from("member_requests").select("*").eq("status", "pending").order("created_at");
    if (err) { setError(hint(err.message)); setReqs([]); return; }
    setReqs((data as Req[]) || []);
    onCountChange((data || []).length);
  }, [onCountChange]);

  useEffect(() => {
    void loadLinks();
    void loadReqs();
    const timer = window.setInterval(() => { void loadLinks(); void loadReqs(); }, 20000); // actualisation automatique
    return () => window.clearInterval(timer);
  }, [loadLinks, loadReqs]);

  // Seuls les comptes administrateur / responsable (actifs) peuvent voir les demandes
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: u }) => {
      if (!u.user) return;
      const { data } = await supabase.from("profiles").select("role,is_active").eq("id", u.user.id).maybeSingle();
      setNotStaff(!(data && data.is_active && (data.role === "admin" || data.role === "responsable")));
    });
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError("");
    setMsg("");
    const { error: err } = await supabase.from("member_signup_links").insert({ label: label.trim() || null });
    setCreating(false);
    if (err) { setError(hint(err.message)); return; }
    setLabel("");
    setMsg("Lien créé : envoie-le à la personne. Il expirera dès qu'elle aura envoyé sa demande.");
    await loadLinks();
  }

  async function copy(l: Lnk) {
    try { await navigator.clipboard.writeText(urlOf(l.token)); setMsg("Lien copié ✔"); }
    catch { setMsg("Copie impossible sur ce navigateur."); }
  }
  async function share(l: Lnk) {
    try { await navigator.share({ title: "Inscription nouveau membre", text: textOf(l) }); } catch { /* annulé */ }
  }
  async function revoke(l: Lnk) {
    if (!window.confirm("Désactiver ce lien ? Il ne marchera plus.")) return;
    const { error: err } = await supabase.from("member_signup_links").update({ revoked: true }).eq("id", l.id);
    if (err) setError(hint(err.message)); else { setMsg("Lien désactivé."); await loadLinks(); }
  }

  async function decide(r: Req, approve: boolean) {
    const nom = `${r.first_name} ${r.last_name}`;
    const warn = r.duplicate_note ? `⚠ ${r.duplicate_note}\n\n` : "";
    if (!window.confirm(approve ? `${warn}Ajouter ${nom} aux membres ?` : `Refuser la demande de ${nom} ? Elle sera retirée de la liste.`)) return;
    setBusyId(r.id);
    setError("");
    const { data, error: err } = await supabase.rpc(approve ? "approve_member_request" : "reject_member_request", { p_id: r.id });
    setBusyId(null);
    const res = data as { ok: boolean; message?: string } | null;
    if (err || !res?.ok) { setError(res?.message || hint(err?.message || "Action impossible.")); await loadReqs(); return; }
    setMsg(approve ? `${nom} a été ajouté(e) aux membres.` : "Demande refusée.");
    await loadReqs();
    if (approve) onApproved();
  }

  const detail = (name: string, value: string | null) => (value ? <div key={name}><span className="muted">{name} : </span>{value}</div> : null);

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ width: "min(680px,100%)", maxHeight: "92vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Liens à partager</h2>
          <button type="button" className="icon-btn" aria-label="Fermer" onClick={onClose}>×</button>
        </div>

        <div role="tablist" style={{ display: "flex", gap: 8, margin: "0 0 14px", flexWrap: "wrap" }}>
          <button type="button" role="tab" aria-selected={tab === "signup"} className={tab === "signup" ? "primary" : "secondary"} onClick={() => setTab("signup")}>
            Nouveaux membres{reqs && reqs.length > 0 ? ` (${reqs.length})` : ""}
          </button>
          <button type="button" role="tab" aria-selected={tab === "update"} className={tab === "update" ? "primary" : "secondary"} onClick={() => setTab("update")}>
            Mise à jour des fiches
          </button>
        </div>

        {tab === "update" ? <UpdateLinksPanel /> : (
        <>
        {error && <div className="error-box" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
        {notStaff && (
          <div className="error-box" role="alert" style={{ marginBottom: 12 }}>
            Ton compte n'est pas administrateur ni responsable (ou il est désactivé) : tu ne peux ni créer de liens ni voir les demandes,
            même s'il y en a. Demande à un administrateur de corriger ton rôle dans la page Utilisateurs.
          </div>
        )}

        <h3 style={{ margin: "4px 0 6px" }}>1. Créer un lien pour une personne</h3>
        <p className="muted" style={{ margin: "0 0 10px", fontSize: 14 }}>
          Chaque lien est <b>à usage unique</b> : dès que la personne a envoyé sa demande, il expire. Sa demande arrive ci-dessous et
          <b> n'est ajoutée aux membres qu'après ta validation</b>.
        </p>
        <form onSubmit={create} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label style={{ flex: "1 1 220px", minWidth: 0, margin: 0 }}>
            <span style={{ fontSize: 12.5 }}>Pour qui ? <span className="muted" style={{ display: "inline" }}>(facultatif, pour t'y retrouver)</span></span>
            <input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder="Ex. Awa Fall" autoComplete="off" />
          </label>
          <button className="primary" disabled={creating}><Link2 size={16} style={{ verticalAlign: "-3px", marginRight: 6 }} />{creating ? "Création…" : "Générer un lien"}</button>
        </form>

        <h3 style={{ margin: "18px 0 4px" }}>Liens en attente d'utilisation{links ? ` (${links.length})` : ""}</h3>
        {links === null && <p role="status">Chargement…</p>}
        {links && links.length === 0 && !error && <p className="muted" style={{ margin: 0 }}>Aucun lien en attente. Génère-en un ci-dessus.</p>}
        {links?.map((l) => (
          <div key={l.id} style={{ borderBottom: "1px solid var(--line-soft)", padding: "9px 0" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{l.label || "Lien sans nom"}</div>
                <div className="muted" style={{ fontSize: 12 }}>créé le {fmt(l.created_at)}</div>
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

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, margin: "22px 0 6px" }}>
          <h3 style={{ margin: 0 }}>2. Demandes à valider{reqs ? ` (${reqs.length})` : ""}</h3>
          <button type="button" className="secondary" onClick={() => { setMsg(""); void loadReqs(); void loadLinks(); }}>Actualiser</button>
        </div>
        {reqs === null && <p role="status">Chargement…</p>}
        {reqs && reqs.length === 0 && !error && <p className="muted" style={{ margin: 0 }}>Aucune demande en attente.</p>}
        {reqs?.map((r) => (
          <div key={r.id} style={{ borderBottom: "1px solid var(--line-soft)", padding: "10px 0" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700 }}>{r.first_name} {r.last_name}</div>
                {r.duplicate_note && <div style={{ color: "#b42318", fontSize: 12.5, fontWeight: 700 }}>⚠ {r.duplicate_note}</div>}
                <div className="muted" style={{ fontSize: 12.5 }}>
                  {[r.phone, r.ufr, r.study_level].filter(Boolean).join(" · ")} — reçue le {fmt(r.created_at)}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button type="button" className="secondary" onClick={() => setOpenId(openId === r.id ? null : r.id)}>{openId === r.id ? "Masquer" : "Détails"}</button>
                <button type="button" className="primary" disabled={busyId === r.id} onClick={() => void decide(r, true)}>Valider</button>
                <button type="button" className="secondary" disabled={busyId === r.id} onClick={() => void decide(r, false)}>Refuser</button>
              </div>
            </div>
            {openId === r.id && (
              <div style={{ margin: "8px 0 0", fontSize: 13.5, display: "grid", gap: 2 }}>
                {detail("Email", r.email)}{detail("Logement", r.locality)}{detail("Chambre", r.room_number)}
                {detail("Filière", r.study_field)}{detail("Niveau", r.study_level)}{detail("UFR", r.ufr)}
                {detail("Sexe", r.gender)}{detail("Groupe sanguin", r.blood_group)}{detail("Boursier", r.scholarship)}
                {detail("Poste(s)", r.function_name)}{detail("Maladie / allergies", r.medical_notes)}
              </div>
            )}
          </div>
        ))}

        </>
        )}

        <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Fermer</button></div>
      </div>
    </div>,
    document.body
  );
}