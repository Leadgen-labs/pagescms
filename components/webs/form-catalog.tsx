"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { ArrowDown, ArrowLeft, ArrowUpRight, Inbox, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormAreaNav } from "./form-area-nav";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { publicProjectPath } from "@/lib/project-url";
import { getSchemaByName } from "@/lib/schema";
import { catalogSimulationLink, catalogWebsiteLink, formCatalog, formDisplayName, type CatalogForm } from "@/lib/webs/form-catalog";

type Evidence = {role:string;forms:{form:string;name:string}[]};

export function FormCatalog({formId}:{formId?:string}) {
  const {config}=useConfig();
  const {t,language}=useLanguage();
  const base=config ? `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}` : "";
  const managed=config?.repo.startsWith("webs-obsah-") && getSchemaByName(config?.object,"kontakt-pole")?.type==="file";
  const {data:evidence,isLoading,error:evidenceError}=useSWR<Evidence>(base && config?.repo.startsWith("webs-obsah-") ? `/api${base}/webs-submissions` : null,async url=>{
    const response=await fetch(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({op:"forms",args:{}}),cache:"no-store"});
    if (response.status===403) return {role:"",forms:[]};
    if (!response.ok) throw Error(`Inbox catalog returned ${response.status}`);
    const value=await response.json();
    return {role:typeof value.role==="string"?value.role:"",forms:Array.isArray(value.forms)?value.forms.filter((form:unknown):form is Evidence["forms"][number]=>!!form && typeof form==="object" && "form" in form && "name" in form && typeof form.form==="string" && typeof form.name==="string"):[]};
  },{revalidateOnFocus:false,shouldRetryOnError:false});
  if (!config?.repo.startsWith("webs-obsah-")) return null;
  const {website,items}=formCatalog((config.object as {websForms?:unknown}).websForms,Boolean(managed),evidence?.forms);
  const home=publicProjectPath(`${base}/submissions/forms`);
  const formUrl=(id:string)=>`${home}/${encodeURIComponent(id)}`;
  const editor=publicProjectPath(`${base}/file/kontakt-pole`);
  const name=(item:CatalogForm)=>formDisplayName(item.id,language==="en" ? item.nameEn??item.name : item.name,language);
  const modeName=(form:CatalogForm)=>({
    managed:t("Upravitelné v CMS","Editable in CMS"),template:t("Šablona webu","Website template"),paldock:"PalDock",
    booking:t("Rezervace","Booking"),observed:t("Pouze přijatá podání","Submissions only"),
  })[form.mode];
  const current=items.find(item=>item.id===formId);
  const predecessor=items.find(item=>item.onRejected===formId);
  const next=items.find(item=>item.id===current?.onRejected);
  const simulation=catalogSimulationLink(website,current?.simulation);
  const action=(item:CatalogForm)=>item.mode==="managed" ? t("Upravit pole","Edit fields") : item.mode==="observed" ? t("Přijatá podání","Received submissions") : t("Zobrazit detail","View details");
  const submissionsUrl=(id:string)=>publicProjectPath(`${base}/submissions?form=${encodeURIComponent(id)}`);
  const position=(item:CatalogForm)=>item.paths.length ? item.paths[0]! : items.some(parent=>parent.onRejected===item.id) ? t("Navazující větev","Follow-up branch") : t("Bez uvedené stránky","No page listed");
  return <section className="space-y-4">
    <h1 className="cms-page-heading"><Inbox aria-hidden />{t("Poptávky","Enquiries")}</h1>
    <FormAreaNav active="forms" manager={evidence?.role==="manager"}/>
    {!formId ? <>
      <div><h2 className="text-xl font-semibold">{t("Formuláře","Forms")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("Vyberte formulář a otevřete jeho pole nebo přehled kroků.","Choose a form to edit its fields or view its steps.")}</p></div>
      {items.length>0 ? <div className="cms-well"><div className="cms-table">
        <table className="w-full text-start text-sm"><thead className="bg-muted/50 text-muted-foreground"><tr>
          <th scope="col" className="p-3 text-start font-medium">{t("Formulář","Form")}</th><th scope="col" className="hidden p-3 text-start font-medium sm:table-cell">{t("Umístění","Location")}</th><th scope="col" className="hidden p-3 text-start font-medium md:table-cell">{t("Správa","Managed by")}</th><th scope="col" className="p-3 text-end font-medium"><span className="sr-only">{t("Akce","Actions")}</span></th>
        </tr></thead><tbody className="divide-y">
          {items.map(item=><tr key={item.id} className="hover:bg-muted/30">
            <th scope="row" className="min-w-0 p-3 text-start font-medium"><Link href={formUrl(item.id)} className="break-words hover:underline">{name(item)}</Link><p className="mt-1 break-words text-xs font-normal text-muted-foreground md:hidden">{modeName(item)}</p></th>
            <td className="hidden p-3 sm:table-cell"><span className="break-all text-muted-foreground">{position(item)}</span>{item.paths.length>1&&<span className="ms-1.5 whitespace-nowrap text-xs text-muted-foreground">+{item.paths.length-1}</span>}</td>
            <td className="hidden p-3 text-muted-foreground md:table-cell">{modeName(item)}</td>
            <td className="p-3 text-end"><Button asChild size="sm" variant="outline" className="h-auto whitespace-normal text-start"><Link href={item.mode==="managed"?editor:item.mode==="observed"&&item.inbox?submissionsUrl(item.inbox):formUrl(item.id)} aria-label={`${action(item)} · ${name(item)}`}>{action(item)}</Link></Button></td>
          </tr>)}
        </tbody></table>
      </div></div> : <p role="status" className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{isLoading ? t("Načítání formulářů…","Loading forms…") : evidenceError ? t("Výpis z evidence se nepodařilo načíst.","Could not load forms from the inbox.") : t("Web nemá formuláře propojené s CMS.","No website forms are connected to the CMS.")}</p>}
    </> : <>
      <Button asChild variant="ghost" size="sm" className="-ms-2"><Link href={home}><ArrowLeft aria-hidden="true"/>{t("Všechny formuláře","All forms")}</Link></Button>
      {current ? <>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0"><h2 className="break-words text-xl font-semibold">{name(current)}</h2><p className="mt-1 text-sm text-muted-foreground">{modeName(current)}</p></div>
          <div className="flex flex-wrap gap-2">
            {simulation&&<Button asChild size="sm" variant="outline"><a href={simulation} target="_blank" rel="noreferrer">{t("Otevřít simulaci","Open simulation")}<ArrowUpRight aria-hidden="true"/></a></Button>}
            {current.inbox && evidence?.role && <Button asChild variant="outline" size="sm"><Link href={publicProjectPath(`${base}/submissions?form=${encodeURIComponent(current.inbox)}`)}>{(predecessor||next)?t("Společná podání žádosti","Shared application submissions"):t("Přijatá podání","Received submissions")}</Link></Button>}
            {current.mode==="managed"&&<Button asChild size="sm"><Link href={editor}>{t("Upravit pole","Edit fields")}</Link></Button>}
          </div>
        </div>
        {(current.paths.length>0||predecessor||next)&&<section className="space-y-2 rounded-lg border bg-card p-4" aria-label={t("Umístění na webu","Website placement")}>
          {current.paths.length>0&&<><h3 className="text-sm font-semibold">{t("Umístění na webu","Website placement")}</h3><ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">{current.paths.map(target=>{
            const href=catalogWebsiteLink(website,target);
            return <li key={target}>{href?<a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all underline underline-offset-2">{target}<ArrowUpRight aria-hidden="true" className="size-3"/></a>:<span className="break-all text-muted-foreground">{target}</span>}</li>;
          })}</ul></>}
          {predecessor&&<p className="text-sm text-muted-foreground">{t("Na webu se otevře po odmítnutí předchozí žádosti.","Appears after the preceding application is declined.")} <Link href={formUrl(predecessor.id)} className="text-foreground underline underline-offset-2">{name(predecessor)}</Link></p>}
          {next&&<p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground"><ArrowDown aria-hidden="true" className="size-4"/>{t("Po odmítnutí může následovat","After a decline, the customer may continue with")} <Link href={formUrl(next.id)} className="text-foreground underline underline-offset-2">{name(next)}</Link></p>}
        </section>}
        {current.steps.length ? <StepOutline key={current.id} item={current} offset={predecessor?.steps.length??0}/> : <p className="text-sm text-muted-foreground">{current.mode==="managed"?t("Kroky a rozložení najdete v editoru polí.","Open the editor to see steps and layout."):t("CMS u tohoto formuláře zobrazuje přijatá podání. Rozložení a pole určuje web.","The CMS shows submissions for this form. The website defines its layout and fields.")}</p>}
      </> : <p role="status" className="text-sm text-muted-foreground">{isLoading?t("Načítání formuláře…","Loading form…"):evidenceError?t("Výpis z evidence se nepodařilo načíst.","Could not load forms from the inbox."):t("Formulář nebyl nalezen.","Form not found.")}</p>}
    </>}
  </section>;
}

function StepOutline({item,offset}:{item:CatalogForm;offset:number}) {
  const {t,language}=useLanguage();
  const [picked,setPicked]=useState(0);
  const titleRef=useRef<HTMLHeadingElement>(null);
  const focus=useRef(false);
  const step=item.steps[picked] ?? item.steps[0]!;
  useEffect(()=>{if(focus.current){focus.current=false;titleRef.current?.focus();}},[picked]);
  return <section className="space-y-3" aria-label={t("Přehled kroků","Form steps") }>
    <h3 className="text-base font-semibold">{t("Přehled kroků","Form steps")}</h3>
    <div role="group" aria-label={t("Výběr kroku","Choose step")} className="flex flex-wrap gap-2">{item.steps.map((entry,index)=><Button type="button" size="sm" key={index} variant={index===picked?"secondary":"outline"} aria-pressed={index===picked} onClick={()=>{if(index!==picked){focus.current=true;setPicked(index);}}}>{offset+index+1}. {language==="en"?entry.nameEn??entry.name:entry.name}</Button>)}</div>
    <div className="rounded-lg border bg-card p-4">
      <h4 ref={titleRef} tabIndex={-1} className="mb-2 text-sm font-semibold">{language==="en"?step.nameEn??step.name:step.name}</h4>
      <ul className="grid list-disc gap-x-8 gap-y-2 ps-5 text-sm sm:grid-cols-2">{(language==="en"?step.fieldsEn??step.fields:step.fields).map(field=><li key={field}>{field}</li>)}</ul>
    </div>
    <p className="flex items-start gap-2 text-sm text-muted-foreground"><LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden="true"/>{t("Přehled je jen ke čtení. Podání ani pravidla doručení odsud nezměníte.","This outline is read-only. It cannot change submissions or delivery rules.")}</p>
  </section>;
}
