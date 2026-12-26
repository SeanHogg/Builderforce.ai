/**
 * What a failed turn says in Rovr, for the error banner and the transcript's error row alike:
 * brain-ui's label fields to the panel's own messages. The table is typed over every field, so one
 * the shared banner gains is a compile error here, never a silently English sentence.
 */
import type { ChatErrorBannerLabels, LabelLookup } from '@seanhogg/builderforce-brain-ui';
import { t, type MessageKey } from '../../i18n/t';

/** `timeline`: the bundled `brain.timeline` catalog words it. `not_offered`: Rovr has no such button. */
const CHAT_ERROR_KEY: Readonly<Record<keyof ChatErrorBannerLabels, MessageKey | 'timeline' | 'not_offered'>> = {
  reconnect: 'signIn',
  upgrade: 'upgrade',
  upgradeToPlan: 'upgradeToPlan',
  addCard: 'addCard',
  signIn: 'signIn',
  noModel: 'needModelOrSignIn',
  noLocalModel: 'noLocalModel',
  switchToHybrid: 'switchToHybrid',
  downloadLocalModel: 'downloadLocalModel',
  noSpecificModel: 'noSpecificModel',
  modelLacksTools: 'modelLacksTools',
  pickModel: 'pickModel',
  engineCrashed: 'engineCrashed',
  engineDetached: 'engineDetached',
  modelKeepsCrashing: 'modelKeepsCrashing',
  gpuLost: 'gpuLost',
  modelFormatUnsupported: 'modelFormatUnsupported',
  promptRefused: 'promptRefused',
  // The model list's own sentences.
  localReasonArchitecture: 'lmReasonArchitecture',
  localReasonVram: 'lmReasonVram',
  continuationTimedOut: 'continuationTimedOut',
  modelUnresponsive: 'modelUnresponsive',
  chooseAnotherModel: 'chooseAnotherModel',
  failoverOff: 'failoverOff',
  failoverSettings: 'failoverSettings',
  providerSignIn: 'providerSignIn',
  signInToProvider: 'signInToProvider',
  manageLocalModels: 'manageLocalModels',
  platformRefusedMode: 'platformRefusedMode',
  platformRefusedSync: 'platformRefusedSync',
  platformRefusedSetting: 'platformRefusedSetting',
  adapterBaseMissing: 'timeline',
  adapterBaseMissingNoDownload: 'timeline',
  modelNotDownloaded: 'timeline',
  modelNotDownloadedUnnamed: 'timeline',
  downloadModel: 'not_offered',
  dismiss: 'dismiss',
};

const PREFIX = 'chatError.';

/** The transcript catalog with its `chatError.<field>` paths read through the table above. */
export function withRovrChatErrors(catalog: LabelLookup): LabelLookup {
  return (path, values) => {
    const key = path.startsWith(PREFIX) ? CHAT_ERROR_KEY[path.slice(PREFIX.length) as keyof ChatErrorBannerLabels] : undefined;
    return key === undefined || key === 'timeline' || key === 'not_offered' ? catalog(path, values) : t(key);
  };
}
