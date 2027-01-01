import { createContext } from 'react';

export const BoardHeaderSlot = createContext<((node: HTMLDivElement | null) => void) | null>(null);

/** One of the shell's controls in that slot has something to say (`BoardHeaderNews`). The slot is shown only while the header's People is open. */
export const BoardHeaderAttention = createContext(false);
