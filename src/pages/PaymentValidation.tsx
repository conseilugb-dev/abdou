import { FormEvent, useCallback, useMemo, useState } from "react";
import { FileDown, MessageCircle, Search } from "lucide-react";
import { supabase } from "../lib/supabase";
import OrgHeader from "../components/OrgHeader";
import { COTISATION_MONTANT, methodLabel } from "../lib/cotisation";
import { downloadReceiptPdf } from "../lib/receipt";

type Row = {
  id: string; first_name: string; last_name: string; phone: string | null;
  paid: boolean; paid_at: string | null; receipt_no: string | null; validated_by: string | null;
  declared?: boolean; declared_at?: string | null; method?: string | null; rejected?: boolean; amount?: number | null;
};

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
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Page de la personne qui vérifie et valide les paiements (lien + mot de passe)
export default function PaymentValidation() {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [logged, setLogged] = useState(false);
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [rows, setRows] = useState<Row[]>([]);
  const [tab, setTab] = useState<"check" | "unpaid" | "paid" | "all">("check");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [optId, setOptId] = useState("");              // ligne dont les options (plusieurs mois / montant) sont ouvertes
  const [optMonths, setOptMonths] = useState(1);
  const [optAmount, setOptAmount] = useState(COTISATION_MONTANT);

  const fetchList = useCallback(async (mo: string): Promise<boolean> => {
    const { data, error: err } = await supabase.rpc("pay_list", { p_password: password, p_month: mo });
    if (err) {
      setError(/function|schema cache|does not exist/i.test(err.message) ? "Pas encore activé : paiements_validation.sql à lancer dans Supabase." : "Service indisponible. Réessaie.");
      return false;
    }
    const r = data as { ok: boolean; message?: string; members?: Row[] } | null;
    if (!r?.ok) { setError(r?.message || "Accès refusé."); return false; }
    setRows(r.members || []);
    return true;
  }, [password]);

  async function login(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) { setError("Indique ton nom (il sera inscrit sur les reçus)."); return; }
    setBusy(true);
    setError("");
    const ok = await fetchList(month);
    setBusy(false);
    if (ok) setLogged(true);
  }

  async function changeMonth(mo: string) {
    setMonth(mo);
    setError("");
    await fetchList(mo);
  }

  const rangeLabel = (months: string[]) =>
    months.length === 1 ? monthLabel(months[0]).toLowerCase() : `${monthLabel(months[0]).toLowerCase()} à ${monthLabel(months[months.length - 1]).toLowerCase()}`;

  const receiptHref = (r: Row, receiptNo: string, paidAt: string, months: string[] = [month], perMonth = r.amount || COTISATION_MONTANT) => {
    const n = waNumber(r.phone);
    if (!n) return null;
    const text =
      `Reçu de paiement N° ${receiptNo}\n\nBonjour ${r.first_name}, nous confirmons la réception de ta cotisation (${rangeLabel(months)}) : ${(perMonth * months.length).toLocaleString("fr-FR")} FCFA (${methodLabel(r.method)}).\n` +
      `Date : ${new Date(paidAt).toLocaleDateString("fr-FR")}\nValidé par : ${name.trim()}\n\nBarakallahu fik 🤲\nMoustarchidine Junior · Conseil UGB`;
    return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
  };

  const pdf = (r: Row, receiptNo: string, paidAt: string, months: string[] = [month], perMonth = r.amount || COTISATION_MONTANT, validator = r.validated_by || name.trim()) =>
    downloadReceiptPdf({ receiptNo, memberName: `${r.first_name} ${r.last_name}`, phone: r.phone, months, amountPerMonth: perMonth, paidAt, validator, method: methodLabel(r.method) });

  async function setPaid(r: Row, paid: boolean, months = 1, amount = COTISATION_MONTANT) {
    if (busyId) return;
    if (!paid && !confirm(`Annuler le paiement de ${r.first_name} ${r.last_name} pour ${monthLabel(month)} ?`)) return;
    setBusyId(r.id);
    setError("");
    // On ouvre l'onglet WhatsApp tout de suite après une validation (sinon le navigateur peut le bloquer)
    const tab = paid && waNumber(r.phone) ? window.open("about:blank", "_blank") : null;
    const simple = months === 1 && amount === COTISATION_MONTANT;
    const { data, error: err } = !paid || simple
      ? await supabase.rpc("pay_set", { p_password: password, p_validator: name.trim(), p_member: r.id, p_month: month, p_paid: paid })
      : await supabase.rpc("pay_set_multi", { p_password: password, p_validator: name.trim(), p_member: r.id, p_month: month, p_months: months, p_amount: amount });
    setBusyId("");
    const res = data as { ok: boolean; message?: string; receipt_no?: string; paid_at?: string; months?: string[]; amount?: number } | null;
    if (err || !res?.ok) {
      tab?.close();
      setError(res?.message || (err && /function|schema cache/i.test(err.message) ? "Lance de nouveau paiements_validation.sql dans Supabase." : "Action impossible. Réessaie."));
      return;
    }
    setOptId("");
    if (tab && res.receipt_no && res.paid_at) {
      const href = receiptHref(r, res.receipt_no, res.paid_at, res.months || [month], res.amount || amount);
      if (href) tab.location.href = href; else tab.close();
    }
    await fetchList(month);
  }

  async function reject(r: Row) {
    if (busyId) return;
    if (!confirm(`Refuser la déclaration de ${r.first_name} ${r.last_name} ? Il verra que son paiement n'a pas été retrouvé.`)) return;
    setBusyId(r.id);
    setError("");
    const { data, error: err } = await supabase.rpc("pay_reject", { p_password: password, p_validator: name.trim(), p_member: r.id, p_month: month });
    setBusyId("");
    const res = data as { ok: boolean; message?: string } | null;
    if (err || !res?.ok) { setError(res?.message || "Action impossible. Réessaie."); return; }
    await fetchList(month);
  }

  const shown = useMemo(() => {
    const q = norm(query.trim());
    return rows.filter((r) => {
      if (tab === "check" && !r.declared) return false;
      if (tab === "unpaid" && r.paid) return false;
      if (tab === "paid" && !r.paid) return false;
      return !q || norm(`${r.first_name} ${r.last_name}`).includes(q);
    });
  }, [rows, tab, query]);

  const nPaid = rows.filter((r) => r.paid).length;
  const nCheck = rows.filter((r) => r.declared).length;

  return (
    <div className="login-screen">
      <div className="login-card" style={{ maxWidth: 680, width: "100%" }}>
        <img className="login-logo ms-logo" src="/logo-hero.webp" alt="Conseil UGB" width={84} height={84} />
        <h1>Validation des paiements</h1>
        <OrgHeader />

        {!logged && (
          <form onSubmit={login}>
            <p className="muted" style={{ textAlign: "left" }}>Page réservée à la personne qui vérifie les paiements Wave.</p>
            <label>
              Ton nom (sera inscrit sur les reçus)
              <input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </label>
            <label>
              Mot de passe
              <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </label>
            {error && <div className="error-box" role="alert" style={{ marginTop: 12 }}>{error}</div>}
            <button className="primary full" style={{ marginTop: 14 }} disabled={busy}>{busy ? "Vérification…" : "Entrer"}</button>
          </form>
        )}

        {logged && (
          <div style={{ textAlign: "left" }}>
            <p className="muted" style={{ margin: "6px 0 10px" }}>
              Connecté(e) : <strong>{name.trim()}</strong>. Vérifie le paiement dans l'application Wave, puis appuie sur « Valider ».
              Le reçu s'ouvre dans WhatsApp, prêt à envoyer au membre.
            </p>
            {error && <div className="error-box" role="alert" style={{ marginBottom: 10 }}>{error}</div>}

            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
              <button type="button" className="secondary" onClick={() => void changeMonth(shiftMonth(month, -1))}>←</button>
              <strong style={{ minWidth: 150, textAlign: "center" }}>{monthLabel(month)}</strong>
              <button type="button" className="secondary" onClick={() => void changeMonth(shiftMonth(month, 1))}>→</button>
              <span className="muted">{nPaid} payé(s) · {rows.length - nPaid} restant(s) · {(nPaid * COTISATION_MONTANT).toLocaleString("fr-FR")} F</span>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
              {([["check", `À vérifier (${nCheck})`], ["unpaid", "Pas payé"], ["paid", "Payé"], ["all", "Tous"]] as const).map(([k, label]) => (
                <button key={k} type="button" className={tab === k ? "primary" : "secondary"} onClick={() => setTab(k)}>{label}</button>
              ))}
              <div className="input-icon" style={{ flex: 1, minWidth: 180 }}>
                <Search size={18} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un membre…" aria-label="Rechercher un membre" />
              </div>
            </div>

            {shown.map((r) => {
              const href = r.paid && r.receipt_no && r.paid_at ? receiptHref(r, r.receipt_no, r.paid_at) : null;
              return (
                <div key={r.id} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "10px 8px", borderTop: "1px solid var(--line)", opacity: busyId === r.id ? 0.6 : 1, background: r.declared ? "#fffaeb" : undefined }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>{r.first_name} {r.last_name}</div>
                    <div className="muted" style={{ fontSize: 13 }}>
                      {r.paid ? `✔ ${r.receipt_no || "Payé"}${r.amount && r.amount !== COTISATION_MONTANT ? ` · ${r.amount} F` : ""}${r.validated_by ? ` · validé par ${r.validated_by}` : ""}` : r.rejected ? "❌ Déclaration refusée" : r.declared ? `💬 A déclaré avoir payé par ${methodLabel(r.method)}${r.declared_at ? ` le ${new Date(r.declared_at).toLocaleDateString("fr-FR")}` : ""}` : "Pas encore validé"}
                      {r.phone ? ` · ${r.phone}` : " · pas de numéro"}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {href && (
                      <a className="secondary" href={href} target="_blank" rel="noreferrer" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <MessageCircle size={15} /> Reçu
                      </a>
                    )}
                    {r.paid && r.receipt_no && r.paid_at && (
                      <button type="button" className="secondary" title="Télécharger le reçu en PDF" onClick={() => void pdf(r, r.receipt_no!, r.paid_at!)}>
                        <FileDown size={15} /> PDF
                      </button>
                    )}
                    {r.declared && (
                      <button type="button" className="secondary" disabled={!!busyId} onClick={() => void reject(r)}>Refuser</button>
                    )}
                    {!r.paid && (
                      <button type="button" className="secondary" title="Plusieurs mois ou autre montant" onClick={() => { setOptId(optId === r.id ? "" : r.id); setOptMonths(1); setOptAmount(COTISATION_MONTANT); }}>⋯</button>
                    )}
                    <button type="button" className={r.paid ? "secondary" : "primary"} disabled={!!busyId} onClick={() => void setPaid(r, !r.paid)}>
                      {r.paid ? "Annuler" : r.declared ? "Vérifier et valider" : "Valider"}
                    </button>
                  </div>
                  {optId === r.id && !r.paid && (
                    <div style={{ flexBasis: "100%", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", padding: "10px", background: "#faf6f4", borderRadius: 10 }}>
                      <label style={{ margin: 0 }}>Nombre de mois
                        <input type="number" min={1} max={12} value={optMonths} onChange={(e) => setOptMonths(Math.max(1, Math.min(12, Number(e.target.value) || 1)))} style={{ width: 90 }} />
                      </label>
                      <label style={{ margin: 0 }}>Montant par mois (FCFA)
                        <input type="number" min={50} step={50} value={optAmount} onChange={(e) => setOptAmount(Number(e.target.value) || 0)} style={{ width: 130 }} />
                      </label>
                      <button type="button" className="primary" disabled={!!busyId || optAmount < 50} onClick={() => void setPaid(r, true, optMonths, optAmount)}>
                        Valider {optMonths} mois · {(optMonths * optAmount).toLocaleString("fr-FR")} F
                      </button>
                      <span className="muted" style={{ fontSize: 12.5, flexBasis: "100%" }}>À partir de {monthLabel(month)}. Un seul reçu pour l'ensemble.</span>
                    </div>
                  )}
                </div>
              );
            })}
            {!shown.length && <p className="muted" style={{ textAlign: "center", marginTop: 14 }}>{tab === "check" ? "Aucun paiement à vérifier pour le moment." : tab === "unpaid" ? "Tout le monde est validé 🎉" : "Aucun membre."}</p>}

            <button type="button" className="secondary full" style={{ marginTop: 16 }} onClick={() => { setLogged(false); setPassword(""); setRows([]); }}>Se déconnecter</button>
          </div>
        )}
      </div>
    </div>
  );
}
