"use client";

import {useEffect,useState} from "react";
import {useConfig} from "@/contexts/config-context";
import {useLanguage} from "@/contexts/language-context";
import {Button} from "@/components/ui/button";

type Calendar = { resource:string; title:string; reads:string[]; write:string; connected:boolean };

export function BookingCalendars() {
  const {config}=useConfig();
  const {t}=useLanguage();
  const [calendars,setCalendars]=useState<Calendar[]>([]);
  const [connecting,setConnecting]=useState("");
  const [error,setError]=useState(false);
  const [notice,setNotice]=useState("");
  const path=config ? `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/webs-submissions` : "";
  useEffect(()=>{
    if(!path) return;
    const controller=new AbortController();
    setCalendars([]);
    setNotice(new URLSearchParams(location.search).get("bookingGoogle") ?? "");
    void fetch(path,{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({op:"booking-calendars"}),signal:controller.signal})
      .then(async response=>{
        if(response.ok) {
          const data=await response.json();
          if(!controller.signal.aborted) setCalendars(data.resources ?? []);
        }
      }).catch(()=>{});
    return ()=>controller.abort();
  },[path]);

  if(!calendars.length) return null;
  const connect=async(resource:string)=>{
    setConnecting(resource);
    setError(false);
    try {
      const response=await fetch(path,{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({op:"booking-google-start",args:{resource}})});
      if(!response.ok) throw new Error();
      const {authorizationUrl}=await response.json();
      const url=new URL(authorizationUrl);
      if(url.origin!=="https://accounts.google.com" || url.pathname!=="/o/oauth2/v2/auth") throw new Error();
      location.assign(url.href);
    } catch { setError(true);setConnecting(""); }
  };
  const confirmation=notice==="connected" && calendars.some(calendar=>calendar.connected)
    ? t("Google Kalendář byl připojen.","Google Calendar was connected.")
    : notice==="cancelled" ? t("Připojení bylo zrušeno.","Connection was cancelled.")
      : notice==="expired" ? t("Připojení vypršelo. Zkuste to znovu.","Connection expired. Please try again.")
        : notice==="unavailable" ? t("Přístup ke kalendářům se nepodařilo ověřit.","Calendar access could not be verified.") : "";
  return <section className="space-y-4 rounded-lg border p-5" aria-labelledby="booking-calendars-title">
    <h2 id="booking-calendars-title" className="text-lg font-semibold">{t("Rezervace a Google Kalendář","Bookings and Google Calendar")}</h2>
    {confirmation&&<p role="status" className="text-sm">{confirmation}</p>}
    {error&&<p role="alert" className="text-sm text-destructive">{t("Připojení se nepodařilo spustit. Zkuste to znovu.","Could not start the connection. Please try again.")}</p>}
    {calendars.map(calendar=><div key={calendar.resource} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-medium">{calendars.length===1 ? t("Kalendáře webu","Website calendars") : calendar.title}</h3>
        <span className="text-sm text-muted-foreground">{calendar.connected ? t("Oprávnění uloženo","Access saved") : t("Čeká na připojení","Waiting for connection")}</span>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div className="min-w-0"><dt className="font-medium">{t("Kontrola obsazenosti","Check availability")}</dt><dd className="break-all text-muted-foreground">{calendar.reads.join(", ")}</dd></div>
        <div className="min-w-0"><dt className="font-medium">{t("Zápis rezervací","Write bookings")}</dt><dd className="break-all text-muted-foreground">{calendar.write}</dd></div>
      </dl>
      <Button disabled={!!connecting} onClick={()=>void connect(calendar.resource)}>
        {connecting===calendar.resource ? t("Otevírám Google…","Opening Google…") : calendar.connected ? t("Znovu připojit Google Kalendář","Reconnect Google Calendar") : t("Připojit Google Kalendář","Connect Google Calendar")}
      </Button>
    </div>)}
  </section>;
}
