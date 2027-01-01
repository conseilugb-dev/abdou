import { CSSProperties, ReactNode, useEffect, useState } from "react";
import { toast } from "../lib/toast";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Activity, BarChart3, ClipboardCheck, FileDown, LayoutDashboard,
  Download, LogIn, Wallet, LogOut, UserX, Menu, Users, X, CreditCard, Pencil
} from "lucide-react";
import { supabase } from "../lib/supabase";
import Footer from "./Footer";
import type { Session } from "@supabase/supabase-js";

type NavItem = { to: string; label: string; Icon: typeof Users; color: string; priv?: boolean; query?: string };
type NavGroup = { title: string; items: ReadonlyArray<NavItem> };

// Menu : 4 sections. « priv » = réservé aux comptes connectés. La couleur teinte l'icône pour se repérer plus vite.
const NAV_GROUPS: ReadonlyArray<NavGroup> = [
  {
    title: "Accueil",
    items: [
      { to: "/dashboard", label: "Tableau de bord", Icon: LayoutDashboard, color: "#e6b672" },
      { to: "/statistics", label: "Statistiques", Icon: BarChart3, color: "#b794f6" },
    ],
  },
  {
    title: "Gestion",
    items: [
      { to: "/members", label: "Membres", Icon: Users, color: "#e58a7d", priv: true },
      { to: "/demandes", label: "Demandes de modification", Icon: Pencil, color: "#ffb46b", priv: true },
      { to: "/activities", label: "Activités", Icon: Activity, color: "#6aa7ff" },
      { to: "/attendance", label: "Présences", Icon: ClipboardCheck, color: "#4cc38a" },
      { to: "/absences", label: "Absences et régularisations", Icon: UserX, color: "#ff8a7a" },
    ],
  },
  {
    title: "Finances",
    items: [
      { to: "/cotisations", label: "Cotisations", Icon: Wallet, color: "#f2c14e", priv: true },
      { to: "/payments", label: "Paiements", Icon: CreditCard, color: "#4cc38a", priv: true },
    ],
  },
  {
    title: "Administration",
    items: [
      { to: "/exports", label: "Rapports", Icon: FileDown, color: "#8fa0ff", priv: true },
    ],
  },
];

const initials = (n: string) =>
  n.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join("") || "?";
const ROLE_LABEL: Record<string, string> = { admin: "Administrateur", responsable: "Responsable", member: "Membre" };

// --- Installation de l'application (Chrome, Edge…) ---
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let deferredInstall: InstallEvent | null = null;
const installListeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e as InstallEvent;
    installListeners.forEach((f) => f());
  });
  window.addEventListener("appinstalled", () => {
    deferredInstall = null;
    installListeners.forEach((f) => f());
  });
}

function InstallAppButton() {
  const [, refresh] = useState(0);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const f = () => refresh((n) => n + 1);
    installListeners.add(f);
    return () => {
      installListeners.delete(f);
    };
  }, []);

  const installed =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (installed) return null;

  async function install() {
    if (!deferredInstall) {
      setHelp((h) => !h);
      return;
    }
    const ev = deferredInstall;
    deferredInstall = null;
    await ev.prompt();
    await ev.userChoice;
    refresh((n) => n + 1);
  }

  return (
    <>
      <button className="nav-link logout" onClick={install}><Download size={19}/> Installer l'application</button>
      {help && (
        <p style={{ fontSize: 12, margin: "6px 12px", color: "#c9b8b2" }}>
          Sur ordinateur, ouvre le site dans Chrome ou Edge : menu ⋮ → « Installer… ». Sur iPhone : Partager → « Sur l'écran d'accueil ».
        </p>
      )}
    </>
  );
}

export default function Layout({ children, session }: { children: ReactNode; session: Session | null }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(session?.user.email ?? "Visiteur");
  const navigate = useNavigate();
  const location = useLocation();
  const pathname = location.pathname;

  const [role, setRole] = useState("");
  const [badges, setBadges] = useState<Record<string, number>>({});
  const userId = session?.user.id;
  const userEmail = session?.user.email;

  useEffect(() => {
    if (!userId) {
      setName("Visiteur");
      return;
    }
    supabase.from("profiles").select("first_name,last_name,role").eq("id", userId).single()
      .then(({ data }) => {
        if (data) {
          setName(`${data.first_name} ${data.last_name}`.trim() || userEmail || "Utilisateur");
          setRole(String((data as { role?: string }).role || ""));
        }
      });
  }, [userId, userEmail]);

  // Pastilles du menu : inscriptions à valider (Membres) et paiements à vérifier (Cotisations)
  useEffect(() => {
    if (!userId) { setBadges({}); return; }
    const first = new Date();
    const mo = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}-01`;
    Promise.all([
      supabase.from("member_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("payment_declarations").select("id", { count: "exact", head: true }).eq("status", "pending").eq("month", mo),
      supabase.from("profile_change_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]).then(([r, d, q]) =>
      setBadges({ "/members": r.error ? 0 : r.count || 0, "/cotisations": d.error ? 0 : d.count || 0, "/demandes": q.error ? 0 : q.count || 0 })
    );
  }, [userId, pathname]);

  async function logout() {
    await supabase.auth.signOut();
    toast.info("Tu es déconnecté(e).");
    navigate("/");
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${open ? "sidebar-open" : ""}`}>
        <div className="brand">
          <img className="brand-logo" src="/logo.png" alt="Conseil UGB" />
          <div><strong>Gestion des Membres</strong><small>Moustarchidine Junior</small></div>
          <button className="icon-btn mobile-only" onClick={() => setOpen(false)}><X size={20}/></button>
        </div>
        <nav aria-label="Navigation principale">
          {NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => session || !i.priv) })).filter((g) => g.items.length > 0).map((g) => (
            <div className="nav-group" key={g.title}>
              <div className="nav-group-title">{g.title}</div>
              {g.items.map(({ to, label, Icon, color, query }) => {
                const path = to.split("?")[0];
                const search = new URLSearchParams(location.search);
                // Deux entrées pointent vers /exports : on les distingue par le paramètre « r »
                const active = location.pathname === path && (query === undefined || (query === "" ? !search.get("r") : search.get("r") === "financier"));
                return (
                  <NavLink key={to} to={to} onClick={() => setOpen(false)} style={{ "--nav-c": color } as CSSProperties}
                    className={() => (active ? "nav-link active" : "nav-link")}>
                    <span className="nav-ico"><Icon size={18}/></span><span>{label}</span>
                    {!!badges[path] && !query && <span className="nav-badge" aria-label={`${badges[path]} en attente`}>{badges[path]}</span>}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="user-card">
            <span className="user-avatar" aria-hidden="true">{initials(name)}</span>
            <span className="user-meta">
              <strong>{name}</strong>
              <small>{session ? ROLE_LABEL[role] || "Connecté" : "Consultation"}</small>
            </span>
          </div>
          <InstallAppButton />
          {session ? (
            <button className="nav-link logout" onClick={logout}><LogOut size={19}/> Déconnexion</button>
          ) : (
            <NavLink to="/login" className="nav-link logout"><LogIn size={19}/> Connexion administrateur</NavLink>
          )}
        </div>
      </aside>
      {open && <div className="overlay" onClick={() => setOpen(false)} />}
      <main className="main">
        <header className="topbar">
          <button className="icon-btn mobile-only" onClick={() => setOpen(true)}><Menu size={22}/></button>
          <div className="topbar-title">Moustarchidine Junior</div>
          <div className="topbar-user">{name}</div>
        </header>
        <div className="content"><div className="page-enter" key={pathname}>{children}</div></div>
        <Footer />
      </main>
    </div>
  );
}