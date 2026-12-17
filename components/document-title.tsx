"use client";

import { useLanguage } from "@/contexts/language-context";
import { translateUiText } from "@/lib/ui-translations";
import { useEffect } from "react";

const APP_TITLE = "CMS";

export const formatDocumentTitle = (title?: string | null) =>
  title ? `${title} | ${APP_TITLE}` : APP_TITLE;

export function DocumentTitle({
  title,
}: {
  title?: string | null;
}) {
  const { language } = useLanguage();
  useEffect(() => {
    document.title = formatDocumentTitle(title?.split(" | ").map(part => translateUiText(part, language)).join(" | "));
  }, [title, language]);

  return null;
}
