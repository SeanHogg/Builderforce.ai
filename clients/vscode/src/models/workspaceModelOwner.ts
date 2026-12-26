/**
 * Whose an own-model ref is, asked of the workspace in use: the editor's binding of the ONE rule
 * (`ownModelRefOwner`, local-inference) to what this editor knows. A pick or a setting outlives a
 * workspace switch, so anything that names a model to the platform (the route span, a synced usage
 * row) asks here first; only `own` may be named.
 *
 * Free of `vscode`: the workspace and its projects are installed by the host (`tenantModelRowsHost.ts`).
 * Before that nothing is shown to be the workspace's.
 */
import { isProjectEvermindRef } from "@builderforce/model-artifact";
import { ownModelRefOwner, tenantArtifactOfRef, type TenantModelOwner } from "@seanhogg/builderforce-local-inference";
import { installedTenantModelRows } from "./tenantModelRows";

export interface EditorWorkspace {
  /** The workspace in use; undefined until one is known. */
  tenantId(): number | undefined;
  /** Whether the project is that workspace's. */
  hasProject(projectId: number): boolean;
  /** Whether that workspace's projects are read, so a project `hasProject` does not know is not its own. Absent: they always are. */
  projectsRead?(): boolean;
}

let installed: EditorWorkspace | undefined;

/** Install the editor's workspace (activation); returns the uninstall. */
export function installEditorWorkspace(workspace: EditorWorkspace): () => void {
  installed = workspace;
  return () => {
    if (installed === workspace) installed = undefined;
  };
}

/** The workspace in use, as {@link workspaceModelOwner} asks it. */
export const workspaceInUse = (): number | undefined => installed?.tenantId();

/** Whether what the workspace in use owns is read far enough that `unknown` is the answer for `ref`, not just the answer so far. */
export function workspaceModelsRead(ref: string): boolean {
  const tenantId = workspaceInUse();
  if (tenantId === undefined || installedTenantModelRows()?.readFor() !== tenantId) return false;
  return !isProjectEvermindRef(ref.trim()) || installed?.projectsRead?.() !== false;
}

/** Whose the model `ref` names is; undefined when it is not an own-model ref. */
export function workspaceModelOwner(ref: string): TenantModelOwner | undefined {
  const rows = installedTenantModelRows();
  return ownModelRefOwner(ref, {
    tenantId: () => installed?.tenantId(),
    // The listing is the workspace's own; the same artifact is served under more than one engine, and in more than one spelling.
    rowOf: (local) => {
      const artifactId = tenantArtifactOfRef(local);
      return rows?.rows().find((row) => row.source.kind === "tenant" && row.source.artifactId === artifactId);
    },
    isRegistered: (own) => rows?.registered().refs.has(own) === true,
    hasProject: (id) => rows?.registered().projectIds.has(id) === true || installed?.hasProject(id) === true,
  });
}
