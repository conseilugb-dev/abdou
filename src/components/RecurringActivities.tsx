import { FormEvent, useEffect, useState } from "react";
import StatusBadge from "./StatusBadge";
import EmptyState from "./EmptyState";
import { Pencil, Trash2 } from "lucide-react";
import { supabase } from "../lib/supabase";

type Template = {
  id: string;
  activity_type_id: string | null;
  name: string;
  location: string | null;
  weekday: number;
  start_time: string;
  duration_minutes: number | null;
  active: boolean;
};
type TypeItem = { id: string; name: string };

const DAYS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

const friendly = (message: string) =>
  /row-level security|permission|droits insuffisants/i.test(message)
    ? "Droits insuffisants : seuls les administrateurs et les responsables peuvent gérer les récurrences."
    : /does not exist|schema cache|relation/i.test(message)
      ? "La table des récurrences n'existe pas encore : lancez recurring_activities.sql dans Supabase (SQL Editor)."
      : message;

const durationText = (minutes: number | null) => {
  if (!minutes) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return ` · durée ${h ? `${h} h` : ""}${m ? ` ${m} min` : ""}`.replace("  ", " ");
};

export default function RecurringActivities({
  types,
  onClose,
  onChanged,
}: {
  types: TypeItem[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const empty = { activity_type_id: "", name: "", location: "", duration: "" };
  const [rows, setRows] = useState<Template[]>([]);
  const [form, setForm] = useState(empty);
  // Jours de la semaine choisis (jour -> heure). Une activité peut avoir plusieurs jours, avec une heure par jour.
  const [days, setDays] = useState<Record<number, string>>({ 4: "21:00" });
  const selDays = DAY_ORDER.filter((d) => d in days);
  const toggleDay = (d: number) => setDays((cur) => {
    if (d in cur) { const { [d]: _removed, ...rest } = cur; return rest; }
    const any = Object.values(cur)[0];
    return { ...cur, [d]: any ?? "21:00" };
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Modification d'une règle déjà enregistrée
  const [editId, setEditId] = useState<string | null>(null);
  const [edit, setEdit] = useState({ activity_type_id: "", name: "", location: "", duration: "", weekday: 4, time: "21:00" });

  function startEdit(t: Template) {
    setError("");
    setEditId(t.id);
    setEdit({
      activity_type_id: t.activity_type_id || "",
      name: t.name,
      location: t.location || "",
      duration: t.duration_minutes ? String(t.duration_minutes) : "",
      weekday: t.weekday,
      time: t.start_time.slice(0, 5),
    });
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editId) return;
    setBusy(true);
    setError("");
    const { error: rpcError } = await supabase.rpc("update_recurring_activity", {
      p_id: editId,
      p_activity_type_id: edit.activity_type_id || null,
      p_name: edit.name,
      p_location: edit.location,
      p_weekday: edit.weekday,
      p_start_time: `${edit.time}:00`,
      p_duration_minutes: edit.duration ? Number(edit.duration) : null,
    });
    setBusy(false);
    if (rpcError) {
      setError(/function .*update_recurring_activity|schema cache/i.test(rpcError.message)
        ? "Lance d'abord recurring_edit.sql dans Supabase (SQL Editor)."
        : friendly(rpcError.message));
      return;
    }
    setEditId(null);
    await load();
    onChanged();
  }

  async function load() {
    const { data, error: loadError } = await supabase.from("recurring_activities").select("*");
    if (loadError) {
      setError(friendly(loadError.message));
    } else {
      setRows((data as Template[]) || []);
      setError("");
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  const sorted = [...rows].sort(
    (a, b) => DAY_ORDER.indexOf(a.weekday) - DAY_ORDER.indexOf(b.weekday) || a.start_time.localeCompare(b.start_time)
  );
  // Autres jours de la même activité (même type et même nom), pour l'afficher dans la liste
  const otherDays = (t: Template) => rows
    .filter((x) => x.id !== t.id && x.name === t.name && x.activity_type_id === t.activity_type_id)
    .sort((a, b) => DAY_ORDER.indexOf(a.weekday) - DAY_ORDER.indexOf(b.weekday))
    .map((x) => `${DAYS[x.weekday].toLowerCase()} ${x.start_time.slice(0, 5)}`);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!selDays.length) { setError("Choisis au moins un jour de la semaine."); return; }
    setBusy(true);
    setError("");

    // Une ligne de récurrence par jour choisi (ex. jeudi 21:00 + dimanche 17:00)
    const { error: insertError } = await supabase.from("recurring_activities").insert(
      selDays.map((d) => ({
        activity_type_id: form.activity_type_id || null,
        name: form.name.trim(),
        location: form.location.trim() || null,
        weekday: d,
        start_time: `${days[d]}:00`,
        duration_minutes: form.duration ? Number(form.duration) : null,
      }))
    );

    if (insertError) {
      setError(friendly(insertError.message));
      setBusy(false);
      return;
    }

    await supabase.rpc("generate_recurring_activities");
    setForm(empty);
    setDays({ 4: "21:00" });
    await load();
    onChanged();
    setBusy(false);
  }

  async function toggle(t: Template) {
    setError("");
    const { data, error: updateError } = await supabase
      .from("recurring_activities")
      .update({ active: !t.active })
      .eq("id", t.id)
      .select("id");

    if (updateError) {
      setError(friendly(updateError.message));
      return;
    }
    if (!data || !data.length) {
      setError(friendly("row-level security"));
      return;
    }
    if (!t.active) await supabase.rpc("generate_recurring_activities");
    await load();
    onChanged();
  }

  async function remove(t: Template) {
    const ok = confirm(
      `Supprimer la récurrence « ${t.name} » (${DAYS[t.weekday].toLowerCase()} à ${t.start_time.slice(0, 5)}) ?\n\n` +
        "Les activités à venir créées par elle et sans présences seront aussi supprimées. Les activités passées sont conservées."
    );
    if (!ok) return;

    setError("");
    const { error: deleteError } = await supabase.rpc("delete_recurring_activity", { p_id: t.id });
    if (deleteError) {
      setError(friendly(deleteError.message));
      return;
    }
    await load();
    onChanged();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        style={{ width: "min(760px,100%)", maxHeight: "92vh", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <h2>Activités récurrentes</h2>
            <p className="muted" style={{ margin: "6px 0 0" }}>
              Créez une règle une seule fois : les activités des 4 prochaines semaines sont ajoutées automatiquement.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>×</button>
        </div>

        {error && <div className="error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

        {loading && <p className="muted">Chargement…</p>}
        {!loading && !sorted.length && !error && <EmptyState compact icon="activities" title="Aucune récurrence" />}

        {sorted.length > 0 && (
          <div className="att-list" style={{ marginBottom: 22 }}>
            {sorted.map((t) => editId === t.id ? (
              <form key={t.id} onSubmit={saveEdit} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 14 }}>
                <h3 style={{ margin: "0 0 10px" }}>Modifier la récurrence</h3>
                <div className="form-grid">
                  <label>
                    Type d'activité
                    <select value={edit.activity_type_id} onChange={(e) => setEdit({ ...edit, activity_type_id: e.target.value })}>
                      <option value="">— Aucun —</option>
                      {types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  </label>
                  <label>
                    Nom
                    <input required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
                  </label>
                  <label>
                    Jour
                    <select value={edit.weekday} onChange={(e) => setEdit({ ...edit, weekday: Number(e.target.value) })}>
                      {DAY_ORDER.map((d) => <option key={d} value={d}>{DAYS[d]}</option>)}
                    </select>
                  </label>
                  <label>
                    Heure
                    <input required type="time" value={edit.time} onChange={(e) => setEdit({ ...edit, time: e.target.value })} />
                  </label>
                  <label>
                    Durée en minutes (facultatif)
                    <input type="number" min={1} step={1} value={edit.duration} onChange={(e) => setEdit({ ...edit, duration: e.target.value })} />
                  </label>
                  <label>
                    Lieu (facultatif)
                    <input value={edit.location} onChange={(e) => setEdit({ ...edit, location: e.target.value })} />
                  </label>
                </div>
                <p className="muted" style={{ fontSize: 13, margin: "10px 0 0" }}>
                  Les activités à venir de cette règle sont mises à jour. Si tu changes le jour ou l'heure, celles sans présence sont recréées au nouvel horaire ; celles déjà pointées sont gardées. Le passé n'est jamais modifié.
                </p>
                <div className="modal-actions">
                  <button type="button" className="secondary" onClick={() => setEditId(null)}>Annuler</button>
                  <button className="primary" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</button>
                </div>
              </form>
            ) : (
              <div className="att-row" key={t.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="att-name">{t.name}</div>
                  <div className="muted" style={{ fontSize: 13 }}>
                    Chaque {DAYS[t.weekday].toLowerCase()} à {t.start_time.slice(0, 5)}
                    {durationText(t.duration_minutes)}
                    {t.location ? ` · ${t.location}` : ""}
                    {otherDays(t).length > 0 && <span style={{ color: "var(--brand)", fontWeight: 600 }}> · aussi : {otherDays(t).join(", ")}</span>}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  {t.active ? <StatusBadge kind="member" label="Active" /> : <StatusBadge kind="paused" />}
                  <button type="button" className="secondary" onClick={() => toggle(t)}>
                    {t.active ? "Mettre en pause" : "Réactiver"}
                  </button>
                  <button type="button" className="icon-btn" title="Modifier" onClick={() => startEdit(t)}>
                    <Pencil size={17} />
                  </button>
                  <button type="button" className="icon-btn danger" title="Supprimer" onClick={() => remove(t)}>
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={add}>
          <h3 style={{ margin: "0 0 12px" }}>Ajouter une récurrence</h3>
          <div className="form-grid">
            <label>
              Type d'activité
              <select
                required
                value={form.activity_type_id}
                onChange={(e) => {
                  const id = e.target.value;
                  setForm({ ...form, activity_type_id: id, name: form.name || types.find((t) => t.id === id)?.name || "" });
                }}
              >
                <option value="">— Choisir —</option>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
            <label>
              Nom
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <div style={{ gridColumn: "1 / -1" }}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>
                Jour(s) de la semaine <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>: coche 2 jours si l'activité a lieu 2 fois par semaine</span>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {DAY_ORDER.map((d) => {
                  const on = d in days;
                  return (
                    <label key={d} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", border: "1px solid var(--line)", borderRadius: 99, cursor: "pointer", background: on ? "var(--brand-tint)" : "transparent", fontWeight: on ? 700 : 500 }}>
                      <input type="checkbox" checked={on} onChange={() => toggleDay(d)} style={{ width: "auto" }} />
                      {DAYS[d]}
                    </label>
                  );
                })}
              </div>
              {selDays.length > 0 && (
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 10 }}>
                  {selDays.map((d) => (
                    <label key={d} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      Heure du {DAYS[d].toLowerCase()}
                      <input required type="time" value={days[d]} onChange={(e) => setDays({ ...days, [d]: e.target.value })} style={{ width: "auto" }} />
                    </label>
                  ))}
                </div>
              )}
            </div>
            <label>
              Durée en minutes (facultatif)
              <input
                type="number"
                min={1}
                step={1}
                placeholder="ex. 120"
                value={form.duration}
                onChange={(e) => setForm({ ...form, duration: e.target.value })}
              />
            </label>
            <label>
              Lieu (facultatif)
              <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            </label>
          </div>
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={onClose}>Fermer</button>
            <button className="primary" disabled={busy}>{busy ? "Ajout…" : selDays.length > 1 ? `Ajouter les ${selDays.length} jours` : "Ajouter la récurrence"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}