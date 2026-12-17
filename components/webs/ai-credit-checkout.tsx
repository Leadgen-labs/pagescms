"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useConfig } from "@/contexts/config-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { publicProjectPath } from "@/lib/project-url";

const money = (value: number) => new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK" }).format(value);

export function AiCreditCheckout() {
  const { config } = useConfig();
  const base = config ? `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}` : "";
  const api = base ? `/api${base}/webs-bot` : "";
  const [amount, setAmount] = useState("100");
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [invoice, setInvoice] = useState("");
  const purchase = useRef<{ id: string; details: string } | null>(null);

  useEffect(() => {
    if (!api) return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get("aiCredit");
    if (id === "cancel") {
      setNotice("Platbu jste nedokončili. Kredit se nezměnil.");
      url.searchParams.delete("aiCredit");
      window.history.replaceState(window.history.state, "", url);
      return;
    }
    if (!id || !/^[a-f0-9-]{36}$/.test(id)) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    setChecking(true);
    async function check(attempt: number) {
      try {
        const response = await fetch(api, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ op: "creditStatus", value: id }),
        });
        const reply = await response.json();
        if (!active) return;
        if (response.ok && reply.data?.paid) {
          setNotice(`Připsaný kredit · ${money(reply.data.amount / 100)}`);
          if (typeof reply.data.invoice === "string" && reply.data.invoice.startsWith("https://invoice.stripe.com/")) {
            setInvoice(reply.data.invoice);
          }
          return;
        }
      } catch {
        // A delayed webhook can still confirm the payment.
      }
      if (!active) return;
      if (attempt < 5) timer = setTimeout(() => void check(attempt + 1), 2500);
      else setNotice("Čekáme na potvrzení platby. Stav můžete znovu ověřit obnovením stránky.");
    }
    void check(0);
    return () => { active = false; clearTimeout(timer); };
  }, [api]);

  async function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || checking || !api) return;
    const fields = new FormData(event.currentTarget);
    const billing = Object.fromEntries(["name", "street", "city", "postal", "ico", "dic"].map(key => [key, String(fields.get(key) ?? "").trim()]));
    billing.dic = billing.dic.toUpperCase();
    billing.country = "CZ";
    const amountHaler = Math.round(Number(amount) * 100);
    const details = JSON.stringify({ amountHaler, billing });
    if (purchase.current?.details !== details) purchase.current = { id: crypto.randomUUID(), details };
    setPending(true);
    setError("");
    try {
      const response = await fetch(api, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ op: "credit", action: String(amountHaler), value: purchase.current.id, billing }),
      });
      const reply = await response.json();
      if (!response.ok || !reply.data?.url) throw new Error(reply.message || "Platbu se nepodařilo otevřít.");
      const url = new URL(reply.data.url);
      if (url.origin !== "https://checkout.stripe.com") throw new Error("Neplatná platební adresa.");
      window.location.assign(url.href);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Platbu se nepodařilo otevřít.");
      setPending(false);
    }
  }

  return <main className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 sm:px-6">
    <Link href={publicProjectPath(`${base}/prehled`)} className="text-sm underline underline-offset-4">Zpět na přehled webu</Link>
    <header className="space-y-2">
      <h1 className="text-2xl font-semibold tracking-tight">Dobít kredit na AI úpravy</h1>
      <p className="text-sm text-muted-foreground">Jednorázová platba pro tento web. Dokoupený kredit se čerpá po vyčerpání tarifu a nepropadá na konci měsíce.</p>
    </header>
    {notice && <p role="status" className="rounded-md border bg-muted p-3">{notice}</p>}
    {invoice && <a className="inline-block underline underline-offset-4" href={invoice} target="_blank" rel="noopener noreferrer">Otevřít fakturu ve Stripe</a>}
    {checking ? (!notice && <p role="status">Ověřujeme platbu…</p>) : <form onSubmit={checkout} className="cms-panel space-y-5 rounded-xl border p-4 sm:p-6">
      <fieldset className="space-y-3" disabled={pending}>
        <legend className="font-semibold">Výše dobití</legend>
        <div className="flex flex-wrap gap-2">
          {[100, 250, 500, 1000].map(value => <Button key={value} type="button" size="sm" variant={Number(amount) === value ? "default" : "outline"} onClick={() => setAmount(String(value))}>{value} Kč</Button>)}
        </div>
        <label className="block space-y-1 text-sm">
          <span>Částka bez DPH (Kč)</span>
          <Input name="amount" type="number" min={100} max={10000} step="1" required value={amount} onChange={event => setAmount(event.target.value)} />
        </label>
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-2" disabled={pending}>
        <legend className="mb-2 font-semibold">České fakturační údaje</legend>
        {[
          ["name", "Jméno nebo název firmy", "", "organization"],
          ["street", "Ulice a číslo popisné", "", "address-line1"],
          ["city", "Město", "", "address-level2"],
          ["postal", "PSČ", "[0-9]{3} ?[0-9]{2}", "postal-code"],
          ["ico", "IČO (volitelné)", "[0-9]{8}", "off"],
          ["dic", "DIČ (volitelné)", "[Cc][Zz][0-9]{8,10}", "off"],
        ].map(([name, label, pattern, autoComplete]) => <label key={name} className="block space-y-1 text-sm">
          <span>{label}</span>
          <Input name={name} required={!["ico", "dic"].includes(name)} pattern={pattern || undefined} maxLength={140} autoComplete={autoComplete} />
        </label>)}
        <label className="flex items-start gap-2 text-sm sm:col-span-2"><input className="mt-1" type="checkbox" required /> Potvrzuji, že fakturační adresa je v Česku.</label>
      </fieldset>
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">DPH 21 % · {money(Number(amount) * 0.21)}</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={pending || !api}>{pending ? "Otevírám Stripe…" : `Pokračovat k platbě · ${money(Number(amount) * 1.21)}`}</Button>
      </div>
    </form>}
  </main>;
}
