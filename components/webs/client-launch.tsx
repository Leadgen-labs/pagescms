"use client";

import { Check, ExternalLink } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import styles from "./client-launch.module.css";

export type LaunchTier = "self" | "portfolio" | "managed";
export type LaunchOffer = { tier: LaunchTier; amount: number; baseAmount: number };

export function ClientLaunchOffer({ preview, previewStill, title, offers, tier, onTierChange, children }: {
  preview?: string;
  previewStill?: StaticImageData;
  title: string;
  offers: LaunchOffer[];
  tier: LaunchTier;
  onTierChange: (tier: LaunchTier) => void;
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
      t("Základní počet úprav přes AI bota", "Basic allowance for AI assistant edits"),
    ] },
    { tier: "portfolio", title: t("Portfolio", "Portfolio"), items: [
      t("Jedno předplatné pro více webů", "One subscription for multiple sites"),
      t("Měření webů pro reklamy", "Advertising analytics across sites"),
      t("Vyšší limit úprav přes AI bota", "Higher allowance for AI assistant edits"),
    ] },
    { tier: "managed", title: t("Plná správa", "Fully managed"), items: [
      t("Pět článků měsíčně na zvolená témata", "Five articles a month on topics you choose"),
      t("Nejvyšší limit úprav přes AI bota", "Highest allowance for AI assistant edits"),
    ] },
  ] as const;

  return <div className={styles.flow}>
    {preview && <figure className={styles.preview}>
      <figcaption className={styles.previewBar}>
        <strong>{t("Náhled úvodní sekce", "Homepage preview")}</strong>
        <Button asChild size="sm" variant="outline"><a href={preview} target="_blank" rel="noreferrer">
          {t("Zobrazit web", "View website")} <ExternalLink aria-hidden />
        </a></Button>
      </figcaption>
      {previewStill
        ? <Image src={previewStill} alt={title} className={styles.still} unoptimized />
        : <iframe src={preview} title={title} className={styles.frame} sandbox="allow-scripts" referrerPolicy="no-referrer" tabIndex={-1} />}
    </figure>}
    <div>
      <h1 className={styles.heading}>{t("Potvrďte", "Confirm")} <span>{t("nasazení webu", "website launch")}</span></h1>
      <p className="mt-3 text-sm text-muted-foreground">{t(
        "Po potvrzení platby se vám zpřístupní administrace a spustí se web.",
        "Once payment is confirmed, you’ll get access to the admin and your website launch will begin.",
      )}</p>
    </div>
    <fieldset className={styles.plans}>
      <legend className="sr-only">{t("Výběr tarifu", "Choose a plan")}</legend>
      {cards.flatMap(card => {
        const offer = offers.find(item => item.tier === card.tier);
        if (!offer) return [];
        const selected = card.tier === tier;
        return <section key={card.tier} className={selected ? styles.selected : styles.plan}>
          <label className={styles.planLabel}>
            {card.title}
            <input type="radio" name="launch-tier" value={card.tier} checked={selected}
              onChange={() => onTierChange(card.tier)} className="mt-1 size-4 shrink-0" />
          </label>
          <p className={styles.price}>{money(offer.amount)}
            {offer.amount < offer.baseAmount && <del className="ml-2 text-sm font-normal">{money(offer.baseAmount)}</del>}
            <small>{t("měsíčně", "per month")}</small>
          </p>
          <PlanFeatures items={card.items} />
          {selected && <div className={styles.planAction}>{children}</div>}
        </section>;
      })}
    </fieldset>
  </div>;
}

function PlanFeatures({ items }: { items: readonly string[] }) {
  return <ul className={styles.features}>{items.map(item => <li key={item}><Check aria-hidden />{item}</li>)}</ul>;
}
