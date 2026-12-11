'use client';
import { ErrorText } from "@/components/error-text";
import { ui, useUi } from "@/components/use-ui";
import { UiText } from "@/components/ui-text";
import {useLanguage} from "@/contexts/language-context";
import {useCallback,useEffect,useRef,useState} from 'react';
import {useConfig} from '@/contexts/config-context';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {BookingCalendars} from "@/components/webs/booking-calendars";
import {FormAreaNav} from "@/components/webs/form-area-nav";
import Link from "next/link";
import { getSchemaByName } from "@/lib/schema";
import { publicProjectPath } from "@/lib/project-url";

type Form={form:string;name:string;count:number;anonymize_days:number;storage_mode:'metadata'|'selected'|'full';storedFields:string[];providerFields:string[];definition:{fields:Record<string,{label:string;privacy:string}>}};
type Item={id:string;form:string;processing_status:string;work_status:string;created_at:string;anonymized_at:string|null};
type Detail={id:string;form:string;createdAt:string;processingStatus:string;workStatus:string;anonymized:boolean;anonymizeAt:string;fields:Record<string,unknown>;definition:{fields:Record<string,{label:string}>};provider:Record<string,unknown>;delivery:Record<string,unknown>;events:{kind:string;at:string;data:unknown}[]};
const labelsCs:Record<string,string>={received:'Přijato do evidence',processing:'Čeká na partnera',accepted:'Přijato',rejected:'Zamítnuto',validation_error:'Chyba údajů',delivery_error:'Chyba odeslání',unknown:'Výsledek nepotvrzen',new:'Nové',in_progress:'Řeší se',done:'Vyřízeno',archived:'Archivováno'};
const inputClass='h-10 rounded-md border bg-background px-3 text-sm';
const value=(v:unknown)=>typeof v==='object'?JSON.stringify(v):String(v??'');
function Metadata({ data, labels }: { data: unknown; labels: Record<string, string> }) {
 if (Array.isArray(data)) return <ul className="space-y-1">{data.map((item, index)=><li key={index}><Metadata data={item} labels={labels}/></li>)}</ul>;
 if (data && typeof data === "object") return <dl className="grid gap-2 sm:grid-cols-2">{Object.entries(data).map(([key, item])=><div key={key} className="min-w-0">
  <dt className="text-xs text-muted-foreground">{labels[key] ?? key.replaceAll("_", " ")}</dt>
  <dd className="wrap-anywhere"><Metadata data={item} labels={labels}/></dd>
 </div>)}</dl>;
 return <>{typeof data === "boolean" ? labels[String(data)] : labels[String(data)] ?? String(data ?? "—")}</>;
}
export function FormInbox({ settings = false, initialForm = "" }: { settings?: boolean; initialForm?: string } = {}){
  const ui = useUi();
 const {config}=useConfig();
 const {t,language}=useLanguage();
 const labels:Record<string,string>=language==="cs"?labelsCs:{received:"Recorded",processing:"Awaiting partner",accepted:"Accepted",rejected:"Rejected",validation_error:"Invalid data",delivery_error:"Delivery failed",unknown:"Result unconfirmed",new:"New",in_progress:"In progress",done:"Done",archived:"Archived"};
 const [forms,setForms]=useState<Form[]>([]),[role,setRole]=useState(''),[items,setItems]=useState<Item[]>([]),[form,setForm]=useState(initialForm),[status,setStatus]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState('');
 const [detail,setDetail]=useState<Detail|null>(null),[cursor,setCursor]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[denied,setDenied]=useState(false),[days,setDays]=useState('180'),[notice,setNotice]=useState('');
 const [contact,setContact]=useState(''),[channel,setChannel]=useState('email'),[accessRole,setAccessRole]=useState('reader'),[access,setAccess]=useState<{channel:string;contact_id:string;role:string}[]>([]);
 const [storageMode,setStorageMode]=useState('metadata'),[storedFields,setStoredFields]=useState<string[]>([]),[providerFields,setProviderFields]=useState<string[]>([]);
 const listRequest=useRef(0);
 const detailRequest=useRef(0);
 const detailTitle=useRef<HTMLHeadingElement>(null);
 const detailTrigger=useRef<HTMLButtonElement>(null);
 const closeDetail=()=>{detailRequest.current++;setDetail(null);requestAnimationFrame(()=>detailTrigger.current?.focus());};
 const roleLabel:Record<string,string>={reader:t("Čtenář","Reader"),operator:t("Operátor","Operator"),manager:t("Správce","Manager")};
 const selectedForm=forms.find(f=>f.form===form);
 const api=useCallback(async(op:string,args:Record<string,unknown>={})=>{
  if(!config)throw Error(t("Konfigurace webu ještě není načtená.","Website configuration has not loaded yet."));
  const response=await fetch(`/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/webs-submissions`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op,args}),cache:'no-store'});
  const data=await response.json();
  if(!response.ok){if(response.status===403)setDenied(true);throw Error(data.error||data.message||t("Evidenci se nepodařilo načíst.","Could not load enquiry records."));}
  return data;
 },[config,t]);
 const loadForms=useCallback(async()=>{const data=await api('forms');setForms(data.forms);setRole(data.role);setAccess(data.access??[]);setDenied(false);},[api]);
 const load=useCallback(async(next?:string)=>{
  const requestId=++listRequest.current;
  setBusy(true);setError('');
  if(!next){setItems([]);setCursor(null);}
  try{
   const data=await api('list',{...(form?{form}:{}),...(status?{status}:{}),...(from?{from:new Date(from+'T00:00:00').toISOString()}:{}),...(to?{to:new Date(to+'T00:00:00').toISOString()}:{}),...(next?{cursor:next}:{}),limit:25});
   if(requestId===listRequest.current){setItems(old=>next?[...old,...data.items]:data.items);setCursor(data.nextCursor);}
  }
  catch(e){if(requestId===listRequest.current)setError((e as Error).message);}finally{if(requestId===listRequest.current)setBusy(false);}
 },[api,form,status,from,to]);
 useEffect(()=>{loadForms().catch(e=>setError(e.message));},[loadForms]);
 useEffect(()=>{if(!settings)void load();},[load,settings]);
 useEffect(()=>{detailRequest.current++;setDetail(null);},[form,status,from,to]);
 useEffect(()=>{if(detail?.id) detailTitle.current?.focus();},[detail?.id]);
 useEffect(()=>{if(settings&&!form&&forms.length)setForm(forms[0].form);},[forms,form,settings]);
 useEffect(()=>{const selected=forms.find(f=>f.form===form);setDays(String(selected?.anonymize_days??180));setStorageMode(selected?.storage_mode??'metadata');setStoredFields(selected?.storedFields??[]);setProviderFields(selected?.providerFields??[]);},[forms,form]);
 const action=async(fn:()=>Promise<void>)=>{setBusy(true);setError('');setNotice('');try{await fn();}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const fieldSchema=getSchemaByName(config?.object,"kontakt-pole");
 const fieldEditor=settings&&role==="manager"&&form==="kontakt"&&fieldSchema?.type==="file"&&fieldSchema.list&&fieldSchema.format==="json"&&config
  ? publicProjectPath(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/file/kontakt-pole`) : null;
 const detailLabels:Record<string,string>={...labels,
  name:t("Partner","Partner"),status:t("Stav","Status"),origin_id:t("ID u partnera","Partner ID"),
  process_id:t("ID procesu","Process ID"),redirect_url:t("Cíl přesměrování","Redirect destination"),
  http_status:t("HTTP stav","HTTP status"),reason_code:t("Důvod","Reason"),
  diagnostics:t("Průběh předání","Delivery trace"),offer:t("Nabídka","Offer"),
  autozastava:t("Autozástava","Car-backed loan"),offer2:t("Půjčka bez zástavy","Unsecured loan"),
  attempt_id:t("ID pokusu","Attempt ID"),reason:t("Důvod","Reason"),
  follow_up_offered:t("Nabídnuto pokračování bez zástavy","Offered an unsecured loan instead"),
  post_at:t("Zahájení POST (UTC)","POST started (UTC)"),post_ms:t("Trvání POST (ms)","POST duration (ms)"),
  post:t("Odpověď na POST","POST response"),poll_count:t("Počet dotazů na stav","Status checks"),
  last_poll_at:t("Poslední dotaz (UTC)","Last status check (UTC)"),last_poll:t("Poslední odpověď na dotaz","Last status response"),
  is_finished:t("Proces dokončen","Process finished"),successful_items:t("Úspěšné položky","Successful items"),
  has_origin_id:t("Obsahuje ID u partnera","Contains partner ID"),has_process_id:t("Obsahuje ID procesu","Contains process ID"),
  has_redirect:t("Obsahuje přesměrování","Contains a redirect"),
  'site-vehicle-mileage':t("Limit nájezdu. Kešek nabídl půjčku bez zástavy.","Mileage limit. Kešek offered an unsecured loan instead."),
  'submission-id-missing':t("Chybí ID podání.","Submission ID missing."),
  'partner-timeout':t("Vypršel čas čekání na PalDock.","PalDock timed out."),
  'partner-fetch-failed':t("Spojení s PalDockem selhalo.","Connection to PalDock failed."),
  'partner-status-unavailable':t("Stav procesu v PalDocku se nepodařilo načíst.","Could not retrieve the PalDock process status."),
  'partner-response-invalid':t("Odpověď PalDocku nepotvrdila výsledek.","The PalDock response did not confirm the result."),
  'partner-receipt-missing':t("Odpověď PalDocku neobsahuje ID žádosti ani ID procesu.","The PalDock response contains no application or process ID."),
  validation_fields:t("Pole k opravě","Fields to correct"),true:t("Ano","Yes"),false:t("Ne","No"),
 };
 const {diagnostics,...partnerReceipt}=detail?.provider ?? {};
 const trace=diagnostics as {post_at?:string;post?:{http_status?:number}} | undefined;
 const partnerAttempt=Array.isArray(detail?.delivery.webhooks) && detail.delivery.webhooks.length>0;
 return <section className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-4">
    <h1 className="cms-page-heading">{t("Poptávky", "Enquiries")}</h1>
    {!settings&&<Button variant="outline" disabled={busy} onClick={()=>void load()}><UiText text={"Obnovit"} /></Button>}
  </div>
  <FormAreaNav active={settings?"settings":"received"} manager={role==='manager'}/>
  {settings && <BookingCalendars />}
  {error&&<div role="alert" className="rounded-lg border border-red-300 p-4 text-red-700"><ErrorText text={String(error)}/></div>}
  {notice&&<p role="status" className="rounded-lg border p-4">{notice}</p>}
  {denied&&<div className="rounded-lg border p-4"><p className="mb-3">{t("Správce může zapnout evidenci pro svůj účet a pak přidělit přístup v nastavení.","A manager can enable the inbox for their own account and grant access in settings.")}</p><Button disabled={busy} onClick={()=>void action(async()=>{await api('enable');setError('');await loadForms();if(!settings)await load();})}><UiText text={"Zapnout přístup pro můj účet"} /></Button></div>}
  {!denied&&<>
   {settings&&role&&role!=='manager'&&<p role="status" className="text-sm text-muted-foreground">{t("Nastavení je dostupné jen správci.","Settings are available to managers only.")}</p>}
   {settings&&role==='manager'&&forms.length>0&&<label className="grid max-w-sm gap-1 text-sm"><UiText text={"Formulář"} /><select className={inputClass} value={form} onChange={e=>setForm(e.target.value)}>{forms.map(f=><option key={f.form} value={f.form}>{f.name}</option>)}</select></label>}
   {fieldEditor&&<Button asChild size="sm" variant="outline"><Link href={fieldEditor}>{t("Pole formuláře","Form fields")}</Link></Button>}
   {!settings&&<>
   <div className="flex flex-wrap gap-3"><label className="grid gap-1 text-sm"><UiText text={"Formulář"} /><select className={inputClass} value={form} onChange={e=>{setForm(e.target.value);setDetail(null);}}><option value=""><UiText text={"Všechny"} /></option>{form&&!selectedForm&&<option value={form}>{t("Vybraný formulář","Selected form")}</option>}{forms.map(f=><option key={f.form} value={f.form}>{f.name} ({f.count})</option>)}</select></label><label className="grid gap-1 text-sm"><UiText text={"Výsledek"} /><select className={inputClass} value={status} onChange={e=>setStatus(e.target.value)}><option value=""><UiText text={"Všechny"} /></option>{['received','processing','accepted','rejected','validation_error','delivery_error','unknown'].map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label><label className="grid gap-1 text-sm"><UiText text={"Od"} /><Input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="grid gap-1 text-sm"><UiText text={"Do (bez tohoto dne)"} /><Input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
   {detail&&<section className="space-y-4 rounded-lg border p-5" aria-label={ui("Detail podání")}><div className="flex justify-between gap-4"><h2 ref={detailTitle} tabIndex={-1} className="text-lg font-semibold"><UiText text={"Detail podání"} /></h2><Button variant="outline" onClick={closeDetail}><UiText text={"Zavřít"} /></Button></div><p className="break-all text-xs text-muted-foreground">ID: {detail.id}</p><p>{labels[detail.processingStatus]} · {detail.anonymized?t("Osobní údaje byly anonymizovány.","Personal data has been anonymized."):`Anonymizace: ${detail.anonymizeAt} UTC`}</p><dl className="grid gap-3 sm:grid-cols-2">{Object.entries(detail.fields).map(([k,v])=><div key={k} className="min-w-0"><dt className="text-sm text-muted-foreground">{detail.definition.fields[k]?.label??k}</dt><dd className="whitespace-pre-wrap break-words">{value(v)}</dd></div>)}</dl>{role==='reader'&&<p className="text-sm text-muted-foreground"><UiText text={"Vaše role nezpřístupňuje osobní údaje."} /></p>}{role!=='reader'&&<label className="grid max-w-xs gap-1 text-sm"><UiText text={"Vyřízení"} /><select className={inputClass} value={detail.workStatus} disabled={busy} onChange={e=>{const next=e.target.value,request=detailRequest.current;void action(async()=>{await api('status',{id:detail.id,status:next});if(request!==detailRequest.current)return;setDetail(current=>current?.id===detail.id?{...current,workStatus:next}:current);await load();});}}>{['new','in_progress','done','archived'].map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label>}
   <details key={detail.id} open={Boolean(trace || Object.keys(partnerReceipt).length || partnerAttempt)}>
    <summary className="cursor-pointer font-medium"><UiText text={"Párování s partnerem a doručení"} /></summary>
    <div className="mt-3 space-y-3 text-sm">
     {trace && <div className="space-y-2">
      {!trace.post_at && <p>{t("Kešek neodeslal žádost do PalDocku.","Kešek did not send the application to PalDock.")}</p>}
      {trace.post_at && !trace.post?.http_status && <p>{t("Pokus o odeslání je zaznamenaný. Odpověď PalDocku chybí.","The delivery attempt is recorded. There is no response from PalDock.")}</p>}
      <Metadata data={trace} labels={detailLabels}/>
     </div>}
     <div className="grid gap-3 sm:grid-cols-2">
      <div className="min-w-0"><h3 className="font-medium">{t("Partner","Partner")}</h3>
       {Object.keys(partnerReceipt).length>0 ? <Metadata data={partnerReceipt} labels={detailLabels}/>
        : !detail.anonymized && role!=='reader' && <p className="text-muted-foreground">{t("U podání chybí potvrzení partnera.","No partner receipt is stored for this submission.")}</p>}
      </div>
      <div className="min-w-0"><h3 className="font-medium">{t("Doručení","Delivery")}</h3><Metadata data={detail.delivery} labels={detailLabels}/></div>
     </div>
    </div>
   </details>
   <details><summary className="cursor-pointer"><UiText text={"Časová osa"} /></summary><ol className="mt-2 space-y-2 text-sm">{detail.events.map((e,i)=><li key={i}><p>{e.at} UTC · {detailLabels[e.kind]??e.kind.replaceAll("_"," ")}</p><Metadata data={e.data} labels={detailLabels}/></li>)}</ol></details></section>}
   <div className="overflow-x-auto rounded-lg border"><table className="w-full text-left text-sm"><thead className="bg-muted"><tr>{['Datum','Formulář','Výsledek','Vyřízení',''].map((h,i)=><th key={i} className="p-3"><UiText text={h}/></th>)}</tr></thead><tbody>{items.map(i=><tr key={i.id} className="border-t"><td className="whitespace-nowrap p-3">{new Date(i.created_at.replace(' ','T')+'Z').toLocaleString(language==='cs'?'cs-CZ':'en-GB')}</td><td className="p-3">{forms.find(f=>f.form===i.form)?.name??i.form}</td><td className="p-3">{labels[i.processing_status]??i.processing_status}</td><td className="p-3">{labels[i.work_status]}</td><td className="p-3"><Button variant="outline" onClick={event=>{detailTrigger.current=event.currentTarget;const request=++detailRequest.current;void action(async()=>{const opened=await api('detail',{id:i.id});if(request===detailRequest.current)setDetail(opened);});}}><UiText text={"Detail"}/></Button></td></tr>)}</tbody></table>{!items.length&&<p className="p-8 text-center text-muted-foreground">{busy?t("Načítání…","Loading…"):t("Žádná podání pro tento výběr.","No submissions match these filters.")}</p>}</div>
   {cursor&&<Button disabled={busy} variant="outline" onClick={()=>void load(cursor)}><UiText text={"Načíst další"} /></Button>}

   </>}
   {settings&&role==='manager'&&<section className="space-y-4 rounded-lg border p-5"><h2 className="text-lg font-semibold"><UiText text={"Co ukládat:"} /> {selectedForm?.name??t("vyberte formulář výše","select a form above")}</h2><p className="text-sm text-muted-foreground"><UiText text={"Nový formulář ukládá pouze provozní údaje: čas, výsledek, stav vyřízení a vybrané údaje partnera. Obsah vyplněných polí se standardně neukládá."} /></p><label className="grid max-w-lg gap-1 text-sm"><UiText text={"Obsah formuláře"} /><select className={inputClass} value={storageMode} onChange={e=>setStorageMode(e.target.value)}><option value="metadata"><UiText text={"Jen provozní údaje, bez obsahu formuláře"} /></option><option value="selected"><UiText text={"Pouze vybraná pole"} /></option><option value="full"><UiText text={"Celý obsah kromě citlivých údajů"} /></option></select></label>{storageMode==='selected'&&<fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-2 text-sm font-medium"><UiText text={"Ukládaná pole"} /></legend>{Object.entries(selectedForm?.definition.fields??{}).map(([key,field])=>{const prohibited=field.privacy==='sensitive'||field.privacy==='secret';return <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={prohibited} checked={!prohibited&&storedFields.includes(key)} onChange={e=>setStoredFields(old=>e.target.checked?[...old,key]:old.filter(k=>k!==key))}/>{field.label}{prohibited?t(" (neukládá se)"," (not stored)"):''}</label>;})}</fieldset>}<fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-2 text-sm font-medium"><UiText text={"Údaje z odpovědi partnera"} /></legend>{['name','origin_id','process_id','status','redirect_url','reason_code','http_status','validation_fields'].map(key=><label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={providerFields.includes(key)} onChange={e=>setProviderFields(old=>e.target.checked?[...old,key]:old.filter(k=>k!==key))}/>{key}</label>)}</fieldset><p className="text-sm text-muted-foreground"><UiText text={"Omezení platí i pro starší podání a smaže nevybrané údaje. Zapnutí ukládání nedoplní dřívější obsah zpětně. Origin ID a odkaz mohou umožnit spojení s konkrétní žádostí; vidí je pouze operátor a správce a platí pro ně lhůta anonymizace. Celá odpověď API se neukládá."} /></p><Button disabled={!form||busy} onClick={()=>void action(async()=>{await api('settings',{form,storageMode,storedFields,providerFields});await loadForms();setDetail(null);setNotice(t("Pravidla ukládání byla uložena a použita i pro starší podání.","Storage rules saved and applied to existing submissions."));})}><UiText text={"Uložit pravidla ukládání"} /></Button></section>}
   {settings&&role==='manager'&&<section className="space-y-4 rounded-lg border p-5"><h2 className="text-lg font-semibold"><UiText text={"Nastavení anonymizace"} /></h2><p className="text-sm text-muted-foreground"><UiText text={"Vyberte formulář výše. Po lhůtě se smažou všechny uložené hodnoty, externí identifikátory a údaje z časové osy. Statistika a stavy zůstanou. Zkrácení lhůty platí i pro starší podání a smazání nelze vrátit. Kopie doručené e-mailem ani data u partnera tím nejsou dotčeny."} /></p><div className="flex max-w-md items-end gap-3"><label className="grid gap-1 text-sm"><UiText text={"Anonymizovat za dní"} /><Input type="number" min="1" max="3650" value={days} onChange={e=>setDays(e.target.value)}/></label><Button disabled={!form||busy} onClick={()=>void action(async()=>{await api('settings',{form,anonymizeDays:Number(days)});await loadForms();setDetail(null);setNotice(t("Lhůta anonymizace byla uložena.","Anonymization period saved."));})}><UiText text={"Uložit"} /></Button></div><p className="text-xs text-muted-foreground"><UiText text={"Rodné číslo, občanka, bankovní účet a přístupové tokeny se do této evidence neukládají."} /></p></section>}
   {settings&&role==='manager'&&<section className="space-y-4 rounded-lg border p-5"><h2 className="text-lg font-semibold"><UiText text={"Přístup k evidenci"} /></h2><p className="text-sm text-muted-foreground"><UiText text={"Přidělit lze pouze existujícím kontaktům webu. Čtenář vidí statistiky a veřejná pole, operátor také osobní údaje a mění vyřízení, správce navíc nastavuje přístup a anonymizaci."} /></p><ul className="space-y-2 text-sm">{access.map(a=><li key={a.channel+a.contact_id} className="flex flex-wrap items-center gap-3"><span>{a.channel}: {a.contact_id} · {roleLabel[a.role]??a.role}</span><Button variant="outline" disabled={busy} onClick={()=>void action(async()=>{await api('access',{contact:{channel:a.channel,id:a.contact_id},role:null});await loadForms();})}><UiText text={"Odebrat"} /></Button></li>)}</ul><div className="flex flex-wrap gap-3"><select aria-label={ui("Kanál kontaktu")} className={inputClass} value={channel} onChange={e=>setChannel(e.target.value)}>{['email','whatsapp','slack'].map(c=><option key={c}>{c}</option>)}</select><Input className="max-w-xs" aria-label={ui("Kontakt")} placeholder={ui("E-mail nebo ID kontaktu")} value={contact} onChange={e=>setContact(e.target.value)}/><select aria-label={ui("Role kontaktu")} className={inputClass} value={accessRole} onChange={e=>setAccessRole(e.target.value)}>{['reader','operator','manager'].map(r=><option key={r} value={r}>{roleLabel[r]}</option>)}</select><Button disabled={busy||!contact.trim()} onClick={()=>void action(async()=>{await api('access',{contact:{channel,id:contact.trim()},role:accessRole});await loadForms();setContact('');})}><UiText text={"Nastavit přístup"} /></Button></div></section>}
  </>}
 </section>;
}
