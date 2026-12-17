"use client";

import { UiText } from "@/components/ui-text";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useConfig } from "@/contexts/config-context";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

export default function Page() {
  const { config } = useConfig();
  const router = useRouter();
  const [error, setError] = useState(false);

  useEffect(() => {
    // Weby agentury (obsahová repa webs-obsah-*) začínají přehledem: co je hotové a návod.
    if (config?.repo.startsWith("webs-obsah-")) {
      router.replace(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/prehled`);
    } else if (config?.object.content?.[0]) {
      router.replace(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/${config.object.content[0].type}/${config.object.content[0].name}`);
    } else if (config?.object.media?.[0]) {
      router.replace(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/media/${config.object.media[0].name}`);
    } else {
      setError(true);
    }
  }, [config, router]);

  if (!error) return null;

  return (
    <Empty className="absolute inset-0 border-0 rounded-none">
      <EmptyHeader>
        <EmptyTitle><UiText text={"Website unavailable"} /></EmptyTitle>
        <EmptyDescription><UiText text={"This website is unavailable. Please contact support."} /></EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
