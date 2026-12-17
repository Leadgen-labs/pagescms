import "server-only";
import type { ClientDnsRecords } from "@/components/webs/client-launch-dns";

export type ManualDnsResult = "matching" | "pending" | "unavailable";

const dnsName = (value: string) => value.trim().toLowerCase().replace(/\.$/, "");

export async function checkLaunchDns(records?: ClientDnsRecords | null): Promise<ManualDnsResult> {
  if (!records?.host || !records.values?.length || (records.type !== "NS" && records.type !== "CNAME")) {
    return "unavailable";
  }
  const host = dnsName(records.host);
  const expected = new Set(records.values.map(dnsName));
  const type = records.type === "NS" ? 2 : 5;
  const url = new URL("https://cloudflare-dns.com/dns-query");
  url.search = new URLSearchParams({ name: host, type: records.type }).toString();
  try {
    const response = await fetch(url, {
      headers: { accept: "application/dns-json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return "unavailable";
    const body = await response.json() as { Status?: number; Answer?: { name: string; type: number; data: string }[] };
    if (body.Status === 3) return "pending";
    if (body.Status !== 0) return "unavailable";
    const actual = new Set((body.Answer ?? []).filter(record =>
      record.type === type && dnsName(record.name) === host).map(record => dnsName(record.data)));
    return actual.size === expected.size && [...expected].every(value => actual.has(value)) ? "matching" : "pending";
  } catch {
    return "unavailable";
  }
}
