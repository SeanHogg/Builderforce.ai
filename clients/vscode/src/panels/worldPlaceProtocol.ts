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
export type WorldPlace = { kind: "work"; record: WorldWorkRecord } | { kind: ProjectPlace; project: { id: number; name: string } } |
  { kind: "changes"; path?: string } |
  { kind: "audit"; codeAnalysis: CodeAnalysisComparison };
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
