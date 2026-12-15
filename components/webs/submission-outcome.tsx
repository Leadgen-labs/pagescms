"use client";

import { useLanguage } from "@/contexts/language-context";

const reasons = {
  timeout: ["Vypršel čas při předání", "Delivery timed out"],
  configuration: ["Chyba nastavení integrace", "Integration configuration error"],
  connection: ["Spojení s integrací selhalo", "Could not connect to integration"],
  invalid_response: ["Neúplná odpověď integrace", "Incomplete integration response"],
  access_denied: ["Integrace odmítla přístup", "Integration denied access"],
  request_declined: ["Integrace odmítla požadavek", "Integration declined the request"],
  rate_limit: ["Překročen limit požadavků", "Request limit exceeded"],
  upstream: ["Chyba serveru integrace", "Integration server error"],
  email: ["E-mail se nepodařilo odeslat", "Email could not be sent"],
  integration: ["Předání integraci selhalo", "Integration delivery failed"],
} as const;

export type DeliveryFailure = { code: keyof typeof reasons; httpStatus?: number; integration?: "paldock" };

export function SubmissionOutcome({ status, label, failure }: {
  status: string;
  label: string;
  failure?: DeliveryFailure | null;
}) {
  const { t } = useLanguage();
  if (status !== "delivery_error") return <>{label}</>;

  const reason = failure && Object.hasOwn(reasons, failure.code) ? reasons[failure.code] : undefined;
  return <div className="space-y-0.5">
    <div className="font-medium text-destructive">{t("Nedoručeno", "Undelivered")}</div>
    <div className="text-xs text-muted-foreground">
      {failure?.integration === "paldock" && <span className="font-medium">{"PalDock · "}</span>}
      {reason ? t(reason[0], reason[1]) : t("Důvod není k dispozici", "Reason unavailable")}
      {failure?.httpStatus && <span className="whitespace-nowrap tabular-nums">{` · HTTP ${failure.httpStatus}`}</span>}
    </div>
  </div>;
}
