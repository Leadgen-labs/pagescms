import type { ReportContext, ReportDestination, ReportSubmission } from "@/lib/webs/issue-report/contract";

export const protocol = "webs-report-preview-v1";
export type PreviewContext = NonNullable<ReportContext["preview"]> & { revision: string };
export type Bootstrap = { pages?: string[]; draftKey?: string; draftScope: string; destination: ReportDestination | null; preview?: PreviewContext };
export type Reply = { status: number; data: Record<string, unknown> };
export type Operation = { op: "submit"; report: ReportSubmission } | { op: "remove"; id: string };
export type Transport = (payload: object) => Promise<Reply>;
type PreviousText = { id: string; title: string; description: string; pathname: string; page?: string };
export type PreviousReport = PreviousText & (
  { kind: "draft" } | { kind: "applied"; context: ReportContext; hasImage: boolean }
);

// Better Auth uses this same-origin storage signal for sign-out in other tabs.
export function reportSignedOut(event: StorageEvent) {
  if (event.key !== "better-auth.message" || !event.newValue) return false;
  try {
    const signal = JSON.parse(event.newValue);
    return signal?.event === "session" && signal?.data?.trigger === "signout";
  } catch { return false; }
}
