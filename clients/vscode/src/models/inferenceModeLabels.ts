/**
 * THE editor's copy for where models run — ONE definition for every surface: the
 * webview's first-run question (after it, a model pick in the `/` menu's Agents tab moves the mode) and the chat
 * banner's `no_local_model` / `no_specific_model` remedies (merged into the panel's label
 * bundle under `app.<field>`, the keys the webview reads back through `promptMenuLabels`
 * / `chatErrorLabels`), and the native Command Palette QuickPick (`noLocalModelPrompt.ts`
 * reads {@link inferenceModeCopy}). Its own module so the panel does not grow.
 *
 * Typed as brain-ui's `InferenceModeLabels`, so a field the shared control gains is a
 * compile error here rather than a silently English row. Type-only import: the extension
 * host never bundles brain-ui's React.
 */
import * as vscode from "vscode";
import type { InferenceMode } from "@builderforce/local-first";
import type { InferenceModeLabels } from "@seanhogg/builderforce-brain-ui";

function modeCopy(): InferenceModeLabels {
  const t = vscode.l10n.t;
  return {
    inferenceModeHybrid: t("Hybrid"),
    inferenceModeHybridHint: t("This device first, then BuilderForce cloud when it needs to"),
    inferenceModeLocalOnly: t("Local only"),
    inferenceModeLocalOnlyHint: t("Only models on this device — nothing is sent to the cloud"),
    inferenceModeSpecific: t("Specific model"),
    inferenceModeSpecificHint: t("The model you pick always runs — cloud, your connected accounts or one local model"),
    inferenceModeRecommended: t("Recommended"),
    inferenceModeAskTitle: t("How should BuilderForce run models?"),
    inferenceModeAskBody: t("You can change this any time by choosing a model in the / menu, under Agents."),
  };
}

/** A mode's name and one-line description — the QuickPick reads the same strings as the control. */
export function inferenceModeCopy(mode: InferenceMode): { name: string; hint: string } {
  const copy = modeCopy();
  switch (mode) {
    case "hybrid":
      return { name: copy.inferenceModeHybrid, hint: copy.inferenceModeHybridHint };
    case "local-only":
      return { name: copy.inferenceModeLocalOnly, hint: copy.inferenceModeLocalOnlyHint };
    case "specific":
      return { name: copy.inferenceModeSpecific, hint: copy.inferenceModeSpecificHint };
  }
}

export function inferenceModeLabels(): Record<string, string> {
  const t = vscode.l10n.t;
  const copy = modeCopy();
  return {
    ...Object.fromEntries((Object.keys(copy) as Array<keyof InferenceModeLabels>).map((field) => [`app.${field}`, copy[field]])),
    "app.noLocalModel": t("No model on this device can answer. Switch to Hybrid, or download a local model."),
    "app.switchToHybrid": t("Switch to Hybrid"),
    "app.downloadLocalModel": t("Download a local model"),
    "app.noSpecificModel": t("Specific model is on, but no model is picked. Pick one, or switch to Hybrid."),
    "app.modelLacksTools": t("The model you picked can only chat — it can't use the tools that change your session or app. Pick a model marked Tools, or switch to Hybrid."),
    "app.pickModel": t("Pick a model"),
    // The on-device engine failures (`local_engine_failed`): crashed, went away mid-answer,
    // or keeps crashing on one model — the last offers "Pick a model" + "Manage on-device models".
    "app.engineCrashed": t("The on-device model crashed. Send again to restart it."),
    "app.engineDetached": t("The on-device model stopped before it finished. Send again to retry."),
    "app.modelKeepsCrashing": t("This model keeps crashing on this device. Remove it, or try another model."),
    "app.gpuLost": t("The GPU stopped working, and this model can't run without it. Restart the editor to use the GPU again, or pick another model."),
    "app.modelFormatUnsupported": t("This model file uses a number format that can't run on this device. Pick another model."),
    "app.promptRefused": t("This model can't accept this conversation. Start a new chat, or pick another model."),
    "app.gpuMemoryShort": t("The GPU doesn't have enough free memory for this model right now. Close other apps that use the GPU and try again in a few minutes, or pick another model."),
    "app.conversationTooLong": t("This conversation is too long for this model. Start a new chat, or pick a model with a larger context."),
    "app.modelLoadFailed": t("This model couldn't be loaded on this device. Remove it and download it again, or pick another model."),
    "app.engineFailed": t("This model couldn't answer on this device. Send again, or pick another model."),
    // One of the model list's `app.localReason*` sentences, and what to do next.
    "app.modelCannotRunHere": t("{reason} Pick another model."),
    "app.manageLocalModels": t("Manage on-device models"),
    // A missing adapter base / undownloaded model (`adapter_base_missing`, `model_not_downloaded`): `{0}` is handed back as brain-ui's `{model}` token.
    "app.adapterBaseMissing": t("The base model {0} this adapter was trained on is not on this device yet. Download it to continue.", "{model}"),
    // A base no download here can fetch: the web's sentence, also the native chat's (`downloadModelAction.ts`).
    "app.adapterBaseMissingNoDownload": t("The base model {0} this adapter was trained on is not on this device, and it cannot be downloaded here. Install it, then try again.", "{model}"),
    "app.modelNotDownloaded": t("{0} is not downloaded on this device yet. Download it to continue.", "{model}"),
    "app.modelNotDownloadedUnnamed": t("This model is not downloaded on this device yet. Download it to continue."),
    "app.downloadModel": t("Download {0}", "{model}"),
    // The selected model stopped answering (`model_unresponsive`): `{0}` is handed back as brain-ui's `{model}` token.
    "app.modelUnresponsive": t("{0} isn't responding. Choose another model to continue.", "{model}"),
    "app.chooseAnotherModel": t("Choose model"),
    // The chosen model failed and failover is off (`failover_off`, PRD 51 D3): the sentence, and the button to the failover control.
    "app.failoverOff": t("Your model failed and failover is off, so no other model answered. Turn on auto-select failover, or choose another model."),
    "app.failoverSettings": t("Failover settings"),
    // A provider on the person's own account (Kimi Code) refused the credential (`provider_sign_in`): `{0}` is handed back as brain-ui's `{label}` token.
    "app.providerSignIn": t("{0} needs you to sign in again.", "{label}"),
    "app.signInToProvider": t("Sign in to {0}", "{label}"),
    // A continuation (words typed while a run ended) waited too long on the host (`continuation_timed_out`).
    "app.continuationTimedOut": t("That took too long. Your message is kept and will be read with your next message."),
    "app.providerUnavailable": t("Brain couldn’t get a response. Please try again in a moment."),
    "app.providerDetails": t("Technical details"),
    // A refusal by the person's own platform policy (`platform_refused`): the mode, the
    // sync switch, or another `builderforce.platform.*` switch — never the raw code.
    "app.platformRefusedMode": t("Local only keeps this run on this device, so it could not reach BuilderForce. Pick a model in the / menu under Agents to let it."),
    "app.platformRefusedSync": t("Account sync is off, so this could not be saved to your account. Turn on builderforce.platform.synchronize in Settings, or keep working locally."),
    "app.platformRefusedSetting": t("One of your builderforce.platform.* settings turned off what this run needed. Change it in Settings, or pick another model in the / menu."),
    // The webview's Hybrid fallback notice — the participant's catalog string, its `{0}`
    // handed back as brain-ui's `{model}` token so one translation serves both surfaces.
    "app.modelFallback": t("Your pick {0} failed; answered with Auto.", "{model}"),
    // The notice when the person's own failover list answered (`FAILED_OVER`, PRD 51 D3).
    "app.modelFailedOver": t("Your pick {0} failed; answered with {1}.", "{model}", "{to}"),
    // The `/` menu's failover control (brain-ui `FailoverControl`).
    "app.failoverAutoSelect": t("Auto-select another model on failover"),
    "app.failoverAutoSelectHint": t("If the model you picked fails, try another one of yours instead of stopping."),
    "app.failoverListHeading": t("Failover models, in order"),
    "app.failoverListEmpty": t("No failover models yet - the turn stops if your pick fails."),
    "app.failoverAddModel": t("Add a failover model"),
    "app.failoverListFull": t("The failover list is full - remove a model to add another."),
    "app.failoverSaveFailed": t("Could not save your failover setting."),
    "app.failoverLoadFailed": t("Could not read your failover setting."),
    "app.failoverAccountOrder": t("BYO accounts in order"),
    "app.failoverCloudOrder": t("Use cloud order"),
    "app.failoverMoveUp": t("Move up"),
    "app.failoverMoveDown": t("Move down"),
    "app.failoverRemove": t("Remove"),
    // A built-in-model pin remapped to the one this editor's browser engine ships (`PIN_REMAPPED`, not a failure).
    "app.modelRemapped": t("Your pick {0} is not available here; used {1} instead.", "{model}", "{to}"),
  };
}
