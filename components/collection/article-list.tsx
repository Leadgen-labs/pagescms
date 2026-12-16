"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  FileText,
  Newspaper,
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
const STATUS_TABS: ArticleFilter[] = ["all", "draft", "private", "scheduled", "published"];
const FILTERS: ArticleFilter[] = [...STATUS_TABS, "undated"];
const STATUS_DOT = {
  draft: "bg-[#858590]", private: "bg-[#858590]",
  template: "bg-[#858590]", undated: "bg-[#b67418] dark:bg-[#e9b46b]",
  scheduled: "bg-[#b67418] dark:bg-[#e9b46b]", published: "bg-[#198259] dark:bg-[#65dba0]",
} satisfies Record<ArticleStatus, string>;

type ArticleListProps = {
  name: string;
  defaultPageLocale?: string;
  entries: ArticleCollectionEntry[];
  authorOptions?: unknown;
  editHref?: (path: string) => string;
  addHref?: string;
  onFolder?: (path: string) => void;
  onDelete?: (path: string) => void;
  onRename?: (path: string, newPath: string) => void;
  canCreate?: boolean;
  canDelete?: boolean;
  canRename?: boolean;
  loading?: boolean;
  refreshing?: boolean;
  error?: string | null;
  onRefresh?: () => void;
};

export function ArticleList({
  name, entries, authorOptions, editHref, addHref, onFolder, onDelete, onRename, canCreate, canDelete,
  canRename, loading, refreshing, error, onRefresh, defaultPageLocale,
}: ArticleListProps) {
  const { language, t } = useLanguage();
  const status = useSearchParams().get("status");
  const filter = FILTERS.find(value => value === status) ?? "all";
  const [query, setQuery] = useState("");
  const [sortPreference, setSort] = useState<ArticleSort>();
  const sort = sortPreference ?? (filter === "scheduled" ? "oldest" : "newest");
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
    all: t("Vše", "All"),
    draft: t("Koncepty", "Drafts"),
    private: t("Soukromé", "Private"),
    scheduled: t("Plánované", "Scheduled"),
    published: t("Publikované", "Published"),
    undated: t("Bez data vydání", "No publication date"),
  };
  const statusLabels = {
    draft: t("Koncept", "Draft"),
    private: t("Soukromé", "Private"),
    scheduled: t("Naplánováno", "Scheduled"),
    // This is the configured editorial state, not a receipt for the latest deployment.
    published: t("Zveřejněno", "Published"),
    undated: t("Chybí datum", "Missing date"),
    template: t("Šablona", "Template"),
  };
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const firstRow = currentPage * PAGE_SIZE;
  const shown = rows.slice(firstRow, firstRow + PAGE_SIZE);
  const hasFilters = filter !== "all" || !!query.trim();
  const clearFilters = () => {
    changeFilter("all");
    setQuery("");
  };
  const isPage = name.startsWith("redakcni-stranky-");
  const showDate = !isPage || filter === "scheduled";
  const pageLocale = isPage ? name.slice("redakcni-stranky-".length) : null;
  const newArticle = isPage ? t("Nová stránka", "New page") : t("Nový článek", "New article");
  const refresh = t("Obnovit seznam", "Refresh list");
  const search = isPage ? t("Hledat stránky", "Search pages") : t("Hledat články", "Search articles");
  const sortLabel = t("Řazení", "Sort order");
  const showAuthor = !isPage && (authorOptions !== undefined || entries.some(entry => typeof entry.fields?.author === "string"));
  const showActions = isPage || Boolean(onDelete && onRename);
  const templatesOnly = isPage && !editHref;
  const authorLabels = new Map<string, string>();
  if (Array.isArray(authorOptions)) for (const option of authorOptions) {
    if (option && typeof option.value === "string" && typeof option.label === "string") authorLabels.set(option.value, option.label);
  }
  function changeFilter(value: ArticleFilter) {
    const url = new URL(window.location.href);
    if (value === "all") url.searchParams.delete("status");
    else url.searchParams.set("status", value);
    window.history.replaceState(null, "", url);
    setPage(0);
  }

  return (
    <section className="cms-collection" aria-labelledby="articles-heading">
      <div className="cms-title-row cms-collection-heading">
        <h1 id="articles-heading" className="cms-page-heading">{isPage ? <FileText aria-hidden /> : <Newspaper aria-hidden />}{isPage ? t("Stránky", "Pages") : t("Články", "Articles")}</h1>
        {canCreate && addHref && (
          <Button asChild className="h-10">
            <Link href={addHref}><Plus aria-hidden />{newArticle}</Link>
          </Button>
        )}
      </div>
      <div className="cms-tabs" role="group" aria-label={t("Stav obsahu", "Content status")}>
        {STATUS_TABS.map(value => <button key={value} type="button" aria-pressed={filter === value} onClick={() => changeFilter(value)}>{filterLabels[value]}</button>)}
      </div>

      <div className="@container/list">
        <div className="cms-collection-toolbar" data-collection-filters>
          <div className="cms-collection-search">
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
            aria-label={t("Stav publikace", "Publication status")} className="cms-select cms-collection-status">
            {FILTERS.map(value => <option value={value} key={value}>
              {value === "all" ? t("Všechny stavy", "All statuses") : filterLabels[value]}
            </option>)}
          </select>
          <select
            value={templatesOnly && sort === "newest" ? "title-asc" : sort}
            onChange={(event) => { setSort(event.target.value as ArticleSort); setPage(0); }}
            aria-label={sortLabel}
            className="cms-select cms-collection-sort"
          >
            {!templatesOnly && <>
              <option value="newest">{filter === "scheduled" ? t("Nejpozdější vydání", "Latest publication first") : t("Nejnovější", "Newest")}</option>
              <option value="oldest">{filter === "scheduled" ? t("Nejdřívější vydání", "Earliest publication first") : t("Nejstarší", "Oldest")}</option>
            </>}
            <option value="title-asc">{t("Nadpis A–Z", "Title A–Z")}</option>
            <option value="title-desc">{t("Nadpis Z–A", "Title Z–A")}</option>
          </select>
          {onRefresh && <Button type="button" variant="outline" size="icon" className="size-10 shrink-0"
            onClick={onRefresh} disabled={refreshing} aria-label={refresh} title={refresh}>
            <RefreshCw aria-hidden className={cn(refreshing && "animate-spin motion-reduce:animate-none")} />
          </Button>}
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
              {onRefresh && <Button type="button" variant="outline" disabled={refreshing} onClick={onRefresh}>{t("Zkusit znovu", "Try again")}</Button>}
            </div>
          )}

          {loading && !shown.length ? (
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
            <Table className="cms-editorial-list table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="px-4">{isPage ? t("Název", "Title") : t("Nadpis", "Title")}</TableHead>
                  <TableHead scope="col" className={cn("hidden @min-[640px]/list:table-cell", showDate ? "w-[26%]" : "w-[28%]")}>{isPage ? t("Adresa", "Address") : t("Slug", "Slug")}</TableHead>
                  <TableHead scope="col" className={cn("hidden @min-[640px]/list:table-cell", showDate ? "w-[8rem]" : "w-[31%]")}>{t("Stav", "Status")}</TableHead>
                  {showAuthor && <TableHead scope="col" className="hidden w-[12%] @min-[820px]/list:table-cell">{t("Autor", "Author")}</TableHead>}
                  {showDate && <TableHead scope="col" className="hidden w-[9.5rem] @min-[640px]/list:table-cell">{filter === "scheduled" ? t("Vydání", "Publication") : t("Datum", "Date")}</TableHead>}
                  {showActions && <TableHead scope="col" className="w-14 text-right"><span className="sr-only">{t("Akce", "Actions")}</span></TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((row) => {
                  if (row.type === "dir") {
                    return (
                      <TableRow key={row.path}>
                        <TableCell colSpan={3 + Number(showDate) + Number(showAuthor) + Number(showActions)} className="px-4 py-1">
                          <Button type="button" variant="ghost" className="h-11 max-w-full justify-start px-2" onClick={() => onFolder?.(row.path)}>
                            <Folder aria-hidden className="text-muted-foreground" /><span className="truncate">{row.title}</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  }
                  const status = (
                    <span className="inline-flex max-w-full items-baseline gap-2 text-muted-foreground"
                      title={row.status === "published" && !row.templateAddress ? t("Podle uloženého stavu a data. Nasazení posledních změn se ověřuje v editoru.", "Based on the saved status and date. The editor checks whether the latest changes are live.") : undefined}>
                      <span className={cn("size-2 shrink-0 self-center rounded-full", STATUS_DOT[row.status])} aria-hidden />
                      <span className="min-w-0 wrap-anywhere">{row.templateAddress ? t("Online", "Online") : statusLabels[row.status]}</span>
                    </span>
                  );
                  const date = row.publishedAt
                    ? <time dateTime={row.publishedAt}>{dateFormatter.format(new Date(row.publishedAt + "Z"))}</time>
                    : null;
                  const author = typeof row.fields?.author === "string" && row.fields.author ? authorLabels.get(row.fields.author) ?? row.fields.author : null;
                  const href = row.templateHref ?? editHref?.(row.path);
                  const address = pageLocale && !row.templateHref
                    ? (defaultPageLocale && row.slug ? `${pageLocale === defaultPageLocale ? "" : `/${pageLocale}`}/stranka/${row.slug}/` : "—")
                    : row.slug;
                  return (
                    <TableRow key={row.templateHref ?? row.path}>
                      <TableCell data-list-field="title" className="cms-list-title">
                        {href ? <Link href={href} title={row.title} className="cms-list-entry rounded-sm font-medium hover:text-brand-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                          <span className={cn("size-[7px] shrink-0 rounded-full", STATUS_DOT[row.status])} aria-hidden="true" />
                          <span className="line-clamp-3">{row.title}</span>
                        </Link> : row.title}
                        <div className="cms-list-compact @min-[640px]/list:hidden">
                          <code title={address} className="line-clamp-2">{address}</code>
                          <div className="cms-list-secondary flex flex-wrap">{status}{date}</div>
                        </div>
                        {!showDate && date && <span className="sr-only">{date}</span>}
                        {showAuthor && author && <span title={author} className="cms-list-secondary line-clamp-2 @min-[820px]/list:hidden">{author}</span>}
                      </TableCell>
                      <TableCell data-list-field="slug" className="hidden text-muted-foreground @min-[640px]/list:table-cell"><code title={address} className="line-clamp-2 text-xs">{address}</code></TableCell>
                      <TableCell data-list-field="status" className="hidden @min-[640px]/list:table-cell">{status}</TableCell>
                      {showAuthor && <TableCell data-list-field="author" className="hidden text-muted-foreground @min-[820px]/list:table-cell">
                        {author ? <span className="cms-list-author line-clamp-2" title={author}>{author}</span> : "—"}
                      </TableCell>}
                      {showDate && <TableCell data-list-field="date" className="hidden text-muted-foreground @min-[640px]/list:table-cell">{date ?? "—"}</TableCell>}
                      {showActions && <TableCell className="py-0 pr-2 text-right">
                        {row.templateHref && <Button asChild variant="ghost" size="icon-sm">
                          <Link href={row.templateHref} aria-label={t(`Otevřít ${row.title}`, `Open ${row.title}`)}><Ellipsis aria-hidden /></Link>
                        </Button>}
                        {!row.templateHref && row.sha && onDelete && onRename && (
                          <FileOptions type="collection" name={name} path={row.path} sha={row.sha}
                            canDelete={canDelete} canRename={canRename} onDelete={onDelete} onRename={onRename}>
                            <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t(`Akce pro ${row.title}`, `Actions for ${row.title}`)}>
                              <Ellipsis aria-hidden />
                            </Button>
                          </FileOptions>
                        )}
                      </TableCell>}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : !error && (
            <div className="flex flex-col items-center gap-2 p-8 text-center sm:p-12">
              <FileText aria-hidden className="mb-1 size-6 text-muted-foreground" />
              <h2 className="font-semibold">{filter === "scheduled" && !query.trim()
                ? (isPage ? t("Žádné plánované stránky", "No scheduled pages") : t("Žádné plánované články", "No scheduled articles"))
                : hasFilters ? t("Žádné výsledky", "No results") : isPage ? t("Zatím žádné stránky", "No pages yet") : t("Zatím žádné články", "No articles yet")}</h2>
            </div>
          )}

        </div>
          {!loading && !error && (
            <div className="cms-table-footer">
              <p className="tabular-nums text-muted-foreground" role="status">
                {shown.length > 0 && currentPage > 0 ? t(`${firstRow + 1}–${firstRow + shown.length} z ${rows.length}`, `${firstRow + 1}–${firstRow + shown.length} of ${rows.length}`)
                  : t(`${shown.length} z ${counts[filter]}${isPage ? "" : " článků"}`, `${shown.length} of ${counts[filter]}${isPage ? "" : " articles"}`)}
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
