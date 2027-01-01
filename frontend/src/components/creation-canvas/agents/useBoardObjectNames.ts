import { useMemo } from 'react';
import type { BoardObjectName } from './AgentAccessFields';

/** The board's object names by id, indexed once: an agent's access and steps name many. Ids are compared as the API stores them, in lowercase. */
export const boardObjectNames = (objects: readonly BoardObjectName[]): ReadonlyMap<string, string> =>
  new Map(objects.map(({ id, name }) => [id.toLowerCase(), name]));

/** Reads an object's name, or null when it is not on the board any more. */
export function useBoardObjectNames(objects: readonly BoardObjectName[]): (id: string) => string | null {
  return useMemo(() => {
    const names = boardObjectNames(objects);
    return (id: string) => names.get(id.toLowerCase()) ?? null;
  }, [objects]);
}
