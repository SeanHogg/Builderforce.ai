/**
 * What the one approval modal (`confirmToolCall`) lets an observer see: that a paused tool call was put to the person, and
 * what they answered. No `vscode` import, so the Agent World's approval source (`agentWorld/agentWorldSources.ts`) reads it
 * without the editor. Observers get the label and the agent's name, never the call's arguments.
 */
import { runAgentId } from "../agentWorld/agentWorldHub";
import { notifyAll } from "../shared/notifyAll";
import type { ToolCallDecision } from "./confirmToolCall";

export type ToolCallPromptEvent =
  | { phase: "asked"; askId: string; label: string; agentName?: string; runKey?: number }
  | { phase: "answered"; askId: string; decision: ToolCallDecision };

type Observer = (event: ToolCallPromptEvent) => void;

const observers = new Set<Observer>();
let counter = 0;

const open = new Map<string, (decision: ToolCallDecision) => void>();

/** Both the chat prompt and the World card complete the same waiting call. */
export function answerOpenPrompt(id: string, decision: ToolCallDecision): boolean {
  const resolve = open.get(id);
  if (!resolve) return false;
  open.delete(id);
  resolve(decision);
  return true;
}

export async function awaitPrompt(id: string, show: () => PromiseLike<ToolCallDecision>): Promise<ToolCallDecision> {
  let finish!: (decision: ToolCallDecision) => void;
  const answered = new Promise<ToolCallDecision>(resolve => { finish = resolve; });
  open.set(id, finish);
  try {
    return await Promise.race([answered, show()]);
  } finally {
    if (open.get(id) === finish) open.delete(id);
  }
}

/** Watch every prompt. Returns the unsubscribe. */
export function observeToolCallPrompts(observer: Observer): () => void {
  observers.add(observer);
  return () => observers.delete(observer);
}

/**
 * The ask a prompt is. A prompt about a run's paused call (`runKey`) is the SAME ask the run's own cell reports
 * (`agentWorld/agentWorldSources.ts`: `<agent>:confirm`), so the modal and the chat card are one record; any other
 * prompt gets an id of its own.
 */
export const promptAskId = (runKey?: number): string => (runKey !== undefined ? `${runAgentId(runKey)}:confirm` : `confirm:${++counter}`);

/** Tell every observer. An observer that throws is reported through `onError` and never stops the prompt or the others. */
export function notifyToolCallPrompt(event: ToolCallPromptEvent, onError: (error: unknown) => void): void {
  notifyAll(observers, event, onError);
}
