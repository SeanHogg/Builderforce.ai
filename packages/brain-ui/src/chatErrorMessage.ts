/**
 * THE sentence a failed turn is shown with — ONE derivation for every place a failure is
 * read: the chat's error banner (`ChatErrorBanner`) and the transcript's error step row
 * (`timeline/StepRows` `ErrorRow`), on every host that renders them (web, canvas, the VS
 * Code webview, Rovr). The verdict (`chatErrorAction`) names the case; a verdict with a
 * sentence of its own replaces the raw sentinel (`no_local_model`, `bfi_engine_crashed`,
 * `platform_send_disabled`, …); anything else keeps the server's own words.
 */
import { adapterBaseName, localEngineFailureText, type ChatErrorAction } from '@seanhogg/builderforce-brain-embedded';
import type { ChatErrorBannerLabels } from './ChatErrorBanner';

/** The sentence for a refusal by the person's own platform policy, by the switch that
 *  governs it — the mode, account sync, or another advanced switch. */
function platformRefusedMessage(setting: ChatErrorAction['setting'], labels: ChatErrorBannerLabels): string {
  if (setting === 'synchronize') return labels.platformRefusedSync;
  if (setting === 'inferenceMode' || setting === undefined) return labels.platformRefusedMode;
  return labels.platformRefusedSetting;
}

export function chatErrorMessage(error: string, action: ChatErrorAction | null, labels: ChatErrorBannerLabels): string {
  switch (action?.kind) {
    case 'sign_in':
      return labels.noModel;
    case 'no_local_model':
      return labels.noLocalModel;
    case 'no_specific_model':
      return labels.noSpecificModel;
    case 'model_lacks_tools':
      return labels.modelLacksTools;
    case 'local_engine_failed':
      return (action.engineCode && localEngineFailureText(action.engineCode, (field) => labels[field], error)) || error;
    case 'platform_refused':
      return platformRefusedMessage(action.setting, labels);
    case 'continuation_timed_out':
      return labels.continuationTimedOut;
    case 'model_unresponsive':
      return labels.modelUnresponsive.replace('{model}', action.model ?? '');
    case 'failover_off':
      return labels.failoverOff;
    case 'provider_sign_in':
      return labels.providerSignIn.replace('{label}', action.label ?? action.provider ?? '');
    case 'adapter_base_missing':
      // A base no download here can fetch carries only its name (`label`): named, never offered for download.
      return (action.model ? labels.adapterBaseMissing : labels.adapterBaseMissingNoDownload).replace('{model}', adapterBaseName(action));
    case 'model_not_downloaded':
      return action.model ? labels.modelNotDownloaded.replace('{model}', action.model) : labels.modelNotDownloadedUnnamed;
    default:
      return error;
  }
}
