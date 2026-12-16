import Link from "next/link";
import { LanguageProvider } from "@/contexts/language-context";
import { callWebsBot } from "@/lib/webs/bot";
import { websiteUrl } from "@/lib/webs/site-navigation";
import { Button } from "@/components/ui/button";
import { MobilutLaunch } from "@/components/webs/mobilut-launch";
import { clientSession, TERMS_VERSION } from "@/lib/client-onboarding";
import { acceptClientInvitation } from "@/lib/actions/client-invitation";
import { publicProjectPath } from "@/lib/project-url";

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
  const links = overview?.status === 200 ? overview.data.site?.links : null;
  const preview = websiteUrl(links?.preview) ?? websiteUrl(links?.site);
  return <main lang={invite.language} className="mx-auto max-w-xl space-y-5 px-4 py-10 wrap-anywhere">
    <h1 className="text-2xl font-semibold">{en ? "Your website" : "Převzetí webu"} · {invite.site}</h1>
    {invite.activatedAt ? <>
      <p>{en ? "You can now manage your website." : "Nyní můžete spravovat web."}</p>
      <Button asChild><Link href={publicProjectPath(base)}>{en ? "Open the admin" : "Otevřít administraci"}</Link></Button>
    </> : <>
      <p className="text-sm text-muted-foreground">{en ? "The admin unlocks after payment is confirmed." : "Administrace se odemkne po potvrzení platby."}</p>
      {preview && <Button asChild variant="outline"><a href={preview.href} target="_blank" rel="noreferrer">{en ? "Open website preview" : "Otevřít náhled webu"}</a></Button>}
      <LanguageProvider initialLanguage={en ? "en" : "cs"}>
        <MobilutLaunch base={base} invitationId={id} termsAccepted={Boolean(invite.acceptedAt)} />
      </LanguageProvider>
      {!invite.acceptedAt && <form action={acceptClientInvitation.bind(null, id)} className="grid gap-5">
        <section className="cms-panel space-y-2 p-5">
          <h2 className="font-semibold">{en ? "Review company details" : "Zkontrolujte firemní údaje"}</h2>
          <p>{invite.company}<br />{invite.address}</p>
          <p>{en ? "Company ID" : "IČO"} {invite.registration}{invite.vat && <> · {en ? "VAT ID" : "DIČ"} {invite.vat}</>}</p>
          <p>{invite.email}</p>
        </section>
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 size-4 shrink-0" name="terms" value={version} required />
          <span>{en ? "I agree to the " : "Souhlasím s "}<a className="underline" href={terms} target="_blank" rel="noreferrer">{en ? "Mobilut Terms of Service" : "obchodními podmínkami Mobilutu"}</a>.</span>
        </label>
        <Button type="submit">{en ? "Accept invitation and continue" : "Přijmout pozvánku a pokračovat"}</Button>
      </form>}
    </>}
  </main>;
}
