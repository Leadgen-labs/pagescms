"use client";

import useSWR from "swr";
import { websiteUrl, type SiteNavigation } from "@/lib/webs/site-navigation";

async function loadNavigation(endpoint: string): Promise<SiteNavigation> {
  const response = await fetch(endpoint, { method: "POST", cache: "no-store" });
  if (!response.ok) throw new Error("Website navigation unavailable");
  const data = await response.json();
  if (!websiteUrl(data?.url) || typeof data?.defaultLocale !== "string" || !Array.isArray(data?.routes)) {
    throw new Error("Invalid website navigation");
  }
  return data;
}

export function useSiteNavigation(base: string | null) {
  return useSWR(base ? `/api${base}/webs-overview?view=navigation` : null, loadNavigation, { revalidateOnFocus: false });
}
