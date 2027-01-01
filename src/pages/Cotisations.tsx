import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast, useToastOn } from "../lib/toast";
import { Check, XCircle, CheckCircle2, ChevronLeft, ChevronRight, Clock, Copy, ExternalLink, FileDown, FileSpreadsheet, Link2, MessageCircle, Percent, Search, Send, ShieldCheck, Wallet } from "lucide-react";
import * as XLSX from "xlsx";
import { downloadPdf } from "../lib/report";
import { supabase } from "../lib/supabase";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import Avatar from "../components/Avatar";
import WaveQrCard from "../components/WaveQrCard";
import { siteUrl } from "../lib/site";
import { COTISATION_MONTANT, WAVE_LIEN, WAVE_MARCHAND, WAVE_NUMERO, methodLabel } from "../lib/cotisation";

type M = { id: string; first_name: string; last_name: string; phone: string | null };
type Paid = { id: string; member_id: string; paid_at: string; amount: number };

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
  const [declared, setDeclared] = useState<Map<string, string>>(new Map());
  const [tab, setTab] = useState<"unpaid" | "paid" | "all">("unpaid");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  useToastOn(note);
  const showToast = (text: string, err = false) => (err ? toast.error(text) : toast.success(text));
  const [template, setTemplate] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEY) || DEFAULT_MESSAGE; } catch { return DEFAULT_MESSAGE; }
  });

  const load = useCallback(async () => {
    setError("");
    const [mem, con] = await Promise.all([
      supabase.from("members").select("id,first_name,last_name,phone").eq("status", "active").order("last_name").order("first_name"),
      supabase.from("contributions").select("id,member_id,paid_at,amount").eq("month", `${month}-01`),
    ]);
    if (mem.error) { setError(mem.error.message); return; }
    if (con.error) {
      setError(/does not exist|schema cache|relation/i.test(con.error.message)
        ? "La table des cotisations n'existe pas encore : lance cotisations.sql dans Supabase (SQL Editor)."
        : con.error.message);
      return;
    }
    const dec = await supabase.from("payment_declarations").select("member_id,method").eq("status", "pending").eq("month", `${month}-01`);
    setDeclared(new Map(((dec.data as { member_id: string; method?: string }[]) || []).map((x) => [x.member_id, x.method || "wave"] as [string, string])));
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
  const collected = paid.reduce((t, p) => t + (p.amount || 0), 0);
  const rate = members.length ? Math.round((nPaid / members.length) * 100) : 0;

  async function act(m: M, fn: "staff_confirm_payment" | "staff_reject_payment" | "staff_cancel_payment", okMsg: string) {
    setBusyId(m.id);
    setError("");
    const { data, error: err } = await supabase.rpc(fn, { p_member: m.id, p_month: month });
    setBusyId("");
    const r = data as { ok?: boolean; message?: string; receipt_no?: string } | null;
    if (err || !r?.ok) {
      setError(r?.message || (err && /function|schema cache|does not exist/i.test(err.message) ? "Action non activée : lance paiements_controle.sql dans Supabase." : err?.message) || "Action impossible.");
      return;
    }
    setNote(r.receipt_no ? `${okMsg} Reçu N° ${r.receipt_no}` : okMsg);
    setTimeout(() => setNote(""), 3500);
    await load();
  }

  function confirmPayment(m: M, declaredByMember: boolean) {
    if (busyId) return;
    const who = `${m.first_name} ${m.last_name}`;
    const q = declaredByMember
      ? `${who} dit avoir payé ${fmtMoney(COTISATION_MONTANT)} FCFA pour ${monthLabel(month)}.\n\nAs-tu retrouvé ce paiement dans ton application ${methodLabel(declared.get(m.id))} ?\nConfirmer le paiement ?`
      : `${who} n'a pas déclaré de paiement.\n\nAs-tu retrouvé son paiement de ${fmtMoney(COTISATION_MONTANT)} FCFA dans Wave ou Orange Money ?\nConfirmer le paiement de ${monthLabel(month)} ?`;
    if (confirm(q)) void act(m, "staff_confirm_payment", `Paiement de ${m.first_name} confirmé.`);
  }
  function rejectPayment(m: M) {
    if (busyId) return;
    if (confirm(`Refuser la déclaration de ${m.first_name} ${m.last_name} ?\nIl verra que son paiement n'a pas été retrouvé et pourra réessayer.`)) void act(m, "staff_reject_payment", `Paiement de ${m.first_name} refusé.`);
  }
  function cancelPayment(m: M) {
    if (busyId) return;
    if (confirm(`Annuler le paiement de ${m.first_name} ${m.last_name} pour ${monthLabel(month)} ?\nL'annulation sera inscrite au journal.`)) void act(m, "staff_cancel_payment", `Paiement de ${m.first_name} annulé.`);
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

  async function copy(text: string, kind: "lien" | "message" | "Numéros") {
    try {
      await navigator.clipboard.writeText(text);
      showToast(kind === "message" ? "Message copié avec succès !" : kind === "Numéros" ? "Numéros copiés avec succès !" : "Lien copié avec succès !");
    } catch {
      showToast(kind === "message" ? "Impossible de copier le message. Veuillez réessayer." : kind === "Numéros" ? "Impossible de copier les numéros. Veuillez réessayer." : "Impossible de copier le lien. Veuillez réessayer.", true);
    }
  }

  // Export Excel : une ligne par membre, une colonne par mois de l'année du mois affiché
  async function exportYear(kind: "xlsx" | "pdf") {
    const year = Number(month.slice(0, 4));
    const { data, error: err } = await supabase
      .from("contributions")
      .select("member_id,month,amount,paid_at,receipt_no,validated_by")
      .gte("month", `${year}-01-01`)
      .lte("month", `${year}-12-01`);
    if (err) { setError(err.message); return; }
    const rows = (data || []) as { member_id: string; month: string; amount: number; paid_at: string; receipt_no: string | null; validated_by: string | null }[];
    const byMember = new Map<string, Map<number, number>>();
    rows.forEach((r) => {
      const mi = Number(r.month.slice(5, 7)) - 1;
      if (!byMember.has(r.member_id)) byMember.set(r.member_id, new Map());
      byMember.get(r.member_id)!.set(mi, r.amount);
    });
    const names = ["Janv.", "Févr.", "Mars", "Avril", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
    const head = ["Nom", "Prénom", "Téléphone", ...names, "Mois payés", "Total (FCFA)"];
    const grid = members.map((m) => {
      const mm = byMember.get(m.id) || new Map<number, number>();
      const cells = names.map((_, i) => (mm.has(i) ? mm.get(i)! : ""));
      const total = [...mm.values()].reduce((a, b) => a + b, 0);
      return [m.last_name, m.first_name, m.phone || "", ...cells, mm.size, total];
    });
    const totals = ["TOTAL", "", "", ...names.map((_, i) => grid.reduce((t, r) => t + (Number(r[3 + i]) || 0), 0)), grid.reduce((t, r) => t + Number(r[15]), 0), grid.reduce((t, r) => t + Number(r[16]), 0)];
    const detail = [["Nom", "Prénom", "Mois", "Montant", "Date", "N° reçu", "Validé par"],
      ...rows.map((r) => {
        const m = members.find((x) => x.id === r.member_id);
        return [m?.last_name || "?", m?.first_name || "", r.month.slice(0, 7), r.amount, new Date(r.paid_at).toLocaleDateString("fr-FR"), r.receipt_no || "", r.validated_by || ""];
      }).sort((a, b) => String(a[0]).localeCompare(String(b[0]), "fr") || String(a[2]).localeCompare(String(b[2]))),
    ];
    if (kind === "pdf") {
      downloadPdf(`Cotisations-${year}`, `Cotisations ${year}`, [
        { name: `Cotisations ${year} (FCFA par mois)`, head, rows: [...grid, totals] as (string | number)[][] },
        { name: "Détail des paiements", head: detail[0] as string[], rows: detail.slice(1) as (string | number)[][] },
      ]);
      return;
    }
    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet([head, ...grid, totals]);
    ws1["!cols"] = [{ wch: 20 }, { wch: 18 }, { wch: 15 }, ...names.map(() => ({ wch: 7 })), { wch: 11 }, { wch: 13 }];
    XLSX.utils.book_append_sheet(wb, ws1, `Cotisations ${year}`);
    const ws2 = XLSX.utils.aoa_to_sheet(detail);
    ws2["!cols"] = [{ wch: 20 }, { wch: 18 }, { wch: 9 }, { wch: 9 }, { wch: 12 }, { wch: 14 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws2, "Détail des paiements");
    XLSX.writeFile(wb, `Cotisations-${year}.xlsx`);
  }

  const espaceUrl = `${siteUrl()}/mon-espace`;
  const groupMessage =
    `Salam à tous 🙏\n\nVoici votre ESPACE MEMBRE : vous y voyez vos informations, votre présence (assiduité), vos versements et le lien de paiement de la cotisation (${fmtMoney(COTISATION_MONTANT)} FCFA par mois, via Wave).\n\n👉 ${espaceUrl}\n\n1) Saisissez le numéro de téléphone que vous avez donné au Conseil.\n2) Vous ne figurez pas dans la liste ? Cliquez sur « Je ne figure pas : m'inscrire » et remplissez le formulaire.\n\nBarakallahu fik 🤲`;

  const unpaidList = members.filter((m) => !paidMap.has(m.id));
  const unpaidPhones = unpaidList.filter((m) => m.phone).map((m) => m.phone as string);

  const nDeclared = unpaidList.filter((m) => declared.has(m.id)).length;
  const validUrl = `${siteUrl()}/paiements`;
  const validMessage = `Salam, voici le lien pour vérifier et valider les paiements des cotisations :\n${validUrl}\n\nLe mot de passe te sera donné séparément. Après avoir vérifié un paiement dans Wave, appuie sur « Valider » : le reçu s'ouvre dans WhatsApp, prêt à envoyer au membre.`;

  return (
    <>
      <PageHeader
        title="Cotisations"
        description={`${fmtMoney(COTISATION_MONTANT)} FCFA par membre et par mois, à payer avec Wave.`}
      />

      {error && <div className="error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

      {/* Barre du mois + export */}
      <div className="cot-bar">
        <div className="cot-month" role="group" aria-label="Choisir le mois">
          <button type="button" aria-label="Mois précédent" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={18} /></button>
          <strong>{monthLabel(month)}</strong>
          <button type="button" aria-label="Mois suivant" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={18} /></button>
        </div>
        {month !== monthKey(new Date()) && (
          <button type="button" className="cot-btn" onClick={() => setMonth(monthKey(new Date()))}>Ce mois-ci</button>
        )}
        <span style={{ flex: 1 }} />
        {note && <span className="cot-note cot-toast" role="status"><CheckCircle2 size={17} /> {note}</span>}
        <button type="button" className="cot-btn cot-btn-green" onClick={() => void exportYear("xlsx")}>
          <FileSpreadsheet size={16} /> Exporter en Excel ({month.slice(0, 4)})
        </button>
        <button type="button" className="cot-btn cot-btn-red" onClick={() => void exportYear("pdf")}>
          <FileDown size={16} /> Exporter en PDF ({month.slice(0, 4)})
        </button>
      </div>

      {/* Chiffres clés */}
      <div className="cot-stats">
        <div className="cot-stat cot-ok"><span className="cot-ico"><CheckCircle2 size={20} /></span><div><small>Ont payé</small><strong>{nPaid}</strong></div></div>
        <div className="cot-stat cot-bad"><span className="cot-ico"><Clock size={20} /></span><div><small>Pas encore payé</small><strong>{nUnpaid}</strong>{nDeclared > 0 && <em>dont {nDeclared} à vérifier</em>}</div></div>
        <div className="cot-stat cot-gold"><span className="cot-ico"><Wallet size={20} /></span><div><small>Total encaissé</small><strong>{fmtMoney(collected)} F</strong></div></div>
        <div className="cot-stat cot-blue"><span className="cot-ico"><Percent size={20} /></span><div><small>Taux de paiement</small><strong>{rate} %</strong></div></div>
      </div>
      <div className="cot-progress" aria-hidden="true"><div style={{ width: `${rate}%` }} /></div>


      {/* Liens à partager */}
      <div className="cot-links">
        <div className="cot-link-card">
          <div className="cot-link-head"><Link2 size={18} /><strong>Espace membre</strong></div>
          <p>Lien public à partager dans le groupe. Les membres voient leurs infos, présences, versements et paient avec Wave.</p>
          <div className="cot-actions">
            <a className="cot-btn cot-btn-wa" href={`https://wa.me/?text=${encodeURIComponent(groupMessage)}`} target="_blank" rel="noreferrer"><Send size={17} /> Partager sur WhatsApp</a>
            <button type="button" className="cot-btn" onClick={() => copy(groupMessage, "message")}><Copy size={15} /> Copier le message</button>
            <button type="button" className="cot-btn" onClick={() => copy(espaceUrl, "lien")}><Copy size={15} /> Copier le lien</button>
            <a className="cot-btn" href={espaceUrl} target="_blank" rel="noreferrer" onClick={() => showToast("Ouverture de la page…")}><ExternalLink size={17} /> Ouvrir l'espace membre</a>
          </div>
        </div>

        <div className="cot-link-card">
          <div className="cot-link-head"><ShieldCheck size={18} /><strong>Validation des paiements</strong></div>
          <p>Lien protégé par mot de passe (à donner séparément) pour la personne qui vérifie, valide et envoie les reçus.</p>
          <div className="cot-actions">
            <a className="cot-btn cot-btn-wa" href={`https://wa.me/?text=${encodeURIComponent(validMessage)}`} target="_blank" rel="noreferrer"><Send size={17} /> Envoyer sur WhatsApp</a>
            <button type="button" className="cot-btn" onClick={() => copy(validUrl, "lien")}><Copy size={15} /> Copier le lien</button>
            <a className="cot-btn" href={validUrl} target="_blank" rel="noreferrer" onClick={() => showToast("Ouverture de la page…")}><ExternalLink size={17} /> Ouvrir l'espace de validation</a>
          </div>
        </div>
      </div>

      {/* Message de relance */}
      <details className="cot-details">
        <summary>Message de relance WhatsApp <span>(modifiable)</span></summary>
        <p className="muted" style={{ margin: "8px 0", fontSize: 13.5 }}>
          Les paiements Wave ne sont pas détectés automatiquement : quand tu vois un paiement dans ton application Wave, appuie sur « Marquer payé » pour le membre.
        </p>
        <label style={{ display: "block" }}>
          <span className="muted" style={{ fontSize: 12.5 }}>{"{prenom} {mois} {montant} {lien} {numero} {marchand} {espace}"}</span>
          <textarea rows={8} value={template} onChange={(e) => saveTemplate(e.target.value)} style={{ width: "100%" }} />
        </label>
        <div className="cot-actions" style={{ marginTop: 8 }}>
          <button type="button" className="cot-btn" onClick={() => saveTemplate(DEFAULT_MESSAGE)}>Message d'origine</button>
          <button type="button" className="cot-btn" disabled={!unpaidPhones.length} onClick={() => copy(unpaidPhones.join(", "), "Numéros")}>
            <Copy size={15} /> Copier les numéros des non-payeurs ({unpaidPhones.length})
          </button>
          <button type="button" className="cot-btn" onClick={() => copy(WAVE_LIEN, "lien")}><Copy size={15} /> Copier le lien Wave</button>
        </div>
      </details>

      <details className="cot-card" style={{ marginBottom: 12 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>Carte Wave à scanner (QR code)</summary>
        <div style={{ marginTop: 10, maxWidth: 340 }}><WaveQrCard /></div>
      </details>

      {/* Filtres */}
      <div className="cot-toolbar">
        <div className="cot-tabs" role="tablist">
          {([["unpaid", "Pas payé", nUnpaid], ["paid", "Payé", nPaid], ["all", "Tous", members.length]] as const).map(([k, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
              {label} <span>{n}</span>
            </button>
          ))}
        </div>
        <div className="input-icon cot-search">
          <Search size={18} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un nom ou un prénom…" aria-label="Rechercher un membre" />
        </div>
      </div>

      {!shown.length && !error && <EmptyState compact icon="members" title={tab === "unpaid" ? "Tout le monde a payé 🎉" : "Aucun membre"} />}

      <div className="att-list cot-list">
        {shown.map((m) => {
          const p = paidMap.get(m.id);
          const isDeclared = !p && declared.has(m.id);
          const href = waHref(m);
          return (
            <div className="cot-row" key={m.id} style={{ opacity: busyId === m.id ? 0.6 : 1 }}>
              <Avatar first={m.first_name} last={m.last_name} />
              <div className="cot-who">
                <div className="att-name">{m.first_name} {m.last_name}</div>
                <div className="cot-sub">{m.phone || "pas de numéro"}{p ? ` · payé le ${new Date(p.paid_at).toLocaleDateString("fr-FR")}` : ""}</div>
              </div>
              <span className={`cot-pill ${p ? "ok" : isDeclared ? "warn" : "bad"}`}>
                {p ? "✔ Payé" : isDeclared ? `À vérifier · ${methodLabel(declared.get(m.id))}` : "Pas payé"}
              </span>
              <div className="cot-actions">
                {!p && href && (
                  <a className="cot-btn cot-btn-wa" href={href} target="_blank" rel="noreferrer" title="Relancer sur WhatsApp"><MessageCircle size={17} /> Relancer</a>
                )}
                {p ? (
                  <button type="button" className="cot-btn cot-btn-soft-danger" disabled={!!busyId} onClick={() => cancelPayment(m)}><XCircle size={17} /> Annuler le paiement</button>
                ) : isDeclared ? (
                  <>
                    <button type="button" className="cot-btn cot-btn-ok" disabled={!!busyId} onClick={() => confirmPayment(m, true)}><Check size={17} /> Confirmer</button>
                    <button type="button" className="cot-btn cot-btn-danger" disabled={!!busyId} onClick={() => rejectPayment(m)}><XCircle size={17} /> Refuser</button>
                  </>
                ) : (
                  <button type="button" className="cot-btn cot-btn-ok" disabled={!!busyId} onClick={() => confirmPayment(m, false)}><Check size={17} /> Marquer payé</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
