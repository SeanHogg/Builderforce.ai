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
