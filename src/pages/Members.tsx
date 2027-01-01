import { FormEvent, useEffect, useMemo, useState } from "react";
import { toast } from "../lib/toast";
import StatusBadge from "../components/StatusBadge";
import Avatar from "../components/Avatar";
import EmptyState from "../components/EmptyState";
import MemberCardView from "../components/MemberCardView";
import { Download, MessageCircle, Phone, Plus, QrCode, Search, Trash2, UserCheck, UserRoundPen, UserX, Upload } from "lucide-react";
import * as XLSX from "xlsx";
import { supabase } from "../lib/supabase";
import PageHeader from "../components/PageHeader";
import SignupManager from "../components/SignupManager";
import type { Member } from "../types";
import { LOGEMENTS } from "../lib/memberOptions";
import { downloadPdf } from "../lib/report";
import { allFilieres, filieresFor } from "../lib/filieres";
import { fmtDate, GOUDI, loadStats, type StatsData } from "../lib/stats";
import { siteUrl } from "../lib/site";

export default function Members() {
  const [members,setMembers]=useState<Member[]>([]);
  const [q,setQ]=useState("");
  type SortKey="last_name"|"first_name"|"created_at";
  const [sortKey,setSortKey]=useState<SortKey>("last_name");
  const [sortDir,setSortDir]=useState<"asc"|"desc">("asc");
  const [fSection,setFSection]=useState("");
  const [fLevel,setFLevel]=useState("");
  const [fField,setFField]=useState("");
  const [fCotis,setFCotis]=useState("");                         // "", "ok" (à jour), "ko" (pas à jour)
  const [paidIds,setPaidIds]=useState<Set<string>|null>(null);   // membres à jour pour le mois en cours
  const [view,setView]=useState<"active"|"inactive"|"all">("active");
  const [open,setOpen]=useState(false);
  const SEXES=["Masculin","Féminin"];
  const POSTES=["CA","CTC","CL","CIPS","SANTE","ACTION SOCIALE","PF","Membre simple"];
  const UFRS=["SAT","SJP","SEFS","SEG","S2ATA","CRAC","IPSL","2S","Formation","LSH","Autre"];
  // Champs demandés pour chaque membre. "locality" = Logement au campus, "room_number" = Numéro de chambre, "ufr" = UFR.
  type FieldDef={key:string;label:string;required?:boolean;type?:string;options?:string[];multi?:boolean};
  const FIELD_DEFS:FieldDef[]=[
    {key:"first_name",label:"Prénom",required:true},
    {key:"last_name",label:"Nom",required:true},
    {key:"email",label:"Email",required:true,type:"email"},
    {key:"phone",label:"Téléphone",required:true,type:"tel"},
    {key:"locality",label:"Logement au campus",required:true,options:LOGEMENTS},
    {key:"room_number",label:"Numéro de chambre"},
    {key:"study_field",label:"Filière"},
    {key:"study_level",label:"Niveau d’étude",options:["Licence 1","Licence 2","Licence 3","Master 1","Master 2","Doctorat 1","Doctorat 2","Doctorat 3","Docteur","Autre"]},    {key:"ufr",label:"UFR",options:UFRS},
    {key:"blood_group",label:"Groupe sanguin",options:["A+","A-","B+","B-","AB+","AB-","O+","O-","Inconnu"]},
    {key:"gender",label:"Sexe",options:SEXES},
    {key:"scholarship",label:"Boursier",options:["Oui","Non"]},
    {key:"function_name",label:"Poste(s) occupé(s) dans la section de base",options:POSTES,multi:true},
    {key:"medical_notes",label:"Maladie chronique ou allergies"},
  ];
  const blankForm=():Record<string,string>=>({...Object.fromEntries(FIELD_DEFS.map(f=>[f.key,""])),status:"active"});
  const [form,setForm]=useState<Record<string,string>>(blankForm());
  const [photoFile,setPhotoFile]=useState<File|null>(null);
  const [photoErr,setPhotoErr]=useState("");
  const pickPhoto=(f:File|undefined)=>{
    setPhotoErr("");
    if(!f){setPhotoFile(null);return;}
    if(!f.type.startsWith("image/")){setPhotoErr("Choisis une image (JPG, PNG…).");return;}
    if(f.size>2*1024*1024){setPhotoErr("Photo trop lourde (2 Mo maximum).");return;}
    setPhotoFile(f);
  };
  async function uploadPhoto(f:File):Promise<string|null>{
    const ext=(f.name.split(".").pop()||"jpg").toLowerCase().replace(/[^a-z0-9]/g,"");
    const path=`${crypto.randomUUID()}.${ext||"jpg"}`;
    const {error}=await supabase.storage.from("member-photos").upload(path,f,{contentType:f.type});
    if(error){toast.error("Photo non enregistrée : "+error.message+"\n(Lance supabase/member_fields.sql dans Supabase.)");return null;}
    return supabase.storage.from("member-photos").getPublicUrl(path).data.publicUrl;
  }
  const PhotoField=({current}:{current?:string|null})=><label>Photo
    <input type="file" accept="image/*" onChange={e=>pickPhoto(e.target.files?.[0])}/>
    {photoFile?<span className="muted" style={{fontSize:12}}>{photoFile.name}</span>:current?<img src={current} alt="" style={{width:56,height:56,borderRadius:"50%",objectFit:"cover",marginTop:6}}/>:null}
    {photoErr&&<span style={{color:"#b42318",fontSize:12}}>{photoErr}</span>}
  </label>;
  // Plusieurs valeurs possibles (cases à cocher), enregistrées séparées par une virgule : « CA, CL »
  const renderField=(f:FieldDef,values:Record<string,string>,set:(v:Record<string,string>)=>void)=>f.multi&&f.options
    ?<div key={f.key} style={{gridColumn:"1 / -1"}}>
      <div style={{fontWeight:600,marginBottom:6}}>{f.label}</div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{f.options.map(o=>{
        const cur=(values[f.key]??"").split(/[,;]/).map(x=>x.trim()).filter(Boolean);
        const on=cur.includes(o);
        return <label key={o} style={{display:"flex",alignItems:"center",gap:6,padding:"6px 12px",border:"1px solid var(--line)",borderRadius:99,cursor:"pointer",background:on?"var(--brand-tint)":"transparent",fontWeight:on?700:500}}>
          <input type="checkbox" checked={on} style={{width:"auto"}} onChange={()=>{
            const next=on?cur.filter(x=>x!==o):[...cur,o];
            set({...values,[f.key]:f.options!.filter(x=>next.includes(x)).join(", ")});
          }}/>{o}</label>;
      })}</div>
    </div>
    :<label key={f.key}>{f.label}{f.required?" *":""}
      {f.options
        ?<select required={f.required} value={values[f.key]??""} onChange={e=>set({...values,[f.key]:e.target.value})}><option value="">—</option>{((values[f.key]??"")&&!f.options.includes(values[f.key]??"")?[values[f.key]??"",...f.options]:f.options).map(o=><option key={o} value={o}>{o}{f.options!.includes(o)?"":" (ancienne valeur)"}</option>)}</select>
        :<><input required={f.required} type={f.type||"text"} {...(f.type==="number"?{min:1990,max:2100}:{})} {...(f.key==="study_field"?{list:"filieres-list",placeholder:values.ufr?"Choisis dans la liste ou écris":"Choisis d'abord l'UFR"}:{})} value={values[f.key]??""} onChange={e=>set({...values,[f.key]:e.target.value})}/>
          {f.key==="study_field"&&<datalist id="filieres-list">{(filieresFor(values.ufr).length?filieresFor(values.ufr):allFilieres()).map(x=><option key={x} value={x}/>)}</datalist>}</>}
    </label>;
  const toPayload=(v:Record<string,string>)=>{
    const n=(x:string)=>(x??"").trim()||null;
    return {
      first_name:v.first_name.trim(),last_name:v.last_name.trim(),email:n(v.email),phone:n(v.phone),locality:n(v.locality),room_number:n(v.room_number),
      study_field:n(v.study_field),study_level:n(v.study_level),ufr:n(v.ufr),
      blood_group:n(v.blood_group),
      gender:n(v.gender),scholarship:n(v.scholarship),function_name:n(v.function_name),medical_notes:n(v.medical_notes),
    };
  };

  // ----- Fiche détaillée d'un membre -----
  type Own={status:string;check_in_at:string|null;method:string};
  const [detail,setDetail]=useState<Member|null>(null);
  const [stats,setStats]=useState<StatsData|null>(null);
  const [statsErr,setStatsErr]=useState(false);
  const [own,setOwn]=useState<Record<string,Own>|null>(null);
  const [editing,setEditing]=useState(false);
  const [cardOpen,setCardOpen]=useState(false);
  const [edit,setEdit]=useState<Record<string,string>>({...blankForm(),birth_date:"",notes:""});
  useEffect(()=>{loadStats().then(setStats).catch(()=>setStatsErr(true));},[]);

  async function openDetail(m:Member){
    setDetail(m);setOwn(null);setEditing(false);setPhotoFile(null);setPhotoErr("");
    const {data}=await supabase.from("attendance").select("activity_id,status,check_in_at,method").eq("member_id",m.id);
    const map:Record<string,Own>={};
    ((data||[]) as (Own&{activity_id:string})[]).forEach(r=>{map[r.activity_id]=r;});
    setOwn(map);
  }

  function startEdit(m:Member){
    const x=m as unknown as Record<string,unknown>;
    const v=blankForm();
    FIELD_DEFS.forEach(f=>{v[f.key]=x[f.key]==null?"":String(x[f.key]);});
    v.gender=m.gender==="M"?"Masculin":m.gender==="F"?"Féminin":(m.gender||"");
    setEdit({...v,birth_date:m.birth_date||"",status:m.status,notes:m.notes||""});
    setPhotoFile(null);setPhotoErr("");setEditing(true);
  }
  async function saveEdit(e:FormEvent){
    e.preventDefault();
    if(!detail)return;
    if(!edit.phone.trim()){toast.error("Le téléphone est obligatoire.");return;}
    const n=(v:string)=>v.trim()||null;
    const payload:Record<string,unknown>={...toPayload(edit),birth_date:edit.birth_date||null,status:edit.status,notes:n(edit.notes)};
    if(photoFile){const url=await uploadPhoto(photoFile);if(!url)return;payload.photo_url=url;}
    const {data,error}=await supabase.from("members").update(payload).eq("id",detail.id).select();
    if(error){toast.error("Impossible de modifier le membre : "+error.message);return;}
    if(!data||!data.length){toast.error("Modification refusée : seuls les administrateurs et les responsables peuvent modifier un membre.");return;}
    setDetail(data[0] as Member);setEditing(false);setPhotoFile(null);load();toast.success("Modifications enregistrées.");
  }

  const tokenOf=(m:Member)=>(m as Member&{qr_token?:string|null}).qr_token||null;
  async function regenerateCard(m:Member){
    if(!confirm(`Générer une nouvelle carte pour ${m.first_name} ${m.last_name} ?\n\nL'ancien QR code et l'ancien lien ne fonctionneront plus.`))return;
    const {data,error}=await supabase.rpc("regenerate_member_card",{p_member_id:m.id});
    if(error){toast.error("Impossible de régénérer la carte : "+error.message);return;}
    setDetail({...m,qr_token:data as string} as Member);
    toast.success("Nouvelle carte générée.");
    load();
  }

  const history=useMemo(()=>{
    if(!detail||!stats||!own)return null;
    const list=stats.acts.filter(a=>a.marked).sort((a,b)=>b.start.localeCompare(a.start))
      .map(a=>({id:a.id,name:a.name,start:a.start,typeName:a.typeName,status:own[a.id]?.status==="Présent"?"Présent":"Absent"}));
    const present=list.filter(x=>x.status==="Présent").length;
    let streak=0;
    for(const x of list){if(x.typeName!==GOUDI)continue;if(x.status!=="Présent")streak++;else break;}
    return {list,present,absent:list.length-present,rate:list.length?Math.round(present/list.length*100):0,streak};
  },[detail,stats,own]);

  const ext=(m:Member,k:string)=>{const v=(m as unknown as Record<string,unknown>)[k];return v==null||v===""?null:String(v);};
  const ageOf=(d:string|null)=>{if(!d)return null;const b=new Date(d),n=new Date();let a=n.getFullYear()-b.getFullYear();if(n.getMonth()<b.getMonth()||(n.getMonth()===b.getMonth()&&n.getDate()<b.getDate()))a--;return a>=0&&a<120?a:null;};
  const waLink=(p:string)=>{const d=p.replace(/\D/g,"");return `https://wa.me/${d.length===9?"221"+d:d}`;};
  const rateColor=(r:number)=>r>=70?"#18794e":r>=40?"#b54708":"#b42318";
  const stColor:Record<string,string>={"Présent":"#18794e","Absent":"#b42318"};
  const linkBtn={display:"inline-flex",alignItems:"center",gap:6,padding:"9px 14px",border:"1px solid #d7dce3",borderRadius:10,color:"#172033",textDecoration:"none",fontWeight:600,fontSize:14,background:"#fff"} as const;

  async function load() {
    const {data}=await supabase.from("members").select("*").order("created_at",{ascending:false});
    setMembers((data as Member[])||[]);
  }
  useEffect(()=>{load()},[]);
  useEffect(()=>{
    const d=new Date();const mo=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-01`;
    supabase.from("contributions").select("member_id").eq("month",mo)
      .then(({data,error})=>{if(!error)setPaidIds(new Set(((data||[]) as {member_id:string}[]).map(x=>x.member_id)));});
  },[]);

  async function add(e:FormEvent){
    e.preventDefault();
    if(!form.phone.trim()){toast.error("Le téléphone est obligatoire.");return;}
    // Membre déjà existant (même téléphone, même nom) : on refuse l'ajout
    const phoneKey=(p:unknown)=>{let d=String(p??"").replace(/\D/g,"");if(d.startsWith("00"))d=d.slice(2);if(d.length>9)d=d.slice(-9);return d.length>=7?d:null;};
    const kPhone=phoneKey(form.phone);
    const sameName=members.filter(x=>norm(x.first_name)===norm(form.first_name)&&norm(x.last_name)===norm(form.last_name));
    const samePhone=kPhone?members.find(x=>phoneKey(x.phone)===kPhone):undefined;
    const exist=samePhone||sameName.find(x=>!phoneKey(x.phone));
    if(exist){toast.error(`Ce membre existe déjà : ${exist.first_name} ${exist.last_name} (${exist.status==="active"?"actif":"inactif — tu peux le réactiver depuis sa fiche"}). Ajout refusé.`);return;}
    if(sameName.length&&!confirm(`Un membre nommé ${sameName[0].first_name} ${sameName[0].last_name} existe déjà avec un AUTRE numéro de téléphone.\n\nC'est une autre personne (homonyme) ? OK = ajouter, Annuler = ne pas ajouter.`))return;
    const payload:Record<string,unknown>={...toPayload(form),status:"active"};
    if(photoFile){const url=await uploadPhoto(photoFile);if(!url)return;payload.photo_url=url;}
    const {error}=await supabase.from("members").insert(payload);
    if(error){toast.error("Impossible d'enregistrer le membre : "+error.message);return;}
    toast.success(`Membre ajouté : ${form.first_name} ${form.last_name}.`);
    setForm(blankForm());setPhotoFile(null);setPhotoErr("");
    setOpen(false); load();
  }
  async function setStatus(m:Member,status:"active"|"inactive"){
    const msg=status==="inactive"
      ?`Masquer ${m.first_name} ${m.last_name} ?\n\nCe membre ne sera plus compté dans les statistiques, les relances et les listes de présence. Son historique est conservé et vous pourrez le réactiver à tout moment.`
      :`Réactiver ${m.first_name} ${m.last_name} ?\n\nIl sera de nouveau compté dans les statistiques et les listes de présence.`;
    if(!confirm(msg))return;
    let reason:string|null=null;
    if(status==="inactive"){
      const answer=window.prompt("Motif d'archivage (facultatif, 200 caractères max) :\nEx. : diplômé, a quitté l'université, déménagé…","");
      if(answer===null)return;
      reason=answer.trim().slice(0,200)||null;
    }
    const {data,error}=await supabase.from("members").update(status==="inactive"?{status,archive_reason:reason}:{status}).eq("id",m.id).select();
    if(error){toast.error("Impossible de modifier le statut : "+error.message);return;}
    if(!data||!data.length){toast.error("Modification refusée : seuls les administrateurs et les responsables peuvent modifier un membre.");return;}
    if(detail&&detail.id===m.id)setDetail(data[0] as Member);
    toast.success(status==="inactive"?`${m.first_name} ${m.last_name} est maintenant inactif(ve).`:`${m.first_name} ${m.last_name} est de nouveau actif(ve).`);
    load();
    loadStats().then(setStats).catch(()=>setStatsErr(true));
  }
  async function remove(id:string){
    const m=members.find(x=>x.id===id);
    const nom=m?`${m.first_name} ${m.last_name}`:"ce membre";
    if(!confirm(`Supprimer DÉFINITIVEMENT ${nom} ?\n\nSa fiche ET tout son historique de présences seront effacés, sans retour possible.\n\nPour le garder en archive (réactivable et téléchargeable), utilisez plutôt « Archiver » ou « Masquer ».`)) return;
    const {error}=await supabase.from("members").delete().eq("id",id);
    if(error){toast.error("Suppression impossible : "+error.message);return;}
    toast.success("Membre supprimé.");
    load();
  }

  // ----- Import Excel / CSV -----
  type Imp={first_name:string;last_name:string;email:string|null;phone:string|null;gender:string|null;birth_date:string|null;locality:string|null;room_number:string|null;study_field:string|null;study_level:string|null;ufr:string|null;blood_group:string|null;scholarship:string|null;function_name:string|null;medical_notes:string|null};
  const [imp,setImp]=useState<{rows:Imp[];dup:number;bad:number;homonyms:number;review:Imp[];unk:number}|null>(null);
  const [includeReview,setIncludeReview]=useState(false);
  const [impOpen,setImpOpen]=useState(false);
  const [impMsg,setImpMsg]=useState("");
  const norm=(v:unknown)=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z]/g,"");
  const FIELDS:Record<string,string[]>={first_name:["prenom","firstname","prenoms"],last_name:["nom","lastname","nomdefamille"],email:["email","mail","courriel"],phone:["telephone","tel","phone","numero","portable"],gender:["sexe","genre","gender"],birth_date:["datenaissance","naissance","birthdate","datedenaissance"],locality:["logementaucampus","logement","adresseaucampus","adresse","localite","ville","quartier"],room_number:["numerodechambre","numerochambre","chambre","nchambre"],study_field:["filiere"],study_level:["niveaudetude","niveau","etude"],ufr:["ufr","sectiondebase","section"],blood_group:["groupesanguin","groupe","sang"],scholarship:["boursier","boursiere","bourse"],function_name:["poste","posteoccupe","posteoccupedanslasectiondebase","postedanslasectiondebase","fonction"],medical_notes:["maladiechroniqueouallergies","maladieschroniquesouallergies","maladiechronique","allergies","allergie","maladie"]};
  // Normalisation des valeurs importées (renvoie undefined si la valeur est remplie mais non reconnue)
  const normLoc=(v:unknown):string|null=>{const x=String(v??"").trim();if(!x)return null;const k=norm(x);return LOGEMENTS.find(o=>norm(o)===k)??x;};
  const normSexe=(v:unknown):string|null|undefined=>{const x=norm(v);if(!x)return null;if(x==="m"||x==="h"||x.startsWith("masc")||x.startsWith("homme")||x==="garcon")return "Masculin";if(x==="f"||x.startsWith("fem")||x==="femme"||x==="fille")return "Féminin";return undefined;};
  const normOuiNon=(v:unknown):string|null|undefined=>{const x=norm(v);if(!x)return null;if(["oui","o","yes","y","vrai","true","x"].includes(x))return "Oui";if(["non","n","no","faux","false"].includes(x))return "Non";return undefined;};
  // Un membre peut avoir plusieurs postes : « CA, CL », « CA et CL », « CA / CL »… Renvoie [valeur, partiellementNonReconnu]
  const normPoste=(v:unknown):[string|null,boolean]=>{
    const raw=String(v??"").trim();if(!raw)return [null,false];
    const found:string[]=[];let bad=false;
    raw.split(/[,;/+&|\n]| et /i).map(t=>norm(t)).filter(Boolean).forEach(x=>{
      const p=["membresimple","simplemembre","membre","simple","ms"].includes(x)?"Membre simple":POSTES.find(q=>norm(q)===x);
      if(p){if(!found.includes(p))found.push(p);}else bad=true;
    });
    return [found.length?POSTES.filter(p=>found.includes(p)).join(", "):null,bad];
  };
  const toDate=(v:unknown)=>{if(!v)return null;if(v instanceof Date&&!isNaN(+v))return new Date(v.getTime()-v.getTimezoneOffset()*60000).toISOString().slice(0,10);const t=String(v).trim();const m=t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);if(m)return `${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`;return /^\d{4}-\d{2}-\d{2}$/.test(t)?t:null;};
  async function readFile(f:File){
    setImpMsg("");setImp(null);
    try{
      const wb=XLSX.read(await f.arrayBuffer(),{type:"array",cellDates:true});
      const raw=XLSX.utils.sheet_to_json<Record<string,unknown>>(wb.Sheets[wb.SheetNames[0]],{defval:""});
      // Téléphone normalisé : chiffres seulement, indicatif +221 / 00221 ignoré (on garde les 9 derniers chiffres)
      const phoneKey=(p:unknown)=>{let d=String(p??"").replace(/\D/g,"");if(d.startsWith("00"))d=d.slice(2);if(d.length>9)d=d.slice(-9);return d.length>=7?d:null;};
      // Pour chaque « prénom|nom » déjà connu : la liste des téléphones des membres qui le portent
      const byName=new Map<string,(string|null)[]>();
      members.forEach(m=>{const k=`${norm(m.first_name)}|${norm(m.last_name)}`;byName.set(k,[...(byName.get(k)||[]),phoneKey(m.phone)]);});
      const rows:Imp[]=[],review:Imp[]=[];let dup=0,bad=0,homonyms=0,unk=0;
      raw.forEach(r=>{
        const g=(k:string)=>{const key=Object.keys(r).find(c=>FIELDS[k].includes(norm(c)));return key?r[key]:"";};
        const first=String(g("first_name")).trim(),last=String(g("last_name")).trim();
        const t=(k:string)=>String(g(k)).trim()||null;
        if(!first||!last||!t("phone")){bad++;return;}
        const sx=normSexe(g("gender")),bs=normOuiNon(g("scholarship")),[po,poBad]=normPoste(g("function_name"));
        if(sx===undefined||bs===undefined||poBad)unk++;
        const row:Imp={first_name:first,last_name:last,email:t("email"),phone:t("phone"),gender:sx??null,birth_date:toDate(g("birth_date")),locality:normLoc(t("locality")),room_number:t("room_number"),study_field:t("study_field"),study_level:t("study_level"),ufr:(()=>{const nm=norm(g("ufr"));return nm?(UFRS.find(x=>norm(x)===nm)||null):null;})(),blood_group:t("blood_group"),scholarship:bs??null,function_name:po,medical_notes:t("medical_notes")};
        const id=`${norm(first)}|${norm(last)}`;
        const mine=phoneKey(row.phone);
        const known=byName.get(id);
        if(known){
          if(mine&&known.includes(mine)){dup++;return;}          // même nom + même téléphone : déjà enregistré
          if(mine&&known.every(k=>k!==null))homonyms++;           // même nom, téléphone différent : une autre personne
          else{review.push(row);return;}                          // téléphone manquant : impossible de trancher
        }
        byName.set(id,[...(known||[]),mine]);
        rows.push(row);
      });
      setIncludeReview(false);
      setImp({rows,dup,bad,homonyms,review,unk});
    }catch{setImpMsg("Fichier illisible. Utilise un fichier .xlsx, .xls ou .csv.");}
  }
  async function confirmImport(){
    if(!imp)return;
    const toAdd=[...imp.rows,...(includeReview?imp.review:[])];
    if(!toAdd.length)return;
    for(let i=0;i<toAdd.length;i+=200){
      const {error}=await supabase.from("members").insert(toAdd.slice(i,i+200).map(r=>({...r,status:"active"})));
      if(error){setImpMsg("Erreur : "+error.message);return;}
    }
    setImpMsg(`${toAdd.length} membre(s) ajouté(s).`);setImp(null);setIncludeReview(false);load();
  }
  function template(){
    const ws=XLSX.utils.aoa_to_sheet([["Prénom","Nom","Email","Téléphone","Logement au campus","Numéro de chambre","Filière","Niveau d’étude","UFR","Groupe sanguin","Sexe","Boursier","Poste occupé dans la section de base","Maladie chronique ou allergies"],["Awa","Fall","awa@example.com","770000000","Pavillon A","12","Informatique","Licence 2","SAT","O+","Féminin","Oui","CA, CL","Asthme"]]);
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"Membres");XLSX.writeFile(wb,"modele-import-membres.xlsx");
  }

  const counts={active:members.filter(m=>m.status==="active").length,inactive:members.filter(m=>m.status==="inactive").length};
  const collator=new Intl.Collator("fr",{sensitivity:"base",numeric:true});
  const sortValue=(m:Member)=>sortKey==="last_name"?`${m.last_name} ${m.first_name}`:sortKey==="first_name"?`${m.first_name} ${m.last_name}`:(m.created_at||"");
  const sortBy=(k:SortKey)=>{if(sortKey===k)setSortDir(d=>d==="asc"?"desc":"asc");else{setSortKey(k);setSortDir("asc");}};
  const arrow=(k:SortKey)=>sortKey===k?(sortDir==="asc"?" ▲":" ▼"):"";
  const thSort={cursor:"pointer",userSelect:"none"} as const;
  const fields=[...new Set(members.map(m=>(m.study_field||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fr"));
  const filtered=members.filter(m=>(view==="all"||m.status===view)&&(!fSection||(fSection==="__none"?!m.ufr:m.ufr===fSection))&&(!fLevel||m.study_level===fLevel)&&(!fField||(m.study_field||"").trim()===fField)&&(!fCotis||!paidIds||(fCotis==="ok")===paidIds.has(m.id))&&`${m.first_name} ${m.last_name} ${m.phone||""} ${m.email||""}`.toLowerCase().includes(q.toLowerCase()));
  const sorted=[...filtered].sort((a,b)=>{const r=collator.compare(sortValue(a),sortValue(b));return sortDir==="asc"?r:-r;});

  function writeExcel(list:Member[],archive:boolean){
    const rows=list.map(m=>({
      "Prénom":m.first_name,"Nom":m.last_name,"Email":m.email||"","Téléphone":m.phone||"","Logement au campus":m.locality||"","Numéro de chambre":m.room_number||"",
      "Filière":m.study_field||"","Niveau d’étude":m.study_level||"","UFR":m.ufr||"",
      "Groupe sanguin":m.blood_group||"",
      "Sexe":m.gender==="M"?"Masculin":m.gender==="F"?"Féminin":(m.gender||""),"Boursier":m.scholarship||"","Poste dans la section de base":m.function_name||"","Maladie chronique ou allergies":m.medical_notes||"","Date de naissance":m.birth_date||"","Statut":m.status==="active"?"Actif":"Ancien membre","Photo (lien)":m.photo_url||"","Notes":m.notes||"","Créé le":(m.created_at||"").slice(0,10),
      ...(archive?{"Archivé le":(m.archived_at||"").slice(0,10),"Motif d'archivage":m.archive_reason||""}:{}),
    }));
    const ws=XLSX.utils.json_to_sheet(rows);
    ws["!cols"]=Object.keys(rows[0]||{}).map(k=>({wch:Math.max(12,k.length+2)}));
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,archive?"Archives":"Membres");
    XLSX.writeFile(wb,`${archive?"archives-membres":"membres"}-${new Date().toISOString().slice(0,10)}.xlsx`);
  }
  const archived=members.filter(m=>m.status==="inactive").sort((a,b)=>(b.archived_at||b.updated_at||"").localeCompare(a.archived_at||a.updated_at||""));
  function writePdf(list:Member[],archive:boolean){
    const head=["Prénom","Nom","Téléphone","UFR","Filière","Niveau","Poste",...(archive?["Archivé le","Motif"]:["Statut"])];
    const rows=list.map(m=>[m.first_name,m.last_name,m.phone||"",m.ufr||"",m.study_field||"",m.study_level||"",m.function_name||"",
      ...(archive?[(m.archived_at||"").slice(0,10),m.archive_reason||""]:[m.status==="active"?"Actif":"Ancien membre"])]);
    downloadPdf(`${archive?"archives-membres":"membres"}-${new Date().toISOString().slice(0,10)}`,archive?"Archives des anciens membres":`Liste des membres (${list.length})`,[{name:archive?"Archives":"Membres",head,rows}]);
  }
  function exportPdf(){writePdf(sorted,false);}
  function exportArchivePdf(){writePdf(archived,true);}
  function exportExcel(){writeExcel(sorted,false);}
  function exportArchive(){writeExcel(archived,true);}

  return <><PageHeader title="Membres" description={`${counts.active} membre(s) actif(s)${counts.inactive?` · ${counts.inactive} ancien(s) membre(s) masqué(s)`:""}.`} action={<div className="att-actions"><button className="secondary" disabled={!sorted.length} onClick={exportExcel}><Download size={18}/> Exporter Excel</button><button className="secondary" disabled={!sorted.length} onClick={exportPdf}><Download size={18}/> Exporter PDF</button><button className="secondary" onClick={()=>{setImpOpen(true);setImp(null);setImpMsg("");}}><Upload size={18}/> Importer</button><SignupManager onChanged={load}/><button className="primary" onClick={()=>setOpen(true)}><Plus size={18}/> Ajouter un membre</button></div>}/>
    <div className="toolbar toolbar-members"><div className="input-icon search search-wide"><Search size={20}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Rechercher un nom ou un prénom…" aria-label="Rechercher un membre" autoComplete="off"/></div>
      <select aria-label="Trier les membres" value={`${sortKey}:${sortDir}`} onChange={e=>{const [k,d]=e.target.value.split(":");setSortKey(k as SortKey);setSortDir(d as "asc"|"desc");}}>
        <option value="last_name:asc">Trier : Nom (A → Z)</option>
        <option value="last_name:desc">Trier : Nom (Z → A)</option>
        <option value="first_name:asc">Trier : Prénom (A → Z)</option>
        <option value="first_name:desc">Trier : Prénom (Z → A)</option>
        <option value="created_at:desc">Trier : Plus récents d'abord</option>
      </select>
      <select aria-label="Filtrer par UFR" value={fSection} onChange={e=>setFSection(e.target.value)}><option value="">Toutes les UFR</option>{UFRS.map(x=><option key={x} value={x}>{x}</option>)}<option value="__none">Sans UFR</option></select>
      <select aria-label="Filtrer par niveau" value={fLevel} onChange={e=>setFLevel(e.target.value)}><option value="">Tous les niveaux</option>{["Licence 1","Licence 2","Licence 3","Master 1","Master 2","Doctorat 1","Doctorat 2","Doctorat 3","Docteur","Autre"].map(l=><option key={l} value={l}>{l}</option>)}</select>
      <select aria-label="Filtrer par filière" value={fField} onChange={e=>setFField(e.target.value)}><option value="">Toutes les filières</option>{fields.map(f=><option key={f} value={f}>{f}</option>)}</select>
      {paidIds&&<select aria-label="Filtrer par cotisation du mois" value={fCotis} onChange={e=>setFCotis(e.target.value)}><option value="">Cotisation : toutes</option><option value="ok">Cotisation à jour (ce mois)</option><option value="ko">Cotisation pas à jour</option></select>}
      {(fSection||fLevel||fField||fCotis)&&<button type="button" className="secondary" onClick={()=>{setFSection("");setFLevel("");setFField("");setFCotis("");}}>Effacer les filtres</button>}
      </div>
    <div className="type-tabs">{([["active",`Membres actifs (${counts.active})`],["inactive",`Anciens membres (${counts.inactive})`],["all","Tous"]] as ["active"|"inactive"|"all",string][]).map(([k,l])=><button type="button" key={k} className={`type-tab${view===k?" on":""}`} onClick={()=>setView(k)}>{l}</button>)}</div>
    {view==="inactive"&&<div className="panel" style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",margin:"0 0 14px"}}>
      <div style={{minWidth:0}}><strong>Archives</strong><div className="muted" style={{fontSize:13.5,marginTop:2}}>{counts.inactive} ancien(s) membre(s) conservé(s) avec tout leur historique. Ils ne comptent plus dans les statistiques, les relances ni les listes de présence. Utilisez « Réactiver » pour les remettre parmi les membres actifs.</div></div>
      <button type="button" className="secondary" disabled={!archived.length} onClick={exportArchive}><Download size={18}/> Télécharger les archives (Excel)</button>
      <button type="button" className="secondary" disabled={!archived.length} onClick={exportArchivePdf}><Download size={18}/> Télécharger les archives (PDF)</button>
    </div>}
    <div className="panel table-wrap"><table><thead><tr><th style={thSort} onClick={()=>sortBy("first_name")}>Prénom{arrow("first_name")}</th><th style={thSort} onClick={()=>sortBy("last_name")}>Nom{arrow("last_name")}</th><th>Téléphone</th><th>Statut</th>{view==="inactive"&&<th>Archivé le</th>}<th>Actions et carte</th></tr></thead>
    <tbody>{sorted.map(m=><tr key={m.id} onClick={()=>openDetail(m)} style={{cursor:"pointer",opacity:m.status==="inactive"?.6:1}} title="Voir la fiche du membre"><td><span style={{display:"inline-flex",alignItems:"center",gap:10}}><Avatar first={m.first_name} last={m.last_name} photoUrl={m.photo_url}/>{m.first_name}</span></td><td>{m.last_name}</td><td>{m.phone||"—"}</td><td><StatusBadge kind={m.status==="active"?"member":"former"}/>{paidIds&&m.status==="active"&&<span className={`badge${paidIds.has(m.id)?"":" inactive"}`} style={{marginLeft:6}} title="Cotisation du mois en cours">{paidIds.has(m.id)?"Cotisation ✔":"À payer"}</span>}</td>{view==="inactive"&&<td>{m.archived_at?new Date(m.archived_at).toLocaleDateString("fr-FR",{day:"numeric",month:"short",year:"numeric"}):"—"}{m.archive_reason&&<div className="muted" style={{fontSize:12,maxWidth:220,overflowWrap:"anywhere"}}>{m.archive_reason}</div>}</td>}<td><button className="icon-btn" title="Carte de membre (QR)" onClick={e=>{e.stopPropagation();openDetail(m);setCardOpen(true);}}><QrCode size={17}/></button><button className="icon-btn" title="Voir la fiche" onClick={e=>{e.stopPropagation();openDetail(m);}}><UserRoundPen size={17}/></button>{m.status==="active"?<button className="icon-btn" title="Archiver (ancien membre)" onClick={e=>{e.stopPropagation();setStatus(m,"inactive");}}><UserX size={17}/></button>:<button type="button" className="secondary" style={{padding:"6px 10px",fontSize:13}} title="Réactiver ce membre" onClick={e=>{e.stopPropagation();setStatus(m,"active");}}><UserCheck size={16}/> Réactiver</button>}<button className="icon-btn danger" title="Supprimer" onClick={e=>{e.stopPropagation();remove(m.id);}}><Trash2 size={17}/></button></td></tr>)}</tbody></table>{!filtered.length&&<EmptyState icon={q?"search":"members"} title={view==="inactive"&&!q?"Aucun ancien membre masqué":q?"Aucun membre trouvé":"Aucun membre pour le moment"} hint={q?"Essaie un autre nom ou numéro.":view==="inactive"?undefined:"Ajoute le premier membre ou importe un fichier Excel."} actions={q?[{label:"Effacer la recherche",onClick:()=>setQ(""),variant:"secondary"}]:view==="inactive"?undefined:[{label:"Ajouter un membre",onClick:()=>setOpen(true)},{label:"Importer un fichier",onClick:()=>{setImpOpen(true);setImp(null);setImpMsg("");},variant:"secondary"}]}/>}</div>
    {open&&<div className="modal-backdrop"><form className="modal" onSubmit={add}><div className="modal-head"><h2>Nouveau membre</h2><button type="button" className="icon-btn" onClick={()=>setOpen(false)}>×</button></div>
      <div className="form-grid">{FIELD_DEFS.map(f=>renderField(f,form,setForm))}<PhotoField/></div>
      <div className="modal-actions"><button type="button" className="secondary" onClick={()=>setOpen(false)}>Annuler</button><button className="primary">Enregistrer</button></div>
    </form></div>}
    {impOpen&&<div className="modal-backdrop"><div className="modal"><div className="modal-head"><h2>Importer des membres</h2><button type="button" className="icon-btn" onClick={()=>setImpOpen(false)}>×</button></div>
      <div className="import-box"><p style={{marginTop:0}}>Fichier Excel (.xlsx, .xls) ou CSV avec les colonnes : <b>Prénom, Nom, Téléphone</b> (obligatoires), Email, Logement au campus, Numéro de chambre, Filière, Niveau d’étude, UFR (SAT, SJP, SEFS, SEG, S2ATA, CRAC, IPSL, 2S, Formation, LSH ou Autre), Groupe sanguin, <b>Sexe</b> (Masculin ou Féminin), <b>Boursier</b> (Oui ou Non), <b>Poste occupé dans la section de base</b> (CA, CTC, CL, CIPS, SANTE, PF ou Membre simple ; plusieurs postes possibles, séparés par une virgule : CA, CL), <b>Maladie chronique ou allergies</b>. Si deux personnes ont le même prénom et le même nom, le <b>numéro de téléphone</b> sert à les différencier.</p>
      <input type="file" accept=".xlsx,.xls,.csv" onChange={e=>{const f=e.target.files?.[0];if(f)readFile(f);}}/>
      <p style={{marginBottom:0}}><button type="button" className="secondary" onClick={template}>Télécharger le modèle</button></p></div>
      {imp&&<div className="success-box"><b>{imp.rows.length}</b> membre(s) à ajouter{imp.homonyms>0&&<> (dont <b>{imp.homonyms}</b> homonyme(s) différencié(s) par le téléphone)</>} · {imp.dup} doublon(s) ignoré(s) (même nom et même téléphone) · {imp.bad} ligne(s) sans nom, prénom ou téléphone ignorée(s){imp.unk>0&&<> · <b>{imp.unk}</b> ligne(s) avec une valeur de sexe, boursier ou poste non reconnue (cette case sera laissée vide)</>}</div>}
      {imp&&imp.review.length>0&&<div className="error-box" style={{background:"#fff8e6",borderColor:"#f5d78a",color:"#8a5a00",marginTop:12}}>
        <b>{imp.review.length} homonyme(s) à vérifier</b> : même prénom et nom qu'un membre déjà enregistré, mais un téléphone manque pour savoir si c'est la même personne. Ils ne sont pas ajoutés par défaut.
        <ul style={{margin:"8px 0",paddingLeft:18}}>{imp.review.slice(0,8).map((r,i)=><li key={i}>{r.last_name} {r.first_name} — {r.phone||"pas de numéro"}</li>)}{imp.review.length>8&&<li>… et {imp.review.length-8} autre(s)</li>}</ul>
        <label style={{display:"flex",alignItems:"center",gap:8,fontWeight:700,color:"inherit"}}><input type="checkbox" checked={includeReview} onChange={e=>setIncludeReview(e.target.checked)} style={{width:18,height:18,padding:0}}/> Ajouter aussi ces {imp.review.length} membre(s)</label>
      </div>}
      {impMsg&&<div className={impMsg.startsWith("Erreur")||impMsg.startsWith("Fichier")?"error-box":"success-box"}>{impMsg}</div>}
      <div className="modal-actions"><button type="button" className="secondary" onClick={()=>setImpOpen(false)}>Fermer</button><button type="button" className="primary" disabled={!imp||!(imp.rows.length+(includeReview?imp.review.length:0))} onClick={confirmImport}>Ajouter {imp?imp.rows.length+(includeReview?imp.review.length:0):0} membre(s)</button></div>
    </div></div>}
    {detail&&<div className="modal-backdrop" onClick={()=>setDetail(null)}><div className="modal" style={{width:"min(760px,100%)",maxHeight:"90vh",overflowY:"auto"}} onClick={e=>e.stopPropagation()}>
      <div className="modal-head"><div style={{display:"flex",alignItems:"center",gap:12}}><Avatar first={detail.first_name} last={detail.last_name} size={48} photoUrl={detail.photo_url}/><div><h2 style={{margin:0}}>{detail.first_name} {detail.last_name}</h2><div style={{marginTop:6,display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><StatusBadge kind={detail.status==="active"?"member":"former"}/></div></div></div><button type="button" className="icon-btn" onClick={()=>setDetail(null)}>×</button></div>

      {detail.status==="inactive"&&<div className="error-box" style={{marginBottom:14,background:"#fff8e6",borderColor:"#f5d78a",color:"#8a5a00"}}>Ancien membre : masqué, non compté dans les statistiques, les relances ni les listes de présence. Son historique est conservé.</div>}
      {editing?(<form onSubmit={saveEdit}>
        <div className="form-grid">{FIELD_DEFS.map(f=>renderField(f,edit,setEdit))}
          <label>Date de naissance<input type="date" value={edit.birth_date} onChange={e=>setEdit({...edit,birth_date:e.target.value})}/></label>
          <PhotoField current={detail.photo_url}/>
          <label>Statut<select value={edit.status} onChange={e=>setEdit({...edit,status:e.target.value})}><option value="active">Actif</option><option value="inactive">Ancien membre (masqué)</option></select></label>
          <label>Notes<textarea rows={3} value={edit.notes} onChange={e=>setEdit({...edit,notes:e.target.value})}/></label>
        </div>
        <div className="modal-actions"><button type="button" className="secondary" onClick={()=>setEditing(false)}>Annuler</button><button className="primary">Enregistrer les modifications</button></div>
      </form>):(<>

      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:14}}>{([
        ["Prénom",detail.first_name],
        ["Nom",detail.last_name],
        ["E-mail",detail.email],
        ["Téléphone",detail.phone],
        ...(paidIds&&detail.status==="active"?[["Cotisation du mois",paidIds.has(detail.id)?"À jour ✔":"Pas encore payée"] as [string,string]]:[]),
        ["Logement au campus",detail.locality],
        ["Numéro de chambre",ext(detail,"room_number")],
        ["Filière",ext(detail,"study_field")],
        ["Niveau d’étude",ext(detail,"study_level")],
        ["UFR",detail.ufr],
        ["Groupe sanguin",ext(detail,"blood_group")],
        ["Sexe",detail.gender==="F"?"Féminin":detail.gender==="M"?"Masculin":detail.gender],
        ["Boursier",detail.scholarship],
        ["Poste dans la section de base",detail.function_name],
        ["Maladie chronique ou allergies",detail.medical_notes],
        ["Date de naissance",detail.birth_date?`${fmtDate(detail.birth_date)}${ageOf(detail.birth_date)!==null?` (${ageOf(detail.birth_date)} ans)`:""}`:null],
      ] as [string,string|null][]).map(([l,v])=><div key={l}><div style={{fontSize:12,color:"#667085"}}>{l}</div><div style={{fontWeight:600,wordBreak:"break-word"}}>{v||"—"}</div></div>)}</div>
      {detail.notes&&<div className="panel" style={{marginTop:14,marginBottom:0}}><div style={{fontSize:12,color:"#667085"}}>Notes</div><div>{detail.notes}</div></div>}

      {(detail.phone||detail.email)&&<div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:14}}>
        {detail.phone&&<a style={linkBtn} href={`tel:${detail.phone}`}><Phone size={16}/> Appeler</a>}
        {detail.phone&&<a style={linkBtn} href={waLink(detail.phone)} target="_blank" rel="noreferrer"><MessageCircle size={16}/> WhatsApp</a>}
        {detail.email&&<a style={linkBtn} href={`mailto:${detail.email}`}>E-mail</a>}
      </div>}

      {detail.status==="active"&&<>
      <h3 style={{margin:"22px 0 10px"}}>Participation</h3>
      {statsErr&&<div className="error-box">Historique indisponible. Recharge la page.</div>}
      {!statsErr&&!history&&<p className="muted">Chargement de l'historique…</p>}
      {history&&<>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(110px,1fr))",gap:10}}>{[
          ["Présences",history.present,"#18794e"],
          ["Absences",history.absent,"#b42318"],
          ["Taux de présence",history.list.length?`${history.rate}%`:"—",history.list.length?rateColor(history.rate):"#667085"],
          ["Absences GOUDI d'affilée",history.streak,history.streak>=3?"#b42318":"#172033"],
        ].map(([l,v,c])=><div key={String(l)} style={{border:"1px solid #e6e8ec",borderRadius:12,padding:"10px 12px"}}><div style={{fontSize:12,color:"#667085"}}>{l}</div><div style={{fontSize:22,fontWeight:700,color:String(c)}}>{v}</div></div>)}</div>

        <h3 style={{margin:"20px 0 8px"}}>Historique des appels</h3>
        {!history.list.length&&<EmptyState compact icon="attendance" title="Aucun appel pour le moment"/>}
        {history.list.length>0&&<div style={{maxHeight:280,overflowY:"auto",border:"1px solid #e6e8ec",borderRadius:12}}><table><thead><tr><th>Date</th><th>Activité</th><th>Type</th><th>Statut</th></tr></thead><tbody>{history.list.map(x=><tr key={x.id}><td>{fmtDate(x.start)}</td><td>{x.name}</td><td><span className="badge">{x.typeName}</span></td><td><StatusBadge kind={x.status==="Présent"?"present":"absent"}/></td></tr>)}</tbody></table></div>}
      </>}
      </>}

      <div className="modal-actions" style={{flexWrap:"wrap"}}><button type="button" className="secondary" onClick={()=>setDetail(null)}>Fermer</button><button type="button" className="secondary" onClick={()=>setStatus(detail,detail.status==="active"?"inactive":"active")}>{detail.status==="active"?"Masquer (ancien membre)":"Réactiver"}</button><button type="button" className="secondary" onClick={()=>setCardOpen(true)}><QrCode size={16}/> Carte de membre</button><button type="button" className="primary" onClick={()=>startEdit(detail)}>Modifier</button></div>
      </>)}
    </div></div>}
    {detail&&cardOpen&&(()=>{
      const token=tokenOf(detail);
      const link=`${siteUrl()}/card/${token}`;
      const msg=`Salam ${detail.first_name}, voici ta carte de membre : ${link}\nPrésente le QR code à l'entrée.`;
      return <div className="modal-backdrop" onClick={()=>setCardOpen(false)}><div className="modal print-area" style={{width:"min(420px,100%)",textAlign:"center"}} onClick={e=>e.stopPropagation()}>
        <div className="modal-head no-print"><h2>Carte de membre</h2><button type="button" className="icon-btn" onClick={()=>setCardOpen(false)}>×</button></div>
        {!token?<div className="error-box">Carte indisponible : lancez d'abord member_cards.sql dans Supabase.</div>:<>
          <MemberCardView firstName={detail.first_name} lastName={detail.last_name} memberNumber={detail.member_number} token={token} photoUrl={detail.photo_url}/>
          <p className="muted no-print" style={{fontSize:12,wordBreak:"break-all",margin:"12px 0"}}>{link}</p>
          <div className="no-print" style={{display:"flex",gap:8,flexWrap:"wrap",justifyContent:"center"}}>
            {detail.phone&&<a className="primary" style={{textDecoration:"none"}} href={`${waLink(detail.phone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><MessageCircle size={16}/> Envoyer par WhatsApp</a>}
            <button type="button" className="secondary" onClick={()=>navigator.clipboard.writeText(link).then(()=>toast.success("Lien copié avec succès !"))}>Copier le lien</button>
            <button type="button" className="secondary" onClick={()=>window.print()}>Imprimer</button>
          </div>
          <button type="button" className="forgot-password no-print" style={{marginTop:14}} onClick={()=>regenerateCard(detail)}>Carte perdue ? Générer un nouveau QR</button>
        </>}
      </div></div>;
    })()}
  </>;
}