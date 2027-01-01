/**
 * The World's list sections (Needs you, Chats, Changes, Insights): what the host and the World panel say to each other.
 * No imports, so the webview compiles it too. The webview never names a command of its own: it sends back an action id the host
 * posted on that very row, and the host checks it against what it posted.
 */

/** Where a group of sections is drawn: three drawer tabs, and the Insights kiosk. */
export const WORLD_SECTION_GROUPS = ["needsYou", "chats", "changes", "health"] as const;
export type WorldSectionGroupId = (typeof WORLD_SECTION_GROUPS)[number];
export function isWorldSectionGroup(value: unknown): value is WorldSectionGroupId {
  return WORLD_SECTION_GROUPS.some((group) => group === value);
}

/** Host → webview: one group's rows ({@link WorldSectionsFrame}). */
export const WORLD_SECTIONS_FRAME = "agentWorld.sections" as const;
/** Webview → host: a group is on screen (`{ group, on }`); nothing is fetched for a group nobody shows. */
export const WORLD_SECTIONS_WATCH = "agentWorld.sections.watch" as const;
/** Webview → host: open or close a section or a row (`{ group, row, open }`). */
export const WORLD_SECTIONS_EXPAND = "agentWorld.sections.expand" as const;
/** Webview → host: run an action of a section or a row (`{ group, row, action }`). */
export const WORLD_SECTIONS_ACT = "agentWorld.sections.act" as const;
export const WORLD_SECTIONS_MESSAGES = [WORLD_SECTIONS_WATCH, WORLD_SECTIONS_EXPAND, WORLD_SECTIONS_ACT] as const;

/** The action a row's own click runs. */
export const WORLD_ROW_OPEN = "open" as const;

export interface WorldSectionAction {
  id: string;
  label: string;
}

/** A row's state, never by colour alone: `label` is read out and shown on hover. `image` is a participants avatar. */
export interface WorldRowMark {
  tone: "running" | "waiting" | "failed" | "done" | "people";
  label: string;
  image?: string;
}

export interface WorldSectionRow {
  id: string;
  label: string;
  mark?: WorldRowMark;
  detail?: string;
  tooltip?: string;
  /** Present on a row with children: whether they are shown. */
  open?: boolean;
  /** Clicking the row does something ({@link WORLD_ROW_OPEN}). */
  opens?: boolean;
  actions: WorldSectionAction[];
  rows?: WorldSectionRow[];
}

/** A list under its header. No `open` ⇒ a header alone, with its actions. */
export interface WorldSection extends Omit<WorldSectionRow, "opens" | "tooltip" | "mark"> {
  rows: WorldSectionRow[];
  /** Its first rows are still being read. */
  loading?: true;
}

export interface WorldSectionsFrame {
  group: WorldSectionGroupId;
  /** How many things in the group wait on the person. */
  count: number;
  sections: WorldSection[];
}
