import * as vscode from "vscode";
import * as bfApi from "../bfApi";
import { invalidateProjectNames } from "../project/projectNames";
import { setSelectedProject } from "../project/projectState";
import { handlePlanLimit } from "./planLimit";
import { createLocalWorkRepository } from "../localWork/localWorkRepository";

export async function promptForProjectName(title = vscode.l10n.t("Create BuilderForce project")): Promise<string | undefined> {
  const name = await vscode.window.showInputBox({
    title,
    prompt: vscode.l10n.t("Name your project"),
    placeHolder: vscode.l10n.t("e.g. Mobile App, Website Redesign"),
    ignoreFocusOut: true,
    validateInput: (value) => (value.trim() ? undefined : vscode.l10n.t("A project name is required")),
  });
  return name?.trim() || undefined;
}

export async function createLocalProjectInteractive(context: vscode.ExtensionContext): Promise<void> {
  const name = await promptForProjectName(vscode.l10n.t("Create a local project"));
  if (!name) return;
  try {
    const { localBrainApplication } = await import("../localFirst/localFirstStore");
    const { store, deviceId } = localBrainApplication(context);
    await createLocalWorkRepository({ store, deviceId }).createProject({ name });
    void vscode.window.showInformationMessage(vscode.l10n.t("BuilderForce: created project “{0}”.", name));
  } catch (error) {
    void vscode.window.showErrorMessage(vscode.l10n.t("BuilderForce: could not create project ({0}).", (error as Error).message));
  }
}

// Only a definite permission denial is safe to retry. Pin the second POST to the
// workspace chosen in the picker, even if the session changes during token exchange.
async function createInWorkspace(secrets: vscode.SecretStorage, name: string, modality?: string) {
  let previous = bfApi.workspaceTenantId();
  if (previous == null) {
    await bfApi.getTenantJwt(secrets);
    previous = bfApi.workspaceTenantId();
  }
  if (previous == null) return;
  try {
    const project = await bfApi.createProject(secrets, name, modality);
    return { project, tenant: previous };
  } catch (error) {
    if (!deniedProjectWrite(error)) throw error;
  }

  const message = vscode.l10n.t("You don’t have permission to create projects in this workspace. Switch workspaces to retry or ask an administrator for project:write.");
  const switchWorkspace = vscode.l10n.t("Switch or create a workspace");
  if (await vscode.window.showWarningMessage(message, switchWorkspace) !== switchWorkspace) return;
  const chosen = await vscode.commands.executeCommand<number | undefined>("builderforce.createWorkspace");
  if (chosen === undefined || chosen === previous || chosen !== bfApi.workspaceTenantId()) return;
  try {
    return { project: await bfApi.createProject(secrets, name, modality, chosen), tenant: chosen };
  } catch (error) {
    if (!deniedProjectWrite(error)) throw error;
    void vscode.window.showErrorMessage(message);
    return undefined;
  }
}

function deniedProjectWrite(error: unknown): boolean {
  return error instanceof Error && "status" in error && error.status === 403
    && error.message.includes("Requires the 'project:write' permission");
}

export interface CreateProjectOptions {
  /** The IDE project type the API creates the project with (`CreateProjectBody.modality`). */
  modality?: string;
  /** Title of the name prompt. */
  title?: string;
}

/**
 * The ONE interactive "create a project" flow, shared by `builderforce.createProject` and
 * `builderforce.newAiProject`: prompt for a name, create it in the signed-in workspace, make it
 * the selected project and say so. A plan limit offers the upgrade. Missing project:write offers a workspace switch. Other failures are
 * shown. Resolves the created project, or undefined when cancelled or failed. The caller has
 * already checked sign-in.
 */
export async function createProjectInteractive(
  context: vscode.ExtensionContext,
  options: CreateProjectOptions = {},
): Promise<bfApi.BfProject | undefined> {
  const name = await promptForProjectName(options.title);
  if (!name) return undefined;
  try {
    const created = await createInWorkspace(context.secrets, name, options.modality);
    if (!created || created.tenant !== bfApi.workspaceTenantId()) return undefined;
    const { project } = created;
    invalidateProjectNames(); // a new project must appear in the Sessions/Inbox labels
    setSelectedProject({ id: project.id, name: project.name });
    bfApi.invalidateTasks(project.id);
    void vscode.commands.executeCommand("builderforce.refreshProjects");
    void vscode.window.showInformationMessage(vscode.l10n.t("BuilderForce: created project “{0}”.", project.name));
    return project;
  } catch (error) {
    const message = (error as Error).message;
    // 402 = plan project limit reached → upgrading is a web-app action.
    if (/HTTP 402/.test(message)) {
      await handlePlanLimit(vscode.l10n.t("BuilderForce: your plan's project limit is reached. Upgrade your workspace to add more."));
    } else {
      void vscode.window.showErrorMessage(vscode.l10n.t("BuilderForce: could not create project ({0}).", message));
    }
    return undefined;
  }
}
