"use client";

import { useState } from "react";
import { useLanguage } from "@/contexts/language-context";
import { Button } from "@/components/ui/button";
import { InvitationCompanyFields } from "@/components/invitation-company-fields";
import { Input } from "@/components/ui/input";
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "@/components/localized-toast";
import { getClientInvitation, cancelClientInvitation, inviteClient } from "@/lib/actions/client-invitation";

export function ClientInvitation({ owner, repo }: { owner: string; repo: string }) {
  const { t, language } = useLanguage();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState<Awaited<ReturnType<typeof getClientInvitation>>>();
  const invite = details?.invitation;
  const [error, setError] = useState("");

  async function change(next: boolean) {
    setOpen(next);
    if (!next) return;
    setError("");
    setDetails(undefined);
    try { setDetails(await getClientInvitation(owner, repo)); }
    catch { setError(t("Pozvánku se nepodařilo načíst.", "Could not load invitation.")); }
  }

  async function submit(data?: FormData) {
    setBusy(true);
    setError("");
    try {
      if (data) {
        const result = await inviteClient(owner, repo, invite?.id ?? null, data);
        if (result?.checkoutNotReady) {
          setError(result.domainUnavailable
            ? t("Doménu už používá jiný web nebo je přiřazená k rozpracované platbě.", "The domain is already used by another website or assigned to an open checkout.")
            : t("Pro tento web a e-mail klienta zatím není připravená platba. Pozvánka nebyla odeslána.", "Payment is not ready for this website and client email. The invitation was not sent."));
          return;
        }
      } else if (!invite || !await cancelClientInvitation(owner, repo, invite.id)) throw new Error();
      toast.success(data ? t("Pozvánka klientovi byla odeslána.", "Client invitation sent.") : t("Pozvánka zrušena.", "Invitation cancelled."));
      setOpen(false);
    } catch {
      setError(t("Akci se nepodařilo dokončit. Ověřte údaje a stav pozvánky.", "Could not complete the action. Check the details and invitation status."));
    } finally { setBusy(false); }
  }

  return <Dialog open={open} onOpenChange={next => { if (!busy) void change(next); }}>
    <DialogTrigger asChild><Button variant="outline">{t("Pozvat klienta", "Invite client")}</Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{t("Pozvat klienta", "Invite client")}</DialogTitle>
        <DialogDescription>{invite?.acceptedAt
          ? t("Klient již přijal obchodní podmínky.", "The client has accepted the terms.")
          : t("Klient ověří e-mail, zkontroluje údaje a potvrdí obchodní podmínky. Přístup správce získá po potvrzení platby.", "The client verifies their email, reviews the details and accepts the terms. Manager access unlocks after payment.")}</DialogDescription>
      </DialogHeader>
      {details === undefined ? !error && t("Načítání…", "Loading…") :
        <form className="grid gap-3" onSubmit={event => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }}>
          <label className="grid gap-1 text-sm">{t("E-mail klienta", "Client email")}
            <Input required type="email" name="email" maxLength={254} defaultValue={invite?.email} readOnly={Boolean(invite?.acceptedAt)} />
          </label>
          <InvitationCompanyFields initial={invite} readOnly={Boolean(invite?.acceptedAt)} />
          {details.domain ? <p className="break-all text-sm">
            {t("Doména webu", "Website domain")} <strong>{details.domain}</strong>
          </p> : <label className="grid gap-1 text-sm">{t("Doména webu", "Website domain")}
            <Input required name="domain" inputMode="url" maxLength={253} placeholder="firma.cz" autoCapitalize="none"
              spellCheck={false} readOnly={Boolean(invite?.acceptedAt)} />
          </label>}
          <label className="grid gap-1 text-sm">{t("Jazyk pozvánky", "Invitation language")}
            <select className="h-9 rounded-md border bg-background px-2" name="language" disabled={!!invite?.acceptedAt} defaultValue={invite?.language ?? language}>
              <option value="cs">Čeština</option><option value="en">English</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">{t("Měsíční cena za samostatné úpravy bez DPH", "Self-managed monthly price excluding VAT")}
            <select className="h-9 rounded-md border bg-background px-2" name="monthlyPrice"
              disabled={Boolean(invite?.acceptedAt)} defaultValue={String(invite?.monthlyPrice ?? "")}>
              <option value="">{t("Cena projektu", "Project price")}</option>
              <option value="29900">{t("Zvýhodněný web · 299 Kč", "Special rate · CZK 299")}</option>
              <option value="31920">{t("Sleva z pozvánky 20 % · 319,20 Kč", "20% invitation discount · CZK 319.20")}</option>
            </select>
          </label>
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
