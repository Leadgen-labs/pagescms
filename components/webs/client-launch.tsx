"use client";

import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { useLanguage } from "@/contexts/language-context";
import styles from "./client-launch.module.css";

export type LaunchTier = "self" | "portfolio" | "managed";
export type LaunchOffer = { tier: LaunchTier; amount: number; baseAmount: number };

export function ClientLaunchOffers({ offers, available, tier, onTierChange, children, billingCountry }: {
  offers: LaunchOffer[];
  available: boolean;
  tier: LaunchTier;
  onTierChange: (tier: LaunchTier) => void;
  children: ReactNode;
  billingCountry?: string | null;
}) {
  const { language, t } = useLanguage();
  const money = (minor: number) => new Intl.NumberFormat(language === "cs" ? "cs-CZ" : "en-GB", {
    style: "currency", currency: "CZK", minimumFractionDigits: minor % 100 ? 2 : 0,
  }).format(minor / 100);
  const cards = [
    { tier: "self", title: t("Samostatné úpravy", "Self-managed"), items: [
      t("Hosting, provoz a zabezpečení", "Hosting, operation and security"),
      t("Bezpečnost webu řešíme my", "We take care of website security"),
      t("Úpravy přes AI asistenta", "Updates via the AI assistant"),
    ] },
    { tier: "portfolio", title: t("Portfolio", "Portfolio"), items: [
      t("Jedno předplatné pro více webů", "One subscription for multiple sites"),
    ] },
    { tier: "managed", title: t("Plná správa", "Fully managed"), items: [
      t("Správa webu s pomocí týmu Mobilutu", "Website management with the Mobilut team"),
    ] },
  ] as const;

  return <fieldset className={styles.plans}>
      <legend className="sr-only">{t("Výběr tarifu", "Choose a plan")}</legend>
      {cards.map(card => {
        const offer = offers.find(value => value.tier === card.tier);
        const selected = tier === card.tier;
        return <section key={card.tier} className={selected ? styles.selected : styles.plan}>
          <label className="flex items-start justify-between gap-2 font-semibold">
            {card.title}
            <input type="radio" name="launch-tier" value={card.tier} checked={selected} disabled={!offer || !available}
              onChange={() => onTierChange(card.tier)} className="mt-1 size-4 shrink-0" />
          </label>
          {offer && <p className={styles.price}>{money(offer.amount)}
            {offer.amount < offer.baseAmount && <del className="ml-2 text-sm font-normal">{money(offer.baseAmount)}</del>}
            <small>{t("měsíčně bez DPH", "per month excluding VAT")}</small>
          </p>}
          {offer && billingCountry === "CZ" && <p className="text-sm font-medium">
            {money(offer.amount + Math.round(offer.amount * 21 / 100))} {t("měsíčně včetně DPH", "per month including VAT")}
          </p>}
          <PlanFeatures items={card.items} />
          {!offer && !selected && <p className={styles.availability}>{t("Není součástí této pozvánky", "Not included in this invitation")}</p>}
          {selected && children}
        </section>;
      })}
    </fieldset>
  </div>;
}

function PlanFeatures({ items }: { items: readonly string[] }) {
  return <ul className={styles.features}>{items.map(item => <li key={item}><Check aria-hidden />{item}</li>)}</ul>;
}

