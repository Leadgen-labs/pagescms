"use client";

import Link from "next/link";
import { LayoutDashboard, ShieldCheck, UsersRound } from "lucide-react";
import { LanguageSwitcher } from "@/components/webs/language-switcher";
import { AdminButton } from "@/components/admin-button";
import { About } from "@/components/about";
import { CmsChrome } from "@/components/cms-chrome";
import { useLanguage } from "@/contexts/language-context";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";

function AdminNavigation({ selected }: { selected: "portfolio" | "users" }) {
  const { t } = useLanguage();
  const { setOpenMobile } = useSidebar();
  const routes = [
    { key: "portfolio", href: "/admin/weby", icon: ShieldCheck, label: t("Portfolio webů", "Website portfolio") },
    { key: "users", href: "/admin", icon: UsersRound, label: t("Správa uživatelů", "User administration") },
  ];
  return <Sidebar className="editorial-sidebar">
    <SidebarContent>
      <SidebarGroup>
        <SidebarMenu>{routes.map(({ key, href, icon: Icon, label }) => <SidebarMenuItem key={key}>
          <SidebarMenuButton asChild isActive={selected === key}>
            <Link href={href} aria-current={selected === key ? "page" : undefined} onClick={() => setOpenMobile(false)}><Icon aria-hidden />{label}</Link>
          </SidebarMenuButton>
        </SidebarMenuItem>)}</SidebarMenu>
      </SidebarGroup>
      <SidebarGroup>
        <SidebarGroupLabel>{t("Klientská redakce", "Editorial workspace")}</SidebarGroupLabel>
        <SidebarMenu><SidebarMenuItem><SidebarMenuButton asChild>
          <Link href="/" onClick={() => setOpenMobile(false)}><LayoutDashboard aria-hidden />{t("Moje weby", "My websites")}</Link>
        </SidebarMenuButton></SidebarMenuItem></SidebarMenu>
      </SidebarGroup>
    </SidebarContent>
    <SidebarFooter className="flex-row items-center justify-between border-t"><LanguageSwitcher /><About /></SidebarFooter>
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
    <CmsChrome menu={<SidebarTrigger className="cms-chrome-control shrink-0" />} context={t("Superadmin", "Superadmin")}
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
