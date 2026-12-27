import * as vscode from "vscode";

export interface SelectedProject {
  id: number;
  name: string;
}

/** Persisted (per-machine) id of the workspace the editor is acting as. */
export const SELECTED_TENANT_KEY = "builderforce.selectedTenantId";

// Legacy values may be an automatic first-row choice. Only restore explicit picks in their own tenant.
const KEY = "builderforce.chosenProject";
let tenant: () => number | undefined;
let mem: vscode.Memento | undefined;
const emitter = new vscode.EventEmitter<SelectedProject | undefined>();
export const onProjectChange = emitter.event;

export function initProjectState(memento: vscode.Memento, currentTenant: () => number | undefined): void {
  tenant = currentTenant;
  mem = memento;
}

export function getSelectedProject(): SelectedProject | undefined {
  const saved = mem?.get<{ tenantId: number; project: SelectedProject }>(KEY);
  return saved && saved.tenantId === tenant() ? saved.project : undefined;
}

export function setSelectedProject(project: SelectedProject | undefined): void {
  const tenantId = tenant?.();
  void mem?.update(KEY, project && tenantId != null ? { tenantId, project } : undefined);
  emitter.fire(project);
}
