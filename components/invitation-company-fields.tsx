"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";

type CompanyFields = { company: string; registration: string; address: string; vat: string };
type Suggestion = { ico: string; name: string; city?: string | null };
type VatStatus = "payer" | "identified" | "vat_group" | "not_found" | "unknown";

export function InvitationCompanyFields({ initial, readOnly }: {
  initial?: CompanyFields | null;
  readOnly: boolean;
}) {
  const { t } = useLanguage();
  const searchId = useId();
  const [values, setValues] = useState(initial ?? { company: "", registration: "", address: "", vat: "" });
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Suggestion[]>([]);
  const [search, setSearch] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const [selected, setSelected] = useState(false);
  const [vatResult, setVatResult] = useState<{ value: string; status: VatStatus }>();
  const [filling, setFilling] = useState(false);
  const detailRequest = useRef<AbortController | null>(null);

  useEffect(() => () => detailRequest.current?.abort(), []);
  useEffect(() => {
    const value = query.trim();
    if (selected || value.length < 3 || readOnly) return;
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
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, readOnly, selected]);

  useEffect(() => {
    const value = values.vat.trim().toUpperCase();
    if (!/^CZ\d{1,10}$/.test(value)) return;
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
  }, [values.vat]);

  async function fill(suggestion: Suggestion) {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setSelected(true);
    setMatches([]);
    setQuery(suggestion.name);
    setFilling(true);
    setSearch("idle");
    setValues({ company: suggestion.name, registration: suggestion.ico, address: "", vat: "" });
    try {
      const response = await fetch("/api/admin/client-company?ico=" + encodeURIComponent(suggestion.ico),
        { signal: controller.signal });
      if (!response.ok) throw new Error("Company details unavailable");
      const data = await response.json();
      if (!controller.signal.aborted) setValues({ company: data.name, registration: data.ico, address: data.address, vat: data.vat });
    } catch {
      if (!controller.signal.aborted) setSearch("failed");
    } finally {
      if (!controller.signal.aborted) setFilling(false);
    }
  }

  const fields = [
    ["company", "Název firmy", "Company name", 200],
    ["registration", "IČO", "Company ID", 40],
    ["vat", "DIČ (nepovinné)", "VAT ID (optional)", 40],
    ["address", "Sídlo včetně PSČ a země", "Registered address with postcode and country", 300],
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
    {!readOnly && <div className="grid gap-1">
      <label htmlFor={searchId} className="text-sm font-medium">{t("Vyhledat firmu podle názvu nebo IČO", "Find a company by name or company ID")}</label>
      <Input id={searchId} type="search" value={query} maxLength={80} onChange={event => {
        detailRequest.current?.abort();
        setFilling(false);
        setQuery(event.target.value);
        setSelected(false);
        setMatches([]);
        setSearch("idle");
      }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); if (matches.length === 1) void fill(matches[0]); } }} />
      {matches.length > 0 && <ul className="max-h-44 overflow-y-auto rounded-md border p-1">
        {matches.map(item => <li key={item.ico}>
          <Button type="button" variant="ghost" className="h-auto w-full justify-start whitespace-normal text-left" onClick={() => void fill(item)}>
            {item.name} · {item.ico}{item.city && " · " + item.city}
          </Button>
        </li>)}
      </ul>}
      <p role="status" className="text-xs text-muted-foreground">
        {filling || search === "loading" ? t("Hledáme údaje v ARES…", "Looking up details in ARES…")
          : search === "failed" ? t("Údaje z ARES se nepodařilo načíst. Můžete je doplnit ručně.", "ARES details could not be loaded. You can fill them in manually.")
          : search === "ready" && matches.length === 0 ? t("Žádná firma nenalezena. Údaje můžete zadat ručně.", "No company found. You can enter the details manually.")
          : t("Výběr doplní název, IČO, sídlo a dostupné DIČ.", "Selecting a result fills the name, company ID, address and available VAT ID.")}
      </p>
    </div>}
    {fields.map(([name, cs, en, max]) => <label key={name} className="grid gap-1 text-sm">
      {t(cs, en)}
      <Input name={name} required={name !== "vat"} maxLength={max} value={values[name]} readOnly={readOnly || filling}
        onChange={event => setValues(previous => ({ ...previous, [name]: event.target.value }))} />
    </label>)}
    <p role="status" className="text-xs text-muted-foreground">
      {t("Stav DPH", "VAT status")} · {status ? vatLabel[status]
        : /^CZ\d{1,10}$/.test(normalizedVat) ? t("Ověřujeme…", "Checking…") : t("Neověřeno", "Unverified")}
      {" · "}<a href="https://financnisprava.gov.cz/cs/dane/dane-elektronicky/danovy-portal/registr-dph" target="_blank" rel="noreferrer" className="underline underline-offset-2">
        {t("Registr DPH", "VAT register")}
      </a>
    </p>
  </>;
}
