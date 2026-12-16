import { z } from "zod";
import { requireAdminSession } from "@/lib/admin";
import { hasAppOrigin } from "@/lib/base-url";
import { createHttpError, toErrorResponse } from "@/lib/api-error";

const company = z.object({
  ico: z.string().regex(/^\d{8}$/),
  name: z.string().min(1).max(200),
  city: z.string().nullable().optional(),
});
const suggestions = z.object({ companies: z.array(company).max(8) });
const registrySuggestions = z.object({ companies: z.array(z.object({
  id: z.string().regex(/^\d{8}$/),
  name: z.string().min(1).max(200),
  note: z.string().optional().nullable(),
  address: z.string().trim().min(1).max(300).optional(),
})) });
const registryOrigin = "https://virtalist.com";
const registerUrl = "https://adisrws.mfcr.cz/dpr/axis2/services/rozhraniCRPDPH.rozhraniCRPDPHSOAP";
const registerNs = "http://adis.mfcr.cz/rozhraniCRPDPH/";

async function findRegistryMatch(ico: string, registry: "register" | "soletraders", includeAddress = false) {
  const url = new URL(`/api/${registry}/suggest`, registryOrigin);
  url.searchParams.set("q", ico);
  url.searchParams.set("locale", "cs-CZ");
  if (includeAddress) url.searchParams.set("include", "address");
  const response = await fetch(url, { signal: AbortSignal.timeout(includeAddress ? 9000 : 4500), cache: "no-store" });
  if (!response.ok) throw createHttpError("Registry lookup unavailable", 502);
  const { companies } = registrySuggestions.parse(await response.json());
  return companies.find(item => item.id === ico);
}

function normalizeCompanyName(value: string) {
  return value.toLocaleLowerCase("cs").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, "");
}

async function vatStatus(vat: string, expectedCompany?: string) {
  const match = /^CZ(\d{1,10})$/i.exec(vat.trim());
  if (!match) return "unknown";
  const dic = match[1];
  try {
    const response = await fetch(registerUrl, {
      method: "POST",
      headers: { "content-type": "text/xml; charset=utf-8", SOAPAction: `"${registerNs}getStatusNespolehlivySubjektRozsirenyV2"` },
      body: `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:r="${registerNs}"><s:Body><r:StatusNespolehlivySubjektRozsirenyV2Request><r:dic>${dic}</r:dic></r:StatusNespolehlivySubjektRozsirenyV2Request></s:Body></s:Envelope>`,
      signal: AbortSignal.timeout(4500), cache: "no-store",
    });
    if (!response.ok) return "unknown";
    const xml = await response.text();
    const status = xml.match(/<(?:[\w.-]+:)?status\b[^>]*>/)?.[0];
    const subject = xml.match(/<(?:[\w.-]+:)?statusSubjektu\b[^>]*>/)?.[0];
    if (!status || !subject || !/\bstatusCode="0"/.test(status) ||
      !new RegExp(`\\bdic="${dic}"`).test(subject)) return "unknown";
    if (expectedCompany) {
      // The IČO is only a candidate lookup key. Autofill requires a matching registered name.
      const companyName = xml.match(/<(?:[\w.-]+:)?nazevSubjektu\b[^>]*>([^<]*)<\/(?:[\w.-]+:)?nazevSubjektu>/)?.[1];
      if (!companyName || normalizeCompanyName(companyName.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&apos;", "'"))
        !== normalizeCompanyName(expectedCompany)) return "unknown";
    }
    if (/\btypSubjektu="PLATCE_DPH"/.test(subject)) return "payer";
    if (/\btypSubjektu="IDENTIFIKOVANA_OSOBA"/.test(subject)) return "identified";
    if (/\btypSubjektu="SKUPINA_DPH"/.test(subject)) return "vat_group";
    if (/\bnespolehlivyPlatce="NENALEZEN"/.test(subject)) return "not_found";
    return "unknown";
  } catch {
    return "unknown";
  }
}

export async function GET(request: Request) {
  try {
    await requireAdminSession();
    const params = new URL(request.url).searchParams;
    const ico = params.get("ico");
    if (ico !== null) {
      if (!/^\d{8}$/.test(ico)) return Response.json({ error: "invalid_ico" }, { status: 400 });
      const registeredCompany = await findRegistryMatch(ico, "register");
      const company = registeredCompany ?? await findRegistryMatch(ico, "soletraders", true);
      if (!company) return Response.json({ error: "company_unavailable" }, { status: 404 });

      const prefix = "IČO " + ico + " · ";
      const address = registeredCompany?.note?.startsWith(prefix)
        ? registeredCompany.note.slice(prefix.length).trim()
        : company.address ?? "";
      const candidate = "CZ" + ico;
      const status = await vatStatus(candidate, company.name);
      const vat = status === "payer" || status === "identified" || status === "vat_group" ? candidate : "";
      return Response.json({ name: company.name, ico, address, country: "CZ", vat, status });
    }

    const q = (params.get("q") ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
    const query = /^\d[\d ]*$/.test(q) ? q.replace(/\s/g, "") : q;
    if (query.length < 3 && !/^\d{2}$/.test(query)) return Response.json({ companies: [] });
    const url = new URL("/api/company-suggest", registryOrigin);
    url.search = new URLSearchParams({ q: query, locale: "cs-CZ" }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(4500), cache: "no-store" });
    if (!response.ok) return Response.json({ error: "lookup_unavailable" }, { status: 502 });
    const result = suggestions.parse(await response.json());
    if (/^\d{8}$/.test(query) && !result.companies.some(item => item.ico === query)) {
      const trader = await findRegistryMatch(query, "soletraders");
      if (trader) return Response.json({ companies: [{ ico: trader.id, name: trader.name }] });
    }
    return Response.json(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    if (!hasAppOrigin(request)) return new Response(null, { status: 403 });
    await requireAdminSession();
    const input = z.object({ vat: z.string().trim().max(40) }).safeParse(await request.json());
    if (!input.success) return Response.json({ error: "invalid_vat" }, { status: 400 });
    const status = await vatStatus(input.data.vat);
    return Response.json({ status }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
