/**
 * The pure half of what a seat says in the room: the `RoomSpeech` shape the scene
 * draws, and the excerpt a bubble shows. Reading WHO said what off a transcript stays
 * with the host (`lib/canvas/roomSpeech.ts`) — this package knows nothing of the Brain.
 */

export interface RoomSpeech {
  /** What the agent said this turn, as plain text clipped for a bubble. Null while it works. */
  text: string | null;
  /** Working on its reply right now. */
  pending: boolean;
  /**
   * WHICH message in the transcript this bubble is an excerpt OF — the id the Brain
   * surface gives that same turn, so clicking the bubble can take the reader to the
   * full reply instead of leaving them to hunt for it in the scroll.
   *
   * It is the message's 1-based position in the timeline, because that is exactly how
   * the host mints `BrainMessage.id` for the transcript (`brainMessages` in
   * `CreationCanvas`). Deriving it the same way from the same array is what keeps the
   * two surfaces pointing at one message; a bubble is otherwise the only thing on
   * screen that knows what was said but not where it was said.
   *
   * Null while an agent is still working — there is no message to jump to yet.
   */
  messageId: number | null;
}

/** Longest bubble. The full reply is in the transcript; a bubble is the gist. */
export const ROOM_SPEECH_MAX_CHARS = 220;

/** A reply as a bubble reads it: markdown dropped, whitespace collapsed, clipped at a word. */
export function speechExcerpt(body: string, max = ROOM_SPEECH_MAX_CHARS): string {
  const plain = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
