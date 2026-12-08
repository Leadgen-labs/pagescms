"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useLanguage } from "@/contexts/language-context";

const query = "(max-width: 767px)";
export const isNarrowEntry = () => window.matchMedia(query).matches;

function subscribe(callback: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

export function EntrySettings({ open, onOpenChange, returnFocus, children }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus?: () => void;
  children: ReactNode;
}) {
  const narrow = useSyncExternalStore(subscribe, isNarrowEntry, () => false);
  const { t } = useLanguage();
  if (!narrow) return <>{children}</>;
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent aria-describedby={undefined} side="right" className="w-[min(100%-1rem,26rem)] gap-0 overflow-y-auto"
      onCloseAutoFocus={returnFocus ? event => { event.preventDefault(); returnFocus(); } : undefined}>
      <SheetHeader className="sr-only"><SheetTitle>{t("Nastavení", "Settings")}</SheetTitle></SheetHeader>
      <div className="px-3 pb-3 pt-12">{children}</div>
    </SheetContent>
  </Sheet>;
}
