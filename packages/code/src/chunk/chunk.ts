/**
 * Cutting a source file into index-sized chunks on its definition boundaries.
 *
 * This is the TypeScript form of the native index's chunker (`bf-index` `chunk.rs`, the
 * spec): a chunk is one function / class / type, the unit an agent actually wants to read,
 * so a hit is a few dozen relevant lines, not a fixed window. A definition that fits
 * (<= 150 lines) is kept whole; an oversized container keeps its header (25 lines) and
 * its members; an oversized body is cut into overlapping 60-line windows; the gaps
 * between definitions fall back to windows too, so nothing indexable is dropped, unless
 * the gap is short (< 6 non-blank lines: imports, blank lines). A file with no known
 * definitions is plain text and is windowed whole.
 *
 * The definitions come from the caller (`/parse` or `/parse/node` `extractSpans`), so the
 * layout rules here are pure line arithmetic over them. `chunk.fixture.json` pins the
 * layout both sides must produce.
 */

/**
 * What the chunker needs of a definition: a name, a kind and a line span. A `/parse`
 * `DefinitionSpan` is one, so is a fixture entry; a definition without a span is not chunked.
 */
export interface ChunkDefinition {
  name: string;
  kind: string;
  startLine?: number;
  endLine?: number;
}

export interface CodeChunk {
  /** 1-based, inclusive. */
  startLine: number;
  endLine: number;
  /** The definition this chunk is (a piece of). Absent on a gap or a plain-text window. */
  symbol?: string;
  /** The definition's kind; `code` for a gap between definitions, `text` for a file with no definitions. */
  kind: string;
}

/** A definition larger than this is split (members, or windows) rather than stored whole. */
export const MAX_DEFINITION_LINES = 150;
/** Header lines kept for an oversized container before its members. */
export const CONTAINER_HEADER_LINES = 25;
export const WINDOW_LINES = 60;
export const WINDOW_OVERLAP = 10;
/** A gap between definitions with fewer non-blank lines than this (imports, blank lines) is not its own chunk. */
export const MIN_GAP_LINES = 6;
const CONTAINERS = new Set(["class", "interface", "struct", "trait", "module", "enum"]);

type SpanWithLines = ChunkDefinition & { startLine: number; endLine: number };

/** Keep whole definitions when they fit, then cover oversized bodies and gaps with windows. */
export function codeChunks(lines: readonly string[], symbols: readonly ChunkDefinition[]): CodeChunk[] {
  const covered = new Uint8Array(lines.length + 1);
  const chunks: CodeChunk[] = [];
  const known = symbols.filter((symbol): symbol is SpanWithLines =>
    symbol.startLine !== undefined && symbol.endLine !== undefined,
  ).sort((a, b) => a.startLine - b.startLine || b.endLine - a.endLine);

  function add(startLine: number, endLine: number, kind: string, symbol?: ChunkDefinition) {
    if (!lines.slice(startLine - 1, endLine).some((line) => line.trim())) return;
    covered.fill(1, startLine, endLine + 1);
    chunks.push({ startLine, endLine, kind, ...(symbol ? { symbol: symbol.name } : {}) });
  }

  /** Overlapping windows over `start..end`; each starts `WINDOW_LINES - WINDOW_OVERLAP` after the last. */
  function windows(start: number, end: number, kind: string, symbol?: ChunkDefinition) {
    for (let line = start; line <= end; line += WINDOW_LINES - WINDOW_OVERLAP) {
      const last = Math.min(end, line + WINDOW_LINES - 1);
      add(line, last, kind, symbol);
      if (last === end) break;
    }
  }

  const hasMembers = (container: SpanWithLines) =>
    known.some((member) => member !== container && member.startLine >= container.startLine && member.endLine <= container.endLine);

  // Spans already chunked whole (or as windows): definitions nested inside them are not chunks of their own.
  const taken: Array<[number, number]> = [];
  const isNested = (start: number, end: number) => taken.some(([from, to]) => start >= from && end <= to);

  for (const symbol of known) {
    const start = symbol.startLine;
    const end = Math.min(symbol.endLine, lines.length);
    if (start < 1 || start > end || isNested(start, end)) continue;
    if (end - start + 1 <= MAX_DEFINITION_LINES) {
      taken.push([start, end]);
      add(start, end, symbol.kind, symbol);
    } else if (CONTAINERS.has(symbol.kind)) {
      // The header stays; the members are chunked on their own, even those inside the header lines.
      add(start, start + CONTAINER_HEADER_LINES - 1, symbol.kind, symbol);
      // A container with no member definitions to chunk is still covered, as windows.
      if (!hasMembers(symbol)) windows(start, end, symbol.kind, symbol);
    } else {
      taken.push([start, end]);
      windows(start, end, symbol.kind, symbol);
    }
  }

  const gapKind = known.length === 0 ? "text" : "code";
  for (let line = 1; line <= lines.length;) {
    if (covered[line]) { line++; continue; }
    const start = line;
    while (line <= lines.length && !covered[line]) line++;
    if (known.length === 0 || lines.slice(start - 1, line - 1).filter((part) => part.trim()).length >= MIN_GAP_LINES) {
      windows(start, line - 1, gapKind);
    }
  }
  return chunks.sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine);
}
