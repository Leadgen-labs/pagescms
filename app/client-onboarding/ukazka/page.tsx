import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { render } from "@react-email/render";
import { InviteEmailTemplate } from "@/components/email/invite";
import { OnboardingDemo } from "@/components/webs/onboarding-demo";
import { hasAdminAccess } from "@/lib/admin";
import { auth } from "@/lib/auth";
import { getBaseUrl } from "@/lib/base-url";
import { LanguageProvider } from "@/contexts/language-context";
import { TERMS_VERSION } from "@/lib/client-onboarding";

export const metadata = { title: "Ukázka spuštění webu", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: {
  searchParams: Promise<{ demo?: string; krok?: string }>;
}) {
  const { demo, krok } = await searchParams;
  if (demo !== "1") notFound();

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    const destination = "/client-onboarding/ukazka?demo=1" +
      (krok === "tarif" || krok === "overeni" || krok === "dns" ? "&krok=" + krok : "");
    redirect("/sign-in?redirect=" + encodeURIComponent(destination));
  }
  if (!session.user.emailVerified || !hasAdminAccess(session.user)) notFound();

  const site = "Chata Roudný";
  const email = "klient@example.test";
  const invitation = (await render(InviteEmailTemplate({
    email, repoName: site, client: true, language: "cs",
    inviteUrl: new URL("/client-onboarding/ukazka?demo=1&krok=overeni", getBaseUrl()).href,
  }))).replaceAll('target="_blank"', 'target="_top"');
  return <LanguageProvider initialLanguage="cs">
    <OnboardingDemo site={site} email={email} invitation={invitation} termsHref={`/terms/${TERMS_VERSION}-cs.html`}
      initialStep={krok === "tarif" ? "tariff" : krok === "overeni" ? "verifyEmail" : krok === "dns" ? "dns" : "prepare"} />
  </LanguageProvider>;
}
