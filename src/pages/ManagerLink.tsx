<<<<<<< HEAD
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import jsQR from "jsqr";
import { Camera, CheckCircle2, AlertTriangle, XCircle, RefreshCw, Search, Trash2 } from "lucide-react";
=======
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { RefreshCw, Search } from "lucide-react";
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
import { supabase } from "../lib/supabase";
import OrgHeader from "../components/OrgHeader";
import Footer from "../components/Footer";
import EmptyState from "../components/EmptyState";
<<<<<<< HEAD
import { descriptionForDisplay } from "../lib/site";

type Status = "Présent" | "Absent";
type Row = { id: string; first_name: string; last_name: string; ufr: string | null; status: Status | null };
=======

type Status = "Présent" | "Absent" | "Excusé";
type Row = { id: string; first_name: string; last_name: string; status: Status | null };
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
type Sheet = {
  found: boolean;
  name?: string;
  start?: string;
  state?: "ok" | "early" | "late" | "cancelled";
<<<<<<< HEAD
  description?: string | null;
  locked?: boolean;
  locked_by?: string | null;
  locked_at?: string | null;
  members?: Row[];
};
type Tab = "appel" | "scan" | "invites";
=======
  members?: Row[];
};
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819

const CLOSED_MESSAGE: Record<string, string> = {
  early: "Le lien s'ouvre 1 heure avant le début de l'activité.",
  late: "Ce lien a expiré : l'activité est terminée.",
  cancelled: "Cette activité est annulée.",
};

const BUTTONS: { value: Status; label: string; color: string }[] = [
  { value: "Présent", label: "Présent", color: "#18794e" },
  { value: "Absent", label: "Absent", color: "#b42318" },
<<<<<<< HEAD
];

const PREFIX = "MJM:";

function speak(text: string) {
  try {
    if (!("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "fr-FR";
    u.rate = 0.95;
    const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith("fr"));
    if (voice) u.voice = voice;
    synth.speak(u);
  } catch {
    /* voix non disponible */
  }
}

function feedback(success: boolean) {
  try {
    navigator.vibrate?.(success ? 80 : [60, 40, 60]);
  } catch {
    /* vibration non disponible */
  }
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = success ? 880 : 220;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    setTimeout(() => void ctx.close(), 300);
  } catch {
    /* son non disponible */
  }
}

/* ---------------------------------------------------------------- Scanner */

type ScanData = { ok: boolean; already?: boolean; member_id?: string; name?: string; ufr?: string | null; message: string };
type ScanOutcome = { queued: true } | { queued: false; data: ScanData };
type ScanResult = { kind: "ok" | "already" | "error" | "queued"; name?: string; ufr?: string | null; message: string; at: Date };
const SCAN_STYLE = {
  ok: { bg: "#e5f5ec", border: "#abefc6", color: "#067647" },
  already: { bg: "#fff8e6", border: "#f5d78a", color: "#8a5a00" },
  error: { bg: "#fef3f2", border: "#fecdca", color: "#b42318" },
  queued: { bg: "#fff8e6", border: "#f5d78a", color: "#8a5a00" },
};

function Scanner({ onScan, onMarked }: { onScan: (code: string) => Promise<ScanOutcome>; onMarked: (memberId: string) => void }) {
  const [running, setRunning] = useState(false);
  const [camError, setCamError] = useState("");
  const [results, setResults] = useState<ScanResult[]>([]);
  const [voiceOn, setVoiceOn] = useState(true);
  const voiceRef = useRef(voiceOn);
  voiceRef.current = voiceOn;

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const lastTickRef = useRef(0);
  const busyRef = useRef(false);
  const lastScanRef = useRef({ code: "", at: 0 });

  const handleCode = useCallback(
    async (code: string) => {
      const now = Date.now();
      if (busyRef.current) return;
      if (lastScanRef.current.code === code && now - lastScanRef.current.at < 4000) return;
      lastScanRef.current = { code, at: now };

      busyRef.current = true;
      const out = await onScan(code);
      busyRef.current = false;

      const push = (r: ScanResult) => setResults((prev) => [r, ...prev].slice(0, 8));
      if (out.queued) {
        push({ kind: "queued", message: "Hors ligne : scan gardé sur ce téléphone, envoi dès que le réseau revient.", at: new Date() });
        feedback(true);
        if (voiceRef.current) speak("Scan gardé, envoi plus tard.");
        return;
      }
      const r = out.data;
      push({ kind: r.ok ? (r.already ? "already" : "ok") : "error", name: r.name, ufr: r.ufr, message: r.message, at: new Date() });
      feedback(r.ok && !r.already);
      if (voiceRef.current) {
        if (r.ok && !r.already) speak(`${r.name}, présent`);
        else if (r.ok) speak(`${r.name}, déjà pointé`);
        else speak(r.name ? `${r.name}. ${r.message}` : r.message);
      }
      if (r.ok && r.member_id) onMarked(r.member_id);
    },
    [onScan, onMarked]
  );

  const stop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRunning(false);
  }, []);

  const tick = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const now = performance.now();
    if (video && canvas && now - lastTickRef.current > 120 && video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth) {
      lastTickRef.current = now;
      const scale = Math.min(1, 640 / video.videoWidth);
      const w = Math.round(video.videoWidth * scale);
      const h = Math.round(video.videoHeight * scale);
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, w, h);
        const img = ctx.getImageData(0, 0, w, h);
        const code = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
        if (code && code.data.startsWith(PREFIX)) void handleCode(code.data.slice(PREFIX.length));
      }
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [handleCode]);

  async function start() {
    setCamError("");
    if (voiceRef.current) speak("Scanner prêt");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      video.srcObject = stream;
      video.setAttribute("playsinline", "true");
      await video.play();
      setRunning(true);
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setCamError("Impossible d'utiliser la caméra. Autorise l'accès à la caméra dans le navigateur.");
    }
  }

  useEffect(() => stop, [stop]);

  const current = results[0];

  return (
    <div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, margin: "6px 0 12px" }}>
        <input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} style={{ width: 20, height: 20, padding: 0 }} />
        Lire le nom à haute voix
      </label>

      <div style={{ position: "relative", maxWidth: 520, margin: "0 auto" }}>
        <video ref={videoRef} muted playsInline style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover", borderRadius: 16, background: "#000", display: "block" }} />
        {running && (
          <div style={{ position: "absolute", inset: "16%", border: "3px solid rgba(255,255,255,.9)", borderRadius: 18, boxShadow: "0 0 0 9999px rgba(0,0,0,.25)", pointerEvents: "none" }} />
        )}
        {!running && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
            <button type="button" className="primary" onClick={start}>
              <Camera size={18} /> Démarrer la caméra
            </button>
          </div>
        )}
      </div>
      <canvas ref={canvasRef} style={{ display: "none" }} />

      {running && (
        <div style={{ textAlign: "center", marginTop: 12 }}>
          <button type="button" className="secondary" onClick={stop}>Arrêter la caméra</button>
        </div>
      )}
      {camError && <div className="error-box" role="alert" style={{ marginTop: 12 }}>{camError}</div>}

      {current && (
        <div
          role="status"
          style={{
            marginTop: 16, padding: "16px 18px", borderRadius: 14, textAlign: "center",
            background: SCAN_STYLE[current.kind].bg, border: `1px solid ${SCAN_STYLE[current.kind].border}`, color: SCAN_STYLE[current.kind].color,
          }}
        >
          {current.kind === "ok" && <CheckCircle2 size={44} />}
          {current.kind === "already" && <AlertTriangle size={44} />}
          {current.kind === "error" && <XCircle size={44} />}
          {current.kind === "queued" && <AlertTriangle size={44} />}
          {current.name && <div style={{ fontSize: 24, fontWeight: 800, marginTop: 6 }}>{current.name}</div>}
          {current.ufr && <div style={{ fontSize: 16, fontWeight: 700 }}>UFR : {current.ufr}</div>}
          {current.kind === "ok" && <div style={{ fontSize: 30, fontWeight: 900, letterSpacing: ".08em" }}>PRÉSENT</div>}
          {current.kind === "already" && <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: ".06em" }}>DÉJÀ POINTÉ</div>}
          {(current.kind === "error" || current.kind === "queued") && <div style={{ fontWeight: 700, marginTop: 2 }}>{current.kind === "queued" ? "EN ATTENTE D'ENVOI" : current.message}</div>}
          {current.kind === "queued" && <div style={{ fontSize: 14, marginTop: 4 }}>{current.message}</div>}
        </div>
      )}

      {results.length > 1 && (
        <div style={{ marginTop: 14 }}>
          <strong>Derniers scans</strong>
          {results.slice(1).map((r, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderTop: "1px solid #eee" }}>
              <span style={{ color: SCAN_STYLE[r.kind].color, fontWeight: 700 }}>
                {r.kind === "ok" ? "✓" : r.kind === "already" ? "•" : r.kind === "queued" ? "⏳" : "✗"} {r.name ? `${r.name}${r.ufr ? ` (${r.ufr})` : ""} — ${r.kind === "ok" ? "présent" : r.kind === "already" ? "déjà pointé" : r.message}` : r.message}
              </span>
              <span style={{ fontSize: 13, color: "#667085" }}>{r.at.toLocaleTimeString("fr-FR")}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Invités */

type Guest = { id: string; first_name: string; last_name: string };

function Guests({ token, actor, locked }: { token: string; actor: string; locked: boolean }) {
  const [guests, setGuests] = useState<Guest[]>([]);
  const [lastName, setLastName] = useState("");
  const [firstName, setFirstName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lastNameRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc("ml_guests", { p_token: token });
    const r = data as { ok: boolean; message?: string; guests?: Guest[] } | null;
    if (rpcError || !r?.ok) {
      setError(
        /does not exist|schema cache|relation/i.test(rpcError?.message || "")
          ? "La table des invités n'existe pas encore : l'administrateur doit lancer activity_guests.sql dans Supabase."
          : r?.message || rpcError?.message || "Chargement impossible."
      );
    } else {
      setGuests(r.guests || []);
      setError("");
    }
    setLoading(false);
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("ml_add_guest", {
      p_token: token,
      p_first_name: firstName,
      p_last_name: lastName,
      p_actor: actor,
    });
    setBusy(false);
    const r = data as { ok: boolean; message?: string } | null;
    if (rpcError || !r?.ok) {
      setError(r?.message || rpcError?.message || "Ajout impossible.");
      return;
    }
    setLastName("");
    setFirstName("");
    await load();
    lastNameRef.current?.focus();
  }

  async function remove(g: Guest) {
    if (!confirm(`Retirer ${g.first_name} ${g.last_name} de cette activité ?`)) return;
    setError("");
    const { data, error: rpcError } = await supabase.rpc("ml_remove_guest", { p_token: token, p_guest_id: g.id, p_actor: actor });
    const r = data as { ok: boolean; message?: string } | null;
    if (rpcError || !r?.ok) {
      setError(r?.message || rpcError?.message || "Suppression impossible.");
      return;
    }
    await load();
  }

  return (
    <div>
      <p style={{ margin: "6px 0 12px", fontSize: 14, color: "#667085" }}>
        Personnes extérieures à l'organisation : note seulement leur nom et leur prénom. Elles ne comptent pas dans les statistiques des membres.
      </p>
      {locked && <div className="error-box" role="alert">Appel verrouillé : la liste des invités ne peut plus être modifiée.</div>}
      {!locked && <form onSubmit={add}>
        <div className="form-grid">
          <label>
            Nom
            <input ref={lastNameRef} required value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={80} autoComplete="off" />
          </label>
          <label>
            Prénom
            <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={80} autoComplete="off" />
          </label>
        </div>
        <div style={{ marginTop: 12 }}>
          <button className="primary" disabled={busy}>{busy ? "Ajout…" : "Ajouter l'invité"}</button>
        </div>
      </form>}

      {error && <div className="error-box" role="alert" style={{ marginTop: 12 }}>{error}</div>}

      <h3 style={{ margin: "20px 0 6px" }}>Liste ({guests.length})</h3>
      {loading && <p role="status">Chargement…</p>}
      {!loading && !guests.length && !error && <EmptyState compact icon="guests" title="Aucun invité" hint="Ajoute les personnes extérieures ci-dessus." />}
      {guests.map((g) => (
        <div key={g.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid #e6e8ec" }}>
          <span style={{ fontWeight: 700 }}>{g.first_name} {g.last_name}</span>
          {!locked && (
            <button type="button" className="icon-btn danger" title="Retirer" onClick={() => void remove(g)}>
              <Trash2 size={17} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------- Page */

type QItem =
  | { id: string; type: "mark"; memberId: string; status: Status; by: string }
  | { id: string; type: "scan"; code: string; by: string };

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* stockage plein ou indisponible */
  }
}

// Vrai quand l'échec vient du réseau (et pas d'un refus du serveur).
function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const msg = String((err as { message?: string })?.message ?? err ?? "");
  return /failed to fetch|networkerror|network request failed|load failed|fetch/i.test(msg);
}

function applyPending(list: Row[], queue: QItem[]): Row[] {
  const marks = new Map<string, Status>();
  queue.forEach((q) => {
    if (q.type === "mark") marks.set(q.memberId, q.status);
  });
  return marks.size ? list.map((r) => (marks.has(r.id) ? { ...r, status: marks.get(r.id)! } : r)) : list;
}

export default function ManagerLink() {
  const { token = "" } = useParams();
  const queueKey = `mj_ml_queue_${token}`;
  const sheetKey = `mj_ml_sheet_${token}`;

=======
  { value: "Excusé", label: "Excusé", color: "#b54708" },
];

export default function ManagerLink() {
  const { token = "" } = useParams();
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [booting, setBooting] = useState(true);
  const [busyId, setBusyId] = useState("");
<<<<<<< HEAD
  const [tab, setTab] = useState<Tab>("appel");
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [queue, setQueue] = useState<QItem[]>(() => readJson<QItem[]>(queueKey, []));
  const queueRef = useRef<QItem[]>(queue);
  const flushing = useRef(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState("");
  const [summary, setSummary] = useState<{ guests: Guest[]; guestsOk: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const nameKey = `mj_ml_name_${token}`;
  const [actor, setActor] = useState(() => {
    try {
      return localStorage.getItem(nameKey) || "";
    } catch {
      return "";
    }
  });
  const [nameDraft, setNameDraft] = useState("");
  const locked = !!sheet?.locked;
=======
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819

  // Le lien est secret : on empêche son indexation et son envoi à d'autres sites.
  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    const ref = document.createElement("meta");
    ref.name = "referrer";
    ref.content = "no-referrer";
    document.head.append(robots, ref);
    return () => {
      robots.remove();
      ref.remove();
    };
  }, []);

<<<<<<< HEAD
  const persistQueue = useCallback(
    (next: QItem[]) => {
      queueRef.current = next;
      setQueue(next);
      writeJson(queueKey, next);
    },
    [queueKey]
  );

  const enqueue = useCallback(
    (item: QItem) => {
      let next = queueRef.current;
      if (item.type === "mark") next = next.filter((q) => !(q.type === "mark" && q.memberId === item.memberId));
      if (item.type === "scan" && next.some((q) => q.type === "scan" && q.code === item.code)) return;
      persistQueue([...next, item]);
    },
    [persistQueue]
  );

  // Envoie une action au serveur : { network: true } si le réseau a échoué.
  const send = useCallback(
    async (item: QItem): Promise<{ network: true } | { network: false; data: { ok: boolean; message?: string; [k: string]: unknown } }> => {
      try {
        const { data, error: rpcError } =
          item.type === "mark"
            ? await supabase.rpc("ml_mark", { p_token: token, p_member_id: item.memberId, p_status: item.status, p_actor: item.by || "" })
            : await supabase.rpc("ml_scan", { p_token: token, p_card_token: item.code, p_actor: item.by || "" });
        if (rpcError) {
          if (isNetworkError(rpcError)) return { network: true };
          return { network: false, data: { ok: false, message: rpcError.message } };
        }
        return { network: false, data: data as { ok: boolean; message?: string } };
      } catch {
        return { network: true };
      }
    },
    [token]
  );

  const load = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc("ml_sheet", { p_token: token });
    if (rpcError) {
      if (isNetworkError(rpcError)) {
        const cached = readJson<Sheet | null>(sheetKey, null);
        if (cached?.found) {
          setSheet(cached);
          setRows(applyPending(cached.members || [], queueRef.current));
          setBooting(false);
          return;
        }
        setError("Pas de connexion. Réessaie quand le réseau est revenu.");
      } else {
        setError("Impossible de charger la feuille d'appel : " + rpcError.message);
      }
=======
  const load = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc("ml_sheet", { p_token: token });
    if (rpcError) {
      setError("Impossible de charger la feuille d'appel : " + rpcError.message);
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
      setBooting(false);
      return;
    }
    const result = data as Sheet;
    setSheet(result);
<<<<<<< HEAD
    setRows(applyPending(result?.members || [], queueRef.current));
    if (result?.found && result.state === "ok") writeJson(sheetKey, result);
    setError("");
    setBooting(false);
  }, [token, sheetKey]);

  // Envoie les pointages gardés sur le téléphone, dans l'ordre.
  const flush = useCallback(async () => {
    if (flushing.current || !queueRef.current.length) return;
    flushing.current = true;
    setSyncing(true);
    let sent = 0;
    const refused: string[] = [];
    try {
      while (queueRef.current.length) {
        const item = queueRef.current[0];
        const res = await send(item);
        if (res.network) break;
        const r = res.data;
        if (r?.ok) sent += 1;
        else refused.push(`${typeof r?.name === "string" ? r.name + " : " : ""}${r?.message || "refusé"}`);
        persistQueue(queueRef.current.slice(1));
      }
    } finally {
      flushing.current = false;
      setSyncing(false);
    }
    if (refused.length) {
      setError(`${refused.length} pointage(s) refusé(s) par le serveur : ${refused.slice(0, 3).join(" · ")}`);
    }
    if (sent || refused.length) void load();
    if (sent && !queueRef.current.length && !refused.length) {
      setSyncNote(`✓ Tout est envoyé (${sent} pointage${sent > 1 ? "s" : ""}).`);
      window.setTimeout(() => setSyncNote(""), 5000);
    }
  }, [send, persistQueue, load]);
=======
    setRows(result?.members || []);
    setError("");
    setBooting(false);
  }, [token]);
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819

  useEffect(() => {
    void load();
    // Rafraîchit toutes les 20 s pour voir aussi les pointages du 2e responsable.
    const timer = window.setInterval(() => {
<<<<<<< HEAD
      if (!document.hidden && !queueRef.current.length) void load();
=======
      if (!document.hidden) void load();
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
    }, 20000);
    return () => window.clearInterval(timer);
  }, [load]);

<<<<<<< HEAD
  // Réseau : suivi de l'état et envoi automatique au retour de la connexion.
  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      void flush();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    const timer = window.setInterval(() => {
      if (queueRef.current.length) void flush();
    }, 8000);
    if (queueRef.current.length) void flush();
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.clearInterval(timer);
    };
  }, [flush]);

  // Un membre scanné apparaît tout de suite « Présent » dans l'appel.
  const markedByScan = useCallback((memberId: string) => {
    setRows((list) => list.map((r) => (r.id === memberId ? { ...r, status: "Présent" } : r)));
  }, []);

  // Scan : envoyé tout de suite, ou gardé sur le téléphone s'il n'y a pas de réseau.
  const doScan = useCallback(
    async (code: string): Promise<ScanOutcome> => {
      const item: QItem = { id: newId(), type: "scan", code, by: actor };
      if (queueRef.current.length || !navigator.onLine) {
        enqueue(item);
        return { queued: true };
      }
      const res = await send(item);
      if (res.network) {
        enqueue(item);
        return { queued: true };
      }
      if ((res.data as { locked?: boolean }).locked) void load();
      return { queued: false, data: res.data as ScanData };
    },
    [send, enqueue, actor, load]
  );

  async function mark(member: Row, status: Status) {
    if (busyId || locked) return;
    setError("");
    const previous = rows;
    const item: QItem = { id: newId(), type: "mark", memberId: member.id, status, by: actor };
    setRows((list) => list.map((r) => (r.id === member.id ? { ...r, status } : r)));

    // Réseau coupé, ou des envois déjà en attente : on garde l'ordre en passant par la file.
    if (queueRef.current.length || !navigator.onLine) {
      enqueue(item);
      return;
    }
    setBusyId(member.id);
    const res = await send(item);
    setBusyId("");
    if (res.network) {
      enqueue(item);
      return;
    }
    if (!res.data?.ok) {
      setRows(previous);
      if ((res.data as { locked?: boolean })?.locked) void load();
      setError(res.data?.message || "Enregistrement impossible.");
    }
  }

  function saveName(e: FormEvent) {
    e.preventDefault();
    const n = nameDraft.replace(/\s+/g, " ").trim().slice(0, 60);
    if (n.length < 2) {
      setError("Indique ton prénom et ton nom (2 lettres minimum).");
      return;
    }
    setError("");
    try {
      localStorage.setItem(nameKey, n);
    } catch {
      /* stockage indisponible */
    }
    setActor(n);
  }

  function changeName() {
    try {
      localStorage.removeItem(nameKey);
    } catch {
      /* stockage indisponible */
    }
    setNameDraft(actor);
    setActor("");
  }

  async function finish() {
    if (!confirm("Verrouiller l'appel ?\n\nPlus aucun pointage ne sera possible avec ce lien. Seul l'administrateur pourra le rouvrir.")) return;
    setError("");
    await flush();
    if (queueRef.current.length) {
      setError("Des pointages ne sont pas encore envoyés. Réessaie quand la connexion est revenue.");
      return;
    }
    const { data, error: rpcError } = await supabase.rpc("ml_finish", { p_token: token, p_actor: actor });
    const r = data as { ok: boolean; message?: string } | null;
    if (rpcError || !r?.ok) {
      setError(r?.message || (isNetworkError(rpcError) ? "Pas de connexion. Réessaie." : rpcError?.message) || "Impossible de verrouiller l'appel.");
      return;
    }
    await load();
  }

  async function openSummary() {
    setError("");
    await flush();
    const { data, error: rpcError } = await supabase.rpc("ml_guests", { p_token: token });
    const r = data as { ok: boolean; guests?: Guest[] } | null;
    setSummary({ guests: !rpcError && r?.ok ? r.guests || [] : [], guestsOk: !rpcError && !!r?.ok });
    setCopied(false);
  }

  const pendingIds = useMemo(() => new Set(queue.filter((q) => q.type === "mark").map((q) => (q as { memberId: string }).memberId)), [queue]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((m) => `${m.first_name} ${m.last_name} ${m.last_name} ${m.first_name} ${m.ufr || ""}`.toLowerCase().includes(q));
  }, [rows, query]);

  const present = rows.filter((r) => r.status === "Présent").length;
  const absent = rows.filter((r) => r.status === "Absent").length;
  const unmarked = rows.length - present - absent;
  const dateText = sheet?.start ? new Date(sheet.start).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" }) : "";
  const isOpen = !booting && sheet?.found && sheet.state === "ok";

  const descText = useMemo(() => descriptionForDisplay(sheet?.description), [sheet?.description]);

  const summaryText = useMemo(() => {
    if (!summary) return "";
    const full = (r: Row) => `${r.first_name} ${r.last_name}${r.ufr ? ` (${r.ufr})` : ""}`;
    const absents = rows.filter((r) => r.status === "Absent").map(full);
    const lines = [
      `Compte rendu d'appel — ${sheet?.name || ""}`,
      dateText,
      `Responsable : ${actor}`,
      "",
      `Présents : ${present} / ${rows.length}`,
      `Absents : ${absent}${absents.length ? "\n" + absents.map((n) => `- ${n}`).join("\n") : ""}`,
      `Non pointés : ${unmarked}`,
      summary.guestsOk
        ? `Invités : ${summary.guests.length}${summary.guests.length ? "\n" + summary.guests.map((g) => `- ${g.first_name} ${g.last_name}`).join("\n") : ""}`
        : "Invités : (non chargés)",
    ];
    return lines.join("\n");
  }, [summary, rows, sheet?.name, dateText, present, absent, unmarked, actor]);

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("Copie impossible sur ce navigateur.");
    }
  }

  function tabStyle(active: boolean) {
    return {
      flex: 1,
      minHeight: 42,
      borderRadius: 10,
      fontWeight: 700,
      cursor: "pointer",
      border: "2px solid #18794e",
      background: active ? "#18794e" : "#fff",
      color: active ? "#fff" : "#18794e",
    } as const;
  }

  function goTab(next: Tab) {
    setTab(next);
    if (next === "appel" && !queueRef.current.length) void load();
  }
=======
  async function mark(member: Row, status: Status) {
    if (busyId) return;
    setBusyId(member.id);
    setError("");
    const previous = rows;
    setRows((list) => list.map((r) => (r.id === member.id ? { ...r, status } : r)));
    try {
      const { data, error: rpcError } = await supabase.rpc("ml_mark", {
        p_token: token,
        p_member_id: member.id,
        p_status: status,
      });
      const result = data as { ok: boolean; message?: string } | null;
      if (rpcError || !result?.ok) {
        setRows(previous);
        setError(result?.message || rpcError?.message || "Enregistrement impossible.");
      }
    } catch {
      setRows(previous);
      setError("Connexion impossible. Vérifie ton réseau et réessaie.");
    } finally {
      setBusyId("");
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((m) => `${m.first_name} ${m.last_name} ${m.last_name} ${m.first_name}`.toLowerCase().includes(q));
  }, [rows, query]);

  const present = rows.filter((r) => r.status === "Présent").length;
  const dateText = sheet?.start
    ? new Date(sheet.start).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })
    : "";
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819

  return (
    <div className="login-screen" style={{ alignItems: "flex-start" }}>
      <div className="login-card" style={{ width: "min(560px, 100%)" }}>
        <img className="login-logo" src="/logo.png" alt="Conseil UGB" />
        <h1>Feuille d'appel</h1>
        <OrgHeader />

        {booting && <p role="status">Chargement…</p>}

        {!booting && sheet && !sheet.found && (
          <div className="error-box" role="alert">Lien invalide ou désactivé. Demande un nouveau lien à l'administrateur.</div>
        )}

        {!booting && sheet?.found && (
          <>
            <h2 style={{ margin: "0 0 4px", fontSize: 18, textAlign: "center" }}>{sheet.name}</h2>
            <p style={{ margin: "0 0 8px", textAlign: "center" }}>{dateText}</p>
          </>
        )}

        {!booting && sheet?.found && sheet.state && sheet.state !== "ok" && (
          <div className="error-box" role="alert">{CLOSED_MESSAGE[sheet.state]}</div>
        )}

<<<<<<< HEAD
        {(!online || queue.length > 0) && (
          <div
            role="status"
            style={{ margin: "8px 0", padding: "10px 12px", borderRadius: 10, background: "#fff8e6", border: "1px solid #f5d78a", color: "#8a5a00", fontWeight: 700, fontSize: 14 }}
          >
            {!online ? "Hors ligne : tes pointages sont gardés sur ce téléphone et seront envoyés dès que le réseau revient." : "Envoi en attente."}
            {queue.length > 0 && (
              <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span>{queue.length} pointage{queue.length > 1 ? "s" : ""} pas encore envoyé{queue.length > 1 ? "s" : ""}</span>
                {online && (
                  <button type="button" className="secondary" style={{ minHeight: 32, padding: "4px 10px" }} disabled={syncing} onClick={() => void flush()}>
                    {syncing ? "Envoi…" : "Envoyer maintenant"}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {syncNote && online && !queue.length && (
          <div role="status" style={{ margin: "8px 0", padding: "8px 12px", borderRadius: 10, background: "#e5f5ec", border: "1px solid #abefc6", color: "#067647", fontWeight: 700, fontSize: 14 }}>
            {syncNote}
          </div>
        )}

        {isOpen && !actor && (
          <form onSubmit={saveName} style={{ margin: "12px 0" }}>
            <p style={{ margin: "0 0 10px", fontWeight: 700, textAlign: "center" }}>Avant de commencer, indique ton nom</p>
            <p style={{ margin: "0 0 10px", fontSize: 14, color: "#667085", textAlign: "center" }}>
              Il sera enregistré avec chaque pointage que tu fais, pour savoir qui a pointé.
            </p>
            <input
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Prénom et nom"
              autoComplete="name"
              maxLength={60}
              aria-label="Ton prénom et ton nom"
              required
            />
            <div style={{ marginTop: 12 }}>
              <button className="primary full">Continuer</button>
            </div>
          </form>
        )}

        {isOpen && !!actor && (
          <>
            <p style={{ margin: "0 0 6px", textAlign: "center", fontSize: 14 }}>
              Pointage fait par <strong>{actor}</strong> ·{" "}
              <button type="button" className="forgot-password" onClick={changeName}>Ce n'est pas moi</button>
            </p>
            {locked && (
              <div role="status" style={{ margin: "8px 0", padding: "10px 12px", borderRadius: 10, background: "#fef3f2", border: "1px solid #fecdca", color: "#b42318", fontWeight: 700, fontSize: 14 }}>
                🔒 Appel terminé et verrouillé{sheet?.locked_by ? ` par ${sheet.locked_by}` : ""}
                {sheet?.locked_at ? ` le ${new Date(sheet.locked_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}` : ""}.
                Plus aucun pointage n'est possible avec ce lien.
              </div>
            )}
            <div style={{ display: "flex", gap: 6, margin: "8px 0 12px" }}>
              <button type="button" style={tabStyle(tab === "appel")} onClick={() => goTab("appel")}>Appel</button>
              {!locked && <button type="button" style={tabStyle(tab === "scan")} onClick={() => goTab("scan")}>Scanner</button>}
              <button type="button" style={tabStyle(tab === "invites")} onClick={() => goTab("invites")}>Invités</button>
            </div>

            {descText && (
              <details open style={{ margin: "0 0 12px", padding: "10px 12px", borderRadius: 10, background: "#eff8ff", border: "1px solid #b2ddff" }}>
                <summary style={{ cursor: "pointer", fontWeight: 700, color: "#175cd3" }}>Description de l'activité</summary>
                <div style={{ whiteSpace: "pre-wrap", fontSize: 14, marginTop: 8 }}>{descText}</div>
              </details>
            )}

            {tab === "appel" && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "6px 0 10px" }}>
                  <strong style={{ color: "#18794e" }}>{present} présent{present > 1 ? "s" : ""} / {rows.length}</strong>
                  <button type="button" className="secondary" style={{ minHeight: 34, padding: "5px 12px" }} onClick={() => void load()}>
                    <RefreshCw size={15} /> Actualiser
                  </button>
                </div>

                <button type="button" className="primary full" style={{ marginBottom: 12 }} onClick={() => void openSummary()}>
                  {locked ? "Voir le compte rendu" : "Terminer l'appel"}
                </button>

                {summary && (
                  <div style={{ marginBottom: 14, padding: 14, borderRadius: 12, border: "1px solid #abefc6", background: "#f6fef9" }}>
                    <strong>Compte rendu</strong>
                    {queue.length > 0 && (
                      <div className="error-box" role="alert" style={{ margin: "8px 0" }}>
                        {queue.length} pointage{queue.length > 1 ? "s" : ""} pas encore envoyé{queue.length > 1 ? "s" : ""} : le compte rendu peut être incomplet.
                      </div>
                    )}
                    <div style={{ whiteSpace: "pre-wrap", margin: "8px 0 12px", fontSize: 14 }}>{summaryText}</div>
                    <div style={{ display: "grid", gap: 8 }}>
                      <a
                        className="primary full"
                        style={{ textDecoration: "none", textAlign: "center" }}
                        target="_blank"
                        rel="noreferrer"
                        href={`https://wa.me/?text=${encodeURIComponent(summaryText)}`}
                      >
                        Envoyer par WhatsApp
                      </a>
                      <button type="button" className="secondary full" onClick={() => void copySummary()}>{copied ? "Copié" : "Copier le texte"}</button>
                      {!locked && (
                        <button type="button" className="primary full" style={{ background: "#b42318", borderColor: "#b42318" }} onClick={() => void finish()}>
                          🔒 Verrouiller l'appel (terminé)
                        </button>
                      )}
                      <button type="button" className="secondary full" onClick={() => setSummary(null)}>Fermer</button>
                    </div>
                  </div>
                )}

                <div className="input-icon">
                  <Search size={18} />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Chercher (prénom, nom ou UFR)" autoComplete="off" aria-label="Chercher un membre" />
                </div>

                {filtered.map((m) => (
                  <div key={m.id} style={{ padding: "10px 0", borderBottom: "1px solid #e6e8ec", opacity: busyId === m.id ? 0.6 : 1 }}>
                    <div style={{ marginBottom: 6 }}>
                      <span style={{ fontWeight: 700 }}>{m.first_name} {m.last_name}</span>
                      {m.ufr && <span style={{ marginLeft: 8, fontSize: 13, fontWeight: 700, color: "#175cd3", background: "#eff8ff", borderRadius: 6, padding: "2px 8px" }}>{m.ufr}</span>}
                      {pendingIds.has(m.id) && <span title="En attente d'envoi" style={{ marginLeft: 8, fontSize: 13, color: "#8a5a00" }}>⏳ en attente</span>}
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      {BUTTONS.map((b) => {
                        const on = m.status === b.value;
                        return (
                          <button
                            key={b.value}
                            type="button"
                            disabled={!!busyId || locked}
                            onClick={() => void mark(m, b.value)}
                            aria-pressed={on}
                            style={{
                              flex: 1, minHeight: 40, borderRadius: 8, fontWeight: 700, cursor: "pointer",
                              border: `2px solid ${b.color}`, background: on ? b.color : "#fff", color: on ? "#fff" : b.color,
                            }}
                          >
                            {b.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {!filtered.length && <EmptyState compact icon="search" title="Aucun membre trouvé" hint="Vérifie l'orthographe." />}
              </>
            )}

            {tab === "scan" && !locked && (
              <>
                <p style={{ margin: "0 0 6px", textAlign: "center", fontWeight: 700, color: "#18794e" }}>
                  {present} présent{present > 1 ? "s" : ""} / {rows.length}
                </p>
                <Scanner onScan={doScan} onMarked={markedByScan} />
              </>
            )}

            {tab === "invites" && <Guests token={token} actor={actor} locked={locked} />}
=======
        {!booting && sheet?.found && sheet.state === "ok" && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "6px 0 10px" }}>
              <strong style={{ color: "#18794e" }}>{present} présent{present > 1 ? "s" : ""} / {rows.length}</strong>
              <button type="button" className="secondary" style={{ minHeight: 34, padding: "5px 12px" }} onClick={() => void load()}>
                <RefreshCw size={15} /> Actualiser
              </button>
            </div>

            <div className="input-icon">
              <Search size={18} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Chercher un membre"
                autoComplete="off"
                aria-label="Chercher un membre"
              />
            </div>

            {filtered.map((m) => (
              <div
                key={m.id}
                style={{ padding: "10px 0", borderBottom: "1px solid #e6e8ec", opacity: busyId === m.id ? 0.6 : 1 }}
              >
                <div style={{ fontWeight: 700, marginBottom: 6 }}>{m.last_name} {m.first_name}</div>
                <div style={{ display: "flex", gap: 6 }}>
                  {BUTTONS.map((b) => {
                    const on = m.status === b.value;
                    return (
                      <button
                        key={b.value}
                        type="button"
                        disabled={!!busyId}
                        onClick={() => void mark(m, b.value)}
                        aria-pressed={on}
                        style={{
                          flex: 1,
                          minHeight: 40,
                          borderRadius: 8,
                          fontWeight: 700,
                          cursor: "pointer",
                          border: `2px solid ${b.color}`,
                          background: on ? b.color : "#fff",
                          color: on ? "#fff" : b.color,
                        }}
                      >
                        {b.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {!filtered.length && <EmptyState compact icon="search" title="Aucun membre trouvé" hint="Vérifie l'orthographe." />}
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
          </>
        )}

        {error && <div className="error-box" role="alert">{error}</div>}
        <Footer />
      </div>
    </div>
  );
<<<<<<< HEAD
}



=======
}
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
