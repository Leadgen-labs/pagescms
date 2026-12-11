import { PagesList } from "@/components/collection/pages-list";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <PagesList locale={locale} />;
}
