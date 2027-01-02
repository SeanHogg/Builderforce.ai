/*
 * No `'use client'`: loaded only by the World page's client island.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChatInput } from '@/components/ChatInput';
import { useOptionalBrainContext } from '@/lib/brain';
import { REPLAY_MASK } from '@/lib/replaySensitive';
import shellStyles from '../CreationCanvas.module.css';
import { PromptBrain } from './PromptBrain';
import styles from './slimPrompt.module.css';

/**
 * THE PROMPT OVER THE WHOLE WORLD: the one composer in its slim row, as over a session. Send hands the line to the page's Brain, which
 * opens with it as a new conversation; the row goes while Brain is open, whose own composer has the files, the model and the modes.
 * `hostRef` measures the room it takes.
 */
export function WholeWorldPrompt({ hostRef }: { hostRef: (node: HTMLElement | null) => void }) {
  const t = useTranslations('creationCanvas.wholeWorld');
  const tc = useTranslations('creationCanvas.composerIntent.ask');
  const brain = useOptionalBrainContext();
  const open = brain?.open ?? false, setContext = brain?.setContext, unsent = brain?.initialPrompt, draft = brain?.initialDraft;
  const [text, setText] = useState('');
  const wasOpen = useRef(open);
  // One line, in whichever composer is on show: Brain opens with what is typed here, and what it closes without having sent is here again.
  // A prompt found here while Brain is closed is somebody's who is just opening it, so only one that is left as it closes comes back.
  useEffect(() => {
    const closed = wasOpen.current && !open;
    wasOpen.current = open;
    if (open) {
      if (!text.trim()) return;
      setContext?.({ initialDraft: text });
      setText('');
      return;
    }
    const back = [text, closed ? unsent : undefined, draft].filter((line) => line?.trim());
    if (!draft && !(closed && unsent)) return;
    setText(back.join('\n'));
    setContext?.({ initialDraft: undefined, ...(closed ? { initialPrompt: undefined } : {}) });
  }, [open, text, unsent, draft, setContext]);
  if (!brain || open) return null;
  const send = () => {
    const initialPrompt = text.trim();
    if (!initialPrompt) return;
    setText('');
    brain.setActiveChatId(null);
    brain.setContext({ initialPrompt });
    brain.setOpen(true);
  };
  return <div {...REPLAY_MASK} ref={hostRef} className={`${shellStyles.canvasPortal} ${styles.dock}`} data-testid="whole-world-prompt">
    <div className={styles.card}>
      <PromptBrain onOpen={() => brain.setOpen(true)} />
      <ChatInput value={text} onChange={setText} onSubmit={send} placeholder={t('askPlaceholder')} ariaLabel={t('askPlaceholder')} submitLabel={tc('submit')} rows={1} submitOnEnter showVoice account={null} />
    </div>
  </div>;
}
