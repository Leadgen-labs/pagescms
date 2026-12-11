"use client";

import { UiText } from "@/components/ui-text";
import { useUi } from "@/components/use-ui";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FilePlus2, FileText, MessageSquare, Plus } from "lucide-react";
import { useConfig } from "@/contexts/config-context";
import { editorialCollectionInfo } from "@/lib/editorial-article";
import { openAnnotations } from "@/lib/webs/site-navigation";
import { resolveContentOperations } from "@/lib/operations";
import { internalProjectPath, publicProjectPath } from "@/lib/project-url";
import { editorialLocales } from "@/lib/webs/content-language";
import { useContentLanguage } from "@/contexts/use-content-language";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

export function CreateContent() {
  const ui = useUi();
  const { config } = useConfig();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const content: { type: string; name: string }[] = config?.object.content ?? [];
  const base=config ? `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}` : "";
  const {active:locale}=useContentLanguage(base,internalProjectPath(usePathname()),editorialLocales(content));
  if (!config?.repo.toLowerCase().startsWith("webs-obsah-") || config.branch !== "main") return null;
  const collections = content.flatMap(item => {
    const editorial = editorialCollectionInfo(item.name);
    return item.type === "collection" && editorial && editorial.locale===locale && resolveContentOperations({schema: item}).create ? [{ name: item.name, ...editorial }] : [];
  });
  const newEntry = (name: string) => publicProjectPath(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}/new`);
  const hasPageCollections = content.some(item => item.type === "collection" && editorialCollectionInfo(item.name)?.page);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="shrink-0 max-sm:size-9 max-sm:p-0" aria-label={ui("Create content")}>
            <Plus aria-hidden="true" /><span className="hidden sm:inline"><UiText text="Create" /></span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {collections.map((item) => <DropdownMenuItem key={item.name} asChild>
            <Link href={newEntry(item.name)}>
              {item.page ? <FilePlus2 aria-hidden="true" /> : <FileText aria-hidden="true" />}
              <UiText text={item.page ? "Nová stránka" : "Nový článek"} />
            </Link>
          </DropdownMenuItem>)}
          {!hasPageCollections && <DropdownMenuItem onSelect={() => setOpen(true)}><FilePlus2 aria-hidden="true" /><UiText text="Request a new page" /></DropdownMenuItem>}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => openAnnotations()}>
            <MessageSquare aria-hidden="true" /><UiText text="Annotate a preview" />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle><UiText text={"Nová stránka"}/></DialogTitle>
            <DialogDescription><UiText text={"Nová stránka potřebuje obsah, adresu a vzhled. Zadejte ji botovi, který připraví náhled. Na web se dostane až po vašem schválení. Stávající texty upravíte v sekci Stránky."}/></DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-2"><Label htmlFor="new-page-title"><UiText text={"Název stránky"}/></Label><Input id="new-page-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={ui("Například Ceník nebo Naše služby")} /></div>
            <div className="grid gap-2"><Label htmlFor="new-page-description"><UiText text={"Co má stránka obsahovat a kam patří v menu?"}/></Label><Textarea id="new-page-description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={ui("Účel stránky, texty, fotky, požadovaná adresa…")} /></div>
            <Button disabled={!title.trim() || !description.trim()} onClick={() => {
              window.dispatchEvent(new CustomEvent("webs-open-chat", { detail: { text: ui("I want to create a new page: {0}\n\n{1}\n\nPrepare a preview for approval.",title.trim(),description.trim()) } }));
              setOpen(false);
            }}><UiText text={"Pokračovat do chatu"}/></Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
