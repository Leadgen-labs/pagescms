"use client";

import { useEffect, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { CmsChrome } from "@/components/cms-chrome";
import { OtpVerificationForm } from "@/components/otp-verification-form";
import { Button } from "@/components/ui/button";
import type { LaunchTier } from "@/components/webs/client-launch";
import { ClientLaunchDns, type ClientDnsGuide } from "@/components/webs/client-launch-dns";
import { MobilutLaunch, type Launch } from "@/components/webs/mobilut-launch";
import { OnboardingWebsitePreview } from "@/components/webs/onboarding-website-preview";
import { SiteOverviewHeader } from "@/components/webs/site-overview-header";

type Step = "prepare" | "invitation" | "verifyEmail" | "tariff"
  | "verifyPayment" | "dns" | "live" | "renewal";

const domain = "chata-roudny.example.cz";
const planNames: Record<LaunchTier, string> = {
  self: "Samostatné úpravy",
  portfolio: "Portfolio",
  managed: "Plná správa",
};
const offers = [
  { tier: "self", amount: 31920, baseAmount: 39900 },
  { tier: "portfolio", amount: 59900, baseAmount: 59900 },
  { tier: "managed", amount: 99900, baseAmount: 99900 },
] satisfies NonNullable<Launch["offers"]>;
const launch: Launch = {
  state: "ready", offers, amount: 319.2, plan: "standard",
  canSetPrice: false, canCheckout: true, canManage: false, taxExclusive: true,
  test: false, adminPilot: false, domain, dns: null, deadline: null, trialUntil: null,
};
const dnsGuide: ClientDnsGuide = {
  registrar: "VEDOS / WEDOS",
  adminUrl: "https://client.wedos.com/",
  guideUrl: "https://kb.vedos.cz/domeny/dns-servery/",
  screenshotUrl: "https://kb.vedos.cz/wp-content/uploads/2025/03/Dom-NSSET-obr2N2-6923815.png",
  steps: [
    "Otevřete Domény, vyberte svou doménu a zvolte Změna DNS serverů.",
    "Pro doménu .cz vytvořte a nastavte nový NSSET s oběma servery. Pokud vám správce předal existující identifikátor NSSETu, můžete použít ten.",
    "Odešlete změnu.",
  ],
  comparison: [
    { record: "CNAME www", before: "puvodni-web.example.net", after: "novy-web.example.net", reason: "Směrování na nový web." },
    { record: "AAAA @", before: "2001:db8::10", after: null, reason: "Adresa patřila původnímu webhostingu." },
    { record: "CNAME obchod", before: "eshop.example.net", after: "eshop.example.net", reason: "Subdoména e-shopu zůstává u původní služby." },
    { record: "MX @", before: "10 mx.example.net", after: "10 mx.example.net", reason: "Příjem pošty zůstává u současného poskytovatele." },
    { record: "TXT @", before: "v=spf1 include:_spf.example.net ~all", after: "v=spf1 include:_spf.example.net ~all", reason: "Stávající pravidla pro odesílání pošty." },
  ],
};
const currency = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK" });
const ignoreCheckout = () => {};

export function OnboardingDemo({ site, email, invitation, initialStep }: {
  site: string;
  email: string;
  invitation: string;
  initialStep: Step;
}) {
  const [step, setStep] = useState(initialStep);
  const [otp, setOtp] = useState("");
  const [tier, setTier] = useState<LaunchTier>("self");
  const [renewed, setRenewed] = useState(false);
  const offer = offers.find(value => value.tier === tier)!;
  const isStatus = step === "dns" || step === "live" || step === "renewal";
  const section = isStatus ? "Stav webu" : "Spuštění webu";
  const simulation = { launch, onCheckout: (selected: LaunchTier) => {
    setTier(selected);
    setStep("verifyPayment");
  } };

  useEffect(() => {
    if (step !== "verifyPayment") return;
    const timer = window.setTimeout(() => setStep("dns"), 1500);
    return () => window.clearTimeout(timer);
  }, [step]);

  function restart() {
    setOtp("");
    setRenewed(false);
    setTier("self");
    setStep("prepare");
  }

  return <div lang="cs" className="min-h-screen">
    <CmsChrome context={<span className="truncate">{site}</span>} section={section} />
    <main className="cms-page mx-auto w-full max-w-6xl">
      <section className="cms-site-overview">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>Simulace klientské cesty · Ukázková data</span>
          <Button type="button" size="sm" variant="ghost" onClick={restart}>Začít znovu</Button>
        </div>
        <SiteOverviewHeader title={step === "verifyPayment" ? section : site} />
        {step === "prepare" && <section className="cms-panel grid max-w-xl gap-4 p-5">
          <h2 className="text-lg font-semibold">Pozvat klienta</h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">E-mail klienta</dt><dd>{email}</dd></div>
            <div><dt className="text-muted-foreground">Doména webu</dt><dd>{domain}</dd></div>
            <div><dt className="text-muted-foreground">Fakturační země</dt><dd>Česko</dd></div>
            <div><dt className="text-muted-foreground">Cena za samostatné úpravy</dt><dd>Sleva 20 % · 319,20 Kč měsíčně</dd></div>
          </dl>
          <Button className="justify-self-start" onClick={() => setStep("invitation")}>Vytvořit ukázkovou pozvánku</Button>
        </section>}
        {step === "invitation" && <section className="cms-panel grid gap-3 p-4">
          <h2 className="text-lg font-semibold">Mobilut · Převzetí webu {site}</h2>
          <iframe title="E-mailová pozvánka" srcDoc={invitation} className="w-full rounded-lg border"
            style={{ height: 525 }} sandbox="allow-top-navigation-by-user-activation" />
        </section>}
        {step === "verifyEmail" && <section className="cms-panel mx-auto max-w-md space-y-4 p-5">
          <p className="text-center text-sm">Ukázkový kód <strong>123456</strong></p>
          <OtpVerificationForm busy={false} emailLabel={email} otp={otp} pending={false} onChange={setOtp}
            resendDisabled onResend={() => {}} onSubmit={event => {
              event.preventDefault();
              if (otp === "123456") setStep("tariff");
            }} />
          {otp.length === 6 && otp !== "123456" && <p role="alert" className="text-sm text-destructive">Použijte ukázkový kód 123456.</p>}
        </section>}
        {step === "tariff" && <>
          <OnboardingWebsitePreview href="https://site-chata-roudny.crimson-bonus-69e4.workers.dev/">
            {/* eslint-disable-next-line @next/next/no-img-element -- Approved prototype screenshot. */}
            <img className="block h-auto w-full" width={1200} height={536}
              src="/images/onboarding-demo/hero.webp" alt={`Úvodní sekce webu ${site}`} />
          </OnboardingWebsitePreview>
          <p className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
            <LockKeyhole className="size-4 shrink-0" aria-hidden />Administrace se odemkne po potvrzení platby.
          </p>
          <MobilutLaunch base="" invitationId="ukazka" termsAccepted simulation={simulation} />
        </>}
        {step === "verifyPayment" && <MobilutLaunch base="" invitationId="ukazka" termsAccepted initialPaymentReturn
          simulation={{ launch: { ...launch, state: "checkout" }, onCheckout: ignoreCheckout }} />}
        {step === "dns" && <ClientLaunchDns domain={domain}
          records={{ type: "NS", host: domain, values: ["ns1.example.net", "ns2.example.net"] }}
          instructions={null} guide={dnsGuide}>
          <Button onClick={() => setStep("live")}>Nasimulovat ověření DNS a HTTPS</Button>
        </ClientLaunchDns>}
        {(step === "live" || step === "renewal") && <>
          <MobilutLaunch base="" statusOnly simulation={{
            launch: { ...launch, canCheckout: false, state: "active" }, onCheckout: ignoreCheckout,
          }} />
          <section className="cms-panel mt-4 space-y-3 p-5">
            {step === "live" && <Button onClick={() => setStep("renewal")}>Přejít na příští měsíc</Button>}
            {step === "renewal" && <>
              <h2 className="text-lg font-semibold">Měsíční obnovení</h2>
              <p className="text-sm">{planNames[tier]} · {currency.format(offer.amount / 100)} měsíčně</p>
              {renewed ? <p role="status" className="text-sm">Další faktura byla v simulaci automaticky uhrazena.</p>
                : <Button onClick={() => setRenewed(true)}>Nasimulovat automatickou platbu</Button>}
            </>}
          </section>
        </>}
      </section>
    </main>
  </div>;
}
