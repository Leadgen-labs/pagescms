"use client";
import { useState } from "react";
import { Check, ChevronDown, Copy, FilePenLine, MessageCircle, PlugZap, Inbox, ChartNoAxesCombined, LifeBuoy } from "lucide-react";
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
    <div className="flex flex-wrap items-center gap-3 p-4">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-muted"><PlugZap aria-hidden className="size-4" /></span>
      <div className="min-w-0 flex-1">
        <h2 id="mcp-title" className="font-semibold">{t("MCP konektor", "MCP connector")}</h2>
        <p className="text-sm text-muted-foreground">{t("Spravujte web z ChatGPT nebo Claude.", "Manage your website from ChatGPT or Claude.")}</p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? t("Zkopírováno", "Copied") : t("Kopírovat adresu", "Copy address")}</Button>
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

export function ManagementGuide() {
  const { t } = useLanguage();
  const cards = [
    { icon: FilePenLine, title: t("Texty, fotky a články", "Text, photos and articles"), body: t("V levém menu otevřete stránku, článek nebo nastavení, upravte obsah a uložte ho.", "Open a page, article or settings in the left menu, edit the content and save."), timing: t("Články přibližně do minuty · stránky za 3 až 5 minut", "Articles in about a minute · pages in 3 to 5 minutes") },
    { icon: MessageCircle, title: t("Nové stránky a změny vzhledu", "New pages and design changes"), body: t("Klikněte na Napsat botovi vpravo dole, nebo napište přes WhatsApp či e-mail. Popište změnu, například: Přidejte stránku s ceníkem.", "Click Message the bot in the bottom right, or use WhatsApp or email. Describe the change, for example: Add a pricing page."), timing: t("Zadání → náhled → vaše potvrzení → nasazení", "Request → preview → your approval → deploy") },
  ];
  return <article className="space-y-5" aria-labelledby="manage-title">
    <div><h2 id="manage-title" className="text-xl font-semibold">{t("Jak web spravovat", "How to manage your website")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("Vyberte si způsob podle toho, co chcete změnit.", "Choose a way to work based on what you want to change.")}</p></div>
    <div className="grid gap-4 md:grid-cols-2">{cards.map(({ icon: Icon, title, body, timing }) => <section key={title} className="rounded-xl border bg-card p-5">
      <Icon aria-hidden className="mb-4 size-6 text-primary"/><h3 className="font-semibold">{title}</h3><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p><p className="mt-4 border-t pt-3 text-xs font-medium">{timing}</p>
    </section>)}</div>
    <details className="group/guide rounded-xl border bg-card px-4 py-2">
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
  </article>;
}
