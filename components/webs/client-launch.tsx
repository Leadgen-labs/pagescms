"use client";

import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { useLanguage } from "@/contexts/language-context";
import { mobilutTermsUrl } from "@/lib/mobilut-terms";
import styles from "./client-launch.module.css";

export type LaunchTier = "self" | "portfolio" | "managed";
export type LaunchOffer = { tier: LaunchTier; amount: number; baseAmount: number };

export function ClientLaunchOffers({ offers, available, tier, onTierChange, termsHref, termsConfirmed, onTermsChange, children }: {
  offers: LaunchOffer[];
  available: boolean;
  tier: LaunchTier;
  onTierChange: (tier: LaunchTier) => void;
  termsHref?: string;
  termsConfirmed: boolean;
  onTermsChange: (confirmed: boolean) => void;
  children: ReactNode;
}) {
  const { language, t } = useLanguage();
  const money = (minor: number) => new Intl.NumberFormat(language === "cs" ? "cs-CZ" : "en-GB", {
    style: "currency", currency: "CZK", minimumFractionDigits: minor % 100 ? 2 : 0,
  }).format(minor / 100);
  const cards = [
    { tier: "self", title: t("Samostatné úpravy", "Self-managed"), items: [
      t("Hosting, provoz a zabezpečení", "Hosting, operation and security"),
      t("Bezpečnost webu řešíme my", "We take care of website security"),
      t("Základní počet úprav přes AI bota", "Basic allowance for AI assistant updates"),
    ] },
    { tier: "portfolio", title: t("Portfolio", "Portfolio"), items: [
      t("Správa a hosting více webů", "Manage and host multiple websites"),
      t("Automatické měření webů pro reklamy", "Automatic website tracking for advertising"),
      t("Vyšší limit úprav přes AI bota", "Higher allowance for AI assistant updates"),
    ] },
    { tier: "managed", title: t("Plná správa", "Fully managed"), items: [
      t("Správa webu s pomocí týmu Mobilutu", "Website management with the Mobilut team"),
      t("5 článků měsíčně na zvolená témata", "5 articles per month on topics you choose"),
      t("Nejvyšší limit úprav přes AI bota", "Highest allowance for AI assistant updates"),
    ] },
  ] as const;

  return <>
    <fieldset className={styles.plans}>
      <legend className="sr-only">{t("Výběr tarifu", "Choose a plan")}</legend>
      {cards.map(card => {
        const offer = offers.find(value => value.tier === card.tier);
        const selected = tier === card.tier;
        return <section key={card.tier} className={selected ? styles.selected : styles.plan}>
          <label className={styles.planChoice}>
            {card.title}
            <input type="radio" name="launch-tier" value={card.tier} checked={selected} disabled={!offer || !available}
              onChange={() => onTierChange(card.tier)} className="mt-1 size-4 shrink-0" />
          </label>
          {offer && <p className={styles.price}>{money(offer.amount)}
            {offer.amount < offer.baseAmount && <del className="ml-2 text-sm font-normal">{money(offer.baseAmount)}</del>}
            <small>{t("měsíčně", "per month")}</small>
          </p>}
          <PlanFeatures items={card.items} />
          {!offer && !selected && <p className={styles.availability}>{t("Není součástí této pozvánky", "Not included in this invitation")}</p>}
          {selected && <div className={styles.planAction}>{children}</div>}
        </section>;
      })}
    </fieldset>
    <ClientLaunchSummary termsHref={termsHref} confirmed={termsConfirmed} onChange={onTermsChange} />
  </>;
}

function ClientLaunchSummary({ termsHref, confirmed, onChange }: {
  termsHref?: string;
  confirmed: boolean;
  onChange: (confirmed: boolean) => void;
}) {
  const { language, t } = useLanguage();
  const items = [
    [
      t("Samostatné úpravy", "Self-managed"),
      t(
        "V levnějším tarifu si sami upravíte cokoli na webu přes administraci, s pomocí našeho AI bota nebo vlastní AI.",
        "On the lower-priced plan, you can edit your website in the admin area using our AI assistant or your own AI.",
      ),
    ],
    [
      t("Web nejde hacknout", "Your website can’t be hacked"),
      t(
        "Web je statický a zabezpečený. Díky tomu nejde hacknout. Hosting Cloudflare zároveň brání škodlivým botům v přístupu.",
        "Your website is static and secure, so it can’t be hacked. Cloudflare hosting also blocks malicious bots.",
      ),
    ],
    [
      t("Web nespadne", "Your website stays online"),
      t(
        "Díky naší technologii může web spadnout jedině při výpadku hostingu Cloudflare. Cloudflare využívá 20 % internetu.",
        "With our technology, your website can only go down if Cloudflare hosting does. Cloudflare is used by 20% of the internet.",
      ),
    ],
    [
      t("Úpravy přes AI", "AI updates"),
      t(
        "Náš AI bot je v ceně do limitu tarifu a další využití si můžete přikoupit.",
        "Our AI assistant is included up to your plan’s limit, and you can buy more usage.",
      ),
    ],
    [
      t("Platba přes platební bránu Stripe", "Pay through Stripe"),
      t(
        "Předplatné se automaticky obnovuje, dokud ho nezrušíte.",
        "Your subscription renews automatically until you cancel it.",
      ),
    ],
    [
      t("Zrušení předplatného", "Cancel your subscription"),
      t(
        "Předplatné zrušíte ve Stripe nebo e-mailem a po konci zaplaceného období web deaktivujeme.",
        "Cancel via Stripe or email and we’ll deactivate your website at the end of the paid period.",
      ),
    ],
  ];

  return <section className={styles.summary} aria-labelledby="launch-summary-title">
    <div className={styles.summaryHeader}>
      <h2 id="launch-summary-title">{t("Mobilut ve zkratce", "Mobilut at a glance")}</h2>
      <label className={styles.termsConfirmation}>
        <input type="checkbox" checked={confirmed} onChange={event => onChange(event.target.checked)} />
        <span>
          {t("Souhlasím s ", "I agree to the ")}
          <a href={mobilutTermsUrl(language)} target="_blank" rel="noreferrer">
            {t("obchodními podmínkami", "Terms of Service")}
          </a>
          {termsHref && <>{" ("}<a href={termsHref} target="_blank" rel="noreferrer">
            {t("znění pro tuto pozvánku", "version for this invitation")}
          </a>{")"}</>}
          {t(" a beru na vědomí ", " and acknowledge the ")}
          <a href={language === "en" ? "https://mobilut.com/en/privacy-policy/" : "https://mobilut.com/ochrana-osobnich-udaju/"} target="_blank" rel="noreferrer">
            {t("informace o zpracování údajů", "information on data processing")}
          </a>.
        </span>
      </label>
    </div>
    <ul className={styles.summaryGrid}>{items.map(([title, description]) => <li key={title}>
      <h3>{title}</h3>
      <p>{description}</p>
    </li>)}</ul>
  </section>;
}

function PlanFeatures({ items }: { items: readonly string[] }) {
  return <ul className={styles.features}>{items.map(item => <li key={item}><Check aria-hidden />{item}</li>)}</ul>;
}

