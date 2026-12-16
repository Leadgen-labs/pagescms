import Link from "next/link";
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
  return <main lang={invite.language} className="mx-auto max-w-xl space-y-5 px-4 py-10 wrap-anywhere">
    <h1 className="text-2xl font-semibold">{en ? "Your website" : "Převzetí webu"} · {invite.site}</h1>
    {invite.acceptedAt ? <>
      <p>{en ? "You accepted the terms. You can now manage your website." : "Obchodní podmínky jste přijali. Nyní můžete spravovat web."}</p>
      <MobilutLaunch base={base} onboarding />
      <Button asChild><Link href={publicProjectPath(base)}>{en ? "Open the admin" : "Otevřít administraci"}</Link></Button>
    </> : <form action={acceptClientInvitation.bind(null, id)} className="grid gap-5">
      <section className="cms-panel space-y-2 p-5">
        <h2 className="font-semibold">{en ? "Review company details" : "Zkontrolujte firemní údaje"}</h2>
        <p>{invite.company}<br />{invite.address}</p>
        <p>{en ? "Company ID" : "IČO"} {invite.registration}{invite.vat && <> · {en ? "VAT ID" : "DIČ"} {invite.vat}</>}</p>
        <p>{invite.email}</p>
        <p className="text-sm text-muted-foreground">{en ? "If anything is incorrect, contact Mobilut before continuing." : "Pokud údaje nesouhlasí, požádejte před pokračováním tým Mobilutu o opravu."}</p>
      </section>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 size-4 shrink-0" name="terms" value={version} required />
        <span>{en ? "I agree to the " : "Souhlasím s "}<a className="underline" href={terms} target="_blank" rel="noreferrer">{en ? "Mobilut Terms of Service" : "obchodními podmínkami Mobilutu"}</a>.</span>
      </label>
      <Button type="submit">{en ? "Accept invitation and continue" : "Přijmout pozvánku a pokračovat"}</Button>
    </form>}
  </main>;
}
