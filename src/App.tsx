import { ReactElement, Suspense, lazy, useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { supabase } from "./lib/supabase";
import type { Session } from "@supabase/supabase-js";

import Login from "./pages/Login";
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const CheckIn = lazy(() => import("./pages/CheckIn"));
const MemberCard = lazy(() => import("./pages/MemberCard"));
const Scan = lazy(() => import("./pages/Scan"));
const ManagerLink = lazy(() => import("./pages/ManagerLink"));
const Signup = lazy(() => import("./pages/Signup"));
const MemberSelfUpdate = lazy(() => import("./pages/MemberSelfUpdate"));

import Layout from "./components/Layout";
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Members = lazy(() => import("./pages/Members"));
const Activities = lazy(() => import("./pages/Activities"));
const Attendance = lazy(() => import("./pages/Attendance"));
const Statistics = lazy(() => import("./pages/Statistics"));
const Absences = lazy(() => import("./pages/Absences"));
const Cotisations = lazy(() => import("./pages/Cotisations"));
const MemberSpace = lazy(() => import("./pages/MemberSpace"));
const PaymentValidation = lazy(() => import("./pages/PaymentValidation"));
const Payments = lazy(() => import("./pages/Payments"));
const ChangeRequests = lazy(() => import("./pages/ChangeRequests"));
const Journal = lazy(() => import("./pages/Journal"));
const Users = lazy(() => import("./pages/Users"));
const Exports = lazy(() => import("./pages/Exports"));

// Chargement à la demande : chaque page (et ses bibliothèques lourdes : Excel, PDF, graphiques)
// n'est téléchargée qu'au moment où on l'ouvre, ce qui accélère le démarrage du site.
const PageLoading = () => <div className="center-screen" role="status">Chargement…</div>;

// Verrouillage automatique : si la page reste cachée plus de 2 minutes
// (changement d'onglet, autre application, écran verrouillé, page fermée),
// l'utilisateur doit se reconnecter. Pour 5 minutes : 5 * 60_000.
const LOCK_AFTER_MS = 2 * 60_000;
const LAST_HIDDEN_KEY = "mj_last_hidden_at";

function Protected({ session, children }: { session: Session | null; children: ReactElement }) {
  return session ? children : <Navigate to="/login" replace />;
}

function AppRoutes({ session }: { session: Session | null }) {
  return (
    <Layout session={session}>
      <Suspense fallback={<PageLoading />}>
      <Routes>
        {/* Pages publiques (sans connexion) */}
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/activities" element={<Activities canDelete={!!session} />} />
        <Route path="/attendance" element={<Attendance />} />
        <Route path="/statistics" element={<Statistics />} />
        <Route path="/absences" element={<Absences />} />

        {/* Pages protégées (identifiant + mot de passe) */}
        <Route path="/members" element={<Protected session={session}><Members /></Protected>} />
        <Route path="/cotisations" element={<Protected session={session}><Cotisations /></Protected>} />
        <Route path="/exports" element={<Protected session={session}><Exports /></Protected>} />
        <Route path="/users" element={<Protected session={session}><Users /></Protected>} />
        <Route path="/demandes" element={<Protected session={session}><ChangeRequests /></Protected>} />
        <Route path="/payments" element={<Protected session={session}><Payments /></Protected>} />
        <Route path="/journal" element={<Protected session={session}><Journal /></Protected>} />
        <Route path="/scan" element={<Protected session={session}><Scan /></Protected>} />

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
      </Suspense>
    </Layout>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;

      if (error) {
        console.error("Erreur de récupération de session :", error.message);
      }

      setSession(data.session);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;

      setSession(nextSession);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) return;

    let timer: number | undefined;

    const lock = () => {
      localStorage.removeItem(LAST_HIDDEN_KEY);
      void supabase.auth.signOut({ scope: "local" });
    };

    const markHidden = () => {
      localStorage.setItem(LAST_HIDDEN_KEY, String(Date.now()));
    };

    const isExpired = () => {
      const last = Number(localStorage.getItem(LAST_HIDDEN_KEY));
      return last > 0 && Date.now() - last > LOCK_AFTER_MS;
    };

    // Page rouverte après plus de 2 minutes : on redemande le mot de passe
    if (isExpired()) {
      lock();
      return;
    }
    localStorage.removeItem(LAST_HIDDEN_KEY);

    const onVisibility = () => {
      if (document.hidden) {
        markHidden();
        timer = window.setTimeout(lock, LOCK_AFTER_MS);
      } else {
        window.clearTimeout(timer);
        if (isExpired()) lock();
        else localStorage.removeItem(LAST_HIDDEN_KEY);
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", markHidden);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", markHidden);
    };
  }, [session]);

  if (loading) {
    return <div className="center-screen">Chargement…</div>;
  }

  return (
    <Suspense fallback={<PageLoading />}>
    <Routes>
      <Route
        path="/reset-password"
        element={<ResetPassword />}
      />

      <Route path="/checkin/:token" element={<CheckIn />} />
      <Route path="/card/:token" element={<MemberCard />} />
      <Route path="/m/:token" element={<ManagerLink />} />
      <Route path="/inscription/:token" element={<Signup />} />
      <Route path="/mon-espace" element={<MemberSpace />} />
      <Route path="/paiements" element={<PaymentValidation />} />
      <Route path="/ma-fiche/:token" element={<MemberSelfUpdate />} />

      <Route
        path="/login"
        element={
          session ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <Login />
          )
        }
      />

      <Route
        path="/*"
        element={
          session ? (
            <AppRoutes session={session} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
    </Routes>
    </Suspense>
  );
}