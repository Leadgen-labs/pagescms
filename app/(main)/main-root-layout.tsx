"use client";

import Link from "next/link";
import { LayoutDashboard, ShieldCheck, UsersRound } from "lucide-react";
import { LanguageSwitcher } from "@/components/webs/language-switcher";
import { AdminButton } from "@/components/admin-button";
import { About } from "@/components/about";
import { CmsChrome } from "@/components/cms-chrome";
import { useLanguage } from "@/contexts/language-context";
import { Sidebar, SidebarContent, SidebarGroup, SidebarGroupLabel, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";

function AdminNavigation({ selected }: { selected: "portfolio" | "users" }) {
  const { t } = useLanguage();
  const { setOpenMobile } = useSidebar();
  return <Sidebar mobileInline className="editorial-sidebar">
    <SidebarContent>
      <SidebarGroup>
        <SidebarMenu><SidebarMenuItem>
          <SidebarMenuButton asChild isActive={selected === "portfolio"}>
            <Link href="/admin/weby" aria-current={selected === "portfolio" ? "page" : undefined} onClick={() => setOpenMobile(false)}><ShieldCheck aria-hidden />{t("Portfolio webů", "Website portfolio")}</Link>
          </SidebarMenuButton>
        </SidebarMenuItem></SidebarMenu>
      </SidebarGroup>
      <SidebarGroup>
        <SidebarGroupLabel>{t("Správa", "Administration")}</SidebarGroupLabel>
        <SidebarMenu><SidebarMenuItem>
          <SidebarMenuButton asChild isActive={selected === "users"}>
            <Link href="/admin" aria-current={selected === "users" ? "page" : undefined} onClick={() => setOpenMobile(false)}><UsersRound aria-hidden />{t("Správa uživatelů", "User administration")}</Link>
          </SidebarMenuButton>
        </SidebarMenuItem></SidebarMenu>
      </SidebarGroup>
      <SidebarGroup>
        <SidebarGroupLabel>{t("Klientská redakce", "Editorial workspace")}</SidebarGroupLabel>
        <SidebarMenu><SidebarMenuItem><SidebarMenuButton asChild>
          <Link href="/" onClick={() => setOpenMobile(false)}><LayoutDashboard aria-hidden />{t("Moje weby", "My websites")}</Link>
        </SidebarMenuButton></SidebarMenuItem></SidebarMenu>
      </SidebarGroup>
    </SidebarContent>
  </Sidebar>;
}

export function MainRootLayout({
  children,
  adminSection,
  section,
}: {
  children: React.ReactNode;
  adminSection?: "portfolio" | "users";
  section?: "websites" | "account";
}) {
  const { t } = useLanguage();
  if (adminSection) return <SidebarProvider className="cms-project" style={{ "--sidebar-width": "12rem" } as React.CSSProperties}>
    <CmsChrome menu={<SidebarTrigger menuIcon id="cms-navigation-toggle" className="cms-chrome-control shrink-0" />} context={t("Superadmin", "Superadmin")}
      section={adminSection === "portfolio" ? t("Portfolio webů", "Website portfolio") : t("Správa uživatelů", "User administration")} />
    <div className="cms-shell-body">
      <AdminNavigation selected={adminSection} />
      <SidebarInset className="cms-workspace"><div className="cms-page">{children}</div></SidebarInset>
    </div>
  </SidebarProvider>;

  return <div className="cms-project flex min-h-svh">
    <CmsChrome section={section === "account" ? t("Nastavení účtu", "Account settings") : t("Moje weby", "My websites")} actions={
      <><div className="hidden items-center gap-2 sm:flex"><About /><LanguageSwitcher /><AdminButton /></div></>
    } />
    <div className="flex flex-wrap items-center justify-end gap-2 px-3 py-2 sm:hidden"><About /><LanguageSwitcher /><AdminButton /></div>
    <main className="cms-workspace mx-2 flex-1"><div className="cms-page">{children}</div></main>
  </div>;
}
