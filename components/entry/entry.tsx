"use client";

import { ErrorText } from "@/components/error-text";
import { ui, useUi } from "@/components/use-ui";
import { UiText } from "@/components/ui-text";
import { Fragment, useEffect, useState, useMemo, useCallback, useRef } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useConfig } from "@/contexts/config-context";
import { parseAndValidateConfig } from "@/lib/config";
import { resolveContentOperations } from "@/lib/operations";
import { requireApiSuccess } from "@/lib/api-client";
import { editorialCollection, editorialCollectionInfo, pragueDateTime } from "@/lib/editorial-article";
import { publicProjectPath } from "@/lib/project-url";
import { useLanguage } from "@/contexts/language-context";
import { getSchemaActions } from "@/lib/actions";
import {
  generateFilename,
  getPrimaryField,
  getSchemaByName,
  safeAccess,
} from "@/lib/schema";
import {
  getFileExtension,
  getFileName,
  getParentPath,
  getRelativePath,
  joinPathSegments,
  normalizePath
} from "@/lib/utils/file";
import type { ApiSuccess, EntryData, EntryHistoryItem, FileSaveData } from "@/types/api";
import type { Field } from "@/types/field";
import { EntryForm } from "./entry-form";
import { ContentEntryHeader } from "./content-entry-header";
import { VisualPageEntry } from "@/components/webs/visual-page-entry";
import { isVisualPage } from "@/lib/webs/visual-page";
import { legacyMarkdownPageBody, staticPageUrl, websiteUrl } from "@/lib/webs/site-navigation";
import { EditorAnnotationAction } from "./editor-annotation-action";
import { useSiteNavigation } from "@/hooks/use-site-navigation";
import { ArticlePreview, ArticleStatus, PublishArticleDialog, type ArticleAction } from "./article-workflow";
import { useArticleReceipt } from "./use-article-receipt";
import { EntryHistoryDropdown, EntryHistorySubmenu } from "./entry-history";
import { EmptyCreate } from "@/components/empty-create";
import { FileOptions } from "@/components/file/file-options";
import { RepoActionButtons } from "@/components/repo/repo-action-buttons";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Switch } from "@/components/ui/switch";
import { PageSeoFields, usePageSeo } from "@/components/webs/page-seo";
import { useUnsavedNavigation } from "@/components/unsaved-navigation";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { useRepoHeader } from "@/components/repo/repo-header-context";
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
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/localized-toast";
import { ArrowUpRight, CalendarDays, ChevronDown, EllipsisVertical, Eye, History, Lock, LockOpen, Save } from "lucide-react";
import useSWR, { useSWRConfig } from "swr";

type LintView = {
  state: {
    doc: {
      toString(): string;
    };
  };
};

type GroupTrailItem = {
  name: string;
  label?: string | null;
};

type EntryProps = {
  name?: string;
  path?: string;
  parent?: string;
  title?: string;
  headerMeta?: ReactNode;
  onSave?: (data: Record<string, unknown>) => void;
  templateLocale?: string;
};

export function Entry(props: EntryProps) {
  const { config, role } = useConfig();
  const fallback = <StandardEntry {...props} />;
  if (role === "reader" || !config || !props.path || !isVisualPage(config.owner, config.repo, config.branch, normalizePath(props.path))) return fallback;
  const path = normalizePath(props.path);
  const endpoint = `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/webs-visual-page`;
  return <VisualPageEntry key={endpoint + path} endpoint={endpoint} path={path} title={props.title} fallback={fallback} />;
}

function StandardEntry({
  name = "",
  path: initialPath,
  parent,
  title,
  headerMeta,
  onSave, templateLocale,
}: EntryProps) {
  const ui = useUi();
  const { t } = useLanguage();
  const [path, setPath] = useState<string | undefined>(initialPath);
  const [entry, setEntry] = useState<EntryData | null>();
  const [sha, setSha] = useState<string | undefined>();
  const [displayTitle, setDisplayTitle] = useState<string>(() => {
    if (title) return title;
    if (initialPath && initialPath !== ".pages.yml") {
      return `Editing "${getFileName(normalizePath(initialPath))}"`;
    }
    return "Edit";
  });
  const [isLoading, setIsLoading] = useState(path ? true : false);
  const [isSaving, setIsSaving] = useState(false);
  const [isFormDirty, setIsFormDirty] = useState(false);
  const [hasRegisteredChanges, setHasRegisteredChanges] = useState(false);
  const [error, setError] = useState<string | undefined | null>(null);
  const changeVersionRef = useRef(0);
  const previewButton = useRef<HTMLButtonElement>(null);
  const saveOptionsButton = useRef<HTMLButtonElement>(null);
  const publishButton = useRef<HTMLButtonElement>(null);
  const dateButton = useRef<HTMLButtonElement>(null);
  const publicationTrigger = useRef<HTMLButtonElement | null>(null);
  const [articleError, setArticleError] = useState<string | null>(null);
  const [articlePreview, setArticlePreview] = useState<Record<string, unknown> | null>(null);
  const [articleDialog, setArticleDialog] = useState<"publish" | "schedule" | "withdraw" | null>(null);
  const [visibilitySelection, setPrivateSelection] = useState(false);
  const { mutate } = useSWRConfig();

  const router = useRouter();

  const { config, role } = useConfig();
  if (!config) throw new Error(`Configuration not found.`);

  const schema = useMemo(() => {
    if (!name) return;
    return getSchemaByName(config?.object, name)
  }, [config, name]);
  const schemaType = schema?.type;
  const canSetPrivate = schema?.fields?.some((field: Field) => field.name === "visibility" && field.type === "select" && !field.readonly) === true;
  const editorial = editorialCollectionInfo(name);
  const isPage = editorial?.page === true;
  const contentExtension = isPage ? ".json" : ".md";
  const isArticle = schemaType === "collection" && schema?.fields?.some((field: Field) => field.name === "body" && field.type === "rich-text")
    && editorialCollection(config.repo, config.branch, name, path)
    && (!parent || normalizePath(parent) === schema.path);
  const projectPath = `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}`;
  const { data: navigation } = useSiteNavigation(templateLocale ? projectPath : null);
  const templateUrl = staticPageUrl(navigation, path, config.repo);
  const markdownPageField = templateLocale && legacyMarkdownPageBody(config.repo, path);
  const collectionPath = `${projectPath}/collection/${encodeURIComponent(name)}`;
  const pageLocale = templateLocale ?? (isPage ? editorial?.locale : undefined);
  const backHref = publicProjectPath(pageLocale ? `${projectPath}/pages/${pageLocale}` : collectionPath);
  const savedArticleStatus = entry?.contentObject?.status;
  const isPrivateEntry = entry?.contentObject?.visibility === "private";
  const privateSelection = canSetPrivate ? visibilitySelection : isPrivateEntry;
  const scheduledDate = typeof entry?.contentObject?.published_at === "string" ? entry.contentObject.published_at : "";
  const isPublishedArticle = savedArticleStatus === "published" && !isPrivateEntry;
  const futurePublication = scheduledDate > pragueDateTime();
  const isScheduledArticle = isPublishedArticle && futurePublication;
  const seoPath = websiteUrl(templateUrl)?.pathname;
  const seo = usePageSeo(Boolean(templateLocale && seoPath));
  const hasPageSeo = seo.available && seoPath && (!seo.values || seo.values.some(row => row.path === seoPath));
  const articleDirty = isFormDirty || hasRegisteredChanges || seo.dirty;
  const { pending: leavingEditor, confirmation: leaveConfirmation } = useUnsavedNavigation(articleDirty && (isArticle || Boolean(templateLocale)));
  const revision = isArticle && entry?.path === path ? entry?.revision : undefined;
  const articleApiUrl = isArticle ? `/api${projectPath}/webs-article` : null;
  const publication = useArticleReceipt(articleApiUrl, path, revision);
  const publicPage = !isPrivateEntry && publication.receipt?.state === "live" ? websiteUrl(publication.receipt.publicUrl) : null;
  const savedPreviewUrl = !isPrivateEntry && publication.receipt?.state !== "live" ? websiteUrl(publication.receipt?.previewUrl)?.href : null;
  const annotationPath = publicPage?.pathname ?? websiteUrl(savedPreviewUrl)?.pathname;
  const canSchedule = !privateSelection && (!isPublishedArticle || isScheduledArticle);
  const dateValue = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/.exec(scheduledDate);
  const formattedDate = dateValue ? `${dateValue[3]}/${dateValue[2]}/${dateValue[1]}${dateValue[4] ? ` ${dateValue[4]}` : ""}` : "";
  const confirmedUrl = isPrivateEntry ? null : publication.receipt?.publicUrl || publication.receipt?.previewUrl;
  const articleAddress = confirmedUrl && URL.canParse(confirmedUrl) ? new URL(confirmedUrl).pathname
    : path ? getFileName(path).replace(/\.(md|json)$/i, "") : undefined;
  const operations = useMemo(
    () =>
      resolveContentOperations({
        schema,
        scope:
          path === ".pages.yml" || initialPath === ".pages.yml"
            ? "settings"
            : undefined,
      }),
    [initialPath, path, schema],
  );
  const readOnly = role === "reader" || (role === "editor" && name?.startsWith("kategorie-"));
  const canCreate = !readOnly && operations.create;
  const canRename = operations.rename;
  const canDelete = operations.delete;
  const isFileEditorMode = !schema?.fields || schema.fields.length === 0;
  const filenameFieldMode = useMemo(() => {
    if (!schema || schema.type !== "collection") return "hidden";
    if (schema.filenameField === true) return "enabled";
    if (schema.filenameField === "create") return "create";
    if (schema.filenameField === false) return "hidden";
    return isFileEditorMode ? "enabled" : "hidden";
  }, [isFileEditorMode, schema]);
  const showFilenameField = useMemo(() => {
    if (schemaType !== "collection") return false;
    if (filenameFieldMode === "enabled") return true;
    if (filenameFieldMode === "create") return !path;
    return false;
  }, [filenameFieldMode, path, schemaType]);
  const [filenameValue, setFilenameValue] = useState("");
  const [isFilenameUnlocked, setIsFilenameUnlocked] = useState(false);

  const entryFields = useMemo(() => {
    return !schema?.fields || schema.fields.length === 0
      ? [{
          name: "body",
          type: "code",
          label: showFilenameField ? ui("Content") : false,
          options: {
            format: schema?.extension || (entry?.name && getFileExtension(entry.name)) || "markdown",
            lintFn: path === ".pages.yml"
              ? (view: LintView) => {
                  const {parseErrors, validationErrors} = parseAndValidateConfig(view.state.doc.toString());
                  return [...parseErrors, ...validationErrors];
                }
              : undefined
          }
        }]
      : schema?.list === true
        ? [{
            name: "listWrapper",
            label: false,
            type: "object",
            list: true,
            fields: schema.fields
          }]
        : markdownPageField
          ? schema.fields.map((field: Field) => field.name === markdownPageField && ["string", "text", "rich-text"].includes(field.type)
            ? { ...field, type: "rich-text", options: { ...field.options, format: "markdown", switcher: true } }
            : field)
          : schema.fields;
  }, [schema, entry, path, markdownPageField, showFilenameField, ui]);

  const entryContentObject = useMemo(() => {
    return path
      ? schema?.list === true
        ? { listWrapper: entry?.contentObject }
        : entry?.contentObject
      : schema?.list === true
        ? { listWrapper: [] }
        : {};
  }, [schema, entry, path]);

  useEffect(() => {
    if (!showFilenameField || schemaType !== "collection" || !schema) return;

    if (path) {
      setFilenameValue(getFileName(normalizePath(path)));
      setIsFilenameUnlocked(false);
      return;
    }

    const generated = generateFilename(schema.filename, schema, entryContentObject as Record<string, unknown>);
    setFilenameValue(isArticle ? "" : generated || "untitled");
    setIsFilenameUnlocked(true);
  }, [entryContentObject, isArticle, path, schema, schemaType, showFilenameField]);

  const entryApiUrl = useMemo(() => (
    path
      ? `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/entries/${encodeURIComponent(path)}?name=${encodeURIComponent(name)}`
      : null
  ), [config.branch, config.owner, config.repo, name, path]);

  const fetchEntryByUrl = useCallback(async (apiUrl: string): Promise<EntryData> => {
    const response = await fetch(apiUrl);
    const data = await requireApiSuccess<any>(
      response,
      "Failed to fetch entry",
    );
    return data.data as EntryData;
  }, []);

  const {
    data: swrEntryData,
    error: swrEntryError,
    isLoading: swrEntryLoading,
    mutate: mutateEntry,
  } = useSWR<EntryData>(
    entryApiUrl,
    fetchEntryByUrl,
    {
      revalidateOnFocus: !isArticle,
      revalidateOnReconnect: !isArticle,
      dedupingInterval: 2000,
    },
  );

  useEffect(() => {
    if (!path) return;
    setIsLoading(swrEntryLoading);
  }, [path, swrEntryLoading]);

  useEffect(() => {
    if (!swrEntryData || !path) return;
    setEntry(swrEntryData);
    setSha(swrEntryData.sha);
    setHasRegisteredChanges(false);
    setIsLoading(false);
    setError(null);

    if (initialPath && schema && schema.type === "collection") {
      const primaryField = getPrimaryField(schema);
      const primaryValue = primaryField
        ? safeAccess(swrEntryData.contentObject ?? {}, primaryField)
        : undefined;
      const hasPrimaryValue = typeof primaryValue === "string"
        ? primaryValue !== ""
        : primaryValue != null;
      const titleValue = hasPrimaryValue
        ? String(primaryValue)
        : getFileName(normalizePath(path));
      setDisplayTitle(`Editing "${titleValue}"`);
    } else if (!title && path && path !== ".pages.yml") {
      setDisplayTitle(`Editing "${getFileName(normalizePath(path))}"`);
    }
  }, [initialPath, path, schema, swrEntryData, title]);

  useEffect(() => {
    if (!swrEntryError) return;
    const message = swrEntryError instanceof Error ? swrEntryError.message : ui("Failed to fetch entry.");
    setError(message);
    setIsLoading(false);
  }, [swrEntryError, ui]);

  const historyApiUrl = useMemo(() => (
    path
      ? `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/entries/${encodeURIComponent(path)}/history?name=${encodeURIComponent(name)}`
      : null
  ), [config.branch, config.owner, config.repo, name, path]);

  const historyKey = useMemo(
    () => historyApiUrl ? [historyApiUrl, sha ?? ""] as const : null,
    [historyApiUrl, sha],
  );

  const fetchEntryHistory = useCallback(async ([apiUrl]: readonly [string, string]): Promise<EntryHistoryItem[]> => {
    const response = await fetch(apiUrl);
    const data = await requireApiSuccess<any>(
      response,
      "Failed to fetch entry's history",
    );
    return data.data as EntryHistoryItem[];
  }, []);

  const { data: historyData } = useSWR<EntryHistoryItem[]>(
    historyKey,
    fetchEntryHistory,
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      dedupingInterval: 2000,
    },
  );

  const currentFilename = useMemo(
    () => path ? getFileName(normalizePath(path)) : "",
    [path],
  );
  const filenameChanged = showFilenameField
    && filenameValue.trim().length > 0
    && filenameValue.trim() !== currentFilename;

  const onSubmit = async (contentObject: Record<string, unknown>, action?: ArticleAction) => {
    if (isArticle && !action) return;
    setIsSaving(true);
    setArticleError(null);
    const submitStartChangeVersion = changeVersionRef.current;

    const savePromise = (async (): Promise<ApiSuccess<FileSaveData>> => {
        if (seo.dirty) {
          if (!await seo.save()) throw new Error(t("SEO se nepodařilo uložit.", "Could not save page SEO."));
          if (!isFormDirty && !hasRegisteredChanges) {
            return { status: "success", message: t("SEO uloženo.", "Page SEO saved."), data: {} };
          }
        }
        if (isArticle && (typeof contentObject.title !== "string" || !contentObject.title.trim())) {
          throw new Error(t("Doplňte nadpis článku.", "Enter a title for the article."));
        }
        if (isArticle && !isPage && action?.kind === "publish" && !privateSelection && !String(contentObject.body ?? "").trim()) {
          throw new Error(t("Nejdřív napište text článku. Prázdný článek můžete uložit jako koncept.", "Write the article before publishing. You can save an empty article as a draft."));
        }
        if (action?.kind === "publish" && action.date && action.date <= pragueDateTime()) {
          throw new Error(t("Čas vydání musí být v budoucnosti.", "The publication time must be in the future."));
        }
        const articleValues: Record<string, unknown> = !action ? contentObject : {
          ...contentObject,
          ...(action.kind === "withdraw" && !isScheduledArticle && canSetPrivate ? { visibility: "private" } : {}),
          status: action.kind === "publish" ? "published" : "draft",
          // Keep the original publication date when updating an already public article.
          published_at: action.kind === "withdraw" ? "" : action.kind === "draft" ? scheduledDate
            : action.date ?? (isScheduledArticle ? pragueDateTime() : isPublishedArticle ? scheduledDate : ""),
        };
        let savePath = path;
        const trimmedFilename = filenameValue.trim();
        const normalizedFilename = isArticle && !path && trimmedFilename
          ? trimmedFilename.replace(/\.(md|json)$/i, "") + contentExtension
          : normalizePath(trimmedFilename).split("/").pop() || "";

        if (!isArticle && showFilenameField && !normalizedFilename) {
          throw new Error("Vyplňte název souboru.");
        }

        let saveSha = sha;
        if (!savePath) {
          if (!schema) throw new Error("Cannot create entry without schema.");
          if (!canCreate) throw new Error("Creating entries in this content item isn't allowed.");
          const basePath = parent ?? schema.path;
          if (basePath == null) throw new Error("Cannot create entry without a target path.");
          const generatedFilename = showFilenameField && (!isArticle || normalizedFilename)
            ? normalizedFilename
            : generateFilename(schema.filename, schema, articleValues);
          if (isArticle && (!generatedFilename.endsWith(contentExtension) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(generatedFilename.slice(0, -contentExtension.length)))) {
            throw new Error(t("Do adresy zadejte malá písmena bez diakritiky, čísla a pomlčky.", "Use lowercase letters, numbers and hyphens in the address."));
          }
          savePath = joinPathSegments([basePath, generatedFilename]);
        } else if (filenameChanged && !canRename && schemaType === "collection") {
          throw new Error("Renaming this entry isn't allowed.");
        } else if (
          showFilenameField
          && filenameFieldMode === "enabled"
          && isFilenameUnlocked
          && filenameChanged
          && schemaType === "collection"
        ) {
          const newPath = joinPathSegments([getParentPath(savePath), normalizedFilename]);
          const renameResponse = await fetch(
            `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/files/${encodeURIComponent(savePath)}/rename`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                type: "content",
                name,
                newPath,
              }),
            },
          );
          const renamed = await requireApiSuccess<{ data?: { sha?: string } }>(renameResponse, "Failed to rename file");
          saveSha = renamed.data?.sha ?? sha;
          savePath = newPath;
          setPath(newPath);
          setIsFilenameUnlocked(false);
          router.replace(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}/edit/${encodeURIComponent(newPath)}`);

          const collectionKeyPrefix = `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collections/${encodeURIComponent(name)}?`;
          void mutate((key) => typeof key === "string" && key.startsWith(collectionKeyPrefix));
        }

        const response = await fetch(`/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/files/${encodeURIComponent(savePath)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: path === ".pages.yml" ? "settings" : "content",
            name,
            content: schema?.list === true
              ? articleValues.listWrapper
              : articleValues,
            sha: saveSha,
            ...(isArticle && !path ? { onConflict: "error" } : {}),
          }),
        });
        const data = await requireApiSuccess<ApiSuccess<FileSaveData>>(
          response,
          "Failed to save file",
        );

        if (data.data.sha !== sha) setSha(data.data.sha);
        if (submitStartChangeVersion === changeVersionRef.current) {
          setHasRegisteredChanges(false);
          if ((isArticle || templateLocale) && path && data.data.sha && data.data.path) {
            const savedEntry: EntryData = {
              sha: data.data.sha,
              path: data.data.path,
              name: data.data.name,
              revision: data.data.revision,
              contentObject: schema?.list === true ? articleValues.listWrapper as Record<string, unknown> :
                isPrivateEntry && !canSetPrivate ? { ...articleValues, visibility: "private" } : articleValues,
            };
            setEntry(savedEntry);
            void mutateEntry(savedEntry, { revalidate: false });
          }
        }

        if (!path && schemaType === "collection" && data.data.path) {
          const next = `${collectionPath}/edit/${encodeURIComponent(data.data.path)}`;
          if (isArticle) router.replace(publicProjectPath(next));
          else router.push(next);
        }
        if (schemaType === "collection") {
          const collectionKeyPrefix = `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collections/${encodeURIComponent(name)}?`;
          void mutate((key) => typeof key === "string" && key.startsWith(collectionKeyPrefix));
        }

        return data;
    })();

    if (!isArticle) toast.promise(savePromise, {
      loading: "Saving your file",
      success: (response: ApiSuccess<FileSaveData>) => {
        if (onSave) onSave(response.data);
        return response.message;
      },
      error: (error: unknown) => error instanceof Error ? error.message : ui("Failed to save file."),
    });

    try {
      const result = await savePromise;
      if (isArticle) onSave?.(result.data);
      if (submitStartChangeVersion === changeVersionRef.current) {
        setHasRegisteredChanges(false);
      }
    } catch (error: unknown) {
      if (isArticle) {
        setArticleError(error instanceof Error ? error.message : t("Článek se nepodařilo uložit.", "Could not save the article."));
      } else if (error instanceof Error) {
        console.error(error.message);
      } else {
        console.error(error);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const isBusy = isLoading || isSaving;
  const requestArticleAction = useCallback((intent: "preview" | "draft" | "publish" | "withdraw", date?: string) => {
    const form = document.getElementById("entry-form");
    if (!(form instanceof HTMLFormElement)) return;
    const submitter = document.createElement("button");
    submitter.type = "submit";
    submitter.hidden = true;
    submitter.dataset.articleAction = intent;
    if (date) submitter.dataset.articleDate = date;
    form.append(submitter);
    form.requestSubmit(submitter);
    submitter.remove();
  }, []);

  useEffect(() => {
    const handleSaveShortcut = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "s") return;
      if (!event.metaKey && !event.ctrlKey) return;
      if (event.altKey) return;

      event.preventDefault();
      if (isBusy || articleDialog || articlePreview || leavingEditor) return;
      if (isArticle) {
        if (!articleDirty && path) return;
        if (isPublishedArticle) setArticleDialog("publish");
        else requestArticleAction("draft");
        return;
      }

      const form = document.getElementById("entry-form");
      if (form instanceof HTMLFormElement) {
        form.requestSubmit();
      }
    };

    window.addEventListener("keydown", handleSaveShortcut);
    return () => window.removeEventListener("keydown", handleSaveShortcut);
  }, [articleDialog, articleDirty, articlePreview, isArticle, isBusy, isPublishedArticle, leavingEditor, path, requestArticleAction]);

  const handleDelete = useCallback((path: string) => {
    // TODO: disable save button or freeze form while deleting?
    if (schemaType === "collection") {
      const collectionKeyPrefix = `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collections/${encodeURIComponent(name)}?`;
      void mutate((key) => typeof key === "string" && key.startsWith(collectionKeyPrefix));
    }
    if (schemaType === "collection") {
      router.push(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}`);
    } else {
      if (entryApiUrl) {
        void mutate(entryApiUrl, undefined, { revalidate: true });
      }
      void mutateEntry();
    }
  }, [config.branch, config.owner, config.repo, entryApiUrl, mutate, mutateEntry, name, router, schemaType]);

  const handleRename = useCallback((oldPath: string, newPath: string) => {
    if (schemaType === "collection") {
      const collectionKeyPrefix = `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collections/${encodeURIComponent(name)}?`;
      void mutate((key) => typeof key === "string" && key.startsWith(collectionKeyPrefix));
    }
    if (entryApiUrl) {
      void mutate(entryApiUrl, undefined, { revalidate: false });
    }
    setPath(newPath);
    router.replace(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}/edit/${encodeURIComponent(newPath)}`);
  }, [config.branch, config.owner, config.repo, entryApiUrl, mutate, name, router, schemaType]);

  const breadcrumbNode = useMemo(() => {
    if (!schema) {
      return <BreadcrumbPage className="font-semibold truncate">{displayTitle}</BreadcrumbPage>;
    }

    const groupTrail: GroupTrailItem[] = Array.isArray(schema.groupTrail)
      ? schema.groupTrail
      : [];

    if (schemaType !== "collection") {
      return (
        <>
          {groupTrail.map((group) => (
            <Fragment key={`group-${group.name}`}>
              <BreadcrumbItem>
                <span>{group.label || group.name}</span>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </Fragment>
          ))}
          <BreadcrumbItem className="truncate">
            <BreadcrumbPage className="font-semibold truncate">{displayTitle}</BreadcrumbPage>
          </BreadcrumbItem>
        </>
      );
    }

    const rootLabel = schema.label || schema.name || name;

    if (!path) {
      return (
        <>
          {groupTrail.map((group) => (
            <Fragment key={`group-${group.name}`}>
              <BreadcrumbItem>
                <span>{group.label || group.name}</span>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </Fragment>
          ))}
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href={`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}`}>
                {rootLabel}
              </Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem className="truncate">
            <BreadcrumbPage className="font-semibold truncate">{displayTitle}</BreadcrumbPage>
          </BreadcrumbItem>
        </>
      );
    }

    const rootPath = normalizePath(schema.path);
    const parentPath = normalizePath(getParentPath(path));
    const relativePath = getRelativePath(parentPath, rootPath);
    const segments = relativePath ? relativePath.split("/").filter(Boolean) : [];

    const parentEntries = segments.map((segment, index) => ({
      name: segment,
      path: joinPathSegments([rootPath, segments.slice(0, index + 1).join("/")]),
    }));

    const immediateParent = parentEntries.length > 0 ? parentEntries[parentEntries.length - 1] : null;
    const middleEntries = parentEntries.length > 1 ? parentEntries.slice(0, -1) : [];

    return (
      <>
        {groupTrail.map((group) => (
          <Fragment key={`group-${group.name}`}>
            <BreadcrumbItem>
              <span>{group.label || group.name}</span>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
          </Fragment>
        ))}
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link href={`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}`}>
              {rootLabel}
            </Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />

        {middleEntries.length > 0 && (
          <>
            <BreadcrumbItem>
              <DropdownMenu>
                <DropdownMenuTrigger className="flex items-center">
                  <BreadcrumbEllipsis className="h-4 w-4" />
                  <span className="sr-only"><UiText text={"Show hidden segments"} /></span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {middleEntries.map((entry) => (
                    <DropdownMenuItem key={entry.path} asChild>
                      <Link href={`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}?path=${encodeURIComponent(entry.path)}`}>
                        {entry.name}
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
          </>
        )}

        {immediateParent && (
          <>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href={`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}?path=${encodeURIComponent(immediateParent.path)}`}>
                  {immediateParent.name}
                </Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
          </>
        )}

        <BreadcrumbItem className="truncate">
          <BreadcrumbPage className="font-semibold truncate">{displayTitle}</BreadcrumbPage>
        </BreadcrumbItem>
      </>
    );
  }, [config.branch, config.owner, config.repo, displayTitle, name, path, schema, schemaType]);
  const isCreationBlocked = !path && schemaType === "collection" && !canCreate;
  const showHeaderActions = error !== "Not found" && !isCreationBlocked;
  const headerActionsNode = useMemo(() => {
    if (!schema || !path) return null;

    if (schemaType === "file") {
      const fileActions = getSchemaActions(schema);
      if (fileActions.length === 0) return null;

      return (
        <RepoActionButtons
          actions={fileActions}
          owner={config.owner}
          repo={config.repo}
          refName={config.branch}
          contextType="file"
          contextName={schema.name}
          contextPath={path}
          contextData={{
            label: schema.label || schema.name,
            sha: sha ?? null,
            content: entry?.contentObject ?? null,
          }}
        />
      );
    }

    if (schemaType === "collection" && entry) {
      const entryActions = getSchemaActions(schema, "entry");
      if (entryActions.length === 0) return null;

      return (
        <RepoActionButtons
          actions={entryActions}
          owner={config.owner}
          repo={config.repo}
          refName={config.branch}
          contextType="entry"
          contextName={schema.name}
          contextPath={path}
          contextData={{
            label: schema.label || schema.name,
            entryName: entry.name ?? null,
            sha: sha ?? null,
            content: entry.contentObject ?? null,
          }}
        />
      );
    }

    return null;
  }, [config.branch, config.owner, config.repo, entry, path, schema, schemaType, sha]);

  const standardActions = useMemo(() => showHeaderActions ? (
        <>
          {headerActionsNode}
          {path && (
            historyData && historyData.length > 0 && !isLoading
              ? (
                <EntryHistoryDropdown
                  history={historyData}
                  path={path}
                  triggerVariant="outline"
                  triggerSize="icon"
                />
              )
              : <Button variant="outline" size="icon" className="shrink-0" disabled><History /></Button>
          )}
          <Button
            type="submit"
            form="entry-form"
            disabled={
              isBusy ||
              (showFilenameField && filenameValue.trim().length === 0) ||
              (
                Boolean(path) &&
                !(
                  articleDirty
                  || (
                    showFilenameField
                    && filenameFieldMode === "enabled"
                    && isFilenameUnlocked
                    && filenameChanged
                  )
                )
              )
            }
            aria-label={ui("Save")}
          >
            <Save className="size-4 sm:hidden" />
            <span className="hidden sm:inline"><UiText text={"Save"} /></span>
          </Button>
          {path && (
            <ButtonGroup>
              {sha
                ? (
                  <FileOptions
                    path={path}
                    sha={sha}
                    type={path === ".pages.yml" ? "settings" : (schemaType ?? "content")}
                    name={name}
                    canDelete={canDelete}
                    canRename={canRename}
                    onDelete={handleDelete}
                    onRename={handleRename}
                  >
                    <Button variant="outline" size="icon" disabled={isBusy}>
                      <EllipsisVertical />
                    </Button>
                  </FileOptions>
                )
                : <Button variant="outline" size="icon" disabled><EllipsisVertical /></Button>
              }
            </ButtonGroup>
          )}
        </>
  ) : null, [canDelete, canRename, filenameChanged, filenameFieldMode, filenameValue, handleDelete, handleRename, articleDirty, headerActionsNode, historyData, isBusy, isFilenameUnlocked, isFormDirty, isLoading, name, path, schemaType, sha, showFilenameField, showHeaderActions, ui]);

  const headerNode = useMemo(() => templateLocale ? (
    <ContentEntryHeader backHref={backHref} title={title || displayTitle}>
      <EditorAnnotationAction path={websiteUrl(templateUrl)?.pathname} source={path} />
      {standardActions}
    </ContentEntryHeader>
  ) : (
    <div className="flex min-w-0 items-center gap-2">
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
        <Breadcrumb className="min-w-0 overflow-hidden">
          <BreadcrumbList className="min-w-0 flex-nowrap font-semibold text-lg">{breadcrumbNode}</BreadcrumbList>
        </Breadcrumb>
        {headerMeta}
      </div>
      {standardActions && <div className="flex shrink-0 items-center gap-x-2">{standardActions}</div>}
    </div>
  ), [backHref, breadcrumbNode, displayTitle, headerMeta, standardActions, t, templateLocale, templateUrl, path, title]);

  const articleHeader = useMemo(() => {
    const moreLabel = isPage ? t("Další akce stránky", "More page actions") : t("Další akce článku", "More article actions");
    const moreButton = <Button type="button" variant="ghost" size="icon" disabled={isBusy} aria-label={moreLabel}><EllipsisVertical aria-hidden="true" className="rotate-90" /></Button>;
    const moreItems = <>
      {path && historyData && !isLoading && <EntryHistorySubmenu path={path} history={historyData} />}
      {savedPreviewUrl && <DropdownMenuItem asChild>
        <a href={savedPreviewUrl} target="_blank" rel="noreferrer"><ArrowUpRight aria-hidden="true" />{t("Uložená verze", "Saved version")}</a>
      </DropdownMenuItem>}
      <DropdownMenuItem asChild className="min-[851px]:hidden">
        <a href="#article-details" onClick={event => {
          event.preventDefault();
          requestAnimationFrame(() => document.getElementById("article-details")?.focus());
        }}>{t("Nastavení", "Settings")}</a>
      </DropdownMenuItem>
    </>;
    return <ContentEntryHeader backHref={backHref} splitDraft={!isPage && !isPublishedArticle && !isScheduledArticle}
      title={path ? String(entry?.contentObject?.title || getFileName(path)) : isPage ? t("Nová stránka", "New page") : t("Nový článek", "New article")}
      marker={<span aria-hidden="true" className={isScheduledArticle ? "size-2 shrink-0 rounded-full bg-amber-500" : isPublishedArticle ? "size-2 shrink-0 rounded-full bg-emerald-500" : "size-2 shrink-0 rounded-full bg-muted-foreground/50"} />}>
      {!error && !isCreationBlocked && (
        <>
          <EditorAnnotationAction path={annotationPath} />
          {path && sha ? (
            <FileOptions path={path} sha={sha} type="collection" name={name} canDelete={!articleDirty && canDelete} canRename={!articleDirty && canRename}
              extraActions={moreItems} onDelete={handleDelete} onRename={handleRename}>{moreButton}</FileOptions>
          ) : <DropdownMenu>
            <DropdownMenuTrigger asChild>{moreButton}</DropdownMenuTrigger>
            <DropdownMenuContent align="end">{moreItems}</DropdownMenuContent>
          </DropdownMenu>}
          {!isPage && !isPublishedArticle && !isScheduledArticle && <Button type="button" variant="outline" disabled={isBusy || Boolean(path && !articleDirty)} onClick={() => requestArticleAction("draft")}>
            {t("Uložit koncept", "Save draft")}
          </Button>}
          <ButtonGroup className="editorial-save">
            <Button ref={publishButton} type="button"
              disabled={isBusy || Boolean(path && isPublishedArticle && !isScheduledArticle && !articleDirty)}
              onClick={() => !isPage && !privateSelection && !isScheduledArticle && !futurePublication ? requestArticleAction("publish") : setArticleDialog("publish")}>
              {privateSelection ? t("Uložit soukromě", "Save privately") : isScheduledArticle ? t("Upravit plán", "Edit schedule")
                : isPublishedArticle ? t("Zveřejnit změny", "Publish changes") : t("Zveřejnit", "Publish")}
            </Button>
            {(isPage || canSchedule || isPublishedArticle) && <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button ref={saveOptionsButton} type="button" size="icon" className="border-s border-white/25" disabled={isBusy} aria-label={t("Další možnosti uložení", "More save options")}><ChevronDown aria-hidden="true" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {!isPage && canSchedule && !isScheduledArticle && !privateSelection && <DropdownMenuItem onSelect={() => setArticleDialog("schedule")}><CalendarDays aria-hidden="true" />{t("Naplánovat zveřejnění", "Schedule publication")}</DropdownMenuItem>}
                {isPublishedArticle
                  ? <DropdownMenuItem variant="destructive" onSelect={() => setArticleDialog("withdraw")}>
                      {isScheduledArticle ? t("Zrušit plán", "Cancel schedule") : canSetPrivate ? t("Nastavit jako soukromé", "Make private") : t("Přepnout na koncept", "Switch to draft")}
                    </DropdownMenuItem>
                  : isPage && <DropdownMenuItem disabled={Boolean(path && !articleDirty)} onSelect={() => requestArticleAction("draft")}>
                      {t("Uložit koncept", "Save draft")}
                    </DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>}
          </ButtonGroup>
        </>
      )}
    </ContentEntryHeader>
  }, [annotationPath, articleDirty, backHref, canDelete, canRename, canSetPrivate, entry, error, handleDelete, handleRename, historyData, isPage,
    canSchedule, futurePublication, isBusy, isCreationBlocked, isLoading, isPublishedArticle, isScheduledArticle, name, path, privateSelection, requestArticleAction, savedPreviewUrl, sha, t]);

  useRepoHeader({ header: readOnly ? null : isArticle ? articleHeader : headerNode, ownsActions: isArticle || Boolean(templateLocale) });

  const loadingSkeleton = useMemo(() => (
    <div className="w-full max-w-screen-md mx-auto grid items-start gap-6">
      {path !== ".pages.yml"
        ?
          <>
            <div className="space-y-2">
              <Skeleton className="w-24 h-5 rounded" />
              <Skeleton className="w-full h-10 rounded-md" />
            </div>
            <div className="space-y-2">
              <Skeleton className="w-24 h-5 rounded" />
              <Skeleton className="w-full h-10 rounded-md" />
            </div>
            <div className="space-y-2">
              <Skeleton className="w-24 h-5 rounded" />
              <div className="grid grid-flow-col auto-cols-max gap-4">
                <Skeleton className="w-28 h-28 rounded-md" />
                <Skeleton className="w-28 h-28 rounded-md" />
                <Skeleton className="w-28 h-28 rounded-md" />
              </div>
            </div>
            <div className="space-y-2">
              <Skeleton className="w-24 h-5 rounded" />
              <Skeleton className="w-full h-60 rounded-md" />
            </div>
          </>
        : <Skeleton className="w-full h-96 rounded-md" />
      }
    </div>
  ), [path]);


  if (error && isArticle) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border bg-card p-5" role="alert">
        <h2 className="font-semibold">{t("Článek se nepodařilo načíst", "Could not load the article")}</h2>
        <p className="mt-1 text-sm text-muted-foreground wrap-anywhere"><ErrorText text={String(error)} /></p>
        <Button className="mt-4" variant="outline" onClick={() => void mutateEntry().catch(() => {})}>
          {t("Zkusit znovu", "Try again")}
        </Button>
      </div>
    );
  }

  if (error) {
    // TODO: should we use a custom error class with code?
    // TODO: errors show no header (unlike collection and media). Consider standardizing templates.
    if (error === "Not found") {
      const isSettingsPage = path === ".pages.yml";
      return (
        <div className="absolute inset-0 p-4 md:p-6 flex items-center justify-center">
          <Empty className="max-w-[420px] flex-none">
            <EmptyHeader>
              <EmptyTitle>{isSettingsPage ? ui("Configuration not found") : ui("File not found")}</EmptyTitle>
              <EmptyDescription>
                {isSettingsPage
                  ? ui("The configuration file \".pages.yml\" does not exist yet.")
                  : `The file "${path ?? schema?.path ?? "unknown"}" does not exist yet.`}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              {isSettingsPage ? (
                <EmptyCreate type="settings"><UiText text={"Create configuration file"} /></EmptyCreate>
              ) : canCreate ? (
                <EmptyCreate type="content" name={schema?.name ?? name}><UiText text={"Create file"} /></EmptyCreate>
              ) : null}
            </EmptyContent>
          </Empty>
        </div>
      );
    } else {
      return (
        <div className="absolute inset-0 p-4 md:p-6 flex items-center justify-center">
          <Empty className="max-w-[420px] flex-none">
            <EmptyHeader>
              <EmptyTitle><UiText text={"Something went wrong"} /></EmptyTitle>
              <EmptyDescription><ErrorText text={String(error)}/></EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Link
                className="inline-flex items-center justify-center rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-xs hover:bg-primary/90"
                href={`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/configuration`}
              >
                <UiText text={"Go to configuration"} /> </Link>
            </EmptyContent>
          </Empty>
        </div>
      );
    }
  }

  if (!path && schemaType === "collection" && !canCreate) {
    return (
      <div className="absolute inset-0 p-4 md:p-6 flex items-center justify-center">
        <Empty className="max-w-[420px] flex-none">
          <EmptyHeader>
            <EmptyTitle><UiText text={"Creating entries is disabled"} /></EmptyTitle>
            <EmptyDescription>
              <UiText text={"New entries are not allowed for this collection."} /> </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              className="inline-flex items-center justify-center rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-xs hover:bg-primary/90"
              href={`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}`}
            >
              <UiText text={"Back to collection"} /> </Link>
          </EmptyContent>
        </Empty>
      </div>
    );
  }

  if (isLoading) return loadingSkeleton;

  if (readOnly) return <article className="cms-panel mx-auto w-full max-w-3xl space-y-4 p-5 wrap-anywhere">
    <h1 className="text-xl font-semibold">{String(entry?.contentObject?.title || name)}</h1>
    <p className="text-sm text-muted-foreground">{t("Pouze ke čtení", "Read only")}</p>
    <ReadContent value={entry?.contentObject} fields={schema?.fields} />
  </article>;

  const editorForm = <EntryForm
        pageSeo={hasPageSeo ? <fieldset disabled={isSaving} className="min-w-0 space-y-4">
          <PageSeoFields state={seo} path={seoPath} />
        </fieldset> : undefined}
        templatePage={templateLocale ? { locale: templateLocale, url: templateUrl } : undefined}
        fields={entryFields}
        contentObject={entryContentObject}
        onSubmit={onSubmit}
        filePath={
          showFilenameField
            ? <InputGroup data-disabled={path ? !isFilenameUnlocked : false}>
                <InputGroupInput
                  id="entry-filename"
                  value={filenameValue}
                  onChange={(event) => {
                    setFilenameValue(event.target.value);
                    if (isArticle) setHasRegisteredChanges(true);
                  }}
                  placeholder={isArticle ? t("Podle nadpisu", "Based on the title") : ui("Filename")}
                  disabled={path ? !isFilenameUnlocked : false}
                  aria-label={isArticle ? t("Adresa", "Address") : ui("Filename")}
                />
                {path && filenameFieldMode === "enabled" && canRename && (
                  <InputGroupAddon align="inline-end">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <InputGroupButton
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => setIsFilenameUnlocked((prev) => !prev)}
                          aria-label={isFilenameUnlocked ? ui("Lock filename") : ui("Unlock filename")}
                        >
                          {isFilenameUnlocked
                            ? <LockOpen className="size-3.5" />
                            : <Lock className="size-3.5" />}
                        </InputGroupButton>
                      </TooltipTrigger>
                      <TooltipContent>
                        {isFilenameUnlocked ? ui("Lock filename") : ui("Unlock to edit")}
                      </TooltipContent>
                    </Tooltip>
                  </InputGroupAddon>
                )}
              </InputGroup>
            : undefined
        }
        onDirtyChange={setIsFormDirty}
        onChangeRegistered={() => {
          changeVersionRef.current += 1;
          setHasRegisteredChanges(true);
        }}
        article={isArticle ? {
          busy: isSaving,
          locale: editorial?.locale ?? "cs",
          page: isPage,
          onVisibilityChange: setPrivateSelection,
          address: articleAddress,
          onPreview: (values) => { setArticleError(null); setArticlePreview(values); },
          onPublishAttempt: () => setArticleDialog(null),
          onPreparationError: (error) => setArticleError(error instanceof Error ? error.message : t("Obsah se nepodařilo připravit.", "Could not prepare the content.")),
          previewActions: <div className="cms-editor-links" data-editor-links>
            <Button ref={previewButton} type="button" size="sm" variant="outline" disabled={isBusy} onClick={() => requestArticleAction("preview")}>
              <Eye aria-hidden="true" />{t("Náhled", "Preview")}
            </Button>
            {publicPage && <Button asChild size="sm" variant="outline">
              <a href={publicPage.href} target="_blank" rel="noreferrer"><ArrowUpRight aria-hidden="true" />{t("Otevřít web", "Open website")}</a>
            </Button>}
          </div>,
          status: <ArticleStatus receipt={publication.receipt} revision={revision} configuredStatus={savedArticleStatus} privateEntry={isPrivateEntry}
            changed={articleDirty} busy={isSaving} failed={publication.failed} checking={publication.checking} onRetry={publication.retry}
            publicationControl={!isPrivateEntry && !privateSelection && !isScheduledArticle && <Switch type="button" className="editorial-save"
                aria-label={t("Online", "Online")} checked={isPublishedArticle} disabled={isBusy}
                onClick={(event) => {
                  publicationTrigger.current = event.currentTarget;
                  setArticleDialog(isPublishedArticle ? "withdraw" : "publish");
                }} />}
          />,
          dateControl: (canSchedule || formattedDate) && <div className="grid gap-1">
            <span className="text-sm font-medium" id="entry-date-label">{t("Datum", "Date")}</span>
            {canSchedule ? <Button ref={dateButton} type="button" size="sm" variant="outline" disabled={isBusy}
              className="w-full justify-start font-normal tabular-nums" aria-labelledby="entry-date-label entry-date-value"
              onClick={() => setArticleDialog("schedule")}>
              <CalendarDays aria-hidden="true" className="text-muted-foreground" />
              <span id="entry-date-value">{formattedDate || <span className="sr-only">{t("Naplánovat", "Schedule")}</span>}</span>
            </Button> : <div className="flex h-8 items-center gap-2 rounded-md border px-2.5 text-xs tabular-nums">
              <CalendarDays aria-hidden="true" className="size-3.5 text-muted-foreground" />{formattedDate}
            </div>}
          </div>,
        } : undefined}
      />;

  if (!isArticle) return templateLocale ? <div className="@container/article mx-auto min-w-0 max-w-[1160px]">
    {editorForm}
    {leaveConfirmation}
  </div> : editorForm;

  return (
    <div className="@container/article mx-auto min-w-0 max-w-[1160px] space-y-4">
      {articleError && (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm sm:p-4">
          <p className="font-semibold text-destructive">{t("Akci se nepodařilo dokončit", "Could not complete the action")}</p>
          <p className="mt-1 wrap-anywhere"><ErrorText text={articleError} /></p>
          <p className="mt-1 text-muted-foreground">{t("Text zůstává v editoru.", "Your text is still in the editor.")}</p>
        </div>
      )}
      {editorForm}
      <ArticlePreview values={articlePreview} bodyField={entryFields.find((field: Field) => field.name === "body")}
        locale={editorial?.locale ?? "cs"} page={isPage}
        imageField={entryFields.find((field: Field) => field.name === "image")}
        onClose={() => setArticlePreview(null)} returnFocus={() => previewButton.current?.focus()} />
      {articleDialog && (
        <PublishArticleDialog open onOpenChange={(open) => { if (!open) setArticleDialog(null); }}
          canSchedule={canSchedule} initialSchedule={articleDialog === "schedule"} published={isPublishedArticle && !isScheduledArticle}
          privateEntry={privateSelection}
          makePrivate={canSetPrivate && !isScheduledArticle}
          existingDate={futurePublication ? scheduledDate : ""} withdraw={articleDialog === "withdraw"} scheduled={isScheduledArticle}
          onConfirm={(date) => requestArticleAction(articleDialog === "withdraw" ? "withdraw" : "publish", date)}
          returnFocus={() => {
            const target = publicationTrigger.current ?? (articleDialog === "withdraw" ? saveOptionsButton.current : articleDialog === "schedule" ? dateButton.current : publishButton.current);
            publicationTrigger.current = null;
            (target?.getClientRects().length && !target.disabled ? target : saveOptionsButton.current)?.focus();
          }}
        />
      )}
      {leaveConfirmation}
    </div>
  );
};

type ReadField = { name: string; label?: string; fields?: ReadField[] };
function ReadContent({ value, fields }: { value: unknown; fields?: ReadField[] }) {
  if (value == null || value === "") return null;
  if (Array.isArray(value)) return <div className="space-y-3">{value.map((item, i) =>
    <ReadContent key={i} value={item} fields={fields} />)}</div>;
  if (typeof value !== "object") return <p className="whitespace-pre-wrap">{String(value)}</p>;
  return <dl className="space-y-3">{Object.entries(value).map(([name, item]) => {
    const field = fields?.find(f => f.name === name);
    if (item == null || item === "" || (Array.isArray(item) && !item.length)) return null;
    return <div key={name}><dt className="text-sm font-semibold">{field?.label || name}</dt>
      <dd><ReadContent value={item} fields={field?.fields} /></dd></div>;
  })}</dl>;
}
