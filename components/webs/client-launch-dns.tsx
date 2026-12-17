"use client";

import { useState, type ReactNode } from "react";
import { Globe2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import { dnsGuides, getDnsGuide, type DnsProvider } from "@/lib/webs/dns-guides";
import styles from "./client-launch.module.css";

export type ClientDnsRecords = { type: "NS" | "CNAME"; host: string; values: string[] };
export type DnsComparisonRow = { record: string; before: string; after: string | null; reason: string };
export type DnsRegistrar = { name: string; provider: DnsProvider | null };

export function ClientLaunchDns({ domain, records, instructions, registrar, exampleComparison, children }: {
  domain: string | null;
  records?: ClientDnsRecords | null;
  instructions: string | null;
  registrar?: DnsRegistrar | null;
  exampleComparison?: DnsComparisonRow[];
  children?: ReactNode;
}) {
  const { language, t } = useLanguage();
  const [copyStatus, setCopyStatus] = useState("");
  const [record, setRecord] = useState("");
  const subject = t("Kontrola DNS", "DNS review") + " – " + (domain ?? records?.host ?? "");
  const question = t("Prosím o kontrolu a případné doplnění DNS záznamu před přepnutím domény.",
    "Please check this DNS record and add it if needed before switching the domain.");
  const supportLink = `mailto:info@mobilut.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(question + "\n\n" + record.trim())}`;
  const [pickedProvider, setPickedProvider] = useState<string | null>(null);
  const cname = records?.type === "CNAME";
  const provider = pickedProvider ?? (!cname ? registrar?.provider : null) ?? "";
  const guide = getDnsGuide(provider);
  const isCz = (records?.host ?? domain)?.endsWith(".cz");
  const guideUrl = guide && (cname ? guide.cname.guide : (isCz && guide.guideCz) || guide.guide);
  const translate = (pair: readonly [string, string]) => pair[language === "en" ? 1 : 0];
  const labelledRecords = records && (cname
    ? [{ label: t("Název", "Name"), value: records.host },
      ...records.values.map(value => ({ label: t("Cíl CNAME", "CNAME target"), value }))]
    : records.values.map((value, index) => ({ label: `NS ${index + 1}`, value })));
  const comparison = !cname ? exampleComparison : undefined;
  const hasMail = comparison?.some(row => /^MX\s/.test(row.record) && !/^0\s+\.$/.test(row.before));
  const originalLabel = t("Původní DNS", "Original DNS");
  const preparedLabel = t("Připraveno v Cloudflare", "Prepared in Cloudflare");
  const outcomeLabel = t("Co se změní", "Changes");
  const steps = cname ? [
    guide ? translate(guide.cname.navigation) :
      t("Otevřete nastavení DNS u poskytovatele, který spravuje záznamy této domény.", "Open DNS settings with the provider that manages this domain."),
    t("Přidejte záznam CNAME s názvem a cílem uvedenými výše. Stávající záznam na stejném názvu nejdřív zkontrolujte.", "Add a CNAME with the name and target above. Check any existing record at the same name first."),
    t("Uložte změnu.", "Save your changes."),
  ] : guide ? [guide.navigation, isCz ? guide.cz : guide.other, guide.finish].map(translate) : [
    t("V administraci registrátora otevřete nastavení jmenných serverů pro svou doménu.", "Open nameserver settings for your domain at your registrar."),
    t("Použijte obě uvedené hodnoty. U domény .cz může registrátor vyžadovat vytvoření NSSETu.", "Use both values above. For a .cz domain, your registrar may require an NSSET."),
    t("Změnu uložte a potvrďte podle pokynů registrátora.", "Save and confirm the change as instructed by your registrar."),
  ];
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(t(`Zkopírováno: ${value}`, `Copied: ${value}`));
    } catch {
      setCopyStatus(t("Hodnotu můžete označit a zkopírovat ručně.", "Select the value and copy it manually."));
    }
  }

  return <section className="mx-auto grid w-full max-w-[980px] gap-4" aria-labelledby="launch-dns-title">
    <header className={styles.dnsHeader}>
      <span className={styles.dnsIcon}><Globe2 size={22} aria-hidden /></span>
      <div className="min-w-0">
        <h2 className="mb-1 text-2xl font-semibold" id="launch-dns-title">{t("Čekáme na DNS", "Waiting for DNS")}</h2>
        <p className="break-words text-sm text-muted-foreground">
          {t("Platba je potvrzená.", "Payment is confirmed.")} {domain && <>
            {t("Zbývá připojit doménu", "Connect the domain")} <strong>{domain}</strong>.
          </>}
        </p>
      </div>
    </header>
    <section className="cms-panel space-y-3 p-5" aria-labelledby="launch-dns-records">
      <h3 id="launch-dns-records" className="text-lg font-semibold">{records
        ? cname ? t("Přidejte záznam CNAME", "Add a CNAME record") : t("Nastavte jmenné servery", "Set up nameservers")
        : t("Pokyny k nastavení DNS", "DNS setup instructions")}</h3>
      {!cname && registrar && <p className="text-sm">{t("Registrátor domény", "Domain registrar")} · {registrar.name || getDnsGuide(registrar.provider)?.name}</p>}
      {instructions ? <p className="whitespace-pre-wrap break-words text-sm">{instructions}</p>
        : !exampleComparison && <p className="text-sm text-muted-foreground">{records
          ? t("Hodnoty jsou připravené. S přepnutím vyčkejte, až tu potvrdíme připravené nasazení.", "The values are ready. Wait for us to confirm the deployment here before changing your DNS.")
          : domain
            ? t("Připravujeme DNS záznamy pro tuto doménu. Jakmile budou připravené, zobrazí se tady.", "We’re preparing the DNS records for this domain. They’ll appear here when ready.")
            : t("U starší objednávky chybí doména. Doplní ji správce Mobilutu.", "This older order is missing a domain. A Mobilut administrator will add it.")}</p>}
      {labelledRecords && <ul className={styles.dnsRecords}>
        {labelledRecords.map(({ label, value }) => <li key={label + value}>
          <span className="min-w-0 break-words"><span className="mr-3 font-semibold">{label}</span><code>{value}</code></span>
          <Button type="button" size="sm" variant="outline" aria-label={t(`Kopírovat ${label}`, `Copy ${label}`)}
            onClick={() => void copy(value)}>{t("Kopírovat", "Copy")}</Button>
        </li>)}
      </ul>}
      {instructions && !labelledRecords && <Button type="button" size="sm" variant="outline" onClick={() => void copy(instructions)}>
        {t("Kopírovat pokyny", "Copy instructions")}
      </Button>}
      {copyStatus && <p role="status" className="break-words text-sm text-muted-foreground">{copyStatus}</p>}
    </section>
    {!exampleComparison && domain && <details className="cms-panel space-y-3 p-5">
      <summary className="cursor-pointer font-semibold">{t("Chybí vám DNS záznam nebo potřebujete poradit?", "Missing a DNS record or need help?")}</summary>
      <p className="text-sm">{t(
        "Napište nám, kterou službu používáte, nebo vložte typ, název a hodnotu záznamu. Úplný export DNS můžete přiložit v e-mailu. Hesla ani soukromé klíče neposílejte.",
        "Tell us which service you use or enter the record type, name and value. You can attach a full DNS export in your email. Please keep passwords and private keys private.",
      )}</p>
      <label className="grid gap-2 text-sm">{t("Záznam nebo dotaz", "Record or question")}
        <textarea className="min-h-28 w-full rounded-md border bg-background p-3" maxLength={800}
          value={record} onChange={event => setRecord(event.target.value)} />
      </label>
      <Button asChild variant="outline"><a href={supportLink}>{t("Otevřít e-mail podpoře", "Open email to support")}</a></Button>
      <p className="break-words text-sm text-muted-foreground">{t("Požadavek odešlete v e-mailové aplikaci na", "Send the request from your email app to")} info@mobilut.com.</p>
    </details>}
    {records && <section className="cms-panel space-y-3 p-5">
      <div className={styles.dnsGuideHeading}>
        <h3 className="text-lg font-semibold">{guide ? t(`Postup u ${guide.name}`, `Instructions for ${guide.name}`)
          : t("Jak změnu provést", "How to apply the change")}</h3>
          <select className="min-h-9 rounded-md border bg-background px-2 text-sm" value={provider}
            aria-label={cname ? t("Poskytovatel DNS", "DNS provider") : t("Registrátor", "Registrar")}
            onChange={event => setPickedProvider(event.target.value)}>
            <option value="">{t("Jiný / nevím", "Other / not sure")}</option>
            {Object.entries(dnsGuides).map(([id, option]) => <option key={id} value={id}>{option.name}</option>)}
          </select>
      </div>
      <ol className="list-decimal space-y-2 pl-5 text-sm">{steps.map(step => <li key={step}>{step}</li>)}</ol>
      {guide && <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm underline underline-offset-2">
        {guide.admin && <a href={guide.admin} target="_blank" rel="noreferrer">{t("Otevřít administraci poskytovatele", "Open the provider dashboard")}</a>}
        <a href={guideUrl} target="_blank" rel="noreferrer">{t("Oficiální návod", "Official guide")}</a>
      </div>}
      {guide && !cname && <figure className={styles.dnsScreenshot}>
        <a href={guide.screenshot} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element -- Official help screenshot at its original aspect ratio. */}
          <img src={`/images/dns-guides/${provider}.png`} alt={t(`Snímek nastavení DNS u ${guide.name}`, `Screenshot of DNS setup at ${guide.name}`)} />
        </a>
      </figure>}
    </section>}
    {Boolean(comparison?.length) && <section className="cms-panel space-y-3 p-5">
      <h3 id="launch-dns-comparison" className="text-lg font-semibold">{t("Původní a připravené DNS záznamy", "Original and prepared DNS records")}</h3>
      <p className="text-sm text-muted-foreground">{t(
        "Porovnání ukazuje, které záznamy se zachovají, které se nahradí a které se nepřevádějí.",
        "The comparison shows which records stay, which are replaced and which won’t be moved.",
      )}</p>
      <table className={styles.dnsComparison} aria-labelledby="launch-dns-comparison">
        <thead><tr>{[t("Typ", "Type"), originalLabel, preparedLabel, outcomeLabel].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{comparison?.map(row => <tr key={row.record}>
          <th scope="row">{row.record}</th>
          <td data-heading={originalLabel}><code>{row.before}</code></td>
          <td data-heading={preparedLabel}><code>{row.after ?? t("Nevytváří se", "Not created")}</code></td>
          <td data-heading={outcomeLabel}>
            <span className={styles.dnsBadge} data-status={row.after === null ? "omitted" : row.before === row.after ? "preserved" : "replaced"}>
              {row.after === null ? t("Nepřevádí se", "Not carried over")
                : row.before === row.after ? t("Zachováno", "Preserved") : t("Nahrazeno", "Replaced")}
            </span>
            <p className="text-muted-foreground">{row.reason}</p>
          </td>
        </tr>)}</tbody>
      </table>
    </section>}
    <div className={hasMail ? styles.dnsBottom : undefined}>
    {hasMail && <section className="cms-panel space-y-3 p-5">
      <h3 className="text-lg font-semibold">{t("Na doméně máte nastavenou poštu", "Email is configured for this domain")}</h3>
      <p className="text-sm">{t(
        "Při spuštění webu zůstane pošta u stávajícího poskytovatele. Pokud původní hosting využíváte už jen kvůli poště, můžete po přesunu schránek hosting zrušit a ušetřit. S přesunem rádi pomůžeme.",
        "Your email stays with its current provider when the website launches. If you only use your old hosting for email, you can cancel it after moving your mailboxes. We can help with the move.",
      )}</p>
      <a className="text-sm underline underline-offset-2" href="https://emailprofi.cz/" target="_blank" rel="noreferrer">
        {t("Zjistit více o Seznam Email Profi", "Learn about Seznam Email Profi")}
      </a>
    </section>}
    <section className="cms-panel space-y-3 p-5">
      <h3 className="text-lg font-semibold">{t("Ověření nastavení", "Verify setup")}</h3>
      <p className="text-sm text-muted-foreground">{t(
        "DNS průběžně kontrolujeme. Až ověříme správné nastavení a dostupnost webu přes HTTPS, zobrazíme tady výsledek. Kontrolu můžete vyvolat i ručně tlačítkem níže.",
        "We check DNS regularly. The result will appear here once DNS and HTTPS have been verified. You can also start a check manually using the button below.",
      )}</p>
      {children}
    </section>
    </div>
  </section>;
}
