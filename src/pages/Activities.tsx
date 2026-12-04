import { FormEvent, useEffect, useState } from "react";
import StatusBadge, { activityKind } from "../components/StatusBadge";
import EmptyState from "../components/EmptyState";
import { Link } from "react-router-dom";
<<<<<<< HEAD
type MlInfo={token:string;revoked:boolean;last_used_at:string|null;finished_at?:string|null;finished_by?:string|null;auto_locked?:boolean;auto_close_at?:string|null};
import { Link2, Pencil, Plus, QrCode, Repeat, Trash2, UserPlus } from "lucide-react";
import { DESCRIPTION_PLACEHOLDER, descriptionForDisplay, descriptionPreview, descriptionToPlain } from "../lib/site";
=======
import { Link2, Pencil, Plus, QrCode, Repeat, Trash2, UserPlus } from "lucide-react";
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
import { QRCodeSVG } from "qrcode.react";
import { supabase } from "../lib/supabase";
import PageHeader from "../components/PageHeader";
import RecurringActivities from "../components/RecurringActivities";
import ActivityGuests from "../components/ActivityGuests";
import type { Activity as ActivityType } from "../types";
import { TYPE_ORDER } from "../lib/stats";

// Statut automatique : une activité passe en "terminée" 5 h après sa fin
// (ou 5 h après son début si aucune heure de fin n'est renseignée).
const AUTO_CLOSE_HOURS = 4; // sans heure de fin : l'activité se termine 4 h après son début
const PUBLIC_SITE_URL = "https://conseil-ugb-presence.netlify.app";
const closeTime = (start: string, end: string | null) => end ? new Date(end).getTime() : new Date(start).getTime() + AUTO_CLOSE_HOURS * 3600 * 1000;
const effectiveStatus = (a: ActivityType) =>
  a.status === "annulée" ? "annulée"
  : Date.now() >= closeTime(a.start_datetime, a.end_datetime) ? "terminée"
  : Date.now() >= new Date(a.start_datetime).getTime() ? "en cours"
  : "prévue";

export default function Activities({ canDelete = false }: { canDelete?: boolean }) {
  const [items,setItems]=useState<ActivityType[]>([]);
  const [open,setOpen]=useState(false);
  const [qr,setQr]=useState<ActivityType|null>(null);
  const [ml,setMl]=useState<ActivityType|null>(null);
<<<<<<< HEAD
  const [mlInfo,setMlInfo]=useState<MlInfo|null>(null);
=======
  const [mlInfo,setMlInfo]=useState<{token:string;revoked:boolean;last_used_at:string|null}|null>(null);
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
  const [editId,setEditId]=useState<string|null>(null);
  const [recurOpen,setRecurOpen]=useState(false);
  const [guestsFor,setGuestsFor]=useState<ActivityType|null>(null);
  const [guestCounts,setGuestCounts]=useState<Record<string,number>>({});
  const [tab,setTab]=useState<"all"|"today"|"upcoming"|"past">("all");
  const [types,setTypes]=useState<{id:string;name:string}[]>([]);
  const empty={name:"",location:"",description:"",start_datetime:"",end_datetime:"",status:"prévue",cancelled:false,activity_type_id:""};
  const [form,setForm]=useState(empty);
  useEffect(()=>{supabase.from("activity_types").select("id,name").then(({data})=>setTypes(((data||[]) as {id:string;name:string}[]).sort((a,b)=>TYPE_ORDER.indexOf(a.name)-TYPE_ORDER.indexOf(b.name))));},[]);
  const typeName=(id:string|null)=>types.find(t=>t.id===id)?.name||"—";
  // Le QR doit toujours pointer vers le site en ligne : « localhost » ou une adresse du réseau local
  // ne s'ouvre pas sur le téléphone des membres.
  const siteUrl=/^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(window.location.hostname)?PUBLIC_SITE_URL:window.location.origin;
  const qrLink=(a:ActivityType)=>`${siteUrl}/checkin/${a.qr_token}`;

  async function load(){
    await supabase.rpc("generate_recurring_activities"); // crée les activités récurrentes des 4 prochaines semaines
    await supabase.rpc("refresh_activity_status"); // met à jour les statuts (prévue / en cours / terminée)
    const {data}=await supabase.from("activities").select("*").order("start_datetime",{ascending:false});
    setItems((data as ActivityType[])||[]);
    const {data:g}=await supabase.from("activity_guests").select("activity_id");   // ignoré si la table n'existe pas encore
    const counts:Record<string,number>={};
    ((g||[]) as {activity_id:string}[]).forEach(r=>{counts[r.activity_id]=(counts[r.activity_id]||0)+1;});
    setGuestCounts(counts);
  }
  useEffect(()=>{load()},[]);

  const toLocalInput=(iso:string|null)=>{if(!iso)return "";const d=new Date(iso);const p=(n:number)=>String(n).padStart(2,"0");return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;};
  function openNew(){setEditId(null);setForm(empty);setOpen(true);}
  function openEdit(a:ActivityType){
    setEditId(a.id);
    setForm({name:a.name,location:a.location||"",description:descriptionForDisplay(a.description),start_datetime:toLocalInput(a.start_datetime),end_datetime:toLocalInput(a.end_datetime),status:a.status,cancelled:a.status==="annulée",activity_type_id:a.activity_type_id||""});
    setOpen(true);
  }
  function closeForm(){setOpen(false);setEditId(null);setForm(empty);}
  async function save(e:FormEvent){
    e.preventDefault();
    const status=form.cancelled?"annulée":(form.status==="annulée"?"prévue":form.status);
    const payload={name:form.name.trim(),location:form.location.trim()||null,description:form.description.trim()||null,start_datetime:new Date(form.start_datetime).toISOString(),end_datetime:form.end_datetime?new Date(form.end_datetime).toISOString():null,status,activity_type_id:form.activity_type_id||null};
    if(editId){
      const {data,error}=await supabase.from("activities").update(payload).eq("id",editId).select("id");
      if(error){alert(error.message);return;}
      if(!data||!data.length){alert("Modification refusée : seuls les administrateurs et les responsables peuvent modifier une activité.");return;}
    }else{
      const {error}=await supabase.from("activities").insert(payload);
      if(error){alert(error.message);return;}
    }
    closeForm();load();
  }
  // ----- Lien responsable (sans mot de passe) -----
  const mlLink=(token:string)=>`${siteUrl}/m/${token}`;
  async function openMl(a:ActivityType){
    setMl(a);setMlInfo(null);
    const {data,error}=await supabase.rpc("get_manager_link",{p_activity_id:a.id});
    if(error){alert("Lien indisponible : "+error.message+" (as-tu exécuté supabase/manager_links.sql ?)");setMl(null);return;}
<<<<<<< HEAD
    setMlInfo(data as MlInfo);
=======
    setMlInfo(data as {token:string;revoked:boolean;last_used_at:string|null});
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
  }
  async function regenMl(){
    if(!ml||!confirm("Générer un nouveau lien ? L'ancien lien cessera immédiatement de fonctionner."))return;
    const {data,error}=await supabase.rpc("regenerate_manager_link",{p_activity_id:ml.id});
    if(error){alert(error.message);return;}
<<<<<<< HEAD
    setMlInfo(prev=>({...(prev||{}),...(data as MlInfo)}) as MlInfo);
  }
  async function reopenMl(){
    if(!ml||!mlInfo||!confirm("Rouvrir l'appel ? Les responsables pourront de nouveau modifier les pointages avec leur lien."))return;
    const {error}=await supabase.rpc("reopen_manager_link",{p_activity_id:ml.id});
    if(error){alert(error.message);return;}
    setMlInfo({...mlInfo,finished_at:null,finished_by:null,auto_locked:false});
=======
    setMlInfo(data as {token:string;revoked:boolean;last_used_at:string|null});
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
  }
  async function toggleMl(){
    if(!ml||!mlInfo)return;
    const {error}=await supabase.rpc("set_manager_link_revoked",{p_activity_id:ml.id,p_revoked:!mlInfo.revoked});
    if(error){alert(error.message);return;}
    setMlInfo({...mlInfo,revoked:!mlInfo.revoked});
  }
  async function remove(id:string){if(confirm("Supprimer cette activité ?")){await supabase.from("activities").delete().eq("id",id);load();}}

  // ----- Activités du jour et filtres -----
  const dayStart=new Date();dayStart.setHours(0,0,0,0);
  const dayEnd=new Date(dayStart.getTime()+24*3600*1000);
  const at=(a:ActivityType)=>new Date(a.start_datetime).getTime();
  const rank=(a:ActivityType)=>effectiveStatus(a)==="en cours"?0:1; // 0 = en cours, toujours en haut
  const todayItems=items.filter(a=>at(a)>=dayStart.getTime()&&at(a)<dayEnd.getTime()).sort((a,b)=>rank(a)-rank(b)||at(a)-at(b));
  const shown=items.filter(a=>tab==="today"?(at(a)>=dayStart.getTime()&&at(a)<dayEnd.getTime()):tab==="upcoming"?at(a)>=dayEnd.getTime():tab==="past"?at(a)<dayStart.getTime():true).sort((a,b)=>rank(a)-rank(b));
  const tabs:[typeof tab,string][]=[["all","Toutes"],["today","Aujourd'hui"],["upcoming","À venir"],["past","Passées"]];

  const limit=form.start_datetime?new Date(closeTime(new Date(form.start_datetime).toISOString(),form.end_datetime?new Date(form.end_datetime).toISOString():null)):null;

  return <><PageHeader title="Activités" description="Créer et gérer les activités de l'organisation." action={<div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="secondary" onClick={()=>setRecurOpen(true)}><Repeat size={18}/> Activités récurrentes</button><button className="primary" onClick={openNew}><Plus size={18}/> Nouvelle activité</button></div>}/>
    <div className="panel">
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:8,flexWrap:"wrap",marginBottom:10}}>
        <h2 style={{margin:0,fontSize:17}}>Activités du jour</h2>
        <span className="muted" style={{textTransform:"capitalize"}}>{new Date().toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</span>
      </div>
      {!todayItems.length&&<EmptyState compact icon="activities" title="Aucune activité aujourd'hui"/>}
      {todayItems.map(a=>{const st=effectiveStatus(a);return <div className="att-row" key={a.id} style={st==="en cours"?{padding:"11px 12px",margin:"0 -12px",background:"#eef8f2",borderRadius:10}:{padding:"11px 0"}}>
        <div style={{display:"flex",gap:14,alignItems:"center",minWidth:0}}>
          <div style={{fontWeight:800,fontSize:18,minWidth:56}}>{new Date(a.start_datetime).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})}</div>
          <div style={{minWidth:0}}><div className="att-name">{a.name}</div><div className="muted" style={{fontSize:13}}>{typeName(a.activity_type_id)}{a.location?` · ${a.location}`:""}</div>{a.description&&<div className="muted" title={descriptionToPlain(a.description)} style={{fontSize:13,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",maxWidth:420}}>{descriptionPreview(a.description)}</div>}</div>
        </div>
        <div style={{display:"flex",gap:8,alignItems:"center",flexShrink:0,flexWrap:"wrap"}}>
          <StatusBadge kind={activityKind(st)}/>
          {st!=="annulée"&&<button type="button" className="secondary" onClick={()=>setQr(a)}><QrCode size={16}/> QR</button>}
          {st!=="annulée"&&<button type="button" className="secondary" onClick={()=>openMl(a)}><Link2 size={16}/> Lien responsable</button>}
          <button type="button" className="secondary" onClick={()=>setGuestsFor(a)}><UserPlus size={16}/> Invités{guestCounts[a.id]?` (${guestCounts[a.id]})`:""}</button>
          {st!=="annulée"&&<Link to="/attendance" className="primary" style={{textDecoration:"none"}}>Faire l'appel</Link>}
        </div>
      </div>;})}
    </div>

    <div className="type-tabs">{tabs.map(([k,l])=><button type="button" key={k} className={`type-tab${tab===k?" on":""}`} onClick={()=>setTab(k)}>{l}</button>)}</div>
<<<<<<< HEAD
    <div className="panel table-wrap"><table><thead><tr><th>Nom</th><th>Type</th><th>Lieu</th><th>Date</th><th>Statut</th><th>Invités</th><th>QR</th><th>Actions</th></tr></thead><tbody>{shown.map(a=><tr key={a.id} style={effectiveStatus(a)==="en cours"?{background:"#eef8f2"}:undefined}><td>{a.name}{a.description&&<div className="muted" title={descriptionToPlain(a.description)} style={{fontSize:12,maxWidth:260,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{descriptionPreview(a.description)}</div>}</td><td><span className="badge">{typeName(a.activity_type_id)}</span></td><td>{a.location||"—"}</td><td>{new Date(a.start_datetime).toLocaleString("fr-FR")}</td><td><span className={`badge${effectiveStatus(a)==="en cours"?" active":""}`}>{effectiveStatus(a)==="en cours"?"● en cours":effectiveStatus(a)}</span></td><td><button type="button" className="secondary" style={{minHeight:34,padding:"5px 12px"}} onClick={()=>setGuestsFor(a)}><UserPlus size={15}/> Invités{guestCounts[a.id]?` (${guestCounts[a.id]})`:""}</button></td><td><button className="icon-btn" title="Afficher le QR code" onClick={()=>setQr(a)}><QrCode size={17}/></button></td><td><button className="icon-btn" title="Lien responsable (sans mot de passe)" onClick={()=>openMl(a)}><Link2 size={17}/></button><button className="icon-btn" title="Modifier" onClick={()=>openEdit(a)}><Pencil size={17}/></button>{canDelete&&<button className="icon-btn danger" title="Supprimer" onClick={()=>remove(a.id)}><Trash2 size={17}/></button>}</td></tr>)}</tbody></table>{!shown.length&&<EmptyState icon="activities" title="Aucune activité" hint="Crée la première activité pour pouvoir faire l'appel." actions={[{label:"Créer une activité",onClick:openNew}]}/>}</div>
=======
    <div className="panel table-wrap"><table><thead><tr><th>Nom</th><th>Type</th><th>Lieu</th><th>Date</th><th>Statut</th><th>Invités</th><th>QR</th><th>Actions</th></tr></thead><tbody>{shown.map(a=><tr key={a.id} style={effectiveStatus(a)==="en cours"?{background:"#eef8f2"}:undefined}><td>{a.name}</td><td><span className="badge">{typeName(a.activity_type_id)}</span></td><td>{a.location||"—"}</td><td>{new Date(a.start_datetime).toLocaleString("fr-FR")}</td><td><span className={`badge${effectiveStatus(a)==="en cours"?" active":""}`}>{effectiveStatus(a)==="en cours"?"● en cours":effectiveStatus(a)}</span></td><td><button type="button" className="secondary" style={{minHeight:34,padding:"5px 12px"}} onClick={()=>setGuestsFor(a)}><UserPlus size={15}/> Invités{guestCounts[a.id]?` (${guestCounts[a.id]})`:""}</button></td><td><button className="icon-btn" title="Afficher le QR code" onClick={()=>setQr(a)}><QrCode size={17}/></button></td><td><button className="icon-btn" title="Lien responsable (sans mot de passe)" onClick={()=>openMl(a)}><Link2 size={17}/></button><button className="icon-btn" title="Modifier" onClick={()=>openEdit(a)}><Pencil size={17}/></button>{canDelete&&<button className="icon-btn danger" title="Supprimer" onClick={()=>remove(a.id)}><Trash2 size={17}/></button>}</td></tr>)}</tbody></table>{!shown.length&&<EmptyState icon="activities" title="Aucune activité" hint="Crée la première activité pour pouvoir faire l'appel." actions={[{label:"Créer une activité",onClick:openNew}]}/>}</div>
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
    {open&&<div className="modal-backdrop"><form className="modal" onSubmit={save}><div className="modal-head"><h2>{editId?"Modifier l'activité":"Nouvelle activité"}</h2><button type="button" className="icon-btn" onClick={closeForm}>×</button></div>
      <div className="form-grid"><label>Type d'activité<select required value={form.activity_type_id} onChange={e=>{const id=e.target.value;setForm({...form,activity_type_id:id,name:form.name||types.find(t=>t.id===id)?.name||""})}}><option value="">— Choisir —</option>{types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label>Nom<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Lieu<input value={form.location} onChange={e=>setForm({...form,location:e.target.value})}/></label><label>Date/heure de début<input required type="datetime-local" value={form.start_datetime} onChange={e=>setForm({...form,start_datetime:e.target.value})}/></label><label>Date/heure de fin<input type="datetime-local" value={form.end_datetime} onChange={e=>setForm({...form,end_datetime:e.target.value})}/></label><label style={{gridColumn:"1 / -1"}}>Description<textarea rows={6} maxLength={6000} placeholder={DESCRIPTION_PLACEHOLDER} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>{editId&&<label style={{display:"flex",alignItems:"center",gap:8}}><input type="checkbox" style={{width:"auto"}} checked={form.cancelled} onChange={e=>setForm({...form,cancelled:e.target.checked})}/> Activité annulée</label>}</div>
      <p className="muted" style={{margin:"12px 0 0"}}>Le statut est automatique (prévue, en cours, terminée).{limit&&!isNaN(limit.getTime())?` Cette activité passera en « terminée » le ${limit.toLocaleString("fr-FR",{dateStyle:"medium",timeStyle:"short"})}, ${AUTO_CLOSE_HOURS} h après sa fin (ou après son début si aucune fin n'est indiquée).`:""}</p>
      <div className="modal-actions"><button type="button" className="secondary" onClick={closeForm}>Annuler</button><button className="primary">{editId?"Enregistrer les modifications":"Enregistrer"}</button></div>
    </form></div>}
    {qr&&<div className="modal-backdrop" onClick={()=>setQr(null)}><div className="modal" style={{textAlign:"center",width:"min(420px,100%)"}} onClick={e=>e.stopPropagation()}><div className="modal-head"><h2>{qr.name}</h2><button type="button" className="icon-btn" onClick={()=>setQr(null)}>×</button></div><div style={{background:"#fff",padding:16,display:"inline-block",borderRadius:12,border:"1px solid #e6e8ec"}}><QRCodeSVG value={qrLink(qr)} size={260} level="M"/></div><p className="muted">Les membres scannent ce code pour se marquer présents, de 30 minutes avant le début jusqu'à la fin de l'activité (statut « terminée »).</p><p style={{fontSize:12,wordBreak:"break-all",color:"#667085",margin:"0 0 12px"}}>{qrLink(qr)}</p><button type="button" className="secondary full" onClick={()=>navigator.clipboard.writeText(qrLink(qr)).then(()=>alert("Lien copié"))}>Copier le lien</button></div></div>}
    {ml&&<div className="modal-backdrop" onClick={()=>setMl(null)}><div className="modal" style={{width:"min(460px,100%)"}} onClick={e=>e.stopPropagation()}><div className="modal-head"><h2>Lien responsable</h2><button type="button" className="icon-btn" onClick={()=>setMl(null)}>×</button></div>
      <p style={{margin:"0 0 8px",fontWeight:700}}>{ml.name}</p>
      {!mlInfo?<p role="status">Chargement…</p>:<>
        <p className="muted" style={{margin:"0 0 10px"}}>Donne ce lien aux 2 responsables de l'activité : il ouvre la feuille d'appel sans mot de passe, uniquement pour cette activité, de 1 h avant le début jusqu'à 3 h après la fin. Ne le partage pas publiquement.</p>
        {mlInfo.revoked&&<div className="error-box" role="alert">Ce lien est désactivé.</div>}
<<<<<<< HEAD
        {!mlInfo.finished_at&&mlInfo.auto_locked&&<div className="error-box" role="status">🔒 Appel clôturé automatiquement{mlInfo.auto_close_at?` le ${new Date(mlInfo.auto_close_at).toLocaleString("fr-FR")}`:""}.</div>}
        {mlInfo.finished_at&&<div className="error-box" role="status">🔒 Appel verrouillé par {mlInfo.finished_by||"un responsable"} le {new Date(mlInfo.finished_at).toLocaleString("fr-FR")}.</div>}
=======
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
        <p style={{fontSize:12,wordBreak:"break-all",color:"#667085",margin:"0 0 12px"}}>{mlLink(mlInfo.token)}</p>
        <div style={{display:"grid",gap:8}}>
          <button type="button" className="primary full" disabled={mlInfo.revoked} onClick={()=>navigator.clipboard.writeText(mlLink(mlInfo.token)).then(()=>alert("Lien copié"))}>Copier le lien</button>
          <a className="secondary full" style={{textDecoration:"none",textAlign:"center"}} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Lien pour faire l'appel — ${ml.name} (${new Date(ml.start_datetime).toLocaleString("fr-FR",{dateStyle:"medium",timeStyle:"short"})}) : ${mlLink(mlInfo.token)}`)}`}>Envoyer par WhatsApp</a>
<<<<<<< HEAD
          {(mlInfo.finished_at||mlInfo.auto_locked)&&<button type="button" className="primary full" onClick={reopenMl}>Rouvrir l'appel (2 h)</button>}
=======
>>>>>>> 5f1e59fa12d95269b94b23c3fdcabedf95b63819
          <button type="button" className="secondary full" onClick={toggleMl}>{mlInfo.revoked?"Réactiver le lien":"Désactiver le lien"}</button>
          <button type="button" className="secondary full" onClick={regenMl}>Générer un nouveau lien</button>
        </div>
        <p className="muted" style={{margin:"10px 0 0",fontSize:12}}>{mlInfo.last_used_at?`Dernière utilisation : ${new Date(mlInfo.last_used_at).toLocaleString("fr-FR")}`:"Jamais utilisé."}</p>
      </>}
    </div></div>}
    {guestsFor&&<ActivityGuests activity={guestsFor} onClose={()=>setGuestsFor(null)} onChanged={load}/>}
    {recurOpen&&<RecurringActivities types={types} onClose={()=>setRecurOpen(false)} onChanged={load}/>}
  </>;
}