"use client";

import { useEffect, useState, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import type { StaticImageData } from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/language-context";
import { ClientLaunchOffer, type LaunchOffer, type LaunchTier } from "@/components/webs/client-launch";
import { acceptClientInvitation } from "@/lib/actions/client-invitation";

type Launch = {
  state: string;
  amount: number;
  offers?: LaunchOffer[];
  plan: "standard" | "recovery";
  canSetPrice: boolean;
  canCheckout: boolean;
  canManage: boolean;
  canSetDomain?: boolean;
  domainAfterPayment?: boolean;
  taxExclusive?: boolean;
  test: boolean;
  adminPilot?: boolean;
  domain: string | null;
  dns: string | null;
  deadline: string | null;
  trialUntil: string | null;
};

type LaunchRequest = { op: string; domain?: string; plan?: string; tier?: LaunchTier; expectedAmount?: number };

async function request(endpoint: string, input: LaunchRequest, signal?: AbortSignal) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    signal,
  });
  if (res.status === 404 && input.op === "status") return null;
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data as { launch?: Launch; url?: string; adminUrl?: string; domain?: string; mode?: "zone" | "cname"; accessPending?: boolean };
}

export function MobilutLaunch({ base, invitationId, termsAccepted = false, initialPaymentReturn = false, statusOnly = false, websiteLive = false, client }: {
  base: string;
  invitationId?: string;
  termsAccepted?: boolean;
  initialPaymentReturn?: boolean;
  statusOnly?: boolean;
  websiteLive?: boolean;
  client?: { title: string; preview?: string; previewStill?: StaticImageData; terms: { version: string; href: string } };
}) {
  const endpoint = invitationId ? `/api/client-onboarding/${invitationId}` : `/api${base}/mobilut-launch`;
  const checkoutEnabled = !invitationId || termsAccepted;
  const [adminUrl, setAdminUrl] = useState<string>();
  const [accessPending, setAccessPending] = useState(false);
  const { language, t } = useLanguage();
  const [unavailable, setUnavailable] = useState(false);
  const [launch, setLaunch] = useState<Launch>();
  const [tier, setTier] = useState<LaunchTier>("self");
  const [domain, setDomain] = useState("");
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<{ domain: string; mode: "zone" | "cname" }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paymentReturn, setPaymentReturn] = useState(initialPaymentReturn);
  const [paymentWaitElapsed, setPaymentWaitElapsed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setUnavailable(false);
    setAdminUrl(undefined);
    setAccessPending(false);
    setLaunch(undefined);
    setOpen(false);
    setChecked(undefined);
    setError("");
    setPaymentReturn(initialPaymentReturn || new URLSearchParams(window.location.search).get("payment") === "return");
    void request(endpoint, { op: "status" }, controller.signal).then(result => {
      if (!controller.signal.aborted) {
        setAdminUrl(result?.adminUrl);
        setAccessPending(Boolean(result?.accessPending));
        setUnavailable(!result?.launch);
        setLaunch(result?.launch);
        setDomain(result?.launch?.domain ?? "");
      }
    }).catch(() => {
      if (controller.signal.aborted) return;
      if (invitationId) setUnavailable(true);
      else setError("load_failed");
    });
    return () => controller.abort();
  }, [endpoint, invitationId, termsAccepted, initialPaymentReturn]);

  const verifyingPayment = !adminUrl && checkoutEnabled && paymentReturn && (!launch || launch.state === "checkout");
  const pending = !adminUrl && (accessPending || Boolean(invitationId && unavailable) ||
    (checkoutEnabled && (launch?.state === "paid" || launch?.state === "dns" || verifyingPayment)));
  useEffect(() => {
    if (adminUrl) window.location.replace(adminUrl);
  }, [adminUrl]);

  useEffect(() => {
    if (!verifyingPayment) return;
    setPaymentWaitElapsed(false);
    const timeout = window.setTimeout(() => setPaymentWaitElapsed(true), 60_000);
    return () => window.clearTimeout(timeout);
  }, [verifyingPayment]);
  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let checking = false;

    async function refreshStatus() {
      if (checking || document.hidden || controller.signal.aborted) return;
      checking = true;
      try {
        const result = await request(endpoint, { op: "status" }, controller.signal);
        if (controller.signal.aborted) return;
        if (result?.adminUrl) setAdminUrl(result.adminUrl);
        setAccessPending(Boolean(result?.accessPending));
        if (result?.launch) {
          setLaunch(result.launch);
          if (unavailable) {
            setDomain(result.launch.domain ?? "");
            setUnavailable(false);
          }
        }
      } catch {
        // The next check can recover from a temporary failure.
      } finally {
        checking = false;
      }
    }

    const interval = window.setInterval(() => void refreshStatus(), 5000);
    const onVisibilityChange = () => void refreshStatus();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [endpoint, pending, unavailable]);

  async function submit(input: LaunchRequest, consent?: FormData) {
    setBusy(true);
    setError("");
    try {
      if (invitationId && consent) await acceptClientInvitation(invitationId, consent);
      const result = await request(endpoint, input);
      if (result?.launch) setLaunch(result.launch);
      if (result?.domain && result.mode) setChecked({ domain: result.domain, mode: result.mode });
      if (result?.url) window.location.assign(result.url);
    } catch (err) {
      const code = (err as Error).message;
      if (code === "payment_processing") setPaymentReturn(true);
      if (["price_changed", "domain_changed", "refresh_required"].includes(code)) {
        setChecked(undefined);
        const fresh = await request(endpoint, { op: "status" }).catch(() => null);
        if (fresh?.launch) {
          setLaunch(fresh.launch);
          setDomain(fresh.launch.domain ?? domain);
        }
      }
      setError(code);
    } finally {
      setBusy(false);
    }
  }

  function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const op = checked || launch?.state === "checkout" || launch?.adminPilot ? "checkout" : "domain";
    void submit({ op, domain, plan: op === "checkout" ? launch?.plan : undefined });
  }

  const errors: Record<string, string> = {
    terms_required: t("Před platbou potvrďte souhlas s podmínkami.", "Agree to the terms before continuing to payment."),
    domain_unavailable: t("Tato doména už je přiřazená jinému webu.", "That domain is assigned to another website."),
    invalid_domain: t("Zadejte doménu ve tvaru firma.cz.", "Enter a domain such as example.com."),
    price_changed: t("Cena se změnila. Zkontrolujte aktuální cenu před platbou.", "The price changed. Review the current price before paying."),
    domain_changed: t("U rozpracované platby už je jiná doména. Zkontrolujte ji v přehledu.", "An existing checkout uses a different domain. Review it in the overview."),
    payment_processing: t("Stripe platbu ještě vyřizuje. Stránka stav průběžně ověřuje.", "Stripe is processing the payment. This page checks its status automatically."),
    checkout_needs_review: t("Předchozí pokus o platbu musí ověřit správce Mobilutu.", "Mobilut needs to verify the previous payment attempt."),
  };
  const errorMessage = errors[error] ?? t("Akci se nepodařilo dokončit. Zkuste obnovit přehled.", "The action failed. Refresh the overview and try again.");
  if (adminUrl) return <Button asChild><a href={adminUrl}>{t("Otevřít stav webu", "Open website status")}</a></Button>;
  if (accessPending) return <section className="cms-panel space-y-2 p-5" role="status">
    <h2 className="text-lg font-semibold">{t("Platba potvrzena", "Payment confirmed")}</h2>
    <p className="text-sm text-muted-foreground">{t("Připravujeme přístup do administrace.", "We’re preparing access to the admin.")}</p>
  </section>;
  if (verifyingPayment) return <section className="cms-panel px-5 py-10 text-center sm:py-14" aria-labelledby="payment-verification-title">
    {!paymentWaitElapsed && <LoaderCircle aria-hidden className="mx-auto mb-6 size-24 text-brand-text motion-safe:animate-spin sm:size-28" />}
    <div role="status" aria-atomic="true">
      <h2 id="payment-verification-title" className="text-2xl font-semibold">
        {paymentWaitElapsed ? t("Platbu ještě ověřujeme", "We’re still verifying your payment") : t("Ověřujeme platbu", "Verifying your payment")}
      </h2>
      <p className="mx-auto mt-3 max-w-lg text-sm text-muted-foreground">
        {paymentWaitElapsed
          ? t("Trvá to déle než obvykle. Nechceme vás zdržovat, takže tuto stránku můžete zavřít. Jakmile bude připravený další krok, pošleme vám e-mail s odkazem a dalším postupem.",
              "This is taking longer than usual. You can close this page. Once the next step is ready, we’ll email you a link and instructions.")
          : t("Čekáme na potvrzení platby. Jakmile dorazí, zobrazíme další krok.", "We’re waiting for payment confirmation. The next step will appear here as soon as it arrives.")}
      </p>
    </div>
  </section>;
  const launchInProgress = launch?.state === "paid" || launch?.state === "dns";
  if (statusOnly && (launch?.state === "active" || (websiteLive && !launchInProgress))) {
    return <section className="cms-panel space-y-1 p-5 sm:p-6" aria-labelledby="website-live-title">
      <h2 id="website-live-title" className="text-lg font-semibold">{t("Web běží", "Website is live")}</h2>
      <p className="text-sm text-muted-foreground">{t(
        "DNS je nastavené a web odpovídá přes HTTPS. Administrace je k dispozici.",
        "DNS is configured and the website responds over HTTPS. The admin is available.",
      )}</p>
    </section>;
  }
  if (statusOnly && !launchInProgress) return null;
  if (invitationId && unavailable) return <section className="cms-panel space-y-2 p-5" role="status">
    <h2 className="text-lg font-semibold">{t("Připravujeme spuštění webu", "Preparing your website launch")}</h2>
    <p className="text-sm text-muted-foreground">{t(
      "Jakmile bude vše připravené, můžete tady pokračovat k objednávce.",
      "Once everything is ready, you can continue with your order here.",
    )}</p>
  </section>;
  if (!launch) return error ? <p role="status" className="text-sm text-muted-foreground">{errorMessage}</p>
    : invitationId ? <p role="status" className="cms-panel p-5 text-sm text-muted-foreground">{t("Načítáme údaje ke spuštění webu…", "Loading website launch details…")}</p> : null;

  if (client && launch.canCheckout && launch.domainAfterPayment) {
    const amount = Math.round(launch.amount * 100);
    const offers: LaunchOffer[] = launch.offers?.length ? launch.offers : [{ tier: "self", amount, baseAmount: amount }];
    const selected = offers.find(offer => offer.tier === tier) ?? offers[0];
    return <ClientLaunchOffer title={client.title} preview={client.preview} previewStill={client.previewStill}
      offers={offers} tier={selected.tier} onTierChange={setTier}>
      <form className="mt-2 grid gap-3" onSubmit={event => {
        event.preventDefault();
        void submit({ op: "checkout", plan: launch.plan, tier: selected.tier, expectedAmount: selected.amount },
          termsAccepted ? undefined : new FormData(event.currentTarget));
      }}>
        {launch.taxExclusive && <p className="text-sm">{t("Cena bez DPH. První platbu uhradíte při objednání.", "Price excluding VAT. The first payment is due at checkout.")}</p>}
        {launch.test && <p className="text-sm">{t("Testovací platby", "Test payments")}</p>}
        <Button type="submit" disabled={busy}>
          {busy ? t("Otevíráme Stripe…", "Opening Stripe…") : t("Pokračovat k platbě", "Continue to payment")}
        </Button>
        {!termsAccepted && <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="terms" value={client.terms.version} defaultChecked required className="mt-0.5 size-4 shrink-0" />
          <span>{t("Souhlasím s ", "I agree to the ")}
            <a className="underline underline-offset-2" href={client.terms.href} target="_blank" rel="noreferrer">
              {t("obchodními podmínkami", "the terms of service")}
            </a>{" "}{t("a", "and")}{" "}
            <a className="underline underline-offset-2" href="https://mobilut.com/ochrana-osobnich-udaju/" target="_blank" rel="noreferrer">
              {t("zpracováním údajů", "the privacy policy")}
            </a>.
          </span>
        </label>}
        {error && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
      </form>
    </ClientLaunchOffer>;
  }

  const labels: Record<string, string> = {
    active: t("Web běží", "Website is live"),
    past_due: t("Platba za obnovu neprošla", "Your renewal payment failed"),
    paused: t("Web je pozastavený", "Website suspended"),
    suspending: t("Pozastavujeme provoz webu", "Suspending website"),
    ended: t("Předplatné skončilo", "Subscription ended"),
    dns: t("Platba potvrzena", "Payment confirmed"),
    paid: t("Platba potvrzena", "Payment confirmed"),
    checkout: paymentReturn ? t("Ověřujeme platbu", "Verifying payment") : t("Čekáme na platbu", "Waiting for payment"),
    preparing: t("Předáváme náhled", "Getting your preview ready"),
    pilot_paid: t("Testovací platba potvrzena", "Test payment confirmed"),
  };
  const formatInstant = (value: string) => new Date(value).toLocaleString(language === "en" ? "en-GB" : "cs-CZ", { timeZone: "Europe/Prague" });

  return <section className="cms-panel space-y-4 p-5 sm:p-6" aria-labelledby="mobilut-launch-title">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <h2 id="mobilut-launch-title" className="text-lg font-semibold">{labels[launch.state] ?? t("Připraveno ke spuštění?", "Ready to launch?")}</h2>
        {launch.state === "dns" && <h3 className="text-sm font-semibold">{t("Čekáme na DNS", "Waiting for DNS")}</h3>}
        {launch.state === "paid" && <p className="text-sm text-muted-foreground">{t("Připravujeme spuštění webu.", "We’re preparing your website for launch.")}</p>}
        <p className="text-sm text-muted-foreground">
          {launch.canCheckout || launch.canSetPrice
            ? launch.taxExclusive
              ? t(`${launch.amount} Kč měsíčně bez DPH · První platbu uhradíte při objednání.`, `CZK ${launch.amount} per month excluding VAT · First payment at checkout.`)
              : t(`${launch.amount} Kč měsíčně · První platbu uhradíte při objednání.`, `CZK ${launch.amount} per month · First payment at checkout.`)
            : launch.domain}
        </p>
        {launch.test && <p className="text-sm text-muted-foreground">{launch.adminPilot
          ? t("Pilot v administraci · Bez skutečné platby a změny domény", "Admin pilot · No real payment or domain changes")
          : t("Testovací platby", "Test payments")}</p>}
        {launch.trialUntil && <p className="text-sm text-muted-foreground">
          {Date.parse(launch.trialUntil) > Date.now()
            ? t(`Zkouška do ${formatInstant(launch.trialUntil)}`, `Trial ends ${formatInstant(launch.trialUntil)}`)
            : t("Zkušební doba skončila.", "The trial has ended.")}
        </p>}
        {launch.deadline && <p className="text-sm">{t("Pozastavení", "Suspension")} {formatInstant(launch.deadline)}</p>}
      </div>
      {!statusOnly && checkoutEnabled && launch.canCheckout && !open &&
        <Button className="w-full sm:w-auto" disabled={busy} onClick={() => {
          if (launch.domainAfterPayment) void submit({ op: "checkout", plan: launch.plan });
          else setOpen(true);
        }}>{launch.domainAfterPayment || launch.state === "checkout"
          ? busy ? t("Otevíráme Stripe…", "Opening Stripe…") : t("Pokračovat k platbě", "Continue to payment")
          : t("Spustit web", "Launch website")}</Button>}
      {!statusOnly && !invitationId && launch.canManage && <Button variant="outline" className="w-full sm:w-auto" disabled={busy} onClick={() => void submit({ op: "portal" })}>{t("Spravovat předplatné", "Manage subscription")}</Button>}
    </div>
    {statusOnly && launch.canSetDomain && <form className="max-w-xl space-y-3" onSubmit={event => {
      event.preventDefault();
      void submit({ op: "domain", domain });
    }}>
      <label className="block space-y-1.5 text-sm font-medium">
        <span>{t("Doména webu", "Website domain")}</span>
        <Input required value={domain} onChange={event => setDomain(event.target.value)} autoCapitalize="none" spellCheck={false} inputMode="url" maxLength={253} placeholder={t("firma.cz", "example.com")} disabled={busy} />
      </label>
      <Button className="w-full sm:w-auto" type="submit" disabled={busy}>{t("Uložit doménu", "Save domain")}</Button>
    </form>}
    {!statusOnly && checkoutEnabled && launch.canCheckout && open && <form className="max-w-xl space-y-3" onSubmit={checkout}>
      {!launch.adminPilot && <div className="space-y-1.5">
        <label htmlFor="mobilut-domain" className="text-sm font-medium">{t("Doména webu", "Website domain")}</label>
        <Input autoFocus id="mobilut-domain" required value={domain} onChange={event => { setDomain(event.target.value); setChecked(undefined); }} autoCapitalize="none" spellCheck={false} inputMode="url" maxLength={253} placeholder={t("firma.cz", "example.com")} disabled={busy || launch.state === "checkout"}/>
      </div>}
      {checked && <p className="text-sm text-muted-foreground" role="status">
        {checked.mode === "zone"
          ? t(`Pro ${checked.domain} může být potřeba přepnout nameservery. Pokud na doméně už běží web, přepnutí s vámi domluvíme.`, `Connecting ${checked.domain} may require updating its nameservers. If a website already uses the domain, we’ll coordinate the switch with you.`)
          : t(`Pro ${checked.domain} dostanete po platbě záznam CNAME pro ostrý web.`, `After payment, you’ll get the CNAME record to connect ${checked.domain} to the live site.`)}
      </p>}
      <Button className="w-full sm:w-auto" type="submit" disabled={busy}>
        {launch.adminPilot ? busy ? t("Otevíráme Stripe…", "Opening Stripe…") : t("Otevřít testovací platbu", "Open test payment")
          : checked || launch.state === "checkout"
          ? busy ? t("Otevíráme Stripe…", "Opening Stripe…") : t("Zaplatit a spustit", "Pay and launch")
          : busy ? t("Kontrolujeme doménu…", "Checking domain…") : t("Pokračovat k platbě", "Continue to payment")}
      </Button>
    </form>}
    {(pending || launch.dns) && <div className="space-y-2">
      {launch.dns && <p className="whitespace-pre-wrap break-words text-sm">{launch.dns}</p>}
      <Button variant="outline" type="button" disabled={busy} onClick={() => void submit({ op: "status" })}>{t("Obnovit stav", "Refresh status")}</Button>
    </div>}
    {!statusOnly && launch.canSetPrice && <Button variant="outline" disabled={busy} onClick={() => void submit({ op: "price", plan: launch.plan === "standard" ? "recovery" : "standard" })}>
      {launch.plan === "standard" ? t("Přidělit cenu 299 Kč", "Assign CZK 299 price") : t("Vrátit cenu 399 Kč", "Restore CZK 399 price")}
    </Button>}
    {error && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
  </section>;
}
