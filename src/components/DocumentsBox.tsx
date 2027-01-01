import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useToastOn } from "../lib/toast";
import { Download, FileText, Trash2, Upload } from "lucide-react";
import { supabase } from "../lib/supabase";

// Taille maximale d'un document : 2 Mo (aussi imposée côté Supabase, voir supabase/documents.sql)
const MAX_BYTES = 2 * 1024 * 1024;

// Formats acceptés : extension -> type MIME (doit correspondre à la liste du bucket)
const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};
const ACCEPT = Object.keys(TYPES).map((e) => `.${e}`).join(",");

type DocRow = {
  id: string;
  title: string;
  file_name: string;
  storage_path: string;
  size_bytes: number;
  created_at: string;
};

const fmtSize = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} Ko` : `${(b / 1024 / 1024).toFixed(1)} Mo`);
const fmtDay = (v: string) => new Date(v).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const extOf = (name: string) => (name.split(".").pop() || "").toLowerCase();

export default function DocumentsBox() {
  const [docs, setDocs] = useState<DocRow[] | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  useToastOn(info);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from("documents")
      .select("id,title,file_name,storage_path,size_bytes,created_at")
      .order("created_at", { ascending: false });
    if (err) {
      setError("Impossible de charger les documents : " + err.message + " (as-tu lancé supabase/documents.sql ?)");
      setDocs([]);
    } else {
      setDocs((data as DocRow[]) || []);
    }
  }, []);

  useEffect(() => {
    void load();
    supabase.auth.getUser().then(async ({ data: u }) => {
      if (!u.user) return;
      const { data } = await supabase.from("profiles").select("role,is_active").eq("id", u.user.id).maybeSingle();
      setCanManage(!!data && data.is_active && (data.role === "admin" || data.role === "responsable"));
    });
  }, [load]);

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    setError("");
    setInfo("");
    const f = e.target.files?.[0] || null;
    if (!f) {
      setFile(null);
      return;
    }
    if (!TYPES[extOf(f.name)]) {
      setError("Format non accepté. Utilise PDF, Word, Excel, PowerPoint, JPG ou PNG.");
    } else if (f.size === 0) {
      setError("Ce fichier est vide.");
    } else if (f.size > MAX_BYTES) {
      setError(`Fichier trop lourd (${fmtSize(f.size)}). La limite est de 2 Mo.`);
    } else {
      setFile(f);
      return;
    }
    setFile(null);
    e.target.value = "";
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file || busy) return;
    setError("");
    setInfo("");
    const ext = extOf(file.name);
    const mime = TYPES[ext];
    if (!mime || file.size === 0 || file.size > MAX_BYTES) return;

    setBusy(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Session expirée, reconnecte-toi.");

      const path = `${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from("documents").upload(path, file, { contentType: mime, upsert: false });
      if (up.error) throw new Error(up.error.message);

      const ins = await supabase.from("documents").insert({
        title: title.trim().slice(0, 120) || file.name.replace(/\.[^.]+$/, "").slice(0, 120) || "Document",
        file_name: file.name.slice(0, 200),
        storage_path: path,
        mime_type: mime,
        size_bytes: file.size,
        uploaded_by: u.user.id,
      });
      if (ins.error) {
        await supabase.storage.from("documents").remove([path]); // pas de fichier orphelin
        throw new Error(ins.error.message);
      }

      setTitle("");
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setInfo("Document ajouté.");
      await load();
    } catch (err) {
      setError("Ajout impossible : " + (err instanceof Error ? err.message : "erreur inconnue"));
    } finally {
      setBusy(false);
    }
  }

  async function download(d: DocRow) {
    setError("");
    const { data, error: err } = await supabase.storage
      .from("documents")
      .createSignedUrl(d.storage_path, 60, { download: d.file_name });
    if (err || !data) {
      setError("Téléchargement impossible : " + (err?.message || "lien indisponible"));
      return;
    }
    const a = document.createElement("a");
    a.href = data.signedUrl;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function remove(d: DocRow) {
    if (!window.confirm(`Supprimer « ${d.title} » ? Cette action est définitive.`)) return;
    setError("");
    setInfo("");
    const del = await supabase.from("documents").delete().eq("id", d.id);
    if (del.error) {
      setError("Suppression impossible : " + del.error.message);
      return;
    }
    await supabase.storage.from("documents").remove([d.storage_path]);
    setInfo("Document supprimé.");
    await load();
  }

  return (
    <div className="panel" style={{ margin: 0 }}>
      <h2 style={{ margin: 0, fontSize: 17 }}>Documents</h2>
      <p className="muted" style={{ margin: "4px 0 14px", fontSize: 13.5 }}>
        Déposez vos comptes rendus et partagez des PDF téléchargeables.
        {canManage ? " Taille maximale : 2 Mo par fichier." : ""}
      </p>

      {canManage && (
        <form onSubmit={submit} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 14 }}>
          <label style={{ flex: "1 1 200px", minWidth: 0 }}>
            <span style={{ fontSize: 12.5 }}>Titre (facultatif)</span>
            <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. Compte rendu du 12 décembre" />
          </label>
          <label style={{ flex: "1 1 200px", minWidth: 0 }}>
            <span style={{ fontSize: 12.5 }}>Fichier (2 Mo max)</span>
            <input ref={fileInput} type="file" accept={ACCEPT} onChange={onPick} style={{ width: "100%", maxWidth: "100%", boxSizing: "border-box" }} />
          </label>
          <button className="primary" type="submit" disabled={!file || busy}>
            <Upload size={16} style={{ verticalAlign: "-3px", marginRight: 6 }} />
            {busy ? "Envoi…" : "Ajouter"}
          </button>
        </form>
      )}

      {error && <div className="error-box" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      {info && <p role="status" style={{ color: "var(--ok)", fontSize: 13.5, fontWeight: 600, margin: "0 0 10px" }}>{info}</p>}

      {docs === null && <p role="status" className="muted">Chargement…</p>}
      {docs !== null && docs.length === 0 && !error && (
        <p className="muted" style={{ margin: 0 }}>Aucun document pour le moment.</p>
      )}

      {docs?.map((d) => (
        <div
          key={d.id}
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: "1px solid var(--line-soft)" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <FileText size={20} style={{ flexShrink: 0, color: "var(--brand)" }} aria-hidden="true" />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{d.title}</div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                {extOf(d.file_name).toUpperCase()} · {fmtSize(d.size_bytes)} · {fmtDay(d.created_at)}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
            <button className="icon-btn" title="Télécharger" aria-label={`Télécharger ${d.title}`} onClick={() => void download(d)}>
              <Download size={17} />
            </button>
            {canManage && (
              <button className="icon-btn danger" title="Supprimer" aria-label={`Supprimer ${d.title}`} onClick={() => void remove(d)}>
                <Trash2 size={17} />
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}