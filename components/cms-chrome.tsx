"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Moon, PanelLeft, Sun } from "lucide-react";
import { About } from "@/components/about";
import { LanguageSwitcher } from "@/components/webs/language-switcher";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTheme } from "next-themes";
import { useLanguage } from "@/contexts/language-context";
import { useUser } from "@/contexts/user-context";
import { accountLabel } from "@/lib/account-label";

export function CmsMark() {
  return <span className="cms-mark" aria-hidden="true"><PanelLeft size={15} strokeWidth={1.7} /></span>;
}

export function CmsChrome({ menu, context, section, parentSection, actions, accountTools }: {
  menu?: ReactNode; context?: ReactNode; section?: ReactNode; parentSection?: ReactNode; actions?: ReactNode; accountTools?: ReactNode;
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
      {parentSection && <span className="cms-crumb-context"><span className="cms-crumb-divider" aria-hidden="true">/</span>{parentSection}</span>}
      {section && <span className="cms-crumb-current" aria-current="page"><span className="cms-crumb-divider" aria-hidden="true">/</span><span>{section}</span></span>}
    </nav>
    <div className="cms-chrome-actions">
      {actions}
      <button type="button" className="cms-chrome-control" title={t("Přepnout režim zobrazení", "Toggle color mode")} aria-label={t("Přepnout režim zobrazení", "Toggle color mode")} onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
        <Moon className="size-4 dark:hidden" aria-hidden="true" /><Sun className="hidden size-4 dark:block" aria-hidden="true" />
      </button>
      {user && <Popover>
        <PopoverTrigger className="cms-account" aria-label={t("Účet a předvolby", "Account and preferences")} title={name}>{initials || "M"}</PopoverTrigger>
        <PopoverContent align="end" className="cms-account-menu w-56 p-2" aria-label={t("Účet a předvolby", "Account and preferences")}>
          <div className="grid">
            <Link href="/">{t("Moje weby", "My websites")}</Link>
            {user.isAdmin && <Link href="/admin/weby">{t("Superadmin", "Superadmin")}</Link>}
            <Link href="/settings">{t("Nastavení účtu", "Account settings")}</Link>
            {accountTools}
          </div>
          <div className="mt-1 flex items-center justify-between border-t pt-2"><LanguageSwitcher /><About /></div>
        </PopoverContent>
      </Popover>}
    </div>
  </header>;
}
