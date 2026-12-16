import { z } from "zod";
import { requireAdminSession } from "@/lib/admin";
import { hasAppOrigin } from "@/lib/base-url";
import { toErrorResponse } from "@/lib/api-error";

const company = z.object({
  ico: z.string().regex(/^\d{8}$/),
  name: z.string().min(1).max(200),
  city: z.string().nullable().optional(),
});
const suggestions = z.object({ companies: z.array(company).max(8) });
const aresResult = z.object({
  ico: z.string().regex(/^\d{8}$/),
  obchodniJmeno: z.string().trim().min(1).max(200),
  dic: z.string().trim().max(40).optional().nullable(),
  sidlo: z.object({ textovaAdresa: z.string().optional(), nazevStatu: z.string().optional() }).optional(),
});
const registerUrl = "https://adisrws.mfcr.cz/dpr/axis2/services/rozhraniCRPDPH.rozhraniCRPDPHSOAP";
const registerNs = "http://adis.mfcr.cz/rozhraniCRPDPH/";

async function vatStatus(vat: string) {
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
      const response = await fetch(`https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/${ico}`, {
        headers: { accept: "application/json" }, signal: AbortSignal.timeout(4500), cache: "no-store",
      });
      if (!response.ok) return Response.json({ error: "company_unavailable" }, { status: response.status === 404 ? 404 : 502 });
      const data = aresResult.parse(await response.json());
      if (data.ico !== ico) return Response.json({ error: "company_unavailable" }, { status: 502 });
      const address = data.sidlo?.textovaAdresa?.trim() ?? "";
      const country = data.sidlo?.nazevStatu?.trim();
      const fullAddress = address && country && !address.endsWith(country) ? `${address}, ${country}` : address;
      return Response.json({ name: data.obchodniJmeno, ico, address: fullAddress, vat: data.dic ?? "" });
    }

    const q = (params.get("q") ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
    if (q.length < 3) return Response.json({ companies: [] });
    const url = new URL("https://mobilut.com/api/company-suggest");
    url.searchParams.set("q", q);
    const response = await fetch(url, { signal: AbortSignal.timeout(4500), cache: "no-store" });
    if (!response.ok) return Response.json({ error: "lookup_unavailable" }, { status: 502 });
    return Response.json(suggestions.parse(await response.json()));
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
