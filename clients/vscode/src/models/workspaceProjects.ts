/**
 * The ids of the projects of the workspace in use, answered synchronously: what shows that a
 * `project_evermind:<id>` ref is the workspace's own when no registered model names the project.
 *
 * Read on first need, once per workspace: the first question answers "not shown" and starts the read;
 * the next one has the answer. A failed read is reported and asked again after {@link RETRY_MS}.
 */
import { messageOf } from "../shared/messageOf";

/** The wait after a failed read. */
export const RETRY_MS = 60_000;

export interface WorkspaceProjectsDeps {
  tenantId(): number | undefined;
  /** The project ids of `tenantId`, read as that workspace. */
  read(tenantId: number): Promise<readonly number[]>;
  report(line: string): void;
  now?: () => number;
}

export interface WorkspaceProjects {
  hasProject(projectId: number): boolean;
  /** Whether the projects of the workspace in use are read: until then "not shown" is only the answer so far. */
  isRead(): boolean;
}

export function createWorkspaceProjects(deps: WorkspaceProjectsDeps): WorkspaceProjects {
  const now = deps.now ?? Date.now;
  /** The workspace asked about, its projects once read, and when a failed read may be repeated. */
  let asked: { tenantId: number; ids?: ReadonlySet<number>; retryAt?: number } | undefined;
  return {
    isRead: () => asked?.ids !== undefined && asked.tenantId === deps.tenantId(),
    hasProject(projectId) {
      const tenantId = deps.tenantId();
      if (tenantId === undefined) return false;
      if (asked?.tenantId === tenantId && (asked.retryAt === undefined || now() < asked.retryAt)) return asked.ids?.has(projectId) === true;
      const reading: NonNullable<typeof asked> = (asked = { tenantId });
      deps.read(tenantId).then(
        (ids) => { reading.ids = new Set(ids); },
        (e: unknown) => {
          reading.retryAt = now() + RETRY_MS;
          deps.report(`[models] the workspace's projects are unreadable: ${messageOf(e)}`);
        },
      );
      return false;
    },
  };
}
