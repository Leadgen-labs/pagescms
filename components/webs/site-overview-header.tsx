import type { ReactNode } from "react";
import { LayoutDashboard } from "lucide-react";

export function SiteOverviewHeader({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="cms-title-row cms-overview-header">
    <h1 className="cms-page-heading"><LayoutDashboard aria-hidden />{title}</h1>
    {children && <div className="cms-overview-actions">{children}</div>}
  </div>;
}
