import { createContext } from 'react';

export const BoardHeaderSlot = createContext<((node: HTMLDivElement | null) => void) | null>(null);
