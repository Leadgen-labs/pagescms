"use client";
import { useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Copy, FileText, MessageCircle, Newspaper, Plug, Inbox, ChartNoAxesCombined, LifeBuoy } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { Button } from "@/components/ui/button";

const MCP_URL = "https://mcp.mobilut.com/mcp";
export function McpConnector() {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(MCP_URL); setCopied(true); setCopyError(false); }
    catch { setCopyError(true); }
  }
  return <section className="rounded-xl border bg-card" aria-labelledby="mcp-title">
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-[var(--cms-control)] text-muted-foreground"><Plug aria-hidden className="size-4" /></span>
      <div className="min-w-0">
        <h2 id="mcp-title" className="font-semibold">{t("MCP konektor", "MCP connector")}</h2>
        <p className="text-sm text-muted-foreground">{t("Spravujte web z ChatGPT nebo Claude.", "Manage your website from ChatGPT or Claude.")}</p>
      </div>
      <Button type="button" variant="outline" className="col-start-2 h-10 justify-self-start sm:col-start-3" onClick={() => void copy()}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? t("Zkopírováno", "Copied") : t("Kopírovat adresu", "Copy address")}</Button>
    </div>
    {copyError && <p role="status" className="px-4 pb-3 text-sm text-muted-foreground">{t("Adresu zkopírujte ručně z postupu níže.", "Copy the address manually from the instructions below.")}</p>}
    <details className="border-t px-4 py-3 text-sm">
      <summary className="cursor-pointer text-muted-foreground">{t("Adresa a postup připojení", "Address and setup")}</summary>
      <code className="mt-3 block wrap-anywhere">{MCP_URL}</code>
      <ol className="mt-3 list-decimal space-y-1 pl-5">
        <li>{t("Přidejte vlastní MCP server v nastavení své AI aplikace.", "Add a custom MCP server in your AI app settings.")}</li>
        <li>{t("Vložte adresu a přihlaste se účtem s přístupem k webu.", "Paste the address and sign in with an account that can access the website.")}</li>
        <li>{t("Zkuste napsat „Ukaž mi moje weby“.", "Try asking “Show me my websites”.")}</li>
      </ol>
    </details>
  </section>;
}

export function ManagementGuide({ articlesHref, pagesHref }: { articlesHref?: string; pagesHref?: string }) {
  const { t } = useLanguage();
  return <section className="cms-well" aria-labelledby="manage-title">
    <article className="cms-panel space-y-3.5 p-4 sm:p-5">
      <h2 id="manage-title" className="font-semibold">{t("Jak web spravovat", "How to manage your website")}</h2>
      <p className="text-[13px] text-muted-foreground">{t("Obsah upravujte v redakci. Větší změny, nové stránky a dotazy můžete zadat botovi.", "Edit content in the CMS. Ask the bot for larger changes, new pages or help.")}</p>
      <div className="flex flex-wrap gap-2">
        {articlesHref && <Button asChild variant="outline" className="h-10"><Link href={articlesHref}><Newspaper aria-hidden />{t("Články", "Articles")}</Link></Button>}
        {pagesHref && <Button asChild variant="outline" className="h-10"><Link href={pagesHref}><FileText aria-hidden />{t("Stránky", "Pages")}</Link></Button>}
        <Button type="button" variant="outline" className="h-10" onClick={() => window.dispatchEvent(new CustomEvent("webs-open-chat"))}>
          <MessageCircle aria-hidden />{t("Napsat botovi", "Message the bot")}
        </Button>
      </div>
    <details className="group/guide border-t pt-1.5">
      <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open/guide:rotate-180" />
        {t("Měření a pomoc", "Analytics and help")}
      </summary>
    <div className="grid gap-4 py-3 md:grid-cols-3">{[
      { icon: Inbox, title: t("Poptávky", "Enquiries"), body: t("Chodí na nastavené e-maily nebo k partnerovi. Stav doručení najdete v sekci Formuláře a poptávky.", "Enquiries go to the configured email addresses or partner. Check delivery in Forms and enquiries.") },
      { icon: ChartNoAxesCombined, title: t("Návštěvnost", "Traffic"), body: t("Měření se spouští se souhlasem z cookie lišty. Pro přístup do Google Analytics nám pošlete e-mail svého Google účtu.", "Analytics runs with cookie consent. Send us your Google account email to request access to Google Analytics.") },
      { icon: LifeBuoy, title: t("Potřebujete pomoc?", "Need help?"), body: t("Napište botovi, co nefunguje. Dotaz předá našemu týmu. O nedoručených poptávkách dostáváme upozornění i my.", "Tell the bot what is wrong. It will pass the issue to our team. We also receive alerts about undelivered enquiries.") },
    ].map(({ icon: Icon, title, body }) => <section key={title} className="rounded-xl border p-4"><Icon aria-hidden className="mb-3 size-5 text-muted-foreground"/><h3 className="text-sm font-semibold">{title}</h3><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p></section>)}</div>
    </details>
    </article>
  </section>;
}
