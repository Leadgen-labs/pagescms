import "server-only";
import { domainToASCII } from "node:url";
import { unstable_cache } from "next/cache";
import type { DnsProvider } from "@/lib/webs/dns-guides";

type Registrar = { name: string; provider: DnsProvider | null };
type RdapEntity = { roles?: string[]; handle?: string; vcardArray?: [string, Array<[string, unknown, string, unknown]>] };
const czRegistrar = new Map<string, DnsProvider>([
  ["REG-WEDOS", "vedos"], ["REG-INTERNET-CZ", "forpsi"], ["REG-WEBGLOBE", "webglobe"],
  ["REG-ACTIVE24", "active24"], ["REG-WEBSUPPORT", "websupport"], ["REG-ZONER", "czechia"], ["REG-THINLINE", "cesky-hosting"],
]);
const registrarNames = new Map<string, DnsProvider>([
  ["wedos internet as", "vedos"], ["vedos internet as", "vedos"], ["wedos as", "vedos"],
  ["internet cz as", "forpsi"], ["internet cz a s", "forpsi"], ["forpsi", "forpsi"],
  ["webglobe sro", "webglobe"], ["active 24 sro", "active24"], ["websupport sro", "websupport"],
  ["zoner as", "czechia"], ["thinline sro", "cesky-hosting"],
]);

async function registryBase(host: string, signal: AbortSignal) {
  if (host.endsWith(".cz")) return new URL("https://rdap.nic.cz/");
  // IANA publishes authoritative registry bases for each public suffix in its RDAP bootstrap.
  const response = await fetch("https://data.iana.org/rdap/dns.json", {
    redirect: "error", next: { revalidate: 86400 }, signal,
  });
  if (!response.ok) throw new Error("RDAP bootstrap unavailable");
  const data = await response.json() as { services?: [string[], string[]][] };
  const suffixMatches = (data.services ?? []).flatMap(([suffixes, urls]) =>
    suffixes.filter(suffix => host.endsWith("." + suffix)).map(suffix => ({ suffix, urls })));
  const closest = suffixMatches.sort((a, b) => b.suffix.length - a.suffix.length)[0];
  for (const raw of closest?.urls ?? []) {
    const url = new URL(raw);
    if (url.protocol === "https:" && !url.port && !url.username && !url.password &&
      /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(url.hostname)) return url;
  }
  return null;
}

const lookup = unstable_cache(async (host: string): Promise<Registrar | null> => {
  const signal = AbortSignal.timeout(3000);
  const url = await registryBase(host, signal);
  if (!url) return null;
  url.pathname = url.pathname.replace(/\/?$/, "/") + "domain/" + host;
  url.search = "";
  url.hash = "";
  const response = await fetch(url, { redirect: "error", cache: "no-store", signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("RDAP registry unavailable");
  const result = await response.json() as { entities?: RdapEntity[] };
  const registrar = result.entities?.find(entity => entity.roles?.includes("registrar"));
  const fullName = registrar?.vcardArray?.[1]?.find(field => field[0] === "fn" && typeof field[3] === "string")?.[3];
  const name = typeof fullName === "string" ? fullName.trim().slice(0, 100) : "";
  const normalized = name.toLowerCase().replace(/\./g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const provider = (host.endsWith(".cz") && registrar?.handle ? czRegistrar.get(registrar.handle.toUpperCase()) : undefined) ??
    registrarNames.get(normalized) ?? null;
  return name || provider ? { name, provider } : null;
}, ["mobilut-dns-registrar"], { revalidate: 3600 });

export async function getDnsRegistrar(value: unknown): Promise<Registrar | null> {
  if (typeof value !== "string" || value.length > 253) return null;
  const host = domainToASCII(value.trim()).toLowerCase().replace(/\.$/, "");
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(host)) return null;
  return lookup(host).catch(() => null);
}
