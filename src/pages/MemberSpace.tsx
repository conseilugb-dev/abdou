import { FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import OrgHeader from "../components/OrgHeader";
import { downloadReceiptPdf } from "../lib/receipt";
import { Pencil, Save, X, ShieldCheck, Clock, History } from "lucide-react";
import ChoiceChips from "../components/ChoiceChips";
import FiliereField from "../components/FiliereField";
import { EMAIL_RE, GROUPES_SANGUINS, LOGEMENTS, NIVEAUX, PHONE_RE, POSTES, UFRS } from "../lib/memberOptions";
import { COTISATION_MONTANT, WAVE_LIEN, WAVE_MARCHAND, WAVE_NUMERO } from "../lib/cotisation";

type Space = {
  member: {
    first_name: string; last_name: string; member_number: string; phone: string | null; email: string | null;
    ufr: string | null; study_field: string | null; function_name: string | null; locality: string | null;
  };
  attendance: {
    total: number; present: number; rate: number | null;
    by_type: { type: string; present: number; total: number }[];
    recent: { name: string; date: string; status: string }[];
  };
  contributions: {
    amount: number; declared_this_month?: boolean; rejected_this_month?: boolean; months_paid: number; total_paid: number;
    months: { month: string; paid: boolean; paid_at: string | null; amount: number | null; receipt_no?: string | null }[];
  };
};

const money = (n: number) => n.toLocaleString("fr-FR").replace(/\u202f/g, " ");
const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  const t = new Date(y, m - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const rateColor = (r: number) => (r >= 70 ? "#18794e" : r >= 40 ? "#b54708" : "#b42318");
const STATUS_COLOR: Record<string, string> = { "Présent": "#18794e", "Absent": "#b42318", "Excusé": "#b54708" };

const box = { border: "1px solid var(--line)", borderRadius: 14, padding: 14, marginTop: 14, textAlign: "left" } as const;

// Page publique : le membre saisit son numéro de téléphone pour voir ses infos, sa présence et ses versements.
type Profile = Record<string, string | null>;
type Loaded = {
  ok: boolean; message?: string; member: Profile; has_email: boolean;
  pending: { field: string; new_value: string; created_at: string }[];
  history: { date: string; action: string; fields: string[] | null }[];
};

const FIELD_LABEL: Record<string, string> = {
  first_name: "Prénom", last_name: "Nom", phone: "Téléphone", email: "E-mail", function_name: "Poste", locality: "Logement",
  room_number: "Chambre", study_field: "Filière", study_level: "Niveau", ufr: "UFR", blood_group: "Groupe sanguin",
  scholarship: "Boursier", medical_notes: "Santé",
};
const ACTION_LABEL: Record<string, string> = {
  member_space_update: "Modifié par toi", member_self_update: "Modifié par toi", profile_request_approved: "Demande acceptée", profile_request_rejected: "Demande refusée",
};
const SENSITIVE = ["first_name", "last_name", "phone", "email"];

const section = { border: "1px solid var(--line)", borderRadius: 14, padding: 14, marginTop: 14, textAlign: "left" } as const;

type Props = { phone: string; onClose: () => void; onSaved: () => void };

// Formulaire « Modifier mes informations » de l'espace membre.
function MemberProfileEditor({ phone, onClose, onSaved }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [v, setV] = useState<Profile>({});
  const [proof, setProof] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ applied: number; pending: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data, error: err } = await supabase.rpc("space_profile_get", { p_phone: phone });
      const r = data as Loaded | null;
      if (err || !r?.ok) {
        setError(err && /function|schema cache|does not exist/i.test(err.message) ? "La modification n'est pas encore activée (member_space_edit.sql)." : r?.message || "Impossible de charger ta fiche.");
        return;
      }
      setLoaded(r);
      const init: Profile = {};
      for (const k of Object.keys(r.member)) init[k] = r.member[k] ?? "";
      setV(init);
    })();
  }, [phone]);

  const set = (k: string, val: string) => setV((p) => ({ ...p, [k]: val }));
  const orig = loaded?.member ?? {};
  const norm = (k: string, x: string | null | undefined) => (k === "email" ? (x ?? "").trim().toLowerCase() : (x ?? "").trim());
  const sensitiveChanged = SENSITIVE.filter((k) => norm(k, v[k]) !== norm(k, orig[k]) && norm(k, v[k]) !== "");
  const needProof = !!loaded?.has_email && sensitiveChanged.length > 0;

  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (v.email && !EMAIL_RE.test(v.email.trim())) { setError("Adresse e-mail invalide."); return; }
    if (v.phone && !PHONE_RE.test(v.phone.trim())) { setError("Numéro de téléphone invalide."); return; }
    if (needProof && !proof.trim()) { setError("Saisis ton adresse e-mail actuelle pour confirmer que c'est bien toi."); return; }
    if (sensitiveChanged.length > 0 && !confirm(
      `Ces informations seront envoyées à l'administrateur pour validation : ${sensitiveChanged.map((k) => FIELD_LABEL[k]).join(", ")}.\n\nContinuer ?`)) return;
    setBusy(true);
    const { data, error: err } = await supabase.rpc("space_profile_save", { p_phone: phone, p_data: v, p_proof: proof });
    setBusy(false);
    const r = data as { ok: boolean; message?: string; applied?: number; pending?: number } | null;
    if (err || !r?.ok) { setError(r?.message || "Enregistrement impossible. Réessaie plus tard."); return; }
    setDone({ applied: r.applied ?? 0, pending: r.pending ?? 0 });
    onSaved();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const input = (k: string, label: string, opts: { type?: string; max?: number; hint?: string } = {}) => (
    <label>
      {label}
      <input type={opts.type ?? "text"} value={v[k] ?? ""} maxLength={opts.max ?? 120} placeholder={opts.hint} onChange={(e) => set(k, e.target.value)} />
    </label>
  );
  const pick = (k: string, label: string, options: string[]) => (
    <ChoiceChips id={k} title={label} options={options} selected={v[k] ? [v[k] as string] : []} onPick={(o) => set(k, o)} />
  );

  if (done) {
    return (
      <div style={{ ...section, borderColor: "#abefc6", background: "#ecfdf3" }}>
        <strong style={{ color: "#067647" }}>✔ Modifications enregistrées</strong>
        {done.applied > 0 && <p style={{ margin: "8px 0 0" }}>{done.applied} information(s) mise(s) à jour tout de suite.</p>}
        {done.pending > 0 && <p style={{ margin: "8px 0 0" }}>{done.pending} information(s) sensible(s) envoyée(s) à l'administrateur : elles changeront après sa validation.</p>}
        {done.applied === 0 && done.pending === 0 && <p style={{ margin: "8px 0 0" }}>Aucun changement détecté.</p>}
        <button type="button" className="secondary full" style={{ marginTop: 12 }} onClick={onClose}><X size={16} style={{ verticalAlign: -3 }} /> Fermer</button>
      </div>
    );
  }

  if (!loaded) {
    return (
      <div style={section}>
        {error ? <div className="error-box" role="alert">{error}</div> : <span className="muted">Chargement de ta fiche…</span>}
        <button type="button" className="secondary full" style={{ marginTop: 10 }} onClick={onClose}><X size={16} style={{ verticalAlign: -3 }} /> Fermer</button>
      </div>
    );
  }

  return (
    <form onSubmit={save} style={{ marginTop: 14, textAlign: "left" }}>
      {loaded.pending.length > 0 && (
        <div style={{ ...section, borderColor: "#fedf89", background: "#fffaeb", marginTop: 0 }}>
          <strong><Clock size={16} style={{ verticalAlign: -3 }} /> En attente de validation</strong>
          {loaded.pending.map((p) => (
            <div key={p.field} style={{ fontSize: 14, marginTop: 4 }}>{FIELD_LABEL[p.field]} → <strong>{p.new_value}</strong></div>
          ))}
        </div>
      )}

      <div style={section}>
        <strong><ShieldCheck size={16} style={{ verticalAlign: -3 }} /> Identité et contact</strong>
        <p className="muted" style={{ margin: "4px 0 8px", fontSize: 13 }}>
          Ces changements sont vérifiés par l'administrateur avant d'être appliqués.
        </p>
        <div className="form-grid">
          {input("first_name", "Prénom", { max: 80 })}
          {input("last_name", "Nom", { max: 80 })}
          {input("phone", "Téléphone", { type: "tel", max: 30, hint: "Ex. 77 123 45 67" })}
          {input("email", "E-mail", { type: "email" })}
        </div>
        {needProof && (
          <label style={{ marginTop: 10 }}>
            Ton adresse e-mail actuelle (pour confirmer que c'est toi) *
            <input type="email" autoComplete="off" value={proof} onChange={(e) => setProof(e.target.value)} placeholder="L'e-mail enregistré au Conseil" />
          </label>
        )}
      </div>

      <div style={section}>
        <strong>Informations personnelles</strong>
        <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>Enregistrées tout de suite.</p>
        {pick("locality", "Logement au campus", LOGEMENTS)}
        <div className="form-grid">{input("room_number", "Chambre", { max: 20, hint: "Ex. 12" })}</div>
        <ChoiceChips
          id="function_name" title="Poste(s) occupé(s)" hint="Tu peux cocher plusieurs postes." options={POSTES} multi
          selected={(v.function_name ?? "").split(",").map((x) => x.trim()).filter(Boolean)}
          onPick={(p) => {
            const cur = (v.function_name ?? "").split(",").map((x) => x.trim()).filter(Boolean);
            const next = cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p];
            set("function_name", POSTES.filter((x) => next.includes(x)).join(", "));
          }}
        />
        {pick("study_level", "Niveau d'étude", NIVEAUX)}
        <ChoiceChips id="ufr" title="UFR" options={UFRS} selected={v.ufr ? [v.ufr as string] : []}
          onPick={(o) => setV((prev) => ({ ...prev, ufr: o, study_field: o === prev.ufr ? prev.study_field ?? "" : "" }))} />
        <FiliereField ufr={v.ufr ?? ""} value={v.study_field ?? ""} onChange={(x) => set("study_field", x)} />
        {pick("blood_group", "Groupe sanguin", GROUPES_SANGUINS)}
        {pick("scholarship", "Boursier", ["Oui", "Non"])}
        <label style={{ marginTop: 12 }}>
          Maladie / allergies
          <textarea rows={2} maxLength={300} placeholder="Écris « Aucune » si tu n'en as pas" value={v.medical_notes ?? ""} onChange={(e) => set("medical_notes", e.target.value)} />
        </label>
      </div>

      {loaded.history.length > 0 && (
        <div style={section}>
          <strong><History size={16} style={{ verticalAlign: -3 }} /> Historique de mes modifications</strong>
          {loaded.history.map((h, i) => (
            <div key={i} style={{ fontSize: 13.5, marginTop: 4 }}>
              {new Date(h.date).toLocaleDateString("fr-FR")} · {ACTION_LABEL[h.action] || h.action}
              {h.fields && h.fields.length > 0 && <span className="muted"> ({h.fields.map((f) => FIELD_LABEL[f] || f).join(", ")})</span>}
            </div>
          ))}
        </div>
      )}

      {error && <div className="error-box" role="alert" style={{ marginTop: 12 }}>{error}</div>}
      <button className="primary full" style={{ marginTop: 14 }} disabled={busy}>
        <Save size={17} style={{ verticalAlign: -3 }} /> {busy ? "Enregistrement…" : "Enregistrer les modifications"}
      </button>
      <button type="button" className="secondary full" style={{ marginTop: 8 }} onClick={onClose} disabled={busy}>
        <X size={16} style={{ verticalAlign: -3 }} /> Annuler
      </button>
    </form>
  );
}

export default function MemberSpace() {
  const [phone, setPhone] = useState("");
  const [data, setData] = useState<Space | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [editing, setEditing] = useState(false);
  const navigate = useNavigate();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setUnknown(false);
    const { data: res, error: err } = await supabase.rpc("member_space", { p_phone: phone.trim() });
    setBusy(false);
    if (err) {
      setError(/function|schema cache|does not exist/i.test(err.message) ? "L'espace membre n'est pas encore activé (member_space.sql)." : "Service indisponible. Réessaie plus tard.");
      return;
    }
    const r = res as ({ ok: boolean; message?: string } & Partial<Space>) | null;
    if (!r?.ok) {
      setError(r?.message || "Accès impossible.");
      setUnknown((r as { state?: string } | null)?.state === "nomatch");
      return;
    }
    setData(r as unknown as Space);
  }

  async function refresh() {
    const { data: res } = await supabase.rpc("member_space", { p_phone: phone.trim() });
    const r = res as ({ ok?: boolean } & Partial<Space>) | null;
    if (r?.ok) setData(r as unknown as Space);
  }

  async function declare() {
    setBusy(true);
    setError("");
    const { data: res, error: err } = await supabase.rpc("space_declare_payment", { p_phone: phone.trim() });
    setBusy(false);
    const r = res as { ok?: boolean; message?: string } | null;
    if (err || !r?.ok) { setError(r?.message || "Action impossible. Réessaie."); return; }
    setData((d) => (d ? { ...d, contributions: { ...d.contributions, declared_this_month: true, rejected_this_month: false } } : d));
  }

  async function register() {
    setBusy(true);
    setError("");
    const { data: res, error: err } = await supabase.rpc("space_new_signup_link");
    setBusy(false);
    const r = res as { ok?: boolean; token?: string; message?: string } | null;
    if (err || !r?.ok || !r.token) {
      setError(r?.message || "Inscription indisponible pour le moment. Contacte un responsable.");
      return;
    }
    navigate(`/inscription/${r.token}`);
  }

  const thisMonth = data?.contributions.months[0];
  const unpaidMonths = data ? data.contributions.months.filter((x) => !x.paid) : [];

  return (
    <div className="login-screen">
      <div className="login-card" style={{ maxWidth: 640, width: "100%" }}>
        <img className="login-logo" src="/logo.png" alt="Conseil UGB" />
        <h1>Mon espace membre</h1>
        <OrgHeader />

        {!data && (
          <form onSubmit={submit}>
            <p className="muted" style={{ textAlign: "left" }}>
              Saisis ton numéro de téléphone (celui que tu as donné au Conseil) pour voir tes informations, ta présence et tes versements.
            </p>
            <label>
              Numéro de téléphone
              <input type="tel" inputMode="tel" autoComplete="tel" required placeholder="Ex. 77 123 45 67" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </label>
            {error && <div className="error-box" role="alert" style={{ marginTop: 12 }}>{error}</div>}
            <button className="primary full" style={{ marginTop: 14 }} disabled={busy}>{busy ? "Vérification…" : "Accéder à mon espace"}</button>
            <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--line)", textAlign: "center" }}>
              <p className="muted" style={{ margin: "0 0 8px" }}>
                {unknown ? "Ton numéro ne figure pas dans la liste des membres ?" : "Tu ne figures pas dans la liste des membres ?"}
              </p>
              <button type="button" className={unknown ? "primary full" : "secondary full"} disabled={busy} onClick={() => void register()}>
                Je ne figure pas : m'inscrire
              </button>
            </div>
          </form>
        )}

        {data && (
          <div>
            <h2 style={{ margin: "8px 0 0" }}>{data.member.first_name} {data.member.last_name}</h2>
            <p className="muted" style={{ margin: "4px 0 0" }}>N° {data.member.member_number}</p>
            {!editing && (
              <button type="button" className="secondary full" style={{ marginTop: 12 }} onClick={() => setEditing(true)}>
                <Pencil size={16} style={{ verticalAlign: -3 }} /> Modifier mes informations
              </button>
            )}
            {editing && <MemberProfileEditor phone={phone.trim()} onClose={() => setEditing(false)} onSaved={() => void refresh()} />}

            {/* Paiement */}
            <div style={{ ...box, borderColor: thisMonth?.paid ? "#abefc6" : "#fedf89", background: thisMonth?.paid ? "#ecfdf3" : "#fffaeb" }}>
              <strong>Cotisation de {thisMonth ? monthLabel(thisMonth.month) : "ce mois"} : {money(COTISATION_MONTANT)} FCFA</strong>
              {thisMonth?.paid ? (
                <p style={{ margin: "6px 0 0", color: "#067647", fontWeight: 600 }}>✔ Payée. Merci !</p>
              ) : (
                <>
                  <p style={{ margin: "6px 0 10px" }}>Pas encore payée. Tu peux payer avec Wave (à {WAVE_MARCHAND}) :</p>
                  <a className="primary full" href={WAVE_LIEN} target="_blank" rel="noreferrer" style={{ display: "block", textAlign: "center", textDecoration: "none", padding: "12px 14px", borderRadius: 10 }}>
                    Payer {money(COTISATION_MONTANT)} FCFA avec Wave
                  </a>
                  <p className="muted" style={{ margin: "8px 0 0", fontSize: 13 }}>
                    Si le lien ne s'ouvre pas, ajoute le numéro {WAVE_NUMERO} à tes contacts.
                  </p>
                  {data.contributions.declared_this_month ? (
                    <p style={{ margin: "12px 0 0", fontWeight: 700, color: "#b54708" }}>
                      ⏳ Paiement déclaré : un responsable le vérifie et te enverra ton reçu.
                    </p>
                  ) : (
                    <>
                      {data.contributions.rejected_this_month && (
                        <p style={{ margin: "12px 0 0", fontWeight: 700, color: "#b42318" }}>
                          ❌ Ton paiement n'a pas été retrouvé. Vérifie ton application Wave, puis réessaie.
                        </p>
                      )}
                      <button type="button" className="secondary full" style={{ marginTop: 12 }} disabled={busy} onClick={() => void declare()}>
                        J'ai payé : prévenir le responsable
                      </button>
                    </>
                  )}
                  {error && <div className="error-box" role="alert" style={{ marginTop: 10 }}>{error}</div>}
                </>
              )}
            </div>

            {/* Assiduité */}
            <div style={box}>
              <strong>Assiduité</strong>
              {data.attendance.total > 0 && data.attendance.rate !== null ? (
                <>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 10, margin: "8px 0 6px" }}>
                    <span style={{ fontSize: 34, fontWeight: 800, color: rateColor(data.attendance.rate) }}>{data.attendance.rate} %</span>
                    <span className="muted">{data.attendance.present} présence(s) sur {data.attendance.total} activité(s)</span>
                  </div>
                  <div style={{ height: 8, background: "#eaecf0", borderRadius: 99 }}>
                    <div style={{ width: `${data.attendance.rate}%`, height: 8, borderRadius: 99, background: rateColor(data.attendance.rate) }} />
                  </div>
                  {data.attendance.by_type.length > 0 && (
                    <div style={{ marginTop: 12 }}>
                      {data.attendance.by_type.map((t) => (
                        <div key={t.type} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 14 }}>
                          <span>{t.type}</span><strong>{t.present} / {t.total}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                  <div style={{ marginTop: 12, fontWeight: 600, fontSize: 14 }}>Dernières activités</div>
                  {data.attendance.recent.map((r, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "5px 0", fontSize: 14, borderTop: i ? "1px solid var(--line)" : undefined }}>
                      <span>{r.name} <span className="muted">· {new Date(r.date).toLocaleDateString("fr-FR")}</span></span>
                      <strong style={{ color: STATUS_COLOR[r.status] || "inherit" }}>{r.status}</strong>
                    </div>
                  ))}
                </>
              ) : (
                <p className="muted" style={{ margin: "6px 0 0" }}>Pas encore d'activité enregistrée.</p>
              )}
            </div>

            {/* Versements */}
            <div style={box}>
              <strong>Mes versements</strong>
              <p style={{ margin: "6px 0 8px" }}>
                {data.contributions.months_paid} mois payé(s) · total versé : <strong>{money(data.contributions.total_paid)} FCFA</strong>
                {unpaidMonths.length > 0 && <span className="muted"> · {unpaidMonths.length} mois non payé(s) sur les 12 derniers</span>}
              </p>
              {data.contributions.months.map((x, i) => (
                <div key={x.month} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontSize: 14, borderTop: i ? "1px solid var(--line)" : undefined }}>
                  <span>{monthLabel(x.month)}</span>
                  {x.paid
                    ? <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        <strong style={{ color: "#18794e" }}>✔ {money(x.amount || COTISATION_MONTANT)} F{x.paid_at ? ` · ${new Date(x.paid_at).toLocaleDateString("fr-FR")}` : ""}</strong>
                        {x.receipt_no && x.paid_at && (
                          <button type="button" className="secondary" style={{ padding: "3px 9px", fontSize: 12.5 }} title="Télécharger le reçu en PDF"
                            onClick={() => void downloadReceiptPdf({ receiptNo: x.receipt_no!, memberName: `${data.member.first_name} ${data.member.last_name}`, phone: data.member.phone, months: [x.month], amountPerMonth: x.amount || COTISATION_MONTANT, paidAt: x.paid_at!, validator: "Commission Administrative" })}>
                            Reçu PDF
                          </button>
                        )}
                      </span>
                    : <span style={{ color: "#b42318", fontWeight: 600 }}>Non payé</span>}
                </div>
              ))}
            </div>

            {/* Informations */}
            <div style={box}>
              <strong>Mes informations</strong>
              {([
                ["Téléphone", data.member.phone], ["E-mail", data.member.email], ["UFR", data.member.ufr],
                ["Filière", data.member.study_field], ["Poste(s)", data.member.function_name], ["Logement", data.member.locality],
              ] as const).map(([k, v]) => (
                <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "5px 0", fontSize: 14 }}>
                  <span className="muted">{k}</span><strong style={{ textAlign: "right" }}>{v || "—"}</strong>
                </div>
              ))}
              <p className="muted" style={{ margin: "8px 0 0", fontSize: 13 }}>Une information est fausse ? Demande à un responsable ton lien de mise à jour.</p>
            </div>

            <button type="button" className="secondary full" style={{ marginTop: 16 }} onClick={() => { setData(null); setPhone(""); }}>Quitter mon espace</button>
          </div>
        )}
      </div>
    </div>
  );
}
