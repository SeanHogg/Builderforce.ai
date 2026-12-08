import type { RunKey } from './runTypes';

/**
 * The persisted chat a run key names, or undefined when it names none.
 *
 * A run key is a chat id (number) OR a string (a canvas session). Only a number is a
 * chat a `BrainPersistenceAdapter` stores rows for; a persistence implementer narrows
 * with THIS (never an inline `typeof`) so every adapter agrees on what a string key means:
 * reads return nothing, subscriptions are no-ops, writes refuse.
 */
export function numericChatId(key: RunKey | null | undefined): number | undefined {
  return typeof key === 'number' ? key : undefined;
}
