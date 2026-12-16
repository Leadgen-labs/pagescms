"use client";

import { useEffect, useState } from "react";
import { Eye, LockKeyhole } from "lucide-react";
import { CmsChrome } from "@/components/cms-chrome";
import { OtpVerificationForm } from "@/components/otp-verification-form";
import { Button } from "@/components/ui/button";
import type { LaunchTier } from "@/components/webs/client-launch";
import { MobilutLaunch, type Launch } from "@/components/webs/mobilut-launch";
import { SiteOverviewHeader } from "@/components/webs/site-overview-header";

type Step = "prepare" | "invitation" | "verifyEmail" | "tariff" | "preview" | "payment"
  | "verifyPayment" | "dns" | "live" | "renewal";

const domain = "kavarna.example";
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
  state: "ready", offers, amount: 319.2, totalWithVat: 386.23, plan: "standard",
  canSetPrice: false, canCheckout: true, canManage: false, taxExclusive: true,
  test: false, adminPilot: false, domain, dns: null, deadline: null, trialUntil: null,
};
const paidLaunch: Launch = {
  ...launch, canCheckout: false,
  dnsSetup: { type: "NS", host: domain, values: ["ns1.example.net", "ns2.example.net"] },
};
const currency = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK" });
const ignoreCheckout = () => {};

export function OnboardingDemo({ site, email, invitation, termsVersion, initialStep }: {
  site: string;
  email: string;
  invitation: string;
  termsVersion: string;
  initialStep: Step;
}) {
  const [step, setStep] = useState(initialStep);
  const [otp, setOtp] = useState("");
  const [tier, setTier] = useState<LaunchTier>("self");
  const [renewed, setRenewed] = useState(false);
  const offer = offers.find(value => value.tier === tier)!;
  const vat = Math.round(offer.amount * 21 / 100);
  const isStatus = step === "dns" || step === "live" || step === "renewal";
  const section = isStatus ? "Stav webu" : "Spuštění webu";
  const simulation = { launch, onCheckout: (selected: LaunchTier) => {
    setTier(selected);
    setStep("payment");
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
        <SiteOverviewHeader title={step === "verifyPayment" ? section : site}>
          {step === "tariff" && <Button variant="outline" onClick={() => setStep("preview")}><Eye aria-hidden />Otevřít náhled webu</Button>}
        </SiteOverviewHeader>
        {step === "prepare" && <section className="cms-panel grid max-w-xl gap-4 p-5">
          <h2 className="text-lg font-semibold">Pozvat klienta</h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">E-mail klienta</dt><dd>{email}</dd></div>
            <div><dt className="text-muted-foreground">Doména webu</dt><dd>{domain}</dd></div>
            <div><dt className="text-muted-foreground">Fakturační země</dt><dd>Česko</dd></div>
            <div><dt className="text-muted-foreground">Cena za samostatné úpravy</dt><dd>Sleva 20 % · 319,20 Kč bez DPH</dd></div>
          </dl>
          <Button className="justify-self-start" onClick={() => setStep("invitation")}>Vytvořit ukázkovou pozvánku</Button>
        </section>}
        {step === "invitation" && <section className="cms-panel grid gap-3 p-4">
          <h2 className="text-lg font-semibold">Mobilut · Převzetí webu {site}</h2>
          <iframe title="E-mailová pozvánka" srcDoc={invitation} className="w-full rounded-lg border"
            style={{ height: 525 }} sandbox="allow-same-origin"
            onLoad={event => {
              const link = event.currentTarget.contentDocument?.querySelector<HTMLAnchorElement>("a[href]");
              if (link) link.onclick = click => { click.preventDefault(); setStep("verifyEmail"); };
            }} />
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
        {step === "preview" && <section className="cms-panel grid gap-3 p-5">
          <h2 className="text-lg font-semibold">Náhled webu</h2>
          <p>{site} · Výběrová káva a domácí koláče.</p>
          <Button variant="outline" className="justify-self-start" onClick={() => setStep("tariff")}>Zpět k tarifu</Button>
        </section>}
        {step === "tariff" && <>
          <p className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
            <LockKeyhole className="size-4 shrink-0" aria-hidden />Administrace se odemkne po potvrzení platby.
          </p>
          <section className="cms-panel mb-4 space-y-2 p-5" aria-labelledby="invitation-dns-title">
            <h2 id="invitation-dns-title" className="text-lg font-semibold">Nastavení DNS</h2>
            <p className="break-all text-sm font-medium">{domain}</p>
            <p className="text-sm text-muted-foreground">Po platbě uvidíte v administraci konkrétní DNS záznamy a kdy je nastavit.</p>
          </section>
          <MobilutLaunch base="" invitationId="ukazka" termsAccepted simulation={simulation} />
        </>}
        {step === "payment" && <form className="cms-panel grid max-w-xl gap-4 p-5" onSubmit={event => {
          event.preventDefault();
          setStep("verifyPayment");
        }}>
          <h2 className="text-lg font-semibold">Simulace platby přes Stripe</h2>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
            <dt>{planNames[tier]}</dt><dd>{currency.format(offer.amount / 100)}</dd>
            <dt>DPH (21 %)</dt><dd>{currency.format(vat / 100)}</dd>
            <dt className="font-semibold">Celkem měsíčně včetně DPH</dt><dd className="font-semibold">{currency.format((offer.amount + vat) / 100)}</dd>
          </dl>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" required className="mt-1 accent-primary" />
            <span>Souhlasím s <a className="underline" href={`/terms/${termsVersion}-cs.html`} target="_blank" rel="noreferrer">obchodními podmínkami Mobilutu</a>.</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">Nasimulovat úspěšnou platbu</Button>
            <Button type="button" variant="outline" onClick={() => setStep("tariff")}>Zpět k tarifu</Button>
          </div>
        </form>}
        {step === "verifyPayment" && <MobilutLaunch base="" invitationId="ukazka" termsAccepted initialPaymentReturn
          simulation={{ launch: { ...launch, state: "checkout" }, onCheckout: ignoreCheckout }} />}
        {isStatus && <>
          <MobilutLaunch base="" statusOnly simulation={{
            launch: { ...paidLaunch, state: step === "dns" ? "dns" : "active" }, onCheckout: ignoreCheckout,
          }} />
          <section className="cms-panel mt-4 space-y-3 p-5">
            {step === "dns" && <>
              <p className="text-sm">Ukázkové předplatné je aktivní. První faktura je označená jako zaplacená a administrace je odemčená.</p>
              <Button onClick={() => setStep("live")}>Nasimulovat ověření DNS a HTTPS</Button>
            </>}
            {step === "live" && <Button onClick={() => setStep("renewal")}>Přejít na příští měsíc</Button>}
            {step === "renewal" && <>
              <h2 className="text-lg font-semibold">Měsíční obnovení</h2>
              <p className="text-sm">{planNames[tier]} · {currency.format((offer.amount + vat) / 100)} včetně DPH</p>
              {renewed ? <p role="status" className="text-sm">Další faktura byla v simulaci automaticky uhrazena.</p>
                : <Button onClick={() => setRenewed(true)}>Nasimulovat automatickou platbu</Button>}
            </>}
          </section>
        </>}
      </section>
    </main>
  </div>;
}
