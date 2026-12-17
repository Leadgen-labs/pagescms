import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LockKeyhole } from "lucide-react";
import { CmsChrome } from "@/components/cms-chrome";
import { SiteOverviewHeader } from "@/components/webs/site-overview-header";
import { LanguageProvider } from "@/contexts/language-context";
import { callWebsBot } from "@/lib/webs/bot";
import { websiteUrl } from "@/lib/webs/site-navigation";
import { Button } from "@/components/ui/button";
import { MobilutLaunch } from "@/components/webs/mobilut-launch";
import { OnboardingWebsitePreview } from "@/components/webs/onboarding-website-preview";
import { clientSession, TERMS_VERSION } from "@/lib/client-onboarding";
import { mobilutTermsUrl } from "@/lib/mobilut-terms";
import { acceptClientInvitation } from "@/lib/actions/client-invitation";
import { publicProjectPath } from "@/lib/project-url";
import { fetchClientWebsitePreview } from "@/lib/webs/client-website-preview";

async function ClientWebsitePreview({ preview, en }: { preview: URL; en: boolean }) {
  const html = await fetchClientWebsitePreview(preview).catch(() => null);
  return <OnboardingWebsitePreview href={preview.href} en={en}>
    {html && <iframe
      title={en ? "Homepage preview" : "Náhled úvodní sekce"}
      className="pointer-events-none block h-56 w-full bg-white sm:h-80"
      tabIndex={-1} sandbox="" referrerPolicy="no-referrer" srcDoc={html}
    />}
  </OnboardingWebsitePreview>;
}

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ payment?: string }>;
}) {
  const { id } = await params;
  const { invite } = await clientSession(id);
  if (!invite) return <main className="mx-auto max-w-lg p-6">
    <p>{"Pozvánka není platná pro tento účet. Přihlaste se pozvaným e-mailem nebo požádejte o novou pozvánku."}</p>
    <p lang="en">{"This invitation is unavailable. Sign in with the invited email or request a new invitation."}</p>
  </main>;

  const base = "/" + invite.owner + "/" + invite.repo + "/main";
  if (invite.activatedAt) redirect(publicProjectPath(base + "/stav-webu"));
  const paymentReturn = Boolean(invite.acceptedAt) && (await searchParams).payment === "return";
  const en = invite.language === "en";
  const version = invite.termsVersion ?? TERMS_VERSION;
  const terms = "/terms/" + version + "-" + invite.language + ".html";
  const overview = paymentReturn ? null : await callWebsBot("/cms/overview", {
    op: "site", repo: invite.owner + "/" + invite.repo, email: invite.email, admin: false, repositoryAccess: true,
  }).catch(() => null);
  const site = overview?.status === 200 ? overview.data.site : null;
  const title = typeof site?.name === "string" && site.name.trim() ? site.name : invite.site;
  const preview = websiteUrl(site?.links?.preview) ?? websiteUrl(site?.links?.site);
  const section = en ? "Website launch" : "Spuštění webu";
  return <LanguageProvider initialLanguage={en ? "en" : "cs"}>
    <div lang={en ? "en" : "cs"} className="min-h-screen">
      <CmsChrome context={<span className="truncate">{title}</span>} section={section} />
      <main className="cms-page mx-auto w-full max-w-6xl">
        <section className="cms-site-overview">
          <SiteOverviewHeader title={paymentReturn ? section : title} />
          {paymentReturn ? <MobilutLaunch base={base} invitationId={id} termsAccepted initialPaymentReturn /> : <>
            {preview && <Suspense fallback={<OnboardingWebsitePreview href={preview.href} en={en} />}>
              <ClientWebsitePreview preview={preview} en={en} />
            </Suspense>}
            <p className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
              <LockKeyhole className="size-4 shrink-0" aria-hidden />
              {en ? "The admin unlocks after payment is confirmed." : "Administrace se odemkne po potvrzení platby."}
            </p>
            <div className="cms-overview-grid items-start">
              <div className={invite.acceptedAt ? "cms-overview-wide" : undefined}>
                <MobilutLaunch base={base} invitationId={id} termsAccepted={Boolean(invite.acceptedAt)} termsHref={terms} />
              </div>
              {!invite.acceptedAt && <div className="cms-well">
                <form action={acceptClientInvitation.bind(null, id)} className="cms-panel cms-overview-panel grid gap-4">
                  <h2>{en ? "Review company details" : "Zkontrolujte firemní údaje"}</h2>
                  <address className="space-y-1 break-words text-sm not-italic">
                    <p className="font-medium">{invite.company}</p>
                    <p>{invite.address}</p>
                    {invite.billingCountry && <p>{new Intl.DisplayNames([invite.language], { type: "region" }).of(invite.billingCountry)}</p>}
                    <p>{en ? "Company ID" : "IČO"} {invite.registration}{invite.vat && <> · {en ? "VAT ID" : "DIČ"} {invite.vat}</>}</p>
                    <p>{invite.email}</p>
                  </address>
                  {invite.domain && <p className="text-sm">{en ? "Website domain" : "Doména webu"} <strong>{invite.domain}</strong></p>}
                  <label className="flex items-start gap-3 border-t pt-4 text-sm">
                    <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" name="terms" value={version} required />
                    <span>{en ? "I agree to the " : "Souhlasím s "}
                      <a className="underline underline-offset-2" href={mobilutTermsUrl(invite.language)} target="_blank" rel="noreferrer">
                        {en ? "Mobilut Terms of Service" : "obchodními podmínkami Mobilutu"}
                      </a>{" ("}
                      <a className="underline underline-offset-2" href={terms} target="_blank" rel="noreferrer">
                        {en ? "version for this invitation" : "znění pro tuto pozvánku"}
                      </a>{")."}
                    </span>
                  </label>
                  <Button type="submit">{en ? "Accept invitation and continue" : "Přijmout pozvánku a pokračovat"}</Button>
                </form>
              </div>}
            </div>
          </>}
        </section>
      </main>
    </div>
  </LanguageProvider>;
}
