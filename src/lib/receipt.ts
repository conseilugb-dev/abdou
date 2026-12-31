import jsPDF from "jspdf";

export type ReceiptData = {
  receiptNo: string;
  memberName: string;
  months: string[];          // « AAAA-MM »
  amountPerMonth: number;
  paidAt: string;            // date ISO (date + heure)
  validator: string;
  phone?: string | null;
  method?: string;           // « Wave » par défaut
  reference?: string | null; // référence de transaction, si elle est connue
  status?: "PAYÉ" | "VALIDÉ";
};

const monthName = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  const t = new Date(y, m - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const money = (n: number) => `${n.toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} FCFA`;

async function logoData(): Promise<string | null> {
  try {
    const res = await fetch("/logo.png");
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((ok) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result));
      fr.onerror = () => ok(null);
      fr.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Construit le reçu officiel (A5). Le même PDF sert au téléchargement, à l'aperçu, à l'impression et à l'e-mail. */
export async function buildReceiptPdf(d: ReceiptData): Promise<jsPDF> {
  const doc = new jsPDF({ unit: "mm", format: "a5" });
  const W = doc.internal.pageSize.getWidth();   // 148
  const H = doc.internal.pageSize.getHeight();  // 210
  const brand: [number, number, number] = [122, 31, 36];
  const ink: [number, number, number] = [40, 30, 28];
  const grey: [number, number, number] = [110, 100, 96];
  const cx = W / 2;

  // Cadre
  doc.setDrawColor(...brand);
  doc.setLineWidth(0.8);
  doc.rect(5, 5, W - 10, H - 10);
  doc.setLineWidth(0.2);
  doc.rect(6.6, 6.6, W - 13.2, H - 13.2);

  // En-tête officiel, centré, dans l'ordre demandé : logo / Moustarchidine Junior / CA & CTC / Conseil UGB / COMITÉ INTER-UNIVERSITAIRE
  const logo = await logoData();
  let y = 12;
  if (logo) {
    try { doc.addImage(logo, "PNG", cx - 13, y, 26, 26); y += 29; } catch { y += 2; }
  }
  doc.setTextColor(...brand);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("Moustarchidine Junior", cx, y + 3, { align: "center" });
  doc.setFontSize(12);
  doc.text("CA & CTC", cx, y + 9.5, { align: "center" });
  doc.setTextColor(...ink);
  doc.text("Conseil UGB", cx, y + 15.5, { align: "center" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...grey);
  doc.text("COMITÉ INTER-UNIVERSITAIRE", cx, y + 21, { align: "center" });
  y += 26;
  doc.setDrawColor(...brand);
  doc.setLineWidth(0.5);
  doc.line(20, y, W - 20, y);

  // Titre + numéro + statut
  y += 9;
  doc.setTextColor(...ink);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("REÇU DE PAIEMENT", cx, y, { align: "center" });
  doc.setFontSize(10);
  doc.setTextColor(...brand);
  doc.text(`N° ${d.receiptNo}`, cx, y + 6, { align: "center" });

  // Montant mis en valeur
  const total = d.amountPerMonth * d.months.length;
  y += 11;
  doc.setFillColor(247, 238, 226);
  doc.setDrawColor(...brand);
  doc.setLineWidth(0.3);
  doc.roundedRect(20, y, W - 40, 15, 2, 2, "FD");
  doc.setTextColor(...grey);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("MONTANT REÇU", cx, y + 5, { align: "center" });
  doc.setTextColor(...brand);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(money(total), cx, y + 12, { align: "center" });
  y += 22;

  // Détails
  const first = d.months[0];
  const last = d.months[d.months.length - 1];
  const when = new Date(d.paidAt).toLocaleString("fr-FR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(/[\u202f\u00a0]/g, " ");
  const rows: [string, string][] = [
    ["Reçu de", d.memberName],
    ["Téléphone", d.phone || "Non renseigné"],
    ["Motif", "Cotisation mensuelle"],
    ["Période", d.months.length === 1 ? monthName(first) : `${monthName(first)} à ${monthName(last)} (${d.months.length} mois)`],
    ["Date et heure", when],
    ["Mode de paiement", d.method || "Wave"],
    ["Réf. de transaction", d.reference || "Vérifiée sur le compte Wave"],
  ];
  doc.setLineWidth(0.15);
  for (const [k, v] of rows) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...grey);
    doc.text(k, 16, y);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...ink);
    const lines = doc.splitTextToSize(v, W - 66) as string[];
    doc.text(lines, 56, y);
    y += Math.max(7, lines.length * 5 + 2);
    doc.setDrawColor(230, 222, 218);
    doc.line(16, y - 4.2, W - 16, y - 4.2);
  }

  // Statut
  const status = d.status || "PAYÉ";
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...grey);
  doc.text("Statut", 16, y + 1);
  doc.setFillColor(22, 130, 70);
  doc.roundedRect(56, y - 4, 24, 7.5, 1.5, 1.5, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(status, 68, y + 1.1, { align: "center" });

  // Signature
  const sy = Math.max(y + 14, H - 52);
  doc.setTextColor(...grey);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("Paiement vérifié et validé par", 16, sy);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...ink);
  doc.text(d.validator, 16, sy + 5.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...grey);
  doc.text("Le responsable financier", W - 16, sy, { align: "right" });
  doc.setDrawColor(...grey);
  doc.setLineWidth(0.2);
  doc.line(W - 62, sy + 16, W - 16, sy + 16);
  doc.setFontSize(7.5);
  doc.text("Signature et cachet", W - 16, sy + 20, { align: "right" });

  // Pied de page
  doc.setDrawColor(...brand);
  doc.setLineWidth(0.4);
  doc.line(20, H - 17, W - 20, H - 17);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...brand);
  doc.text("Conseil UGB – Moustarchidine Junior", cx, H - 12, { align: "center" });
  return doc;
}

const fileName = (d: ReceiptData) => {
  const safe = d.memberName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-");
  return `Recu-${d.receiptNo}-${safe}.pdf`;
};

/** Reçu de cotisation en PDF (téléchargé sur l'appareil). */
export async function downloadReceiptPdf(d: ReceiptData): Promise<void> {
  const doc = await buildReceiptPdf(d);
  doc.save(fileName(d));
}

/** Ouvre le reçu dans un nouvel onglet (aperçu), ou lance l'impression. */
export async function openReceiptPdf(d: ReceiptData, print = false): Promise<void> {
  const tab = window.open("about:blank", "_blank"); // ouvert tout de suite pour ne pas être bloqué
  const doc = await buildReceiptPdf(d);
  if (print) doc.autoPrint();
  const url = String(doc.output("bloburl"));
  if (tab) tab.location.href = url; else window.location.href = url;
}

/** Le même PDF sous forme de fichier (pour l'envoi par e-mail). */
export async function receiptPdfBlob(d: ReceiptData): Promise<Blob> {
  const doc = await buildReceiptPdf(d);
  return doc.output("blob");
}
