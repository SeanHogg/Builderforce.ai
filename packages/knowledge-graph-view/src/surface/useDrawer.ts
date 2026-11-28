/**
 * The Answer column's tab state, in one place. A registry panel (`surface.panel`: Coverage, Fix, Reviews...) is the open tab when it is set; the Act tab has no
 * panel id, so it is what shows when none is. The column is always there (`surface/ViewColumns.tsx`), so "open the drawer at a tab" is one call from anywhere:
 * a card action's `setPanel('coverage')` picks that tab (and `usePane` brings the column forward where it is not on show), and closing returns to Act.
 */

import { useCallback } from 'react';

export const ACT_TAB = 'act';

export interface DrawerState {
    /** The selected tab: `act` or a panel id. */
    tab: string;
    /** Selects a tab. */
    pick(id: string): void;
    /** Back to the Act tab (the column itself never closes). */
    close(): void;
}

/** `panel` is the surface's open panel id; `setPanel` its (Reviews-aware) opener. */
export function useDrawer(panel: string | null, setPanel: (id: string | null) => void): DrawerState {
    const pick = useCallback((id: string) => setPanel(id === ACT_TAB ? null : id), [setPanel]);
    const close = useCallback(() => setPanel(null), [setPanel]);
    return { tab: panel ?? ACT_TAB, pick, close };
}
