/**
 * Which canvas boards a chunk of a push changes, told from its events. A transaction that changes several boards locks them all at its
 * start, in the order of their ids, as every other change of several boards does (`sessionGroundSql.ts` states that order).
 */
import { CANVAS_ENTITY_TYPES, type LocalEntityType } from '../../domain/sync/syncProtocol';
import { isUuid } from '../../domain/shared/uuid';
import type { ChunkBoards } from './syncPorts';
import type { ParsedEvent } from './syncEnvelope';

const isCanvasType = (type: string): boolean => (CANVAS_ENTITY_TYPES as readonly LocalEntityType[]).includes(type as LocalEntityType);

const boardIdOf = (payload: unknown): string | null => {
  const named = payload && typeof payload === 'object' ? (payload as { boardId?: unknown }).boardId : null;
  return typeof named === 'string' && isUuid(named) ? named.toLowerCase() : null;
};

/**
 * Null when there are not two of them to lock in order. A delete carries no payload, so it names its record only: where that is, the
 * store looks up, and only beside another board; deletes alone are not worth a read for each chunk.
 */
export function boardsOfChunk(tenantId: number, events: readonly Pick<ParsedEvent, 'entityType' | 'clientEntityId' | 'payload'>[]): ChunkBoards | null {
  const boardIds = new Set<string>(), recordIds = new Set<string>();
  for (const { entityType, clientEntityId, payload } of events) {
    if (!isCanvasType(entityType)) continue;
    const board = entityType === 'canvas-board' ? boardIdOf({ boardId: clientEntityId }) : boardIdOf(payload);
    if (board) boardIds.add(board);
    else if (entityType !== 'canvas-board') recordIds.add(clientEntityId);
  }
  if (boardIds.size === 0 || boardIds.size + recordIds.size < 2) return null;
  return { tenantId, boardIds: [...boardIds], recordIds: [...recordIds] };
}
