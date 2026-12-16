"use client";

import { useState } from "react";
import { useLanguage } from "@/contexts/language-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "@/components/localized-toast";
import { getClientInvitation, cancelClientInvitation, inviteClient } from "@/lib/actions/client-invitation";

export function ClientInvitation({ owner, repo }: { owner: string; repo: string }) {
  const { t, language } = useLanguage();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState<Awaited<ReturnType<typeof getClientInvitation>>>();
  const [priceOption, setPriceOption] = useState("standard");
  const [error, setError] = useState("");

  async function change(next: boolean) {
    setOpen(next);
    if (!next) return;
    setError("");
    setInvite(undefined);
    try {
      const current = await getClientInvitation(owner, repo);
      setInvite(current);
      setPriceOption(current?.monthlyPrice === 29900 ? "discount" : (current?.monthlyPrice == null || current.monthlyPrice === 39900) ? "standard" : "custom");
    }
    catch { setError(t("Pozvánku se nepodařilo načíst.", "Could not load invitation.")); }
  }

  async function submit(data?: FormData) {
    setBusy(true);
    setError("");
    try {
      if (data) await inviteClient(owner, repo, invite?.id ?? null, data);
      else if (!invite || !await cancelClientInvitation(owner, repo, invite.id)) throw new Error();
      toast.success(data ? t("Pozvánka klientovi byla odeslána.", "Client invitation sent.") : t("Pozvánka zrušena.", "Invitation cancelled."));
      setOpen(false);
    } catch {
      setError(t("Akci se nepodařilo dokončit. Ověřte údaje a stav pozvánky.", "Could not complete the action. Check the details and invitation status."));
    } finally { setBusy(false); }
  }

  const fields = [
    ["email", "E-mail klienta", "Client email", 254],
    ["company", "Název firmy", "Company name", 200],
    ["registration", "IČO", "Company ID", 40],
    ["vat", "DIČ (nepovinné)", "VAT ID (optional)", 40],
    ["address", "Sídlo včetně PSČ a země", "Registered address with postcode and country", 300],
  ] as const;

  return <Dialog open={open} onOpenChange={next => { if (!busy) void change(next); }}>
    <DialogTrigger asChild><Button variant="outline">{t("Pozvat klienta", "Invite client")}</Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{t("Pozvat klienta", "Invite client")}</DialogTitle>
        <DialogDescription>{invite?.acceptedAt
          ? t("Klient již přijal obchodní podmínky.", "The client has accepted the terms.")
          : t("Klient ověří e-mail, zkontroluje údaje a potvrdí obchodní podmínky. Přístup správce získá po potvrzení platby.", "The client verifies their email, reviews the details and accepts the terms. Manager access unlocks after payment.")}</DialogDescription>
      </DialogHeader>
      {invite === undefined ? !error && t("Načítání…", "Loading…") :
        <form className="grid gap-3" onSubmit={event => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }}>
          {fields.map(([name, cs, en, max]) => <label key={name} className="grid gap-1 text-sm">{t(cs,en)}
            <Input required={name !== "vat"} maxLength={max} name={name} type={name === "email" ? "email" : "text"} defaultValue={invite?.[name]} readOnly={!!invite?.acceptedAt} />
          </label>)}
          <label className="grid gap-1 text-sm">{t("Jazyk pozvánky", "Invitation language")}
            <select className="h-9 rounded-md border bg-background px-2" name="language" disabled={!!invite?.acceptedAt} defaultValue={invite?.language ?? language}>
              <option value="cs">Čeština</option><option value="en">English</option>
            </select>
          </label>
          <fieldset className="grid gap-2 rounded-lg border p-3 text-sm" disabled={Boolean(invite?.acceptedAt)}>
            <legend className="px-1 font-medium">{t("Měsíční cena · Samostatné úpravy", "Monthly price · Self-managed")}</legend>
            {[
              ["standard", t("Běžná cena · 399 Kč", "Standard price · CZK 399")],
              ["discount", t("Zvýhodněná cena · 299 Kč", "Special price · CZK 299")],
              ["custom", t("Vlastní cena", "Custom price")],
            ].map(([value, label]) => <label key={value} className="flex items-center gap-2">
              <input type="radio" name="priceOption" value={value} checked={priceOption === value} onChange={() => setPriceOption(value)} />
              {label}
            </label>)}
            {priceOption === "custom" && <label className="grid gap-1">
              {t("Cena v Kč za měsíc", "Monthly price in CZK")}
              <Input name="customPrice" required inputMode="decimal" placeholder="319,20" defaultValue={invite?.monthlyPrice ? String(invite.monthlyPrice / 100) : ""} />
            </label>}
          </fieldset>
          {invite?.acceptedAt ? <p>{invite.acceptedAt.toLocaleString(language)} · {invite.termsVersion}</p> : <>
            {invite && <p className="text-sm">{t("Platnost do", "Valid until")} {invite.expiresAt.toLocaleString(language)}. {t("Nová pozvánka zneplatní původní odkaz.", "Resending invalidates the old link.")}</p>}
            <DialogFooter>
              {invite && <Button type="button" disabled={busy} variant="outline" onClick={() => void submit()}>{t("Zrušit pozvánku","Cancel invitation")}</Button>}
              <Button type="submit" disabled={busy}>{invite ? t("Odeslat znovu","Resend") : t("Odeslat pozvánku","Send invitation")}</Button>
            </DialogFooter>
          </>}
        </form>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </DialogContent>
  </Dialog>;
}
