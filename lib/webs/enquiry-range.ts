export const durations = { "24h": 1, "7d": 7, "30d": 30 };
export type Period = keyof typeof durations | "custom" | "";
export type InboxFilters = { period: Period; until: string; from: string; to: string; status: string };
export const emptyFilters: InboxFilters = { period: "", until: "", from: "", to: "", status: "" };

const dayMs = 86400000;
const prague = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function midnight(day: string, next = false) {
  const target = Date.parse(day + "T00:00:00Z") + (next ? dayMs : 0);
  let instant = target;
  for (let i = 0; i < 3; i++) {
    const local = prague.format(instant).replace(" ", "T");
    instant += target - Date.parse(local + "Z");
  }
  return new Date(instant).toISOString();
}

export function enquiryRange({ period, until, from, to }: InboxFilters) {
  if (period === "custom") return {
    from: from ? midnight(from) : undefined, to: to ? midnight(to, true) : undefined,
  };
  if (!period || !until) return {};
  return { from: new Date(Date.parse(until) - durations[period] * dayMs).toISOString(), to: until };
}

export function readInboxFilters(params: Record<string, string | string[] | undefined>): InboxFilters {
  const { period, until, status } = params;
  const day = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value) ? value : "";
  const from = day(params.from), to = day(params.to);
  const preset = typeof period === "string" && Object.hasOwn(durations, period) ? period as keyof typeof durations : "";
  return {
    period: preset || (from || to || period === "custom" ? "custom" : ""),
    until: preset ? (typeof until === "string" && /^\d{4}-/.test(until) && Number.isFinite(Date.parse(until))
      ? new Date(until).toISOString() : new Date().toISOString()) : "",
    from, to,
    status: typeof status === "string" && ["received","processing","accepted","rejected","validation_error","delivery_error","unknown"].includes(status) ? status : "",
  };
}
