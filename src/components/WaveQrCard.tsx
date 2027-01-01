import { useRef } from "react";
import { toast } from "../lib/toast";
import { QRCodeSVG } from "qrcode.react";
import { Download, Printer } from "lucide-react";
import { COTISATION_MONTANT, WAVE_LIEN, WAVE_MARCHAND, WAVE_NUMERO } from "../lib/cotisation";

// Carte « Payer avec Wave » prête à scanner : le membre scanne le QR avec son téléphone
// (ou celui d'un ami), Wave s'ouvre sur le bon marchand. Aucun secret : c'est le lien public.
export default function WaveQrCard({ compact = false }: { compact?: boolean }) {
  const box = useRef<HTMLDivElement>(null);

  async function logoImg(): Promise<HTMLImageElement | null> {
    return new Promise((res) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = "/logo-hero.webp";
    });
  }

  async function makePng(): Promise<string> {
    const svg = box.current?.querySelector("svg");
    if (!svg) throw new Error("QR introuvable");
    const xml = new XMLSerializer().serializeToString(svg);
    const qr = new Image();
    await new Promise<void>((ok, ko) => { qr.onload = () => ok(); qr.onerror = () => ko(new Error("QR")); qr.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml); });
    const W = 800, H = 1100;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d")!;
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#7a1f2b"; g.lineWidth = 8; g.strokeRect(20, 20, W - 40, H - 40);
    g.textAlign = "center";
    const logo = await logoImg();
    if (logo) g.drawImage(logo, W / 2 - 70, 60, 140, 140);
    g.fillStyle = "#7a1f2b"; g.font = "bold 44px sans-serif"; g.fillText("Moustarchidine Junior", W / 2, 250);
    g.fillStyle = "#555"; g.font = "28px sans-serif"; g.fillText("Conseil UGB", W / 2, 292);
    g.fillStyle = "#111"; g.font = "bold 40px sans-serif"; g.fillText("Cotisation mensuelle", W / 2, 370);
    g.fillStyle = "#7a1f2b"; g.font = "bold 64px sans-serif"; g.fillText(`${COTISATION_MONTANT} FCFA`, W / 2, 445);
    g.fillStyle = "#fff"; g.fillRect(180, 480, 440, 440);
    g.drawImage(qr, 190, 490, 420, 420);
    g.fillStyle = "#111"; g.font = "bold 34px sans-serif"; g.fillText("Scanne pour payer avec Wave", W / 2, 975);
    g.fillStyle = "#555"; g.font = "26px sans-serif";
    g.fillText(`${WAVE_MARCHAND} · ${WAVE_NUMERO}`, W / 2, 1020);
    g.fillText("Après paiement, déclare-le dans ton espace membre.", W / 2, 1060);
    return c.toDataURL("image/png");
  }

  async function download() {
    try {
      const url = await makePng();
      const a = document.createElement("a"); a.href = url; a.download = "Carte-Wave-Cotisation.png"; a.click();
    } catch { toast.error("Impossible de créer l'image. Fais plutôt une capture d'écran."); }
  }

  async function print() {
    try {
      const url = await makePng();
      const w = window.open("", "_blank");
      if (!w) { toast.error("Autorise les fenêtres pop-up pour imprimer."); return; }
      w.document.write(`<title>Carte Wave</title><body style="margin:0;text-align:center"><img src="${url}" style="max-width:100%;max-height:100vh" onload="window.print()"></body>`);
      w.document.close();
    } catch { toast.error("Impossible d'imprimer."); }
  }

  return (
    <div className="wave-card" style={{ textAlign: "center", border: "2px solid #7a1f2b", borderRadius: 14, padding: compact ? 12 : 18, background: "#fff" }}>
      <strong style={{ color: "#7a1f2b" }}>Payer avec Wave : scanne le code</strong>
      <div ref={box} style={{ background: "#fff", display: "inline-block", padding: 10, margin: "10px 0" }}>
        <QRCodeSVG value={WAVE_LIEN} size={compact ? 170 : 220} level="M" includeMargin />
      </div>
      <div style={{ fontWeight: 700 }}>{COTISATION_MONTANT} FCFA · {WAVE_MARCHAND}</div>
      <div className="muted" style={{ fontSize: 13, margin: "2px 0 10px" }}>Wave {WAVE_NUMERO}</div>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
        <button type="button" className="secondary" onClick={download}><Download size={15} /> Télécharger la carte</button>
        <button type="button" className="secondary" onClick={print}><Printer size={15} /> Imprimer</button>
      </div>
    </div>
  );
}
