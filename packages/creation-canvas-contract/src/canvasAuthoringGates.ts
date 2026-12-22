/**
 * The authoring gates — what the Brain checks before it adds or updates a canvas object — as PURE functions (WC-G022).
 *
 * They were written inside the browser's BrainActions (`canvas_add_object`), which meant a server-side apply (the API's
 * canvas agent tools) either skipped them or grew a second copy. They live here once; the browser path and the server
 * reducer (`canvasBoardTools.ts`) both call them, so an object is accepted or refused by the same rules wherever it is
 * authored. Everything here is independent of the browser's object registry: the one registry fact a gate needs (a kind's
 * CONTENT field names) is passed in by the caller.
 *
 * Also here: the theater room generator (`buildTheaterRoomDesign`) behind `canvas_create_room`, moved from the frontend
 * so the server can serve that tool.
 */
import { canvasGameToolRedirect, canvasImageToolRedirect, canvasScreenshotToolRedirect, looksLikeWebPageUrl } from './canvasTools.js';
import type { CreationObjectKind } from './objectKinds.js';
import {
  CANVAS_ROOM_DESIGN_SCHEMA_VERSION,
  ROOM_FURNITURE_KINDS,
  ROOM_LAYOUT_CUSTOM,
  ROOM_LAYOUT_IDS,
  isRoomLayoutId,
  roomDesignSummary,
  type CanvasRoomDesign,
  type RoomFurniture,
} from './roomDesign.js';
import { MAX_FLOOR, MAX_FURNITURE, MIN_FLOOR, canvasRoomDesignFrom } from './roomDesignRead.js';
import { authoredWebsiteProblem } from './website.js';

// ── Rooms ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Why a Brain-authored `room` would land as an empty black box — or null when the patch carries a real layout or a
 * furniture design that survives sanitisation. `content` is on every kind's mutable list, so the generic empty-shell rule
 * would treat a prose description as work; the room then renders black (invented kinds like door/podium are emptied by
 * `canvasRoomDesignFrom`, and any `roomDesign` object wins over `roomLayout`).
 */
export function roomAuthorshipProblem(authored: Record<string, unknown>): string | null {
  const suppliedDesign = authored.roomDesign != null && typeof authored.roomDesign === 'object' && !Array.isArray(authored.roomDesign);
  if (suppliedDesign) return emptyRoomDesignProblem(authored.roomDesign);
  if (isRoomLayoutId(authored.roomLayout)) return null;
  return (
    `A room with only a title or content is an empty shell — it lands as a black box. `
    + `Set roomLayout to ${ROOM_LAYOUT_IDS.join(', ')}, send a roomDesign whose furniture `
    + `uses only ${ROOM_FURNITURE_KINDS.join(', ')}, or call canvas_create_room for theater seating. `
    + `Doors, lights and podiums are not furniture kinds — use screen for projection and chair for seats.`
  );
}

/** A supplied `roomDesign` that sanitises to zero furniture (usually every piece used an invented kind): name the valid ones. */
export function emptyRoomDesignProblem(roomDesign: unknown): string | null {
  const design = canvasRoomDesignFrom(roomDesign);
  if (design.furniture.length > 0) return null;
  return (
    `roomDesign sanitized to zero furniture (invalid kinds are dropped). `
    + `Valid furniture kinds: ${ROOM_FURNITURE_KINDS.join(', ')}. `
    + `Valid presets (roomLayout): ${ROOM_LAYOUT_IDS.join(', ')}. `
    + `Doors, lights and podiums are not kinds — use screen for projection, chair for seats. `
    + `Or call canvas_create_room for theater seating.`
  );
}

/** Smallest and largest theater the dedicated tool will build. */
export const THEATER_SEAT_MIN = 2;
export const THEATER_SEAT_MAX = 120;

/** Theater seating for N people: rows of chairs facing a screen on the back wall. Floor clamps to MIN/MAX_FLOOR; furniture caps at MAX_FURNITURE. */
export function buildTheaterRoomDesign(seatCount: number): CanvasRoomDesign {
  const raw = Number.isFinite(seatCount) ? Math.floor(seatCount) : THEATER_SEAT_MIN;
  const seats = Math.min(THEATER_SEAT_MAX, Math.max(THEATER_SEAT_MIN, raw));

  const cols = Math.min(14, Math.max(4, Math.ceil(Math.sqrt(seats * 1.25))));
  const rows = Math.ceil(seats / cols);
  const pitchX = 0.85;
  const pitchZ = 1.0;
  const stageGap = 2.4;

  const width = Math.min(MAX_FLOOR, Math.max(MIN_FLOOR, cols * pitchX + 2.8));
  const depth = Math.min(MAX_FLOOR, Math.max(MIN_FLOOR, rows * pitchZ + stageGap + 2.2));

  const furniture: RoomFurniture[] = [{ id: 'screen-1', kind: 'screen', position: [0, 1.5, -depth / 2 + 0.1], yaw: 0, scale: [1, 1, 1] }];

  let placed = 0;
  const frontZ = -depth / 2 + stageGap;
  for (let row = 0; row < rows && placed < seats; row += 1) {
    const z = frontZ + row * pitchZ;
    for (let col = 0; col < cols && placed < seats; col += 1) {
      placed += 1;
      const x = (col - (cols - 1) / 2) * pitchX;
      // yaw 0 faces −Z (toward the screen), matching boardroom near-side chairs.
      furniture.push({ id: `chair-${placed}`, kind: 'chair', position: [x, 0, z], yaw: 0, scale: [1, 1, 1] });
    }
  }

  const design = canvasRoomDesignFrom({
    schemaVersion: CANVAS_ROOM_DESIGN_SCHEMA_VERSION,
    layout: ROOM_LAYOUT_CUSTOM,
    floor: { width, depth },
    wall: { height: 4.2 },
    furniture: furniture.slice(0, MAX_FURNITURE),
  });
  // canvasRoomDesignFrom preserves custom layout when furniture is present.
  return { ...design, layout: ROOM_LAYOUT_CUSTOM };
}

/** One-line summary for the tool result so the caller can confirm what landed. */
export function theaterRoomSummary(design: CanvasRoomDesign): { seats: number; pieces: number; area: number } {
  return roomDesignSummary(design);
}

// ── Empty shells ──────────────────────────────────────────────────────────────────────────────

/**
 * Kinds whose `title` IS their content rather than a name for it (a sticky is only its words, and starts blank), so two of
 * them may share a title and an empty one is not a shell.
 */
export const TITLE_IS_CONTENT_KINDS: ReadonlySet<CreationObjectKind> = new Set<CreationObjectKind>(['sticky']);

/**
 * Kinds whose object is legitimately created EMPTY: a Builder workspace is seeded from a starter, a Dataset is filled by an
 * import, a Chat holds the conversation, a Frame or Comment is canvas furniture, and the network-read, upload-filled and
 * run-written kinds carry their content from somewhere other than an authored patch.
 */
const SHELL_IS_LEGITIMATE: ReadonlySet<CreationObjectKind> = new Set<CreationObjectKind>([
  'sticky',
  'build', 'chat', 'dataset', 'frame', 'comment', 'selection', 'timer', 'terminal',
  'browser', 'url', 'file', 'repository', 'service', 'diagnostics', 'inbox',
  'socialFeed', 'socialPost',
  // A run is written BY a run; an empty one is the honest state of a dispatched suite.
  'testRun',
  // Filled by an upload / a sync (every field is bookkeeping), so a freshly placed card is legitimately empty.
  'legalDocument', 'legalEntity', 'ipAsset', 'legalMatter',
]);

/**
 * Fields that ARE the work for their kind: at least one must be written however much else the patch carries (a message's
 * `subject` is the envelope, not the letter).
 */
const ESSENTIAL_CONTENT_FIELDS: Partial<Record<CreationObjectKind, readonly string[]>> = {
  email: ['bodyText'],
  emailTemplate: ['bodyHtml'],
  emailCampaign: ['bodyHtml', 'templateId'],
};

/** Written, as opposed to present-but-blank. */
export function isAuthored(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value as object).length > 0;
  return true;
}

/**
 * Why this authored patch would land as an EMPTY SHELL (a card holding only its title, handed back to the user), or null
 * when it carries work. `contentFields` is the kind's substantive field names — the registry's, supplied by the caller;
 * `guidance` is appended to a refusal (a spec kind's field documentation).
 */
export function emptyShellProblem(
  kind: CreationObjectKind,
  authored: Record<string, unknown>,
  contentFields: readonly string[],
  guidance?: string,
): string | null {
  if (SHELL_IS_LEGITIMATE.has(kind)) return null;
  // A room's `content` is prose about the room, not the room.
  if (kind === 'room') return roomAuthorshipProblem(authored);
  const essential = ESSENTIAL_CONTENT_FIELDS[kind];
  if (essential && !essential.some((field) => isAuthored(authored[field]))) {
    return `A ${kind} without ${essential.join(' or ')} is an empty shell — a subject line is the envelope, not the letter, and the user cannot send or keep what was never written. Send the full authored message in fields.${essential[0]}.`;
  }
  if (contentFields.length === 0) return null;
  if (contentFields.some((field) => isAuthored(authored[field]))) return null;
  const problem = `A ${kind} with only a title is an empty shell — it hands the work back to the user instead of doing it. Send the authored content in fields: ${contentFields.slice(0, 12).join(', ')}.`;
  return guidance ? `${problem}\n\n${guidance}` : problem;
}

// ── Misroutes and per-kind requirements on add ────────────────────────────────────────────────

/**
 * The refusals `canvas_add_object` gives a request that belongs to another tool or lacks what its kind needs: pixels asked
 * of an image/drawing with no pixels, a web page URL as an image, a game with no artifact, a course with no curriculum, a
 * website with no authored pages. Null when the authored content may be added. `courseContract` names the curriculum shape.
 */
export function canvasAddKindProblem(
  kind: CreationObjectKind,
  authored: Record<string, unknown>,
  courseContract = 'modules of lessons',
): string | null {
  const wantsPixels = kind === 'image' && !authored.outputUrl;
  const emptyDrawing = kind === 'drawing' && (!Array.isArray(authored.points) || authored.points.length < 2);
  if (wantsPixels || emptyDrawing) return canvasImageToolRedirect(kind);
  if (kind === 'image' && typeof authored.outputUrl === 'string' && looksLikeWebPageUrl(authored.outputUrl)) return canvasScreenshotToolRedirect();
  if (kind === 'game' && !authored.outputUrl) return canvasGameToolRedirect();
  if (kind === 'course' && !(authored.course as { modules?: unknown } | undefined)?.modules) {
    return `A generated course must include the authored curriculum in fields.course as ${courseContract}. Without it the object would show the sample "Build an LLM" curriculum under your title.`;
  }
  if (kind === 'website' || kind === 'prototype') {
    const problem = authoredWebsiteProblem(authored);
    if (problem) return `${problem} Do not create an empty website shell or rely on renderer defaults.`;
  }
  return null;
}

/** The refusal an update gives a patch that would leave a website, prototype or room unusable; null when the merged object is fine. */
export function canvasUpdateKindProblem(kind: CreationObjectKind, merged: Record<string, unknown>): string | null {
  if (kind === 'website' || kind === 'prototype') {
    const problem = authoredWebsiteProblem(merged);
    return problem ? `${problem} Update this object with its complete WYSIWYG page structure.` : null;
  }
  if (kind === 'room') return roomAuthorshipProblem(merged);
  return null;
}

/** The existing object a new `kind`/`title` would duplicate (same kind, same name, case-insensitive), or undefined. Untitled and title-is-content kinds match nothing. */
export function canvasTitleTwin<T extends { id: string; kind: string; title?: string; hidden?: boolean }>(
  kind: CreationObjectKind,
  title: string | undefined,
  objects: readonly T[],
  titleIsContent: (kind: CreationObjectKind) => boolean = (candidate) => TITLE_IS_CONTENT_KINDS.has(candidate),
): T | undefined {
  const name = (title ?? '').trim().toLowerCase();
  if (!name || titleIsContent(kind)) return undefined;
  return objects.find((object) => object.kind === kind && object.hidden !== true && (object.title ?? '').trim().toLowerCase() === name);
}
