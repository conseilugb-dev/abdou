import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import OrgHeader from "../components/OrgHeader";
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
    amount: number; declared_this_month?: boolean; months_paid: number; total_paid: number;
    months: { month: string; paid: boolean; paid_at: string | null; amount: number | null }[];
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
export default function MemberSpace() {
  const [phone, setPhone] = useState("");
  const [data, setData] = useState<Space | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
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

  async function declare() {
    setBusy(true);
    setError("");
    const { data: res, error: err } = await supabase.rpc("space_declare_payment", { p_phone: phone.trim() });
    setBusy(false);
    const r = res as { ok?: boolean; message?: string } | null;
    if (err || !r?.ok) { setError(r?.message || "Action impossible. Réessaie."); return; }
    setData((d) => (d ? { ...d, contributions: { ...d.contributions, declared_this_month: true } } : d));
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
                    <button type="button" className="secondary full" style={{ marginTop: 12 }} disabled={busy} onClick={() => void declare()}>
                      J'ai payé : prévenir le responsable
                    </button>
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
                    ? <strong style={{ color: "#18794e" }}>✔ {money(x.amount || COTISATION_MONTANT)} F{x.paid_at ? ` · ${new Date(x.paid_at).toLocaleDateString("fr-FR")}` : ""}</strong>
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
