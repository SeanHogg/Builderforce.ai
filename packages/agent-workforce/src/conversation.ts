/**
 * Agent conversations that outlive a reload (`capabilities.state.transcripts: durable`). The runtime hands the engine a
 * `transcripts` port (append a turn) and `restoredTranscripts` (what it saved before); this adapts them to the two things the
 * workforce needs: RECORD each turn of an agent's conversation as it happens, and a PRELUDE that puts the saved conversation
 * back in front of the agent's next run. Structural types only: the runtime's port is not imported here.
 */

/** One turn, as the runtime's transcript store holds it. */
export interface ConversationTurn {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  /** Epoch ms. */
  at: number;
  toolName?: string;
}

/** The runtime's transcript port (`TranscriptPort`), as far as the engine writes to it. */
export interface TranscriptSink {
  append(agentId: string, turn: ConversationTurn): Promise<void>;
}

/** What the workforce records into and restores from. */
export interface AgentConversationPort {
  /** Record `turn` as `agentId`'s newest (fire and forget: the sink reports its own failures). */
  record(agentId: string, turn: Omit<ConversationTurn, "at">): void;
  /** The saved conversation of `agentId` as text for its next run, once; absent when nothing was saved (or already handed over). */
  prelude(agentId: string): string | undefined;
}

/** Turns of a restored conversation put back in front of an agent, and the most characters of them. */
export const RESTORED_TURNS = 20;
export const RESTORED_CHARS = 6_000;

/** A saved conversation as text the agent reads before its task; the newest turns that fit. */
export function restoredPrelude(turns: readonly ConversationTurn[]): string | undefined {
  const lines: string[] = [];
  let size = 0;
  for (const turn of turns.slice(-RESTORED_TURNS).reverse()) {
    const line = `${turn.role === "tool" && turn.toolName ? `tool ${turn.toolName}` : turn.role}: ${turn.content}`;
    if (size + line.length > RESTORED_CHARS && lines.length > 0) break;
    lines.push(line.slice(0, RESTORED_CHARS));
    size += line.length;
  }
  return lines.length ? `Your earlier conversation (restored after a restart, oldest first):\n${lines.reverse().join("\n")}\n\n` : undefined;
}

/** The port over a host's transcript sink and restored turns; absent sink and no restored turns: nothing is recorded or restored. */
export function createAgentConversation(sink: TranscriptSink | undefined, restored: Record<string, ConversationTurn[]> | undefined, now: () => number = Date.now): AgentConversationPort | undefined {
  if (!sink && !restored) return undefined;
  const pending = new Map(Object.entries(restored ?? {}));
  return {
    record: (agentId, turn) => void sink?.append(agentId, { ...turn, at: now() }),
    prelude(agentId) {
      const turns = pending.get(agentId);
      pending.delete(agentId);
      return turns ? restoredPrelude(turns) : undefined;
    },
  };
}
