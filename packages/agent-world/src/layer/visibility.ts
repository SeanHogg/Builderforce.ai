/**
 * Chat eye and focus dim. One world shows every chat: an eye hides a chat's agents, and
 * drilling into a chat dims the others. Pure. Agents with no `chatId` (a workforce) stay visible
 * and undimmed, because they are not a chat.
 */
import { FOCUS_DIM_OPACITY } from "./constants.js";
import type { LayerAgent } from "./types.js";

export interface ChatEye {
  chatId: string;
  /** Eye open. */
  visible: boolean;
}

export interface DimmedAgent {
  id: string;
  opacity: number;
  dimmed: boolean;
}

/** Eye rows for the chats named, hidden set meaning the eye is shut. */
export function chatEyes(chatIds: readonly string[], hidden: ReadonlySet<string>): ChatEye[] {
  const seen = new Set<string>();
  const eyes: ChatEye[] = [];
  for (const chatId of chatIds) {
    if (seen.has(chatId)) continue;
    seen.add(chatId);
    eyes.push({ chatId, visible: !hidden.has(chatId) });
  }
  return eyes;
}

/** Toggle one eye. Returns a new set; does not mutate `hidden`. */
export function setChatVisible(hidden: ReadonlySet<string>, chatId: string, visible: boolean): Set<string> {
  const next = new Set(hidden);
  if (visible) next.delete(chatId);
  else next.add(chatId);
  return next;
}

/** Agents whose chat eye is open. An agent with no chat is always shown. */
export function visibleAgents<T extends Pick<LayerAgent, "chatId">>(agents: readonly T[], hidden: ReadonlySet<string>): T[] {
  return agents.filter((agent) => agent.chatId === undefined || !hidden.has(agent.chatId));
}

/**
 * Opacity per agent. No focused chat: everyone is full. A focused chat: its agents stay full,
 * other chats dim, and agents with no chat stay full (they are not "the other chat").
 */
export function focusDim<T extends Pick<LayerAgent, "id" | "chatId">>(
  agents: readonly T[],
  focusedChatId: string | undefined,
  dimOpacity: number = FOCUS_DIM_OPACITY,
): DimmedAgent[] {
  return agents.map((agent) => {
    const dimmed = focusedChatId !== undefined && agent.chatId !== undefined && agent.chatId !== focusedChatId;
    return { id: agent.id, opacity: dimmed ? dimOpacity : 1, dimmed };
  });
}
