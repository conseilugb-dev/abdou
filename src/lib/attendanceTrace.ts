import { supabase } from "./supabase";

// Mode de pointage + auteur, calculés par la base (supabase/attendance_trace.sql)
export type TraceSource = "scan" | "scan_lien" | "auto" | "coche" | "coche_lien" | "coche_inconnu";
export type TraceRow = {
  member_id: string;
  status: string;
  method: string;
  source: TraceSource;
  by: string | null;
  at: string | null;
};

export const MODE_LABEL: Record<TraceSource, string> = {
  scan: "Scan",
  scan_lien: "Scan (lien)",
  auto: "Auto-pointage",
  coche: "Coché",
  coche_lien: "Coché (lien)",
  coche_inconnu: "Coché",
};

export const MODE_STYLE: Record<TraceSource, { color: string; background: string }> = {
  scan: { color: "#175cd3", background: "#eff8ff" },
  scan_lien: { color: "#175cd3", background: "#eff8ff" },
  auto: { color: "#067647", background: "#ecfdf3" },
  coche: { color: "#475467", background: "#f2f4f7" },
  coche_lien: { color: "#475467", background: "#f2f4f7" },
  coche_inconnu: { color: "#475467", background: "#f2f4f7" },
};

export const modeGroup = (s: TraceSource): "scan" | "auto" | "coche" => (s.startsWith("scan") ? "scan" : s === "auto" ? "auto" : "coche");

// Renvoie null si la fonction n'est pas encore installée ou si le compte n'a pas le droit : l'écran reste alors comme avant.
export async function loadTrace(activityId: string): Promise<TraceRow[] | null> {
  const { data, error } = await supabase.rpc("activity_attendance_log", { p_activity_id: activityId });
  if (error || !Array.isArray(data)) return null;
  return data as TraceRow[];
}