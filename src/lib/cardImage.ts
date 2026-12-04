import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";

export type CardImageOptions = {
  firstName: string;
  lastName: string;
  memberNumber: string;
  token: string;
  photoUrl?: string | null;
  orgName: string;
  footer: string; // ex. "Conseil UGB · Comité INTER-UNIVERSITAIRE" (peut être vide)
  logoUrl?: string | null;
};

const S = 3; // facteur de netteté : image 3x plus grande que l'affichage écran
const W = 340; // largeur de la carte (même que MemberCardView)
const MARGIN = 18; // marge blanche autour de la carte

function loadImage(src: string, cors: boolean): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (cors) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function circleImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, cx: number, cy: number, r: number, border: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  if (img) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - border, 0, Math.PI * 2);
    ctx.clip();
    // équivalent de object-fit: cover
    const d = (r - border) * 2;
    const scale = Math.max(d / img.width, d / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r - border / 2, 0, Math.PI * 2);
  ctx.lineWidth = border;
  ctx.strokeStyle = "#f3d9b1";
  ctx.stroke();
  ctx.restore();
}

function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${px}px`;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, maxWidth: number) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxWidth && s > 14) {
    s -= 1;
    ctx.font = `${weight} ${s}px ${family}`;
  }
}

/** Dessine la carte du membre sur un canvas et la télécharge en PNG. */
export async function downloadMemberCard(o: CardImageOptions): Promise<void> {
  const titleFont =
    getComputedStyle(document.documentElement).getPropertyValue("--font-title").trim() || "Georgia, 'Times New Roman', serif";
  const bodyFont = "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
  try {
    await document.fonts?.ready;
  } catch {
    /* polices non critiques */
  }

  const [logo, photo] = await Promise.all([
    loadImage(o.logoUrl || "/logo.png", true),
    o.photoUrl ? loadImage(o.photoUrl, true) : Promise.resolve(null),
  ]);

  // QR : même contenu que sur la carte affichée (préfixe MJM: + jeton personnel)
  const svg = renderToStaticMarkup(createElement(QRCodeSVG, { value: `MJM:${o.token}`, size: 190 * S, level: "M" })).replace(
    "<svg",
    '<svg xmlns="http://www.w3.org/2000/svg"'
  );
  const qr = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, false);
  if (!qr) throw new Error("QR code impossible à générer.");

  // --- Mise en page (mêmes proportions que MemberCardView) ---
  const hasPhoto = !!(o.photoUrl && photo);
  let y = 26;
  const logoCy = y + 31;
  y += 62;
  y += 10;
  const orgCy = y + 8;
  y += 16;
  y += 4;
  const labelCy = y + 7;
  y += 14;
  let photoCy = 0;
  if (hasPhoto) {
    y += 16;
    photoCy = y + 48;
    y += 96;
  }
  y += 16;
  const sepY = y;
  y += 1 + 16;
  const name1Cy = y + 15;
  const name2Cy = y + 45;
  y += 60;
  y += 10;
  const badgeTop = y;
  y += 22;
  y += 18;
  const qrBoxTop = y;
  y += 214 + 4 + 18;
  const footerTop = y;
  const H = y + (o.footer ? 30 : 0);

  const canvas = document.createElement("canvas");
  canvas.width = (W + MARGIN * 2) * S;
  canvas.height = (H + MARGIN * 2) * S;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponible.");
  ctx.scale(S, S);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // fond blanc (pratique pour WhatsApp / impression)
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W + MARGIN * 2, H + MARGIN * 2);

  ctx.save();
  ctx.translate(MARGIN, MARGIN);

  // ombre + forme arrondie de la carte
  ctx.save();
  ctx.shadowColor = "rgba(90, 31, 25, .35)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  roundRect(ctx, 0, 0, W, H, 22);
  ctx.fillStyle = "#7f3129";
  ctx.fill();
  ctx.restore();

  roundRect(ctx, 0, 0, W, H, 22);
  ctx.clip();

  // dégradé 160° rouge brique
  const ang = (160 * Math.PI) / 180;
  const dx = Math.sin(ang);
  const dy = -Math.cos(ang);
  const len = Math.abs(W * dx) + Math.abs(H * dy);
  const g = ctx.createLinearGradient(W / 2 - (dx * len) / 2, H / 2 - (dy * len) / 2, W / 2 + (dx * len) / 2, H / 2 + (dy * len) / 2);
  g.addColorStop(0, "#a2443a");
  g.addColorStop(0.58, "#7f3129");
  g.addColorStop(1, "#5a1f19");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // motif géométrique discret
  const tile = document.createElement("canvas");
  tile.width = 64 * S;
  tile.height = 64 * S;
  const t = tile.getContext("2d");
  if (t) {
    t.scale(S, S);
    t.strokeStyle = "#f3d9b1";
    t.lineWidth = 1;
    t.strokeRect(16, 16, 32, 32);
    t.save();
    t.translate(32, 32);
    t.rotate(Math.PI / 4);
    t.strokeRect(-16, -16, 32, 32);
    t.restore();
    t.beginPath();
    t.arc(32, 32, 6, 0, Math.PI * 2);
    t.stroke();
    const pattern = ctx.createPattern(tile, "repeat");
    if (pattern) {
      ctx.save();
      ctx.globalAlpha = 0.12;
      ctx.scale(1 / S, 1 / S);
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, W * S, H * S);
      ctx.restore();
    }
  }

  // bande dorée du haut
  const gold = ctx.createLinearGradient(0, 0, W, 0);
  gold.addColorStop(0, "#d9a066");
  gold.addColorStop(0.5, "#f3d9b1");
  gold.addColorStop(1, "#d9a066");
  ctx.fillStyle = gold;
  ctx.fillRect(0, 0, W, 5);

  const cx = W / 2;

  // logo
  circleImage(ctx, logo, cx, logoCy, 31, 2);

  // organisation + libellé
  ctx.fillStyle = "#fff";
  setSpacing(ctx, 0.5);
  fitFont(ctx, o.orgName, 700, 13, bodyFont, W - 44);
  ctx.fillText(o.orgName, cx, orgCy);
  ctx.fillStyle = "#f3d9b1";
  setSpacing(ctx, 2.9);
  ctx.font = `800 10.5px ${bodyFont}`;
  ctx.fillText("CARTE DE MEMBRE", cx, labelCy);
  setSpacing(ctx, 0);

  // photo
  if (hasPhoto) circleImage(ctx, photo, cx, photoCy, 48, 3);

  // séparateur
  const sep = ctx.createLinearGradient(W * 0.15, 0, W * 0.85, 0);
  sep.addColorStop(0, "rgba(217,160,102,0)");
  sep.addColorStop(0.5, "#d9a066");
  sep.addColorStop(1, "rgba(217,160,102,0)");
  ctx.fillStyle = sep;
  ctx.fillRect(W * 0.15, sepY, W * 0.7, 1);

  // nom
  ctx.fillStyle = "#fff";
  fitFont(ctx, o.firstName, 700, 26, titleFont, W - 44);
  ctx.fillText(o.firstName, cx, name1Cy);
  fitFont(ctx, o.lastName, 700, 26, titleFont, W - 44);
  ctx.fillText(o.lastName, cx, name2Cy);

  // pastille du numéro de membre
  setSpacing(ctx, 1.25);
  ctx.font = `800 12.5px ${bodyFont}`;
  const bw = ctx.measureText(o.memberNumber).width + 28;
  roundRect(ctx, cx - bw / 2, badgeTop, bw, 22, 11);
  ctx.fillStyle = "rgba(243, 217, 177, .16)";
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(243, 217, 177, .55)";
  ctx.stroke();
  ctx.fillStyle = "#f3d9b1";
  ctx.fillText(o.memberNumber, cx, badgeTop + 11.5);
  setSpacing(ctx, 0);

  // QR sur boîte blanche
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.25)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  roundRect(ctx, cx - 107, qrBoxTop, 214, 214, 16);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.restore();
  ctx.drawImage(qr, cx - 95, qrBoxTop + 12, 190, 190);

  // bas de carte
  if (o.footer) {
    ctx.fillStyle = gold;
    ctx.fillRect(0, footerTop, W, 30);
    ctx.fillStyle = "#4a1a14";
    setSpacing(ctx, 0.5);
    fitFont(ctx, o.footer, 800, 11, bodyFont, W - 28);
    ctx.fillText(o.footer, cx, footerTop + 15.5);
    setSpacing(ctx, 0);
  }

  ctx.restore();

  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Impossible de créer l'image.");

  const safe = `${o.firstName}-${o.lastName}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `carte-membre-${safe || "membre"}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}