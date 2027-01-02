import type { CodeAnalysisComparison } from "@builderforce/agent-tools";

export const WORLD_PLACE_FRAME = "agentWorld.place";
export const WORLD_BOARD_REQUEST = "agentWorld.board";
export const PROJECT_PAGE_VIEWS = ["backlog", "prd", "roadmap", "retros", "poker"] as const;
export type ProjectPageView = typeof PROJECT_PAGE_VIEWS[number];
export type ProjectPlace = "board" | "health" | ProjectPageView;
export function isProjectPlace(value: unknown): value is ProjectPlace {
  return value === "board" || value === "health" || PROJECT_PAGE_VIEWS.some(page => page === value);
}
export type WorldWorkRecord =
  | { kind: "task"; task: { id: number; key?: string; title: string; description?: string | null; status?: string; taskType?: string } }
  | { kind: "chat"; id: number; chat: { title: string; projectId: number | null; ownerId?: string | null }; runKey?: number }
  | { kind: "session"; id: string; title: string }
  | { kind: "local"; node: { kind: "project" | "ticket" | "unfiled"; key: string; id: string; label: string; workStatus?: string; sync?: string } };
/** The Knowledge place's two pages: the project's own models, and the procedures taught on this machine. */
export type KnowledgeSection = "evermind" | "skills";
export type WorldPlace = { kind: "work"; record: WorldWorkRecord } | { kind: ProjectPlace; project: { id: number; name: string } } |
  /** Insights with no project selected: today's spend and the audits alone. */
  { kind: "health" } |
  { kind: "changes"; path?: string } |
  { kind: "audit"; codeAnalysis: CodeAnalysisComparison } |
  { kind: "needsYou" } | { kind: "chats" } | { kind: "sessions" } | { kind: "agents" } |
  { kind: "knowledge"; section: KnowledgeSection } |
  { kind: "marketplace" } |
  /** The plans, API keys and installed agents that answer the chat. */
  { kind: "connections" };

/** The World's own tabs a person asks for by name. They are no place to be at: each opens in front of what is open, and that stays. */
export const tabOfPlace = ({ kind }: WorldPlace): "sessions" | "agents" | undefined => (kind === "sessions" || kind === "agents" ? kind : undefined);

/** The places that need no project, which the World may ask the host to open (and localize) by name. */
const HOST_PLACES: Readonly<Record<string, WorldPlace>> = {
  knowledge: { kind: "knowledge", section: "evermind" },
  marketplace: { kind: "marketplace" },
  connections: { kind: "connections" },
};
export function hostPlace(kind: unknown): WorldPlace | undefined {
  return typeof kind === "string" && Object.hasOwn(HOST_PLACES, kind) ? HOST_PLACES[kind] : undefined;
}
export interface WorldPlaceFrame {
  place: WorldPlace | null;
  labels: Record<string, string>;
}

export interface BoardAction { action?: "move" | "open" | "run"; taskId?: number; status?: string; refresh?: boolean }
export interface BoardReply {
  hideDone: boolean;
  columns: { key: string; label: string; closed: boolean }[];
  tasks: { id: number; key?: string; title: string; status: string; priority?: string; assignee?: string }[];
}
