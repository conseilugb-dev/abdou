import { useState } from "react";
import { Download } from "lucide-react";
import { useBranding } from "../lib/branding";
import { downloadMemberCard } from "../lib/cardImage";

// Bouton « Télécharger la carte » : enregistre la carte (avec son QR personnel) en image PNG.
export default function DownloadCardButton({
  firstName,
  lastName,
  memberNumber,
  token,
  photoUrl,
  className = "secondary",
  label = "Télécharger la carte",
}: {
  firstName: string;
  lastName: string;
  memberNumber: string;
  token: string;
  photoUrl?: string | null;
  className?: string;
  label?: string;
}) {
  const b = useBranding();
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      await downloadMemberCard({
        firstName,
        lastName,
        memberNumber,
        token,
        photoUrl,
        orgName: b.organization_name,
        footer: [b.conseil, b.comite].filter((l) => l.length > 0).join(" · "),
        logoUrl: b.logo_url,
      });
    } catch (e) {
      alert("Téléchargement impossible : " + (e instanceof Error ? e.message : "erreur inconnue"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className={className} disabled={busy || !token} onClick={() => void download()}>
      <Download size={16} /> {busy ? "Préparation…" : label}
    </button>
  );
}