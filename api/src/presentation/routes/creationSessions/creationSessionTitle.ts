/** A board's (or a card's) title as stored: trimmed, never empty (the fallback), at most 255 characters. Shared by every creation-session route. */
export function cleanTitle(raw: unknown, fallback = 'Untitled session'): string {
  const title = typeof raw === 'string' ? raw.trim() : '';
  return (title || fallback).slice(0, 255);
}
