"use client";

import { Check, ExternalLink } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import styles from "./client-launch.module.css";

export type LaunchTier = "self" | "portfolio" | "managed";
export type LaunchOffer = { tier: LaunchTier; amount: number; baseAmount: number };
export type DnsDetails = {
  registrar?: string;
  steps: string[];
  records: { label: string; value: string }[];
  comparison: { type: string; original: string; prepared: string; note: string }[];
};

export function ClientLaunchOffer({ preview, title, offers, available, tier, onTierChange, children, billingCountry }: {
  preview?: string;
  title: string;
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

  return <div className={styles.flow}>
    {preview && <figure className={styles.preview}>
      <figcaption className={styles.previewBar}>
        <strong>{t("Náhled úvodní sekce", "Homepage preview")}</strong>
        <Button asChild size="sm" variant="outline"><a href={preview} target="_blank" rel="noreferrer">
          {t("Zobrazit web", "View website")} <ExternalLink aria-hidden />
        </a></Button>
      </figcaption>
      <iframe src={preview} title={title} className={styles.frame} sandbox="allow-scripts" referrerPolicy="no-referrer" />
    </figure>}
    <div>
      <h1 className={styles.heading}>{t("Potvrďte", "Confirm")} <span>{t("nasazení webu", "website launch")}</span></h1>
      <p className="mt-3 text-sm text-muted-foreground">{t(
        "Po potvrzení platby získáte přístup do administrace. Pokud je potřeba připojit doménu, zobrazíme vám postup.",
        "The admin unlocks after payment. If the domain needs to be connected, you’ll see the instructions here.",
      )}</p>
    </div>
    <fieldset className={styles.plans}>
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

export function ClientLaunchDns({ domain, instructions, details, children }: {
  domain: string | null;
  instructions: string;
  details?: DnsDetails | null;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  const [copyStatus, setCopyStatus] = useState("");
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(t("Pokyny zkopírovány.", "Instructions copied."));
    } catch {
      setCopyStatus(t("Pokyny můžete označit a zkopírovat ručně.", "Select the instructions and copy them manually."));
    }
  }

  return <div className={styles.flow}>
    <div>
      <h1 className={styles.heading}>{t("Čekáme na DNS", "Waiting for DNS")}</h1>
      <p className="mt-3 text-sm text-muted-foreground">{t(
        "Platba je potvrzená. Zbývá připojit doménu", "Payment is confirmed. Connect the domain",
      )} {domain && <strong>{domain}</strong>}.</p>
    </div>
    <section className={styles.plan} aria-labelledby="client-dns-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="client-dns-title">{t("Pokyny k nastavení DNS", "DNS setup instructions")}</h2>
        <Button variant="outline" type="button" onClick={() => void copy(instructions)}>{t("Kopírovat", "Copy")}</Button>
      </div>
      <p className="mt-3 whitespace-pre-wrap break-words border-t pt-3 text-sm">{instructions}</p>
      {details?.registrar && <p className="mt-2 text-sm">{t("Registrátor domény", "Domain registrar")} · {details.registrar}</p>}
      {details?.records.map((record, index) => <div key={index} className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm">
        <p className="min-w-0 break-words">{record.label} · <code>{record.value}</code></p>
        <Button variant="outline" type="button" onClick={() => void copy(record.value)}>{t("Kopírovat hodnotu", "Copy value")}</Button>
      </div>)}
      <p role="status" className="mt-2 text-sm text-muted-foreground">{copyStatus}</p>
    </section>
    {details && details.steps.length > 0 && <section className={styles.plan}>
      <h2>{t("Postup u registrátora", "Registrar instructions")}</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{details.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
    </section>}
    {details && details.comparison.length > 0 && <section className={styles.plan}>
      <h2>{t("Původní a připravené DNS záznamy", "Original and prepared DNS records")}</h2>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[380px] text-left text-sm">
          <thead><tr>{[t("Typ", "Type"), t("Původní DNS", "Original DNS"), t("Připraveno", "Prepared"), t("Co se změní", "Changes")].map(label =>
            <th key={label} scope="col" className="px-2 py-1">{label}</th>)}</tr></thead>
          <tbody>{details.comparison.map((row, index) => <tr key={index} className="border-t">
            {[row.type, row.original, row.prepared, row.note].map((value, cell) => <td key={cell} className="break-all px-2 py-2 align-top">{value}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </section>}
    <section className={styles.plan}>
      <h2>{t("Ověření nastavení", "Verify the settings")}</h2>
      <p className="mb-3 mt-2 text-sm text-muted-foreground">{t(
        "Nastavení průběžně kontrolujeme. Stav se změní po ověření webu na vaší doméně.",
        "We check the settings regularly. The status changes once the website is verified on your domain.",
      )}</p>
      {children}
    </section>
  </div>;
}
