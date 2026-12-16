"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import { billingCountryOptions, isBillingCountry } from "@/lib/billing-country";

type CompanyFields = { company: string; registration: string; address: string; vat: string };
type Suggestion = { ico: string; name: string; city?: string | null };
type VatStatus = "payer" | "identified" | "vat_group" | "not_found" | "unknown";

export function InvitationCompanyFields({ initial, readOnly }: {
  initial?: (CompanyFields & { billingCountry: string | null }) | null;
  readOnly: boolean;
}) {
  const { t, language } = useLanguage();
  const countries = useMemo(() => billingCountryOptions(language), [language]);
  const searchId = useId();
  const [values, setValues] = useState(initial ?? { company: "", registration: "", address: "", vat: "" });
  const [country, setCountry] = useState(initial?.billingCountry ?? "");
  const [manual, setManual] = useState(false);
  const [matches, setMatches] = useState<Suggestion[]>([]);
  const [search, setSearch] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const [selected, setSelected] = useState(Boolean(initial?.company));
  const [vatResult, setVatResult] = useState<{ value: string; status: VatStatus }>();
  const [filling, setFilling] = useState(false);
  const detailRequest = useRef<AbortController | null>(null);

  useEffect(() => () => detailRequest.current?.abort(), []);
  useEffect(() => {
    const value = values.company.trim();
    if (manual || selected || readOnly || (value.length < 3 && !/^\d{2}$/.test(value))) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearch("loading");
      try {
        const response = await fetch("/api/admin/client-company?q=" + encodeURIComponent(value), { signal: controller.signal });
        if (!response.ok) throw new Error("Company search failed");
        const data = await response.json();
        if (!controller.signal.aborted) {
          setMatches(data.companies);
          setSearch("ready");
        }
      } catch {
        if (!controller.signal.aborted) setSearch("failed");
      }
    }, 130);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [values.company, manual, readOnly, selected]);

  useEffect(() => {
    const value = values.vat.trim().toUpperCase();
    if (!/^CZ\d{1,10}$/.test(value) || vatResult?.value === value) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/admin/client-company", { method: "POST",
          headers: { "content-type": "application/json" }, signal: controller.signal, body: JSON.stringify({ vat: value }) });
        if (!response.ok) throw new Error("VAT lookup failed");
        const { status } = await response.json();
        if (!controller.signal.aborted) setVatResult({ value, status });
      } catch {
        if (!controller.signal.aborted) setVatResult({ value, status: "unknown" });
      }
    }, 450);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [values.vat, vatResult]);

  async function fill(suggestion: Suggestion) {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setSelected(true);
    setMatches([]);
    setFilling(true);
    setSearch("idle");
    setCountry("");
    setValues({ company: suggestion.name, registration: suggestion.ico, address: "", vat: "" });
    try {
      const response = await fetch("/api/admin/client-company?ico=" + encodeURIComponent(suggestion.ico),
        { signal: controller.signal });
      if (!response.ok) throw new Error("Company details unavailable");
      const data = await response.json();
      if (!controller.signal.aborted) {
        setValues({ company: data.name, registration: data.ico, address: data.address, vat: data.vat });
        setCountry(isBillingCountry(data.country ?? "") ? data.country : "");
        if (data.vat && data.status) setVatResult({ value: data.vat, status: data.status });
      }
    } catch {
      if (!controller.signal.aborted) setSearch("failed");
    } finally {
      if (!controller.signal.aborted) setFilling(false);
    }
  }

  const fields = [
    ["registration", "IČO", "Company ID", 40],
    ["vat", "DIČ (nepovinné)", "VAT ID (optional)", 40],
    ["address", "Sídlo včetně PSČ", "Registered address with postcode", 300],
  ] as const;
  const normalizedVat = values.vat.trim().toUpperCase();
  const status = vatResult?.value === normalizedVat ? vatResult.status : undefined;
  const vatLabel = {
    payer: t("Plátce DPH", "VAT payer"),
    identified: t("Identifikovaná osoba", "VAT-identified person"),
    vat_group: t("Skupina DPH", "VAT group"),
    not_found: t("DIČ nenalezeno v registru DPH", "VAT ID not found in the VAT register"),
    unknown: t("Stav se nepodařilo ověřit", "Status could not be verified"),
  };
  return <>
    <div className="grid gap-1">
      <label htmlFor={searchId} className="text-sm font-medium">{manual ? t("Název firmy", "Company name") : t("Název firmy nebo IČO", "Company name or company ID")}</label>
      <Input id={searchId} name="company" required type={manual ? "text" : "search"} value={values.company} maxLength={200} readOnly={readOnly} autoComplete="off" onChange={event => {
        detailRequest.current?.abort();
        setFilling(false);
        setValues(previous => ({ ...previous, company: event.target.value }));
        if (selected) setCountry("");
        setSelected(false);
        setMatches([]);
        setSearch("idle");
      }} onKeyDown={event => { if (!manual && !selected && event.key === "Enter") { event.preventDefault(); if (matches.length === 1) void fill(matches[0]); } }} />
      {matches.length > 0 && <ul className="max-h-44 overflow-y-auto rounded-md border p-1">
        {matches.map(item => <li key={item.ico}>
          <Button type="button" variant="ghost" className="h-auto w-full justify-start whitespace-normal text-left" onClick={() => void fill(item)}>
            {item.name} · {item.ico}{item.city && " · " + item.city}
          </Button>
        </li>)}
      </ul>}
      {!readOnly && !manual && <p role="status" className="text-xs text-muted-foreground">
        {filling || search === "loading" ? t("Hledáme firmu v rejstříku…", "Looking up the company…")
          : search === "failed" ? t("Údaje se nepodařilo načíst. Můžete je doplnit ručně.", "Company details could not be loaded. You can fill them in manually.")
          : selected && !values.address.trim() ? t("Sídlo se nepodařilo načíst. Doplňte ho ručně.", "The registered address could not be loaded. Enter it manually.")
          : search === "ready" && matches.length === 0 ? t("Žádná firma nenalezena. Údaje můžete zadat ručně.", "No company found. You can enter the details manually.")
          : t("Výběr doplní název, IČO, sídlo, zemi a dostupné DIČ.", "Selecting a result fills in the name, company ID, address, country and available VAT ID.")}
      </p>}
      {!readOnly && <Button type="button" variant="link" className="h-auto justify-self-start p-0" onClick={() => {
        detailRequest.current?.abort();
        setFilling(false);
        setMatches([]);
        setSearch("idle");
        setSelected(false);
        setManual(!manual);
      }}>{manual ? t("Vyhledat firmu", "Look up a company") : t("Zadat údaje ručně", "Enter details manually")}</Button>}
    </div>
    {fields.map(([name, cs, en, max]) => <label key={name} className="grid gap-1 text-sm">
      {t(cs, en)}
      <Input name={name} required={name !== "vat"} maxLength={max} value={values[name]} readOnly={readOnly || filling}
        onChange={event => setValues(previous => ({ ...previous, [name]: event.target.value }))} />
    </label>)}
    <label className="grid gap-1 text-sm">
      {t("Fakturační země", "Billing country")}
      <select className="h-9 min-w-0 w-full rounded-md border bg-background px-2" name="billingCountry" required
        value={country} disabled={readOnly || filling} onChange={event => setCountry(event.target.value)}>
        <option value="">{t("Vyberte zemi", "Select a country")}</option>
        {countries.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
      </select>
    </label>
    <p role="status" className="text-xs text-muted-foreground">
      {t("Stav DPH", "VAT status")} · {status ? vatLabel[status]
        : /^CZ\d{1,10}$/.test(normalizedVat) ? t("Ověřujeme…", "Checking…") : t("Neověřeno", "Unverified")}
      {" · "}<a href="https://financnisprava.gov.cz/cs/dane/dane-elektronicky/danovy-portal/registr-dph" target="_blank" rel="noreferrer" className="underline underline-offset-2">
        {t("Registr DPH", "VAT register")}
      </a>
    </p>
  </>;
}
