import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function OnboardingWebsitePreview({ href, children, en = false }: {
  href: string;
  children?: ReactNode;
  en?: boolean;
}) {
  return <figure className="cms-panel mb-4 overflow-hidden" aria-label={en ? "Website preview" : "Náhled webu"}>
    <figcaption className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
      <strong className="text-sm">{en ? "Homepage preview" : "Náhled úvodní sekce"}</strong>
      <Button asChild size="sm" variant="outline">
        <a href={href} target="_blank" rel="noreferrer">
          {en ? "View website" : "Zobrazit web"} <ArrowUpRight aria-hidden />
        </a>
      </Button>
    </figcaption>
    {children && <div className="border-t">{children}</div>}
  </figure>;
}
