import { useSyncExternalStore } from 'react';
import { EMPTY_GATEWAY_MODEL_OPTIONS, NEW_CHAT_MODE, isEffort, isChatMode, type ChatMode, type ChatModelSelection } from '@seanhogg/builderforce-brain-embedded';
import type { BrainEffort } from '@/lib/brain';
import { readSessionJson, writeSessionReported } from '@/lib/storage';
import { isBrainAutoApprove, setBrainAutoApprove } from '../autoApprove';
import { useGuestExecutionSteps } from './useGuestExecutionSteps';

interface GuestSettings {
  modelSelection: ChatModelSelection;
  effort: BrainEffort;
  thinking: boolean;
  webBrowsing: boolean;
  chatMode: ChatMode;
}

const defaults: GuestSettings = {
  modelSelection: { mode: 'auto' }, effort: 'balanced', thinking: false, webBrowsing: false, chatMode: NEW_CHAT_MODE,
};
const key = 'brain.guest.composer';
const listeners = new Set<() => void>();
let current: GuestSettings | undefined;

// Keep picks in this tab through the landing prompt's navigation to a local canvas.
export function guestSettings(): GuestSettings {
  if (typeof window === 'undefined') return defaults;
  if (current) return current;
  // The storage door reports an unreadable store and treats a corrupt value as absent; storage is optional here.
  const value = readSessionJson<StoredGuestSettings>(key);
  if (value && typeof value === 'object') {
    const pick = value.modelSelection;
    current = {
      modelSelection: pick?.mode === 'model' && typeof pick.model === 'string' && pick.model
        ? { mode: 'model', model: pick.model } : defaults.modelSelection,
      effort: isEffort(value.effort) ? value.effort : defaults.effort,
      thinking: value.thinking === true,
      webBrowsing: value.webBrowsing === true,
      chatMode: isChatMode(value.chatMode) ? value.chatMode : defaults.chatMode,
    };
  }
  return current ??= defaults;
}

/** What a stored pick may hold: unchecked, so each field is validated before use. */
interface StoredGuestSettings {
  modelSelection?: { mode?: unknown; model?: unknown } | null;
  effort?: unknown;
  thinking?: unknown;
  webBrowsing?: unknown;
  chatMode?: unknown;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function update(patch: Partial<GuestSettings>) {
  current = { ...guestSettings(), ...patch };
  // A refused write keeps the in-memory pick; the door reports it once.
  writeSessionReported(key, JSON.stringify(current));
  listeners.forEach((listener) => listener());
}

export function useGuestComposer() {
  const settings = useSyncExternalStore(subscribe, guestSettings, () => defaults);
  const autoMode = useSyncExternalStore(subscribe, isBrainAutoApprove, () => false);
  const steps = useGuestExecutionSteps();
  return {
    ...settings,
    account: null, signedIn: false, autoMode,
    onAutoModeChange: (enabled: boolean) => {
      setBrainAutoApprove(enabled);
      listeners.forEach((listener) => listener());
    },
    modelOptions: EMPTY_GATEWAY_MODEL_OPTIONS.options,
    onModelSelectionChange: (modelSelection: ChatModelSelection) => update({ modelSelection }),
    onChatModeChange: (chatMode: ChatMode) => update({ chatMode }),
    onEffortChange: (effort: BrainEffort) => update({ effort }),
    onWebBrowsingChange: (webBrowsing: boolean) => update({ webBrowsing }),
    onThinkingChange: (thinking: boolean) => update({ thinking }),
    executionSteps: steps.showExecutionSteps,
    onExecutionStepsChange: steps.setShowExecutionSteps,
  };
}
