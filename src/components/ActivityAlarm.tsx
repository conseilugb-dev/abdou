import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BellOff } from "lucide-react";

const KEY = "mj_alarm_on";
const RING_SECONDS = 60;   // la sonnerie s'arrête seule après 60 s
const GRACE_MS = 2 * 60 * 1000; // si l'onglet était endormi, on sonne jusqu'à 2 min après l'heure

export type AlarmItem = { id: string; name: string; start: string };

const readOn = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const writeOn = (v: boolean) => { try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* non mémorisé */ } };

function newAudioContext(): AudioContext | null {
  const W = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = W.AudioContext || W.webkitAudioContext;
  try { return Ctor ? new Ctor() : null; } catch { return null; }
}

function beep(ctx: AudioContext, delay: number) {
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = 880;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.3);
}

const SOUND_URL = "/alarme.mp3"; // le chant de la sonnerie (dossier public)

/** Interrupteur « Alarme » + sonnerie à l'heure de début de chaque activité de la liste (page ouverte).
 *  À l'heure : le chant sonne directement (le nom de l'activité s'affiche dans le bandeau rouge). */
export function AlarmControl({ items }: { items: AlarmItem[] }) {
  const [on, setOn] = useState(readOn);
  const [ringing, setRinging] = useState<AlarmItem | null>(null);
  const [notifNote, setNotifNote] = useState("");
  const ctxRef = useRef<AudioContext | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loopRef = useRef<number | null>(null);
  const stopTimer = useRef<number | null>(null);
  const token = useRef(0); // invalide les rappels d'une sonnerie arrêtée
  const rung = useRef<Set<string>>(new Set());
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const getAudio = () => {
    if (!audioRef.current) {
      const a = new Audio(SOUND_URL);
      a.preload = "auto";
      a.loop = true;
      audioRef.current = a;
    }
    return audioRef.current;
  };

  // Débloque le son : les navigateurs exigent un geste (clic / toucher) avant de jouer
  const unlock = useCallback(async () => {
    try {
      if (!ctxRef.current) ctxRef.current = newAudioContext();
      await ctxRef.current?.resume().catch(() => undefined);
      const a = getAudio();
      a.muted = true;
      await a.play();
      a.pause();
      a.currentTime = 0;
      a.muted = false;
    } catch { /* ignoré : réessayé au prochain geste */ }
  }, []);

  const stop = useCallback(() => {
    token.current++;
    if (loopRef.current) window.clearInterval(loopRef.current);
    if (stopTimer.current) window.clearTimeout(stopTimer.current);
    loopRef.current = stopTimer.current = null;
    const a = audioRef.current;
    if (a) { a.pause(); a.currentTime = 0; }
    setRinging(null);
  }, []);

  const ring = useCallback((it: AlarmItem) => {
    stop();
    const my = token.current;
    setRinging(it);
    try { navigator.vibrate?.([300, 150, 300, 150, 300]); } catch { /* ignoré */ }

    let started = false;
    const startChant = () => {
      if (started || my !== token.current) return;
      started = true;
      const a = getAudio();
      a.loop = true;
      a.currentTime = 0;
      a.volume = 1;
      a.play().catch(() => {
        // Repli : bips si le fichier ne peut pas être joué
        const ctx = ctxRef.current;
        if (!ctx || my !== token.current) return;
        const pattern = () => { void ctx.resume(); beep(ctx, 0); beep(ctx, 0.4); beep(ctx, 0.8); };
        pattern();
        loopRef.current = window.setInterval(pattern, 2000);
      });
    };
    startChant(); // le son démarre tout de suite

    stopTimer.current = window.setTimeout(stop, RING_SECONDS * 1000);
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("⏰ C'est l'heure !", { body: `${it.name} commence maintenant.`, tag: it.id });
      }
    } catch { /* notification indisponible */ }
  }, [stop]);

  // Alarme restée activée après un rechargement : le premier toucher sur la page rend le son disponible
  useEffect(() => {
    if (!on) return;
    const h = () => { void unlock(); };
    window.addEventListener("pointerdown", h, { once: true });
    return () => window.removeEventListener("pointerdown", h);
  }, [on, unlock]);

  // Surveille l'heure : sonne une seule fois par activité
  useEffect(() => {
    if (!on) return;
    const tick = () => {
      const now = Date.now();
      for (const it of itemsRef.current) {
        const start = new Date(it.start).getTime();
        if (now >= start && now - start <= GRACE_MS && !rung.current.has(it.id)) {
          rung.current.add(it.id);
          ring(it);
          break;
        }
      }
    };
    tick();
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, [on, ring]);

  useEffect(() => () => stop(), [stop]);

  async function toggle() {
    if (on) { writeOn(false); setOn(false); stop(); return; }
    await unlock();
    try {
      if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission();
      setNotifNote("Notification" in window && Notification.permission === "denied" ? "Notifications bloquées : seule la sonnerie est active." : "");
    } catch { /* ignoré */ }
    writeOn(true);
    setOn(true);
  }

  // Écouter la sonnerie pour régler le volume
  async function test() {
    await unlock();
    const a = getAudio();
    if (!a.paused) { a.pause(); a.currentTime = 0; return; }
    a.currentTime = 0;
    await a.play().catch(() => undefined);
    window.setTimeout(() => { a.pause(); a.currentTime = 0; }, 8000);
  }

  return (
    <>
      <button type="button" className={on ? "primary" : "secondary"} onClick={() => void toggle()} aria-pressed={on}
        title="Sonne à l'heure de début de chaque activité du jour (la page doit rester ouverte)">
        {on ? <Bell size={16} /> : <BellOff size={16} />} {on ? "Alarme activée" : "Activer l'alarme"}
      </button>
      <button type="button" className="secondary" onClick={() => void test()} title="Écouter la sonnerie (8 secondes)">🔊 Tester le son</button>
      {on && <span className="muted" style={{ fontSize: 12.5 }}>Garde cette page ouverte et le son activé.{notifNote ? ` ${notifNote}` : ""}</span>}
      {ringing && (
        <div role="alert" style={{ position: "fixed", top: 12, left: 12, right: 12, zIndex: 1000, background: "#b42318", color: "#fff", borderRadius: 14, padding: "14px 16px", boxShadow: "0 8px 30px rgba(0,0,0,.35)", display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 18 }}>⏰ C'est l'heure !</div>
            <div>{ringing.name} commence maintenant.</div>
          </div>
          <button type="button" onClick={stop} style={{ background: "#fff", color: "#b42318", fontWeight: 800, border: 0, borderRadius: 10, padding: "10px 18px", cursor: "pointer" }}>Arrêter l'alarme</button>
        </div>
      )}
    </>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Compte à rebours jusqu'au début (puis « commencée il y a … »), mis à jour chaque seconde. */
export function Countdown({ start, status }: { start: string; status: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  if (status === "annulée" || status === "terminée") return null;
  const diff = new Date(start).getTime() - now;
  if (diff > 0) {
    const s = Math.floor(diff / 1000);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    const soon = diff < 10 * 60 * 1000;
    return (
      <div style={{ fontSize: 13, fontWeight: 700, color: soon ? "#b54708" : "#175cd3", fontVariantNumeric: "tabular-nums" }}>
        ⏳ Commence dans {h > 0 ? `${h} h ${pad(m)} min ${pad(sec)} s` : `${pad(m)} min ${pad(sec)} s`}
      </div>
    );
  }
  const el = Math.floor(-diff / 60000);
  return <div style={{ fontSize: 13, fontWeight: 700, color: "#18794e" }}>▶ En cours{el > 0 ? ` depuis ${el >= 60 ? `${Math.floor(el / 60)} h ${pad(el % 60)} min` : `${el} min`}` : " : vient de commencer"}</div>;
}