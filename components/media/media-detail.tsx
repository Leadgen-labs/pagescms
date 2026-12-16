"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Crop, ImageUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Thumbnail } from "@/components/thumbnail";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { requireApiSuccess } from "@/lib/api-client";
import { isAnimatedMediaImage, managedMediaImageType, MEDIA_SIZE_LIMIT as imageLimit } from "@/lib/webs/media-image";
import { translateUiText } from "@/lib/ui-translations";
import { getFileSize } from "@/lib/utils/file";
import type { FileSaveData, MediaItem } from "@/types/api";

type Metadata = { title: string; alt: string; description: string };
type Detail = { sha: string; size: number; type?: string; metadata: Metadata; version: string };
type CropBox = { left: number; top: number; right: number; bottom: number };
const uncropped: CropBox = { left: 0, top: 0, right: 0, bottom: 0 };
const allowedCrop = (box: CropBox) => box.left + box.right <= 98 && box.top + box.bottom <= 98;

async function cropImage(blob: Blob, box: CropBox, type: string) {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    const x = Math.round(bitmap.width * box.left / 100);
    const y = Math.round(bitmap.height * box.top / 100);
    canvas.width = Math.max(1, Math.round(bitmap.width * (100 - box.left - box.right) / 100));
    canvas.height = Math.max(1, Math.round(bitmap.height * (100 - box.top - box.bottom) / 100));
    const context = canvas.getContext("2d");
    if (!context) throw Error("Image processing unavailable.");
    context.drawImage(bitmap, x, y, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(result =>
      result?.type === type ? resolve(result) : reject(Error("This browser cannot save the original image format.")), type, .92));
  } finally { bitmap.close(); }
}

export function MediaDetail({ item, image, collection, close, restoreFocus, onSaved }: {
  item: MediaItem; image: boolean; collection: string; close: () => void; restoreFocus: () => void; onSaved: (entry: FileSaveData) => void;
}) {
  const { config, role } = useConfig();
  const { t, language } = useLanguage();
  const endpoint = config ? `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/asset/${encodeURIComponent(collection)}/${encodeURIComponent(item.path)}` : "";
  const managedType = config ? managedMediaImageType(config.owner, config.repo, item.path) : undefined;
  const [detail, setDetail] = useState<Detail>();
  const [metadata, setMetadata] = useState<Metadata>({ title: "", alt: "", description: "" });
  const [replacement, setReplacement] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [cropSource, setCropSource] = useState<Blob | null>(null);
  const [crop, setCrop] = useState<CropBox>(uncropped);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loadKey, reload] = useState(0);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!endpoint) return;
    const signal = new AbortController();
    void fetch(endpoint, { signal: signal.signal }).then(response => requireApiSuccess<{ status: "success"; data: Detail }>(response, "Could not load media details.")).then(({ data }) => {
      if (!signal.signal.aborted) { setDetail(data); setMetadata(data.metadata); }
    }).catch(error => { if (!signal.signal.aborted) setError(error instanceof Error ? error.message : String(error)); });
    return () => signal.abort();
  }, [endpoint, loadKey]);

  useEffect(() => {
    const blob = cropSource ?? replacement;
    if (!blob) { setPreviewUrl(""); return; }
    const objectUrl = URL.createObjectURL(blob);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [cropSource, replacement]);

  const dirty = Boolean(replacement || detail && (["title","alt","description"] as const).some(key => detail.metadata[key] !== metadata[key]));
  const edit = (name: keyof Metadata, text: string) => { setMessage(""); setMetadata(old => ({ ...old, [name]: text })); };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);setError("");setMessage("");
    try { await action(); } catch (problem) { setError(translateUiText(problem instanceof Error ? problem.message : String(problem), language)); }
    finally { setBusy(false); }
  };
  return <Sheet open onOpenChange={open => { if (!open && !busy) close(); }}>
    <SheetContent aria-describedby="media-detail-description" className="w-full gap-0 overflow-y-auto sm:max-w-md"
      onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }}>
      <SheetHeader>
        <SheetTitle className="truncate pr-8">{metadata.title || item.name}</SheetTitle>
        <SheetDescription id="media-detail-description" className="wrap-anywhere">{item.name}{(detail?.size ?? item.size) ? ` · ${getFileSize(detail?.size ?? item.size ?? 0)}` : ""}</SheetDescription>
      </SheetHeader>
      <div className="space-y-4 px-4 pb-5">
        {image && (previewUrl ? <div className="relative overflow-hidden rounded-lg bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt={metadata.alt} className="block h-auto max-h-80 w-auto max-w-full" style={cropSource ? { clipPath:`inset(${crop.top}% ${crop.right}% ${crop.bottom}% ${crop.left}%)` } : undefined} />
        </div> : detail?.type && detail.size <= imageLimit ? <div className="overflow-hidden rounded-lg bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${endpoint}?image=1&v=${detail.sha}`} alt={metadata.alt} className="block h-auto max-h-80 w-auto max-w-full" />
        </div> : <Thumbnail key={detail?.sha ?? item.sha} name={collection} path={item.path} alt={metadata.alt} className="aspect-video rounded-lg" />)}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => void run(async () => { await navigator.clipboard.writeText(`/${item.path}`);setMessage(t("Cesta zkopírována.","Path copied.")); })}><Copy aria-hidden />{t("Kopírovat cestu", "Copy path")}</Button>
          {role !== "reader" && detail?.type && !cropSource && <>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => file.current?.click()}><ImageUp aria-hidden />{t("Nahradit", "Replace")}</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => {
              let blob = replacement;
              if (!blob) {
                const response = await fetch(`${endpoint}?image=1`);
                if (!response.ok) throw Error(t("Originál obrázku se nepodařilo načíst.", "Could not load the original image."));
                blob = await response.blob();
              }
              if (managedType && isAnimatedMediaImage(new Uint8Array(await blob.arrayBuffer()), managedType)) {
                throw Error(t("Animovaný obrázek nelze oříznout bez ztráty animace.", "Cropping this image would remove its animation."));
              }
              setCrop(uncropped);setCropSource(blob);
            })}><Crop aria-hidden />{t("Oříznout", "Crop")}</Button>
            <input ref={file} type="file" accept={detail.type} hidden onChange={event => {
              const image = event.target.files?.[0];event.target.value = "";
              if (!image) return;
              if (image.size > imageLimit || (!managedType && image.type !== detail.type)) {
                setError(t("Vyberte obrázek do 8 MiB ve stejném formátu.", "Choose an image up to 8 MiB in the original format.")); return;
              }
              setError("");setMessage(t("Výměna se projeví po uložení.", "The replacement will take effect when saved."));setReplacement(image);
            }} />
          </>}
        </div>
        {cropSource && <fieldset className="space-y-2 rounded-lg border p-3" disabled={busy}>
          <legend className="px-1 text-sm font-medium">{t("Okraje ořezu", "Crop edges")}</legend>
          {([["top",t("Nahoře","Top")],["right",t("Vpravo","Right")],["bottom",t("Dole","Bottom")],["left",t("Vlevo","Left")]] as const).map(([key,label]) =>
            <label key={key} className="grid grid-cols-[4rem_1fr_3rem] items-center gap-2 text-sm">{label}
              <input type="range" min="0" max="90" value={crop[key]} onChange={event => setCrop(old => ({ ...old, [key]: Number(event.target.value) }))} />
              <output className="text-right tabular-nums">{crop[key]} %</output>
            </label>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setCropSource(null)}>{t("Zrušit", "Cancel")}</Button>
            <Button type="button" size="sm" disabled={!allowedCrop(crop) || !Object.values(crop).some(Boolean)} onClick={() => void run(async () => {
              const blob = await cropImage(cropSource, crop, detail?.type ?? "");
              if (blob.size > imageLimit) throw Error(t("Ořez přesahuje 8 MiB.", "The crop exceeds 8 MiB."));
              setReplacement(blob);setCropSource(null);setMessage(t("Ořez se projeví po uložení.", "The crop will take effect when saved."));
            })}>{t("Použít ořez", "Apply crop")}</Button>
          </div>
        </fieldset>}
        {error && <div role="alert" className="text-sm text-destructive">{error}
          {!detail && <Button variant="link" onClick={() => { setError("");reload(key=>key+1); }}>{t("Zkusit znovu", "Try again")}</Button>}
        </div>}
        {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
        {!detail && !error && <p role="status" className="text-sm text-muted-foreground">{t("Načítání…", "Loading…")}</p>}
        {detail && <form className="space-y-3" onSubmit={event => {
          event.preventDefault();
          if (!dirty || busy || cropSource) return;
          void run(async () => {
            const form = new FormData();
            for (const [key,value] of Object.entries(metadata)) form.set(key,value);
            form.set("sha",detail.sha);form.set("version",detail.version);
            if (replacement) form.set("image",replacement,item.name);
            const response = await fetch(endpoint,{ method:"POST",body:form });
            const { data } = await requireApiSuccess<{ status:"success";data:Detail }>(response,t("Médium se nepodařilo uložit.","Could not save this asset."));
            setDetail(data);setMetadata(data.metadata);setReplacement(null);setMessage(t("Uloženo", "Saved"));
            if (data.sha !== detail.sha) onSaved({ ...item, url: item.url ?? undefined, sha:data.sha, size:data.size });
          });
        }}>
          <fieldset disabled={busy || role === "reader"} className="space-y-3">
            <label className="grid gap-1 text-sm font-medium">{t("Název", "Title")}<Input value={metadata.title} maxLength={160} onChange={e=>edit("title", e.target.value)} /></label>
            {image && <label className="grid gap-1 text-sm font-medium">{t("Alternativní text", "Alt text")}<Input value={metadata.alt} maxLength={300} onChange={e=>edit("alt", e.target.value)} /></label>}
            <label className="grid gap-1 text-sm font-medium">{t("Popis", "Description")}<Textarea value={metadata.description} rows={3} maxLength={2000} onChange={e=>edit("description", e.target.value)} /></label>
          </fieldset>
          <div className="flex justify-end gap-2 border-t pt-3">
            {replacement && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setReplacement(null);setMessage(""); }}>{t("Zahodit úpravu obrázku", "Discard image edit")}</Button>}
            <Button type="submit" size="sm" disabled={!dirty || busy || !!cropSource}>{t("Uložit", "Save")}</Button>
          </div>
        </form>}
      </div>
    </SheetContent>
  </Sheet>;
}
