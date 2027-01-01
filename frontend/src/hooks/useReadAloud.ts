import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { localeToBcp47 } from '@/i18n/config';

/** Shorter text than this is quicker to read than to start. */
const LEAST_TO_READ = 40;

const neverChanges = () => () => undefined;
const hasVoice = () => 'speechSynthesis' in window;
const noVoice = () => false;

export interface ReadAloudControl {
  speaking: boolean;
  /** What pressing it does: start reading, or (`onLabel`, while it reads) stop. */
  label: string;
  onLabel: string;
  toggle: () => void;
}

/** Reads `text` aloud with the browser's voice; null where there is nothing to read or no voice, so no control is drawn. */
export function useReadAloud(text: string): ReadAloudControl | null {
  const t = useTranslations('readAloud');
  const locale = useLocale();
  // No voice while the page is rendered on the server: a control that appears after hydration is still better than one that
  // crashes the render.
  const supported = useSyncExternalStore(neverChanges, hasVoice, noVoice);
  const [speaking, setSpeaking] = useState(false);

  // Leaving the surface must stop the voice. Without this, closing a card keeps
  // reading it aloud with nothing on screen to stop it.
  useEffect(() => () => { if (hasVoice()) window.speechSynthesis.cancel(); }, []);

  if (!supported || text.trim().length < LEAST_TO_READ) return null;

  const stop = () => {
    window.speechSynthesis.cancel();
    setSpeaking(false);
  };
  const speak = () => {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    // The voice locale for a page rendered in this locale — a French board read
    // in an English voice is worse than no voice.
    utterance.lang = localeToBcp47(locale);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };
  return { speaking, label: t('play'), onLabel: t('stop'), toggle: speaking ? stop : speak };
}
