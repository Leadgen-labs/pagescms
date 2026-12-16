import "server-only";
import { db } from "@/db";
import { projectName } from "@/lib/project-name";

// Resolve display metadata only after the caller has verified repository access.
export const invitationSiteName = async (owner: string, repo: string) => {
  try {
    const cached = await db.query.configTable.findFirst({
      where: (table, { sql }) => sql`lower(${table.owner}) = lower(${owner}) and lower(${table.repo}) = lower(${repo})`,
    });
    if (cached) return projectName(repo, JSON.parse(cached.object));
  } catch { /* Optional metadata must not prevent an invitation. */ }
  return projectName(repo);
};
