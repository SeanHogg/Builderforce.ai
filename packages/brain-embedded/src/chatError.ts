/**
 * Chat request errors, and the ONE classifier that decides what a user can DO
 * about one.
 *
 * The gateway already answers a blocked request with a fully structured body —
 * `{ error, code, reason, unlock, requiredPlan, feature }` (see the API's
 * `premiumModelGateBody`). That structure used to be thrown away at the fetch
 * boundary, leaving the UI with a bare sentence like "…require a validated card
 * on file. Add and validate a card in Settings ▸ Billing to unlock." — prose
 * telling the user to go somewhere the surface never offered to take them.
 *
 * {@link BrainRequestError} preserves the fields, and {@link chatErrorAction} is
 * the single place that turns any thrown error into an actionable verdict. Both
 * the run store (which records the verdict on the run cell) and the banner UI
 * (which renders the button) read it, so the message and its call-to-action can
 * never disagree — and no consumer re-implements a regex over error prose.
 */

import type { PlatformCapability, PlatformPolicySnapshot } from '@builderforce/local-first';
import { MODEL_ARCHITECTURE_UNSUPPORTED } from '@builderforce/model-artifact';
import { LOCAL_MODEL_CATALOG, localRefOfBfiModel } from '@seanhogg/builderforce-local-inference';

/** What the user can do about a failed turn. `null` ⇒ nothing but dismiss. */
export type ChatErrorActionKind =
  /** Session expired/invalid — re-exchange the token in place. */
  | 'auth'
  /** Plan doesn't include the capability — send them to pricing. */
  | 'upgrade'
  /** Plan is fine, but billing needs a validated card — send them to billing. */
  | 'validate_card'
  /** No model can serve the turn: signed out and nothing local fits — sign in or start one. */
  | 'sign_in'
  /**
   * The person may not (or chose not to) reach the gateway — Local only, or signed in
   * with the cloud route unavailable — and nothing on this device can take the turn.
   * Never a sign-in prompt: offer "Switch to Hybrid" / "Download a local model".
   */
  | 'no_local_model'
  /**
   * The person runs Specific model and picked none — Specific promises the pick and
   * nothing else, so the turn is refused rather than quietly run as Hybrid. Offer
   * "Pick a model" (the composer's Model tab).
   */
  | 'no_specific_model'
  /**
   * The model the person picked can only chat (catalog `tools: false`) and the turn needs tools. Retrying the same
   * pin cannot help, so it is its own verdict, never "the provider failed". Offer "Pick a model".
   */
  | 'model_lacks_tools'
  /**
   * This device's engine failed the turn — it crashed, went away mid-answer, or keeps
   * crashing on this model ({@link ChatErrorAction.engineCode} says which). Never a
   * sign-in or upgrade prompt: the banner names the failure in the person's language and,
   * for a model that keeps crashing, offers "Pick a model" and "Manage on-device models".
   */
  | 'local_engine_failed'
  /**
   * The person's own platform policy refused a request the turn needed — a
   * `PlatformAccessDenied` (`platform_<capability>_disabled`) or a durable outbox's
   * `platform_send_disabled`. {@link ChatErrorAction.capability} names what was refused
   * and {@link ChatErrorAction.setting} the switch that governs it, so the banner names
   * the mode / switch and how to change it — never the raw code.
   */
  | 'platform_refused'
  /**
   * A continuation (direction a run never read, made the chat's next turn) waited too long on the host or the
   * attachments and gave up. The words are KEPT (saved or waiting) and are read with the next message; the
   * banner says so in the person's language - the person does not send them again.
   */
  | 'continuation_timed_out'
  /**
   * The model the person SELECTED is not answering - it stayed silent or its connection broke
   * ({@link ChatErrorAction.model} names it). The pin is respected, never swapped silently: the banner
   * says so and offers "Choose model" (the composer's model menu).
   */
  | 'model_unresponsive'
  /**
   * PRD 51 D3: the model the person chose failed and failover is OFF (their "Auto-select another model on failover"
   * is off, or no list is set), so no other model answered. The banner says so and offers the model menu, where the
   * failover control lives. Raised by the gateway (`code: FAILOVER_DISABLED`) and by the client transport's own refusal.
   */
  | 'failover_off'
  /**
   * A provider the person's OWN account backs (Kimi Code, called directly from this machine) refused the credential
   * ({@link ChatErrorAction.provider}, named for the person by {@link ChatErrorAction.label}). That is NOT a
   * BuilderForce session problem - re-exchanging the BuilderForce token would fix nothing - so it is checked before
   * the generic 401 and offers "Sign in to {label}" (the editor's provider connect), or Settings on the web.
   */
  | 'provider_sign_in'
  /**
   * A tenant adapter (a fine-tuned LoRA) is here but the BASE model it was trained on is not on this device
   * (`adapter_base_missing: <base ref>`). {@link ChatErrorAction.model} is that base ref; offer "Download {model}".
   */
  | 'adapter_base_missing'
  /**
   * The picked on-device model's weights are not downloaded (`model_not_downloaded[: <ref>]`).
   * {@link ChatErrorAction.model} is the ref when the failure named one; offer "Download {model}", or the host's
   * local-model place when it did not.
   */
  | 'model_not_downloaded';

/** The `code` a transport gives a hosted runtime's credential refusal (see `localTransport`'s `mapError`). */
export const PROVIDER_AUTH_REQUIRED = 'provider_auth_required';

/** The `code` the gateway stamps on a `byo_pool` failure it was told not to rotate (`reason: auto_select_off`). */
export const FAILOVER_DISABLED = 'FAILOVER_DISABLED';

/**
 * Mark the failure a pick-first transport re-throws because the failover policy is `none`, so it reads the
 * same as the gateway's own `FAILOVER_DISABLED` refusal ({@link chatErrorAction} -> `failover_off`). The error
 * keeps its class: only a flag is added.
 */
export function markFailoverDisabled<T>(err: T): T {
  if (err && typeof err === 'object') (err as { failoverDisabled?: true }).failoverDisabled = true;
  return err;
}

/** The code a bounded continuation step rejects with (`runStore/deadline.ts`) - never shown raw. */
export const CONTINUATION_TIMED_OUT = 'continuation_timed_out';

/** What a `platform_refused` verdict names: a policy capability, or `send` (an outbox's
 *  administrative gate — the mode does not reach the platform). */
export type PlatformRefusedCapability = PlatformCapability | 'send';

/**
 * The ONE sentinel a transport throws when no model can serve a turn: signed out and
 * nothing runs on this device. Hosts never match it themselves — {@link chatErrorAction}
 * turns it into the `sign_in` verdict the shared banner acts on.
 */
export const NOT_SIGNED_IN = 'not_signed_in';

/**
 * The sentinel a transport throws when nothing ON THIS DEVICE can serve a turn and the
 * gateway is not an option for a reason sign-in would not fix: the person runs Local
 * only, or is signed in and the cloud route is unavailable. {@link chatErrorAction}
 * turns it into the `no_local_model` verdict.
 */
export const NO_LOCAL_MODEL = 'no_local_model';

/**
 * The sentinel a transport throws when the person runs Specific model with no model
 * picked (`createHostModelStream`). {@link chatErrorAction} turns it into the
 * `no_specific_model` verdict.
 */
export const NO_SPECIFIC_MODEL = 'no_specific_model';

/** The code a device engine refuses a tool-bearing request with when the pinned model cannot call tools
 *  (catalog `tools: false`). {@link chatErrorAction} turns it into the `model_lacks_tools` verdict. */
export const TOOLS_UNSUPPORTED = 'tools_unsupported';

/**
 * The page-engine failure codes the banner names (brain-embedded `pageEngines/`): the
 * engine crashed (a wasm trap — it restarts on the next send), the engine serving the
 * model went away or went silent mid-answer, and the circuit breaker refusing a model
 * that trapped twice within ten minutes on this device; a model that needs the GPU after
 * the GPU went away; a model file with a weight type no backend here runs; and a model of a
 * family no local engine loads (the API's 422 and the editor's refusal carry that code too);
 * the turn whose own GPU went away or never opened (the next one runs without it, or says
 * `gpu_lost`); a model that needs more memory, or a larger buffer, than the GPU gives; and a
 * model whose own chat template refuses the conversation.
 */
export const LOCAL_ENGINE_FAILURE_CODES = [
  'bfi_engine_crashed', 'page_engine_detached', 'model_keeps_crashing', 'gpu_lost', 'bfi_unsupported_type', MODEL_ARCHITECTURE_UNSUPPORTED,
  'webgpu_unavailable', 'gpu_out_of_memory', 'gpu_buffer_limit', 'prompt_refused',
] as const;
export type LocalEngineFailureCode = (typeof LOCAL_ENGINE_FAILURE_CODES)[number];

/** A bare `webgpu_unavailable` is a fit's reason (this device has no GPU), not an engine that stopped: only `<code>: <detail>` is. */
const LOCAL_ENGINE_CODE_RE = new RegExp(`\\b(${LOCAL_ENGINE_FAILURE_CODES.join('|').replace('webgpu_unavailable', '$&(?=:)')})\\b`);

/** The page-engine failure `code` names, or the one a message carries as a word. */
function localEngineCode(code: string | undefined, message: string): LocalEngineFailureCode | undefined {
  if (code && (LOCAL_ENGINE_FAILURE_CODES as readonly string[]).includes(code)) return code as LocalEngineFailureCode;
  return LOCAL_ENGINE_CODE_RE.exec(message)?.[1] as LocalEngineFailureCode | undefined;
}

/** `adapter_base_missing: <base ref>` — the one place the tenant adapter's missing-base message is read. */
const ADAPTER_BASE_MISSING_RE = /\badapter_base_missing:\s*([^\s"'`,;)]+)/;
/** `model_not_downloaded` with the ref the store appended (`model_not_downloaded: <ref>`), when it did. */
const MODEL_NOT_DOWNLOADED_RE = /\bmodel_not_downloaded\b(?::\s*([^\s"'`,;)]+))?/;

/** The base ref a missing-adapter-base failure names, or undefined when it is not that failure. */
export function parseAdapterBaseMissing(message: string): string | undefined {
  return ADAPTER_BASE_MISSING_RE.exec(message)?.[1];
}

/** `{ model }` (ref when named) for a not-downloaded failure; null when it is not that failure. */
export function parseModelNotDownloaded(code: string | undefined, message: string): { model?: string } | null {
  const match = MODEL_NOT_DOWNLOADED_RE.exec(message);
  if (!match && code !== 'model_not_downloaded') return null;
  return match?.[1] ? { model: match[1] } : {};
}

/**
 * The name an `adapter_base_missing` verdict says the missing base by — THE one reading for every surface
 * (brain-ui's banner, the VS Code chat participant): the downloadable ref ({@link ChatErrorAction.model}) when a
 * host download can fetch it, else the base exactly as the refusal named it ({@link ChatErrorAction.label}).
 */
export function adapterBaseName(action: Pick<ChatErrorAction, 'model' | 'label'>): string {
  return action.model ?? action.label ?? '';
}

export interface ChatErrorAction {
  kind: ChatErrorActionKind;
  /**
   * For `model_unresponsive`: the model (ref) that is not answering. For `adapter_base_missing` / `model_not_downloaded`:
   * the local ref to download — for a missing base, only when a host download can fetch it ({@link localRefOfBfiModel}).
   */
  model?: string;
  /** For `provider_sign_in`: the account provider to reconnect (registry `accountProvider`, e.g. `kimi`). */
  provider?: string;
  /**
   * For `provider_sign_in`: the runtime's display name (e.g. `Kimi Code`). For `adapter_base_missing` with no
   * downloadable {@link model}: the base exactly as the refusal named it, to say which base is missing (no download).
   */
  label?: string;
  /** For `local_engine_failed`: which engine failure it was. */
  engineCode?: LocalEngineFailureCode;
  /** For `platform_refused`: what the policy refused. */
  capability?: PlatformRefusedCapability;
  /**
   * For `platform_refused`: the policy switch that governs it (`builderforce.platform.<setting>`
   * in the editor, the same field on the web and in Rovr), or `inferenceMode` when only
   * leaving Local only opens it (the gateway, connected features, or `send`).
   */
  setting?: keyof PlatformPolicySnapshot | 'inferenceMode';
  /** Plan that WOULD satisfy the request ('pro'), when the server named one. */
  requiredPlan?: string;
  /** Entitlement key that was refused ('premiumModels'), when the server named one. */
  feature?: string;
}

/**
 * An HTTP failure from the gateway, carrying whatever structured entitlement
 * fields the body supplied. `message` stays the human sentence, so anything that
 * only renders text is unaffected.
 */
export class BrainRequestError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly reason?: string;
  readonly unlock?: string;
  readonly requiredPlan?: string;
  readonly feature?: string;
  /** Set with `code: provider_auth_required`: the account provider whose credential was refused. */
  readonly provider?: string;
  /** Set with `provider`: that runtime's display name. */
  readonly providerLabel?: string;

  constructor(
    message: string,
    init: {
      status: number;
      code?: string;
      reason?: string;
      unlock?: string;
      requiredPlan?: string;
      feature?: string;
      provider?: string;
      providerLabel?: string;
    },
  ) {
    super(message);
    this.name = 'BrainRequestError';
    this.provider = init.provider;
    this.providerLabel = init.providerLabel;
    this.status = init.status;
    this.code = init.code;
    this.reason = init.reason;
    this.unlock = init.unlock;
    this.requiredPlan = init.requiredPlan;
    this.feature = init.feature;
  }
}

/** Read a field only when the body actually carried it as a string. */
function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/**
 * Build a {@link BrainRequestError} from a gateway error body, keeping every
 * entitlement field the server sent.
 */
export function brainRequestError(status: number, body: unknown, statusText?: string): BrainRequestError {
  const b = (body ?? {}) as Record<string, unknown>;
  // The OpenAI-shaped body (`{ error: { code, message } }`) — what a page engine's
  // refusal and most upstreams send — as well as the gateway's flat one.
  const nested = b.error && typeof b.error === 'object' ? (b.error as Record<string, unknown>) : undefined;
  const message =
    str(b.error) || str(nested?.message) || str(b.message) || statusText || `Request failed (${status})`;
  return new BrainRequestError(message, {
    status,
    code: str(b.code) ?? str(nested?.code),
    reason: str(b.reason),
    unlock: str(b.unlock),
    requiredPlan: str(b.requiredPlan),
    feature: str(b.feature),
  });
}

const PLATFORM_CODE_RE = /\bplatform_(synchronize|gateway_inference|connected_feature|authenticate|model_download|direct_provider|external_mcp|git_remote|send)_disabled\b/;

/** The snapshot field each capability's switch is — `inferenceMode` where the mode decides. */
const PLATFORM_SETTING: Readonly<Record<PlatformRefusedCapability, keyof PlatformPolicySnapshot | 'inferenceMode'>> = {
  synchronize: 'synchronize',
  'gateway-inference': 'inferenceMode',
  'connected-feature': 'inferenceMode',
  authenticate: 'inferenceMode',
  'model-download': 'modelDownloads',
  'direct-provider': 'directProviders',
  'external-mcp': 'externalMcp',
  'git-remote': 'gitRemotes',
  send: 'inferenceMode',
};

/** The refused capability a policy refusal carries (its `capability` field, else its code). */
function platformRefusal(err: unknown, message: string): PlatformRefusedCapability | null {
  const fields = err && typeof err === 'object' ? (err as { capability?: unknown; code?: unknown }) : {};
  if (typeof fields.capability === 'string' && fields.capability in PLATFORM_SETTING && fields.code === 'PLATFORM_ACCESS_DENIED') {
    return fields.capability as PlatformRefusedCapability;
  }
  if (fields.code === 'PLATFORM_SEND_DISABLED') return 'send';
  const match = PLATFORM_CODE_RE.exec(message)?.[1];
  return match ? (match.replaceAll('_', '-') as PlatformRefusedCapability) : null;
}

/**
 * Prose fallbacks, for an older gateway (or a non-JSON edge/proxy error) that
 * carries no structured fields. Deliberately narrow: a wrong guess here would
 * offer an upgrade button for an unrelated failure.
 */
const AUTH_PROSE = /invalid or expired token|unauthor/i;
const CARD_PROSE = /validated card|add a card|card on file/i;
const UPGRADE_PROSE = /requires? a paid plan|upgrade to (pro|teams)|plan (token )?limit|not included in your plan/i;

/**
 * Classify any thrown value into the action the user can take. Structured fields
 * win; prose is only consulted when the server gave us nothing to go on.
 */
export function chatErrorAction(err: unknown): ChatErrorAction | null {
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : '';

  if ((err as { failoverDisabled?: unknown } | null)?.failoverDisabled === true) return { kind: 'failover_off' };

  if (err instanceof BrainRequestError) {
    if (err.code === FAILOVER_DISABLED) return { kind: 'failover_off' };
    const base ={ requiredPlan: err.requiredPlan, feature: err.feature };
    if (err.code === PROVIDER_AUTH_REQUIRED && err.provider) {
      return { kind: 'provider_sign_in', provider: err.provider, label: err.providerLabel ?? err.provider };
    }
    if (err.code === TOOLS_UNSUPPORTED) return { kind: 'model_lacks_tools' };
    if (err.status === 401) return { kind: 'auth', ...base };
    if (err.unlock === 'validate_card' || err.reason === 'card_required') {
      return { kind: 'validate_card', ...base };
    }
    if (err.unlock === 'upgrade' || err.reason === 'plan_required' || err.status === 402) {
      return { kind: 'upgrade', ...base };
    }
  }

  if (!message) return null;
  if (message === NOT_SIGNED_IN) return { kind: 'sign_in' };
  if (message === NO_LOCAL_MODEL) return { kind: 'no_local_model' };
  if (message === NO_SPECIFIC_MODEL) return { kind: 'no_specific_model' };
  if (message === TOOLS_UNSUPPORTED) return { kind: 'model_lacks_tools' };
  if (message === CONTINUATION_TIMED_OUT) return { kind: 'continuation_timed_out' };
  const baseRef = parseAdapterBaseMissing(message);
  if (baseRef) {
    // bfi names the base `tenant/<id>` or a hub repo id; this host's own refusal names a local ref. Download is
    // offered only for a ref this host's download can fetch.
    const model = localRefOfBfiModel(baseRef, LOCAL_MODEL_CATALOG);
    return model ? { kind: 'adapter_base_missing', model } : { kind: 'adapter_base_missing', label: baseRef };
  }
  const notDownloaded = parseModelNotDownloaded(err instanceof BrainRequestError ? err.code : undefined, message);
  if (notDownloaded) {
    // The page engine's bare refusal names no ref; the thrown error may still carry the pinned model.
    const carried = (err as { model?: unknown } | null)?.model;
    const model = notDownloaded.model ?? (typeof carried === 'string' && carried ? carried : undefined);
    return { kind: 'model_not_downloaded', ...(model ? { model } : {}) };
  }
  const engineCode = localEngineCode(err instanceof BrainRequestError ? err.code : undefined, message);
  if (engineCode) return { kind: 'local_engine_failed', engineCode };
  const refused = platformRefusal(err, message);
  if (refused) return { kind: 'platform_refused', capability: refused, setting: PLATFORM_SETTING[refused] };
  if (AUTH_PROSE.test(message)) return { kind: 'auth' };
  if (CARD_PROSE.test(message)) return { kind: 'validate_card' };
  if (UPGRADE_PROSE.test(message)) return { kind: 'upgrade' };
  // By name, not `instanceof`: the stream error classes live in a module that imports this one. A repetition
  // loop is a different failure (the model answered, uselessly) and keeps its own handling.
  const name = err instanceof Error ? err.name : '';
  const model = (err as { model?: unknown }).model;
  // Only a model the person PICKED: an unpinned turn is re-routed by the run policy, and an in-band provider error keeps its own message.
  const pinned = (err as { pinned?: unknown }).pinned === true;
  if ((name === 'StreamInterruptedError' || name === 'TransportError') && pinned && typeof model === 'string' && model) {
    return { kind: 'model_unresponsive', model };
  }
  return null;
}
