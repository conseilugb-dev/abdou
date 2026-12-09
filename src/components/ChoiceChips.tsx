import { CSSProperties } from "react";
import { LIBELLES_CHOIX } from "../lib/memberOptions";

const chipStyle = (on: boolean): CSSProperties => ({
  display: "flex", alignItems: "center", gap: 6, margin: 0, padding: "7px 13px",
  border: "1px solid var(--line)", borderRadius: 99, cursor: "pointer",
  background: on ? "var(--brand-tint)" : "transparent", fontWeight: on ? 700 : 500,
});

type Props = {
  id: string;
  title: string;
  options: string[];
  selected: string[];
  multi?: boolean;
  invalid?: boolean;
  hint?: string;
  note?: string;
  onPick: (option: string) => void;
};

// Liste de choix à cocher : une seule réponse (rond) ou plusieurs (carré).
export default function ChoiceChips({ id, title, options, selected, multi, invalid, hint, note, onPick }: Props) {
  return (
    <div
      id={`field-${id}`}
      style={{ marginTop: 16, padding: 8, borderRadius: 12, border: `1px solid ${invalid ? "#b42318" : "transparent"}`, background: invalid ? "#fff5f4" : "transparent" }}
    >
      <div style={{ fontWeight: 600, marginBottom: 6 }}>
        {title} *
        {multi && <span className="muted" style={{ display: "inline", fontWeight: 400 }}> (une ou plusieurs réponses)</span>}
      </div>
      {hint && <div className="muted" style={{ fontSize: 13, margin: "-2px 0 8px" }}>{hint}</div>}
      {note && <div style={{ fontSize: 13, margin: "-2px 0 8px", color: "#b54708", fontWeight: 600 }}>{note}</div>}
      <div role={multi ? "group" : "radiogroup"} aria-label={title} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {options.map((o) => {
          const on = selected.includes(o);
          return (
            <label key={o} style={chipStyle(on)}>
              <input type={multi ? "checkbox" : "radio"} name={id} checked={on} style={{ width: "auto" }} onChange={() => onPick(o)} />
              {LIBELLES_CHOIX[o] ?? o}
            </label>
          );
        })}
      </div>
    </div>
  );
}