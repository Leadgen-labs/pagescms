"use client";

import { useUi } from "@/components/use-ui";
import { use } from "react";
import { useSearchParams } from "next/navigation";
import { Entry } from "@/components/entry/entry";
import { useConfig } from "@/contexts/config-context";

export default function Page({
  params
}: {
  params: Promise<{
    owner: string;
    repo: string;
    branch: string;
    name: string;
    path: string;
  }>
}) {
  const ui = useUi();
  const resolvedParams = use(params);
  const { config } = useConfig();
  if (!config) throw new Error("Configuration not found.");
  const searchParams = useSearchParams();
  const parent = searchParams.get("parent") || undefined;
  const schemaName = decodeURIComponent(resolvedParams.name);

  const title = schemaName.startsWith("blog-") ? "Nový článek" : schemaName.startsWith("kategorie-") ? "Nová kategorie" : "New entry";

  return (
    <>
      <Entry name={schemaName} title={ui(title)} parent={parent}/>
    </>
  );
}
