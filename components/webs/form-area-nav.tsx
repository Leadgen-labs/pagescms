"use client";

import Link from "next/link";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { publicProjectPath } from "@/lib/project-url";

export function FormAreaNav({active, manager}:{active:"received"|"forms"|"settings";manager:boolean}) {
  const {config}=useConfig();
  const {t}=useLanguage();
  if (!config) return null;
  const base=`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/submissions`;
  const tabs=[
    {key:"received",label:t("Přijaté","Received"),path:""},
    {key:"forms",label:t("Formuláře","Forms"),path:"/forms"},
    ...(manager || active==="settings" ? [{key:"settings",label:t("Nastavení evidence","Inbox settings"),path:"/settings"}] : []),
  ];
  return <nav aria-label={t("Správa poptávek","Enquiry management")} className="flex flex-wrap gap-x-5 gap-y-2 border-b text-sm">
    {tabs.map(tab=><Link key={tab.key} href={publicProjectPath(base+tab.path)} aria-current={tab.key===active?"page":undefined}
      className={`border-b px-1 pb-2 ${tab.key===active?"border-foreground font-medium":"border-transparent text-muted-foreground hover:text-foreground"}`}>{tab.label}</Link>)}
  </nav>;
}
