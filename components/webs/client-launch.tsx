"use client";

import { Check, ExternalLink } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import styles from "./client-launch.module.css";

export function ClientLaunchOffer({ preview, title, amount, available, children }: {
  preview?: string;
  title: string;
  amount?: number;
  available: boolean;
  children: ReactNode;
}) {
  const { language, t } = useLanguage();
  const price = amount === undefined ? null : new Intl.NumberFormat(language === "cs" ? "cs-CZ" : "en-GB", {
    style: "currency", currency: "CZK", minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);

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
    <div className={styles.plans}>
      <section className={styles.selected} aria-labelledby="client-plan-title">
        <h2 id="client-plan-title">{t("Samostatné úpravy", "Self-managed")}</h2>
        {price && <p className={styles.price}>{price}<small>{t("měsíčně", "per month")}</small></p>}
        <PlanFeatures items={[
          t("Hosting, provoz a zabezpečení", "Hosting, operation and security"),
          t("Bezpečnost webu řešíme my", "We take care of website security"),
          t("Úpravy přes AI asistenta", "Updates via the AI assistant"),
        ]} />
        {children}
      </section>
      <section className={styles.plan}>
        <h2>{t("Portfolio", "Portfolio")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("Správa a hosting více webů", "Management and hosting for multiple sites")}</p>
        <p className={styles.availability}>{t("Není součástí této pozvánky", "Not included in this invitation")}</p>
      </section>
      <section className={styles.plan}>
        <h2>{t("Plná správa", "Fully managed")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("Správa webu s pomocí týmu Mobilutu", "Website management with the Mobilut team")}</p>
        <p className={styles.availability}>{t("Není součástí této pozvánky", "Not included in this invitation")}</p>
      </section>
    </div>
    {!available && price && <p role="status" className="text-sm text-muted-foreground">{t(
      "Platba pro tuto objednávku zatím není k dispozici.", "Payment is not available for this order yet.",
    )}</p>}
  </div>;
}

function PlanFeatures({ items }: { items: string[] }) {
  return <ul className={styles.features}>{items.map(item => <li key={item}><Check aria-hidden />{item}</li>)}</ul>;
}

export function ClientLaunchDns({ domain, instructions, children }: {
  domain: string | null;
  instructions: string;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  const [copyStatus, setCopyStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(instructions);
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
        <Button variant="outline" type="button" onClick={() => void copy()}>{t("Kopírovat", "Copy")}</Button>
      </div>
      <p className="mt-3 whitespace-pre-wrap break-words border-t pt-3 text-sm">{instructions}</p>
      <p role="status" className="mt-2 text-sm text-muted-foreground">{copyStatus}</p>
    </section>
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
