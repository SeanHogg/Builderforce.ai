import { useState, type ChangeEvent, type KeyboardEvent } from 'react';
import type { useBoardRenames } from './useBoardRenames';

export type BoardNames = Pick<ReturnType<typeof useBoardRenames>, 'refusals' | 'rename' | 'shownTitle'>;

/**
 * A field that holds a session's name. Leaving it (Enter does) gives the name to the session, Escape forgets what was typed, and an
 * empty name is none. `title` is the name the lists have, which lags a rename until they are read again. Key the field's owner by
 * the session, so nothing typed for one is shown for another.
 */
export function useTypedName(id: string, title: string, { refusals, rename, shownTitle }: BoardNames) {
  /** What is being typed; the lists read again meanwhile never replace it. */
  const [typed, setTyped] = useState<string | null>(null);
  /** The name given here, shown until the lists say something newer or the session did not take it. */
  const [given, setGiven] = useState<{ name: string; over: string; refusals: number } | null>(null);
  const settled = given?.over === title && given.refusals === refusals ? given.name : shownTitle(id, title);

  return {
    value: typed ?? settled,
    onChange: (event: ChangeEvent<HTMLInputElement>) => setTyped(event.target.value),
    onBlur: () => {
      setTyped(null);
      const name = typed?.trim();
      if (!name || name === settled) return;
      rename(id, settled, name);
      setGiven({ name, over: title, refusals });
    },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') event.currentTarget.blur();
      if (event.key !== 'Escape' || typed === null) return;
      // Ends the typing, and only that: what the field is in stays open.
      event.stopPropagation();
      setTyped(null);
    },
  };
}
