import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, MessageCircle, Search } from "lucide-react";
import { supabase } from "../lib/supabase";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import { siteUrl } from "../lib/site";
import { COTISATION_MONTANT, WAVE_LIEN, WAVE_MARCHAND, WAVE_NUMERO } from "../lib/cotisation";

type M = { id: string; first_name: string; last_name: string; phone: string | null };
type Paid = { id: string; member_id: string; paid_at: string };

const STORAGE_KEY = "mj_cotisation_message";
const DEFAULT_MESSAGE =
  "Salam {prenom} 😊,\n\nC'est le moment de la cotisation de {mois} : {montant} FCFA.\n\nTu peux payer avec Wave (à {marchand}) en cliquant sur ce lien :\n{lien}\n\nSi le lien ne s'ouvre pas, ajoute ce numéro à tes contacts : {numero}.\n\nTu peux aussi voir tes versements et ta présence ici (avec ton numéro) :\n{espace}\n\nBarakallahu fik 🤲";

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  const t = new Date(y, m - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const shiftMonth = (key: string, delta: number) => {
  const [y, m] = key.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
};

function waNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 9) d = "221" + d;
  return d.length >= 11 ? d : null;
}

const fmtMoney = (n: number) => n.toLocaleString("fr-FR").replace(/\u202f/g, " ");

export default function Cotisations() {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [members, setMembers] = useState<M[]>([]);
  const [paid, setPaid] = useState<Paid[]>([]);
  const [declared, setDeclared] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<"unpaid" | "paid" | "all">("unpaid");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [template, setTemplate] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEY) || DEFAULT_MESSAGE; } catch { return DEFAULT_MESSAGE; }
  });

  const load = useCallback(async () => {
    setError("");
    const [mem, con] = await Promise.all([
      supabase.from("members").select("id,first_name,last_name,phone").eq("status", "active").order("last_name").order("first_name"),
      supabase.from("contributions").select("id,member_id,paid_at").eq("month", `${month}-01`),
    ]);
    if (mem.error) { setError(mem.error.message); return; }
    if (con.error) {
      setError(/does not exist|schema cache|relation/i.test(con.error.message)
        ? "La table des cotisations n'existe pas encore : lance cotisations.sql dans Supabase (SQL Editor)."
        : con.error.message);
      return;
    }
    const dec = await supabase.from("payment_declarations").select("member_id").eq("month", `${month}-01`);
    setDeclared(new Set(((dec.data as { member_id: string }[]) || []).map((x) => x.member_id)));
    setMembers((mem.data as M[]) || []);
    setPaid((con.data as Paid[]) || []);
  }, [month]);

  useEffect(() => { void load(); }, [load]);

  const paidMap = useMemo(() => new Map(paid.map((p) => [p.member_id, p])), [paid]);
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  const shown = useMemo(() => {
    const q = norm(query.trim());
    return members.filter((m) => {
      const isPaid = paidMap.has(m.id);
      if (tab === "unpaid" && isPaid) return false;
      if (tab === "paid" && !isPaid) return false;
      return !q || norm(`${m.first_name} ${m.last_name}`).includes(q);
    });
  }, [members, paidMap, tab, query]);

  const nPaid = members.filter((m) => paidMap.has(m.id)).length;
  const nUnpaid = members.length - nPaid;
  const rate = members.length ? Math.round((nPaid / members.length) * 100) : 0;

  async function togglePaid(m: M) {
    if (busyId) return;
    const existing = paidMap.get(m.id);
    if (existing && !confirm(`Annuler le paiement de ${m.first_name} ${m.last_name} pour ${monthLabel(month)} ?`)) return;
    setBusyId(m.id);
    setError("");
    const res = existing
      ? await supabase.from("contributions").delete().eq("id", existing.id)
      : await supabase.from("contributions").insert({ member_id: m.id, month: `${month}-01`, amount: COTISATION_MONTANT, method: "wave" });
    setBusyId("");
    if (res.error) { setError(res.error.message); return; }
    await load();
  }

  const fill = (m: M) =>
    template
      .replace(/\{prenom\}/gi, m.first_name)
      .replace(/\{mois\}/gi, monthLabel(month).toLowerCase())
      .replace(/\{montant\}/gi, fmtMoney(COTISATION_MONTANT))
      .replace(/\{lien\}/gi, WAVE_LIEN)
      .replace(/\{numero\}/gi, WAVE_NUMERO)
      .replace(/\{marchand\}/gi, WAVE_MARCHAND)
      .replace(/\{espace\}/gi, `${siteUrl()}/mon-espace`);

  const waHref = (m: M) => {
    const n = waNumber(m.phone);
    return n ? `https://wa.me/${n}?text=${encodeURIComponent(fill(m))}` : null;
  };

  function saveTemplate(v: string) {
    setTemplate(v);
    try { localStorage.setItem(STORAGE_KEY, v); } catch { /* non mémorisé */ }
  }

  async function copy(text: string, label: string) {
    try { await navigator.clipboard.writeText(text); setNote(`${label} copié(s) ✔`); }
    catch { setNote("Copie impossible sur ce navigateur."); }
    setTimeout(() => setNote(""), 2500);
  }

  const espaceUrl = `${siteUrl()}/mon-espace`;
  const groupMessage =
    `Salam à tous 🙏\n\nVoici votre ESPACE MEMBRE : vous y voyez vos informations, votre présence (assiduité), vos versements et le lien de paiement de la cotisation (${fmtMoney(COTISATION_MONTANT)} FCFA par mois, via Wave).\n\n👉 ${espaceUrl}\n\n1) Saisissez le numéro de téléphone que vous avez donné au Conseil.\n2) Vous ne figurez pas dans la liste ? Cliquez sur « Je ne figure pas : m'inscrire » et remplissez le formulaire.\n\nBarakallahu fik 🤲`;

  const unpaidList = members.filter((m) => !paidMap.has(m.id));
  const unpaidPhones = unpaidList.filter((m) => m.phone).map((m) => m.phone as string);

  return (
    <>
      <PageHeader
        title="Cotisations"
        description={`${fmtMoney(COTISATION_MONTANT)} FCFA par membre et par mois, à payer avec Wave.`}
      />

      {error && <div className="error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

      <div style={{ border: "1px solid var(--line)", borderRadius: 14, padding: 14, marginBottom: 16, background: "var(--brand-tint)" }}>
        <strong>Espace membre : lien à partager dans le groupe</strong>
        <p className="muted" style={{ margin: "4px 0 10px", fontSize: 13.5 }}>
          Chaque membre y entre son numéro de téléphone pour voir ses infos, sa présence, ses versements et payer avec Wave. S'il ne figure pas dans la liste, il peut s'inscrire depuis cette page.
        </p>
        <div style={{ wordBreak: "break-all", fontWeight: 600, marginBottom: 10 }}>{espaceUrl}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a className="primary" href={`https://wa.me/?text=${encodeURIComponent(groupMessage)}`} target="_blank" rel="noreferrer" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}>
            <MessageCircle size={15} /> Partager dans WhatsApp
          </a>
          <button type="button" className="secondary" onClick={() => copy(groupMessage, "Message du groupe")}>Copier le message du groupe</button>
          <button type="button" className="secondary" onClick={() => copy(espaceUrl, "Lien")}>Copier le lien</button>
          <a className="secondary" href={espaceUrl} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>Ouvrir l'espace</a>
        </div>
      </div>

      <div style={{ border: "1px solid var(--line)", borderRadius: 14, padding: 14, marginBottom: 16 }}>
        <strong>Lien pour la personne qui valide les paiements</strong>
        <p className="muted" style={{ margin: "4px 0 10px", fontSize: 13.5 }}>
          Protégé par un mot de passe (à lui donner séparément). Elle voit seulement la liste des paiements, valide et envoie le reçu sur WhatsApp.
        </p>
        <div style={{ wordBreak: "break-all", fontWeight: 600, marginBottom: 10 }}>{`${siteUrl()}/paiements`}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a className="primary" href={`https://wa.me/?text=${encodeURIComponent(`Salam, voici le lien pour vérifier et valider les paiements des cotisations :\n${siteUrl()}/paiements\n\nLe mot de passe te sera donné séparément. Après avoir vérifié un paiement dans Wave, appuie sur « Valider » : le reçu s'ouvre dans WhatsApp, prêt à envoyer au membre.`)}`} target="_blank" rel="noreferrer" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}>
            <MessageCircle size={15} /> Envoyer le lien sur WhatsApp
          </a>
          <button type="button" className="secondary" onClick={() => copy(`${siteUrl()}/paiements`, "Lien")}>Copier le lien</button>
          <a className="secondary" href={`${siteUrl()}/paiements`} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>Ouvrir la page</a>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <button type="button" className="secondary" onClick={() => setMonth(shiftMonth(month, -1))}>←</button>
        <strong style={{ minWidth: 160, textAlign: "center" }}>{monthLabel(month)}</strong>
        <button type="button" className="secondary" onClick={() => setMonth(shiftMonth(month, 1))}>→</button>
        {month !== monthKey(new Date()) && (
          <button type="button" className="secondary" onClick={() => setMonth(monthKey(new Date()))}>Ce mois-ci</button>
        )}
      </div>

      <div className="stats-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        <div className="stat-card"><span>Ont payé</span><strong style={{ color: "#18794e" }}>{nPaid}</strong></div>
        <div className="stat-card"><span>Pas encore payé</span><strong style={{ color: "#b42318" }}>{nUnpaid}</strong></div>
        <div className="stat-card"><span>Total encaissé</span><strong>{fmtMoney(nPaid * COTISATION_MONTANT)} F</strong></div>
        <div className="stat-card"><span>Taux de paiement</span><strong>{rate} %</strong></div>
      </div>

      <div style={{ border: "1px solid var(--line)", borderRadius: 14, padding: 14, marginBottom: 16 }}>
        <p className="muted" style={{ margin: "0 0 8px", fontSize: 13.5 }}>
          Les paiements Wave ne sont pas détectés automatiquement : quand tu vois un paiement dans ton application Wave, appuie sur « Marquer payé » pour le membre. Les relances partent depuis le bouton WhatsApp.
        </p>
        <label style={{ display: "block" }}>
          Message de relance <span className="muted">({"{prenom} {mois} {montant} {lien} {numero} {marchand} {espace}"})</span>
          <textarea rows={7} value={template} onChange={(e) => saveTemplate(e.target.value)} style={{ width: "100%" }} />
        </label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          <button type="button" className="secondary" onClick={() => saveTemplate(DEFAULT_MESSAGE)}>Message d'origine</button>
          <button type="button" className="secondary" disabled={!unpaidPhones.length} onClick={() => copy(unpaidPhones.join(", "), "Numéros")}>
            <Copy size={15} /> Copier les numéros des non-payeurs ({unpaidPhones.length})
          </button>
          <button type="button" className="secondary" onClick={() => copy(WAVE_LIEN, "Lien Wave")}>Copier le lien Wave</button>
          {note && <span className="muted" style={{ alignSelf: "center" }}>{note}</span>}
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        {([["unpaid", `Pas payé (${nUnpaid})`], ["paid", `Payé (${nPaid})`], ["all", `Tous (${members.length})`]] as const).map(([k, label]) => (
          <button key={k} type="button" className={tab === k ? "primary" : "secondary"} onClick={() => setTab(k)}>{label}</button>
        ))}
        <div className="input-icon" style={{ flex: 1, minWidth: 220 }}>
          <Search size={18} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un nom ou un prénom…" aria-label="Rechercher un membre" />
        </div>
      </div>

      {!shown.length && !error && <EmptyState compact icon="members" title={tab === "unpaid" ? "Tout le monde a payé 🎉" : "Aucun membre"} />}

      <div className="att-list">
        {shown.map((m) => {
          const p = paidMap.get(m.id);
          const href = waHref(m);
          return (
            <div className="att-row" key={m.id} style={{ opacity: busyId === m.id ? 0.6 : 1 }}>
              <div style={{ minWidth: 0 }}>
                <div className="att-name">{m.first_name} {m.last_name}</div>
                <div className="muted" style={{ fontSize: 13 }}>
                  {p ? `✔ Payé le ${new Date(p.paid_at).toLocaleDateString("fr-FR")}` : declared.has(m.id) ? "💬 A déclaré avoir payé (à vérifier)" : "Pas encore payé"}
                  {m.phone ? ` · ${m.phone}` : " · pas de numéro"}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0, flexWrap: "wrap" }}>
                {!p && href && (
                  <a className="secondary" href={href} target="_blank" rel="noreferrer" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <MessageCircle size={15} /> WhatsApp
                  </a>
                )}
                <button type="button" className={p ? "secondary" : "primary"} disabled={!!busyId} onClick={() => void togglePaid(m)}>
                  {p ? "Annuler" : "Marquer payé"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
