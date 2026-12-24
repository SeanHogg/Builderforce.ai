/**
 * THE eligibility rule for routing a tenant model to a role (docs/specs/own-model.md §4, Route).
 *
 * A tenant model may be picked for a role only when BOTH hold:
 *   - the tenant opted it into that role (`tenant_models.params.roles`), and
 *   - its artifact passed the promotion gate (a scored held-out eval on its own dataset).
 *
 * Every decision point calls this ONE predicate: the cloud run and gateway seed
 * (`api/application/modelArtifacts/tenantRoutingRows.ts`) and the editor's local stage models
 * (`clients/vscode/src/models/tenantRoleModels.ts`). Pure: role names are compared as
 * strings, so the package keeps no dependency on the role vocabulary's owner.
 */

/** What the rule reads of a tenant model. */
export interface RoutableTenantModel {
  /** The roles the tenant opted the model into. */
  roles: readonly string[];
  /** Its artifact passed the promotion gate. */
  promoted: boolean;
}

/** Whether `model` may be routed for `role`. No role (a role-less call) routes no tenant model. */
export function isRoutableTenantModel(model: RoutableTenantModel, role: string | undefined | null): boolean {
  if (!model.promoted || !role) return false;
  return model.roles.includes(role);
}
