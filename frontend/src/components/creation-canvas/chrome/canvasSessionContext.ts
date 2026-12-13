import { createContext, useContext, type Dispatch, type SetStateAction } from 'react';
import type { CreationSessionSummary } from '@/lib/builderforceApi';
import type { useCanvasAccountGate } from '../hooks/useCanvasAccountGate';
import type { CanvasLens } from '@/lib/canvasLens';
import type { AccountGate } from '../canvasBoardTypes';
import type { CanvasSessionState } from './CanvasSessionHost';

/**
 * WHO AND WHAT THIS SESSION IS — the handful of facts every piece of chrome and every
 * stage panel asks before it draws a control: which session, where it lives, what this
 * viewer may do to it, how to say something in the pill, and how to ask for the account
 * an action needs.
 *
 * ONE concern, published once by `CanvasInner`. It is deliberately not the board (nodes,
 * edges, selection) and not the Brain run: those change on every edit and every streamed
 * token, and a context that carried them would re-render every consumer on every one.
 * These change when the session itself changes — practically never. The LENS is one of
 * them: it changes only when the route moves between `/create/<id>` and `/studio/<id>`,
 * and the chrome that must know it (the App surface's "Open in Studio", hidden while the
 * board is already seen through Studio) reads it here rather than as a threaded prop.
 */
export interface CanvasSessionFacts {
  sessionId: string;
  persistence: 'local' | 'server';
  role: CreationSessionSummary['role'];
  /** The viewer's ROLE allows editing. Not the object lock — that is per selection. */
  canEdit: boolean;
  /** The pill's status line — the outcome of what the user just did. */
  notify: (text: string) => void;
  /** Open the account gate for an action that needs a saved session. */
  requireAccount: ReturnType<typeof useCanvasAccountGate>['requireAccount'];
  /** How the board is presented right now (`lib/canvasLens.ts`). */
  lens: CanvasLens;
  /** The URL this board is being read at, through that lens — where a sign-up, an OAuth
   *  round trip or a claimed draft comes back to (`canvasLensSessionPath`). */
  boardPath: string;
}

const CanvasSessionContext = createContext<CanvasSessionFacts | null>(null);

export const CanvasSessionProvider = CanvasSessionContext.Provider;

export function useCanvasSessionFacts(): CanvasSessionFacts {
  const value = useContext(CanvasSessionContext);
  if (!value) throw new Error('useCanvasSessionFacts must be read inside CanvasSessionProvider');
  return value;
}

/**
 * What the session HOST (`CanvasSessionHost`) owns beyond the facts above: the setter for the viewer's role (the loaded
 * session decides it), what a `run` may do, and the account gate's state and doors. Read by the few components that
 * WRITE these; everything else reads `CanvasSessionFacts`.
 */
export interface CanvasSessionControls extends Pick<ReturnType<typeof useCanvasAccountGate>, 'connectedAccountGate' | 'openAccountGate' | 'hasAccount' | 'claimingDraft' | 'setClaimingDraft'> {
  setRole: Dispatch<SetStateAction<CreationSessionSummary['role']>>;
  canRun: boolean;
  accountGate: AccountGate | null;
  setAccountGate: Dispatch<SetStateAction<AccountGate | null>>;
}

const CanvasSessionControlsContext = createContext<CanvasSessionControls | null>(null);

export const CanvasSessionControlsProvider = CanvasSessionControlsContext.Provider;

export function useCanvasSessionControls(): CanvasSessionControls {
  const value = useContext(CanvasSessionControlsContext);
  if (!value) throw new Error('useCanvasSessionControls must be read inside CanvasSessionHost');
  return value;
}

/**
 * The session's STATE — the panels, the timeline, the Brain dock, the proposals under review — owned by the host so that the one
 * instance is what the actions write and the regions read. Changes far more often than the facts above, so it is its own context.
 */
const CanvasSessionStateContext = createContext<CanvasSessionState | null>(null);

export const CanvasSessionStateProvider = CanvasSessionStateContext.Provider;

export function useCanvasSessionState(): CanvasSessionState {
  const value = useContext(CanvasSessionStateContext);
  if (!value) throw new Error('useCanvasSessionState must be read inside CanvasSessionHost');
  return value;
}
