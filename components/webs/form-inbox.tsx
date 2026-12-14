'use client';
import { emptyFilters, enquiryRange, type InboxFilters, type Period } from "@/lib/webs/enquiry-range";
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
import { formCatalog, formDisplayName } from "@/lib/webs/form-catalog";
import { SubmissionDrawer, submissionDate, type SubmissionDetail } from "./submission-detail";
import { SubmissionOutcome, type DeliveryFailure } from "./submission-outcome";

type Form={form:string;name:string;count:number;anonymize_days:number;storage_mode:'metadata'|'selected'|'full';storedFields:string[];providerFields:string[];definition:{fields:Record<string,{label:string;privacy:string}>}};
type Item={id:string;form:string;processing_status:string;delivery_failure?:DeliveryFailure|null;work_status:string;created_at:string;anonymized_at:string|null};
const labelsCs:Record<string,string>={received:'Přijato do evidence',processing:'Čeká na partnera',accepted:'Přijato',rejected:'Zamítnuto',validation_error:'Chyba údajů',delivery_error:'Nedoručeno',unknown:'Výsledek nepotvrzen',new:'Nové',in_progress:'Řeší se',done:'Vyřízeno',archived:'Archivováno'};
const inputClass='h-10 rounded-md border bg-background px-3 text-sm';
export function FormInbox({ settings = false, initialForm = "", initialFilters = emptyFilters }: { settings?: boolean; initialForm?: string; initialFilters?: InboxFilters } = {}){
  const ui = useUi();
 const {config}=useConfig();
 const {t,language}=useLanguage();
 const labels:Record<string,string>=language==="cs"?labelsCs:{received:"Recorded",processing:"Awaiting partner",accepted:"Accepted",rejected:"Rejected",validation_error:"Invalid data",delivery_error:"Undelivered",unknown:"Result unconfirmed",new:"New",in_progress:"In progress",done:"Done",archived:"Archived"};
 const [forms,setForms]=useState<Form[]>([]),[role,setRole]=useState(''),[items,setItems]=useState<Item[]>([]),[form,setForm]=useState(initialForm);
 const [filters,setFilters]=useState(initialFilters);
 const [total,setTotal]=useState<number|null>(null);
 const {period,status,from,to}=filters;
 const invalid=period==="custom" && !!from && !!to && from>to;
 const range=enquiryRange(filters);
 useEffect(()=>{
   if(settings)return;
   const url=new URL(window.location.href);
   for(const [key,value] of Object.entries({form,...filters})){
     if(value)url.searchParams.set(key,value);
     else url.searchParams.delete(key);
   }
   window.history.replaceState(null,"",url);
 },[filters,form,settings]);
 const [detail,setDetail]=useState<SubmissionDetail|null>(null),[cursor,setCursor]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[denied,setDenied]=useState(false),[days,setDays]=useState('90'),[notice,setNotice]=useState('');
 const [archiveEnabled,setArchiveEnabled]=useState(false);
 const [contact,setContact]=useState(''),[channel,setChannel]=useState('email'),[accessRole,setAccessRole]=useState('reader'),[access,setAccess]=useState<{channel:string;contact_id:string;role:string}[]>([]);
 const [storageMode,setStorageMode]=useState('metadata'),[storedFields,setStoredFields]=useState<string[]>([]),[providerFields,setProviderFields]=useState<string[]>([]);
 const listRequest=useRef(0);
 const detailRequest=useRef(0);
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
 const loadForms=useCallback(async()=>{const data=await api('forms');setForms(data.forms);setRole(data.role);setAccess(data.access??[]);setArchiveEnabled(data.archiveEnabled===true);setDenied(false);},[api]);
 const load=useCallback(async(next?:string)=>{
  const requestId=++listRequest.current;
  setBusy(true);setError('');
  if(!next){setItems([]);setCursor(null);setTotal(null);}
  if(invalid){setBusy(false);return;}
  try{
   const data=await api('list',{...(form?{form}:{}),...(status?{status}:{}),...enquiryRange(filters),...(next?{cursor:next}:{}),limit:25});
   if(requestId===listRequest.current){if(!next)setTotal(data.total??(data.nextCursor?null:data.items.length));setItems(old=>next?[...old,...data.items]:data.items);setCursor(data.nextCursor);}
  }
  catch(e){if(requestId===listRequest.current)setError((e as Error).message);}finally{if(requestId===listRequest.current)setBusy(false);}
 },[api,form,filters,invalid]);
 useEffect(()=>{loadForms().catch(e=>setError(e.message));},[loadForms]);
 useEffect(()=>{if(!settings)void load();},[load,settings]);
 useEffect(()=>{detailRequest.current++;setDetail(null);},[form,filters]);
 useEffect(()=>{if(settings&&!form&&forms.length)setForm(forms[0].form);},[forms,form,settings]);
 useEffect(()=>{const selected=forms.find(f=>f.form===form);setDays(String(selected?.anonymize_days??90));setStorageMode(selected?.storage_mode??'metadata');setStoredFields(selected?.storedFields??[]);setProviderFields(selected?.providerFields??[]);},[forms,form]);
 const action=async(fn:()=>Promise<void>)=>{setBusy(true);setError('');setNotice('');try{await fn();}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const fieldSchema=getSchemaByName(config?.object,"kontakt-pole");
 const fieldEditor=settings&&role==="manager"&&form==="kontakt"&&fieldSchema?.type==="file"&&fieldSchema.list&&fieldSchema.format==="json"&&config
  ? publicProjectPath(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/file/kontakt-pole`) : null;
 const detailLabels:Record<string,string>={...labels,
  name:t("Partner","Partner"),status:t("Stav","Status"),origin_id:t("ID u partnera","Partner ID"),
  process_id:t("ID procesu","Process ID"),eid:t("Externí ID (EID)","External ID (EID)"),redirect_url:t("Cíl přesměrování","Redirect destination"),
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
  'site-vehicle-mileage':t("Vozidlo překročilo limit nájezdu.","The vehicle exceeded the mileage limit."),
  'submission-id-missing':t("Chybí ID podání.","Submission ID missing."),
  'partner-status-unavailable':t("Stav procesu v PalDocku se nepodařilo načíst.","Could not retrieve the PalDock process status."),
  'partner-response-invalid':t("Odpověď PalDocku nepotvrdila výsledek.","The PalDock response did not confirm the result."),
  'partner-receipt-missing':t("Odpověď PalDocku neobsahuje ID žádosti ani ID procesu.","The PalDock response contains no application or process ID."),
  validation_fields:t("Pole k opravě","Fields to correct"),true:t("Ano","Yes"),false:t("Ne","No"),
  responses:t("Odpovědi integrace","Integration responses"),
  delivered:t("Doručeno","Delivered"),error:t("Selhalo","Failed"),timeout:t("Vypršel čas","Timed out"),
  email:t("E-mail","Email"),webhooks:t("Předání integraci","Integration delivery"),
  "partner-config-missing":t("Chybí nastavení partnera","Partner configuration is missing"),
  "partner-config-invalid":t("Nastavení partnera je neplatné","Partner configuration is invalid"),
  "partner-redirect-missing":t("Partner nevrátil odkaz na pokračování","Partner returned no continuation link"),
  "partner-fetch-failed":t("Spojení s partnerem selhalo","Connection to the partner failed"),
  "partner-timeout":t("Partner neodpověděl včas","Partner did not respond in time"),
  "handler-exception":t("Integrace selhala při zpracování","Integration failed during processing"),
 };
 const catalog=formCatalog((config?.object as {websForms?:unknown}|undefined)?.websForms,false);
 const nameFor=(id:string)=>{
  const definitions=catalog.items.filter(item=>item.inbox===id);
  const definition=definitions.length===1?definitions[0]:undefined;
  const storedName=forms.find(f=>f.form===id)?.name;
  return formDisplayName(id,definition?(language==="en"?definition.nameEn??definition.name:definition.name):storedName,language);
 };
 return <section className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-4">
    <h1 className="cms-page-heading">{t("Poptávky", "Enquiries")}</h1>
    {!settings&&<Button variant="outline" disabled={busy} onClick={()=>{if(period && period!=="custom")setFilters({...filters,until:new Date().toISOString()});else void load();}}><UiText text={"Obnovit"} /></Button>}
  </div>
  <FormAreaNav active={settings?"settings":"received"} manager={role==='manager'}/>
  {settings && <BookingCalendars />}
  {error&&<div role="alert" className="rounded-lg border border-red-300 p-4 text-red-700"><ErrorText text={String(error)}/></div>}
  {notice&&<p role="status" className="rounded-lg border p-4">{notice}</p>}
  {denied&&<div className="rounded-lg border p-4"><p className="mb-3">{t("Správce může zapnout evidenci pro svůj účet a pak přidělit přístup v nastavení.","A manager can enable the inbox for their own account and grant access in settings.")}</p><Button disabled={busy} onClick={()=>void action(async()=>{await api('enable');setError('');await loadForms();if(!settings)await load();})}><UiText text={"Zapnout přístup pro můj účet"} /></Button></div>}
  {!denied&&<>
   {settings&&role&&role!=='manager'&&<p role="status" className="text-sm text-muted-foreground">{t("Nastavení je dostupné jen správci.","Settings are available to managers only.")}</p>}
   {settings&&role==='manager'&&forms.length>0&&<label className="grid max-w-sm gap-1 text-sm"><UiText text={"Formulář"} /><select className={inputClass} value={form} onChange={e=>setForm(e.target.value)}>{forms.map(f=><option key={f.form} value={f.form}>{nameFor(f.form)}</option>)}</select></label>}
   {fieldEditor&&<Button asChild size="sm" variant="outline"><Link href={fieldEditor}>{t("Pole formuláře","Form fields")}</Link></Button>}
   {!settings&&<>
   <div className="flex flex-wrap gap-3"><label className="grid gap-1 text-sm"><UiText text={"Formulář"} /><select className={inputClass} value={form} onChange={e=>{setForm(e.target.value);setDetail(null);}}><option value=""><UiText text={"Všechny"} /></option>{form&&!selectedForm&&<option value={form}>{t("Vybraný formulář","Selected form")}</option>}{forms.map(f=><option key={f.form} value={f.form}>{nameFor(f.form)} ({f.count})</option>)}</select></label><label className="grid gap-1 text-sm"><UiText text={"Výsledek"} /><select className={inputClass} value={status} onChange={e=>setFilters({...filters,status:e.target.value})}><option value=""><UiText text={"Všechny"} /></option>{['received','processing','accepted','rejected','validation_error','delivery_error','unknown'].map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label>
     <label className="grid gap-1 text-sm">{t("Období","Period")}
       <select className={inputClass} value={period} onChange={event=>{
         const value=event.target.value as Period;
         setFilters({...emptyFilters,status,period:value,until:value && value!=="custom"?new Date().toISOString():""});
       }}>
         <option value="">{t("Celé období","All time")}</option>
         <option value="24h">{t("Posledních 24 hodin","Last 24 hours")}</option>
         <option value="7d">{t("Posledních 7 dní","Last 7 days")}</option>
         <option value="30d">{t("Posledních 30 dní","Last 30 days")}</option>
         <option value="custom">{t("Vlastní rozsah","Custom range")}</option>
       </select>
     </label>
     {period==="custom" && <>
       <label className="grid gap-1 text-sm">{t("Od","From")}<Input type="date" value={from} onChange={event=>setFilters({...filters,from:event.target.value})}/></label>
       <label className="grid gap-1 text-sm">{t("Do včetně","Through")}<Input type="date" value={to} onChange={event=>setFilters({...filters,to:event.target.value})}/></label>
     </>}
     {(form||status||period)&&<Button className="self-end" variant="ghost" onClick={()=>{setForm("");setFilters(emptyFilters);}}>{t("Zrušit filtry","Clear filters")}</Button>}
   </div>
   {invalid ? <p role="alert" className="text-sm text-destructive">{t("Datum Od musí být před datem Do nebo stejné.","Start date must be on or before the end date.")}</p> :
     <div role="status" className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums">
       {total!==null && <strong>{t(`Zobrazeno ${items.length} z ${total}`,`Showing ${items.length} of ${total}`)}</strong>}
       {period && period!=="custom" && range.from && range.to && <span className="text-muted-foreground">{submissionDate(range.from,language)} – {submissionDate(range.to,language)}</span>}
     </div>}
   <SubmissionDrawer detail={detail} error={error} name={detail ? nameFor(detail.form) : ""} role={role} labels={detailLabels} busy={busy} trigger={detailTrigger}
    onArchive={()=>{
     if(!detail?.archiveAvailable||role!=='manager')return;
     const request=detailRequest.current;
     void action(async()=>{
      const expanded:SubmissionDetail=await api('detail',{id:detail.id,includeArchive:true});
      if(request===detailRequest.current)setDetail(current=>current?.id===expanded.id?expanded:current);
     });
    }}
    onClose={closeDetail} onStatus={next=>{
     if(!detail)return;
     const request=detailRequest.current;
     void action(async()=>{
      await api('status',{id:detail.id,status:next});
      setItems(current=>current.map(item=>item.id===detail.id?{...item,work_status:next}:item));
      if(request!==detailRequest.current)return;
      setDetail(current=>current?.id===detail.id?{...current,workStatus:next}:current);
     });
    }}/>
   <div className="overflow-x-auto rounded-lg border"><table className="w-full text-left text-sm"><thead className="bg-muted"><tr>{['Datum','Formulář','Výsledek','Vyřízení',''].map((h,i)=><th key={i} className="p-3"><UiText text={h}/></th>)}</tr></thead><tbody>{items.map(i=><tr key={i.id} className="border-t"><td className="whitespace-nowrap p-3">{submissionDate(i.created_at,language)}</td><td className="p-3">{nameFor(i.form)}</td><td className="p-3"><SubmissionOutcome status={i.processing_status} label={labels[i.processing_status]??i.processing_status} failure={i.delivery_failure}/></td><td className="p-3">{labels[i.work_status]}</td><td className="p-3"><Button variant="outline" onClick={event=>{detailTrigger.current=event.currentTarget;const request=++detailRequest.current;void action(async()=>{const opened=await api('detail',{id:i.id});if(request===detailRequest.current)setDetail(opened);});}}><UiText text={"Detail"}/></Button></td></tr>)}</tbody></table>{!invalid&&!items.length&&<p className="p-8 text-center text-muted-foreground">{busy?t("Načítání…","Loading…"):t("Žádná podání pro tento výběr.","No submissions match these filters.")}</p>}</div>
   {cursor&&<Button disabled={busy} variant="outline" onClick={()=>void load(cursor)}><UiText text={"Načíst další"} /></Button>}

   </>}
   {settings&&role==='manager'&&<section className="space-y-4 rounded-lg border p-5"><h2 className="text-lg font-semibold"><UiText text={"Co ukládat:"} /> {selectedForm?.name??t("vyberte formulář výše","select a form above")}</h2><p className="text-sm text-muted-foreground">{archiveEnabled ? t("Tato nastavení řídí běžný detail podání. Úplná žádost je v šifrovaném archivu přístupném správci.", "These settings control the standard submission detail. Managers can access the complete application in the encrypted archive.") : <UiText text={"Nový formulář ukládá pouze provozní údaje: čas, výsledek, stav vyřízení a vybrané údaje partnera. Obsah vyplněných polí se standardně neukládá."} />}</p><label className="grid max-w-lg gap-1 text-sm"><UiText text={"Obsah formuláře"} /><select className={inputClass} value={storageMode} onChange={e=>setStorageMode(e.target.value)}><option value="metadata"><UiText text={"Jen provozní údaje, bez obsahu formuláře"} /></option><option value="selected"><UiText text={"Pouze vybraná pole"} /></option><option value="full"><UiText text={"Celý obsah kromě citlivých údajů"} /></option></select></label>{storageMode==='selected'&&<fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-2 text-sm font-medium"><UiText text={"Ukládaná pole"} /></legend>{Object.entries(selectedForm?.definition.fields??{}).map(([key,field])=>{const prohibited=field.privacy==='sensitive'||field.privacy==='secret';return <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={prohibited} checked={!prohibited&&storedFields.includes(key)} onChange={e=>setStoredFields(old=>e.target.checked?[...old,key]:old.filter(k=>k!==key))}/>{field.label}{prohibited?t(" (neukládá se)"," (not stored)"):''}</label>;})}</fieldset>}<fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-2 text-sm font-medium"><UiText text={"Údaje z odpovědi partnera"} /></legend>{['name','origin_id','process_id','eid','status','redirect_url','reason_code','http_status','validation_fields','responses'].map(key=><label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={providerFields.includes(key)} onChange={e=>setProviderFields(old=>e.target.checked?[...old,key]:old.filter(k=>k!==key))}/>{detailLabels[key]??key}</label>)}</fieldset><p className="text-sm text-muted-foreground"><UiText text={"Omezení platí i pro starší podání a smaže nevybrané údaje. Zapnutí ukládání nedoplní dřívější obsah zpětně. Origin ID a odkaz mohou umožnit spojení s konkrétní žádostí; vidí je pouze operátor a správce a platí pro ně lhůta anonymizace. Celá odpověď API se neukládá."} /></p><Button disabled={!form||busy} onClick={()=>void action(async()=>{await api('settings',{form,storageMode,storedFields,providerFields});await loadForms();setDetail(null);setNotice(t("Pravidla ukládání byla uložena a použita i pro starší podání.","Storage rules saved and applied to existing submissions."));})}><UiText text={"Uložit pravidla ukládání"} /></Button></section>}
   {settings&&role==='manager'&&<section className="space-y-4 rounded-lg border p-5"><h2 className="text-lg font-semibold"><UiText text={"Nastavení anonymizace"} /></h2><p className="text-sm text-muted-foreground"><UiText text={"Vyberte formulář výše. Po lhůtě se smažou všechny uložené hodnoty, externí identifikátory a údaje z časové osy. Statistika a stavy zůstanou. Zkrácení lhůty platí i pro starší podání a smazání nelze vrátit. Kopie doručené e-mailem ani data u partnera tím nejsou dotčeny."} /></p><div className="flex max-w-md items-end gap-3"><label className="grid gap-1 text-sm"><UiText text={"Anonymizovat za dní"} /><Input type="number" min="1" max="3650" value={days} onChange={e=>setDays(e.target.value)}/></label><Button disabled={!form||busy} onClick={()=>void action(async()=>{await api('settings',{form,anonymizeDays:Number(days)});await loadForms();setDetail(null);setNotice(t("Lhůta anonymizace byla uložena.","Anonymization period saved."));})}><UiText text={"Uložit"} /></Button></div><p className="text-xs text-muted-foreground">{archiveEnabled ? t("Po lhůtě se odstraní i úplná žádost ze šifrovaného archivu.", "The complete application is also deleted from the encrypted archive after the retention period.") : <UiText text={"Rodné číslo, občanka, bankovní účet a přístupové tokeny se do této evidence neukládají."} />}</p></section>}
   {settings&&role==='manager'&&<section className="space-y-4 rounded-lg border p-5"><h2 className="text-lg font-semibold"><UiText text={"Přístup k evidenci"} /></h2><p className="text-sm text-muted-foreground"><UiText text={"Přidělit lze pouze existujícím kontaktům webu. Čtenář vidí statistiky a veřejná pole, operátor také osobní údaje a mění vyřízení, správce navíc nastavuje přístup a anonymizaci."} /></p><ul className="space-y-2 text-sm">{access.map(a=><li key={a.channel+a.contact_id} className="flex flex-wrap items-center gap-3"><span>{a.channel}: {a.contact_id} · {roleLabel[a.role]??a.role}</span><Button variant="outline" disabled={busy} onClick={()=>void action(async()=>{await api('access',{contact:{channel:a.channel,id:a.contact_id},role:null});await loadForms();})}><UiText text={"Odebrat"} /></Button></li>)}</ul><div className="flex flex-wrap gap-3"><select aria-label={ui("Kanál kontaktu")} className={inputClass} value={channel} onChange={e=>setChannel(e.target.value)}>{['email','whatsapp','slack'].map(c=><option key={c}>{c}</option>)}</select><Input className="max-w-xs" aria-label={ui("Kontakt")} placeholder={ui("E-mail nebo ID kontaktu")} value={contact} onChange={e=>setContact(e.target.value)}/><select aria-label={ui("Role kontaktu")} className={inputClass} value={accessRole} onChange={e=>setAccessRole(e.target.value)}>{['reader','operator','manager'].map(r=><option key={r} value={r}>{roleLabel[r]}</option>)}</select><Button disabled={busy||!contact.trim()} onClick={()=>void action(async()=>{await api('access',{contact:{channel,id:contact.trim()},role:accessRole});await loadForms();setContact('');})}><UiText text={"Nastavit přístup"} /></Button></div></section>}
  </>}
 </section>;
}
