import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle, ArrowRight, CalendarDays, CheckCircle2, ClipboardCheck, ScanLine, TrendingUp, Users, Wallet,
} from "lucide-react";
import DocumentsBox from "../components/DocumentsBox";
import { supabase } from "../lib/supabase";
import { goudiStreaks, loadStats, type StatsData } from "../lib/stats";

type Upcoming = { id: string; name: string; location: string | null; start_datetime: string; activity_type_id: string | null };
type Cotis = { paid: number; declared: number; sum: number };

const HOURS_3 = 3 * 3600 * 1000;
const GREEN = "#18794e", RED = "#b42318", ORANGE = "#b54708";
const rateColor = (r: number) => (r >= 70 ? GREEN : r >= 40 ? ORANGE : RED);
const money = (n: number) => `${n.toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} FCFA`;
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;
const dayLabel = (v: string) => new Date(v).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const timeLabel = (v: string) => new Date(v).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
const ROLE: Record<string, string> = { admin: "Administrateur", responsable: "Responsable" };

export default function Dashboard() {
  const [data, setData] = useState<StatsData | null>(null);
  const [upcoming, setUpcoming] = useState<Upcoming[]>([]);
  const [typeNames, setTypeNames] = useState<Map<string, string>>(new Map());
  const [changeReq, setChangeReq] = useState(0);           // demandes de modification des infos
  const [pending, setPending] = useState(0);              // inscriptions à valider
  const [cotis, setCotis] = useState<Cotis | null>(null); // cotisations du mois (connecté seulement)
  const [prevPaid, setPrevPaid] = useState<number | null>(null); // nombre de payeurs du mois précédent (null = pas de données)
  const [me, setMe] = useState<{ name: string; first: string; role: string } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.auth.getUser().then(({ data: u }) => {
      const id = u.user?.id;
      if (!id) return;
      supabase.from("profiles").select("first_name,last_name,role").eq("id", id).maybeSingle().then(({ data: p }) => {
        const r = p as { first_name?: string; last_name?: string; role?: string } | null;
        if (r) setMe({ first: (r.first_name || "").trim(), name: `${r.first_name || ""} ${r.last_name || ""}`.trim(), role: ROLE[r.role || ""] || "Connecté" });
      });
    });

    loadStats().then(setData).catch((e) => setError(e.message));

    supabase.from("activities").select("id,name,location,start_datetime,activity_type_id")
      .neq("status", "annulée").gte("start_datetime", new Date(Date.now() - HOURS_3).toISOString())
      .order("start_datetime").limit(5)
      .then(({ data: rows }) => setUpcoming((rows as Upcoming[]) || []));

    supabase.from("activity_types").select("id,name")
      .then(({ data: rows }) => setTypeNames(new Map(((rows || []) as { id: string; name: string }[]).map((t) => [t.id, t.name]))));

    // Données réservées à l'équipe : sans effet pour un visiteur ou si le SQL correspondant n'est pas lancé
    supabase.from("member_requests").select("id", { count: "exact", head: true }).eq("status", "pending")
      .then(({ count, error: e }) => { if (!e) setPending(count || 0); });

    supabase.from("profile_change_requests").select("id", { count: "exact", head: true }).eq("status", "pending")
      .then(({ count, error: e }) => { if (!e) setChangeReq(count || 0); });

    const now = new Date();
    const mo = ymd(now);
    const prev = ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    Promise.all([
      supabase.from("contributions").select("amount").eq("month", mo),
      supabase.from("payment_declarations").select("id", { count: "exact", head: true }).eq("status", "pending").eq("month", mo),
      supabase.from("contributions").select("member_id").eq("month", prev),
    ]).then(([c, d, p]) => {
      if (c.error) return;
      const list = (c.data as { amount: number }[]) || [];
      setCotis({ paid: list.length, declared: d.error ? 0 : d.count || 0, sum: list.reduce((t, x) => t + (x.amount || 0), 0) });
      // « En retard » = n'a pas payé le mois précédent (seulement si ce mois-là a au moins un paiement enregistré)
      const n = p.error ? 0 : (p.data || []).length;
      setPrevPaid(n > 0 ? n : null);
    });
  }, []);

  const v = useMemo(() => {
    if (!data) return null;
    const held = data.acts.filter((a) => a.marked);
    const total = held.reduce((s, a) => s + a.total, 0);
    const present = held.reduce((s, a) => s + a.present, 0);
    const toFix = data.acts.filter((a) => !a.marked && new Date(a.start).getTime() < Date.now() - HOURS_3).sort((a, b) => b.start.localeCompare(a.start));
    const streaks = goudiStreaks(data).filter((s) => s.current >= 3);
    const participants = new Map(data.acts.map((a) => [a.id, a.present]));
    return { present, rate: total ? Math.round((present / total) * 100) : null, toFix, streaks, participants };
  }, [data]);

  if (error) return <div className="error-box">{error}</div>;
  if (!data || !v) return <div className="center-screen">Chargement…</div>;

  const nMembers = data.members.length;
  const late = prevPaid === null ? 0 : Math.max(0, nMembers - prevPaid);
  const unpaid = cotis ? Math.max(0, nMembers - cotis.paid) : 0;
  const progress = cotis && nMembers ? Math.min(100, Math.round((cotis.paid / nMembers) * 100)) : 0;
  const todo = v.toFix.length + pending + changeReq + (cotis?.declared || 0) + late;
  const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  const cards = [
    { label: "Membres actifs", value: String(nMembers), Icon: Users, tone: "brand" },
    { label: "Total des présences", value: v.present.toLocaleString("fr-FR"), Icon: ClipboardCheck, tone: "blue" },
    { label: "Taux d'assiduité", value: v.rate === null ? "—" : `${v.rate} %`, Icon: TrendingUp, tone: "green", color: v.rate === null ? undefined : rateColor(v.rate) },
    ...(cotis ? [{ label: "Cotisations encaissées", value: money(cotis.sum), Icon: Wallet, tone: "gold" }] : []),
    { label: "Opérations à traiter", value: String(todo), Icon: AlertTriangle, tone: todo ? "warn" : "green", color: todo ? ORANGE : GREEN },
  ];

  const actions = [
    { to: "/scan", label: "Scanner une présence", Icon: ScanLine },
    { to: "/attendance", label: "Faire l'appel", Icon: ClipboardCheck },
    { to: "/members", label: "Gérer les membres", Icon: Users },
    { to: "/cotisations", label: "Suivre les cotisations", Icon: Wallet },
  ];

  return (
    <>
      <header className="dash-head">
        <div>
          <h1>Tableau de bord</h1>
          <p>{me?.first ? `Bonjour ${me.first} 👋 · ` : ""}<span style={{ textTransform: "capitalize" }}>{today}</span></p>
        </div>
        {me && (
          <div className="dash-profile">
            <span className="dash-avatar">{me.name.split(" ").filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join("") || "?"}</span>
            <span><strong>{me.name}</strong><small>{me.role}</small></span>
          </div>
        )}
      </header>

      <section className="dash-cards" aria-label="Indicateurs principaux">
        {cards.map(({ label, value, Icon, tone, color }) => (
          <div className={`dash-card tone-${tone}`} key={label}>
            <span className="dash-ico"><Icon size={20} /></span>
            <div><small>{label}</small><strong style={color ? { color } : undefined}>{value}</strong></div>
          </div>
        ))}
      </section>

      <section className="dash-actions" aria-label="Actions rapides">
        {actions.map(({ to, label, Icon }) => (
          <Link key={to} to={to} className="dash-action"><Icon size={20} /><span>{label}</span></Link>
        ))}
      </section>

      <div className="dash-cols">
        <section className="dash-box">
          <div className="dash-box-head"><h2><CalendarDays size={17} /> Prochaines activités</h2><Link to="/activities">Voir toutes les activités <ArrowRight size={14} /></Link></div>
          {upcoming.length === 0 && <p className="muted">Aucune activité à venir.</p>}
          {upcoming.map((a) => (
            <div className="dash-line" key={a.id}>
              <div style={{ minWidth: 0 }}>
                <strong>{a.name}</strong>
                <small>{dayLabel(a.start_datetime)} · {timeLabel(a.start_datetime)}{a.location ? ` · ${a.location}` : ""}</small>
                <small>{a.activity_type_id ? typeNames.get(a.activity_type_id) || "—" : "—"}</small>
              </div>
              <span className="dash-count" title="Participants présents">{v.participants.get(a.id) ?? 0} <em>présent(s)</em></span>
            </div>
          ))}
        </section>

        <section className="dash-box">
          <div className="dash-box-head"><h2><AlertTriangle size={17} /> À traiter</h2></div>
          {todo === 0 && <p className="dash-ok"><CheckCircle2 size={18} /> Rien à traiter : tout est à jour.</p>}
          {v.toFix.length > 0 && (
            <Link className="dash-alert" to="/attendance"><span><strong>{plural(v.toFix.length, "appel")} non régularisé{v.toFix.length > 1 ? "s" : ""}</strong><small>{v.toFix.slice(0, 2).map((a) => a.name).join(", ")}{v.toFix.length > 2 ? "…" : ""}</small></span><ArrowRight size={16} /></Link>
          )}
          {pending > 0 && (
            <Link className="dash-alert" to="/members"><span><strong>{plural(pending, "inscription")} à valider</strong><small>Nouveaux membres en attente</small></span><ArrowRight size={16} /></Link>
          )}
          {changeReq > 0 && (
            <Link className="dash-alert" to="/demandes"><span><strong>{plural(changeReq, "demande")} de modification</strong><small>Informations personnelles à valider</small></span><ArrowRight size={16} /></Link>
          )}
          {!!cotis?.declared && (
            <Link className="dash-alert" to="/cotisations"><span><strong>{plural(cotis.declared, "paiement")} à vérifier</strong><small>Déclarés par les membres</small></span><ArrowRight size={16} /></Link>
          )}
          {late > 0 && (
            <Link className="dash-alert" to="/cotisations"><span><strong>{plural(late, "cotisation")} en retard</strong><small>Membres n'ayant pas payé le mois dernier</small></span><ArrowRight size={16} /></Link>
          )}
        </section>
      </div>

      {cotis && (
        <section className="dash-box" style={{ marginTop: 16 }}>
          <div className="dash-box-head"><h2><Wallet size={17} /> Résumé financier du mois</h2><Link to="/cotisations">Voir les détails financiers <ArrowRight size={14} /></Link></div>
          <div className="dash-fin">
            <div><small>Total encaissé</small><strong>{money(cotis.sum)}</strong></div>
            <div><small>Ont payé</small><strong style={{ color: GREEN }}>{cotis.paid}</strong></div>
            <div><small>N'ont pas payé</small><strong style={{ color: RED }}>{unpaid}</strong></div>
            <div><small>Progression</small><strong>{progress} %</strong></div>
          </div>
          <div className="cot-progress" aria-hidden="true" style={{ marginBottom: 0 }}><div style={{ width: `${progress}%` }} /></div>
        </section>
      )}

      <div style={{ marginTop: 16 }}><DocumentsBox /></div>
    </>
  );
}
