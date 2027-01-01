/** Which drawn connections say nothing, as a pure predicate the board's surfaces share. */
import type { Connection, Edge } from '@/domains/canvas/domain/boardGraph';

/** A connection with both ends on the same object: a card that references itself says nothing. */
export function isSelfConnection(connection: Edge | Connection): boolean {
  return Boolean(connection.source) && connection.source === connection.target;
}
