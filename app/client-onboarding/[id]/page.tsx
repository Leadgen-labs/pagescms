import { FileText, Images, LayoutDashboard, LockKeyhole, Mail, Settings } from "lucide-react";
import { CmsChrome } from "@/components/cms-chrome";
import { LanguageProvider } from "@/contexts/language-context";
import { callWebsBot } from "@/lib/webs/bot";
import { websiteUrl } from "@/lib/webs/site-navigation";
import { Button } from "@/components/ui/button";
import { MobilutLaunch } from "@/components/webs/mobilut-launch";
import { clientSession, TERMS_VERSION } from "@/lib/client-onboarding";
import { acceptClientInvitation } from "@/lib/actions/client-invitation";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { invite } = await clientSession(id);
  if (!invite) return <main className="mx-auto max-w-lg p-6">
    <p>{"Pozvánka není platná pro tento účet. Přihlaste se pozvaným e-mailem nebo požádejte o novou pozvánku."}</p>
    <p lang="en">{"This invitation is unavailable. Sign in with the invited email or request a new invitation."}</p>
  </main>;

  const base = "/" + invite.owner + "/" + invite.repo + "/main";
  const en = invite.language === "en";
  const version = invite.termsVersion ?? TERMS_VERSION;
  const terms = "/terms/" + version + "-" + invite.language + ".html";
  const overview = invite.activatedAt ? null : await callWebsBot("/cms/overview", {
    op: "site", repo: invite.owner + "/" + invite.repo, email: invite.email, admin: false, repositoryAccess: true,
  }).catch(() => null);
  const site = overview?.status === 200 ? overview.data.site : null;
  const title = typeof site?.name === "string" && site.name.trim() ? site.name : invite.site;
  const preview = websiteUrl(site?.links?.preview) ?? websiteUrl(site?.links?.site);
  const section = en ? "Website overview" : "Přehled webu";
  const consent = !invite.acceptedAt && <form action={acceptClientInvitation.bind(null, id)} className="grid gap-3 text-sm">
    <div>
      <p className="font-medium">{en ? "Check company details" : "Zkontrolujte firemní údaje"}</p>
      <address className="mt-2 break-words not-italic">
        <p>{invite.company}</p><p>{invite.address}</p>
        {invite.billingCountry && <p>{new Intl.DisplayNames([invite.language], { type: "region" }).of(invite.billingCountry)}</p>}
        <p>{en ? "Company ID" : "IČO"} {invite.registration}{invite.vat && <> · {en ? "VAT ID" : "DIČ"} {invite.vat}</>}</p>
        <p>{invite.email}</p>
      </address>
    </div>
    <label className="flex items-start gap-2">
      <input type="checkbox" className="mt-0.5 size-4 shrink-0" name="terms" value={version} required />
      <span>{en ? "I agree to the " : "Souhlasím s "}
        <a className="underline underline-offset-2" href={terms} target="_blank" rel="noreferrer">
          {en ? "Mobilut Terms of Service" : "obchodními podmínkami Mobilutu"}
        </a>.
      </span>
    </label>
    <Button type="submit">{en ? "Accept invitation and continue" : "Přijmout pozvánku a pokračovat"}</Button>
  </form>;

  return <LanguageProvider initialLanguage={en ? "en" : "cs"}>
    <div lang={en ? "en" : "cs"} className="flex min-h-screen flex-col">
      <CmsChrome context={<span className="truncate">{title}</span>} section={section} />
      <div className="cms-shell-body bg-sidebar">
        <aside className="hidden w-48 shrink-0 space-y-3 px-3 py-5 text-sm md:block" aria-label={en ? "Website navigation" : "Menu webu"}>
          <div className="flex items-center gap-2 rounded-md bg-sidebar-accent p-2 font-semibold" aria-current="page"><LayoutDashboard className="size-4" aria-hidden />{section}</div>
          {!invite.activatedAt && <div className="grid gap-3 p-2 text-muted-foreground">
            <span className="flex gap-2" aria-disabled><FileText className="size-4" aria-hidden />{en ? "Pages and posts" : "Stránky a články"}</span>
            <span className="flex gap-2" aria-disabled><Images className="size-4" aria-hidden />{en ? "Media" : "Média"}</span>
            <span className="flex gap-2" aria-disabled><Mail className="size-4" aria-hidden />{en ? "Enquiries" : "Poptávky"}</span>
            <span className="flex gap-2" aria-disabled><Settings className="size-4" aria-hidden />{en ? "Settings" : "Nastavení"}</span>
            <p className="inline-flex items-start gap-2 border-t pt-3 text-xs">
              <LockKeyhole className="mt-0.5 size-3 shrink-0" aria-hidden />
              {en ? "Access unlocks after payment." : "Přístup se odemkne po platbě."}
            </p>
          </div>}
        </aside>
        <main className="cms-workspace min-w-0 flex-1">
          <div className="border-b px-4 py-3 text-sm font-medium">{section}</div>
          <div className="mx-auto max-w-6xl p-4 sm:p-6">
            <MobilutLaunch base={base} invitationId={id} termsAccepted={Boolean(invite.acceptedAt)} client={{
              title, preview: preview?.protocol === "https:" ? preview.href : undefined,
              consent, activated: Boolean(invite.activatedAt), billingCountry: invite.billingCountry,
            }} />
          </div>
        </main>
      </div>
    </div>
  </LanguageProvider>;
}
