"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  FileText,
  Folder,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { FileOptions } from "@/components/file/file-options";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { pragueDateTime } from "@/lib/editorial-article";
import { ErrorText } from "@/components/error-text";
import {
  selectArticleRows,
  type ArticleCollectionEntry,
  type ArticleFilter,
  type ArticleSort,
  type ArticleStatus,
} from "./article-list-model";

const PAGE_SIZE = 25;
const FILTERS: ArticleFilter[] = ["all", "draft", "private", "scheduled", "published"];
const STATUS_DOT = {
  draft: "bg-[#858590]", private: "bg-[#858590]",
  scheduled: "bg-[#b67418] dark:bg-[#e9b46b]", published: "bg-[#198259] dark:bg-[#65dba0]",
} satisfies Record<ArticleStatus, string>;

type ArticleListProps = {
  name: string;
  entries: ArticleCollectionEntry[];
  authorOptions?: unknown;
  editHref: (path: string) => string;
  addHref: string;
  onFolder: (path: string) => void;
  onDelete: (path: string) => void;
  onRename: (path: string, newPath: string) => void;
  canCreate: boolean;
  canDelete: boolean;
  canRename: boolean;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  onRefresh: () => void;
};

export function ArticleList({
  name, entries, authorOptions, editHref, addHref, onFolder, onDelete, onRename, canCreate, canDelete,
  canRename, loading, refreshing, error, onRefresh,
}: ArticleListProps) {
  const { language, t } = useLanguage();
  const [filter, setFilter] = useState<ArticleFilter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ArticleSort>("newest");
  const [page, setPage] = useState(0);
  const [now, setNow] = useState(pragueDateTime);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(pragueDateTime()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const { rows, counts } = useMemo(
    () => selectArticleRows(entries, { now, filter, query, sort, locale: language }),
    [entries, now, filter, query, sort, language],
  );
  const dateFormatter = useMemo(
    () => new Intl.DateTimeFormat(language === "cs" ? "cs-CZ" : "en-GB", {
      dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
    }),
    [language],
  );

  const filterLabels = {
    all: t("Všechny", "All"),
    draft: t("Koncepty", "Drafts"),
    private: t("Soukromé", "Private"),
    scheduled: t("Naplánované", "Scheduled"),
    published: t("K vydání", "Set to publish"),
  };
  const statusLabels = {
    draft: t("Koncept", "Draft"),
    private: t("Soukromé", "Private"),
    scheduled: t("Naplánováno", "Scheduled"),
    published: t("Zveřejnění nastaveno", "Set to publish"),
  };
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const firstRow = currentPage * PAGE_SIZE;
  const shown = rows.slice(firstRow, firstRow + PAGE_SIZE);
  const hasFilters = filter !== "all" || !!query.trim();
  const clearFilters = () => {
    setFilter("all");
    setQuery("");
    setPage(0);
  };
  const isPage = name.startsWith("redakcni-stranky-");
  const newArticle = isPage ? t("Nová stránka", "New page") : t("Nový článek", "New article");
  const refresh = t("Obnovit seznam", "Refresh list");
  const search = isPage ? t("Hledat stránky", "Search pages") : t("Hledat články", "Search articles");
  const sortLabel = t("Řazení", "Sort order");
  const showAuthor = authorOptions !== undefined || entries.some(entry => typeof entry.fields?.author === "string");
  const authorLabels = new Map<string, string>();
  if (Array.isArray(authorOptions)) for (const option of authorOptions) {
    if (option && typeof option.value === "string" && typeof option.label === "string") authorLabels.set(option.value, option.label);
  }
  const changeFilter = (value: ArticleFilter) => { setFilter(value); setPage(0); };

  return (
    <section className="space-y-4" aria-labelledby="articles-heading">
      <div className="cms-title-row">
        <h1 id="articles-heading" className="cms-page-heading"><FileText aria-hidden />{isPage ? t("Stránky", "Pages") : t("Články", "Articles")}</h1>
        {canCreate && (
          <Button asChild className="h-10">
            <Link href={addHref}><Plus aria-hidden />{newArticle}</Link>
          </Button>
        )}
      </div>
      <div className="cms-tabs" role="group" aria-label={t("Stav obsahu", "Content status")}>
        {(["all", "draft", "published"] as const).map(value => <button key={value} type="button" aria-pressed={filter === value} onClick={() => changeFilter(value)}>{filterLabels[value]}</button>)}
      </div>

      <div className="@container/list space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 basis-full @min-[660px]/list:basis-[385px]">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(event) => { setQuery(event.target.value); setPage(0); }}
              placeholder={search}
              aria-label={search}
              className="h-10 bg-background pl-9"
            />
          </div>
          <select value={filter} onChange={(event) => changeFilter(event.target.value as ArticleFilter)}
            aria-label={t("Stav publikace", "Publication status")} className="cms-select">
            {FILTERS.map(value => <option value={value} key={value}>
              {value === "all" ? t("Všechny stavy", "All statuses") : filterLabels[value]}
            </option>)}
          </select>
          <select
            value={sort}
            onChange={(event) => { setSort(event.target.value as ArticleSort); setPage(0); }}
            aria-label={sortLabel}
            className="cms-select"
          >
            <option value="newest">{t("Nejnovější vydání", "Newest publication")}</option>
            <option value="oldest">{t("Nejstarší vydání", "Oldest publication")}</option>
            <option value="title-asc">{t("Nadpis od A do Z", "Title from A to Z")}</option>
            <option value="title-desc">{t("Nadpis od Z do A", "Title from Z to A")}</option>
          </select>
          <Button type="button" variant="outline" size="icon" className="size-10"
            onClick={onRefresh} disabled={refreshing} aria-label={refresh} title={refresh}>
            <RefreshCw aria-hidden className={cn(refreshing && "animate-spin motion-reduce:animate-none")} />
          </Button>
          {hasFilters && (
            <Button type="button" variant="ghost" className="h-10" onClick={clearFilters}>
              <X aria-hidden />{t("Zrušit filtry", "Clear filters")}
            </Button>
          )}
        </div>

        <div className="cms-well">
        <div className="cms-table">

          {error && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-destructive/30 bg-destructive/5 p-4">
              <div>
                <p className="text-sm font-medium">{t("Seznam se nepodařilo načíst", "Could not load the list")}</p>
                <p className="mt-1 text-sm text-muted-foreground wrap-anywhere"><ErrorText text={error} /></p>
              </div>
              <Button type="button" variant="outline" disabled={refreshing} onClick={onRefresh}>{t("Zkusit znovu", "Try again")}</Button>
            </div>
          )}

          {loading ? (
            <div className="divide-y" role="status">
              <span className="sr-only">{t("Načítá se seznam…", "Loading list…")}</span>
              {[0, 1, 2, 3, 4].map((index) => (
                <div key={index} className="flex h-16 items-center gap-3 px-4" aria-hidden>
                  <Skeleton className="size-8 shrink-0" />
                  <Skeleton className="h-4 w-1/2 max-w-80" />
                </div>
              ))}
            </div>
          ) : shown.length ? (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="px-4">{t("Nadpis", "Title")}</TableHead>
                  <TableHead scope="col" className="hidden w-[22%] @min-[680px]/list:table-cell">{t("Slug", "Slug")}</TableHead>
                  <TableHead scope="col" className="hidden w-34 @min-[680px]/list:table-cell">{t("Stav", "Status")}</TableHead>
                  {showAuthor && <TableHead scope="col" className="hidden w-[13%] @min-[820px]/list:table-cell">{t("Autor", "Author")}</TableHead>}
                  <TableHead scope="col" className="hidden w-40 @min-[680px]/list:table-cell">{t("Datum vydání", "Publication date")}</TableHead>
                  <TableHead scope="col" className="w-15 text-right"><span className="sr-only">{t("Akce", "Actions")}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((row) => {
                  if (row.type === "dir") {
                    return (
                      <TableRow key={row.path}>
                        <TableCell colSpan={showAuthor ? 6 : 5} className="px-4 py-1">
                          <Button type="button" variant="ghost" className="h-11 max-w-full justify-start px-2" onClick={() => onFolder(row.path)}>
                            <Folder aria-hidden className="text-muted-foreground" /><span className="truncate">{row.title}</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  }
                  const status = (
                    <span className="inline-flex items-center gap-2 text-muted-foreground">
                      <span className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[row.status])} aria-hidden />{statusLabels[row.status]}
                    </span>
                  );
                  const date = row.publishedAt
                    ? <time dateTime={row.publishedAt}>{dateFormatter.format(new Date(row.publishedAt + "Z"))}</time>
                    : null;
                  return (
                    <TableRow key={row.path}>
                      <TableCell className="px-4 py-0 whitespace-normal">
                        <div className="flex items-start gap-2">
                          <span className={cn("mt-[18px] size-2 shrink-0 rounded-full", STATUS_DOT[row.status])} aria-hidden />
                          <div className="min-w-0">
                            <Link href={editHref(row.path)} className="flex min-h-11 items-center rounded-sm py-1 font-medium wrap-anywhere hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                              {row.title}
                            </Link>
                            <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground @min-[680px]/list:hidden">
                              <code className="basis-full break-all">{row.slug}</code>{status}{date}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden whitespace-normal break-all text-muted-foreground @min-[680px]/list:table-cell"><code className="text-xs">{row.slug}</code></TableCell>
                      <TableCell className="hidden @min-[680px]/list:table-cell">{status}</TableCell>
                      {showAuthor && <TableCell className="hidden whitespace-normal text-muted-foreground @min-[820px]/list:table-cell">
                        {typeof row.fields?.author === "string" && row.fields.author ? <span className="inline-block rounded border px-1.5 py-0.5 text-xs">{authorLabels.get(row.fields.author) ?? row.fields.author}</span> : "—"}
                      </TableCell>}
                      <TableCell className="hidden text-muted-foreground @min-[680px]/list:table-cell">{date ?? "—"}</TableCell>
                      <TableCell className="pr-3 text-right">
                        {row.sha && (
                          <FileOptions type="collection" name={name} path={row.path} sha={row.sha}
                            canDelete={canDelete} canRename={canRename} onDelete={onDelete} onRename={onRename}>
                            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t(`Akce pro ${row.title}`, `Actions for ${row.title}`)}>
                              <Ellipsis aria-hidden />
                            </Button>
                          </FileOptions>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : !error && (
            <div className="flex flex-col items-center gap-2 p-8 text-center sm:p-12">
              <FileText aria-hidden className="mb-1 size-6 text-muted-foreground" />
              <h2 className="font-semibold">{hasFilters ? t("Žádné výsledky", "No results") : isPage ? t("Zatím žádné stránky", "No pages yet") : t("Zatím žádné články", "No articles yet")}</h2>
            </div>
          )}

        </div>
          {!loading && !error && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <p className="text-sm tabular-nums text-muted-foreground" role="status">
                {shown.length > 0 && currentPage > 0 ? t(`${firstRow + 1}–${firstRow + shown.length} z ${rows.length}`, `${firstRow + 1}–${firstRow + shown.length} of ${rows.length}`)
                  : t(`${shown.length} z ${counts.all}`, `${shown.length} of ${counts.all}`)}
              </p>
              {pageCount > 1 && (
                <nav className="flex items-center gap-1" aria-label={t("Stránkování seznamu", "List pagination")}>
                  <Button type="button" variant="outline" size="icon" className="size-10" disabled={currentPage === 0}
                    aria-label={t("Předchozí stránka", "Previous page")} onClick={() => setPage(currentPage - 1)}>
                    <ChevronLeft aria-hidden />
                  </Button>
                  <Button type="button" variant="outline" size="icon" className="size-10" disabled={currentPage === pageCount - 1}
                    aria-label={t("Další stránka", "Next page")} onClick={() => setPage(currentPage + 1)}>
                    <ChevronRight aria-hidden />
                  </Button>
                </nav>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
