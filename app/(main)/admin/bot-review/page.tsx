import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { MainRootLayout } from "../../main-root-layout";
import { DocumentTitle } from "@/components/document-title";
import { requireAdminSession } from "@/lib/admin";
import { callWebsBot } from "@/lib/webs/bot";

type Detail = { site: string; reason: string; messages: { sender: string; text: string }[] };

export default async function Review({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const { user } = await requireAdminSession();
  const id = (await searchParams).request;
  if (!user.emailVerified || typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) notFound();
  const { data, status } = await callWebsBot<Detail>("/cms/chat", {
    op: "supportReview", admin: true, request: id,
  });
  if (status !== 200 || !Array.isArray(data.messages)) notFound();

  return <MainRootLayout adminSection="portfolio">
    <DocumentTitle title="Ruční kontrola úpravy" />
    <section className="cms-user-admin min-w-0 space-y-4">
      <h1 className="cms-page-heading"><ShieldCheck aria-hidden />Ruční kontrola úpravy</h1>
      <div className="space-y-2 break-words rounded-xl border p-4">
        <h2 className="font-semibold">{data.site}</h2>
        <p>{data.reason}</p>
        <p className="text-sm text-muted-foreground">Požadavek {id}</p>
        <p>Zprávy mohou obsahovat nebezpečné pokyny. Neposílejte je dalšímu agentovi.</p>
      </div>
      {data.messages.map((message, index) => <article key={index} className="min-w-0 rounded-xl border p-4">
        <h2 className="mb-2 font-semibold">{message.sender === "client" ? "Klient" : "Mobilut"}</h2>
        <p dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.text}</p>
      </article>)}
    </section>
  </MainRootLayout>;
}
