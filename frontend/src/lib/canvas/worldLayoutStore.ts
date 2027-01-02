/**
 * WHERE THE THINGS OF THE WORLD STAND, FOR EVERY WORLD ON THIS PAGE: the workspace's one layout (`/world-layout`), or this device's own
 * for who is in none. A step is shown at once and sent after the one before it; what the workspace answers is what stands then. The
 * last layout that was read is kept on this device, so the World opens as it was left and nothing jumps once it is read again.
 */
import {
  DESIGN_LAYOUT, changedSince, isEmptyPatch, patchedLayout, readLayoutRefusal, readWorldLayout, readWorldLayoutPatch,
  type LayoutRefusal, type WorldLayout, type WorldLayoutPatch, type WorldLayoutResponse,
} from '@builderforce/creation-canvas-contract';
import { ApiRequestError } from '@/lib/apiClient';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { recordedFailure } from '@/lib/reportError';
import { readLocalJson, writeLocalReported } from '@/lib/storage';
import { readOnReturn } from './readOnReturn';

export interface WorldLayoutState {
  /** Whose ground it is (`person:workspace`); null for who is in no workspace, undefined before anybody's was asked for. */
  whose: string | null | undefined;
  /** As it is shown: what is kept, with the steps on their way. The same object until something in it changes. */
  layout: WorldLayout;
  /** False ⇒ nothing was read yet, so nobody knows where things stand. */
  known: boolean;
  /** The person may move things for everybody. */
  canEdit: boolean;
}

/** `refusal`: what is in the way; null when it failed for another reason. */
export type LayoutOutcome = { ok: true } | { ok: false; refusal: LayoutRefusal | null };

const keyOf = (whose: string | null): string => `builderforce:world:layout:${whose ?? 'device'}`;
const same = (a: WorldLayout, b: WorldLayout): boolean => JSON.stringify(a) === JSON.stringify(b);

let state: WorldLayoutState = { whose: undefined, layout: DESIGN_LAYOUT, known: false, canEdit: false };
/** As it is kept, without what is still on its way. */
let kept: WorldLayout = DESIGN_LAYOUT;
let onTheWay: readonly WorldLayoutPatch[] = [];
/** One question or step at a time, in the order they were asked: no answer is older than what it is put over. */
let last: Promise<unknown> = Promise.resolve();

const listeners = new Set<() => void>();
export const subscribeWorldLayout = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const worldLayoutState = (): WorldLayoutState => state;

function show(patch: Partial<Omit<WorldLayoutState, 'layout'>> = {}): void {
  const layout = onTheWay.reduce(patchedLayout, kept);
  state = { ...state, ...patch, layout: same(layout, state.layout) ? state.layout : layout };
  for (const listener of listeners) listener();
}

function keep(whose: string | null, layout: WorldLayout): void {
  if (same(layout, kept)) return;
  kept = layout;
  writeLocalReported(keyOf(whose), JSON.stringify(layout));
}

const returning = readOnReturn(() => { if (state.whose) void readLayoutAgain(state.whose); });

/** This is whose ground is shown now. */
export function openWorldLayout(whose: string | null): void {
  if (state.whose === whose) return;
  const stored = readLocalJson<unknown>(keyOf(whose));
  kept = readWorldLayout(stored);
  onTheWay = [];
  // Without a workspace this device is where it is kept, and it is the person's own.
  show({ whose, known: whose === null || stored !== null, canEdit: whose === null });
}

/** Reads the workspace's layout now, and again when the window is back. Returns the stop. */
export function followWorldLayout(whose: string): () => void {
  void readLayoutAgain(whose);
  return returning.follow();
}

/** One that cannot be read leaves what is shown; the design stands where nothing ever was. */
export function readLayoutAgain(whose: string): Promise<void> {
  returning.begun();
  return inTurn(async () => {
    if (state.whose !== whose) return;
    const fresh = await creationSessionsApi.worldLayout().catch(recordedFailure('Reading where the things of the World stand', null));
    if (state.whose === whose) adopt(whose, fresh);
  });
}

function adopt(whose: string, answer: WorldLayoutResponse | null): void {
  if (answer) keep(whose, readWorldLayout(answer.layout));
  show({ known: true, ...(answer && { canEdit: answer.canEdit }) });
}

/** Whether the ground is shown as the patch has it. */
export const standsSo = (patch: WorldLayoutPatch): boolean => changedSince(state.layout, patch) === null;

export interface LayoutStepTerms {
  /** How the things of the step stood for the person. Where one does not any more, here or for the workspace, the step is refused. */
  expected?: WorldLayoutPatch;
  /** Told the layout the step is put on, without any step before it that was refused. Not called for one that is never sent. */
  puttingOn?(layout: WorldLayout): void;
}

/** One step. It is shown as it will be kept, so nothing moves when the workspace answers. */
export function changeWorldLayout(step: WorldLayoutPatch, terms: LayoutStepTerms = {}): Promise<LayoutOutcome> {
  const patch = readWorldLayoutPatch(step), { whose } = state, { expected, puttingOn } = terms;
  if (!patch || !state.canEdit || whose === undefined) return Promise.resolve({ ok: false, refusal: null });
  if (isEmptyPatch(patch)) return Promise.resolve({ ok: true });
  const changed = expected && changedSince(state.layout, expected);
  if (changed) return Promise.resolve({ ok: false, refusal: { reason: 'changed', id: changed } });
  if (whose === null) {
    // Another page of this browser may have changed it since. Where nothing is stored, what this page has stands.
    const stored = readLocalJson<unknown>(keyOf(whose));
    if (stored !== null) kept = readWorldLayout(stored);
    const moved = expected && changedSince(kept, expected);
    if (moved) {
      show();
      return Promise.resolve({ ok: false, refusal: { reason: 'changed', id: moved } });
    }
    puttingOn?.(kept);
    keep(whose, patchedLayout(kept, patch));
    show();
    return Promise.resolve({ ok: true });
  }
  onTheWay = [...onTheWay, patch];
  show();
  return inTurn(() => send(whose, patch, terms));
}

async function send(whose: string, patch: WorldLayoutPatch, { expected, puttingOn }: LayoutStepTerms): Promise<LayoutOutcome> {
  // Somebody else is here now: the step was the last person's, for their workspace.
  if (state.whose !== whose) return { ok: false, refusal: null };
  puttingOn?.(kept);
  const settle = (answer: WorldLayoutResponse | null): void => {
    if (state.whose !== whose) return;
    onTheWay = onTheWay.filter((one) => one !== patch);
    adopt(whose, answer);
  };
  try {
    settle(await creationSessionsApi.changeWorldLayout(expected ? { ...patch, expected } : patch));
    return { ok: true };
  } catch (error) {
    settle(null);
    const status = error instanceof ApiRequestError ? error.status : null, refusal = status === 409 ? readLayoutRefusal((error as ApiRequestError).details) : null;
    // Somebody was there first, or the person may not change it any more: the ground is read again, so it shows what is so now.
    if (refusal || status === 403) void readLayoutAgain(whose);
    return recordedFailure<LayoutOutcome>('Moving a thing of the World', { ok: false, refusal })(error);
  }
}

/** `act` after everything asked before it. What goes wrong in it is its caller's to hear, and holds nobody else up. */
function inTurn<Result>(act: () => Promise<Result>): Promise<Result> {
  const mine = last.then(act, act);
  last = mine;
  return mine;
}
