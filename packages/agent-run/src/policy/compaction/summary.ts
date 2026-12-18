import { renderForSummary, type TranscriptMessage } from "@seanhogg/builderforce-memory/working";
import { ROLE_SAMPLING } from "../model/sampling.js";

/** A memory summary samples as the role table's utility row (D4): one table, no constant of its own. */
const SUMMARY_TEMPERATURE = ROLE_SAMPLING.utility.temperature;

/** The instructions shared by the dropped-middle summary and its eval cases. */
export const COMPACTION_SUMMARY_SYSTEM = 'You compress an in-progress coding agent transcript into a concise memory. Preserve, as terse bullet points: files read/edited and the key facts learned from them, decisions made, commands/checks run and their outcomes, and anything still TODO. Drop chatter and raw file dumps. Output ONLY the memory, no preamble.';

function summaryRequest(system: string, source: string, maxTokens: number) {
  return {
    messages: [
      { role: "system" as const, content: system },
      { role: "user" as const, content: source },
    ],
    maxTokens,
  };
}

export function conversationMemorySummaryRequest(
  source: "chat" | "agent-host-session",
  messages: readonly { role: string; content: string }[],
) {
  const chat = source === "chat";
  const system = [
    `You are a summarization assistant. Compress the following ${chat ? "conversation" : "agentHost coding session"} into a concise memory.`,
    chat
      ? "Focus on: key decisions, action items, ideas proposed, context established, and important details."
      : "Focus on: what was worked on, key decisions, code changes, bugs found, and important context.",
    "Output only the summary, no preamble.",
  ].join("\n");
  // The renderer uses roles as text labels. Archived chats can also hold step and event labels.
  const transcript = renderForSummary(messages as readonly TranscriptMessage[]);
  return { ...summaryRequest(system, transcript, 800), temperature: SUMMARY_TEMPERATURE };
}

export function projectMemorySummaryRequest(projectName: string, memories: readonly { summary: string }[]) {
  const system = [
    `You are a project memory consolidator for the project "${projectName}".`,
    "Combine the following individual chat summaries into a single, coherent project memory.",
    "Focus on: overall project context, key decisions across all chats, established patterns,",
    "action items, and important details. Remove redundancy. Be concise but comprehensive.",
    "Output only the consolidated memory, no preamble.",
  ].join("\n");
  const source = memories.map(({ summary }, index) => `Chat ${index + 1}:\n${summary}`).join("\n\n---\n\n");
  return { ...summaryRequest(system, source, 1_200), temperature: SUMMARY_TEMPERATURE };
}

/** The dropped-middle summary request shape the run transport and gateway use. */
export interface CompactionSummaryRequest {
  messages: Array<{ role: "system" | "user"; content: string }>;
  max_tokens: number;
}

export function compactionSummaryRequest(conversationText: string): CompactionSummaryRequest {
  const { messages, maxTokens } = summaryRequest(COMPACTION_SUMMARY_SYSTEM, conversationText, 700);
  return { messages, max_tokens: maxTokens };
}
