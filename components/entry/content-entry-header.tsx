"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { Button } from "@/components/ui/button";

export function ContentEntryHeader({ backHref, title, marker, children }: {
  backHref: string;
  title: string;
  marker?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  return <div data-content-entry-header className="cms-title-row min-w-0">
    <div className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-auto">
      <Button asChild variant="ghost" size="icon-sm" className="shrink-0" aria-label={t("Zpět na seznam", "Back to list")}>
        <Link href={backHref}><ArrowLeft aria-hidden="true" /></Link>
      </Button>
      <div className="flex min-w-0 items-center gap-2 leading-tight">
        {marker}
        <h1 className="min-w-0 wrap-anywhere text-[21px] font-semibold tracking-tight">{title}</h1>
      </div>
    </div>
    {children && <div className="flex min-w-0 flex-wrap items-center gap-1.5 max-[359px]:gap-1">{children}</div>}
  </div>;
}
