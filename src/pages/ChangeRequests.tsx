import { useCallback, useEffect, useState } from "react";
import { useToastOn } from "../lib/toast";
import { Check, X, RefreshCw } from "lucide-react";
import { supabase } from "../lib/supabase";
import PageHeader from "../components/PageHeader";

type Req = {
  id: string; member_id: string; field: string; old_value: string | null; new_value: string;
  status: "pending" | "approved" | "rejected" | "replaced"; created_at: string; decided_at: string | null;
};
type Mem = { id: string; first_name: string; last_name: string; phone: string | null };

const FIELD: Record<string, string> = { first_name: "Prénom", last_name: "Nom", phone: "Téléphone", email: "E-mail" };
const STATUS: Record<string, { t: string; c: string }> = {
  pending: { t: "À traiter", c: "#b54708" }, approved: { t: "Acceptée", c: "#067647" },
  rejected: { t: "Refusée", c: "#b42318" }, replaced: { t: "Remplacée", c: "#667085" },
};

// Demandes de modification envoyées par les membres depuis leur espace (nom, téléphone, e-mail).
export default function ChangeRequests() {
  const [rows, setRows] = useState<Req[]>([]);
  const [mem, setMem] = useState<Map<string, Mem>>(new Map());
  const [tab, setTab] = useState<"pending" | "done">("pending");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  useToastOn(note);

  const load = useCallback(async () => {
    setError("");
    const [r, m] = await Promise.all([
      supabase.from("profile_change_requests").select("*").order("created_at", { ascending: false }).limit(300),
      supabase.from("members").select("id,first_name,last_name,phone"),
    ]);
    if (r.error) {
      setError(/relation|does not exist|schema cache/i.test(r.error.message) ? "Les demandes ne sont pas encore activées : lance member_space_edit.sql dans Supabase." : r.error.message);
      return;
    }
    setRows((r.data as Req[]) || []);
    setMem(new Map(((m.data as Mem[]) || []).map((x) => [x.id, x])));
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function decide(x: Req, approve: boolean) {
    const m = mem.get(x.member_id);
    const who = m ? `${m.first_name} ${m.last_name}` : "ce membre";
    if (!confirm(approve ? `Accepter le changement de ${FIELD[x.field].toLowerCase()} de ${who} ?\n${x.old_value || "—"} → ${x.new_value}` : `Refuser cette demande de ${who} ?`)) return;
    setBusy(x.id);
    const { data, error: err } = await supabase.rpc("profile_request_decide", { p_id: x.id, p_approve: approve });
    setBusy("");
    const r = data as { ok?: boolean; message?: string } | null;
    if (err || !r?.ok) { setError(r?.message || err?.message || "Action impossible."); return; }
    setNote(approve ? "Demande acceptée ✔" : "Demande refusée");
    setTimeout(() => setNote(""), 2500);
    void load();
  }

  const shown = rows.filter((x) => (tab === "pending" ? x.status === "pending" : x.status !== "pending"));
  const nPending = rows.filter((x) => x.status === "pending").length;

  return (
    <>
      <PageHeader title="Demandes de modification" description="Changements de nom, de téléphone ou d'e-mail demandés par les membres. Rien n'est modifié avant ta validation." />
      {error && <div className="error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}
      {note && <div className="success-box" role="status" style={{ marginBottom: 14 }}>{note}</div>}
      <div className="cot-toolbar">
        <button type="button" className={tab === "pending" ? "primary" : "secondary"} onClick={() => setTab("pending")}>À traiter ({nPending})</button>
        <button type="button" className={tab === "done" ? "primary" : "secondary"} onClick={() => setTab("done")}>Historique</button>
        <button type="button" className="secondary" onClick={() => void load()}><RefreshCw size={16} /> Actualiser</button>
      </div>

      {shown.length === 0 && !error && <p className="muted">{tab === "pending" ? "Aucune demande à traiter." : "Aucune demande traitée pour le moment."}</p>}
      {shown.map((x) => {
        const m = mem.get(x.member_id);
        const st = STATUS[x.status];
        return (
          <div key={x.id} className="dash-box" style={{ marginTop: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <div style={{ minWidth: 0 }}>
                <strong>{m ? `${m.last_name} ${m.first_name}` : "Membre supprimé"}</strong>
                <div className="muted" style={{ fontSize: 13 }}>{m?.phone || "—"} · {new Date(x.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</div>
                <div style={{ marginTop: 6 }}>{FIELD[x.field]} : <span className="muted">{x.old_value || "—"}</span> → <strong>{x.new_value}</strong></div>
              </div>
              {x.status === "pending" ? (
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="primary" disabled={busy === x.id} onClick={() => void decide(x, true)}><Check size={16} /> Accepter</button>
                  <button type="button" className="secondary" disabled={busy === x.id} onClick={() => void decide(x, false)}><X size={16} /> Refuser</button>
                </div>
              ) : (
                <span style={{ fontWeight: 700, color: st.c }}>{st.t}</span>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}
