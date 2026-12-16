"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ClientLaunchDns, ClientLaunchOffer, type LaunchTier, type LaunchOffer, type DnsDetails } from "@/components/webs/client-launch";
import { PortfolioMembers } from "@/components/webs/portfolio-members";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/language-context";

type Launch = {
  state: string;
  amount: number;
  plan: "standard" | "recovery";
  canSetPrice: boolean;
  canCheckout: boolean;
  canManage: boolean;
  canManagePortfolio?: boolean;
  test: boolean;
  adminPilot?: boolean;
  domain: string | null;
  dns: string | null;
  dnsDetails?: DnsDetails | null;
  offers?: LaunchOffer[];
  deadline: string | null;
  trialUntil: string | null;
};

async function request(endpoint: string, input: { op: string; domain?: string; plan?: string; tier?: LaunchTier; expectedAmount?: number }, signal?: AbortSignal) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    signal,
  });
  if (res.status === 404 && input.op === "status") return null;
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data as { launch?: Launch; url?: string; adminUrl?: string; domain?: string; mode?: "zone" | "cname" };
}

export function MobilutLaunch({ base, invitationId, termsAccepted = false, client }: {
  base: string; invitationId?: string; termsAccepted?: boolean;
  client?: { title: string; preview?: string; consent?: ReactNode; activated?: boolean; billingCountry?: string | null };
}) {
  const endpoint = invitationId ? `/api/client-onboarding/${invitationId}` : `/api${base}/mobilut-launch`;
  const checkoutEnabled = !invitationId || termsAccepted;
  const [adminUrl, setAdminUrl] = useState<string>();
  const { language, t } = useLanguage();
  const [unavailable, setUnavailable] = useState(false);
  const [launch, setLaunch] = useState<Launch>();
  const [domain, setDomain] = useState("");
  const [tier, setTier] = useState<LaunchTier>("self");
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<{ domain: string; mode: "zone" | "cname" }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paymentReturn, setPaymentReturn] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setUnavailable(false);
    setAdminUrl(undefined);
    setLaunch(undefined);
    setOpen(false);
    setChecked(undefined);
    setError("");
    setPaymentReturn(new URLSearchParams(window.location.search).get("payment") === "return");
    void request(endpoint, { op: "status" }, controller.signal).then(result => {
      if (!controller.signal.aborted) {
        setAdminUrl(result?.adminUrl);
        setUnavailable(!result?.launch);
        setLaunch(result?.launch);
        setDomain(result?.launch?.domain ?? "");
        setTier(result?.launch?.offers?.[0]?.tier ?? "self");
      }
    }).catch(() => {
      if (!controller.signal.aborted) setError("load_failed");
    });
    return () => controller.abort();
  }, [endpoint, termsAccepted]);

  const pending = checkoutEnabled && (launch?.state === "paid" || launch?.state === "dns" || (paymentReturn && launch?.state === "checkout"));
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
        if (result?.launch) setLaunch(result.launch);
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
  }, [endpoint, pending]);

  async function submit(input: { op: string; domain?: string; plan?: string; tier?: LaunchTier; expectedAmount?: number }) {
    setBusy(true);
    setError("");
    try {
      const result = await request(endpoint, input);
      if (result?.launch) setLaunch(result.launch);
      if (result?.adminUrl) setAdminUrl(result.adminUrl);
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

  const selectedOffer = launch?.offers?.find(offer => offer.tier === tier);

  function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const op = checked || (launch?.state === "checkout" && launch.domain) || launch?.adminPilot ? "checkout" : "domain";
    void submit({ op, domain, plan: op === "checkout" ? launch?.plan : undefined,
      tier: invitationId ? tier : undefined, expectedAmount: invitationId ? selectedOffer?.amount : undefined });
  }

  const errors: Record<string, string> = {
    domain_unavailable: t("Tato doména už je přiřazená jinému webu.", "That domain is assigned to another website."),
    invalid_domain: t("Zadejte doménu ve tvaru firma.cz.", "Enter a domain such as example.com."),
    price_changed: t("Cena se změnila. Zkontrolujte aktuální cenu před platbou.", "The price changed. Review the current price before paying."),
    billing_country_required: t("V pozvánce chybí fakturační země. Obraťte se na správce Mobilutu.", "The invitation is missing a billing country. Contact Mobilut support."),
    billing_country_changed: t("Fakturační země se liší od rozpracované platby. Obraťte se na správce Mobilutu.", "The billing country differs from the open checkout. Contact Mobilut support."),
    billing_tax_unavailable: t("Platba pro tuto fakturační zemi zatím není k dispozici.", "Payments are currently unavailable for this billing country."),
    domain_changed: t("U rozpracované platby už je jiná doména. Zkontrolujte ji v přehledu.", "An existing checkout uses a different domain. Review it in the overview."),
    payment_processing: t("Stripe platbu ještě vyřizuje. Stránka stav průběžně ověřuje.", "Stripe is processing the payment. This page checks its status automatically."),
    checkout_needs_review: t("Předchozí pokus o platbu musí ověřit správce Mobilutu.", "Mobilut needs to verify the previous payment attempt."),
  };
  const errorMessage = errors[error] ?? t("Akci se nepodařilo dokončit. Zkuste obnovit přehled.", "The action failed. Refresh the overview and try again.");
  if (!launch && !client) return error ? <p role="status" className="text-sm text-muted-foreground">{errorMessage}</p>
    : invitationId ? <p role="status" className="cms-panel p-5 text-sm text-muted-foreground">{t("Načítáme údaje ke spuštění webu…", "Loading website launch details…")}</p> : null;

  const labels: Record<string, string> = {
    active: t("Web běží", "Website is live"),
    past_due: t("Platba za obnovu neprošla", "Your renewal payment failed"),
    paused: t("Web je pozastavený", "Website suspended"),
    suspending: t("Pozastavujeme provoz webu", "Suspending website"),
    ended: t("Předplatné skončilo", "Subscription ended"),
    dns: t("Čekáme na DNS", "Waiting for DNS"),
    paid: t("Připravujeme spuštění", "Preparing your launch"),
    checkout: paymentReturn ? t("Ověřujeme platbu", "Verifying payment") : t("Čekáme na platbu", "Waiting for payment"),
    preparing: t("Předáváme náhled", "Getting your preview ready"),
    pilot_paid: t("Testovací platba potvrzena", "Test payment confirmed"),
  };
  const formatInstant = (value: string) => new Date(value).toLocaleString(language === "en" ? "en-GB" : "cs-CZ", { timeZone: "Europe/Prague" });

  const adminButton = adminUrl && <Button asChild><a href={adminUrl}>{t("Otevřít administraci", "Open the admin")}</a></Button>;
  const refresh = <Button variant="outline" type="button" disabled={busy} onClick={() => void submit({ op: "status" })}>{t("Obnovit stav", "Refresh status")}</Button>;
  const checkoutButton = launch && checkoutEnabled && launch.canCheckout && !open &&
    <Button className="w-full sm:w-auto" onClick={() => setOpen(true)}>{launch.state === "checkout" ? t("Pokračovat k platbě", "Continue to payment") : t("Spustit web", "Launch website")}</Button>;
  const checkoutForm = launch && checkoutEnabled && launch.canCheckout && open && <form className="max-w-xl space-y-3" onSubmit={checkout}>
      {!launch.adminPilot && <div className="space-y-1.5">
        <label htmlFor="mobilut-domain" className="text-sm font-medium">{t("Doména webu", "Website domain")}</label>
        <Input autoFocus id="mobilut-domain" required value={domain} onChange={event => { setDomain(event.target.value); setChecked(undefined); }} autoCapitalize="none" spellCheck={false} inputMode="url" maxLength={253} placeholder={t("firma.cz", "example.com")} disabled={busy || (launch.state === "checkout" && Boolean(launch.domain))}/>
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
    </form>;

  if (client && adminUrl && launch?.state === "dns" && launch.dns) {
    return <ClientLaunchDns domain={launch.domain} instructions={launch.dns} details={launch.dnsDetails}>
      <div className="flex flex-wrap gap-2">{refresh}{adminButton}</div>
    </ClientLaunchDns>;
  }
  if (client && (adminUrl || client.activated)) {
    return <section className="cms-panel space-y-3 p-5" aria-labelledby="mobilut-launch-title">
      <h1 id="mobilut-launch-title" className="text-2xl font-semibold">{(launch && labels[launch.state]) || t("Spuštění webu", "Website launch")}</h1>
      {launch?.domain && <p className="break-words text-sm text-muted-foreground">{launch.domain}</p>}
      <div className="flex flex-wrap gap-2">{adminButton}{pending && refresh}</div>
      {error && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
    </section>;
  }
  if (client) {
    return <ClientLaunchOffer title={client.title} preview={client.preview} offers={launch?.offers ?? []} billingCountry={client.billingCountry}
      tier={tier} onTierChange={next => { setTier(next); setOpen(false); setChecked(undefined); }} available={Boolean(launch?.canCheckout)}>
      <div className="mt-2 grid gap-3">
        {launch?.test && <p className="text-sm">{t("Testovací platby", "Test payments")}</p>}
        {!termsAccepted && client.consent}
        {launch?.state === "tax_review" && <p role="status" className="text-sm">{t(
          "Platba dorazila. Před spuštěním webu ověříme fakturační údaje a DPH.",
          "Payment was received. We’ll review the billing details and VAT before launching your website.",
        )}</p>}
        {checkoutButton}{checkoutForm}
        {pending && refresh}
        {unavailable && <p role="status" className="text-sm">{t("Platba kartou pro tento web zatím není dostupná.", "Card payment is not available for this website yet.")}</p>}
        {!launch && !unavailable && !error && <p role="status" className="text-sm">{t("Načítáme údaje ke spuštění webu…", "Loading website launch details…")}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
      </div>
    </ClientLaunchOffer>;
  }
  if (!launch) return null;
  return <section className="cms-panel space-y-4 p-5 sm:p-6" aria-labelledby="mobilut-launch-title">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <h2 id="mobilut-launch-title" className="text-lg font-semibold">{labels[launch.state] ?? t("Připraveno ke spuštění?", "Ready to launch?")}</h2>
        <p className="text-sm text-muted-foreground">
          {launch.canCheckout || launch.canSetPrice
            ? t(`${launch.amount} Kč měsíčně · První platbu uhradíte při objednání.`, `CZK ${launch.amount} per month · First payment at checkout.`)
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
      {checkoutButton}
      {!invitationId && launch.canManage && <Button variant="outline" className="w-full sm:w-auto" disabled={busy} onClick={() => void submit({ op: "portal" })}>{t("Spravovat předplatné", "Manage subscription")}</Button>}
    </div>
    {checkoutForm}
    {(pending || launch.dns) && <div className="space-y-2">
      {launch.dns && <p className="whitespace-pre-wrap break-words text-sm">{launch.dns}</p>}
      <Button variant="outline" type="button" disabled={busy} onClick={() => void submit({ op: "status" })}>{t("Obnovit stav", "Refresh status")}</Button>
    </div>}
    {launch.canManagePortfolio && <PortfolioMembers endpoint={endpoint} />}
    {launch.canSetPrice && <Button variant="outline" disabled={busy} onClick={() => void submit({ op: "price", plan: launch.plan === "standard" ? "recovery" : "standard" })}>
      {launch.plan === "standard" ? t("Přidělit cenu 299 Kč", "Assign CZK 299 price") : t("Vrátit cenu 399 Kč", "Restore CZK 399 price")}
    </Button>}
    {error && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
  </section>;
}
