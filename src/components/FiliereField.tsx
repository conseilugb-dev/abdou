import { useEffect, useState } from "react";
import ChoiceChips from "./ChoiceChips";
import { FILIERE_AUTRE, filieresFor } from "../lib/filieres";

type Props = {
  ufr: string;                 // UFR choisie (la liste de filières en dépend)
  value: string;               // filière actuelle
  onChange: (v: string) => void;
  invalid?: boolean;
  note?: string;
};

// Choix de la filière parmi celles de l'UFR, avec « Autre filière » pour une saisie libre.
// UFR sans liste (Formation, Autre…) : saisie libre directement.
export default function FiliereField({ ufr, value, onChange, invalid, note }: Props) {
  const list = filieresFor(ufr);
  const inList = list.some((f) => f.toLowerCase() === value.trim().toLowerCase());
  const [other, setOther] = useState(false);

  // Si l'UFR change, on repart d'un choix propre
  useEffect(() => { setOther(false); }, [ufr]);

  if (!ufr) {
    return (
      <div id="field-study_field" style={{ marginTop: 16, padding: 8, borderRadius: 12, border: `1px solid ${invalid ? "#b42318" : "transparent"}`, background: invalid ? "#fff5f4" : "transparent" }}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>Filière *</div>
        <div className="muted" style={{ fontSize: 13 }}>Choisis d'abord ton UFR : les filières correspondantes s'afficheront ici.</div>
      </div>
    );
  }

  const freeText = list.length === 0 || other || (!!value.trim() && !inList);

  return (
    <>
      {list.length > 0 && (
        <ChoiceChips
          id="study_field"
          title="Filière"
          note={note}
          options={[...list, FILIERE_AUTRE]}
          selected={freeText ? [FILIERE_AUTRE] : value ? [list.find((f) => f.toLowerCase() === value.trim().toLowerCase()) ?? value] : []}
          invalid={invalid && !freeText}
          onPick={(o) => {
            if (o === FILIERE_AUTRE) { setOther(true); if (inList) onChange(""); }
            else { setOther(false); onChange(o); }
          }}
        />
      )}
      {freeText && (
        <label id={list.length ? undefined : "field-study_field"} style={{ marginTop: 8 }}>
          {list.length ? "Ta filière (non listée) *" : "Filière *"}
          <input
            required
            value={value}
            maxLength={120}
            autoComplete="off"
            placeholder="Écris ta filière"
            onChange={(e) => onChange(e.target.value)}
            style={invalid && !value.trim() ? { borderColor: "#b42318" } : undefined}
          />
        </label>
      )}
    </>
  );
}