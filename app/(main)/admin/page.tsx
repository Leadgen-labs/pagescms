import { ui } from "@/lib/ui-source";
import { UiText } from "@/components/ui-text";
import Link from "next/link";
import { desc, eq, or, sql } from "drizzle-orm";
import { ArrowLeft, RefreshCcw, UsersRound } from "lucide-react";
import { MainRootLayout } from "../main-root-layout";
import { requireAdminSession } from "@/lib/admin";
import { db } from "@/db";
import {
  accountTable,
  cacheFileMetaTable,
  cacheFileTable,
  cachePermissionTable,
  collaboratorTable,
  configTable,
  githubInstallationTokenTable,
  userTable,
} from "@/db/schema";
import { DocumentTitle } from "@/components/document-title";
import { AdminConfirmActionButton } from "@/components/admin-confirm-action-button";
import { AdminTimeAgo } from "@/components/admin-time-ago";
import { AdminUserSearch } from "@/components/admin-user-search";
import { AdminUserRowActions } from "@/components/admin-user-row-actions";
import { logoutAllUsers, logoutUserSessions, resetGlobalCache } from "@/lib/actions/admin";
import { buttonVariants } from "@/components/ui/button";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { getInitialsFromName } from "@/lib/utils/avatar";
import { cn } from "@/lib/utils";

const formatDateTime = (value: Date | string | null | undefined) => {
  if (!value) return "-";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString();
};

const formatTimeAgoLabel = (
  value: Date | string | null | undefined,
  nowMs: number,
) => {
  if (!value) return "-";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "-";

  const diffMs = nowMs - date.getTime();
  const diffMinutes = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMinutes < 1) return "just now";
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 30) return `${diffDays}d ago`;

  return date.toLocaleDateString();
};

const formatCompactNumber = (value: number) => {
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
};

const USERS_PER_PAGE = 20;

const buildAdminUrl = (q: string, page: number) => {
  const searchParams = new URLSearchParams();
  if (q) searchParams.set("q", q);
  if (page > 1) searchParams.set("page", String(page));
  const query = searchParams.toString();
  return query ? `/admin?${query}` : "/admin";
};

export default async function Page({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string; page?: string }>;
}) {
  await requireAdminSession();
  const nowMs = Date.now();
  const resolvedSearchParams = await searchParams;
  const query = resolvedSearchParams?.q?.trim() ?? "";
  const pageParam = Number.parseInt(resolvedSearchParams?.page ?? "1", 10);
  const currentPage = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
  const lowerQuery = query.toLowerCase();

  const userSearchFilter = query
    ? or(
        sql`lower(${userTable.name}) like ${`%${lowerQuery}%`}`,
        sql`lower(${userTable.email}) like ${`%${lowerQuery}%`}`,
        sql`lower(coalesce(${userTable.githubUsername}, '')) like ${`%${lowerQuery}%`}`,
      )
    : undefined;

  const usersQuery = db.select({
    id: userTable.id,
    name: userTable.name,
    email: userTable.email,
    emailVerified: userTable.emailVerified,
    githubUsername: userTable.githubUsername,
    createdAt: userTable.createdAt,
    updatedAt: userTable.updatedAt,
    githubLinked: sql<boolean>`exists (
      select 1 from ${accountTable}
      where ${accountTable.userId} = ${userTable.id}
        and ${accountTable.providerId} = 'github'
    )`,
  }).from(userTable);

  const filteredUsersQuery = userSearchFilter
    ? usersQuery.where(userSearchFilter)
    : usersQuery;

  const [
    [userCount],
    [verifiedUserCount],
    [githubUserCount],
    [installCount],
    [repoCount],
    [collaboratorCount],
    [cacheFileCount],
    [cacheMetaCount],
    [cachePermissionCount],
    [filteredUserCount],
    users,
  ] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int` }).from(userTable),
    db.select({ count: sql<number>`count(*)::int` }).from(userTable).where(eq(userTable.emailVerified, true)),
    db.select({ count: sql<number>`count(*)::int` }).from(accountTable).where(eq(accountTable.providerId, "github")),
    db.select({ count: sql<number>`count(*)::int` }).from(githubInstallationTokenTable),
    db.select({ count: sql<number>`count(distinct (${configTable.owner}, ${configTable.repo}))::int` }).from(configTable),
    db.select({ count: sql<number>`count(*)::int` }).from(collaboratorTable),
    db.select({ count: sql<number>`count(*)::int` }).from(cacheFileTable),
    db.select({ count: sql<number>`count(*)::int` }).from(cacheFileMetaTable),
    db.select({ count: sql<number>`count(*)::int` }).from(cachePermissionTable),
    userSearchFilter
      ? db.select({ count: sql<number>`count(*)::int` }).from(userTable).where(userSearchFilter)
      : db.select({ count: sql<number>`count(*)::int` }).from(userTable),
    filteredUsersQuery
      .orderBy(desc(userTable.createdAt))
      .limit(USERS_PER_PAGE)
      .offset((currentPage - 1) * USERS_PER_PAGE),
  ]);

  const totalUserPages = Math.max(1, Math.ceil((filteredUserCount?.count ?? 0) / USERS_PER_PAGE));
  const safeCurrentPage = Math.min(currentPage, totalUserPages);

  return (
    <MainRootLayout adminSection="users">
      <DocumentTitle title={ui("User administration")} />
      <section className="cms-user-admin" data-cms-users>
        <header className="cms-title-row cms-collection-heading">
          <h1 className="cms-page-heading"><UsersRound aria-hidden /><UiText text="User administration" /></h1>
          <div className="flex flex-wrap gap-2">
            <Link className={buttonVariants({ variant: "outline", size: "sm" })} href="/admin/weby">
              <ArrowLeft aria-hidden /><UiText text="Superadmin overview" />
            </Link>
                <AdminConfirmActionButton
                  action={logoutAllUsers}
                  label={ui("Log out all users")}
                  title={ui("Log out all users?")}
                  description="This will revoke every active session and redirect everyone to sign in again."
                  confirmLabel="Log out all"
                  variant="outline"
                  size="sm"
                />
          </div>
        </header>
        <div className="mb-[15px]"><AdminUserSearch initialQuery={query} /></div>
        <section className="cms-well" aria-label={ui("Users")}>
          <div className="cms-table">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-3"><UiText text={"Name"} /> / <UiText text={"Email"} /></TableHead>
                    <TableHead className="hidden sm:table-cell">GitHub</TableHead>
                    <TableHead className="hidden w-28 md:table-cell"><UiText text={"Created"} /></TableHead>
                    <TableHead className="hidden w-28 md:table-cell"><UiText text={"Updated"} /></TableHead>
                    <TableHead className="w-12 min-w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.length > 0 ? (
                    users.map((user) => (
                      <TableRow key={user.id}>
                        <TableCell className="px-3 py-1 whitespace-normal">
                          <div className="flex min-w-0 items-center gap-2">
                            <Avatar size="sm" className="hidden sm:inline-flex">
                              <AvatarImage
                                src={user.githubUsername ? `https://github.com/${user.githubUsername}.png` : `https://unavatar.io/${user.email}?fallback=false`}
                                alt=""
                              />
                              <AvatarFallback>{getInitialsFromName(user.name || user.email)}</AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 wrap-anywhere">
                              <p className="font-medium">{user.name || "—"}</p>
                              <p className="text-muted-foreground">{user.email}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          {user.githubUsername ? (
                            <Link
                              href={`https://github.com/${user.githubUsername}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-brand-text"
                            >
                              @{user.githubUsername}
                            </Link>
                          ) : "-"}
                        </TableCell>
                        <TableCell className="hidden w-28 md:table-cell">
                          <AdminTimeAgo
                            label={formatTimeAgoLabel(user.createdAt, nowMs)}
                            fullDate={formatDateTime(user.createdAt)}
                          />
                        </TableCell>
                        <TableCell className="hidden w-28 md:table-cell">
                          <AdminTimeAgo
                            label={formatTimeAgoLabel(user.updatedAt, nowMs)}
                            fullDate={formatDateTime(user.updatedAt)}
                          />
                        </TableCell>
                        <TableCell className="w-12 min-w-12 text-right">
                          <AdminUserRowActions
                            name={user.name || user.email}
                            action={logoutUserSessions.bind(null, user.id)}
                          />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground">
                        <UiText text={"No users found."} /> </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
          </div>
              <div className="cms-table-footer text-muted-foreground">
                <div>
                  <UiText text="Showing {0} of {1} users" values={[users.length, filteredUserCount?.count ?? 0]} />
                </div>
                <Pagination className="mx-0 w-auto justify-end">
                  <PaginationContent>
                    <PaginationItem>
                      <PaginationPrevious
                        href={buildAdminUrl(query, Math.max(1, safeCurrentPage - 1))}
                        iconOnly
                        aria-disabled={safeCurrentPage <= 1}
                        className={safeCurrentPage <= 1 ? "pointer-events-none opacity-50" : ""}
                      />
                    </PaginationItem>
                    <PaginationItem>
                      <span className="px-2 text-xs">
                        <UiText text="Page {0} of {1}" values={[safeCurrentPage, totalUserPages]} />
                      </span>
                    </PaginationItem>
                    <PaginationItem>
                      <PaginationNext
                        href={buildAdminUrl(query, Math.min(totalUserPages, safeCurrentPage + 1))}
                        iconOnly
                        aria-disabled={safeCurrentPage >= totalUserPages}
                        className={safeCurrentPage >= totalUserPages ? "pointer-events-none opacity-50" : ""}
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
              </div>
        </section>

        <div className="mt-4 space-y-4">
          <div className="cms-well"><Card className="cms-panel">
            <CardHeader>
              <CardTitle><UiText text={"Cache"}/></CardTitle>
              <CardDescription>
                <UiText text={"Global cache state across files, config, metadata, and permission checks."} /> </CardDescription>
            </CardHeader>
            <CardContent className="text-sm flex-1">
              <div className="grid rounded-md border md:grid-cols-2">
                <div className="flex items-center justify-between gap-3 px-3 py-2 md:border-r md:border-b">
                  <span className="text-muted-foreground"><UiText text={"Cached files"} /></span>
                  <span className="font-medium">{cacheFileCount?.count ?? 0}</span>
                </div>
                <div className="flex items-center justify-between gap-3 border-t px-3 py-2 md:border-r md:border-t-0 md:border-b">
                  <span className="text-muted-foreground"><UiText text={"Cache metadata rows"} /></span>
                  <span className="font-medium">{cacheMetaCount?.count ?? 0}</span>
                </div>
                <div className="flex items-center justify-between gap-3 border-t px-3 py-2 md:border-r md:border-t-0 md:border-b">
                  <span className="text-muted-foreground"><UiText text={"Permission cache rows"} /></span>
                  <span className="font-medium">{cachePermissionCount?.count ?? 0}</span>
                </div>
                <div className="flex items-center justify-between gap-3 border-t px-3 py-2 md:border-t-0 md:border-b">
                  <span className="text-muted-foreground"><UiText text={"Collaborator rows"} /></span>
                  <span className="font-medium">{collaboratorCount?.count ?? 0}</span>
                </div>
                <div className="flex items-center justify-between gap-3 border-t px-3 py-2 md:border-r md:border-t-0">
                  <span className="text-muted-foreground"><UiText text={"Verified users"} /></span>
                  <span className="font-medium">{verifiedUserCount?.count ?? 0}</span>
                </div>
                <div className="flex items-center justify-between gap-3 border-t px-3 py-2 md:border-t-0">
                  <span className="text-muted-foreground"><UiText text={"GitHub identities"} /></span>
                  <span className="font-medium">{githubUserCount?.count ?? 0}</span>
                </div>
              </div>
            </CardContent>
            <CardFooter className="flex justify-end">
              <AdminConfirmActionButton
                action={resetGlobalCache}
                label={ui("Reset cache")}
                title={ui("Reset cache?")}
                description="This will clear cached files, cached config, cache metadata, and permission cache."
                confirmLabel="Reset"
                variant="outline"
                size="sm"
                icon={<RefreshCcw className="size-4" />}
              />
            </CardFooter>
          </Card></div>
          <details className="cms-well">
            <summary className="cursor-pointer px-3 py-2 font-semibold"><UiText text={"Overview"} /></summary>
          <Card>
            <CardHeader>
              <CardTitle><UiText text={"Overview"} /></CardTitle>
              <CardDescription><UiText text={"High-level installation metrics."} /></CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-4">
                <div className="md:pr-4 md:border-r">
                  <div className="mb-1.5 text-sm text-muted-foreground"><UiText text={"Users"} /></div>
                  <div className="text-3xl font-semibold tracking-tight">{formatCompactNumber(userCount?.count ?? 0)}</div>
                </div>
                <div className="md:px-4 md:border-r">
                  <div className="mb-1.5 text-sm text-muted-foreground"><UiText text={"Installs"} /></div>
                  <div className="text-3xl font-semibold tracking-tight">{formatCompactNumber(installCount?.count ?? 0)}</div>
                </div>
                <div className="md:px-4 md:border-r">
                  <div className="mb-1.5 text-sm text-muted-foreground"><UiText text={"Configured repos"} /></div>
                  <div className="text-3xl font-semibold tracking-tight">{formatCompactNumber(repoCount?.count ?? 0)}</div>
                </div>
                <div className="md:pl-4">
                  <div className="mb-1.5 text-sm text-muted-foreground"><UiText text={"Cached files"} /></div>
                  <div className="text-3xl font-semibold tracking-tight">{formatCompactNumber(cacheFileCount?.count ?? 0)}</div>
                </div>
              </div>
            </CardContent>
          </Card>

          </details>
        </div>
      </section>
    </MainRootLayout>
  );
}
