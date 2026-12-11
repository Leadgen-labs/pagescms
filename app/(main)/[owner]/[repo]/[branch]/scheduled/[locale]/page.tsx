"use client";

import { use } from "react";
import { notFound, redirect } from "next/navigation";
import { useConfig } from "@/contexts/config-context";
import { editorialCollection } from "@/lib/editorial-article";
import { publicProjectPath } from "@/lib/project-url";
import { getSchemaByName } from "@/lib/schema";

export default function ScheduledPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  const { config } = useConfig();
  const blog = `blog-${locale}`;
  if (!config || !editorialCollection(config.repo, config.branch, blog)) notFound();

  const section = getSchemaByName(config.object, blog)?.type === "collection"
    ? `collection/${blog}` : `pages/${locale}`;
  redirect(publicProjectPath(`/${config.owner}/${config.repo}/${config.branch}/${section}`) + "?status=scheduled");
}
