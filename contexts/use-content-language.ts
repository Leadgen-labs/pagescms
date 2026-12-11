"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { editorialRoute } from "@/lib/webs/content-language";

const eventName="pagescms:content-language";
const empty=()=>"";
const subscribe=(listener:()=>void)=>{
  window.addEventListener(eventName,listener);
  return ()=>window.removeEventListener(eventName,listener);
};

export function useContentLanguage(root:string,pathname:string,locales:string[]) {
  const key=`${eventName}:${root}`;
  const read=useCallback(()=>{
    try {return sessionStorage.getItem(key)??"";} catch {return "";}
  },[key]);
  const remembered=useSyncExternalStore(subscribe,read,empty);
  const select=useCallback((language:string)=>{
    try {sessionStorage.setItem(key,language);window.dispatchEvent(new Event(eventName));} catch {}
  },[key]);
  const route=editorialRoute(pathname,root)?.locale;
  const active=[route,remembered,locales[0]].find(value=>value&&locales.includes(value))??"";
  useEffect(()=>{if(route&&route===active&&route!==remembered)select(route);},[route,active,remembered,select]);
  return {active,select};
}
