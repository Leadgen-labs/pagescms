"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ClientLaunchOffers, type BillingInterval, type LaunchOffer, type LaunchTier } from "@/components/webs/client-launch";
import { ClientLaunchDns, type ClientDnsRecords, type DnsRegistrar } from "@/components/webs/client-launch-dns";
import { PortfolioMembers } from "@/components/webs/portfolio-members";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/language-context";
import { publicProjectPath } from "@/lib/project-url";
import type { ManualDnsResult } from "@/lib/webs/launch-dns-check";
import styles from "./client-launch.module.css";

export type Launch = {
  offers?: LaunchOffer[];
  interval?: BillingInterval | null;
  state: string;
  amount: number;
  plan: "standard" | "recovery";
  canSetPrice: boolean;
  canCheckout: boolean;
  canManage: boolean;
  canManagePortfolio?: boolean;
  taxExclusive?: boolean;
  totalWithVat?: number;
  test: boolean;
  adminPilot?: boolean;
  domain: string | null;
  dns: string | null;
  dnsSetup?: ClientDnsRecords | null;
  dnsRegistrar?: DnsRegistrar | null;
  deadline: string | null;
  trialUntil: string | null;
};

type LaunchRequest = { op: string; domain?: string; plan?: string; paymentReturn?: boolean; tier?: LaunchTier; interval?: BillingInterval; expectedAmount?: number };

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
  return data as { launch?: Launch; url?: string; adminUrl?: string; domain?: string; mode?: "zone" | "cname"; accessPending?: boolean; dnsCheck?: ManualDnsResult };
}

export function MobilutLaunch({ base, invitationId, termsAccepted = false, initialPaymentReturn = false, statusOnly = false, websiteLive = false, simulation }: {
  base: string;
  invitationId?: string;
  termsAccepted?: boolean;
  initialPaymentReturn?: boolean;
  statusOnly?: boolean;
  websiteLive?: boolean;
  simulation?: { launch: Launch; onCheckout: (tier: LaunchTier) => void; onOpenAdmin?: () => void };
}) {
  const endpoint = invitationId ? `/api/client-onboarding/${invitationId}` : `/api${base}/mobilut-launch`;
  const checkoutEnabled = !invitationId || termsAccepted;
  const [adminUrl, setAdminUrl] = useState<string>();
  const [accessPending, setAccessPending] = useState(false);
  const { language, t } = useLanguage();
  const [unavailable, setUnavailable] = useState(false);
  const [loadedLaunch, setLaunch] = useState<Launch>();
  const [period, setPeriod] = useState<BillingInterval>("month");
  const [tier, setTier] = useState<LaunchTier>("self");
  const [termsChoice, setTermsChoice] = useState<boolean>();
  const termsConfirmed = termsChoice ?? termsAccepted;
  const [domain, setDomain] = useState("");
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<{ domain: string; mode: "zone" | "cname" }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dnsCheck, setDnsCheck] = useState<ManualDnsResult>();
  const [paymentReturn, setPaymentReturn] = useState(initialPaymentReturn);
  const [paymentWaitElapsed, setPaymentWaitElapsed] = useState(false);
  const launch = simulation?.launch ?? loadedLaunch;
  const simulated = Boolean(simulation);

  useEffect(() => {
    if (simulated) return;
    const controller = new AbortController();
    setUnavailable(false);
    setAdminUrl(undefined);
    setAccessPending(false);
    setLaunch(undefined);
    setOpen(false);
    setChecked(undefined);
    setError("");
    setDnsCheck(undefined);
    const returned = initialPaymentReturn || new URLSearchParams(window.location.search).get("payment") === "return";
    setPaymentReturn(returned);
    void request(endpoint, { op: "status", paymentReturn: returned }, controller.signal).then(result => {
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
  }, [endpoint, invitationId, termsAccepted, initialPaymentReturn, simulated]);

  const verifyingPayment = !adminUrl && checkoutEnabled && paymentReturn && (!launch || launch.state === "checkout");
  const pending = !adminUrl && (accessPending || Boolean(invitationId && unavailable) ||
    (checkoutEnabled && (launch?.state === "paid" || launch?.state === "dns" || verifyingPayment)));
  useEffect(() => {
    if (adminUrl) window.location.replace(adminUrl);
  }, [adminUrl]);

  useEffect(() => {
    if (!verifyingPayment) return;
    setPaymentWaitElapsed(false);
    const timeout = window.setTimeout(() => setPaymentWaitElapsed(true), 10_000);
    return () => window.clearTimeout(timeout);
  }, [verifyingPayment]);
  useEffect(() => {
    if (simulated || !pending) return;
    const controller = new AbortController();
    let checking = false;

    async function refreshStatus() {
      if (checking || document.hidden || controller.signal.aborted) return;
      checking = true;
      try {
        const result = await request(endpoint, { op: "status", paymentReturn }, controller.signal);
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

    const interval = window.setInterval(() => void refreshStatus(), verifyingPayment ? 2000 : 5000);
    const onVisibilityChange = () => void refreshStatus();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [endpoint, pending, unavailable, paymentReturn, verifyingPayment, simulated]);

  async function submit(input: LaunchRequest) {
    if (simulation) {
      if (input.op === "checkout" && input.tier) simulation.onCheckout(input.tier);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await request(endpoint, input);
      if (input.op === "check_dns") setDnsCheck(result?.dnsCheck);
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
    domain_unavailable: t("Tato doména už je přiřazená jinému webu.", "That domain is assigned to another website."),
    invalid_domain: t("Zadejte doménu ve tvaru firma.cz.", "Enter a domain such as example.com."),
    invalid_billing_details: t("V pozvánce chybí doména nebo fakturační země. Požádejte o doplnění pozvánky.", "The invitation is missing a domain or billing country. Ask for the invitation to be updated."),
    billing_tax_unavailable: t("Platba pro tuto fakturační zemi zatím není k dispozici.", "Payments are currently unavailable for this billing country."),
    price_changed: t("Cena se změnila. Zkontrolujte aktuální cenu před platbou.", "The price changed. Review the current price before paying."),
    domain_changed: t("U rozpracované platby už je jiná doména. Zkontrolujte ji v přehledu.", "An existing checkout uses a different domain. Review it in the overview."),
    payment_processing: t("Stripe platbu ještě vyřizuje. Stránka stav průběžně ověřuje.", "Stripe is processing the payment. This page checks its status automatically."),
    checkout_needs_review: t("Předchozí pokus o platbu musí ověřit správce Mobilutu.", "Mobilut needs to verify the previous payment attempt."),
  };
  const errorMessage = errors[error] ?? t("Akci se nepodařilo dokončit. Zkuste obnovit přehled.", "The action failed. Refresh the overview and try again.");
  if (adminUrl) return <p role="status" className="text-sm">{t("Otevíráme administraci webu…", "Opening the website admin…")}</p>;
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
          ? t("Potvrzení od Stripe se ještě zpracovává. Stav dál kontrolujeme automaticky.",
              "Stripe is still processing the confirmation. We’ll keep checking automatically.")
          : t("Čekáme na potvrzení platby. Jakmile dorazí, zobrazíme další krok.", "We’re waiting for payment confirmation. The next step will appear here as soon as it arrives.")}
      </p>
    </div>
  </section>;
  const launchInProgress = launch?.state === "paid" || launch?.state === "dns";
  if (statusOnly && (launch?.state === "active" || (websiteLive && !launch))) {
    return <section className={`cms-panel ${styles.livePanel}`} aria-labelledby="website-live-title">
      <span className={styles.liveIcon}><Check className="size-8" strokeWidth={2.75} aria-hidden /></span>
      <div className="min-w-0 flex-1 space-y-2">
        <h2 id="website-live-title" className="text-2xl font-semibold">{t("Web běží", "Website is live")}</h2>
        <p className="text-sm">{t(
          "DNS je nastavené a web odpovídá přes HTTPS. Administrace je odemčená.",
          "DNS is configured and the website responds over HTTPS. Your dashboard is unlocked.",
        )}</p>
        {simulation?.onOpenAdmin ? <Button type="button" className="mt-2" onClick={simulation.onOpenAdmin}>
          {t("Otevřít administraci", "Open the dashboard")}
        </Button> : base && <Button asChild className="mt-2">
          <Link href={publicProjectPath(base)}>{t("Otevřít administraci", "Open the dashboard")}</Link>
        </Button>}
        {launch?.canManagePortfolio && <PortfolioMembers endpoint={endpoint} />}
      </div>
    </section>;
  }
  if (statusOnly && launchInProgress) return <ClientLaunchDns key={launch.dnsSetup?.host ?? launch.domain}
    domain={launch.domain} records={launch.dnsSetup} instructions={launch.dns} registrar={launch.dnsRegistrar}>
    <div className="flex flex-wrap gap-2">
      <Button type="button" disabled={busy} onClick={() => void submit({ op: "check_dns" })}>
        {busy ? t("Kontrolujeme DNS…", "Checking DNS…") : t("Zkontrolovat DNS", "Check DNS")}
      </Button>
      {base && <Button asChild variant="outline">
        <Link href={publicProjectPath(base)}>{t("Otevřít administraci", "Open the dashboard")}</Link>
      </Button>}
    </div>
    {dnsCheck && <p role="status" className="text-sm text-muted-foreground">{dnsCheck === "matching"
      ? t("DNS odpovídá zadaným hodnotám. Čekáme na potvrzení dostupnosti přes HTTPS.", "DNS matches the expected values. We’re waiting for HTTPS verification.")
      : dnsCheck === "pending"
        ? t("Ve veřejném DNS zatím nevidíme všechny očekávané hodnoty.", "Public DNS does not show all the expected values yet.")
        : t("DNS se zatím nepodařilo ověřit. Zkuste to za chvíli.", "DNS could not be verified yet. Try again shortly.")}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
  </ClientLaunchDns>;
  if (statusOnly && (!launch || !["past_due", "paused", "suspending", "ended"].includes(launch.state))) return null;
  if (invitationId && unavailable) return <section className="cms-panel space-y-2 p-5" role="status">
    <h2 className="text-lg font-semibold">{t("Připravujeme spuštění webu", "Preparing your website launch")}</h2>
    <p className="text-sm text-muted-foreground">{t(
      "Jakmile bude vše připravené, můžete tady pokračovat k objednávce.",
      "Once everything is ready, you can continue with your order here.",
    )}</p>
  </section>;
  if (!launch) return error ? <p role="status" className="text-sm text-muted-foreground">{errorMessage}</p>
    : invitationId ? <p role="status" className="cms-panel p-5 text-sm text-muted-foreground">{t("Načítáme údaje ke spuštění webu…", "Loading website launch details…")}</p> : null;

  const interval = launch.interval ?? period;
  const offers = (launch.offers ?? []).map(option => interval === "year" && !launch.interval
    ? { ...option, amount: option.amount * 12, baseAmount: option.baseAmount * 12 }
    : option);
  const offer = offers.find(option => option.tier === tier) ?? offers[0];
  if (!statusOnly && invitationId && termsAccepted && launch.canCheckout && launch.domain && offer) {
    return <ClientLaunchOffers offers={offers} interval={interval}
      onIntervalChange={launch.interval === null ? setPeriod : undefined}
      available={!busy} tier={offer.tier} onTierChange={setTier}
      termsConfirmed={termsConfirmed} onTermsChange={setTermsChoice}>
      <Button className="w-full enabled:cursor-pointer" disabled={busy || !termsConfirmed} onClick={() => void submit({
        op: "checkout", plan: launch.plan, tier: offer.tier, interval, expectedAmount: offer.amount,
      })}>
        {busy ? t("Otevíráme Stripe…", "Opening Stripe…") : t("Pokračovat k platbě", "Continue to payment")}
      </Button>
      {launch.test && <p className="mt-2 text-sm">{t("Testovací platby", "Test payments")}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">
        {errors[error] ?? t("Platbu se nepodařilo otevřít.", "Could not open Checkout.")}
      </p>}
    </ClientLaunchOffers>;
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
    tax_review: t("Kontrolujeme fakturační údaje", "Reviewing billing details"),
  };
  const formatInstant = (value: string) => new Date(value).toLocaleString(language === "en" ? "en-GB" : "cs-CZ", { timeZone: "Europe/Prague" });

  return <section className="cms-panel space-y-4 p-5 sm:p-6" aria-labelledby="mobilut-launch-title">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <h2 id="mobilut-launch-title" className="text-lg font-semibold">{labels[launch.state] ?? t("Připraveno ke spuštění?", "Ready to launch?")}</h2>
        {launch.state === "dns" && <h3 className="text-sm font-semibold">{t("Čekáme na DNS", "Waiting for DNS")}</h3>}
        {launch.state === "paid" && <p className="text-sm text-muted-foreground">{t("Připravujeme spuštění webu.", "We’re preparing your website for launch.")}</p>}
        {launch.state === "tax_review" && <p className="text-sm">{t("Platba dorazila. Před spuštěním ověříme DPH a fakturační údaje.", "Payment was received. We’ll review VAT and the billing details before launch.")}</p>}
        <p className="text-sm text-muted-foreground">
          {launch.canCheckout || launch.canSetPrice
            ? launch.taxExclusive && !invitationId
              ? t(`${launch.amount} Kč ${interval === "year" ? "ročně" : "měsíčně"} bez DPH · První platbu uhradíte při objednání.`, `CZK ${launch.amount} per ${interval} excluding VAT · First payment at checkout.`)
              : t(`${launch.amount} Kč ${interval === "year" ? "ročně" : "měsíčně"} · První platbu uhradíte při objednání.`, `CZK ${launch.amount} per ${interval} · First payment at checkout.`)
            : launch.domain}
        </p>
        {!invitationId && launch.canCheckout && launch.totalWithVat != null && <p className="text-sm">
          {new Intl.NumberFormat(language, { style: "currency", currency: "CZK" }).format(launch.totalWithVat)}{" "}
          {interval === "year" ? t("ročně včetně DPH", "per year including VAT") : t("měsíčně včetně DPH", "per month including VAT")}
        </p>}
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
          if (invitationId && launch.domain) void submit({ op: "checkout", domain: launch.domain, plan: launch.plan });
          else setOpen(true);
        }}>{(invitationId && launch.domain) || launch.state === "checkout"
          ? busy ? t("Otevíráme Stripe…", "Opening Stripe…") : t("Pokračovat k platbě", "Continue to payment")
          : t("Spustit web", "Launch website")}</Button>}
      {!invitationId && launch.canManage && <Button variant="outline" className="w-full sm:w-auto" disabled={busy} onClick={() => void submit({ op: "portal" })}>{t("Spravovat předplatné", "Manage subscription")}</Button>}
    </div>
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
