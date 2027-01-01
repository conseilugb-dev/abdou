import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { toast } from "../lib/toast";
import { Link, useNavigate } from "react-router-dom";
import { ShieldAlert, ShieldCheck, Users, ArrowRight, ChevronRight, LockKeyhole, UserRound, LogIn, Eye, EyeOff, TriangleAlert, LifeBuoy, UserPlus, IdCard, WifiOff, Timer } from "lucide-react";
import { supabase } from "../lib/supabase";
import Footer from "../components/Footer";
import { ADMIN_EMAIL, ADMIN_WHATSAPP } from "../lib/contact";

// Domaine utilisé pour les identifiants sans adresse e-mail.
const LOGIN_DOMAIN =
  import.meta.env.VITE_LOGIN_DOMAIN || "mj-membres.app";

const toAuthEmail = (id: string) => {
  const v = id.trim().toLowerCase();
  return v.includes("@") ? v : `${v}@${LOGIN_DOMAIN}`;
};

const REMEMBER_KEY = "mj_login_id";
const MAX_TRIES = 5;       // essais ratés avant une pause
const PAUSE_SECONDS = 30;  // durée de la pause

const savedId = () => {
  try { return localStorage.getItem(REMEMBER_KEY) || ""; } catch { return ""; }
};

export default function Login() {
  const [email, setEmail] = useState(savedId);
  const [remember, setRemember] = useState(() => !!savedId());
  const [showAdmin, setShowAdmin] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [fails, setFails] = useState(0);
  const [pause, setPause] = useState(0);          // secondes restantes avant de pouvoir réessayer
  const pwRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [help, setHelp] = useState(false);
  const [regBusy, setRegBusy] = useState(false);
  const navigate = useNavigate();

  // Hors connexion : on prévient tout de suite
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  // Compte à rebours après trop d'essais ratés
  useEffect(() => {
    if (pause <= 0) return;
    const t = setTimeout(() => setPause((x) => x - 1), 1000);
    return () => clearTimeout(t);
  }, [pause]);

  // Identifiant mémorisé : on place directement le curseur sur le mot de passe


  const checkCaps = (e: KeyboardEvent<HTMLInputElement>) =>
    setCapsLock(e.getModifierState("CapsLock"));

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pause > 0) return;
    if (!navigator.onLine) { setError("Pas de connexion Internet. Vérifie ton réseau puis réessaie."); return; }
    setError("");
    setMessage("");
    setLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: toAuthEmail(email),
        password,
      });
      if (!error) toast.success("Connexion réussie. Bienvenue !");

      if (error) {
        console.error("Erreur connexion :", error.message);
        const m = error.message.toLowerCase();

        if (!navigator.onLine || m.includes("failed to fetch") || m.includes("network")) {
          setError("Pas de connexion Internet. Vérifie ton réseau puis réessaie.");
        } else if (m.includes("email not confirmed")) {
          setError("Compte non confirmé. Contacte l'administrateur.");
        } else if (m.includes("banned") || m.includes("disabled") || m.includes("deactivated")) {
          setError("Ce compte est désactivé. Contacte l'administrateur.");
        } else if (m.includes("invalid login credentials")) {
          setError("Identifiant ou mot de passe incorrect.");
        } else if (m.includes("rate limit") || m.includes("too many") || error.status === 429) {
          setError("Trop de tentatives. Patiente quelques minutes avant de réessayer.");
        } else {
          setError("Connexion impossible pour le moment. Réessaie, ou contacte l'administrateur.");
        }
        const n = fails + 1;
        setFails(n);
        if (n >= MAX_TRIES) { setPause(PAUSE_SECONDS); setFails(0); }
        return;
      }

      try {
        if (remember) localStorage.setItem(REMEMBER_KEY, email.trim());
        else localStorage.removeItem(REMEMBER_KEY);
      } catch { /* mémorisation impossible : sans importance */ }
      window.location.replace("/");
    } catch {
      setError(
        navigator.onLine
          ? "Connexion impossible pour le moment. Réessaie dans quelques instants."
          : "Pas de connexion Internet. Vérifie ton réseau puis réessaie."
      );
    } finally {
      setLoading(false);
    }
  }

  // Candidat : crée un lien d'inscription à usage unique puis ouvre le formulaire
  async function registerCandidate() {
    setRegBusy(true);
    setError("");
    const { data, error: err } = await supabase.rpc("space_new_signup_link");
    setRegBusy(false);
    const r = data as { ok?: boolean; token?: string; message?: string } | null;
    if (err || !r?.ok || !r.token) {
      setError(r?.message || "Inscription indisponible pour le moment. Réessaie plus tard.");
      return;
    }
    navigate(`/inscription/${r.token}`);
  }

  async function forgotPassword() {
    const normalizedEmail = email.trim().toLowerCase();

    setError("");
    setMessage("");

    if (!normalizedEmail) {
      setError(
        "Saisis ton identifiant ou ton adresse e-mail avant de continuer."
      );
      return;
    }

    if (!normalizedEmail.includes("@")) {
      setError(
        "Avec un identifiant, la réinitialisation par e-mail n'est pas possible. Saisis l'adresse e-mail réelle du compte, ou demande à l'administrateur de changer ton mot de passe dans Supabase."
      );
      return;
    }

    setResetLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        normalizedEmail,
        {
          redirectTo: `${window.location.origin}/reset-password`,
        }
      );

      if (error) {
        setError(
          "Impossible d'envoyer l'e-mail. Vérifie la configuration Supabase."
        );
        return;
      }

      setMessage(
        "Si cette adresse correspond à un compte, un e-mail de réinitialisation a été envoyé. Vérifie aussi les courriers indésirables."
      );
    } catch {
      setError(
        "Une erreur est survenue. Réessaie dans quelques instants."
      );
    } finally {
      setResetLoading(false);
    }
  }

  return (
    <div className="auth-split">
      <aside className="auth-hero">
        <div className="auth-hero-inner">
          <img className="auth-hero-logo" src="/logo-hero.webp" alt="Conseil UGB" width={212} height={212} fetchPriority="high" decoding="async" />
          <h2 className="auth-hero-org">Moustarchidine Junior</h2>
          <div className="auth-hero-lines">
            <div>Commission Administrative</div>
            <div>Conseil UGB</div>
            <div>COMITÉ INTER-UNIVERSITAIRE</div>
          </div>

        </div>
      </aside>

      <main className="auth-panel">
        <div className="auth-form">
          <h1>Connexion</h1>
          <div className="auth-switch">
            <button type="button" className={`auth-switch-btn admin${showAdmin ? " on" : ""}`} onClick={() => setShowAdmin((v) => !v)} aria-expanded={showAdmin}>
              <span className="auth-switch-ico"><ShieldCheck size={26} aria-hidden="true" /></span>
              <strong>Espace Administration</strong>
              <ChevronRight className="auth-switch-go" size={22} aria-hidden="true" />
            </button>
            <Link to="/mon-espace" className="auth-switch-btn member">
              <span className="auth-switch-ico"><Users size={26} aria-hidden="true" /></span>
              <strong>Espace Membre</strong>
              <ChevronRight className="auth-switch-go" size={22} aria-hidden="true" />
            </Link>
          </div>

          {showAdmin && (
          <form className="auth-admin-form" onSubmit={submit} autoComplete="off">
          <label htmlFor="login-email">Identifiant ou e-mail</label>
          <div className="input-icon">
            <UserRound size={18} />
            <input
              id="login-email"
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="off"
              autoFocus={!savedId()}
              required
              placeholder="Ton identifiant ou ton e-mail"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>

          <div className="auth-label-row">
            <label htmlFor="login-password">Mot de passe</label>
            <button
              type="button"
              className="auth-link"
              onClick={forgotPassword}
              disabled={loading || resetLoading}
            >
              {resetLoading ? "Envoi en cours…" : "Mot de passe oublié ?"}
            </button>
          </div>
          <div className="input-icon">
            <LockKeyhole size={18} />
            <input
              id="login-password"
              ref={pwRef}
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyUp={checkCaps}
              onKeyDown={checkCaps}
              onBlur={() => setCapsLock(false)}
              autoComplete="new-password"
              required
              placeholder="Ton mot de passe"
            />
            <button
              type="button"
              className="pw-toggle"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              aria-pressed={showPassword}
              tabIndex={-1}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          {capsLock && (
            <div className="caps-hint" role="status">
              <TriangleAlert size={15} /> Verr. Maj activé : les majuscules sont activées
            </div>
          )}

          <label className="auth-remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Se souvenir de moi
          </label>

          {!online && (
            <div className="auth-offline" role="status">
              <WifiOff size={16} /> Tu es hors connexion. Reconnecte-toi à Internet pour te connecter.
            </div>
          )}

          {pause > 0 && (
            <div className="auth-offline" role="status">
              <Timer size={16} /> Trop d'essais. Réessaie dans {pause} s.
            </div>
          )}

          {error && (
            <div className="error-box" role="alert">
              {error}
            </div>
          )}

          {message && (
            <div className="success-box" role="status">
              {message}
            </div>
          )}

          <button
            type="submit"
            className="primary full"
            disabled={loading || resetLoading || pause > 0 || !online}
          >
            {loading ? <span className="btn-spinner" aria-hidden="true" /> : <LogIn size={18} />}
            {loading ? "Connexion en cours…" : "Se connecter"}
          </button>

          <div className="auth-help">
            <button type="button" className="auth-link" onClick={() => setHelp((h) => !h)} aria-expanded={help}>
              <LifeBuoy size={14} style={{ verticalAlign: "-2px" }} /> Un problème pour te connecter ?
            </button>
            {help && (
              <div className="auth-help-box">
                <strong>Contacter l'administrateur</strong>
                <ul>
                  <li>Mot de passe oublié : utilise le lien « Mot de passe oublié ? » avec ton adresse e-mail.</li>
                  <li>Compte désactivé ou identifiant inconnu : seul l'administrateur peut le rétablir.</li>
                </ul>
                <a className="secondary full" style={{ marginTop: 10, display: "block", textAlign: "center", textDecoration: "none", padding: "10px 12px", borderRadius: 10 }}
                  href={`mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent("Problème de connexion à la plateforme")}&body=${encodeURIComponent("Salam,\n\nJe n'arrive pas à me connecter à la plateforme.\nMon nom : \nMon identifiant ou e-mail : \nLe message affiché : \n\nMerci.")}`}>
                  Écrire par e-mail : {ADMIN_EMAIL}
                </a>
                {ADMIN_WHATSAPP && (
                  <a className="secondary full" style={{ marginTop: 8, display: "block", textAlign: "center", textDecoration: "none", padding: "10px 12px", borderRadius: 10 }}
                    href={`https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent("Salam, j'ai un problème pour me connecter à la plateforme du Conseil.")}`}
                    target="_blank" rel="noreferrer">
                    Écrire sur WhatsApp
                  </a>
                )}
              </div>
            )}
          </div>

          </form>
          )}

          <Footer />
        </div>
      </main>
    </div>
  );
}