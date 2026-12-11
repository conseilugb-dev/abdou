import { MODE_LABEL, MODE_STYLE, modeGroup, type TraceRow } from "../lib/attendanceTrace";

// Petite étiquette « Scan · Awa » affichée sur la ligne d'un membre
export function TraceChip({ row }: { row?: TraceRow }) {
  if (!row) return null;
  const st = MODE_STYLE[row.source];
  return (
    <small
      title={row.source === "coche_inconnu" ? "Pointage fait avant le suivi des auteurs : auteur inconnu" : undefined}
      style={{ marginLeft: 8, padding: "2px 8px", borderRadius: 99, fontWeight: 600, fontSize: 11.5, color: st.color, background: st.background, whiteSpace: "nowrap" }}
    >
      {MODE_LABEL[row.source]}
      {row.by ? ` · ${row.by}` : ""}
    </small>
  );
}

// Résumé de l'activité : combien par scan / coché / auto-pointage, et par qui
export default function AttendanceTrace({ rows }: { rows: TraceRow[] }) {
  if (!rows.length) return null;

  const total = { scan: 0, coche: 0, auto: 0 };
  const authors = new Map<string, { total: number; scan: number; coche: number }>();
  let unknown = 0;
  rows.forEach((r) => {
    const g = modeGroup(r.source);
    total[g] += 1;
    if (r.source === "coche_inconnu") { unknown += 1; return; }
    if (g === "auto" || !r.by) return;
    const a = authors.get(r.by) ?? { total: 0, scan: 0, coche: 0 };
    a.total += 1;
    if (g === "scan") a.scan += 1; else a.coche += 1;
    authors.set(r.by, a);
  });
  const list = [...authors.entries()].sort((a, b) => b[1].total - a[1].total);

  return (
    <details style={{ margin: "0 0 14px", border: "1px solid var(--line)", borderRadius: 12, padding: "8px 12px", background: "var(--surface, #fff)" }}>
      <summary style={{ cursor: "pointer", fontWeight: 700, listStyle: "revert" }}>
        Qui a pointé ?
        <span className="muted" style={{ fontWeight: 500, marginLeft: 8, fontSize: 13 }}>
          Scan {total.scan} · Coché {total.coche} · Auto-pointage {total.auto}
        </span>
      </summary>
      <div style={{ marginTop: 10, display: "grid", gap: 6, fontSize: 14 }}>
        {list.map(([name, a]) => (
          <div key={name} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <b style={{ overflowWrap: "anywhere" }}>{name}</b>
            <span className="muted">
              {a.total} pointage{a.total > 1 ? "s" : ""} ({a.scan} scan{a.scan > 1 ? "s" : ""}, {a.coche} coché{a.coche > 1 ? "s" : ""})
            </span>
          </div>
        ))}
        {total.auto > 0 && (
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <b>Les membres eux-mêmes</b>
            <span className="muted">{total.auto} auto-pointage{total.auto > 1 ? "s" : ""} (QR de l'activité)</span>
          </div>
        )}
        {unknown > 0 && (
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <b>Auteur non enregistré</b>
            <span className="muted">{unknown} coché{unknown > 1 ? "s" : ""} (avant le suivi)</span>
          </div>
        )}
      </div>
    </details>
  );
}