"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/language-context";

export function PortfolioMembers({ endpoint }: { endpoint: string }) {
  const { t } = useLanguage();
  const [members, setMembers] = useState<string[]>([]);
  const [member, setMember] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function update(op: string, slug?: string, signal?: AbortSignal) {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ op, member: slug }), signal });
      if (!response.ok) throw new Error("Portfolio operation failed");
      const data = await response.json();
      setMembers(data.members);
      if (op === "portfolio_assign") setMember("");
    } catch {
      if (!signal?.aborted) setError(true);
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void update("portfolio_members", undefined, controller.signal);
    return () => controller.abort();
  }, [endpoint]);

  return <section className="space-y-3 border-t pt-4" aria-labelledby="portfolio-members-title">
    <h3 id="portfolio-members-title" className="font-semibold">{t("Weby v Portfoliu", "Portfolio websites")}</h3>
    <ul className="grid gap-1">{members.map(slug => <li key={slug} className="flex flex-wrap items-center justify-between gap-2">
      <span className="break-all text-sm">{slug}</span>
      <Button variant="outline" type="button" disabled={busy} onClick={() => void update("portfolio_remove", slug)}>
        {t("Odebrat", "Remove")}
      </Button>
    </li>)}</ul>
    <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault();
      if (!busy) void update("portfolio_assign", member.trim().toLowerCase());
    }}>
      <label className="grid gap-1 text-sm">{t("Identifikátor webu v CMS", "CMS website identifier")}
        <Input required value={member} maxLength={63} onChange={event => setMember(event.target.value)} />
      </label>
      <Button type="submit" disabled={busy}>{t("Přiřadit web", "Assign website")}</Button>
    </form>
    {error && <p role="alert" className="text-sm text-destructive">{t(
      "Změnu se nepodařilo uložit. Zkontrolujte identifikátor webu a jeho stávající fakturaci.",
      "Could not save the change. Check the website identifier and its existing billing.",
    )}</p>}
  </section>;
}
