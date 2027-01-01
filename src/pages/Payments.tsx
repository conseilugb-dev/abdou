import { useEffect, useMemo, useState } from "react";
import { useToastOn } from "../lib/toast";
import { FileDown, FileSpreadsheet, Receipt, Search } from "lucide-react";
import { supabase } from "../lib/supabase";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import { downloadExcel, downloadPdf, type Sheet } from "../lib/report";
import { downloadReceiptPdf, openReceiptPdf } from "../lib/receipt";

type Pay = { id: string; member_id: string; month: string; amount: number; method: string; paid_at: string; receipt_no: string | null; validated_by: string | null };
type Mem = { id: string; first_name: string; last_name: string; phone: string | null };

const money = (n: number) => `${n.toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} FCFA`;
const monthLabel = (k: string) => {
  const [y, m] = k.slice(0, 7).split("-").map(Number);
  const t = new Date(y, m - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const METHOD: Record<string, string> = { wave: "Wave", cash: "Espèces", orange_money: "Orange Money" };
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Historique de tous les paiements validés (réservé à l'équipe)
export default function Payments() {
  const [pays, setPays] = useState<Pay[]>([]);
  const [members, setMembers] = useState<Map<string, Mem>>(new Map());
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [method, setMethod] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState("");
  useToastOn(note);

  useEffect(() => {
    (async () => {
      const [p, m] = await Promise.all([
        supabase.from("contributions").select("id,member_id,month,amount,method,paid_at,receipt_no,validated_by").order("paid_at", { ascending: false }).limit(5000),
        supabase.from("members").select("id,first_name,last_name,phone"),
      ]);
      if (p.error) {
        setError(/does not exist|schema cache|relation/i.test(p.error.message) ? "Les cotisations ne sont pas encore installées : lance cotisations.sql dans Supabase." : p.error.message);
      } else {
        setPays((p.data as Pay[]) || []);
        setMembers(new Map(((m.data || []) as Mem[]).map((x) => [x.id, x])));
      }
      setLoading(false);
    })();
  }, []);

  const shown = useMemo(() => {
    const q = norm(query.trim());
    return pays.filter((x) => {
      const mo = x.month.slice(0, 7);
      if (from && mo < from) return false;
      if (to && mo > to) return false;
      if (method && x.method !== method) return false;
      const mem = members.get(x.member_id);
      return !q || norm(`${mem?.first_name || ""} ${mem?.last_name || ""} ${x.receipt_no || ""}`).includes(q);
    });
  }, [pays, members, from, to, method, query]);

  const total = shown.reduce((t, x) => t + (x.amount || 0), 0);
  const name = (x: Pay) => { const m = members.get(x.member_id); return m ? `${m.last_name} ${m.first_name}` : "Membre supprimé"; };

  const sheet = (): Sheet => ({
    name: "Paiements",
    head: ["Date", "Membre", "Téléphone", "Période", "Montant (FCFA)", "Moyen", "Référence", "Statut", "Validé par"],
    rows: shown.map((x) => [
      new Date(x.paid_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }), name(x), members.get(x.member_id)?.phone || "",
      monthLabel(x.month), x.amount, METHOD[x.method] || x.method, x.receipt_no || "", "VALIDÉ", x.validated_by || "",
    ]),
  });
  const flash = (t: string) => { setNote(t); setTimeout(() => setNote(""), 2500); };

  function receiptData(x: Pay) {
    const m = members.get(x.member_id);
    if (!x.receipt_no || !m) { flash("Ce paiement n'a pas de numéro de reçu."); return null; }
    return {
      receiptNo: x.receipt_no, memberName: `${m.first_name} ${m.last_name}`, phone: m.phone, months: [x.month.slice(0, 7)],
      amountPerMonth: x.amount, paidAt: x.paid_at, validator: x.validated_by || "Commission Administrative", method: METHOD[x.method] || x.method,
    };
  }
  async function receipt(x: Pay, mode: "download" | "view" | "print" = "download") {
    const d = receiptData(x);
    if (!d) return;
    if (mode === "download") { await downloadReceiptPdf(d); flash("Reçu téléchargé ✔"); }
    else await openReceiptPdf(d, mode === "print");
  }

  return (
    <>
      <PageHeader title="Paiements" description="Historique des paiements validés. Un paiement n'apparaît ici qu'après vérification." />
      {error && <div className="error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="cot-toolbar" style={{ alignItems: "flex-end" }}>
        <label style={{ margin: 0 }}>Du mois<input type="month" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label style={{ margin: 0 }}>Au mois<input type="month" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <label style={{ margin: 0 }}>Moyen de paiement
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="">Tous</option>
            {Array.from(new Set<string>(pays.map((p) => p.method))).map((m) => <option key={m} value={m}>{METHOD[m] || m}</option>)}
          </select>
        </label>
        <div className="input-icon cot-search"><Search size={18} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nom, prénom ou n° de reçu…" aria-label="Rechercher un paiement" /></div>
      </div>

      <div className="cot-bar">
        <strong>{shown.length} paiement(s) · {money(total)}</strong>
        <span style={{ flex: 1 }} />
        {note && <span className="cot-note" role="status">{note}</span>}
        <button type="button" className="cot-btn cot-btn-green" disabled={!shown.length} onClick={() => downloadExcel("paiements", [sheet()])}><FileSpreadsheet size={16} /> Exporter en Excel</button>
        <button type="button" className="cot-btn cot-btn-red" disabled={!shown.length} onClick={() => { const s = sheet(); downloadPdf("paiements", "Historique des paiements", [{ ...s, rows: [...s.rows, ["", "TOTAL", "", "", total, "", "", "", ""]] }]); }}><FileDown size={16} /> Exporter en PDF</button>
      </div>

      {loading && <p className="muted">Chargement…</p>}
      {!loading && !shown.length && !error && <EmptyState compact icon="members" title="Aucun paiement trouvé" />}

      <div className="att-list">
        {shown.map((x) => (
          <div className="cot-row" key={x.id}>
            <div className="cot-who">
              <div className="att-name">{name(x)}</div>
              <div className="cot-sub">{monthLabel(x.month)} · {new Date(x.paid_at).toLocaleDateString("fr-FR")} · {METHOD[x.method] || x.method}{x.receipt_no ? ` · ${x.receipt_no}` : ""}{x.validated_by ? ` · validé par ${x.validated_by}` : ""}</div>
            </div>
            <strong>{money(x.amount)}</strong>
            <span className="cot-pill ok">VALIDÉ</span>
            <button type="button" className="cot-btn" onClick={() => void receipt(x, "view")}><Receipt size={15} /> Voir le reçu</button>
            <button type="button" className="cot-btn" onClick={() => void receipt(x)}><Receipt size={15} /> Télécharger</button>
            <button type="button" className="cot-btn" onClick={() => void receipt(x, "print")}><Receipt size={15} /> Imprimer</button>
          </div>
        ))}
      </div>
    </>
  );
}
