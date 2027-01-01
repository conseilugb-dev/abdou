import { FormEvent, useCallback, useEffect, useState } from "react";
import { useToastOn } from "../lib/toast";
import { Link2, Search, Share2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import { siteUrl } from "../lib/site";

type Mb = { id: string; first_name: string; last_name: string; ufr: string | null; phone: string | null; email: string | null };
type Follow = { done: Map<string, string>; left: number; members: Mb[] };
const waPhone = (p: string | null) => {
  const d = (p || "").replace(/\D/g, "");
  return d.length === 9 ? "221" + d : d.replace(/^00/, "");
};

type Lnk = { id: string; token: string; label: string | null; created_at: string; expires_at: string; last_used_at: string | null; updates_count: number };

const fmt = (v: string) => new Date(v).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
const fmtDay = (v: string) => new Date(v).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const urlOf = (token: string) => `${siteUrl()}/ma-fiche/${token}`;
const textOf = (l: Lnk) =>
  `Salam, mets à jour ta fiche de membre (tu auras besoin du numéro de téléphone enregistré au Conseil) : ${urlOf(l.token)}`;
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const mailText = (l: Lnk, first?: string) =>
  `Salam${first ? " " + first : ""},\n\nMerci de mettre à jour ta fiche de membre via ce lien (tu auras besoin du numéro de téléphone enregistré au Conseil) :\n${urlOf(l.token)}\n\nLe lien expire le ${fmtDay(l.expires_at)}.\n\nMerci !`;
const hint = (message: string) =>
  /does not exist|schema cache|could not find|relation/i.test(message)
    ? "Fonction pas encore installée : lancez supabase/member_self_update.sql dans Supabase (SQL Editor)."
    : message;

// Onglet « Mise à jour des fiches » : liens que les membres utilisent pour corriger leurs propres informations.
const FIELD_LABELS: Record<string, string> = {
  email: "E-mail", phone: "Téléphone", locality: "Logement", room_number: "Chambre", study_field: "Filière",
  study_level: "Niveau", ufr: "UFR", function_name: "Poste(s)", blood_group: "Groupe sanguin", scholarship: "Boursier",
  medical_notes: "Maladie / allergies",
};
type Chg = { id: string; created_at: string; details: { member?: string; changes?: Record<string, [string | null, string | null]> } | null };

// Liste des modifications faites par les membres via le lien : champ, ancienne valeur -> nouvelle valeur
function ChangesView({ q }: { q: string }) {
  const [rows, setRows] = useState<Chg[] | null>(null);
  const [err, setErr] = useState("");
  const [onlyField, setOnlyField] = useState("");
  const load = useCallback(async () => {
    const out: Chg[] = [];
    for (let from = 0; from < 3000; from += 1000) {
      const { data, error } = await supabase.from("audit_logs").select("id,created_at,details")
        .eq("action", "member_self_update").order("created_at", { ascending: false }).range(from, from + 999);
      if (error) { setErr(error.message); return; }
      out.push(...((data as Chg[]) || []));
      if (!data || data.length < 1000) break;
    }
    setRows(out);
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (err) return <p className="error-box" role="alert">{err}</p>;
  if (!rows) return <p role="status">Chargement…</p>;
  const needle = q.trim().toLowerCase();
  const shown = rows.filter((r) => {
    const ch = r.details?.changes || {};
    if (onlyField && !(onlyField in ch) && !((r.details as { fields?: string[] } | null)?.fields || []).includes(onlyField)) return false;
    return !needle || (r.details?.member || "").toLowerCase().includes(needle);
  });
  const val = (x: string | null | undefined) => (x === null || x === undefined || x === "" ? "—" : x);
  return (
    <>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "0 0 8px" }}>
        <select value={onlyField} onChange={(e) => setOnlyField(e.target.value)} aria-label="Filtrer par information" style={{ maxWidth: 260 }}>
          <option value="">Toutes les informations</option>
          {Object.entries(FIELD_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button type="button" className="secondary" onClick={() => void load()}>Actualiser</button>
        <span className="muted" style={{ fontSize: 13 }}>{shown.length} mise(s) à jour</span>
      </div>
      {shown.length === 0 && <p className="muted" style={{ margin: 0 }}>Aucune modification pour le moment.</p>}
      {shown.slice(0, 200).map((r) => {
        const ch = r.details?.changes || {};
        const keys = Object.keys(ch);
        return (
          <div key={r.id} style={{ borderBottom: "1px solid var(--line-soft)", padding: "9px 0" }}>
            <div><b>{r.details?.member || "Membre"}</b> <span className="muted" style={{ fontSize: 12.5 }}>le {fmt(r.created_at)}</span></div>
            {keys.map((k) => (
              <div key={k} style={{ fontSize: 14, overflowWrap: "anywhere" }}>
                <span className="muted">{FIELD_LABELS[k] || k} :</span> {val(ch[k]?.[0])} <b>→</b> <b>{val(ch[k]?.[1])}</b>
              </div>
            ))}
            {(r.details as { fields?: string[] } | null)?.fields?.includes("medical_notes") && (
              <div style={{ fontSize: 14 }}><span className="muted">{FIELD_LABELS.medical_notes} :</span> modifié (contenu non affiché)</div>
            )}
          </div>
        );
      })}
      {shown.length > 200 && <p className="muted" style={{ fontSize: 12.5 }}>200 premières mises à jour affichées : utilise la recherche ou le filtre.</p>}
    </>
  );
}

export default function UpdateLinksPanel() {
  const [links, setLinks] = useState<Lnk[] | null>(null);
  const [label, setLabel] = useState("");
  const [days, setDays] = useState(14);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  useToastOn(msg);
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

  // Suivi : qui a déjà mis sa fiche à jour (journal d'audit) et qui ne l'a pas encore fait
  const [follow, setFollow] = useState<Follow | null>(null);
  const [tab, setTab] = useState<"todo" | "done" | "changes">("todo");
  const [q, setQ] = useState("");
  const [sending, setSending] = useState(false);

  // Envoi automatique via la fonction Supabase « send-update-reminders » (Brevo)
  async function sendMails(link: Lnk, ids: string[], test: boolean) {
    if (sending) return;
    if (!test && !window.confirm(`Envoyer l'e-mail de mise à jour à ${ids.length} membre(s) ?`)) return;
    setSending(true);
    setError("");
    setMsg(test ? "Envoi du test…" : "Envoi en cours… ne ferme pas la page.");
    let sent = 0, failed = 0, skipped = 0, firstError = "";
    try {
      const batches: string[][] = test ? [[]] : [];
      if (!test) for (let i = 0; i < ids.length; i += 50) batches.push(ids.slice(i, i + 50));
      for (let b = 0; b < batches.length; b++) {
        const { data, error: err } = await supabase.functions.invoke("send-update-reminders", {
          body: { link_id: link.id, member_ids: batches[b], test, site: siteUrl() },
        });
        const d = data as { sent?: number; failed?: number; skipped?: number; first_error?: string | null; error?: string } | null;
        if (err || d?.error) {
          const notDeployed = /not found|Failed to send|FunctionsFetchError|404/i.test(err?.message || "");
          setError(d?.error || (notDeployed ? "Fonction d'envoi pas encore installée dans Supabase (voir le guide)." : "Envoi impossible : " + (err?.message || "erreur inconnue")));
          setMsg("");
          return;
        }
        sent += d?.sent ?? 0; failed += d?.failed ?? 0; skipped += d?.skipped ?? 0;
        if (d?.first_error && !firstError) firstError = d.first_error;
        if (!test && batches.length > 1) setMsg(`Envoi en cours… ${Math.min((b + 1) * 50, ids.length)} / ${ids.length}`);
      }
      setMsg(test
        ? (sent ? "Test envoyé à ton adresse ✔ Vérifie ta boîte (et les courriers indésirables)." : "")
        : `${sent} e-mail(s) envoyé(s)${failed ? ` · ${failed} échec(s)` : ""}${skipped ? ` · ${skipped} sans adresse valide` : ""}.`);
      if (failed || (test && !sent)) setError(`Certains envois ont échoué : ${firstError || "raison inconnue"}`);
    } finally {
      setSending(false);
    }
  }
  const loadFollow = useCallback(async () => {
    const members: Mb[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error: err } = await supabase
        .from("members").select("id,first_name,last_name,ufr,phone,email").eq("status", "active")
        .order("last_name").order("first_name").range(from, from + 999);
      if (err) { setError(hint(err.message)); return; }
      members.push(...((data as Mb[]) || []));
      if (!data || data.length < 1000) break;
    }
    const done = new Map<string, string>();
    let left = 0;
    for (let from = 0; ; from += 1000) {
      const { data, error: err } = await supabase
        .from("audit_logs").select("record_id,action,created_at").in("action", ["member_self_update", "member_self_leave"])
        .order("created_at", { ascending: false }).range(from, from + 999);
      if (err) { setError(hint(err.message)); return; }
      for (const r of (data as { record_id: string | null; action: string; created_at: string }[]) || []) {
        if (!r.record_id) continue;
        if (r.action === "member_self_leave") left++;
        else if (!done.has(r.record_id)) done.set(r.record_id, r.created_at); // la plus récente
      }
      if (!data || data.length < 1000) break;
    }
    setFollow({ done, left, members });
  }, []);
  useEffect(() => { void loadFollow(); }, [loadFollow]);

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
        Chaque membre ouvre le lien, saisit <b>son numéro de téléphone</b> (il doit correspondre à sa fiche), retrouve sa fiche,
        modifie ce qui est autorisé puis confirme. Ce lien peut être envoyé à plusieurs membres.
      </p>
      <p className="muted" style={{ margin: "0 0 12px", fontSize: 13 }}>
        <b>Modifiable :</b> e-mail, téléphone, logement, chambre, filière, niveau, UFR, poste(s), groupe sanguin, boursier, maladie/allergies.
        <br /><b>Non modifiable :</b> nom, prénom, sexe. Chaque modification est inscrite au journal.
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

      <h3 style={{ margin: "22px 0 4px" }}>Suivi des mises à jour</h3>
      {follow === null && <p role="status">Chargement…</p>}
      {follow && (() => {
        const done = follow.members.filter((m) => follow.done.has(m.id));
        const todo = follow.members.filter((m) => !follow.done.has(m.id));
        const needle = q.trim().toLowerCase();
        const list = (tab === "changes" ? [] : tab === "done" ? done : todo).filter((m) => !needle || `${m.first_name} ${m.last_name} ${m.last_name} ${m.first_name} ${m.ufr || ""} ${m.phone || ""} ${m.email || ""}`.toLowerCase().includes(needle));
        const link = links?.[0];
        return (
          <>
            <p className="muted" style={{ margin: "0 0 8px", fontSize: 13.5 }}>
              <b style={{ color: "#18794e" }}>{done.length}</b> membre(s) déjà mis à jour sur {follow.members.length} actifs
              {follow.members.length ? ` (${Math.round((done.length / follow.members.length) * 100)} %)` : ""}
              {follow.left > 0 ? ` · ${follow.left} ont déclaré leur départ` : ""}.
              Seules les fiches où quelque chose a changé sont comptées.
            </p>
            <div style={{ display: "flex", gap: 6, margin: "0 0 8px", flexWrap: "wrap" }}>
              <button type="button" className={tab === "todo" ? "primary" : "secondary"} onClick={() => setTab("todo")}>Pas encore ({todo.length})</button>
              <button type="button" className={tab === "done" ? "primary" : "secondary"} onClick={() => setTab("done")}>Déjà mis à jour ({done.length})</button>
              <button type="button" className={tab === "changes" ? "primary" : "secondary"} onClick={() => setTab("changes")}>Modifications</button>
              <button type="button" className="secondary" onClick={() => void loadFollow()}>Actualiser</button>
            </div>
            {tab === "todo" && (() => {
              const nums = todo.map((m) => waPhone(m.phone)).filter((p) => p.length >= 11).map((p) => "+" + p);
              return nums.length > 0 && (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "0 0 8px" }}>
                  <button type="button" className="secondary" onClick={() => {
                    void navigator.clipboard.writeText(nums.join(", ")).then(
                      () => setMsg(`${nums.length} numéros copiés ✔ Colle-les dans le champ destinataires de ton SMS (ou liste de diffusion WhatsApp), avec le message.`),
                      () => setMsg("Copie impossible sur ce navigateur."));
                  }}>Copier les numéros ({nums.length})</button>
                  <button type="button" className="secondary" onClick={() => {
                    void navigator.clipboard.writeText(nums.join("\n")).then(
                      () => setMsg(`${nums.length} numéros copiés, un par ligne ✔`),
                      () => setMsg("Copie impossible sur ce navigateur."));
                  }}>Un par ligne</button>
                  {link && <button type="button" className="secondary" onClick={() => {
                    void navigator.clipboard.writeText(textOf(link)).then(() => setMsg("Message SMS copié ✔"), () => setMsg("Copie impossible sur ce navigateur."));
                  }}>Copier le message SMS</button>}
                </div>
              );
            })()}
            {tab === "todo" && (() => {
              const emails = todo.map((m) => (m.email || "").trim()).filter((e) => EMAIL_OK.test(e));
              return emails.length > 0 && (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "0 0 8px" }}>
                  <button type="button" className="secondary" onClick={() => {
                    void navigator.clipboard.writeText(emails.join(", ")).then(
                      () => setMsg(`${emails.length} e-mails copiés ✔ Colle-les dans le champ « Cci » de ton e-mail, avec le message du lien.`),
                      () => setMsg("Copie impossible sur ce navigateur."));
                  }}>Copier les e-mails ({emails.length})</button>
                  {link && <button type="button" className="primary" disabled={sending} onClick={() => void sendMails(link, todo.filter((m) => EMAIL_OK.test((m.email || "").trim())).map((m) => m.id), false)}>
                    {sending ? "Envoi…" : `Envoyer à tous (${emails.length})`}</button>}
                  {link && <button type="button" className="secondary" disabled={sending} onClick={() => void sendMails(link, [], true)}>M'envoyer un test</button>}
                  {link && <button type="button" className="secondary" onClick={() => {
                    void navigator.clipboard.writeText(mailText(link)).then(() => setMsg("Message copié ✔"), () => setMsg("Copie impossible sur ce navigateur."));
                  }}>Copier le message</button>}
                </div>
              );
            })()}
            <div className="input-icon" style={{ marginBottom: 8 }}>
              <Search size={18} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un nom, prénom, UFR ou téléphone" autoComplete="off" aria-label="Chercher un membre" />
            </div>
            {tab === "changes" && <ChangesView q={q} />}
            {tab !== "changes" && list.length === 0 && <p className="muted" style={{ margin: 0 }}>{tab === "todo" ? "Personne à relancer 🎉" : "Aucun membre pour le moment."}</p>}
            {list.slice(0, 300).map((m) => (
              <div key={m.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, borderBottom: "1px solid var(--line-soft)", padding: "7px 0" }}>
                <div style={{ minWidth: 0 }}>
                  <span style={{ fontWeight: 600 }}>{m.first_name} {m.last_name}</span>
                  {m.ufr && <span className="muted" style={{ marginLeft: 8, fontSize: 12.5 }}>{m.ufr}</span>}
                  {tab === "todo" && m.phone && <div className="muted" style={{ fontSize: 12.5 }}>{m.phone}</div>}
                  {tab === "done" && <div className="muted" style={{ fontSize: 12 }}>le {fmt(follow.done.get(m.id)!)}</div>}
                </div>
                {tab === "todo" && link && (
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    {waPhone(m.phone).length >= 9 && (
                      <a className="secondary" target="_blank" rel="noreferrer" style={{ textDecoration: "none", whiteSpace: "nowrap" }}
                         href={`https://wa.me/${waPhone(m.phone)}?text=${encodeURIComponent(textOf(link))}`}>WhatsApp</a>
                    )}
                    {waPhone(m.phone).length >= 11 && (
                      <a className="secondary" style={{ textDecoration: "none", whiteSpace: "nowrap" }}
                         href={`sms:+${waPhone(m.phone)}?&body=${encodeURIComponent(textOf(link))}`}>SMS</a>
                    )}
                    {EMAIL_OK.test((m.email || "").trim()) && (
                      <a className="secondary" style={{ textDecoration: "none", whiteSpace: "nowrap" }}
                         href={`mailto:${(m.email || "").trim()}?subject=${encodeURIComponent("Mise à jour de ta fiche de membre")}&body=${encodeURIComponent(mailText(link, m.first_name))}`}>E-mail</a>
                    )}
                  </div>
                )}
              </div>
            ))}
            {list.length > 300 && <p className="muted" style={{ fontSize: 12.5 }}>300 premiers résultats affichés : utilise la recherche pour affiner.</p>}
          </>
        );
      })()}

      {msg && <p role="status" style={{ margin: "10px 0 0", fontSize: 13.5, fontWeight: 600 }}>{msg}</p>}
    </div>
  );
}