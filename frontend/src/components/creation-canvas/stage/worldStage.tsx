/*
 * No `'use client'`: imported by the app shell and the canvas, both inside client boundaries. Import-light on purpose: the shell
 * carries it on every route, so the World itself is never imported here.
 */
import { createContext, useContext, useState, type HTMLAttributes, type ReactElement, type ReactNode } from 'react';

/**
 * ONE WORLD FOR `/create`, `/create/<id>` and every board kept open. The page or the board on show hands over what its World is now
 * (`show`), and it is drawn once, in one element (`WorldStageHost`), so its 3D stage goes on from session to session. That element
 * stands where the one on show has its place (`place`), which keeps its canvas and its WebGL context.
 */

/** What a board's box is told of the pointer over the World and of what is dropped on it. */
export type WorldBox = Pick<HTMLAttributes<HTMLElement>, 'onPointerMove' | 'onPointerLeave' | 'onDragEnter' | 'onDragLeave' | 'onDragOver' | 'onDrop'>;

export interface StagedWorld {
  world: ReactElement | null;
  /** Nobody is on show in `world`: it waits for the next one. */
  held: boolean;
  box: WorldBox | null;
}

export interface WorldStage {
  /** The element the World is drawn in. */
  element(): HTMLElement;
  /** Where the element waits while nobody has a place for it. */
  setBase(base: HTMLElement | null): void;
  /** Stands the element in `at`; the answer takes it back to its base, unless another place has it by then. */
  place(at: HTMLElement): () => void;
  /** `owner` is on show, and this is its World. */
  show(owner: object, world: ReactElement): void;
  /** `owner` goes. `held` is the World without anything of its own, drawn until the next one is on show. */
  leave(owner: object, held: ReactElement): void;
  /** Whether a World nobody is on show in is drawn on. Off: it goes now, and so does the next one that is left. */
  keep(on: boolean): void;
  /** Lets go of a World nobody is on show in. */
  letGo(): void;
  /** The box of the board on show; the answer takes it back. */
  setBox(box: WorldBox): () => void;
  subscribe(listener: () => void): () => void;
  now(): StagedWorld;
}

/** `height: 100%` beside `flex`: a place may stand in a column or in a plain box. */
const STAND = 'position:relative;display:flex;flex-direction:column;flex:1 1 auto;min-width:0;min-height:0;width:100%;height:100%';

export function createWorldStage(): WorldStage {
  let element: HTMLElement | null = null, base: HTMLElement | null = null, owner: object | null = null, keeps = false;
  let now: StagedWorld = { world: null, held: false, box: null };
  const listeners = new Set<() => void>();
  const tell = (next: Partial<StagedWorld>) => {
    now = { ...now, ...next };
    for (const listener of listeners) listener();
  };
  const elementOf = () => {
    if (!element) {
      element = document.createElement('div');
      element.style.cssText = STAND;
      element.dataset.worldStage = '';
    }
    return element;
  };
  const letGo = () => { if (!owner && now.world) tell({ world: null, held: false }); };
  return {
    element: elementOf,
    setBase(next) {
      const at = elementOf(), waits = !at.parentNode || at.parentNode === base;
      base = next;
      if (!waits) return;
      if (next) next.append(at); else at.remove();
    },
    place(at) {
      at.append(elementOf());
      return () => {
        if (elementOf().parentNode !== at) return;
        if (base) base.append(elementOf()); else elementOf().remove();
      };
    },
    show(who, world) {
      owner = who;
      tell({ world, held: false });
    },
    leave(who, held) {
      if (owner !== who) return;
      owner = null;
      tell({ world: keeps ? held : null, held: keeps });
    },
    keep(on) {
      keeps = on;
      if (!on) letGo();
    },
    letGo,
    setBox(box) {
      tell({ box });
      return () => { if (now.box === box) tell({ box: null }); };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    now: () => now,
  };
}

const WorldStageContext = createContext<WorldStage | null>(null);

/** The shell's one World stage. Null where there is none (the editor's webview, an embed, a World on a page of its own): a World is then drawn where it stands. */
export const useWorldStage = (): WorldStage | null => useContext(WorldStageContext);

/** `hosted`: this shell draws the canvas stage (`CanvasStage`) and the World under it (`WorldStageHost`). */
export function WorldStageProvider({ hosted, children }: { hosted: boolean; children: ReactNode }) {
  const [stage] = useState(createWorldStage);
  return <WorldStageContext.Provider value={hosted ? stage : null}>{children}</WorldStageContext.Provider>;
}
