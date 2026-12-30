import { ReactNode, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, BarChart3, ClipboardCheck, Hourglass, QrCode, ScanLine, TrendingUp, UserPlus, Users, Wallet } from "lucide-react";
import StatusBadge from "../components/StatusBadge";
import EmptyState from "../components/EmptyState";
import PageHeader from "../components/PageHeader";
import DocumentsBox from "../components/DocumentsBox";
import { supabase } from "../lib/supabase";
import { COTISATION_MONTANT } from "../lib/cotisation";
import { fmtDate, goudiStreaks, loadStats, type StatsData } from "../lib/stats";

type Upcoming = {
  id: string;
  name: string;
  location: string | null;
  start_datetime: string;
  activity_type_id: string | null;
};

const GREEN = "#18794e";
const RED = "#b42318";
const ORANGE = "#b54708";
const HOURS_3 = 3 * 3600 * 1000;

const rateColor = (r: number) => (r >= 70 ? GREEN : r >= 40 ? ORANGE : RED);
const dateTime = (v: string) => new Date(v).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
const monthKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`;
const fullName = (m: { first_name: string; last_name: string }) => `${m.last_name} ${m.first_name}`;
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

function Box({ title, link, children }: { title: string; link?: { to: string; label: string }; children: ReactNode }) {
  return (
    <div className="panel" style={{ margin: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>{title}</h2>
        {link && (
          <Link to={link.to} style={{ fontSize: 13, fontWeight: 600, color: "var(--brand)", textDecoration: "none" }}>
            {link.label} →
          </Link>
        )}
      </div>
      {children}
    </div>
  );
}

function Row({ left, right }: { left: ReactNode; right?: ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: "1px solid var(--line-soft)" }}>
      <div style={{ minWidth: 0 }}>{left}</div>
      {right && <div style={{ flexShrink: 0 }}>{right}</div>}
    </div>
  );
}

const Small = ({ children }: { children: ReactNode }) => (
  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{children}</div>
);

function SubTitle({ children, link }: { children: ReactNode; link: { to: string; label: string } }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", margin: "14px 0 2px", gap: 8 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: ".04em" }}>{children}</span>
      <Link to={link.to} style={{ fontSize: 12.5, fontWeight: 600, color: "var(--brand)", textDecoration: "none" }}>{link.label} →</Link>
    </div>
  );
}

export default function Dashboard() {
  const [data, setData] = useState<StatsData | null>(null);
  const [upcoming, setUpcoming] = useState<Upcoming[]>([]);
  const [typeNames, setTypeNames] = useState<Map<string, string>>(new Map());
  const [inactive, setInactive] = useState(0);
  const [pending, setPending] = useState(0);                       // inscriptions à valider
  const [cotis, setCotis] = useState<{ paid: number; declared: number } | null>(null); // cotisations du mois
  const [error, setError] = useState("");
  const [firstName, setFirstName] = useState("");

  useEffect(() => {
    supabase.auth.getUser().then(({ data: u }) => {
      const id = u.user?.id;
      if (!id) return;
      supabase.from("profiles").select("first_name").eq("id", id).maybeSingle()
        .then(({ data: p }) => setFirstName(((p as { first_name?: string } | null)?.first_name || "").trim()));
    });

    loadStats().then(setData).catch((e) => setError(e.message));

    const since = new Date(Date.now() - HOURS_3).toISOString();
    supabase
      .from("activities")
      .select("id,name,location,start_datetime,activity_type_id")
      .neq("status", "annulée")
      .gte("start_datetime", since)
      .order("start_datetime")
      .limit(5)
      .then(({ data: rows }) => setUpcoming((rows as Upcoming[]) || []));

    supabase
      .from("activity_types")
      .select("id,name")
      .then(({ data: rows }) =>
        setTypeNames(new Map(((rows || []) as { id: string; name: string }[]).map((t) => [t.id, t.name])))
      );

    supabase
      .from("members")
      .select("id", { count: "exact", head: true })
      .eq("status", "inactive")
      .then(({ count }) => setInactive(count || 0));

    // Demandes d'inscription en attente (sans effet si la fonction n'est pas installée)
    supabase
      .from("member_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .then(({ count, error: e }) => { if (!e) setPending(count || 0); });

    // Cotisations du mois en cours (sans effet si cotisations.sql n'est pas lancé)
    const first = new Date();
    const mo = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}-01`;
    Promise.all([
      supabase.from("contributions").select("id", { count: "exact", head: true }).eq("month", mo),
      supabase.from("payment_declarations").select("id", { count: "exact", head: true }).eq("month", mo),
    ]).then(([c, d]) => { if (!c.error) setCotis({ paid: c.count || 0, declared: d.error ? 0 : d.count || 0 }); });
  }, []);

  const v = useMemo(() => {
    if (!data) return null;

    const held = data.acts.filter((a) => a.marked);
    const pct = (list: typeof held) => {
      const total = list.reduce((s, a) => s + a.total, 0);
      const present = list.reduce((s, a) => s + a.present, 0);
      return total ? Math.round((present / total) * 100) : null;
    };

    const now = new Date();
    const thisKey = monthKey(now);
    const prevKey = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    const thisMonth = held.filter((a) => monthKey(new Date(a.start)) === thisKey);
    const lastMonth = held.filter((a) => monthKey(new Date(a.start)) === prevKey);

    const toFix = data.acts
      .filter((a) => !a.marked && new Date(a.start).getTime() < Date.now() - HOURS_3)
      .sort((a, b) => b.start.localeCompare(a.start));

    const streaks = goudiStreaks(data)
      .filter((s) => s.current >= 3)
      .sort((a, b) => b.current - a.current);

    return {
      heldCount: held.length,
      global: pct(held),
      month: pct(thisMonth),
      prevMonth: pct(lastMonth),
      monthCount: thisMonth.length,
      toFix,
      streaks,
    };
  }, [data]);

  if (error) return <div className="error-box">{error}</div>;
  if (!data || !v) return <div className="center-screen">Chargement…</div>;

  const delta = v.month !== null && v.prevMonth !== null ? v.month - v.prevMonth : null;
  const todo = v.toFix.length + v.streaks.length + pending;
  const nMembers = data.members.length;
  const cotisRate = cotis && nMembers ? Math.min(100, Math.round((cotis.paid / nMembers) * 100)) : null;

  const cards = [
    {
      label: "Présence globale",
      value: v.global === null ? "—" : `${v.global}%`,
      sub: `${plural(v.heldCount, "appel")} effectué${v.heldCount > 1 ? "s" : ""}`,
      Icon: BarChart3,
      color: v.global === null ? undefined : rateColor(v.global),
    },
    {
      label: "Ce mois-ci",
      value: v.month === null ? "—" : `${v.month}%`,
      sub: delta !== null
        ? `${delta >= 0 ? "▲ +" : "▼ "}${delta} pts vs mois dernier`
        : v.monthCount ? plural(v.monthCount, "appel") : "Aucun appel ce mois-ci",
      Icon: TrendingUp,
      color: v.month === null ? undefined : rateColor(v.month),
    },
    {
      label: "Membres actifs",
      value: String(data.members.length),
      sub: plural(inactive, "inactif"),
      Icon: Users,
      color: undefined as string | undefined,
    },
    ...(cotis ? [{
      label: "Cotisations du mois",
      value: cotisRate === null ? "—" : `${cotisRate}%`,
      sub: `${cotis.paid} / ${nMembers} payé(s)${cotis.declared ? ` · ${cotis.declared} à vérifier` : ""}`,
      Icon: Wallet,
      color: cotisRate === null ? undefined : rateColor(cotisRate),
    }] : []),
    {
      label: "À traiter",
      value: String(todo),
      sub: todo === 0 ? "Tout est à jour" : `${plural(v.toFix.length, "appel")} à régulariser · ${v.streaks.length} à relancer${pending ? ` · ${plural(pending, "inscription")}` : ""}`,
      Icon: AlertTriangle,
      color: todo ? RED : GREEN,
    },
  ];

  return (
    <>
      <PageHeader
        title="Tableau de bord"
        description={`Salam${firstName ? `, ${firstName}` : ""} · ${new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}.`}
      />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12 }}>
        {[
          { to: "/scan", label: "Scanner l'entrée", sub: "Pointer avec la carte QR", Icon: ScanLine },
          { to: "/attendance", label: "Faire l'appel", sub: "Marquer les présences à la main", Icon: ClipboardCheck },
          { to: "/members", label: "Cartes de membre", sub: "Afficher et envoyer un QR", Icon: QrCode },
          { to: "/cotisations", label: "Cotisations", sub: "Suivre et relancer les paiements", Icon: Wallet },
        ].map(({ to, label, sub, Icon }) => (
          <Link key={to} to={to} className="panel" style={{ margin: 0, display: "flex", alignItems: "center", gap: 14, textDecoration: "none", color: "inherit" }}>
            <Icon size={30} color="var(--brand)" />
            <div>
              <div style={{ fontWeight: 800 }}>{label}</div>
              <div className="muted" style={{ fontSize: 13 }}>{sub}</div>
            </div>
          </Link>
        ))}
      </div>

      <div className="stats-grid" style={{ marginTop: 16, gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        {cards.map(({ label, value, sub, Icon, color }) => (
          <div className="stat-card" key={label}>
            <div>
              <span>{label}</span>
              <strong style={color ? { color } : undefined}>{value}</strong>
              <Small>{sub}</Small>
            </div>
            <Icon size={28} />
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16, marginTop: 16 }}>
        <Box title="Prochaines activités" link={{ to: "/activities", label: "Toutes les activités" }}>
          {upcoming.length === 0 && (
            <EmptyState compact icon="activities" title="Aucune activité prévue" actions={[{ label: "Créer une activité", to: "/activities" }]} />
          )}
          {upcoming.map((a) => {
            const started = new Date(a.start_datetime).getTime() < Date.now();
            return (
              <Row
                key={a.id}
                left={
                  <>
                    <div style={{ fontWeight: 600 }}>{a.name}</div>
                    <Small>
                      {dateTime(a.start_datetime)}
                      {a.location ? ` · ${a.location}` : ""}
                    </Small>
                  </>
                }
                right={
                  started ? (
                    <StatusBadge kind="live" />
                  ) : (
                    <span className="badge">{typeNames.get(a.activity_type_id || "") || "—"}</span>
                  )
                }
              />
            );
          })}
        </Box>

        <Box title="À traiter">
          {todo === 0 && <EmptyState compact tone="ok" icon="ok" title="Tout est à jour" hint="Aucun appel en retard, aucun membre à relancer." />}

          {pending > 0 && (
            <>
              <SubTitle link={{ to: "/members", label: "Valider" }}>Inscriptions</SubTitle>
              <Row
                left={<span style={{ fontWeight: 600 }}><UserPlus size={15} style={{ verticalAlign: "-2px", marginRight: 6 }} />{plural(pending, "demande")} d'inscription à valider</span>}
              />
            </>
          )}

          {v.toFix.length > 0 && (
            <>
              <SubTitle link={{ to: "/attendance", label: "Saisir les présences" }}>Appels à régulariser</SubTitle>
              {v.toFix.slice(0, 3).map((a) => (
                <Row
                  key={a.id}
                  left={
                    <>
                      <div style={{ fontWeight: 600 }}>{a.name}</div>
                      <Small>{fmtDate(a.start)}</Small>
                    </>
                  }
                  right={<span className="badge">{a.typeName}</span>}
                />
              ))}
              {v.toFix.length > 3 && <Small>+ {v.toFix.length - 3} autre(s) activité(s)</Small>}
            </>
          )}

          {v.streaks.length > 0 && (
            <>
              <SubTitle link={{ to: "/absences", label: "Voir tout" }}>Membres à relancer</SubTitle>
              {v.streaks.slice(0, 3).map((s) => (
                <Row
                  key={s.member.id}
                  left={<span style={{ fontWeight: 600 }}>{fullName(s.member)}</span>}
                  right={<span className="badge inactive">{s.current} absences d'affilée</span>}
                />
              ))}
              {v.streaks.length > 3 && <Small>+ {v.streaks.length - 3} autre(s) membre(s)</Small>}
            </>
          )}
        </Box>
      </div>

      {cotis && (
        <div style={{ marginTop: 16 }}>
          <Box title="Cotisations du mois" link={{ to: "/cotisations", label: "Suivre les paiements" }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: 30, fontWeight: 800, color: cotisRate === null ? undefined : rateColor(cotisRate) }}>{cotis.paid} / {nMembers}</span>
              <span className="muted">membres à jour · {(cotis.paid * COTISATION_MONTANT).toLocaleString("fr-FR")} FCFA encaissés</span>
            </div>
            <div style={{ height: 8, background: "#eaecf0", borderRadius: 99, margin: "10px 0 8px" }}>
              <div style={{ width: `${cotisRate ?? 0}%`, height: 8, borderRadius: 99, background: cotisRate === null ? "#98a2b3" : rateColor(cotisRate) }} />
            </div>
            {cotis.declared > 0 ? (
              <Small><Hourglass size={13} style={{ verticalAlign: "-2px" }} /> {plural(cotis.declared, "paiement")} déclaré{cotis.declared > 1 ? "s" : ""} par les membres, à vérifier.</Small>
            ) : (
              <Small>Reste à payer : {Math.max(0, nMembers - cotis.paid)} membre(s).</Small>
            )}
          </Box>
        </div>
      )}

      <div style={{ marginTop: 16 }}>
        <DocumentsBox />
      </div>

      <p className="muted" style={{ fontSize: 13, margin: "16px 0 0" }}>
        Graphiques, détail par type et profil des membres : page <Link to="/statistics" style={{ color: "var(--brand)", fontWeight: 600 }}>Statistiques</Link>.
      </p>
    </>
  );
}