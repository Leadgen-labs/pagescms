import type { ReportContext, ReportRect } from "@/lib/webs/issue-report/contract";
import { useUi } from "@/components/use-ui";

const size = ({ width, height }: { width: number; height: number }) => String(width) + " × " + height + " px";
const rect = (value: ReportRect) => size(value) + " · x " + value.x + ", y " + value.y;

export function ReportTechnicalDetails({ context }: { context: ReportContext }) {
  const t = useUi();
  const { browser, build, element, preview, region, time, viewport } = context;
  const rows = [
    [t("Preview URL"), preview?.url],
    [t("HTML element at the center"), element?.tag ? "<" + element.tag + ">" : undefined],
    [t("Location in the HTML"), element?.selector],
    [t("Element bounds"), element && rect(element.bounds)],
    [t("Selected area"), region && rect(region)],
    [t("Viewport"), size(viewport)],
    [t("Scroll position"), "x " + viewport.scrollX + ", y " + viewport.scrollY + " px"],
    [t("Report browser"), browser],
    [t("Captured at"), new Date(time).toLocaleString()],
    [t("Site revision"), build],
    [t("Preview deployment"), preview?.deployment],
  ];
  return <details className="webs-report-technical">
    <summary>{t("Technical details are included automatically")}</summary>
    <dl>{rows.map(([label,value]) => value ? <div key={label}><dt>{label}</dt><dd>{value}</dd></div> : null)}</dl>
  </details>;
}
