/**
 * The groups the memoized composer and header are handed: one identity until what is in them moves, so a streamed token
 * (which re-renders the chat surface) leaves them alone.
 */

import { useCallback, useMemo } from 'react';
import type { ChatMode } from '@seanhogg/builderforce-brain-embedded';
import { post } from '../bridge/vscodeBridge';

export function useComposerControls({
  chatMode, selectMode, memoryEnabled, setMemoryEnabled, autoApprove, setAutoApproveMode,
  historyOpen, toggleHistory, historyId, openChat, canCopy, copyTranscript, t,
}: {
  chatMode: ChatMode;
  selectMode: (mode: ChatMode) => void;
  memoryEnabled: boolean;
  setMemoryEnabled: (on: boolean) => void;
  autoApprove: boolean;
  setAutoApproveMode: (on: boolean) => void;
  historyOpen: boolean;
  toggleHistory: () => void;
  /** The id of the history list the header's lever controls. */
  historyId: string;
  openChat: (id: number | null) => void;
  canCopy: boolean;
  copyTranscript: () => void;
  t: (key: string, fallback: string) => string;
}) {
  const modeControl = useMemo(() => ({ value: chatMode, onChange: selectMode }), [chatMode, selectMode]);
  const memoryControl = useMemo(() => ({ enabled: memoryEnabled, onChange: setMemoryEnabled }), [memoryEnabled, setMemoryEnabled]);
  const autoModeControl = useMemo(() => ({ enabled: autoApprove, onChange: setAutoApproveMode }), [autoApprove, setAutoApproveMode]);
  const onNewChat = useCallback(() => openChat(null), [openChat]);
  const menuActions = useMemo(() => [
    { id: 'copy-chat-diagnostics', label: t('app.copyChat', 'Copy chat diagnostics (plan + usage + identity + BuilderForce model state + transcript)'), disabled: !canCopy, onChoose: copyTranscript },
    { id: 'connection-diagnostics', label: t('app.diagnostics', 'Run connection diagnostics'), onChoose: () => post('diagnose') },
  ], [t, canCopy, copyTranscript]);
  const historyControl = useMemo(() => ({ open: historyOpen, onToggle: toggleHistory, controls: historyId }), [historyOpen, toggleHistory, historyId]);
  return { modeControl, memoryControl, autoModeControl, onNewChat, menuActions, historyControl };
}
