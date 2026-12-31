import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { supabase } from "../lib/supabase";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";

type Log = {
  id: string; action: string; module: string; details: Record<string, unknown> | null; created_at: string;
  profiles: { first_name: string | null; last_name: string | null } | null;
};

const ACTION_FR: Record<string, string> = {
  payment_validated: "Paiement confirmé", payment_cancelled: "Paiement annulé", payment_rejected: "Paiement refusé",
  profile_request_approved: "Modification acceptée", profile_request_rejected: "Modification refusée",
  member_space_update: "Modification par le membre", member_self_update: "Modification par le membre",
};
const actionLabel = (a: string) => ACTION_FR[a] || a.replace(/_/g, " ");
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Résumé lisible : modifications « ancien → nouveau » quand elles existent, sinon quelques champs utiles
function summary(d: Record<string, unknown> | null): string {
  if (!d) return "";
  const ch = d.changes as Record<string, [unknown, unknown]> | undefined;
  if (ch && typeof ch === "object") {
    return Object.entries(ch).map(([k, v]) => `${k} : ${Array.isArray(v) ? `${v[0] ?? "—"} → ${v[1] ?? "—"}` : String(v)}`).join(" · ");
  }
  return Object.entries(d)
    .filter(([, v]) => typeof v === "string" || typeof v === "number")
    .slice(0, 4).map(([k, v]) => `${k} : ${v}`).join(" · ");
}

// Journal d'activité : qui a fait quoi et quand (réservé à l'équipe)
export default function Journal() {
  const [logs, setLogs] = useState<Log[]>([]);
  const [module, setModule] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(200);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    supabase.from("audit_logs").select("id,action,module,details,created_at,profiles(first_name,last_name)")
      .order("created_at", { ascending: false }).limit(limit)
      .then(({ data, error: e }) => {
        if (e) setError(e.message); else setLogs((data as unknown as Log[]) || []);
        setLoading(false);
      });
  }, [limit]);

  const modules = useMemo(() => [...new Set(logs.map((l) => l.module))].sort(), [logs]);
  const shown = useMemo(() => {
    const q = norm(query.trim());
    return logs.filter((l) => (!module || l.module === module) && (!q || norm(`${l.action} ${l.module} ${summary(l.details)} ${l.profiles?.first_name || ""} ${l.profiles?.last_name || ""}`).includes(q)));
  }, [logs, module, query]);

  return (
    <>
      <PageHeader title="Journal d'activité" description="Les opérations importantes : qui a fait quoi, et quand." />
      {error && <div className="error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

      <div className="cot-toolbar">
        <select value={module} onChange={(e) => setModule(e.target.value)} aria-label="Filtrer par module">
          <option value="">Tous les modules</option>
          {modules.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <div className="input-icon cot-search"><Search size={18} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher une action, un nom…" aria-label="Rechercher dans le journal" /></div>
      </div>

      {loading && <p className="muted">Chargement…</p>}
      {!loading && !shown.length && !error && <EmptyState compact icon="members" title="Aucune opération enregistrée" />}

      <div className="att-list">
        {shown.map((l) => {
          const who = l.profiles ? `${l.profiles.first_name || ""} ${l.profiles.last_name || ""}`.trim() : "";
          const sum = summary(l.details);
          return (
            <div className="cot-row" key={l.id} style={{ alignItems: "flex-start" }}>
              <div className="cot-who">
                <div className="att-name">{actionLabel(l.action)} <span className="cot-pill warn" style={{ marginLeft: 6 }}>{l.module}</span></div>
                <div className="cot-sub">{who || "Lien public / système"} · {new Date(l.created_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</div>
                {sum && <div className="cot-sub" style={{ marginTop: 4, wordBreak: "break-word" }}>{sum}</div>}
              </div>
            </div>
          );
        })}
      </div>

      {logs.length >= limit && <button type="button" className="cot-btn" style={{ marginTop: 12 }} onClick={() => setLimit(limit + 200)}>Charger plus</button>}
    </>
  );
}
