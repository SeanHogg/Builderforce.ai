import { useCallback, useMemo } from 'react';
import { roomBindings, standAtBindings, type WorldState } from '@builderforce/agent-world';
import type { CanvasRoomDesign } from '@builderforce/creation-canvas-contract';

/** The World's agents, now and in a replay, each at the piece of the room that is theirs while their work names no other place. */
export function useRoomCrew<W extends Pick<WorldState, 'agents'>>(design: CanvasRoomDesign, activity: W, rewind: (at: number) => W): { crew: W; rewind: (at: number) => W } {
  const bindings = useMemo(() => roomBindings(design), [design]);
  const crew = useMemo(() => standAtBindings(activity, bindings), [activity, bindings]);
  const rewound = useCallback((at: number) => standAtBindings(rewind(at), bindings), [rewind, bindings]);
  return { crew, rewind: rewound };
}
