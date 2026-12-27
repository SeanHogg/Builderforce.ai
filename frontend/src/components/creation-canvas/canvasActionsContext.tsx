import { useMemo, type ReactNode } from 'react';
import { createGroupContext, createRequiredContext } from './canvasSliceContext';
import type { useSitePublish } from './hooks/useSitePublish';
import { useCanvasSessionActions } from './hooks/useCanvasSessionActions';
import { useWorldOnStage } from './stage/useWorldOnStage';

type SessionActions = ReturnType<typeof useCanvasSessionActions>;

/**
 * EVERYTHING THE BOARD CAN DO, grouped by concern: `editing`, `interaction`, `intake`, `turns`, `publishing`, `files`, `view`, `resume`,
 * `diagnostics` and `brain`. A region reads the ONE group it needs (`useCanvasActionGroup('turns')`). The site publish is the sites
 * context's (`useCanvasSites`, below); the session action registry's behaviour (`useCanvasHandlers`) and the inspector's board
 * (`CanvasInspectorBoard`) are built from these groups by their own providers, mounted under this one.
 */
export type CanvasActions = Omit<SessionActions, 'publishSite'>;

/** Every group of `CanvasActions`. Each is its own context: a reader of `turns` is not re-rendered when `view` changes. */
const ACTION_GROUPS = ['editing', 'interaction', 'intake', 'turns', 'publishing', 'files', 'view', 'resume', 'diagnostics', 'brain'] as const;
const actionGroups = createGroupContext<CanvasActions>()('useCanvasActionGroup', 'CanvasActionsProvider', ACTION_GROUPS);

/** THE ONE site publish dispatcher (`useSitePublish`), read by whichever region publishes — the phase bar, the Launch door, the object panel. */
export interface CanvasSitesValue {
  publishSite: ReturnType<typeof useSitePublish>;
}
const [SitesContextProvider, useCanvasSites] = createRequiredContext<CanvasSitesValue>('useCanvasSites', 'CanvasSitesProvider');
export { useCanvasSites };

export function CanvasSitesProvider({ publishSite, children }: CanvasSitesValue & { children: ReactNode }) {
  const value = useMemo(() => ({ publishSite }), [publishSite]);
  return <SitesContextProvider value={value}>{children}</SitesContextProvider>;
}

/** The raw provider, for a test that already holds the value. */
export const CanvasActionsValueProvider = actionGroups.Provider;

/** ONE group of the board's actions — `useCanvasActionGroup('turns')`. Re-renders only when that group changes. */
export const useCanvasActionGroup = actionGroups.useGroup;

/**
 * Builds the actions once — the Brain action queue and the site publish dispatcher live here, not in the page — and publishes them.
 * It is handed nothing: the host's entry, the board, the session and the canvas's runtime are all read from their providers.
 */
export function CanvasActionsProvider({ children }: { children: ReactNode }) {
  const { publishSite, ...groups } = useCanvasSessionActions({ worldOnStage: useWorldOnStage('graph') });
  return (
    <actionGroups.Provider value={groups}>
      <CanvasSitesProvider publishSite={publishSite}>{children}</CanvasSitesProvider>
    </actionGroups.Provider>
  );
}
