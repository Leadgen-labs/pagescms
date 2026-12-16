"use client";

import { ErrorText } from "@/components/error-text";
import { ui, useUi } from "@/components/use-ui";
import { UiText } from "@/components/ui-text";
import { Fragment, memo, type ReactNode, startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useConfig } from "@/contexts/config-context";
import { RepoActionButtons } from "@/components/repo/repo-action-buttons";
import {
  extensionCategories,
  getFileSize,
  getParentPath,
  getFileName,
  getRelativePath,
  joinPathSegments,
  normalizePath
} from "@/lib/utils/file";
import { FolderCreate} from "@/components/folder-create";
import { FileOptions } from "@/components/file/file-options";
import { useOptionalRepoHeader } from "@/components/repo/repo-header-context";
import { MediaUpload} from "./media-upload";
import { MediaDetail } from "./media-detail";
import { useLanguage } from "@/contexts/language-context";
import { Thumbnail } from "@/components/thumbnail";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { requireApiSuccess } from "@/lib/api-client";
import { getSchemaActions } from "@/lib/actions";
import type { FileSaveData, MediaItem } from "@/types/api";
import useSWR, { useSWRConfig } from "swr";
import {
  CornerLeftUp,
  House,
  Ban,
  Check,
  EllipsisVertical,
  File,
  Folder,
  FolderPlus,
  Images,
  LayoutGrid,
  List,
  Search,
  Upload
} from "lucide-react";

function MediaHeaderActions({
  actionNode,
  mediaName,
  path,
  onFolderCreate,
}: {
  actionNode?: ReactNode;
  mediaName: string;
  path: string;
  onFolderCreate: (entry: unknown) => void;
}) {
  const { role } = useConfig();
  if (role === "reader") return null;
  return (
    <div className="flex items-center gap-x-2 shrink-0">
      {!role && actionNode}
      {!role && <Tooltip>
        <TooltipTrigger asChild>
          <div>
            <FolderCreate path={path} name={mediaName} type="media" onCreate={onFolderCreate}>
              <Button type="button" variant="outline" size="icon">
                <FolderPlus />
              </Button>
            </FolderCreate>
          </div>
        </TooltipTrigger>
        <TooltipContent><UiText text={"Create folder"} /></TooltipContent>
      </Tooltip>}
      <MediaUpload.Trigger>
        <Button type="button" className="gap-2">
          <Upload />
          <UiText text={"Upload"} /> </Button>
      </MediaUpload.Trigger>
    </div>
  );
}

type MediaFolderTileProps = {
  item: MediaItem;
  onNavigate: (path: string) => void;
};

const MediaFolderTile = memo(function MediaFolderTile({ item, onNavigate }: MediaFolderTileProps) {
  return (
    <button
      className="hover:bg-muted focus:ring-offset-background focus:ring-2 focus:ring-ring focus:ring-offset-2 outline-none rounded-md block w-full"
      onClick={() => onNavigate(item.path)}
    >
      <div className="flex items-center justify-center aspect-video">
        <Folder className="stroke-[0.5] h-[5.5rem] w-[5.5rem]"/>
      </div>
      <div className="flex items-center justify-center p-2">
        <div className="overflow-hidden h-9">
          <div className="text-sm font-medium truncate">{item.name}</div>
        </div>
      </div>
    </button>
  );
});

type MediaFileTileProps = {
  item: MediaItem;
  mediaName: string;
  selectable: boolean;
  isSelected: boolean;
  isImage: boolean;
  displaySize: string;
  portalContainer: HTMLDivElement | null;
  onSelect: (path: string) => void;
  onDelete: (path: string) => void;
  onRename: (path: string, newPath: string) => void;
  onInspect?: (item: MediaItem, image: boolean) => void;
};

const MediaFileTile = memo(function MediaFileTile({
  item,
  mediaName,
  selectable,
  isSelected,
  isImage,
  displaySize,
  portalContainer,
  onSelect,
  onDelete,
  onRename,
  onInspect,
}: MediaFileTileProps) {
  const { t } = useLanguage();
  const artwork = isImage
    ? <Thumbnail key={item.sha} name={mediaName} path={item.path} className="rounded-t-md aspect-video" />
    : <div className="flex items-center justify-center rounded-md aspect-video"><File className="stroke-[0.5] h-24 w-24" /></div>;
  const content = (
    <div className={cn(
      "relative rounded-md",
      selectable && "hover:bg-muted peer-focus:ring-offset-background peer-focus:ring-2 peer-focus:ring-ring peer-focus:ring-offset-2 peer-checked:ring-offset-background peer-checked:ring-offset-2 peer-checked:ring-2 peer-checked:ring-ring",
    )}>
      {onInspect && !selectable ? <button type="button" className="block w-full rounded-md focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={`${t("Upravit médium", "Edit asset")} · ${item.name}`} onClick={() => onInspect(item, isImage)}>{artwork}</button> : artwork}
      <div className="flex gap-x-2 items-center pt-2">
        <div className="overflow-hidden mr-auto h-9">
          <div className="text-sm font-medium truncate">{item.name}</div>
          <div className="text-xs text-muted-foreground truncate">{displaySize}</div>
        </div>
        <FileOptions
          path={item.path}
          sha={item.sha || ""}
          type="media"
          name={mediaName}
          onDelete={onDelete}
          onRename={onRename}
          portalProps={{ container: portalContainer }}
        >
          <Button variant="ghost" size="icon-xs" className="shrink-0 self-start">
            <EllipsisVertical />
          </Button>
        </FileOptions>
      </div>
      {selectable && isSelected && (
        <div className="text-primary-foreground bg-primary p-0.5 rounded-full absolute top-2 left-2">
          <Check className="stroke-[3] w-3 h-3"/>
        </div>
      )}
    </div>
  );

  if (!selectable) return content;

  return (
    <label>
      <input
        type="checkbox"
        className="peer sr-only"
        checked={isSelected}
        onChange={() => onSelect(item.path)}
      />
      {content}
    </label>
  );
});

const MediaView = ({
  media,
  initialPath,
  initialSelected,
  maxSelected,
  onSelect,
  onUpload,
  extensions,
  usePageHeader = true,
}: {
  media: string,
  initialPath?: string,
  initialSelected?: string[],
  maxSelected?: number,
  onSelect?: (newSelected: string[]) => void,
  onUpload?: (entry: FileSaveData) => void,
  extensions?: string[],
  usePageHeader?: boolean,
}) => {
  const ui = useUi();
  const { t } = useLanguage();
  const { config } = useConfig();
  if (!config) throw new Error(`Configuration not found.`);
  const { mutate } = useSWRConfig();

  const mediaConfig = useMemo(() => {
    if (!media) return config.object.media[0];
    return config.object.media.find((item: { name: string }) => item.name === media);
  }, [media, config.object.media]);

  const pathname = usePathname();
  const router = useRouter();

  const filteredExtensions = useMemo(() => {
    if (!mediaConfig?.extensions && !extensions) return [];

    const allowedExtensions = extensions
      ? mediaConfig?.extensions
        ? extensions.filter(ext => mediaConfig.extensions.includes(ext))
        : extensions
      : mediaConfig.extensions;

    return allowedExtensions || [];
  }, [extensions, mediaConfig?.extensions]);
  const mediaActions = useMemo(
    () => getSchemaActions(mediaConfig),
    [mediaConfig],
  );

  const filteredExtensionsSet = useMemo(
    () => new Set((filteredExtensions || []).map((ext: string) => ext.toLowerCase())),
    [filteredExtensions],
  );

  const imageExtensionsSet = useMemo(
    () => new Set(extensionCategories.image),
    [],
  );

  const filesGridRef = useRef<HTMLDivElement | null>(null);

  const [error, setError] = useState<string | null | undefined>(null);
  const [selected, setSelected] = useState(initialSelected || []);
  const [mediaLayout, setMediaLayout] = useState<"list" | "grid">("list");
  const [mediaQuery, setMediaQuery] = useState("");
  const [mediaFilter, setMediaFilter] = useState("all");
  const [mediaSort, setMediaSort] = useState("name");
  useEffect(() => {
    try { if (localStorage.getItem("pagescms.media.layout") === "grid") setMediaLayout("grid"); } catch {}
  }, []);
  function chooseLayout(layout: "list" | "grid") {
    setMediaLayout(layout);
    try { localStorage.setItem("pagescms.media.layout", layout); } catch {}
  }
  const [detail, setDetail] = useState<{ item: MediaItem; image: boolean } | null>(null);
  const detailTrigger = useRef<HTMLElement | null>(null);
  const inspect = useCallback((item: MediaItem, image: boolean) => {
    detailTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDetail({ item, image });
  }, []);

  useEffect(() => {
    setSelected(initialSelected || []);
  }, [initialSelected]);

  const [path, setPath] = useState(() => {
    if (!mediaConfig) return "";
    if (!initialPath) return mediaConfig.input;
    const normalizedInitialPath = normalizePath(initialPath);
    if (normalizedInitialPath.startsWith(mediaConfig.input)) return normalizedInitialPath;
    console.warn(`"${initialPath}" is not within media root "${mediaConfig.input}". Defaulting to media root.`);
    return mediaConfig.input;
  });
  const [data, setData] = useState<MediaItem[] | undefined>(undefined);

  // Filter the data based on filteredExtensions when displaying
  const filteredData = useMemo(() => {
    if (!data) return undefined;
    if (filteredExtensionsSet.size === 0) return data;
    return data.filter(item =>
      item.type === "dir" ||
      filteredExtensionsSet.has(item.extension?.toLowerCase())
    );
  }, [data, filteredExtensionsSet]);

  const sortMediaItems = useCallback((items: MediaItem[]) => {
    return [...items].sort((a, b) => {
      if (a.type === b.type) return a.name.localeCompare(b.name);
      return a.type === "dir" ? -1 : 1;
    });
  }, []);

  const buildMediaApiUrl = useCallback((targetPath: string): string => (
    `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/media/${encodeURIComponent(mediaConfig.name)}/${encodeURIComponent(targetPath)}`
  ), [config.branch, config.owner, config.repo, mediaConfig.name]);

  const mediaKey = useMemo(() => buildMediaApiUrl(path), [buildMediaApiUrl, path]);
  const fetchMediaByUrl = useCallback(async (apiUrl: string): Promise<MediaItem[]> => {
    const response = await fetch(apiUrl);
    const payload = await requireApiSuccess<any>(
      response,
      "Failed to fetch media",
    );
    return payload.data as MediaItem[];
  }, []);

  const {
    data: swrMediaData,
    error: swrMediaError,
    isLoading: swrMediaLoading,
  } = useSWR<MediaItem[]>(
    mediaKey,
    fetchMediaByUrl,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      dedupingInterval: 2000,
    },
  );

  useEffect(() => {
    if (!swrMediaData) return;
    setData(swrMediaData);
    setError(null);
  }, [swrMediaData]);

  useEffect(() => {
    if (!swrMediaError) return;
    const message = swrMediaError instanceof Error ? swrMediaError.message : ui("Failed to fetch media.");
    setError(message);
  }, [swrMediaError, ui]);

  const isLoading = swrMediaLoading && !data;

  const handleUpload = useCallback((entry: FileSaveData) => {
    if (!entry.path || !entry.name) return;
    const mediaEntry: MediaItem = {
      type: "file",
      sha: entry.sha,
      name: entry.name,
      path: entry.path,
      extension: entry.extension,
      size: entry.size,
      url: entry.url,
    };

    setData((prevData) => {
      if (!prevData) return [mediaEntry];

        const existingIndex = prevData.findIndex((item) => item.path === mediaEntry.path);
        if (existingIndex >= 0) {
          const next = [...prevData];
          next[existingIndex] = { ...next[existingIndex], ...mediaEntry };
          return sortMediaItems(next);
        }

        return sortMediaItems([...prevData, mediaEntry]);
    });
    void mutate((key) => typeof key === "string" && key.includes(`/media/${encodeURIComponent(mediaConfig.name)}/`));
    onUpload?.(entry);
  }, [mediaConfig.name, mutate, onUpload, sortMediaItems]);

  const handleDelete = useCallback((deletedPath: string) => {
    setData((prevData) => {
      if (!prevData) return prevData;
      const next = prevData.filter((item) => item.path !== deletedPath);
      return next.length === prevData.length ? prevData : next;
    });
    void mutate((key) => typeof key === "string" && key.includes(`/media/${encodeURIComponent(mediaConfig.name)}/`));
  }, [mediaConfig.name, mutate]);

  const handleRename = useCallback((oldPath: string, newPath: string) => {
    setData((prevData) => {
      if (!prevData || oldPath === newPath) return prevData;

      if (getParentPath(normalizePath(oldPath)) === getParentPath(normalizePath(newPath))) {
        let changed = false;
        const next = prevData.map((item) => {
          if (item.path !== oldPath) return item;
          changed = true;
          return { ...item, path: newPath, name: getFileName(newPath) };
        });
        return changed ? sortMediaItems(next) : prevData;
      }

      const next = prevData.filter((item) => item.path !== oldPath);
      return next.length === prevData.length ? prevData : next;
    });
    void mutate((key) => typeof key === "string" && key.includes(`/media/${encodeURIComponent(mediaConfig.name)}/`));
  }, [mediaConfig.name, mutate, sortMediaItems]);

  const handleFolderCreate = useCallback((entry: unknown) => {
    const createdPath = typeof entry === "string"
      ? entry
      : entry && typeof entry === "object" && "path" in entry
        ? (entry as { path?: string }).path
        : undefined;

    if (!createdPath) return;

    const parentPath = getParentPath(createdPath);
    if (!parentPath) return;

    const parent: MediaItem = {
      type: "dir",
      name: getFileName(parentPath),
      path: parentPath,
      size: 0,
      url: null,
    };

    setData((prevData) => {
      if (!prevData) return [parent];
      if (prevData.some((item) => item.path === parent.path && item.type === "dir")) {
        return prevData;
      }
      return sortMediaItems([...prevData, parent]);
    });
    void mutate((key) => typeof key === "string" && key.includes(`/media/${encodeURIComponent(mediaConfig.name)}/`));
  }, [mediaConfig.name, mutate, sortMediaItems]);

  const handleNavigate = useCallback((newPath: string) => {
    setPath(newPath);
    if (!onSelect) {
      const params = new URLSearchParams(window.location.search);
      params.set("path", newPath || mediaConfig.input);
      router.push(`${pathname}?${params.toString()}`);
    }
  }, [mediaConfig.input, onSelect, pathname, router]);

  const handleNavigateParent = () => {
    if (!path || path === mediaConfig.input) return;
    handleNavigate(getParentPath(path));
  }

  const handleSelect = useCallback((path: string) => {
    startTransition(() => {
      setSelected((prevSelected) => {
        const isSelected = prevSelected.includes(path);
        if (isSelected) {
          return prevSelected.filter((item) => item !== path);
        }

        const nextSelected = [...prevSelected, path];
        if (maxSelected == null) return nextSelected;
        if (maxSelected <= 0) return [];
        if (nextSelected.length <= maxSelected) return nextSelected;

        return nextSelected.slice(nextSelected.length - maxSelected);
      });
    });
  }, [maxSelected]);

  useEffect(() => {
    if (onSelect) onSelect(selected);
  }, [selected, onSelect]);

  const loadingSkeleton = useMemo(() => (
    <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-8">
      <li>
        <div className="flex items-center justify-center aspect-video text-muted">
          <Folder className="stroke-[0.5] h-[5.5rem] w-[5.5rem] animate-pulse"/>
        </div>
        <div className="flex items-center justify-center p-2">
          <div className="overflow-hidden h-9">
            <Skeleton className="w-24 h-5 rounded mb-2"/>
          </div>
        </div>
      </li>
      {[...Array(3)].map((_, index) => (
        <li key={index}>
          <Skeleton className="rounded-t-md rounded-b-none aspect-video" />
          <div className="flex items-center gap-x-2 p-2">
            <div className="overflow-hidden h-9">
              <Skeleton className="w-24 h-5 rounded mb-2"/>
              <Skeleton className="w-16 h-2 rounded"/>
            </div>
            <Button variant="ghost" size="icon-xs" className="shrink-0 ml-auto" disabled>
              <EllipsisVertical />
            </Button>
          </div>
        </li>
      ))}
    </ul>
  ), []);

  const breadcrumbNode = useMemo(() => {
    const breadcrumbTextClass = usePageHeader ? "font-semibold text-lg flex-nowrap" : "text-sm flex-nowrap";
    const isDialog = !usePageHeader;
    const mediaTitle = mediaConfig.label || mediaConfig.name || "Media";
    const rootPath = normalizePath(mediaConfig.input);
    const currentPath = normalizePath(path || mediaConfig.input);
    const relativePath = getRelativePath(currentPath, rootPath);
    const segments = relativePath ? relativePath.split("/").filter(Boolean) : [];

    if (isDialog && segments.length === 0) return null;

    const entries = segments.map((segment, index) => ({
      name: segment,
      path: joinPathSegments([rootPath, segments.slice(0, index + 1).join("/")]),
    }));

    const middleEntries = entries.length > 3 ? entries.slice(1, -1) : [];
    const visibleEntries = entries.length > 3
      ? [entries[0], entries[entries.length - 1]]
      : entries;

    return (
      <Breadcrumb>
        <BreadcrumbList className={breadcrumbTextClass}>
          <BreadcrumbItem className={entries.length === 0 ? "min-w-0 max-w-full truncate" : undefined}>
            {entries.length > 0 ? (
              <BreadcrumbLink className="cursor-pointer" onClick={() => handleNavigate(rootPath)}>
                {isDialog ? (
                  <>
                    <House className="size-3.5" />
                    <span className="sr-only">{mediaTitle}</span>
                  </>
                ) : (
                  mediaTitle
                )}
              </BreadcrumbLink>
            ) : (
              <BreadcrumbPage className={usePageHeader ? "block max-w-full font-semibold truncate" : "block max-w-full truncate"}>{mediaTitle}</BreadcrumbPage>
            )}
          </BreadcrumbItem>
          {entries.length > 0 && <BreadcrumbSeparator />}

          {entries.length > 3 && (
            <>
              <BreadcrumbItem>
                <DropdownMenu>
                  <DropdownMenuTrigger className="flex items-center">
                    <BreadcrumbEllipsis className="h-4 w-4" />
                    <span className="sr-only"><UiText text={"Show hidden segments"} /></span>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {middleEntries.map((entry) => (
                      <DropdownMenuItem
                        key={entry.path}
                        className="cursor-pointer"
                        onClick={() => handleNavigate(entry.path)}
                      >
                        {entry.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </>
          )}

          {visibleEntries.map((entry, index) => {
            const isLast = index === visibleEntries.length - 1;
            return (
              <Fragment key={entry.path}>
                <BreadcrumbItem className={isLast ? "min-w-0 max-w-full truncate" : undefined}>
                  {isLast ? (
                    <BreadcrumbPage className={usePageHeader ? "block max-w-full font-semibold truncate" : "block max-w-full truncate"}>{entry.name}</BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink className="cursor-pointer" onClick={() => handleNavigate(entry.path)}>
                      {entry.name}
                    </BreadcrumbLink>
                  )}
                </BreadcrumbItem>
                {!isLast && <BreadcrumbSeparator />}
              </Fragment>
            );
          })}
        </BreadcrumbList>
      </Breadcrumb>
    );
  }, [handleNavigate, mediaConfig.input, mediaConfig.label, mediaConfig.name, path, usePageHeader]);

  const headerNode = useMemo(() => (
    <div className="cms-title-row" data-media-heading>
      <div className="min-w-0">
        <h1 className="cms-page-heading"><Images aria-hidden />{mediaConfig.label || t("Média", "Media")}</h1>
        {path !== mediaConfig.input && <div className="mt-1 truncate">{breadcrumbNode}</div>}
      </div>
      <MediaUpload media={mediaConfig.name} path={path} onUpload={handleUpload} extensions={filteredExtensions}>
        <MediaHeaderActions
          actionNode={mediaActions.length > 0 ? (
            <RepoActionButtons
              actions={mediaActions}
              owner={config.owner}
              repo={config.repo}
              refName={config.branch}
              contextType="media"
              contextName={mediaConfig.name}
              contextPath={path}
              contextData={{
                label: mediaConfig.label || mediaConfig.name,
                input: mediaConfig.input,
                output: mediaConfig.output,
              }}
            />
          ) : undefined}
          mediaName={mediaConfig.name}
          path={path}
          onFolderCreate={handleFolderCreate}
        />
      </MediaUpload>
    </div>
  ), [breadcrumbNode, config.branch, config.owner, config.repo, filteredExtensions, handleFolderCreate, handleUpload, mediaActions, mediaConfig.input, mediaConfig.label, mediaConfig.name, mediaConfig.output, path, t]);

  useOptionalRepoHeader(
    { header: headerNode, ownsActions: true },
    { enabled: usePageHeader },
  );

  const selectedPaths = useMemo(() => new Set(selected), [selected]);

  const gridItems = useMemo(() => {
    if (!filteredData) return [];
    const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
    const search = normalize(mediaQuery.trim());
    const visible = onSelect ? filteredData : filteredData.filter(item => {
      const extension = item.extension?.toLowerCase() ?? "";
      return (!search || normalize(item.name).includes(search)) && (mediaFilter === "all" ||
        mediaFilter === "folders" && item.type === "dir" ||
        mediaFilter === "images" && item.type === "file" && imageExtensionsSet.has(extension) ||
        mediaFilter === "documents" && item.type === "file" && !imageExtensionsSet.has(extension));
    }).sort((a, b) => {
      if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
      const nameOrder = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
      return mediaSort === "size" && a.type === "file" ? (b.size ?? 0) - (a.size ?? 0) || nameOrder : mediaSort === "reverse" ? -nameOrder : nameOrder;
    });
    return visible.map((item) => ({
      item,
      isImage: item.type === "file" && imageExtensionsSet.has((item.extension || "").toLowerCase()),
      displaySize: item.type === "file" && typeof item.size === "number" ? getFileSize(item.size) : "",
    }));
  }, [filteredData, imageExtensionsSet, mediaFilter, mediaQuery, mediaSort, onSelect]);

  if (!mediaConfig.input) {
    return (
      <Empty className="absolute inset-0 border-0 rounded-none">
        <EmptyHeader>
          <EmptyTitle><UiText text={"Media not configured"} /></EmptyTitle>
          <EmptyDescription><UiText text={"No media folder is configured for this repository."} /></EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Link
            className={buttonVariants({ variant: "default" })}
            href={`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/configuration`}
          >
            <UiText text={"Open configuration"} /> </Link>
        </EmptyContent>
      </Empty>
    );
  }

  if (error) {
    // TODO: should we use a custom error class with code?
    if (error === "Not found") {
      const isRootFolder = path === mediaConfig.input;
      return (
        <Empty className="absolute inset-0 border-0 rounded-none">
          <EmptyHeader>
            <EmptyTitle><UiText text={"Media folder not found"} /></EmptyTitle>
            <EmptyDescription>
              {isRootFolder
                ? `The media folder "${mediaConfig.input}" does not exist yet.`
                : `The folder "${path}" could not be found.`}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    } else {
      return (
        <Empty className="absolute inset-0 border-0 rounded-none">
          <EmptyHeader>
            <EmptyTitle><UiText text={"Something went wrong"} /></EmptyTitle>
            <EmptyDescription><ErrorText text={String(error)}/></EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => handleNavigate(mediaConfig.input)}><UiText text={"Open media root"} /></Button>
          </EmptyContent>
        </Empty>
      );
    }
  }

  const fileCount = !onSelect && <p className="cms-table-footer text-muted-foreground" role="status">{t(`${gridItems.length} z ${filteredData?.length ?? 0} souborů`, `${gridItems.length} of ${filteredData?.length ?? 0} files`)}</p>;
  const mediaGrid = (
    <MediaUpload.DropZone className="flex-1 overflow-auto scrollbar">
      <div className="h-full relative flex flex-col" ref={filesGridRef}>
        {!onSelect && <div role="group" aria-label={t("Zobrazení médií", "Media view")} className="cms-media-tools" data-media-tools>
          <label className="cms-media-search">
            <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" className="h-10 ps-9" placeholder={t("Hledat soubory", "Search files")} aria-label={t("Hledat soubory", "Search files")} value={mediaQuery} onChange={event => setMediaQuery(event.target.value)} />
          </label>
          <select className="cms-select" aria-label={t("Typ souboru", "File type")} value={mediaFilter} onChange={event => setMediaFilter(event.target.value)}>
            <option value="all">{t("Všechny typy", "All types")}</option>
            <option value="images">{t("Obrázky", "Images")}</option>
            <option value="documents">{t("Ostatní soubory", "Other files")}</option>
            <option value="folders">{t("Složky", "Folders")}</option>
          </select>
          <select className="cms-select" aria-label={t("Řazení médií", "Sort media")} value={mediaSort} onChange={event => setMediaSort(event.target.value)}>
            <option value="name">{t("Název A–Z", "Name A–Z")}</option>
            <option value="reverse">{t("Název Z–A", "Name Z–A")}</option>
            <option value="size">{t("Největší", "Largest first")}</option>
          </select>
          <div className="cms-media-switch">
            <Button type="button" size="icon-sm" variant="ghost" aria-label={t("Seznam", "List")} title={t("Seznam", "List")} aria-pressed={mediaLayout === "list"} onClick={() => chooseLayout("list")}>
              <List aria-hidden="true" />
            </Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={t("Karty", "Grid")} title={t("Karty", "Grid")} aria-pressed={mediaLayout === "grid"} onClick={() => chooseLayout("grid")}>
              <LayoutGrid aria-hidden="true" />
            </Button>
          </div>
        </div>}
        {isLoading
          ? loadingSkeleton
          : gridItems.length > 0
            ? !onSelect && mediaLayout === "list" ? <div className="cms-well"><div className="cms-table">
              <Table className="cms-media-table table-fixed">
                <TableHeader className="bg-muted/40"><TableRow>
                  <TableHead scope="col" className="px-3">{t("Název", "Name")}</TableHead>
                  <TableHead scope="col" className="hidden w-[22%] sm:table-cell">{t("Typ", "Type")}</TableHead>
                  <TableHead scope="col" className="w-12"><span className="sr-only">{t("Akce", "Actions")}</span></TableHead>
                </TableRow></TableHeader>
                <TableBody>{gridItems.map(({ item,isImage,displaySize }) => <TableRow key={item.path}>
                  <TableCell className="px-3 py-1">
                    <button type="button" className="flex w-full min-w-0 items-center gap-3 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-ring"
                      onClick={() => item.type === "dir" ? handleNavigate(item.path) : inspect(item,isImage)}>
                      <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-md border bg-muted">
                        {item.type === "dir" ? <Folder aria-hidden="true" className="size-4 text-muted-foreground" /> : isImage
                          ? <Thumbnail name={mediaConfig.name} path={item.path} alt="" className="size-full" />
                          : <File aria-hidden="true" className="size-4 text-muted-foreground" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium" title={item.name}>{item.name}</span>
                        {displaySize && <span className="sr-only">{displaySize}</span>}
                      </span>
                    </button>
                  </TableCell>
                  <TableCell className="hidden text-xs text-muted-foreground sm:table-cell">{item.type === "dir" ? t("Složka", "Folder") : item.extension?.toUpperCase()}</TableCell>
                  <TableCell>{item.type === "file" && <FileOptions path={item.path} sha={item.sha || ""} type="media" name={mediaConfig.name}
                    onDelete={handleDelete} onRename={handleRename}
                    extraActions={<DropdownMenuItem onSelect={() => inspect(item, isImage)}>{t("Detail souboru", "File details")}</DropdownMenuItem>}>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`${t("Akce", "Actions")} · ${item.name}`}><EllipsisVertical className="rotate-90" aria-hidden="true" /></Button>
                  </FileOptions>}</TableCell>
                </TableRow>)}</TableBody>
              </Table>
            </div>{fileCount}</div> : <div className={cn(!onSelect && "cms-well")}><ul className="grid grid-cols-2 gap-3 p-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {gridItems.map(({ item, isImage, displaySize }) =>
                  <li key={item.path}>
                    {item.type === "dir"
                      ? <MediaFolderTile item={item} onNavigate={handleNavigate} />
                      : <MediaFileTile
                          item={item}
                          mediaName={mediaConfig.name}
                          selectable={!!onSelect}
                          isSelected={selectedPaths.has(item.path)}
                          isImage={isImage}
                          displaySize={displaySize}
                          portalContainer={filesGridRef.current}
                          onSelect={handleSelect}
                          onDelete={handleDelete}
                          onRename={handleRename}
                          onInspect={onSelect ? undefined : inspect}
                        />
                    }

                  </li>
                )}
              </ul>{fileCount}</div>
            : <Empty className="border-0 shadow-none">
                <EmptyHeader>
                  <EmptyTitle>{mediaQuery || mediaFilter !== "all" ? t("Žádné výsledky", "No results") : <UiText text={"Empty folder"} />}</EmptyTitle>
                  {mediaQuery || mediaFilter !== "all" ? <Button type="button" variant="outline" onClick={() => {setMediaQuery("");setMediaFilter("all");}}>{t("Zrušit filtry", "Clear filters")}</Button>
                    : <EmptyDescription><UiText text={"Drag and drop files here, or use Upload to add files to this folder."} /></EmptyDescription>}
                </EmptyHeader>
              </Empty>
        }
      </div>
    </MediaUpload.DropZone>
  );

  if (!usePageHeader) {
    return (
      <MediaUpload media={mediaConfig.name} path={path} onUpload={handleUpload} extensions={filteredExtensions}>
        <div className="flex-1 flex flex-col space-y-4">
          <header className="flex items-center gap-x-2 justify-between">
            <div className="sm:flex-1">
              <div className="hidden sm:block min-w-0 truncate overflow-hidden">{breadcrumbNode}</div>
              <Button onClick={handleNavigateParent} size="icon-sm" variant="outline" className="shrink-0 sm:hidden" disabled={!path || path === mediaConfig.input}>
                <CornerLeftUp className="w-4 h-4"/>
              </Button>
            </div>
            <MediaHeaderActions
              actionNode={mediaActions.length > 0 ? (
                <RepoActionButtons
                  actions={mediaActions}
                  owner={config.owner}
                  repo={config.repo}
                  refName={config.branch}
                  contextType="media"
                  contextName={mediaConfig.name}
                  contextPath={path}
                  contextData={{
                    label: mediaConfig.label || mediaConfig.name,
                    input: mediaConfig.input,
                    output: mediaConfig.output,
                  }}
                />
              ) : undefined}
              mediaName={mediaConfig.name}
              path={path}
              onFolderCreate={handleFolderCreate}
            />
          </header>
          {mediaGrid}
        </div>
      </MediaUpload>
    );
  }

  return (
    <div className="flex-1 flex flex-col space-y-4">
      <MediaUpload media={mediaConfig.name} path={path} onUpload={handleUpload} extensions={filteredExtensions}>
        {mediaGrid}
      </MediaUpload>
      {detail && <MediaDetail key={detail.item.path} item={detail.item} image={detail.image} collection={mediaConfig.name}
        close={() => setDetail(null)} restoreFocus={() => detailTrigger.current?.focus()} onSaved={handleUpload} />}
    </div>
  );
};

export { MediaView };
