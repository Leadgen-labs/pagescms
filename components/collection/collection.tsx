"use client";

import { ui, useUi } from "@/components/use-ui";
import { UiText } from "@/components/ui-text";
import {
  Fragment,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useConfig } from "@/contexts/config-context";
import { RepoActionButtons } from "@/components/repo/repo-action-buttons";
import {
  getParentPath,
  getFileName,
  getRelativePath,
  joinPathSegments,
  normalizePath,
  sortFiles,
} from "@/lib/utils/file";
import { viewComponents } from "@/fields/registry";
import { getSchemaActions } from "@/lib/actions";
import {
  getSchemaByName,
  getPrimaryField,
  getFieldByPath,
  safeAccess,
} from "@/lib/schema";
import { requireApiSuccess } from "@/lib/api-client";
import { EmptyCreate } from "@/components/empty-create";
import { FileOptions } from "@/components/file/file-options";
import { CollectionTable } from "./collection-table";
import { ArticleList } from "./article-list";
import { contentSlug } from "@/lib/content-slug";
import type { ArticleCollectionEntry } from "./article-list-model";
import { FolderCreate } from "@/components/folder-create";
import { resolveContentOperations } from "@/lib/operations";
import { publicProjectPath } from "@/lib/project-url";
import { projectName } from "@/lib/project-name";
import { editorialCollection } from "@/lib/editorial-article";
import { useOptionalRepoHeader } from "@/components/repo/repo-header-context";
import { Button, buttonVariants } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/localized-toast";
import { cn } from "@/lib/utils";
import useSWR, { useSWRConfig } from "swr";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EllipsisVertical, FolderPlus, Plus, Search } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type GroupTrailItem = {
  name: string;
  label?: string | null;
};

const CollectionHeaderActions = memo(function CollectionHeaderActions({
  addEntryHref,
  actionNode,
  collectionPath,
  name,
  showAddEntry,
  showSearch,
  showFolderCreate,
  onFolderCreate,
  onSearchChange,
}: {
  addEntryHref: string;
  actionNode?: ReactNode;
  collectionPath: string;
  name: string;
  showAddEntry: boolean;
  showSearch: boolean;
  showFolderCreate: boolean;
  onFolderCreate: (entry: any) => void;
  onSearchChange: (value: string) => void;
}) {
  const ui = useUi();
  const createLabel = name.startsWith("blog-") ? ui("Nový článek") : name.startsWith("redakcni-stranky-") ? ui("Nová stránka") : name.startsWith("kategorie-") ? ui("Nová kategorie") : ui("Přidat záznam");
  const [searchInput, setSearchInput] = useState("");

  useEffect(() => {
    if (!showSearch) return;
    const timeout = setTimeout(() => onSearchChange(searchInput), 200);
    return () => clearTimeout(timeout);
  }, [searchInput, onSearchChange, showSearch]);

  return (
    <div className="flex items-center gap-x-2">
      {actionNode}
      {showSearch && <div className="relative hidden sm:block w-52 md:w-64">
        <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50 pointer-events-none" />
        <Input
          className="pl-9"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={ui("Hledat v seznamu…")}
        />
      </div>}
      {showFolderCreate && (
        <Tooltip>
          <TooltipTrigger asChild>
            <div>
              <FolderCreate
                path={collectionPath}
                type="content"
                name={name}
                onCreate={onFolderCreate}
              >
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  size="icon"
                >
                  <FolderPlus />
                </Button>
              </FolderCreate>
            </div>
          </TooltipTrigger>
          <TooltipContent><UiText text={"Vytvořit složku"}/></TooltipContent>
        </Tooltip>
      )}
      {showAddEntry && (
        <>
          <Link
            className={cn(buttonVariants(), "shrink-0")}
            href={addEntryHref}
          >
            {createLabel}
          </Link>
        </>
      )}
    </div>
  );
});

export function Collection({ name, path, templates, scheduledOnly = false, defaultPageLocale }: {
  name: string; path?: string; templates?: ArticleCollectionEntry[]; scheduledOnly?: boolean; defaultPageLocale?: string;
}) {
  const ui = useUi();
  const [tableSearch, setTableSearch] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [data, setData] = useState<Record<string, any>[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { cache, mutate } = useSWRConfig();

  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const { config } = useConfig();
  if (!config) throw new Error(`Configuration not found.`);

  const schema = useMemo(
    () => getSchemaByName(config?.object, name),
    [config, name],
  );
  if (!schema) throw new Error(`Schema not found for "${name}".`);
  if (schema.type !== "collection")
    throw new Error(`"${name}" is not a collection.`);
  const isArticleList = editorialCollection(config.repo, config.branch, name) &&
    (scheduledOnly || (schema.fields?.some((field: { name: string; type: string }) => field.name === "body" && field.type === "rich-text") && schema.view?.layout !== "tree"));
  const operations = useMemo(() => resolveContentOperations({ schema }), [schema]);
  const canCreate = operations.create;
  const canRename = operations.rename;
  const canDelete = operations.delete;

  const viewFields = useMemo(() => {
    let pathAndFieldArray: any[] = [];
    if (schema.fields) {
      if (schema.view?.fields && schema.view?.fields.length > 0) {
        // If we have a list of fields defined for the view
        schema.view.fields.forEach((path: string) => {
          const field = getFieldByPath(schema.fields, path);
          if (field && !["object", "block"].includes(field.type))
            pathAndFieldArray.push({ path: path, field: field });
        });
      } else {
        pathAndFieldArray = schema.fields
          .filter(
            (field: any) =>
              !["object", "block"].includes(field.type) && !field.hidden,
          )
          .map((field: any) => ({ path: field.name, field: field }));
      }
    } else {
      pathAndFieldArray.push({
        path: "name",
        field: {
          label: ui("Name"),
          name: "name",
          type: "string",
        },
      });
    }

    // If the filename starts with {year}-{month}-{day} and date is listed in the
    // view fields and is not an actual field, or if there are no fields, we add a date field
    if (
      !pathAndFieldArray.find((item: any) => item.path === "date") &&
      schema.filename.startsWith("{year}-{month}-{day}") &&
      ((schema.view?.fields && schema.view?.fields.includes("date")) ||
        !schema.view?.fields)
    ) {
      pathAndFieldArray.push({
        path: "date",
        field: {
          label: ui("Date"),
          name: "date",
          type: "date",
        },
      });
    }

    return pathAndFieldArray;
  }, [schema, ui]);

  const primaryField = useMemo(
    () => getPrimaryField(schema) ?? "name",
    [schema],
  );
  const collectionActions = useMemo(
    () => getSchemaActions(schema, "collection"),
    [schema],
  );
  const requestedFieldPaths = useMemo(() => {
    if (isArticleList) return ["title", "status", "visibility", "published_at", "author"];
    const paths = new Set<string>(["name", "path", primaryField]);
    viewFields.forEach((item: any) => paths.add(item.path));
    return Array.from(paths);
  }, [isArticleList, primaryField, viewFields]);

  const handleTableSearchChange = useCallback((value: string) => {
    setTableSearch(value);
  }, []);

  const buildCollectionApiUrl = useCallback(
    (fetchPath: string): string => {
      const params = new URLSearchParams({
        path: fetchPath,
        fields: requestedFieldPaths.join(","),
      });
      if (isArticleList) params.set("metadata", "1");
      return `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collections/${encodeURIComponent(name)}?${params.toString()}`;
    },
    [config.branch, config.owner, config.repo, isArticleList, name, requestedFieldPaths],
  );

  const fetchCollectionByUrl = useCallback(
    async (apiUrl: string): Promise<Record<string, any>[]> => {
      const response = await fetch(apiUrl, { cache: "no-store" });
      const result = await requireApiSuccess<any>(response, "Fetch failed");

      if (result.data.errors?.length) {
        result.data.errors.forEach((e: any) => toast.error(e));
      }

      const unsortedData = result.data.contents || [];
      if (unsortedData.length === 0) return [];
      return unsortedData.sort((a: any, b: any) => {
        if (a.type === "dir" && b.type === "file")
          return schema.view?.foldersFirst ? -1 : 1;
        if (a.type === "file" && b.type === "dir")
          return schema.view?.foldersFirst ? 1 : -1;
        return a.name.localeCompare(b.name);
      });
    },
    [schema.view?.foldersFirst],
  );

  const collectionPath =
    schema.view?.layout === "tree" ? schema.path : path || schema.path;
  const rootCollectionKey = useMemo(
    () => buildCollectionApiUrl(collectionPath),
    [buildCollectionApiUrl, collectionPath],
  );

  const { data: swrCollectionData, error: swrCollectionError, mutate: refreshCollection, isValidating } = useSWR<
    Record<string, any>[]
  >(rootCollectionKey, fetchCollectionByUrl, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    dedupingInterval: 2000,
  });

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const rows = await fetchCollectionByUrl(rootCollectionKey + "&refresh=1");
      await refreshCollection(rows, { revalidate: false });
      setError(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Seznam se nepodařilo obnovit.");
    } finally {
      setIsRefreshing(false);
    }
  }, [fetchCollectionByUrl, rootCollectionKey, refreshCollection]);

  useEffect(() => {
    setData([]);
    setError(null);
  }, [rootCollectionKey]);

  useEffect(() => {
    if (!swrCollectionData) return;
    setData(swrCollectionData);
    setError(null);
  }, [swrCollectionData]);

  useEffect(() => {
    if (!swrCollectionError) return;
    setError(
      swrCollectionError instanceof Error
        ? swrCollectionError.message
        : ui("Fetch failed"),
    );
  }, [swrCollectionError, ui]);

  const fetchCollectionData = useCallback(
    async (fetchPath: string): Promise<Record<string, any>[] | undefined> => {
      const apiUrl = buildCollectionApiUrl(fetchPath);
      const cachedValue = cache.get(apiUrl) as
        | { data?: Record<string, any>[] }
        | undefined;
      if (cachedValue?.data) return cachedValue.data;

      try {
        const rows = await fetchCollectionByUrl(apiUrl);
        await mutate(apiUrl, rows, { revalidate: false });
        return rows;
      } catch (err: any) {
        console.error(`Fetch failed for path ${fetchPath}:`, err);
        if (fetchPath === (path || schema.path)) {
          setError(err.message);
        } else {
          toast.error(
            ui("Could not load items inside {0}: {1}", getFileName(fetchPath), err.message),
          );
        }
        return undefined;
      }
    },
    [
      buildCollectionApiUrl,
      cache,
      fetchCollectionByUrl,
      mutate,
      path,
      schema.path, ui],
  );

  const handleDelete = useCallback((path: string) => {
    setData((prevData) => prevData?.filter((item: any) => item.path !== path));
  }, []);

  const handleRename = useCallback((path: string, newPath: string) => {
    setData((prevData: any) => {
      if (!prevData) return prevData;

      const updateNestedData = (items: any[]): any[] => {
        return items.map((item: any) => {
          // If this is the item being renamed
          if (item.path === path) {
            return { ...item, path: newPath, name: getFileName(newPath) };
          }

          // If this item has subRows, recursively update them
          if (item.subRows && Array.isArray(item.subRows)) {
            const updatedSubRows = updateNestedData(item.subRows);
            // Only create a new item reference if subRows changed
            if (updatedSubRows !== item.subRows) {
              return { ...item, subRows: updatedSubRows };
            }
          }

          // Return the original item if no changes
          return item;
        });
      };

      // Check if the item is moving to a different folder
      if (
        getParentPath(normalizePath(path)) !==
        getParentPath(normalizePath(newPath))
      ) {
        // For items moved to a different folder, we need to:
        // 1. Remove the item from its original location (recursively)
        const removeItem = (items: any[]): any[] => {
          return items
            .filter((item) => item.path !== path)
            .map((item) => {
              if (item.subRows && Array.isArray(item.subRows)) {
                const updatedSubRows = removeItem(item.subRows);
                if (updatedSubRows !== item.subRows) {
                  return { ...item, subRows: updatedSubRows };
                }
              }
              return item;
            });
        };

        return sortFiles(removeItem(prevData));
      }

      // For items renamed within the same folder, update the item
      return sortFiles(updateNestedData(prevData));
    });
  }, []);

  const handleFolderCreate = useCallback((entry: any) => {
    const parentPath = getParentPath(entry.path);
    const parent = {
      type: "dir",
      name: getFileName(parentPath),
      path: parentPath,
      size: 0,
      url: null,
    };

    setData((prevData) => {
      if (!prevData) return [parent];
      return sortFiles([...prevData, parent]);
    });
  }, []);

  const handleConfirmRenameNode = useCallback(
    (path: string, newPath: string) => {
      try {
        const normalizedPath = normalizePath(path);
        const normalizedNewPath = normalizePath(newPath);

        const renamePromise = new Promise(async (resolve, reject) => {
          try {
            const response = await fetch(
              `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/files/${encodeURIComponent(normalizedPath)}/rename`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  type: "content",
                  name,
                  newPath: normalizedNewPath,
                }),
              },
            );
            const data = await requireApiSuccess<any>(
              response,
              "Failed to rename file",
            );

            resolve(data);
          } catch (error) {
            reject(error);
          }
        });

        toast.promise(renamePromise, {
          loading: `Renaming "${path}" to "${newPath}"`,
          success: (data: any) => {
            router.push(
              `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}/new?parent=${encodeURIComponent(getParentPath(normalizedNewPath))}`,
            );
            return data.message;
          },
          error: (error: any) => error.message,
        });
      } catch (error) {
        console.error(error);
      }
    },
    [config.owner, config.repo, config.branch, name, router],
  );

  const columns = useMemo(() => {
    let tableColumns: any;
    tableColumns =
      viewFields
        .map((pathAndField: any) => {
          const path = pathAndField.path;
          const field = pathAndField.field;
          if (!field) return null;

          return {
            id: path,
            accessorKey: path,
            accessorFn: (originalRow: any) =>
              safeAccess(originalRow.fields, path),
            header: field?.label ?? field.name,
            meta: {
              className:
                path === primaryField
                  ? "truncate w-full min-w-[12rem] max-w-[1px]"
                  : "",
            },
            cell: ({ cell, row }: { cell: any; row: any }) => {
              const cellValue = cell.getValue();
              const FieldComponent = viewComponents?.[field.type];
              const CellView = FieldComponent ? (
                <FieldComponent value={cellValue} field={field} />
              ) : Array.isArray(cellValue) ? (
                cellValue.join(", ")
              ) : (
                cellValue
              );
              if (path === primaryField) {
                return (
                  <Link
                    className="font-medium truncate"
                    href={`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}/edit/${encodeURIComponent(row.original.path)}`}
                  >
                    {cellValue == null || cellValue === "" ? row.original.name : CellView}
                  </Link>
                );
              }
              return (
                <div className="truncate w-full max-w-[12rem]">{CellView}</div>
              );
            },
            sortUndefined: schema.view?.foldersFirst ? "first" : "last",
          };
        })
        .filter(Boolean) || [];

    if (config.repo.startsWith("webs-obsah-") && /^kategorie-[a-z]{2}(?:-[a-z]{2})?$/.test(name)) {
      tableColumns.splice(1, 0, {
        id: "slug",
        header: "Slug",
        accessorFn: (row: { type: string; path: string }) => row.type === "file" ? contentSlug(row.path) : "",
        cell: ({ getValue }: { getValue: () => string }) => <code className="break-all text-xs text-muted-foreground">{getValue()}</code>,
      });
    }

    tableColumns.push({
      accessorKey: "actions",
      header: ui("Akce"),
      cell: ({ row }: { row: any }) => (
        <div className="flex gap-1 justify-end">
          {row.original.type === "file" && (
            <ButtonGroup>
              <Link
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                )}
                href={`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${name}/edit/${encodeURIComponent(row.original.path)}`}
              >
                <UiText text={"Edit"} /> </Link>
              <FileOptions
                path={row.original.path}
                sha={row.original.sha}
                type="collection"
                name={name}
                canDelete={canDelete}
                canRename={canRename}
                onDelete={handleDelete}
                onRename={handleRename}
              >
                <Button variant="outline" size="icon-sm">
                  <EllipsisVertical />
                </Button>
              </FileOptions>
            </ButtonGroup>
          )}
          {canCreate &&
            schema.view?.layout === "tree" &&
            (row.original.type === "file" &&
            !row.original.isNode &&
            !(
              row.depth === 0 &&
              row.original.name === schema.view?.node?.filename
            ) ? (
              canRename ? (
              <AlertDialog>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="outline"
                        size="icon-sm"
                        className="w-8 h-8"
                      >
                        <Plus className="size-4" />
                      </Button>
                    </AlertDialogTrigger>
                  </TooltipTrigger>
                  <TooltipContent><UiText text={"Add children entry"} /></TooltipContent>
                </Tooltip>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle><UiText text={"Rename this file first?"} /></AlertDialogTitle>
                    <AlertDialogDescription>
                      <UiText
                        text={'Before adding children to this file, you must rename it from "{0}" to "{1}".'}
                        values={[row.original.path, row.original.path.replace(
                          `.${schema.extension}`,
                          `/${schema.view?.node?.filename}`,
                        )]}
                      />
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel><UiText text={"Cancel"} /></AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() =>
                        handleConfirmRenameNode(
                          row.original.path,
                          row.original.path.replace(
                            `.${schema.extension}`,
                            `/${schema.view?.node?.filename}`,
                          ),
                        )
                      }
                    >
                      <UiText text={"Rename"} /> </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              ) : null
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    className={cn(
                      buttonVariants({ variant: "outline", size: "icon-sm" }),
                      "w-8 h-8",
                    )}
                    href={
                      row.original.isNode
                        ? `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}/new?parent=${encodeURIComponent(row.original.parentPath)}`
                        : row.original.type === "dir"
                          ? `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}/new?parent=${encodeURIComponent(row.original.path)}`
                          : `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}/new?parent=${encodeURIComponent(row.original.path)}`
                    }
                  >
                    <Plus className="size-4" />
                  </Link>
                </TooltipTrigger>
                <TooltipContent><UiText text={"Add children entry"} /></TooltipContent>
              </Tooltip>
            ))}
        </div>
      ),
      enableSorting: false,
    });

    return tableColumns;
  }, [
    config.owner,
    config.repo,
    config.branch,
    name,
    viewFields,
    primaryField,
    handleDelete,
    handleRename,
    schema.view?.foldersFirst,
    schema.view?.layout,
    schema.view?.node?.filename,
    schema.extension,
    handleConfirmRenameNode,
    canCreate,
    canDelete,
    canRename, ui]);

  const initialState = useMemo(() => {
    const sortId =
      viewFields == null
        ? "name"
        : schema.view?.default?.sort ||
          (viewFields.find((item: any) => item.field.name === "date") &&
            "date") ||
          primaryField;

    return {
      sorting: [
        {
          id: sortId,
          desc:
            sortId === "date"
              ? true
              : schema.view?.default?.order === "desc"
                ? true
                : false,
        },
      ],
      pagination: {
        pageSize: 25,
      },
    };
  }, [schema, primaryField, viewFields]);

  const handleNavigate = useCallback(
    (newPath: string) => {
      const params = new URLSearchParams(Array.from(searchParams.entries()));
      params.set("path", newPath || schema.path);
      router.push(`${pathname}?${params.toString()}`);
    },
    [pathname, router, schema.path, searchParams],
  );

  const handleExpand = useCallback(
    async (row: any) => {
      if (!row) return;
      const subRows = await fetchCollectionData(
        row.isNode ? row.parentPath : row.path,
      );
      if (subRows !== undefined) {
        setData((currentData: any[]) => {
          const updateNestedData = (items: any[]): any[] => {
            return items.map((item: any) => {
              if (item.path === row.path) return { ...item, subRows };
              if (item.subRows && Array.isArray(item.subRows)) {
                const updatedSubRows = updateNestedData(item.subRows);
                if (updatedSubRows !== item.subRows) {
                  return { ...item, subRows: updatedSubRows };
                }
              }
              return item;
            });
          };

          return updateNestedData(currentData);
        });
      }
    },
    [fetchCollectionData],
  );

  const loadingSkeleton = useMemo(
    () => (
      <table className="w-full">
        <thead>
          <tr className="border-b font-medium">
            <th className="p-2 h-10 align-middle">
              <Skeleton className="w-8 h-4 rounded" />
            </th>
            <th className="p-2 h-10 align-middle">
              <Skeleton className="w-16 h-4 rounded" />
            </th>
            <th className="p-2 h-10 align-middle">
              <Skeleton className="w-12 h-4 rounded" />
            </th>
            <th className="p-2 h-10 align-middle">
              <Skeleton className="w-12 h-4 rounded" />
            </th>
          </tr>
        </thead>
        <tbody>
          {[...Array(5)].map((_, index) => (
            <tr className="border-b" key={index}>
              <td className="p-2 py-0 h-12 align-middle">
                <Skeleton className="h-8 w-8 rounded-md" />
              </td>
              <td className="p-2 py-0 h-12 align-middle w-full min-w-[12rem] max-w-px">
                <Skeleton className="w-full h-5 rounded" />
              </td>
              <td className="p-2 py-0 h-12 align-middle">
                <Skeleton className="w-24 h-5 rounded" />
              </td>
              <td className="p-2 py-0 h-12 align-middle">
                <div className="flex gap-1 justify-end">
                  <ButtonGroup>
                    <Button variant="outline" size="sm" disabled>
                      <UiText text={"Edit"} /> </Button>
                    <Button variant="outline" size="icon-sm" disabled>
                      <EllipsisVertical className="size-4" />
                    </Button>
                  </ButtonGroup>
                  {schema.view?.layout === "tree" && (
                    <Button
                      variant="outline"
                      size="icon-sm"
                      className="w-8 h-8"
                      disabled
                    >
                      <Plus className="size-4" />
                    </Button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    ),
    [schema.view?.layout],
  );

  const addEntryHref = `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}/new${
    schema.view?.layout !== "tree" && path && path !== schema.path
      ? `?parent=${encodeURIComponent(path)}`
      : ""
  }`;

  const breadcrumbNode = useMemo(() => {
    const groupTrail: GroupTrailItem[] = Array.isArray(schema.groupTrail)
      ? schema.groupTrail
      : [];
    const normalizedRootPath = normalizePath(schema.path);
    const normalizedCurrentPath = normalizePath(collectionPath);
    const relativePath = getRelativePath(
      normalizedCurrentPath,
      normalizedRootPath,
    );
    const segments = relativePath
      ? relativePath.split("/").filter(Boolean)
      : [];

    const entries = segments.map((segment, index) => ({
      name: segment,
      path: joinPathSegments([
        normalizedRootPath,
        segments.slice(0, index + 1).join("/"),
      ]),
    }));

    const middleEntries = entries.length > 3 ? entries.slice(1, -1) : [];
    const visibleEntries =
      entries.length > 3 ? [entries[0], entries[entries.length - 1]] : entries;

    return (
      <Breadcrumb>
        <BreadcrumbList className="font-semibold text-lg flex-nowrap">
          {groupTrail.map((group) => (
            <Fragment key={`group-${group.name}`}>
              <BreadcrumbItem>
                <span>{group.label || group.name}</span>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </Fragment>
          ))}
          <BreadcrumbItem
            className={
              entries.length === 0 ? "min-w-0 max-w-full truncate" : undefined
            }
          >
            {entries.length > 0 ? (
              <BreadcrumbLink
                className="cursor-pointer"
                onClick={() => handleNavigate(schema.path)}
              >
                {schema.label || schema.name}
              </BreadcrumbLink>
            ) : (
              <BreadcrumbPage className="block max-w-full font-semibold truncate">
                {schema.label || schema.name}
              </BreadcrumbPage>
            )}
          </BreadcrumbItem>
          {entries.length > 0 && <BreadcrumbSeparator />}

          {entries.length > 3 && (
            <>
              <BreadcrumbItem>
                <DropdownMenu>
                  <DropdownMenuTrigger className="flex items-center">
                    <BreadcrumbEllipsis className="size-4" />
                    <span className="sr-only"><UiText text={"Show hidden segments"} /></span>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {middleEntries.map((entry) => (
                      <DropdownMenuItem
                        key={entry.path}
                        onClick={() => handleNavigate(entry.path)}
                        className="cursor-pointer"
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
                <BreadcrumbItem
                  className={isLast ? "min-w-0 max-w-full truncate" : undefined}
                >
                  {isLast ? (
                    <BreadcrumbPage className="block max-w-full font-semibold truncate">
                      {entry.name}
                    </BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink
                      className="cursor-pointer"
                      onClick={() => handleNavigate(entry.path)}
                    >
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
  }, [
    collectionPath,
    handleNavigate,
    schema.groupTrail,
    schema.label,
    schema.name,
    schema.path,
  ]);

  const headerNode = useMemo(
    () => (
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 truncate">{isArticleList && collectionPath === schema.path
          ? <span className="text-sm font-medium text-muted-foreground">{projectName(config.repo, config.object)}</span>
          : breadcrumbNode}</div>
        <CollectionHeaderActions
          addEntryHref={addEntryHref}
          actionNode={
            collectionActions.length > 0 ? (
              <RepoActionButtons
                actions={collectionActions}
                owner={config.owner}
                repo={config.repo}
                refName={config.branch}
                contextType="collection"
                contextName={schema.name}
                contextPath={collectionPath}
                contextData={{
                  label: schema.label || schema.name,
                  rootPath: schema.path,
                  format: schema.format ?? null,
                }}
              />
            ) : undefined
          }
          collectionPath={collectionPath}
          name={name}
          showAddEntry={canCreate && !isArticleList}
          showSearch={!isArticleList}
          showFolderCreate={!isArticleList && schema.subfolders !== false && canCreate}
          onFolderCreate={handleFolderCreate}
          onSearchChange={handleTableSearchChange}
        />
      </div>
    ),
    [
      addEntryHref,
      breadcrumbNode,
      collectionActions,
      collectionPath,
      config.branch,
      config.owner,
      config.repo,
      config.object,
      handleFolderCreate,
      handleTableSearchChange,
      canCreate,
      isArticleList,
      name,
      schema.format,
      schema.label,
      schema.name,
      schema.path,
      schema.subfolders,
    ],
  );

  useOptionalRepoHeader({
    header: isArticleList && collectionPath === schema.path && collectionActions.length === 0 ? null : headerNode,
    ownsActions: isArticleList,
  }, { enabled: !scheduledOnly });

  const isLoading =
    !swrCollectionData && !swrCollectionError && data.length === 0;

  if (isArticleList) {
    return (
      <ArticleList
        defaultPageLocale={defaultPageLocale}
        key={name + ":" + collectionPath}
        name={name}
        scheduledOnly={scheduledOnly}
        entries={templates?.length ? [...data as ArticleCollectionEntry[], ...templates] : data as ArticleCollectionEntry[]}
        authorOptions={schema.fields?.find((field: { name?: string }) => field.name === "author")?.options?.values}
        addHref={publicProjectPath(addEntryHref)}
        editHref={(entryPath) => publicProjectPath(
          `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${encodeURIComponent(name)}/edit/${encodeURIComponent(entryPath)}`,
        )}
        onFolder={handleNavigate}
        onDelete={handleDelete}
        onRename={handleRename}
        canCreate={!scheduledOnly && canCreate && collectionPath === schema.path}
        canDelete={canDelete}
        canRename={canRename}
        loading={isLoading}
        refreshing={isValidating || isRefreshing}
        error={error}
        onRefresh={() => void handleRefresh()}
      />
    );
  }

  const contentNode = isLoading ? (
    loadingSkeleton
  ) : error ? (
    <div className="flex flex-1 items-center justify-center">
      <Empty className="max-w-[420px] flex-none">
        <EmptyHeader>
          <EmptyTitle>
            {error === "Not found"
              ? ui("Složka ještě neexistuje")
              : ui("Seznam se nepodařilo načíst")}
          </EmptyTitle>
          <EmptyDescription>
            {error === "Not found"
              ? ui("Tady zatím není žádný obsah. Vytvořte první záznam.")
              : error}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          {error === "Not found" ? (
            canCreate ? (
              <EmptyCreate type="content" name={schema.name}>
                <UiText text={"Vytvořit složku"}/></EmptyCreate>
            ) : null
          ) : (
            <Link
              className={buttonVariants({ variant: "default" })}
              href={`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/settings`}
            >
              <UiText text={"Nastavení"}/></Link>
          )}
        </EmptyContent>
      </Empty>
    </div>
  ) : (
    <CollectionTable
      columns={columns}
      data={data}
      search={tableSearch}
      setSearch={setTableSearch}
      initialState={initialState}
      onExpand={handleExpand}
      pathname={pathname}
      path={path || schema.path}
      isTree={schema.view?.layout === "tree"}
      primaryField={primaryField}
    />
  );

  return <div className="min-w-0 flex flex-col space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{name.startsWith("blog-") ? ui("Články a koncepty. Nový článek se nejdřív uloží jako koncept; zveřejnění zvolíte v poli Stav.") : ui("Vyberte záznam, který chcete upravit.")}</p>
      <Button variant="outline" disabled={isValidating || isRefreshing} onClick={() => void handleRefresh()}>{isValidating || isRefreshing ? ui("Načítání…") : ui("Obnovit seznam")}</Button>
    </div>
    {contentNode}
  </div>;
}
