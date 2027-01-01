import { FormEvent, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import OrgHeader from "../components/OrgHeader";
import Footer from "../components/Footer";
import ChoiceChips from "../components/ChoiceChips";
import FiliereField from "../components/FiliereField";
import { EMAIL_RE, GROUPES_SANGUINS, LOGEMENTS, NIVEAUX, PHONE_RE, POSTES, UFRS } from "../lib/memberOptions";

type Step = "identify" | "edit" | "review" | "done" | "leave" | "left";
type LinkState = "loading" | "ok" | "invalid" | "expired";
type Fiche = Record<string, string>;

// Informations que le membre peut modifier (tout est obligatoire) et informations en lecture seule.
const EDITABLE: Record<string, string> = {
  email: "Email",
  phone: "Téléphone",
  locality: "Logement au campus",
  room_number: "Numéro de chambre",
  study_field: "Filière",
  study_level: "Niveau d'étude",
  ufr: "UFR",
  function_name: "Poste(s) occupé(s) dans la section de base",
  blood_group: "Groupe sanguin",
  scholarship: "Boursier",
  medical_notes: "Maladie chronique ou allergies",
};
const KEYS = Object.keys(EDITABLE);

// Champs à choix : une valeur hors liste (ancien texte libre) doit être re-choisie dans la liste.
const LISTS: Record<string, string[]> = {
  locality: LOGEMENTS,
  study_level: NIVEAUX,
  ufr: UFRS,
  blood_group: GROUPES_SANGUINS,
  scholarship: ["Oui", "Non"],
};
const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const asText = (v: unknown) => (v == null ? "" : String(v));
const val = (o: Fiche, k: string) => (o[k] ?? "").trim(); // valeur nettoyée, jamais « undefined »

// Page publique : un membre retrouve sa fiche (numéro de téléphone) et met à jour les informations autorisées.
export default function MemberSelfUpdate() {
  const { token = "" } = useParams();
  const [linkState, setLinkState] = useState<LinkState>("loading");
  const [step, setStep] = useState<Step>("identify");
  const [idPhone, setIdPhone] = useState("");
  const [creds, setCreds] = useState({ email: "", phone: "" }); // identité vérifiée, renvoyée à l'enregistrement
  const [original, setOriginal] = useState<Fiche>({});
  const [identity, setIdentity] = useState<Fiche>({}); // lecture seule
  const [v, setV] = useState<Fiche>({});
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const [changedCount, setChangedCount] = useState(0);
  const [leaveReason, setLeaveReason] = useState("");

  useEffect(() => {
    supabase.rpc("selfupdate_info", { p_token: token }).then(({ data, error: err }) => {
      const s = (data as { state?: string } | null)?.state;
      setLinkState(err ? "invalid" : s === "ok" ? "ok" : s === "expired" ? "expired" : "invalid");
    });
  }, [token]);

  const set = (key: string, value: string) => setV((prev) => ({ ...prev, [key]: value }));

  // Étapes 2 et 3 : identification, vérifiée par le serveur
  async function identify(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!PHONE_RE.test(idPhone.trim())) return setError("Numéro de téléphone invalide.");
    setBusy(true);
    try {
      const { data, error: err } = await supabase.rpc("selfupdate_get", { p_token: token, p_email: "", p_phone: idPhone.trim() });
      const r = data as { ok: boolean; message?: string; code?: string; member?: Record<string, unknown> } | null;
      if (err || !r?.ok || !r.member) {
        if (r?.code === "invalid" || r?.code === "expired") setLinkState(r.code as LinkState);
        setError(r?.message || "Vérification impossible : " + (err?.message || "erreur inconnue"));
        return;
      }
      const m = r.member;
      const fiche: Fiche = Object.fromEntries(KEYS.map((k) => [k, asText(m[k])]));
      setCreds({ email: "", phone: idPhone.trim() });
      setOriginal(fiche);
      // Valeur déjà dans la liste (à la casse près) : cochée d'office. Sinon : à choisir par le membre.
      const initial: Fiche = { ...fiche };
      Object.entries(LISTS).forEach(([k, options]) => {
        initial[k] = options.find((o) => sameText(o, fiche[k])) ?? "";
      });
      // Postes : on ne garde que ceux de la liste officielle (ordre normalisé)
      const postesInit = fiche.function_name.split(",").map((x) => x.trim().toLowerCase());
      initial.function_name = POSTES.filter((p) => postesInit.includes(p.toLowerCase())).join(", ");
      setV(initial);
      setIdentity({ first_name: asText(m.first_name), last_name: asText(m.last_name), gender: asText(m.gender), function_name: asText(m.function_name) });
      setStep("edit");
    } finally {
      setBusy(false);
    }
  }

  const changes = KEYS.filter((k) => val(v, k) !== val(original, k));

  // Étape 4 → 5 : récapitulatif avant confirmation
  function review(e: FormEvent) {
    e.preventDefault();
    setError("");
    const empty = KEYS.filter((k) => !val(v, k));
    if (empty.length) {
      setTried(true);
      setError(`Tous les champs sont obligatoires. Il manque : ${empty.map((k) => EDITABLE[k]).join(", ")}.`);
      document.getElementById(`field-${empty[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (!EMAIL_RE.test(val(v, "email"))) return setError("Adresse e-mail invalide.");
    if (!PHONE_RE.test(val(v, "phone"))) return setError("Numéro de téléphone invalide (chiffres, espaces et + uniquement).");
    setStep("review");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const payload = Object.fromEntries(KEYS.map((k) => [k, val(v, k)]));
      const { data, error: err } = await supabase.rpc("selfupdate_save", { p_token: token, p_email: creds.email, p_phone: creds.phone, p_data: payload });
      const r = data as { ok: boolean; message?: string; code?: string; changed?: number } | null;
      if (err || !r?.ok) {
        setError(r?.message || "Enregistrement impossible : " + (err?.message || "erreur inconnue"));
        if (r?.code === "invalid" && !r.message?.includes("Lien")) setStep("edit");
        else if (r?.code && ["nomatch", "locked", "expired", "bad", "ambiguous"].includes(r.code)) setStep("identify");
        else setStep("edit");
        return;
      }
      setChangedCount(r.changed ?? 0);
      setStep("done");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setBusy(false);
    }
  }

  // Le membre déclare qu'il a quitté le Conseil : sa fiche passe en « ancien membre » (rien n'est supprimé).
  async function leave() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data, error: err } = await supabase.rpc("selfupdate_leave", { p_token: token, p_email: creds.email, p_phone: creds.phone, p_reason: leaveReason.trim() });
      const r = data as { ok: boolean; message?: string; code?: string } | null;
      if (err || !r?.ok) {
        setError(r?.message || "Enregistrement impossible : " + (err?.message || "erreur inconnue"));
        if (r?.code && ["nomatch", "locked", "expired", "bad", "ambiguous", "invalid"].includes(r.code)) setStep("identify");
        return;
      }
      setStep("left");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setBusy(false);
    }
  }

  const text = (key: string, opts: { type?: string; max?: number; hint?: string } = {}) => (
    <label key={key} id={`field-${key}`}>
      {EDITABLE[key]} *
      <input
        type={opts.type || "text"}
        required
        value={v[key] ?? ""}
        maxLength={opts.max ?? 120}
        autoComplete="off"
        inputMode={opts.type === "tel" ? "tel" : undefined}
        placeholder={opts.hint}
        onChange={(e) => set(key, e.target.value)}
        style={tried && !v[key]?.trim() ? { borderColor: "#b42318" } : undefined}
      />
    </label>
  );

  const pick = (key: string, options: string[], hint?: string) => {
    const cur = v[key] ?? "";
    const legacy = original[key] && !options.includes(original[key]) && !cur ? `Ancienne valeur : « ${original[key]} ». Choisis dans la liste.` : undefined;
    return (
      <ChoiceChips
        key={key}
        id={key}
        title={EDITABLE[key]}
        hint={hint}
        note={legacy}
        options={options}
        selected={cur ? [cur] : []}
        invalid={tried && !cur.trim()}
        onPick={(o) => set(key, o)}
      />
    );
  };

  const readOnly = (label: string, value: string) => (
    <div key={label} style={{ minWidth: 0 }}>
      <div className="muted" style={{ fontSize: 12.5 }}>{label}</div>
      <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{value || "—"}</div>
    </div>
  );

  return (
    <div className="login-screen">
      <div className="login-card" style={{ maxWidth: 640, width: "100%" }}>
        <img className="login-logo ms-logo" src="/logo-hero.webp" alt="Conseil UGB" width={84} height={84} />
        <h1>Mise à jour de ma fiche</h1>
        <OrgHeader />

        {linkState === "loading" && <p role="status">Chargement…</p>}
        {linkState === "invalid" && <div className="error-box" role="alert">Ce lien est invalide ou désactivé. Demande un nouveau lien à un responsable.</div>}
        {linkState === "expired" && <div className="error-box" role="alert">Ce lien a expiré. Demande un nouveau lien à un responsable.</div>}

        {linkState === "ok" && step === "identify" && (
          <form onSubmit={identify}>
            <p className="muted" style={{ margin: "0 0 4px", textAlign: "left" }}>
              Pour retrouver ta fiche, saisis le <b>numéro de téléphone</b> enregistré au Conseil.
            </p>
            <label>
              Numéro de téléphone *
              <input type="tel" required inputMode="tel" autoComplete="off" value={idPhone} maxLength={30} placeholder="Ex. 77 123 45 67" onChange={(e) => setIdPhone(e.target.value)} />
            </label>
            {error && <div className="error-box" role="alert">{error}</div>}
            <button className="primary full" disabled={busy}>{busy ? "Vérification…" : "Continuer"}</button>
          </form>
        )}

        {linkState === "ok" && step === "edit" && (
          <form onSubmit={review}>
            <p className="muted" style={{ margin: "0 0 10px", textAlign: "left" }}>
              Voici ta fiche actuelle. Modifie ce qui a changé : tous les champs sont obligatoires.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10, padding: 12, borderRadius: 12, background: "var(--line-soft)", textAlign: "left" }}>
              {readOnly("Prénom", identity.first_name)}
              {readOnly("Nom", identity.last_name)}
              {readOnly("Sexe", identity.gender)}
            </div>
            <p className="muted" style={{ fontSize: 12.5, margin: "6px 0 0", textAlign: "left" }}>
              Ces informations ne se modifient pas ici : contacte un responsable en cas d'erreur.
            </p>

            <div className="form-grid">
              {text("email", { type: "email" })}
              {text("phone", { type: "tel", max: 30, hint: "Ex. 77 123 45 67" })}
            </div>
            {pick("locality", LOGEMENTS)}
            <div className="form-grid">
              {text("room_number", { max: 20, hint: "Ex. 12 (ou « Aucune »)" })}
            </div>
            <ChoiceChips
              id="function_name"
              title={EDITABLE.function_name}
              hint="Tu peux cocher plusieurs postes."
              options={POSTES}
              selected={(v.function_name ?? "").split(",").map((x) => x.trim()).filter(Boolean)}
              multi
              invalid={tried && !(v.function_name ?? "").trim()}
              onPick={(p) => {
                const cur = (v.function_name ?? "").split(",").map((x) => x.trim()).filter(Boolean);
                const next = cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p];
                set("function_name", POSTES.filter((x) => next.includes(x)).join(", "));
              }}
            />
            {pick("study_level", NIVEAUX)}
            <ChoiceChips
              id="ufr"
              title={EDITABLE.ufr}
              note={original.ufr && !UFRS.includes(original.ufr) && !v.ufr ? `Ancienne valeur : « ${original.ufr} ». Choisis dans la liste.` : undefined}
              options={UFRS}
              selected={v.ufr ? [v.ufr] : []}
              invalid={tried && !(v.ufr ?? "").trim()}
              onPick={(o) => setV((prev) => ({ ...prev, ufr: o, study_field: o === prev.ufr ? prev.study_field ?? "" : "" }))}
            />
            <FiliereField ufr={v.ufr ?? ""} value={v.study_field ?? ""} onChange={(x) => set("study_field", x)} invalid={tried && !(v.study_field ?? "").trim()} />
            {pick("blood_group", GROUPES_SANGUINS, "Tu ne connais pas ton groupe sanguin ? Choisis « Je ne sais pas ».")}
            {pick("scholarship", ["Oui", "Non"])}
            <label id="field-medical_notes">
              {EDITABLE.medical_notes} *
              <textarea
                rows={2}
                required
                maxLength={300}
                placeholder="Écris « Aucune » si tu n'en as pas"
                value={v.medical_notes ?? ""}
                onChange={(e) => set("medical_notes", e.target.value)}
                style={tried && !v.medical_notes?.trim() ? { borderColor: "#b42318" } : undefined}
              />
            </label>
            {error && <div className="error-box" role="alert">{error}</div>}
            <button className="primary full">Vérifier mes modifications</button>
            <button type="button" className="secondary full" style={{ marginTop: 8 }} onClick={() => { setError(""); setStep("leave"); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
              Je ne suis plus membre (j'ai quitté le Conseil)
            </button>
          </form>
        )}

        {linkState === "ok" && step === "review" && (
          <div style={{ textAlign: "left" }}>
            {changes.length === 0 ? (
              <>
                <p style={{ fontWeight: 700, margin: "10px 0 4px" }}>Tu n'as rien modifié.</p>
                <p className="muted" style={{ margin: 0 }}>Tes informations sont déjà à jour : rien à enregistrer.</p>
              </>
            ) : (
              <>
                <p style={{ fontWeight: 700, margin: "10px 0 8px" }}>Confirme tes modifications :</p>
                <div style={{ display: "grid", gap: 8 }}>
                  {changes.map((k) => (
                    <div key={k} style={{ padding: "8px 12px", border: "1px solid var(--line)", borderRadius: 12 }}>
                      <div className="muted" style={{ fontSize: 12.5 }}>{EDITABLE[k]}</div>
                      <div style={{ overflowWrap: "anywhere" }}>
                        <span style={{ textDecoration: "line-through", color: "#98a2b3" }}>{original[k] || "—"}</span>
                        {"  →  "}
                        <b>{v[k]}</b>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
            {error && <div className="error-box" role="alert" style={{ marginTop: 12 }}>{error}</div>}
            <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
              {changes.length > 0 && <button className="primary full" disabled={busy} onClick={() => void confirm()}>{busy ? "Enregistrement…" : "Confirmer et enregistrer"}</button>}
              <button type="button" className="secondary full" disabled={busy} onClick={() => { setError(""); setStep("edit"); }}>Retour</button>
            </div>
          </div>
        )}

        {linkState === "ok" && step === "leave" && (
          <div style={{ textAlign: "left" }}>
            <p style={{ fontWeight: 700, margin: "10px 0 6px" }}>Tu as quitté le Conseil ?</p>
            <p className="muted" style={{ margin: "0 0 10px" }}>
              Ta fiche sera marquée <b>« ancien membre »</b> (inactive). Tu ne seras plus dans les listes d'appel. Rien n'est supprimé : un responsable pourra te réactiver si c'était une erreur.
            </p>
            <label>
              Motif (facultatif)
              <input value={leaveReason} maxLength={150} placeholder="Ex. diplômé, déménagé…" autoComplete="off" onChange={(e) => setLeaveReason(e.target.value)} />
            </label>
            {error && <div className="error-box" role="alert" style={{ marginTop: 12 }}>{error}</div>}
            <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
              <button type="button" className="primary full" style={{ background: "#b42318" }} disabled={busy} onClick={() => void leave()}>{busy ? "Enregistrement…" : "Oui, je ne suis plus membre"}</button>
              <button type="button" className="secondary full" disabled={busy} onClick={() => { setError(""); setStep("edit"); }}>Non, retour</button>
            </div>
          </div>
        )}

        {linkState === "ok" && step === "left" && (
          <div style={{ textAlign: "center", marginTop: 18 }} role="status">
            <CheckCircle2 size={56} color="#18794e" />
            <p style={{ margin: "10px 0 0", fontWeight: 700, color: "#18794e", fontSize: 18 }}>C'est noté : ta fiche est maintenant inactive.</p>
            <p className="muted" style={{ marginTop: 8 }}>Merci pour ton engagement. Tu peux fermer cette page.</p>
          </div>
        )}

        {linkState === "ok" && step === "done" && (
          <div style={{ textAlign: "center", marginTop: 18 }} role="status">
            <CheckCircle2 size={56} color="#18794e" />
            <p style={{ margin: "10px 0 0", fontWeight: 700, color: "#18794e", fontSize: 18 }}>
              {changedCount > 0 ? "Merci, tes informations ont été mises à jour." : "Tes informations sont déjà à jour."}
            </p>
            <p className="muted" style={{ marginTop: 8 }}>Tu peux fermer cette page.</p>
          </div>
        )}

        <Footer />
      </div>
    </div>
  );
}