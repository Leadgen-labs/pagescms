"use client";

import { UiText } from "@/components/ui-text";
import { Collaborators } from "@/components/collaborators";
import { DocumentTitle, formatRepoBranchTitle } from "@/components/document-title";
import { useConfig } from "@/contexts/config-context";
import { useRepo } from "@/contexts/repo-context";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

export default function Page() {
  const { config } = useConfig();
  const { canManageAccess } = useRepo();
  if (!config) throw new Error(`Configuration not found.`);
  if (!canManageAccess) {
    return (
      <Empty className="absolute inset-0 border-0 rounded-none">
        <EmptyHeader>
          <EmptyTitle><UiText text={"Access denied"} /></EmptyTitle>
          <EmptyDescription><UiText text={"Admin access required."} /></EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="max-w-screen-sm mx-auto flex-1 flex flex-col h-full">
      <DocumentTitle
        title={formatRepoBranchTitle("Uživatelé a přístupy", config.owner, config.repo, config.branch)}
      />
      <div className="flex flex-col relative flex-1">
        <Collaborators owner={config.owner} repo={config.repo} branch={config?.branch}/>
      </div>
    </div>
  );
}
