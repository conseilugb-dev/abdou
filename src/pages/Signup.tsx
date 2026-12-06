import { CSSProperties, FormEvent, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import OrgHeader from "../components/OrgHeader";
import Footer from "../components/Footer";
import { EMAIL_RE, GROUPES_SANGUINS, LIBELLES_CHOIX, LOGEMENTS, NIVEAUX, PHONE_RE, POSTES, SEXES, UFRS } from "../lib/memberOptions";

type Values = Record<string, string>;
type LinkState = "loading" | "ok" | "used" | "invalid";

// Tous les champs sont obligatoires.
const LABELS: Record<string, string> = {
  first_name: "Prénom",
  last_name: "Nom",
  email: "Email",
  phone: "Téléphone",
  locality: "Logement au campus",
  room_number: "Numéro de chambre",
  study_field: "Filière",
  study_level: "Niveau d'étude",
  ufr: "UFR",
  blood_group: "Groupe sanguin",
  gender: "Sexe",
  scholarship: "Boursier",
  function_name: "Poste(s) occupé(s) dans la section de base",
  medical_notes: "Maladie chronique ou allergies",
};
const KEYS = Object.keys(LABELS);
const EMPTY: Values = Object.fromEntries(KEYS.map((k) => [k, ""]));

const chipStyle = (on: boolean): CSSProperties => ({
  display: "flex", alignItems: "center", gap: 6, margin: 0, padding: "7px 13px",
  border: "1px solid var(--line)", borderRadius: 99, cursor: "pointer",
  background: on ? "var(--brand-tint)" : "transparent", fontWeight: on ? 700 : 500,
});

// Liste de choix à cocher : une seule réponse (rond) ou plusieurs (carré).
function Chips(props: {
  id: string; options: string[]; selected: string[]; multi?: boolean; invalid: boolean; onPick: (o: string) => void; hint?: string;
}) {
  const { id, options, selected, multi, invalid, onPick, hint } = props;
  return (
    <div id={`field-${id}`} style={{ marginTop: 16, padding: 8, borderRadius: 12, border: `1px solid ${invalid ? "#b42318" : "transparent"}`, background: invalid ? "#fff5f4" : "transparent" }}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>
        {LABELS[id]} *
        {multi && <span className="muted" style={{ display: "inline", fontWeight: 400 }}> (une ou plusieurs réponses)</span>}
      </div>
      {hint && <div className="muted" style={{ fontSize: 13, margin: "-2px 0 8px" }}>{hint}</div>}
      <div role={multi ? "group" : "radiogroup"} aria-label={LABELS[id]} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {options.map((o) => {
          const on = selected.includes(o);
          return (
            <label key={o} style={chipStyle(on)}>
              <input type={multi ? "checkbox" : "radio"} name={id} checked={on} style={{ width: "auto" }} onChange={() => onPick(o)} />
              {LIBELLES_CHOIX[o] ?? o}
            </label>
          );
        })}
      </div>
    </div>
  );
}

// Page publique : chaque nouveau membre reçoit SON lien, à usage unique.
// Sa demande arrive en attente : un responsable la valide avant qu'il soit ajouté.
export default function Signup() {
  const { token = "" } = useParams();
  const [state, setState] = useState<LinkState>("loading");
  const [v, setV] = useState<Values>(EMPTY);
  const [trap, setTrap] = useState(""); // champ piège pour les robots (invisible)
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    supabase.rpc("signup_info", { p_token: token }).then(({ data, error: err }) => {
      const s = (data as { state?: string } | null)?.state;
      setState(err ? "invalid" : s === "ok" ? "ok" : s === "used" ? "used" : "invalid");
    });
  }, [token]);

  const set = (key: string, value: string) => setV((prev) => ({ ...prev, [key]: value }));
  const missing = (key: string) => tried && !v[key].trim();
  const postes = v.function_name.split(",").map((x) => x.trim()).filter(Boolean);

  function togglePoste(p: string) {
    const next = postes.includes(p) ? postes.filter((x) => x !== p) : [...postes, p];
    set("function_name", POSTES.filter((x) => next.includes(x)).join(", "));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (trap) { setDone(true); return; } // un robot a rempli le champ piège : on fait semblant

    const empty = KEYS.filter((k) => !v[k].trim());
    if (empty.length) {
      setTried(true);
      setError(`Tous les champs sont obligatoires. Il manque : ${empty.map((k) => LABELS[k]).join(", ")}.`);
      document.getElementById(`field-${empty[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (!EMAIL_RE.test(v.email.trim())) return setError("Adresse e-mail invalide.");
    if (!PHONE_RE.test(v.phone.trim())) return setError("Numéro de téléphone invalide (chiffres, espaces et + uniquement).");

    setBusy(true);
    try {
      const { data, error: err } = await supabase.rpc("signup_submit", { p_token: token, p_data: v });
      const r = data as { ok: boolean; used?: boolean; message?: string } | null;
      if (r?.used) setState("used");
      else if (err || !r?.ok) setError(r?.message || "Envoi impossible : " + (err?.message || "erreur inconnue"));
      else setDone(true);
    } finally {
      setBusy(false);
    }
  }

  const text = (key: string, opts: { type?: string; max?: number; hint?: string } = {}) => (
    <label key={key} id={`field-${key}`}>
      {LABELS[key]} *
      <input
        type={opts.type || "text"}
        required
        value={v[key]}
        maxLength={opts.max ?? 120}
        autoComplete="off"
        inputMode={opts.type === "tel" ? "tel" : undefined}
        placeholder={opts.hint}
        onChange={(e) => set(key, e.target.value)}
        style={missing(key) ? { borderColor: "#b42318" } : undefined}
      />
    </label>
  );

  const pick = (key: string, options: string[], hint?: string) => (
    <Chips
      key={key}
      id={key}
      hint={hint}
      options={options}
      selected={v[key] ? [v[key]] : []}
      invalid={missing(key)}
      onPick={(o) => set(key, o)}
    />
  );

  return (
    <div className="login-screen">
      <div className="login-card" style={{ maxWidth: 640, width: "100%" }}>
        <img className="login-logo" src="/logo.png" alt="Conseil UGB" />
        <h1>Inscription d'un nouveau membre</h1>
        <OrgHeader />

        {state === "loading" && <p role="status">Chargement…</p>}

        {state === "invalid" && (
          <div className="error-box" role="alert">Ce lien est invalide ou désactivé. Demande un nouveau lien à un responsable.</div>
        )}

        {state === "used" && !done && (
          <div className="error-box" role="alert">
            Ce lien a déjà été utilisé : il n'est plus valable. Si tu as déjà envoyé ta demande, c'est bon, un responsable va la valider.
            Sinon, demande un nouveau lien à un responsable.
          </div>
        )}

        {done && (
          <div style={{ textAlign: "center", marginTop: 18 }} role="status">
            <CheckCircle2 size={56} color="#18794e" />
            <p style={{ margin: "10px 0 0", fontWeight: 700, color: "#18794e", fontSize: 18 }}>Merci, ta demande a bien été envoyée.</p>
            <p className="muted" style={{ marginTop: 8 }}>Un responsable va la valider. Ce lien n'est plus utilisable : tu peux fermer cette page.</p>
          </div>
        )}

        {state === "ok" && !done && (
          <form onSubmit={submit}>
            <p className="muted" style={{ margin: "0 0 4px", textAlign: "left" }}>
              Remplis tous les champs (tous sont obligatoires). Ce lien est <b>à usage unique</b> : il expirera dès que tu auras envoyé ta
              demande. Tes informations sont utilisées uniquement par le Conseil pour la gestion des membres.
            </p>

            <div className="form-grid">
              {text("first_name", { max: 80 })}
              {text("last_name", { max: 80 })}
              {text("email", { type: "email" })}
              {text("phone", { type: "tel", max: 30, hint: "Ex. 77 123 45 67" })}
            </div>

            {pick("locality", LOGEMENTS)}

            <div className="form-grid">
              {text("room_number", { max: 20, hint: "Ex. 12 (ou « Aucune »)" })}
              {text("study_field")}
            </div>

            {pick("study_level", NIVEAUX)}
            {pick("ufr", UFRS)}
            {pick("blood_group", GROUPES_SANGUINS, "Tu ne connais pas ton groupe sanguin ? Choisis « Je ne sais pas ».")}
            {pick("gender", SEXES)}
            {pick("scholarship", ["Oui", "Non"])}
            <Chips id="function_name" options={POSTES} selected={postes} multi invalid={missing("function_name")} onPick={togglePoste} />

            <label id="field-medical_notes">
              {LABELS.medical_notes} *
              <textarea
                rows={2}
                required
                maxLength={300}
                placeholder="Écris « Aucune » si tu n'en as pas"
                value={v.medical_notes}
                onChange={(e) => set("medical_notes", e.target.value)}
                style={missing("medical_notes") ? { borderColor: "#b42318" } : undefined}
              />
            </label>

            {/* Champ piège : invisible pour les personnes, rempli par les robots */}
            <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", height: 0, overflow: "hidden" }}>
              <label>Ne pas remplir<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label>
            </div>

            {error && <div className="error-box" role="alert">{error}</div>}

            <button className="primary full" disabled={busy}>{busy ? "Envoi…" : "Envoyer ma demande"}</button>
          </form>
        )}

        <Footer />
      </div>
    </div>
  );
}