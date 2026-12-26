import type { DiscordComponentEntry, DiscordModalEntry } from "./components.js";

const DEFAULT_COMPONENT_TTL_MS = 30 * 60 * 1000;

const componentEntries = new Map<string, DiscordComponentEntry>();
const modalEntries = new Map<string, DiscordModalEntry>();

function isExpired(entry: { expiresAt?: number }, now: number) {
  return typeof entry.expiresAt === "number" && entry.expiresAt <= now;
}

function normalizeEntryTimestamps<T extends { createdAt?: number; expiresAt?: number }>(
  entry: T,
  now: number,
  ttlMs: number,
): T {
  const createdAt = entry.createdAt ?? now;
  const expiresAt = entry.expiresAt ?? createdAt + ttlMs;
  return { ...entry, createdAt, expiresAt };
}

export function registerDiscordComponentEntries(params: {
  entries: DiscordComponentEntry[];
  modals: DiscordModalEntry[];
  ttlMs?: number;
  messageId?: string;
}): void {
  const now = Date.now();
  const ttlMs = params.ttlMs ?? DEFAULT_COMPONENT_TTL_MS;
  for (const entry of params.entries) {
    const normalized = normalizeEntryTimestamps(
      { ...entry, messageId: params.messageId ?? entry.messageId },
      now,
      ttlMs,
    );
    componentEntries.set(entry.id, normalized);
  }
  for (const modal of params.modals) {
    const normalized = normalizeEntryTimestamps(
      { ...modal, messageId: params.messageId ?? modal.messageId },
      now,
      ttlMs,
    );
    modalEntries.set(modal.id, normalized);
  }
}

/** Looks up a live entry by id; it is removed once expired, or on read unless `consume` is false. */
function createEntryResolver<T extends { expiresAt?: number }>(entries: Map<string, T>) {
  return (params: { id: string; consume?: boolean }): T | null => {
    const entry = entries.get(params.id);
    if (!entry) {
      return null;
    }
    const expired = isExpired(entry, Date.now());
    if (expired || params.consume !== false) {
      entries.delete(params.id);
    }
    return expired ? null : entry;
  };
}

export const resolveDiscordComponentEntry = createEntryResolver(componentEntries);
export const resolveDiscordModalEntry = createEntryResolver(modalEntries);

export function clearDiscordComponentEntries(): void {
  componentEntries.clear();
  modalEntries.clear();
}
