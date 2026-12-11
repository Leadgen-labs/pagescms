"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Moon, PanelLeft, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useLanguage } from "@/contexts/language-context";
import { useUser } from "@/contexts/user-context";
import { accountLabel } from "@/lib/account-label";

export function CmsMark() {
  return <span className="cms-mark" aria-hidden="true"><PanelLeft size={15} strokeWidth={1.7} /></span>;
}

export function CmsChrome({ menu, context, section, actions }: {
  menu?: ReactNode; context?: ReactNode; section?: ReactNode; actions?: ReactNode;
}) {
  const { t } = useLanguage();
  const { user } = useUser();
  const { resolvedTheme, setTheme } = useTheme();
  const name = user ? accountLabel(user) : "";
  const initials = name.trim().split(/[\s@._-]+/).slice(0, 2).map(part => part.at(0)?.toUpperCase()).join("");

  return <header className="cms-chrome" data-cms-chrome>
    {menu}
    <nav className="cms-breadcrumbs" aria-label={t("Drobečková navigace", "Breadcrumbs")}>
      <Link href="/" className="cms-brand"><CmsMark /><span>{t("Administrace", "Dashboard")}</span></Link>
      {context && <span className="cms-crumb-context"><span className="cms-crumb-divider" aria-hidden="true">/</span>{context}</span>}
      {section && <span className="cms-crumb-current" aria-current="page"><span className="cms-crumb-divider" aria-hidden="true">/</span><span>{section}</span></span>}
    </nav>
    <div className="cms-chrome-actions">
      {actions}
      <button type="button" className="cms-chrome-control" title={t("Přepnout režim zobrazení", "Toggle color mode")} aria-label={t("Přepnout režim zobrazení", "Toggle color mode")} onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
        <Moon className="size-4 dark:hidden" aria-hidden="true" /><Sun className="hidden size-4 dark:block" aria-hidden="true" />
      </button>
      {user && <Link href="/settings" className="cms-account" aria-label={t("Nastavení účtu", "Account settings")} title={name}>{initials || "M"}</Link>}
    </div>
  </header>;
}
