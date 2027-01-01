import { useEffect, useRef, type FocusEvent } from 'react';
import { BFI_PREWARM_REF, createBfiPrewarmer } from '@seanhogg/builderforce-brain-embedded';
import type { ChatModelSelection } from '@seanhogg/builderforce-brain-ui';
import { request, type InitData } from '../bridge/vscodeBridge';
import { webviewPageEngines } from '../engines/pageEngines';

/** The host owns local eligibility and prefers native. Only an explicit false
 * grants the webview the attempt. No prompt or transcript crosses this bridge. */
export const editorPrewarm = createBfiPrewarmer(async active => {
  if (await request<boolean>('modelFile.prewarm', {}) !== false) return null;
  if (!active() || !('gpu' in navigator) || !navigator.gpu) return null;
  const status = await request<string>('modelFile.status', { ref: BFI_PREWARM_REF });
  return status === 'ready' && active() ? webviewPageEngines() : null;
});

type Mode = Pick<InitData, 'inferenceMode' | 'inferenceModeChosen' | 'signedIn'>;
export function editorWarmSelection(init: Mode, selection: ChatModelSelection) {
  if (!init.inferenceMode || (init.signedIn && !init.inferenceModeChosen)) return null;
  if (selection.mode === 'model') return selection.model === BFI_PREWARM_REF ? 'pinned' : null;
  return selection.mode === 'auto' && init.inferenceMode !== 'specific' ? 'auto' : null;
}

export function useEditorPrewarm(init: Mode, selection: ChatModelSelection, enabled: boolean) {
  const kind = enabled ? editorWarmSelection(init, selection) : null;
  const cancel = useRef<() => void>(undefined);
  useEffect(() => () => cancel.current?.(), [kind, init.inferenceMode]);
  return (event: FocusEvent<HTMLElement>) => {
    cancel.current?.();
    if (!kind || event.target.tagName !== 'TEXTAREA') return;
    cancel.current = editorPrewarm.focus(event.target, () => true, kind === 'pinned');
  };
}
