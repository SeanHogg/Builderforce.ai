import type { ComponentType, ReactNode } from 'react';
import type { CanvasLens } from '@/lib/canvasLens';
import { CanvasBoardProvider, type CanvasBoardValue } from '../canvasBoardContext';
import { CanvasBoardValueProvider } from '../canvasBoardSlices';
import { CanvasHistoryProvider } from '../canvasHistoryContext';
import { CanvasRuntimeValueProvider, type CanvasRuntime } from '../canvasRuntimeContext';
import { CanvasSessionHost, type CanvasSessionState } from '../chrome/CanvasSessionHost';
import { CanvasSessionStateProvider } from '../chrome/canvasSessionSlices';
import { BOARD_STATE_GROUPS, RUNTIME_GROUPS, SESSION_GROUPS, groupFlat } from './flatGroups';
import { useBoardGroups, useSessionGroups } from './mergedCanvasReads';

/** The groups of a real value, each re-made with the flat `fields` a test fixes laid over the group that names them. */
function overlay<S extends Record<string, readonly string[]>>(real: Record<string, object>, spec: S, fields: object): Record<string, object> {
  const fixed = groupFlat(spec, fields);
  return Object.fromEntries(Object.entries(real).map(([group, value]) => [group, { ...value, ...fixed[group as keyof S] }]));
}

/** Makes a component that re-publishes the real value read by `useGroups` with a few fields replaced — a test says only what it fixes (a translator, a spy, the timeline a hook reads). */
function makeOverride<V>(Provider: ComponentType<{ value: V; children: ReactNode }>, useGroups: () => Record<string, object>, spec: Record<string, readonly string[]>) {
  return function Override({ fields, children }: { fields: Partial<Record<string, unknown>>; children: ReactNode }) {
    return <Provider value={overlay(useGroups(), spec, fields) as unknown as V}>{children}</Provider>;
  };
}
const BoardOverride = makeOverride<CanvasBoardValue>(CanvasBoardValueProvider, useBoardGroups, BOARD_STATE_GROUPS);
const SessionStateOverride = makeOverride<CanvasSessionState>(CanvasSessionStateProvider, useSessionGroups, SESSION_GROUPS);

/**
 * THE ONE test provider for anything that reads the board, its history or the session from context — the same providers
 * `CreationCanvas` mounts, with the same state, so a hook under test sees exactly what it sees in the app.
 * Wrap a rendered hook or region in this instead of threading the board's fields in by hand. `boardState`, `sessionState` and
 * `runtime` fix the FLAT fields a test cares about on top of the real state (the runtime is mounted only when named).
 */
export function CanvasTestProviders({ sessionId = 'test-session', persistence = 'local', lens = 'canvas', boardState, sessionState, runtime, children }: {
  sessionId?: string;
  persistence?: 'local' | 'server';
  lens?: CanvasLens;
  boardState?: Record<string, unknown>;
  sessionState?: Record<string, unknown>;
  runtime?: Record<string, unknown>;
  children?: ReactNode;
}) {
  let tree = children;
  if (runtime) tree = <CanvasRuntimeValueProvider value={groupFlat(RUNTIME_GROUPS, runtime) as unknown as CanvasRuntime}>{tree}</CanvasRuntimeValueProvider>;
  if (sessionState) tree = <SessionStateOverride fields={sessionState}>{tree}</SessionStateOverride>;
  if (boardState) tree = <BoardOverride fields={boardState}>{tree}</BoardOverride>;
  return (
    <CanvasBoardProvider sessionId={sessionId} persistence={persistence}>
      <CanvasHistoryProvider sessionId={sessionId}>
        <CanvasSessionHost sessionId={sessionId} persistence={persistence} lens={lens}>{tree}</CanvasSessionHost>
      </CanvasHistoryProvider>
    </CanvasBoardProvider>
  );
}
