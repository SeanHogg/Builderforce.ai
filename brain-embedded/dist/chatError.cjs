"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/chatError.ts
var chatError_exports = {};
__export(chatError_exports, {
  BrainRequestError: () => BrainRequestError,
  CONTINUATION_TIMED_OUT: () => CONTINUATION_TIMED_OUT,
  FAILOVER_DISABLED: () => FAILOVER_DISABLED,
  LOCAL_ENGINE_FAILURE_CODES: () => LOCAL_ENGINE_FAILURE_CODES,
  NOT_SIGNED_IN: () => NOT_SIGNED_IN,
  NO_LOCAL_MODEL: () => NO_LOCAL_MODEL,
  NO_SPECIFIC_MODEL: () => NO_SPECIFIC_MODEL,
  PROVIDER_AUTH_REQUIRED: () => PROVIDER_AUTH_REQUIRED,
  TOOLS_UNSUPPORTED: () => TOOLS_UNSUPPORTED,
  brainRequestError: () => brainRequestError,
  chatErrorAction: () => chatErrorAction,
  markFailoverDisabled: () => markFailoverDisabled
});
module.exports = __toCommonJS(chatError_exports);
var PROVIDER_AUTH_REQUIRED = "provider_auth_required";
var FAILOVER_DISABLED = "FAILOVER_DISABLED";
function markFailoverDisabled(err) {
  if (err && typeof err === "object") err.failoverDisabled = true;
  return err;
}
var CONTINUATION_TIMED_OUT = "continuation_timed_out";
var NOT_SIGNED_IN = "not_signed_in";
var NO_LOCAL_MODEL = "no_local_model";
var NO_SPECIFIC_MODEL = "no_specific_model";
var TOOLS_UNSUPPORTED = "tools_unsupported";
var LOCAL_ENGINE_FAILURE_CODES = ["bfi_engine_crashed", "page_engine_detached", "model_keeps_crashing"];
var LOCAL_ENGINE_CODE_RE = new RegExp(`\\b(${LOCAL_ENGINE_FAILURE_CODES.join("|")})\\b`);
function localEngineCode(code, message) {
  if (code && LOCAL_ENGINE_FAILURE_CODES.includes(code)) return code;
  return LOCAL_ENGINE_CODE_RE.exec(message)?.[1];
}
var BrainRequestError = class extends Error {
  status;
  code;
  reason;
  unlock;
  requiredPlan;
  feature;
  /** Set with `code: provider_auth_required`: the account provider whose credential was refused. */
  provider;
  /** Set with `provider`: that runtime's display name. */
  providerLabel;
  constructor(message, init) {
    super(message);
    this.name = "BrainRequestError";
    this.provider = init.provider;
    this.providerLabel = init.providerLabel;
    this.status = init.status;
    this.code = init.code;
    this.reason = init.reason;
    this.unlock = init.unlock;
    this.requiredPlan = init.requiredPlan;
    this.feature = init.feature;
  }
};
function str(v) {
  return typeof v === "string" && v.length > 0 ? v : void 0;
}
function brainRequestError(status, body, statusText) {
  const b = body ?? {};
  const nested = b.error && typeof b.error === "object" ? b.error : void 0;
  const message = str(b.error) || str(nested?.message) || str(b.message) || statusText || `Request failed (${status})`;
  return new BrainRequestError(message, {
    status,
    code: str(b.code) ?? str(nested?.code),
    reason: str(b.reason),
    unlock: str(b.unlock),
    requiredPlan: str(b.requiredPlan),
    feature: str(b.feature)
  });
}
var PLATFORM_CODE_RE = /\bplatform_(synchronize|gateway_inference|connected_feature|authenticate|model_download|direct_provider|external_mcp|git_remote|send)_disabled\b/;
var PLATFORM_SETTING = {
  synchronize: "synchronize",
  "gateway-inference": "inferenceMode",
  "connected-feature": "inferenceMode",
  authenticate: "inferenceMode",
  "model-download": "modelDownloads",
  "direct-provider": "directProviders",
  "external-mcp": "externalMcp",
  "git-remote": "gitRemotes",
  send: "inferenceMode"
};
function platformRefusal(err, message) {
  const fields = err && typeof err === "object" ? err : {};
  if (typeof fields.capability === "string" && fields.capability in PLATFORM_SETTING && fields.code === "PLATFORM_ACCESS_DENIED") {
    return fields.capability;
  }
  if (fields.code === "PLATFORM_SEND_DISABLED") return "send";
  const match = PLATFORM_CODE_RE.exec(message)?.[1];
  return match ? match.replaceAll("_", "-") : null;
}
var AUTH_PROSE = /invalid or expired token|unauthor/i;
var CARD_PROSE = /validated card|add a card|card on file/i;
var UPGRADE_PROSE = /requires? a paid plan|upgrade to (pro|teams)|plan (token )?limit|not included in your plan/i;
function chatErrorAction(err) {
  const message = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (err?.failoverDisabled === true) return { kind: "failover_off" };
  if (err instanceof BrainRequestError) {
    if (err.code === FAILOVER_DISABLED) return { kind: "failover_off" };
    const base = { requiredPlan: err.requiredPlan, feature: err.feature };
    if (err.code === PROVIDER_AUTH_REQUIRED && err.provider) {
      return { kind: "provider_sign_in", provider: err.provider, label: err.providerLabel ?? err.provider };
    }
    if (err.code === TOOLS_UNSUPPORTED) return { kind: "model_lacks_tools" };
    if (err.status === 401) return { kind: "auth", ...base };
    if (err.unlock === "validate_card" || err.reason === "card_required") {
      return { kind: "validate_card", ...base };
    }
    if (err.unlock === "upgrade" || err.reason === "plan_required" || err.status === 402) {
      return { kind: "upgrade", ...base };
    }
  }
  if (!message) return null;
  if (message === NOT_SIGNED_IN) return { kind: "sign_in" };
  if (message === NO_LOCAL_MODEL) return { kind: "no_local_model" };
  if (message === NO_SPECIFIC_MODEL) return { kind: "no_specific_model" };
  if (message === TOOLS_UNSUPPORTED) return { kind: "model_lacks_tools" };
  if (message === CONTINUATION_TIMED_OUT) return { kind: "continuation_timed_out" };
  const engineCode = localEngineCode(err instanceof BrainRequestError ? err.code : void 0, message);
  if (engineCode) return { kind: "local_engine_failed", engineCode };
  const refused = platformRefusal(err, message);
  if (refused) return { kind: "platform_refused", capability: refused, setting: PLATFORM_SETTING[refused] };
  if (AUTH_PROSE.test(message)) return { kind: "auth" };
  if (CARD_PROSE.test(message)) return { kind: "validate_card" };
  if (UPGRADE_PROSE.test(message)) return { kind: "upgrade" };
  const name = err instanceof Error ? err.name : "";
  const model = err.model;
  const pinned = err.pinned === true;
  if ((name === "StreamInterruptedError" || name === "TransportError") && pinned && typeof model === "string" && model) {
    return { kind: "model_unresponsive", model };
  }
  return null;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  BrainRequestError,
  CONTINUATION_TIMED_OUT,
  FAILOVER_DISABLED,
  LOCAL_ENGINE_FAILURE_CODES,
  NOT_SIGNED_IN,
  NO_LOCAL_MODEL,
  NO_SPECIFIC_MODEL,
  PROVIDER_AUTH_REQUIRED,
  TOOLS_UNSUPPORTED,
  brainRequestError,
  chatErrorAction,
  markFailoverDisabled
});
//# sourceMappingURL=chatError.cjs.map