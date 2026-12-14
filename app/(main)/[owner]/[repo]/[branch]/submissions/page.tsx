import { FormInbox } from "@/components/webs/form-inbox";
import { readInboxFilters } from "@/lib/webs/enquiry-range";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const form = typeof params.form === "string" && /^[a-z][a-z0-9_-]{0,63}$/.test(params.form) ? params.form : "";
  const filters = readInboxFilters(params);
  return <FormInbox key={JSON.stringify([form, filters])} initialForm={form} initialFilters={filters}/>;
}
