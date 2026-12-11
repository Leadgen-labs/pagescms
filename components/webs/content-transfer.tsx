"use client";

import { UiText } from "@/components/ui-text";
import { ui, useUi } from "@/components/use-ui";
import { useMemo } from "react";
import Link from "next/link";
import { useConfig } from "@/contexts/config-context";
import { DocumentTitle } from "@/components/document-title";
import { RepoActionButtons } from "@/components/repo/repo-action-buttons";
import { getRootActions } from "@/lib/actions";
import { buttonVariants } from "@/components/ui/button";
import { Tabs } from "radix-ui";
import { ArrowDownUp, FolderOpen } from "lucide-react";
import { publicProjectPath } from "@/lib/project-url";
import { getSchemaByName } from "@/lib/schema";

export function ContentTransfer({ defaultTab = "content" }: { defaultTab?: string }) {
  const ui = useUi();
  const { config } = useConfig();
  const groups = useMemo(() => {
    const actions = getRootActions(config?.object);
    return [
      {
        key: "content",
        label: ui("Obsah"),
        description: ui("Články a titulky a popisy stránek v souborech CSV nebo Excel."),
        review: "kontrola-importu",
        export: actions.filter((a) => ["export", "sablona-importu"].includes(a.name)),
        preview: actions.filter((a) => a.name === "import"),
        apply: actions.filter((a) => a.name === "import-potvrdit"),
      },
      {
        key: "redirects",
        label: ui("Přesměrování"),
        description: ui("Pravidla pro přesměrování původních adres na nové adresy webu."),
        review: "kontrola-presmerovani",
        export: actions.filter((a) => a.name === "presmerovani-export"),
        preview: actions.filter((a) => a.name === "presmerovani-nahled"),
        apply: actions.filter((a) => a.name === "presmerovani-potvrdit"),
      },
    ].filter((group) => group.export.length + group.preview.length + group.apply.length > 0);
  }, [config?.object, ui]);

  if (!config) return null;
  const base = `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}`;
  const hasFiles = config.object.media?.some((item: { name?: string }) => item.name === "soubory");
  const buttons = (actions: ReturnType<typeof getRootActions>) => (
    <RepoActionButtons actions={actions} owner={config.owner} repo={config.repo}
      refName={config.branch} contextType="repo" />
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <DocumentTitle title={ui("Export a import")} />
      <header className="cms-title-row">
        <h1 className="cms-page-heading"><ArrowDownUp aria-hidden /><UiText text={"Export a import"}/></h1>
        {hasFiles && <Link className={buttonVariants({ variant: "outline" })} href={publicProjectPath(`${base}/media/soubory`)}><FolderOpen aria-hidden /><UiText text={"Otevřít soubory"}/></Link>}
      </header>
      {groups.length > 0 ? (
        <Tabs.Root defaultValue={groups.some((group) => group.key === defaultTab) ? defaultTab : groups[0].key}>
          <Tabs.List className="cms-tabs" aria-label={ui("Co chcete exportovat nebo importovat")}>
            {groups.map((group) => <Tabs.Trigger className="focus-visible:outline focus-visible:outline-2" key={group.key} value={group.key}>{group.label}</Tabs.Trigger>)}
          </Tabs.List>
          {groups.map((group) => (
            <Tabs.Content key={group.key} value={group.key} className="space-y-4 pt-4">
              <p className="text-sm text-muted-foreground">{group.description}</p>
              {group.export.length > 0 && (
                <section className="space-y-3 rounded-lg border p-5">
                  <h2 className="text-lg font-medium"><UiText text={"Export a šablona"}/></h2>
                  <p className="text-sm text-muted-foreground"><UiText text={"Připravte aktuální data nebo prázdnou šablonu. Po dokončení je najdete v souborech. Web se nezmění."}/></p>
                  {buttons(group.export)}
                </section>
              )}
              {group.preview.length > 0 && (
                <section className="space-y-3 rounded-lg border p-5">
                  <h2 className="text-lg font-medium"><UiText text={"Připravit a zkontrolovat import"}/></h2>
                  <p className="text-sm text-muted-foreground"><UiText text={"Nahrajte soubor, připravte náhled a otevřete kontrolu. Opravte upozornění a vyberte záznamy, které chcete použít. Web se zatím nezmění."}/></p>
                  {buttons(group.preview)}
                  <Link className={buttonVariants({ variant: "outline" })} href={`${base}/collection/${group.review}`}>{group.key === "redirects" ? ui("Kontrola přesměrování") : ui("Kontrola importu")}</Link>
                </section>
              )}
              {group.apply.length > 0 && (
                <section className="space-y-3 rounded-lg border p-5">
                  <h2 className="text-lg font-medium"><UiText text={"Potvrdit zkontrolovaný import"}/></h2>
                  <p className="text-sm text-muted-foreground"><UiText text={"Použijte ID dávky z kontroly importu."}/>{group.key === "content" ? ui("Nové články vzniknou jako koncepty. Změny již zveřejněných článků a SEO stránek se projeví na webu.") : ui("Potvrzená pravidla nahradí aktuální přesměrování a spustí nasazení webu.")}</p>
                  {buttons(group.apply)}
                </section>
              )}
              {group.preview.length === 0 && getSchemaByName(config.object, group.review) && (
                <Link className={buttonVariants({ variant: "outline" })} href={publicProjectPath(`${base}/collection/${group.review}`)}>
                  {group.key === "redirects" ? ui("Kontrola přesměrování") : ui("Kontrola importu")}
                </Link>
              )}
            </Tabs.Content>
          ))}
        </Tabs.Root>
      ) : <p className="text-muted-foreground"><UiText text={"Export a import pro tento web zatím není nastavený."}/></p>}
    </div>
  );
}
