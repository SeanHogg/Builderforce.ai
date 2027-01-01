import * as vscode from "vscode";
import { PROJECT_EVERMIND_PREFIX } from "@builderforce/model-artifact";
import { clientPinOf } from "@seanhogg/builderforce-local-inference";
import { NOT_SIGNED_IN, routingModeForSelection, type ChatModelSelection } from "@seanhogg/builderforce-brain-embedded";
import { sessionIdentityKey } from "../bfApi/sessionIdentity";
import { hostLog } from "../host/hostLog";
import { readFailureKind } from "../platform/policyReadFailure";
import { messageOf } from "../shared/messageOf";
import { readOrDegrade, START_READ_BUDGET_MS } from "../shared/degradedRead";
import { getProjectEvermindHead } from "../bfApi";
import { platformHealth } from "../bfApi/platformHealth";
import { getModels, isModelAllowed } from "../gateway/gateway";
import { getSelectedProject } from "../project/projectState";
import { explicitRoleModelPin, NATIVE_RUN_ROLE, reviewModelPin, roleModelPin } from "./roleModelPin";
import { stageModels, type ModelPolicy, type StageModels } from "./stageModels";
import { decideTenantStageModel } from "./tenantRoleModels";

export type EffectiveModelChoice = {
  model?: string;
  modelStrict?: boolean;
  /** Only an explicit "your keys" pick sends one; Auto sends nothing, so the gateway
   *  applies the person's account `cloudOrder` (the shared {@link routingModeForSelection}). */
  routingMode?: "byo_pool";
};

/** The routing field a selection sends — the rule the web app uses, not a local copy. */
function routingFor(selection: ChatModelSelection): Pick<EffectiveModelChoice, "routingMode"> {
  const routingMode = routingModeForSelection(selection);
  return routingMode ? { routingMode } : {};
}

type ModelPick = { mode: "auto" | "byo_pool" | "model"; model?: string };

/** Undefined means inherit project/config. Once the user chooses, Auto and Pool
 * remain explicit choices rather than collapsing back into that inheritance. */
let selected: ModelPick | undefined;
const emitter = new vscode.EventEmitter<string | undefined>();
export const onModelChange = emitter.event;

/**
 * The pick survives a reload, like the mode it was made under (`builderforce.inferenceMode`,
 * a setting). Kept only in memory, a reload left Specific with nothing picked — every turn
 * failed `no_specific_model` while the `/` menu still named the model.
 */
const PICK_KEY = "builderforce.modelPick";
const PICK_SCHEMA_VERSION = 1;
let pickStore: vscode.Memento | undefined;

function isModelPick(value: unknown): value is ModelPick {
  if (!value || typeof value !== "object") return false;
  const { mode, model, schemaVersion } = value as ModelPick & { schemaVersion?: number };
  if (schemaVersion !== undefined && schemaVersion !== PICK_SCHEMA_VERSION) return false;
  return mode === "auto" || mode === "byo_pool" || (mode === "model" && typeof model === "string" && model.length > 0);
}

/** Restore the saved pick and keep every later pick saved — once, at activation. */
export function bindModelPickStore(store: vscode.Memento): void {
  pickStore = store;
  const saved = store.get<unknown>(PICK_KEY);
  if (selected === undefined && isModelPick(saved)) choose(saved);
}

// A cloud default is scoped to its signed-in identity. Never persist it as an explicit editor pick.
let cloudPoolFor: string | undefined;

export function adoptCloudPool(identity: string, enabled: boolean): void {
  if (!identity || identity !== sessionIdentityKey()) return;
  const next = enabled ? identity : undefined;
  if (next === cloudPoolFor) return;
  cloudPoolFor = next;
  if (!selected) emitter.fire(undefined);
}

function activePick(): ModelPick | undefined {
  return selected ?? (cloudPoolFor && cloudPoolFor === sessionIdentityKey() ? { mode: "byo_pool" } : undefined);
}

function choose(pick: ModelPick): void {
  selected = pick;
  void pickStore?.update(PICK_KEY, { ...pick, schemaVersion: PICK_SCHEMA_VERSION });
  emitter.fire(pick.mode === "model" ? pick.model : undefined);
}

export function setSelectedModel(model: string | undefined): void {
  choose(model ? { mode: "model", model } : { mode: "auto" });
}

export async function clearGatewayPick(): Promise<void> {
  cloudPoolFor = undefined;
  if (!selected || clientPinOf(selected.model)) return;
  selected = undefined;
  await pickStore?.update(PICK_KEY, undefined);
  emitter.fire(undefined);
}

export function setSelectedModelPool(): void {
  choose({ mode: "byo_pool" });
}

/** The configured fallback model (empty → let the gateway auto-select). */
function defaultModel(): string | undefined {
  return vscode.workspace.getConfiguration("builderforce").get<string>("defaultModel") || undefined;
}

/** The routing choice an explicit pick makes — the ONE sync mapping, shared by the resolver
 *  and {@link pickedChoice}. `model` overrides the pick's own (the entitled one). */
function choiceOfPick(pick: ModelPick | undefined, model: string | undefined = pick?.model): EffectiveModelChoice | undefined {
  if (pick?.mode === "auto") return routingFor({ mode: "auto" });
  if (pick?.mode === "byo_pool") return routingFor({ mode: "byo_pool" });
  if (pick?.mode === "model" && model) return { model, modelStrict: true, ...routingFor({ mode: "model", model }) };
  return undefined;
}

/**
 * The saved explicit pick as a choice, read from memory with NO network — what a caller
 * that cannot wait on {@link resolveEffectiveModelChoice} (entitlement and the project's
 * Evermind head are reads) shows meanwhile, so a late resolution never reports another
 * model than the one picked. Entitlement is not checked (the late frame corrects a pick
 * the plan cannot use). Nothing picked ⇒ `{}` (inherit; the resolved choice follows).
 */
export function pickedChoice(): EffectiveModelChoice {
  return choiceOfPick(activePick()) ?? {};
}

/**
 * THE decider of which model a turn asks for, and the ONLY place a persona's own model takes part (the webview sends its raw pick and the
 * persona's model as data, never a resolved model): an explicit "this model" pick is strict and wins outright; otherwise an agent persona
 * runs on ITS model (over Auto, the BYO pool, the project's Evermind and the configured default); otherwise the rest of the chain.
 */
export async function resolveEffectiveModelChoice(secrets: vscode.SecretStorage, personaModel?: string): Promise<EffectiveModelChoice> {
  if (selected?.mode === "model" && selected.model) {
    const model = await entitled(secrets, selected.model);
    return (model ? choiceOfPick(selected, model) : undefined) ?? routingFor({ mode: "auto" });
  }
  const explicit = choiceOfPick(activePick());
  const persona = await entitled(secrets, personaModel);
  if (persona) return { ...explicit, model: persona };
  if (explicit) return explicit;
  const project = getSelectedProject();
  if (project) {
    const head = await readOrDegrade("project model head", () => getProjectEvermindHead(secrets, project.id), START_READ_BUDGET_MS, undefined, "the configured model stands");
    // Every editor turn is a CODING turn, so the project's Evermind is the default only
    // while it clears the coding-quality gate (≥90% of the frontier baseline on the
    // coding eval, for the current head). The gateway enforces the same gate when it
    // expands the pin; checking here keeps the chat from advertising a model it won't get.
    // The pin (`project_evermind:<projectId>`, the shared ref grammar's spelling) expands to the
    // project's CURRENT head at call time, so each completion follows its latest learned version.
    if (head?.inferenceEnabled && head.seeded && head.codingGate?.qualified === true) {
      return { model: `${PROJECT_EVERMIND_PREFIX}${project.id}` };
    }
  }
  // The operator's role pins (ROLE_MODELS / ROLE_MODEL_DEFAULT) are no longer a model
  // pinned to the WHOLE run: they are the run's stage models ({@link resolveStageModels}),
  // so planning, coding and review each ask for their own. A soft pin (the configured
  // default) is not a routing choice: no `routingMode`.
  const model = await entitled(secrets, defaultModel());
  return model ? { model } : {};
}

/** `builderforce.models.*` and `builderforce.pipeline.quickModel`, as written. */
function stageModelSettings(): Parameters<typeof stageModels>[0] {
  const config = vscode.workspace.getConfiguration("builderforce");
  return {
    plan: config.get<string>("models.plan"),
    code: config.get<string>("models.code"),
    review: config.get<string>("models.review"),
    subagent: config.get<string>("models.subagent"),
    quick: config.get<string>("pipeline.quickModel"),
    policy: config.get<ModelPolicy>("models.policy"),
  };
}

/**
 * The run's stage models: the editor's settings over the operator's role pins — the
 * coding stage is the coding-role pin (`NATIVE_RUN_ROLE`) — each dropped when the
 * tenant's plan cannot use it (see {@link entitled}).
 */
export async function resolveStageModels(secrets: vscode.SecretStorage): Promise<StageModels> {
  const resolved = stageModels(stageModelSettings(), {
    plan: roleModelPin("plan"),
    code: roleModelPin(NATIVE_RUN_ROLE),
    review: reviewModelPin(),
    // Never the operator's catch-all default: it would shadow every per-role child pin.
    subagent: explicitRoleModelPin("subagent"),
    quick: explicitRoleModelPin("quick"),
  });
  // Entitlement FIRST: a pin the plan cannot use is dropped before routing, so it never blocks
  // the stage's tenant model, and the route span names the model that actually runs.
  const out: StageModels = {};
  for (const stage of Object.keys(resolved) as Array<keyof StageModels>) {
    const model = await entitled(secrets, resolved[stage]);
    if (model) out[stage] = model;
  }
  // A stage nothing (entitled) named runs on the tenant's own model for that role, when one is
  // routable (opted in AND promoted — the shared predicate) and already downloaded: setup never
  // downloads (a model not here yet is offered once per session). Every decision with a ready
  // tenant candidate records `own_model.route`. A tenant model is served on this machine, so it
  // owes the gateway's plan nothing.
  for (const stage of TENANT_ROUTED_STAGES) {
    const chosen = decideTenantStageModel(stage, out[stage]);
    if (chosen) out[stage] = chosen;
  }
  return out;
}

/** The stages whose name IS a model role (`ModelRole`): the ones a tenant model can be opted into. */
const TENANT_ROUTED_STAGES = ["plan", "code", "review"] as const satisfies ReadonlyArray<keyof StageModels>;

/**
 * Drop a pin the tenant's plan can't actually use, falling back to gateway
 * auto-select.
 *
 * A pin outlives the entitlement that justified it: a hand-edited
 * `builderforce.defaultModel`, a pick made while on Pro, or a trial that lapsed.
 * The gateway then refuses EVERY turn with a 402 ("Premium models … require a
 * validated card on file") — a chat that is simply broken, naming a model the
 * user never knowingly selected. Falling back to auto keeps a free-plan user on
 * the free BuilderForce models (which their allowance covers) instead.
 *
 * Best-effort: if entitlements can't be read (offline, signed out) the pin is
 * honoured unchanged, so this can never take away a model that does work.
 */
async function entitled(
  secrets: vscode.SecretStorage,
  model: string | undefined,
): Promise<string | undefined> {
  if (!model) return undefined;
  // An on-device model is not in the tenant's catalog and never will be: it is served by
  // a runtime on this machine, bills nothing, and needs no plan. Entitlement is a
  // statement about what the GATEWAY will serve, so applying it here would drop a
  // perfectly good local pin the moment the user signed in — the exact failure this
  // function exists to prevent, inverted.
  if (clientPinOf(model)) return model;
  // Known unreachable: the catalog cannot answer, and the pin is honoured as it would be on a failed read.
  if (platformHealth.state() === "unreachable") return model;
  // `getModels` answers from the last-known list when the platform is unreachable; with none, the pick
  // stands as configured. Either way the run starts within `START_READ_BUDGET_MS`, and a failure is logged.
  const choices = await getModels(secrets, false, START_READ_BUDGET_MS).catch((error: unknown) => {
    if (error instanceof Error && error.message === NOT_SIGNED_IN) return undefined;
    hostLog(`[offline] model entitlement unreadable (${readFailureKind(error)}: ${messageOf(error)}); using the configured model ${model}.`);
    return undefined;
  });
  if (!choices) return model;
  return isModelAllowed(choices, model) ? model : undefined;
}
