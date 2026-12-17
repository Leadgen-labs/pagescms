export const REPORT_PRODUCT = "webs";
export const REPORT_TITLE_MAX = 140;
export const REPORT_DESCRIPTION_MAX = 4000;
export const REPORT_IMAGE_BASE64_MAX = 900_000;
export const REPORT_IMAGE_EDGE_MAX = 1600;
export const REPORT_REQUEST_MAX = REPORT_IMAGE_BASE64_MAX + 24_000;
export const REPORT_DRAFT_TTL = 7 * 24 * 60 * 60 * 1000;
export const reportScreens = [
  "overview", "collection", "entry", "media", "file", "submissions", "access",
  "configuration", "actions", "cache", "transfer", "preview",
] as const;
export const reportComponents = ["sidebar", "header", "content", "menu", "dialog", "control"] as const;
export const reportHtmlTags = [
  "a", "article", "aside", "button", "div", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6",
  "header", "iframe", "img", "input", "label", "li", "main", "nav", "ol", "p", "section", "select", "span",
  "svg", "table", "td", "textarea", "th", "tr", "ul", "video",
] as const;
export const reportBrowsers = ["Chrome", "Firefox", "Safari", "Edge", "Other"] as const;
export const reportEnvironments = ["test", "live"] as const;
export type ReportEnvironment = typeof reportEnvironments[number];
export type ReportRect = { x: number; y: number; width: number; height: number };

export type ReportContext = {
  screen: typeof reportScreens[number];
  viewport: { width: number; height: number; scrollX: number; scrollY: number };
  region?: ReportRect;
  element?: { component: typeof reportComponents[number]; bounds: ReportRect; tag?: typeof reportHtmlTags[number]; selector?: string };
  browser: typeof reportBrowsers[number];
  time: string;
  build: string;
  preview?: { site: string; url: string; deployment: string; viewedEnvironment?: "production" };
};

export type ReportDestination = {
  product: typeof REPORT_PRODUCT;
  environment: ReportEnvironment;
  repository: string;
  repositoryId: number;
};

export type ReportSubmission = {
  id: string;
  title: string;
  description: string;
  context: ReportContext;
  image: { png: string; confirmed: true } | null;
  destination: ReportDestination;
};

export type ReportState =
  | "queued" | "creating" | "unknown" | "rejected"
  | "attaching" | "attachment_partial" | "delivered" | "removing" | "removed";

export type ReportResult = {
  id: string;
  state: ReportState;
  retryAt: number;
  issue: { number: number; url: string } | null;
  hasAttachment: boolean;
};

// Captured context uses enumerations only. Reject common URL, credential and
// authorization forms in authored text as well. Arbitrary prose still needs review.
export const unsafeReportText = /https?:|:\/\/|www\.|\b(?:bearer|basic)\s+[a-z0-9+/=_.-]{8,}|\b(?:token|password|secret|authorization|cookie|api[_ -]?key)\s*[:=]\s*\S|\b(?:gh[pousr]_|github_pat_|sk-[a-z0-9])\w+|\beyJ[\w-]+\.[\w-]+\.[\w-]+|[\w.-]+@[\w.-]+\.[a-z]{2,}|[?&][a-z0-9_-]+=/iu;
