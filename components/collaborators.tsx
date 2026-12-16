"use client";

import { ErrorText } from "@/components/error-text";
import { ui, useUi } from "@/components/use-ui";
import { UiText } from "@/components/ui-text";
import { useLanguage } from "@/contexts/language-context";
import type { Language } from "@/lib/language";
import Link from "next/link";
import { publicProjectPath } from "@/lib/project-url";
import { useUser } from "@/contexts/user-context";
import { ClientInvitation } from "@/components/client-invitation";
import { canManageRepoTools, isManagedWebsite } from "@/lib/authz-shared";
import { useConfig } from "@/contexts/config-context";
import { projectName } from "@/lib/project-name";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useActionState } from "react";
import {
  handleSetWebsiteRole,
  handleSetCollaboratorLanguage,
  handleAddCollaborator,
  handleRemoveCollaborator,
  handleResendCollaboratorInvite,
} from "@/lib/actions/collaborator";
import { useRepoHeader } from "@/components/repo/repo-header-context";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/submit-button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { requireApiSuccess } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { toast } from "@/components/localized-toast";
import { BookText, Check, EllipsisVertical, Loader, X } from "lucide-react";

type Collaborator = {
  id: number;
  email: string;
  role: "manager" | "editor" | "reader";
  language?: Language;
};

type AddCollaboratorState = {
  message?: string;
  error?: string;
  errors?: string[];
  data?: Collaborator[];
};

function useWebsiteRoles() {
  const { t } = useLanguage();
  return [
    { id: "manager", label: t("Správce", "Manager") },
    { id: "editor", label: t("Editor", "Editor") },
    { id: "reader", label: t("Čtenář", "Reader") },
  ] as const;
}

function RoleOptions() {
  return useWebsiteRoles().map(({ id, label }) => <option key={id} value={id}>{label}</option>);
}

function WebsitePermissions() {
  const { t } = useLanguage();
  const roles = useWebsiteRoles();
  const permissions = [
    [t("Prohlížení obsahu", "View content"), "reader"],
    [t("Úprava stránek, článků a médií", "Edit pages, articles and media"), "editor"],
    [t("Zveřejňování", "Publish content"), "editor"],
    [t("Mazání", "Delete content"), "manager"],
    [t("Poptávky, nastavení a platby", "Enquiries, settings and payments"), "manager"],
    [t("Správa uživatelů", "Manage users"), "manager"],
    [t("Přístup přes MCP", "MCP access"), "reader"],
  ] as const;

  return <section className="grid min-w-0 gap-2 @min-[55.5rem]/collaborators:row-span-3 @min-[55.5rem]/collaborators:grid-rows-subgrid" aria-labelledby="role-permissions">
    <h2 id="role-permissions" className="flex min-h-9 items-center font-semibold">{t("Oprávnění podle role", "Permissions by role")}</h2>
    <div className="cms-table self-start">
      <table className="w-full table-fixed text-center text-xs sm:text-sm" aria-labelledby="role-permissions" aria-describedby="mcp-permissions">
        <thead><tr>
          <th scope="col" className="w-[40%] px-2 text-left sm:w-[46%] sm:px-3">{t("Oprávnění", "Permission")}</th>
          {roles.map(role => <th key={role.id} scope="col">{role.label}</th>)}
        </tr></thead>
        <tbody className="divide-y">
          {permissions.map(([label, minimum]) => <tr key={label} className="hover:bg-muted/40">
            <th scope="row" className="px-2 py-2 text-left font-medium! wrap-anywhere sm:px-3">{label}</th>
            {roles.map(({ id }) => {
              const allowed = id === "manager" || minimum === "reader" || id === minimum;
              return <td key={id}>
                {allowed ? <Check aria-hidden className="mx-auto size-4 text-emerald-700 dark:text-emerald-400" />
                  : <X aria-hidden strokeWidth={2.75} className="mx-auto size-4 text-red-600 dark:text-red-400" />}
                <span className="sr-only">{allowed ? t("Ano", "Yes") : t("Ne", "No")}</span>
              </td>;
            })}
          </tr>)}
        </tbody>
      </table>
    </div>
    <p id="mcp-permissions" className="text-sm text-muted-foreground">{t("Přes MCP má každý uživatel stejná oprávnění jako v administraci webu.", "Everyone has the same permissions through MCP as in the website admin.")}</p>
  </section>;
}

function InviteCollaboratorsDialog({
  owner,
  repo,
  state,
  action,
  open,
  onOpenChange,
  value,
  onValueChange,
  disabled,
  triggerLabel,
  triggerVariant = "outline",
  triggerSize = "default",
}: {
  owner: string;
  repo: string;
  state: AddCollaboratorState;
  action: (payload: FormData) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onValueChange: (value: string) => void;
  disabled: boolean;
  triggerLabel?: string;
  triggerVariant?: "default" | "outline";
  triggerSize?: "default" | "sm";
}) {
  const { t, language } = useLanguage();
  const parsedInviteEmails = useMemo(() => {
    return Array.from(
      new Set(
        value
          .split(/[\n,]+/)
          .map((email) => email.trim())
          .filter(Boolean),
      ),
    );
  }, [value]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant} size={triggerSize} disabled={disabled}>
          {triggerLabel || t("Pozvat uživatele", "Invite user")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("Pozvat uživatele", "Invite users")}</DialogTitle>
          <DialogDescription>
            <UiText text={"Enter one or multiple email addresses, separated by commas or new lines."} />{" "}
          </DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-4">
          <input type="hidden" name="owner" value={owner} />
          <input type="hidden" name="repo" value={repo} />
          {isManagedWebsite(owner, repo) && <label className="grid gap-2 text-sm">{t("Role na webu", "Website role")}
            <select name="role" className="h-10 rounded-md border bg-background px-3" defaultValue="editor"><RoleOptions /></select>
            <span className="text-xs text-muted-foreground">{t("Správce má plný přístup včetně pozvánek. Editor upravuje a zveřejňuje stránky, články a média bez mazání. Čtenář si obsah jen prohlíží.", "Managers have full access including invitations. Editors can edit and publish pages, posts and media without deleting. Readers can only view content.")}</span>
          </label>}
          <Textarea
            name="emails"
            placeholder="alice@example.com, bob@example.com"
            value={value}
            onChange={(event) => onValueChange(event.target.value)}
            required
            rows={6}
          />
          <label className="grid gap-2 text-sm">{t("Výchozí jazyk", "Default language")}
            <select name="language" defaultValue={language} className="h-10 rounded-md border bg-background px-3"><option value="cs">Čeština</option><option value="en">English</option></select>
            <span className="text-xs text-muted-foreground">{t("Použije se pro administraci i e-maily. U existujícího účtu zachováme jeho uloženou volbu.", "Used for administration and emails. Existing accounts keep their saved preference.")}</span>
          </label>
          {state?.error ? (
            <p className="text-sm font-medium text-destructive">
              <ErrorText text={String(state.error)}/>
            </p>
          ) : null}
          <DialogFooter>
            <SubmitButton
              type="submit"
              disabled={parsedInviteEmails.length === 0}
            >
              {t("Odeslat pozvánky", "Send invitations")}
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Collaborators({
  owner,
  repo,
  branch,
}: {
  owner: string;
  repo: string;
  branch?: string;
}) {
  const ui = useUi();
  const { t } = useLanguage();
  const [ownChange, setOwnChange] = useState<{ id: number; role: Collaborator["role"] } | null>(null);
  const roles = useWebsiteRoles();
  const [savingRole, setSavingRole] = useState<number | null>(null);
  const [savingLanguage, setSavingLanguage] = useState<number | null>(null);
  const { config } = useConfig();
  const { user } = useUser();
  const managedWebsite = isManagedWebsite(owner, repo);
  const displayName = projectName(repo, config?.object);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [addCollaboratorState, addCollaboratorAction] = useActionState<
    AddCollaboratorState,
    FormData
  >(handleAddCollaborator, {});
  const [emails, setEmails] = useState("");
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [removing, setRemoving] = useState<number[]>([]);
  const [resending, setResending] = useState<number[]>([]);
  const [pendingRemoveId, setPendingRemoveId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | undefined | null>(null);

  const addNewCollaborator = useCallback((newCollaborators: Collaborator[]) => {
    setCollaborators((prevCollaborators) => {
      const seenIds = new Set(
        prevCollaborators.map((collaborator) => collaborator.id),
      );
      const uniqueCollaborators = newCollaborators.filter(
        (collaborator) => !seenIds.has(collaborator.id),
      );
      return [...prevCollaborators, ...uniqueCollaborators];
    });
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchCollaborators() {
      setIsLoading(true);
      setError(null);
      try {
        const response = await fetch(`/api/collaborators/${owner}/${repo}`, {
          signal: controller.signal,
        });
        const data = await requireApiSuccess<{
          status: string;
          data: Collaborator[];
          message?: string;
        }>(response, "Failed to fetch collaborators");

        setCollaborators(data.data);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.error(err);
        setError(
          err instanceof Error ? err.message : ui("Failed to fetch collaborators"),
        );
      } finally {
        // In React Strict Mode, an aborted first pass can race with the active request.
        // Keep the loading state until the non-aborted request finishes.
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    fetchCollaborators();

    return () => controller.abort();
  }, [owner, repo, branch, ui]);

  useEffect(() => {
    if (addCollaboratorState?.message) {
      if (
        Array.isArray(addCollaboratorState.data) &&
        addCollaboratorState.data.length > 0
      ) {
        addNewCollaborator(addCollaboratorState.data);
      }

      toast.success(addCollaboratorState.message, { duration: 10000 });
      if (
        Array.isArray(addCollaboratorState.errors) &&
        addCollaboratorState.errors.length > 0
      ) {
        toast.error(addCollaboratorState.errors.join("\n"), {
          duration: 10000,
        });
      }
      setEmails("");
      setInviteDialogOpen(false);
    }
  }, [addCollaboratorState, addNewCollaborator]);

  const handleConfirmRemove = async (collaboratorId: number) => {
    setRemoving((prev) => [...prev, collaboratorId]);

    try {
      const removed = await handleRemoveCollaborator(
        collaboratorId,
        owner,
        repo,
      );

      if (removed.error) {
        toast.error(removed.error);
      } else {
        setCollaborators((prev) =>
          prev.filter((collaborator) => collaborator.id !== collaboratorId),
        );
        toast.success(removed.message);
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setPendingRemoveId(null);
      setRemoving((prev) => prev.filter((id) => id !== collaboratorId));
    }
  };

  const handleResendInvite = async (collaboratorId: number) => {
    setResending((prev) => [...prev, collaboratorId]);

    try {
      const resent = await handleResendCollaboratorInvite(
        collaboratorId,
        owner,
        repo,
      );
      if (resent.error) {
        toast.error(resent.error);
      } else {
        toast.success(resent.message);
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setResending((prev) => prev.filter((id) => id !== collaboratorId));
    }
  };

  const headerNode = useMemo(() => {

    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="font-semibold text-lg wrap-anywhere"><UiText text="Website access for {0}" values={[displayName]} /></h1>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                asChild
                variant="ghost"
                size="icon"
                className="text-muted-foreground hover:text-foreground"
              >
                <Link
                  href="https://pagescms.org/docs/configuration/collaborators/"
                  target="_blank"
                  rel="noreferrer"
                >
                  <BookText />
                  <span className="sr-only"><UiText text={"Nápověda k přístupům"}/></span>
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent><UiText text={"Nápověda"}/></TooltipContent>
          </Tooltip>
        </div>
      </div>
    );
  }, [displayName]);

  useRepoHeader({ header: headerNode, ownsActions: true });

  const loadingSkeleton = useMemo(
    () => (
      <ul>
        {[0, 1, 2].map((index) => (
          <li
            key={index}
            className="flex flex-wrap gap-2 items-center border border-b-0 last:border-b first:rounded-t-md last:rounded-b-md px-3 py-2 text-sm"
          >
            <Skeleton className="h-6 w-6 rounded-full" />
            <Skeleton className="h-5 w-24 text-left rounded" />
            <Button
              variant="outline"
              size="icon-xs"
              className="ml-auto"
              disabled
            >
              <EllipsisVertical />
            </Button>
          </li>
        ))}
      </ul>
    ),
    [],
  );

  if (error) {
    return (
      <div className="absolute inset-0 p-4 md:p-6 flex items-center justify-center">
        <Empty className="max-w-[420px] flex-none">
          <EmptyHeader>
            <EmptyTitle>{t("Něco se nepodařilo", "Something went wrong")}</EmptyTitle>
            <EmptyDescription>
              <UiText text={"We couldn't load the list of collaborators."} /> </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  async function changeRole(id: number, value: Collaborator["role"], own = false) {
    setSavingRole(id);
    try {
      const role = await handleSetWebsiteRole(id, owner, repo, value, own);
      setCollaborators(old => old.map(c => c.id === id ? { ...c, role } : c));
      if (own) {
        window.location.assign(publicProjectPath("/" + owner + "/" + repo + "/main"));
        return;
      }
      toast.success(t("Role byla změněna.", "Role updated."));
    } catch { toast.error(t("Roli se nepodařilo změnit.", "Could not update role.")); }
    finally { setSavingRole(null); }
  }

  const collaboratorToRemove =
    pendingRemoveId === null
      ? null
      : collaborators.find(
          (collaborator) => collaborator.id === pendingRemoveId,
        ) || null;

  return (
    <div className="@container/collaborators pb-6">
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,27rem),1fr))] gap-6 @min-[55.5rem]/collaborators:gap-y-2">
      {managedWebsite && <WebsitePermissions />}
      <section className={cn(
        "grid min-w-0 content-start gap-2",
        managedWebsite && "@min-[55.5rem]/collaborators:row-span-3 @min-[55.5rem]/collaborators:grid-rows-subgrid",
      )} aria-labelledby="website-users">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <h2 id="website-users" className="font-semibold">{t("Uživatelé", "Users")}</h2>
        <div className="flex flex-wrap items-center gap-2">
        {user?.isAdmin && managedWebsite && <ClientInvitation key={owner + "/" + repo} owner={owner} repo={repo} />}
        {!isLoading && !error ? (
          <InviteCollaboratorsDialog
            owner={owner}
            repo={repo}
            state={addCollaboratorState}
            action={addCollaboratorAction}
            open={inviteDialogOpen}
            onOpenChange={setInviteDialogOpen}
            value={emails}
            onValueChange={setEmails}
            disabled={isLoading}
            triggerVariant="default"
            triggerSize="default"
          />
        ) : null}
        </div>
      </div>
      <AlertDialog open={!!ownChange} onOpenChange={open => { if (!open) setOwnChange(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Změnit vlastní roli?", "Change your own role?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("Vaše nová role bude", "Your new role will be")} <strong>{roles.find(r => r.id === ownChange?.role)?.label}</strong>.{" "}
              {t("Přijdete o správu uživatelů. Roli správce vám může vrátit jiný správce nebo superadmin.", "You will lose access to user management. Another manager or a superadmin can restore your manager role.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Zrušit", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => ownChange && void changeRole(ownChange.id, ownChange.role, true)}>
              {t("Změnit vlastní roli", "Change my role")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {isLoading ? (
        loadingSkeleton
      ) : collaborators.length > 0 ? (
        <>
          <ul>
            {collaborators.map((collaborator) => (
              <li
                key={collaborator.id}
                className="flex flex-wrap gap-2 items-center border border-b-0 last:border-b first:rounded-t-md last:rounded-b-md px-3 py-2 text-sm"
              >
                <Avatar className="h-6 w-6">
                  <AvatarImage
                    src={`https://unavatar.io/${collaborator.email}?fallback=false`}
                    alt={`${collaborator.email}'s avatar`}
                  />
                  <AvatarFallback className="font-medium text-muted-foreground uppercase text-xs">
                    {collaborator.email.split("@")[0].substring(0, 2)}
                  </AvatarFallback>
                </Avatar>
                <div className="font-medium text-left truncate">
                  {collaborator.email}
                  {user?.email?.toLowerCase() === collaborator.email.toLowerCase() && <span className="ml-1 text-muted-foreground">{t("(vy)", "(you)")}</span>}
                </div>

                {managedWebsite && <select aria-label={t("Role pro ", "Role for ") + collaborator.email}
                  className="ml-auto h-9 rounded-md border bg-background px-2 text-xs" value={collaborator.role}
                  disabled={savingRole !== null}
                  onChange={event => {
                    const role = event.target.value as Collaborator["role"];
                    if (user?.email?.toLowerCase() === collaborator.email.toLowerCase() && !user?.isAdmin) {
                      setOwnChange({ id: collaborator.id, role });
                    } else void changeRole(collaborator.id, role);
                  }}><RoleOptions /></select>}
                {canManageRepoTools(user, config) && <select aria-label={t("Jazyk pro", "Language for") + " " + collaborator.email} className="ml-auto h-9 rounded-md border bg-background px-2 text-xs"
                  value={collaborator.language ?? "cs"} disabled={savingLanguage === collaborator.id}
                  onChange={async event => {
                    const language = event.target.value as Language;
                    setSavingLanguage(collaborator.id);
                    try {
                      const result = await handleSetCollaboratorLanguage(collaborator.id, owner, repo, language);
                      if (result.error) throw Error(result.error);
                      setCollaborators(old => old.map(c => c.id === collaborator.id ? {...c, language} : c));
                      toast.success(t("Jazyk administrace a e-mailů byl uložen.", "Administration and email language saved."));
                    } catch { toast.error(t("Jazyk se nepodařilo uložit.", "Could not save language.")); }
                    finally { setSavingLanguage(null); }
                  }}><option value="cs">Čeština</option><option value="en">English</option></select>}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="icon-xs"
                      variant="outline"
                      className="ml-auto"
                      disabled={
                        removing.includes(collaborator.id) ||
                        resending.includes(collaborator.id)
                      }
                    >
                      {removing.includes(collaborator.id) ||
                      resending.includes(collaborator.id) ? (
                        <Loader className="animate-spin" />
                      ) : (
                        <EllipsisVertical />
                      )}
                      <span className="sr-only">{t("Akce spolupracovníka", "Collaborator actions")}</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={() => void handleResendInvite(collaborator.id)}
                      disabled={
                        removing.includes(collaborator.id) ||
                        resending.includes(collaborator.id)
                      }
                    >
                      {t("Poslat pozvánku znovu", "Resend invitation")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setPendingRemoveId(collaborator.id)}
                      disabled={
                        removing.includes(collaborator.id) ||
                        resending.includes(collaborator.id)
                      }
                    >
                      {t("Odebrat", "Remove")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>

          <AlertDialog
            open={Boolean(collaboratorToRemove)}
            onOpenChange={(open) => {
              if (!open) setPendingRemoveId(null);
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("Odebrat přístup?", "Are you sure?")}</AlertDialogTitle>
                <AlertDialogDescription>
                  <UiText text={'This will remove access to {0} for user "{1}".'} values={[displayName, collaboratorToRemove?.email]} />
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel><UiText text={"Zrušit"}/></AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    if (!collaboratorToRemove) return;
                    void handleConfirmRemove(collaboratorToRemove.id);
                  }}
                >
                  <UiText text={"Odebrat uživatele"}/></AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : (
        <Empty className="cms-table border-solid">
          <EmptyHeader>
            <EmptyTitle><UiText text={"Zatím žádní uživatelé"}/></EmptyTitle>
            <EmptyDescription>
              <UiText text={"Pozvěte uživatele, kteří mají mít přístup ke správě webu."}/></EmptyDescription>
            </EmptyHeader>
        </Empty>
      )}
      </section>
    </div>
    </div>
  );
}
