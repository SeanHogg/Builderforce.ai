import React from 'react';
import type { ChatErrorAction, LocalReasonField } from '@seanhogg/builderforce-brain-embedded';
import { ChatErrorText } from './ChatErrorText';
import { DEFAULT_LOCAL_MODEL_LABELS, type LocalModelLabels } from './localModels/labels';
import type { ComposerMenuSection } from './promptOptions/PromptOptionsMenu';

/**
 * The chat's error banner — the message AND the fix.
 *
 * A turn that fails on an entitlement ("…require a validated card on file. Add
 * and validate a card in Settings ▸ Billing to unlock.") is only actionable if
 * the surface takes the user there. The verdict is decided ONCE, server-side,
 * and carried through the run store as {@link ChatErrorAction} — so this
 * component reads a verdict rather than pattern-matching error prose, and the
 * button can never contradict the sentence above it.
 *
 * Shared because both chat surfaces hit the same wall: the VS Code webview and
 * the web app's <BrainPanel> render the same failures from the same hook, and a
 * user who upgrades from one and returns to the other should not find a
 * different (or missing) remedy.
 *
 * Self-gating: renders nothing without an error, and decides its own actions from
 * the verdict — the host passes handlers, never a `canX` flag.
 */

/** The `localReason*` fields are the model list's own strings for why a model does not run here, the chat's words for a
 *  device that cannot hold it, `gpu_buffer_limit`, `cpu_memory_exceeded` and `architecture_unsupported`: a host passes
 *  those strings, never a second copy. */
export interface ChatErrorBannerLabels extends Pick<LocalModelLabels, LocalReasonField> {
  /** Re-exchange an expired session token. */
  reconnect: string;
  /** Upgrade CTA when the server named no specific plan. */
  upgrade: string;
  /** Upgrade CTA naming the plan — must contain the literal `{plan}` token. */
  upgradeToPlan: string;
  /** Billing CTA when the plan is fine but no validated card is on file. */
  addCard: string;
  /** Sign in — offered when no model can serve the turn (signed out, nothing local). */
  signIn: string;
  /** What the banner says for that case — replaces the raw `not_signed_in` code. */
  noModel: string;
  /** What the banner says when nothing on this device can serve and the gateway is not
   *  an option (Local only, or signed in with no cloud route) — replaces `no_local_model`. */
  noLocalModel: string;
  /** Move this person onto Hybrid (local first, then the cloud). */
  switchToHybrid: string;
  /** Open where a model for this device is downloaded. */
  downloadLocalModel: string;
  /** What the banner says when the person runs Specific model with nothing picked —
   *  replaces `no_specific_model`. */
  noSpecificModel: string;
  /** The `model_lacks_tools` verdict: the picked model can only chat, and the turn needs tools. */
  modelLacksTools: string;
  /** Open the composer's Agents tab, where a model is picked. */
  pickModel: string;
  /** The on-device engine crashed (a wasm trap) — replaces `bfi_engine_crashed`. */
  engineCrashed: string;
  /** The engine serving the model went away mid-answer — replaces `page_engine_detached`. */
  engineDetached: string;
  /** The model trapped repeatedly and is refused this session — replaces `model_keeps_crashing`. */
  modelKeepsCrashing: string;
  /** The GPU went away and the model does not fit the CPU - replaces `gpu_lost`. */
  gpuLost: string;
  /** The model file holds a weight type no backend here runs - replaces `bfi_unsupported_type`. */
  modelFormatUnsupported: string;
  /** The model's own chat template refuses this conversation - replaces `prompt_refused`. */
  promptRefused: string;
  /** A `localReason*` sentence and what to do next, which the model list has no room for. Must contain the literal
   *  `{reason}` token. */
  modelCannotRunHere: string;
  /** The GPU had no memory for the model just now, which may pass - replaces `gpu_out_of_memory`. */
  gpuMemoryShort: string;
  /** The conversation is longer than the model reads - replaces `context_exceeded`. */
  conversationTooLong: string;
  /** The model's file or its adapter did not load - replaces `bfi_load_failed`, `adapter_refused`. */
  modelLoadFailed: string;
  /** The on-device model failed for a reason with no sentence of its own - replaces `bfi_engine_unavailable`. */
  engineFailed: string;
  /** A continuation took too long - replaces `continuation_timed_out`; the words are kept and read with the next message. */
  continuationTimedOut: string;
  providerUnavailable: string;
  providerDetails: string;
  /** The selected model is not answering - replaces the raw interruption. Must contain the literal `{model}` token. */
  modelUnresponsive: string;
  /** Open the composer's model menu so the person picks another model. */
  chooseAnotherModel: string;
  /** `failover_off` (PRD 51 D3): the chosen model failed and failover is off, so nothing else answered. */
  failoverOff: string;
  /** The button that opens the model menu, where the failover control lives. */
  failoverSettings: string;
  /** `provider_sign_in`: a provider on the person's own account refused the credential. Must contain the literal `{label}` token. */
  providerSignIn: string;
  /** The button that starts that provider's sign-in. Must contain the literal `{label}` token. */
  signInToProvider: string;
  /** Open where on-device models are managed (removed) — offered beside "Pick a model"
   *  for a model that keeps crashing. */
  manageLocalModels: string;
  /** `platform_refused` where only the mode opens it (Local only holds the cloud, or the
   *  queue that carries the run's writes) — replaces `platform_*_disabled`. */
  platformRefusedMode: string;
  /** `platform_refused` by the account-sync switch — replaces `platform_synchronize_disabled`. */
  platformRefusedSync: string;
  /** `platform_refused` by another advanced platform switch (model downloads, direct
   *  providers, external MCP, git remotes). */
  platformRefusedSetting: string;
  /** `adapter_base_missing`: the adapter's base model is not on this device. Must contain the literal `{model}` token. */
  adapterBaseMissing: string;
  /** `adapter_base_missing` when no download here can fetch the base (only its name is known): never says "Download".
   *  Must contain the literal `{model}` token. */
  adapterBaseMissingNoDownload: string;
  /** `model_not_downloaded` naming the model. Must contain the literal `{model}` token. */
  modelNotDownloaded: string;
  /** `model_not_downloaded` when the failure named no model. */
  modelNotDownloadedUnnamed: string;
  /** The button that downloads the named model. Must contain the literal `{model}` token. */
  downloadModel: string;
  dismiss: string;
}

const {
  localReasonWebgpu, localReasonGpuRefused, localReasonF16, localReasonBuffer,
  localReasonVram, localReasonMemory, localReasonEngine, localReasonArchitecture,
} = DEFAULT_LOCAL_MODEL_LABELS;

export const DEFAULT_CHAT_ERROR_LABELS: ChatErrorBannerLabels = {
  providerUnavailable: 'Brain couldn’t get a response. Please try again in a moment.',
  providerDetails: 'Technical details',
  reconnect: 'Reconnect',
  upgrade: 'Upgrade',
  upgradeToPlan: 'Upgrade to {plan}',
  addCard: 'Add a card',
  signIn: 'Sign in',
  noModel: 'No model is available. Sign in, or start a model on this device.',
  noLocalModel: 'No model on this device can answer. Switch to Hybrid, or download a local model.',
  switchToHybrid: 'Switch to Hybrid',
  downloadLocalModel: 'Download a local model',
  noSpecificModel: 'Specific model is on, but no model is picked. Pick one, or switch to Hybrid.',
  modelLacksTools: "The model you picked can only chat — it can't use the tools that change your session or app. Pick a model marked Tools, or switch to Hybrid.",
  pickModel: 'Pick a model',
  engineCrashed: 'The on-device model crashed. Send again to restart it.',
  engineDetached: 'The on-device model stopped before it finished. Send again to retry.',
  modelKeepsCrashing: 'This model keeps crashing on this device. Remove it, or try another model.',
  gpuLost: "The GPU stopped working, and this model can't run without it. Restart the app to use the GPU again, or pick another model.",
  modelFormatUnsupported: "This model file uses a number format that can't run on this device. Pick another model.",
  promptRefused: "This model can't accept this conversation. Start a new chat, or pick another model.",
  localReasonWebgpu, localReasonGpuRefused, localReasonF16, localReasonBuffer,
  localReasonVram, localReasonMemory, localReasonEngine, localReasonArchitecture,
  modelCannotRunHere: '{reason} Pick another model.',
  gpuMemoryShort: "The GPU doesn't have enough free memory for this model right now. Close other apps that use the GPU and try again in a few minutes, or pick another model.",
  conversationTooLong: 'This conversation is too long for this model. Start a new chat, or pick a model with a larger context.',
  modelLoadFailed: "This model couldn't be loaded on this device. Remove it and download it again, or pick another model.",
  engineFailed: "This model couldn't answer on this device. Send again, or pick another model.",
  continuationTimedOut: 'That took too long. Your message is kept and will be read with your next message.',
  modelUnresponsive: "{model} isn't responding. Choose another model to continue.",
  chooseAnotherModel: 'Choose model',
  failoverOff: 'Your model failed and failover is off, so no other model answered. Turn on auto-select failover, or choose another model.',
  failoverSettings: 'Failover settings',
  providerSignIn: '{label} needs you to sign in again.',
  signInToProvider: 'Sign in to {label}',
  manageLocalModels: 'Manage on-device models',
  platformRefusedMode: 'Local only keeps this run on this device, so it could not reach BuilderForce. Pick a model in the / menu under Agents to let it.',
  platformRefusedSync: 'Account sync is off, so this could not be saved to your account. Turn on sync in your platform settings, or keep working locally.',
  platformRefusedSetting: 'One of your platform settings turned off what this run needed. Change it in your platform settings, or pick another model in the / menu.',
  adapterBaseMissing: 'The base model {model} this adapter was trained on is not on this device yet. Download it to continue.',
  adapterBaseMissingNoDownload: 'The base model {model} this adapter was trained on is not on this device, and it cannot be downloaded here. Install it, then try again.',
  modelNotDownloaded: '{model} is not downloaded on this device yet. Download it to continue.',
  modelNotDownloadedUnnamed: 'This model is not downloaded on this device yet. Download it to continue.',
  downloadModel: 'Download {model}',
  dismiss: 'Dismiss',
};

export interface ChatErrorBannerProps {
  completionFailed?: boolean;
  /** The message to show. Falsy ⇒ the banner renders nothing. */
  error: string;
  /** The server-decided remedy, from `useBrainConversation().errorAction`. */
  action: ChatErrorAction | null;
  onDismiss: () => void;
  /**
   * Re-authenticate. Omit on a surface with no in-place reconnect (the web app
   * redirects to login instead) — the button then isn't offered.
   */
  onReconnect?: () => void;
  /**
   * Send the user somewhere they can raise their plan. Omit to suppress the
   * button (e.g. a logged-out surface that owns its own sign-up upsell).
   */
  onUpgrade?: () => void;
  /** Send the user somewhere they can put a validated card on file. */
  onValidateCard?: () => void;
  /** Sign in (or open where a local model is started) — for the `sign_in` verdict. */
  onSignIn?: () => void;
  /** For the `no_local_model` verdict: move onto Hybrid. Omit when the person already
   *  runs Hybrid (the cloud route is out for another reason) — the button then isn't offered. */
  onSwitchToHybrid?: () => void;
  /** For the `no_local_model` verdict: open where a local model is downloaded. Also the
   *  "Manage on-device models" remedy for a model that keeps crashing (it is removed there). */
  onDownloadLocalModel?: () => void;
  /** For the `no_specific_model` verdict: open the Agents tab of the composer that
   *  raised it, where a model is picked (a pick moves the mode). Also "try another model"
   *  for a model that keeps crashing. */
  onPickModel?: (section?: ComposerMenuSection) => void;
  /** For the `provider_sign_in` verdict: start that provider's sign-in. Omit where the surface cannot (the web
   *  points at Settings in the message instead) - the button then isn't offered. */
  onProviderSignIn?: (provider: string, label: string) => void;
  /** For `adapter_base_missing` / `model_not_downloaded` naming a model: download that ref through the host's own
   *  provisioner. Omit where the host has no download path - the button then isn't offered. */
  onDownloadModel?: (ref: string) => void;
  labels?: Partial<ChatErrorBannerLabels>;
  /** Extra styles merged into the banner container, for host-specific chrome. */
  style?: React.CSSProperties;
  /** Class on the banner container — the VS Code webview styles via its own CSS. */
  className?: string;
  /**
   * `alert` (default) for a failed turn. `status` for a passive notice the run still
   * finished through — a connected account it could not use, a provider key at its cap —
   * which a screen reader should announce politely rather than interrupt with.
   */
  role?: 'alert' | 'status';
}

/** Title-case a plan key for display ('pro' → 'Pro'). */
function planLabel(plan: string): string {
  return plan.replace(/^./, (ch) => ch.toUpperCase());
}

export function ChatErrorBanner({
  completionFailed = false,
  error,
  action,
  onDismiss,
  onReconnect,
  onUpgrade,
  onValidateCard,
  onSignIn,
  onSwitchToHybrid,
  onDownloadLocalModel,
  onPickModel,
  onProviderSignIn,
  onDownloadModel,
  labels: labelOverrides,
  style,
  className,
  role = 'alert',
}: ChatErrorBannerProps) {
  const labels = { ...DEFAULT_CHAT_ERROR_LABELS, ...labelOverrides };
  if (!error) return null;

  const kind = action?.kind;
  const keepsCrashing = kind === 'local_engine_failed' && action?.engineCode === 'model_keeps_crashing';
  // A named plan makes the ask concrete ("Upgrade to Pro" beats "Upgrade").
  const plan = action?.requiredPlan ? planLabel(action.requiredPlan) : null;

  // Each remedy needs BOTH a matching verdict and a handler from the host; a
  // surface that can't perform one simply doesn't offer it.
  const providerSignIn = kind === 'provider_sign_in' && action?.provider && onProviderSignIn
    ? { provider: action.provider, label: action.label ?? action.provider, run: onProviderSignIn }
    : null;
  // A missing adapter base / undownloaded model that names its ref downloads exactly that ref.
  const downloadRef = (kind === 'adapter_base_missing' || kind === 'model_not_downloaded') && onDownloadModel ? action?.model : undefined;
  const downloadModel = downloadRef && onDownloadModel
    ? { label: labels.downloadModel.replace('{model}', downloadRef), onClick: () => onDownloadModel(downloadRef) }
    : null;
  // A click passes its event, so the handler is called with no arguments (the section is opt-in, never an event).
  const pickModel = onPickModel ? () => onPickModel() : undefined;
  const primary =
    providerSignIn
      ? {
          label: labels.signInToProvider.replace('{label}', providerSignIn.label),
          onClick: () => providerSignIn.run(providerSignIn.provider, providerSignIn.label),
        }
    : downloadModel
      ? downloadModel
    // No ref to download (the engine's bare refusal): the host's local-model place is the remedy.
    : kind === 'model_not_downloaded' && !action?.model && onDownloadLocalModel
      ? { label: labels.downloadLocalModel, onClick: onDownloadLocalModel }
    : kind === 'auth' && onReconnect
      ? { label: labels.reconnect, onClick: onReconnect }
      : kind === 'upgrade' && onUpgrade
        ? {
            label: plan ? labels.upgradeToPlan.replace('{plan}', plan) : labels.upgrade,
            onClick: onUpgrade,
          }
        : kind === 'validate_card' && onValidateCard
          ? { label: labels.addCard, onClick: onValidateCard }
          : kind === 'sign_in' && onSignIn
            ? { label: labels.signIn, onClick: onSignIn }
            : (kind === 'no_local_model' || (kind === 'platform_refused' && action?.setting === 'inferenceMode')) && onSwitchToHybrid
              ? { label: labels.switchToHybrid, onClick: onSwitchToHybrid }
              : kind === 'no_local_model' && onDownloadLocalModel
                ? { label: labels.downloadLocalModel, onClick: onDownloadLocalModel }
                : kind === 'failover_off' && onPickModel
                  // The failover control, not just the model list: the menu opens scrolled and focused to it.
                  ? { label: labels.failoverSettings, onClick: () => onPickModel('failover') }
                : kind === 'model_unresponsive' && pickModel
                  ? { label: labels.chooseAnotherModel, onClick: pickModel }
                  : (kind === 'no_specific_model' || kind === 'model_lacks_tools' || keepsCrashing) && pickModel
                  ? { label: labels.pickModel, onClick: pickModel }
                  : keepsCrashing && onDownloadLocalModel
                    ? { label: labels.manageLocalModels, onClick: onDownloadLocalModel }
                    : null;
  // "Download a local model" rides beside "Switch to Hybrid" when both are offered.
  // "Manage on-device models" (where it is removed) rides beside "Pick a model".
  const secondary = kind === 'no_local_model' && onSwitchToHybrid && onDownloadLocalModel
    ? { label: labels.downloadLocalModel, onClick: onDownloadLocalModel }
    : keepsCrashing && onPickModel && onDownloadLocalModel
      ? { label: labels.manageLocalModels, onClick: onDownloadLocalModel }
      // The failover verdict offers the failover control (primary) and the plain model list: two different targets.
      : kind === 'failover_off' && pickModel
        ? { label: labels.chooseAnotherModel, onClick: pickModel }
        : null;
  const actionStyle: React.CSSProperties = {
    flex: '0 0 auto',
    padding: '4px 10px',
    fontSize: 12,
    fontWeight: 700,
    color: 'inherit',
    background: 'transparent',
    border: '1px solid currentColor',
    borderRadius: 6,
    cursor: 'pointer',
  };

  return (
    <div
      className={className}
      role={role}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 8,
        flexWrap: 'wrap',
        fontSize: 13,
        ...style,
      }}
    >
      {/* The words keep a readable width: where there is none beside them, the buttons go to the next line. */}
      <div style={{ flex: '1 1 12rem', minWidth: 0, overflowWrap: 'anywhere' }}>
        <ChatErrorText key={error} completionFailed={completionFailed} error={error} action={action} labels={labels} />
      </div>
      {[primary, secondary].map((entry) => entry && (
        <button key={entry.label} type="button" onClick={entry.onClick} style={actionStyle}>
          {entry.label}
        </button>
      ))}
      <button
        type="button"
        onClick={onDismiss}
        title={labels.dismiss}
        aria-label={labels.dismiss}
        style={{
          flex: '0 0 auto',
          background: 'transparent',
          border: 'none',
          color: 'inherit',
          cursor: 'pointer',
          lineHeight: 0,
          padding: 2,
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}
