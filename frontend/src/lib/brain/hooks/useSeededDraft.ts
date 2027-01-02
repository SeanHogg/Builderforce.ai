import { useEffect } from 'react';
import { useEffectEvent } from '@/hooks/useEffectEvent';
import { useLatestCallback } from '@/hooks/useLatestCallback';

/**
 * What changed of the line Brain was opened with. Its one owner is the page's Brain context: a panel says when it
 * sent `initialPrompt` or took `initialDraft` into its composer (both `undefined` then), and hands back what was not sent.
 */
export type BrainSeed = { initialPrompt: undefined } | { initialDraft: string | undefined };

/** The composer's text with a handed-over line in it: what a person wrote there meanwhile stays. */
const withDraft = (held: string, draft: string) => (!held.trim() || held === draft ? draft : `${held}\n${draft}`);

/**
 * THE LINE A BRAIN PANEL WAS OPENED WITH, for the signed-in panel and the guest's alike. `initialDraft` goes into the composer once it
 * is on show (`ready`); what the composer still holds when the panel goes is handed back. `sendSeed` sends the one-shot prompt: it is
 * consumed there and nowhere else, and is the composer's again if it could not be sent.
 */
export function useSeededDraft({ initialDraft, onSeed, ready, read, write }: {
  initialDraft: string | undefined;
  onSeed: ((seed: BrainSeed) => void) | undefined;
  ready: boolean;
  read: () => string;
  write: (next: string | ((held: string) => string)) => void;
}) {
  const take = useEffectEvent((draft: string) => {
    write((held) => withDraft(held, draft));
    onSeed?.({ initialDraft: undefined });
  });
  const leave = useEffectEvent(() => {
    const held = read();
    if (!held.trim() || !onSeed) return;
    write('');
    onSeed({ initialDraft: held });
  });
  useEffect(() => { if (ready && initialDraft) take(initialDraft); }, [ready, initialDraft, take]);
  useEffect(() => () => leave(), [leave]);

  /** A line that could not be sent: kept by the owner of the seed, which outlives the panel, else by this composer. */
  const giveBack = useLatestCallback((text: string) => {
    if (onSeed) onSeed({ initialDraft: text }); else write((held) => withDraft(held, text));
  });
  const sendSeed = useLatestCallback((text: string, send: (text: string) => Promise<boolean>) => {
    onSeed?.({ initialPrompt: undefined });
    void send(text).then((sent) => { if (!sent) giveBack(text); });
  });
  return { sendSeed, giveBack };
}
