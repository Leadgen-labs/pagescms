"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { Button } from "@/components/ui/button";

export function ContentEntryHeader({ backHref, title, marker, children, splitDraft }: {
  backHref: string;
  title: string;
  marker?: ReactNode;
  splitDraft?: boolean;
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  return <div data-content-entry-header data-split-draft={splitDraft || undefined} className="cms-entry-heading">
    <div className="cms-entry-heading-title">
      <Button asChild variant="ghost" size="icon-sm" className="cms-entry-back" aria-label={t("Zpět na seznam", "Back to list")}>
        <Link href={backHref}><ArrowLeft aria-hidden="true" /></Link>
      </Button>
      <div className="flex min-w-0 items-center gap-2 leading-tight">
        {marker}
        <h1 className="min-w-0 wrap-anywhere">{title}</h1>
      </div>
    </div>
    {children && <div className="cms-entry-heading-actions">{children}</div>}
  </div>;
}
