"use client";

import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import { openAnnotations } from "@/lib/webs/site-navigation";

export function EditorAnnotationAction({ path, source, reviewUrl, disabled }: { path?: string; source?: string; reviewUrl?: string; disabled?: boolean }) {
  const { t } = useLanguage();
  return <Button type="button" size="sm" variant="outline" disabled={disabled}
    onClick={() => openAnnotations(path, reviewUrl, source)}>
    <MessageSquare aria-hidden />{t("Anotace na webu", "Annotate website")}
  </Button>;
}
