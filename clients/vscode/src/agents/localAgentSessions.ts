/** The slice of `vscode.Memento` the sessions need. */
export interface SessionMemento {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Thenable<void>;
}

/** The workspaceState key the chat → agent session map is kept under. */
export const LOCAL_AGENT_SESSIONS_KEY = "builderforce.localAgentSessions";
/** How many chats' sessions are remembered; the oldest are dropped past it. */
export const LOCAL_AGENT_SESSIONS_CAP = 200;

interface StoredSession {
  chatId: number;
  agentId: string;
  sessionId: string;
}

/**
 * Which agent session each BuilderForce chat is, so a chat continues the same Claude Code / Codex conversation across turns and
 * reloads. Kept as a list, oldest first (a numeric-looking object key would reorder). A chat moved to another agent gets a new session:
 * the stored one belongs to the agent that made it.
 */
export class LocalAgentSessions {
  constructor(private readonly memento: SessionMemento) {}

  /** The chat's session on `agentId`, or undefined when it has none there. */
  get(chatId: number, agentId: string): string | undefined {
    const found = this.read().find((s) => s.chatId === chatId);
    return found && found.agentId === agentId ? found.sessionId : undefined;
  }

  /** Remember the session a turn ran on; the chat becomes the most recent. */
  async set(chatId: number, agentId: string, sessionId: string): Promise<void> {
    const rest = this.read().filter((s) => s.chatId !== chatId);
    const next = [...rest, { chatId, agentId, sessionId }];
    await this.memento.update(LOCAL_AGENT_SESSIONS_KEY, next.slice(Math.max(0, next.length - LOCAL_AGENT_SESSIONS_CAP)));
  }

  private read(): StoredSession[] {
    const stored = this.memento.get<unknown>(LOCAL_AGENT_SESSIONS_KEY);
    return Array.isArray(stored)
      ? stored.filter((s): s is StoredSession => typeof s?.chatId === "number" && typeof s.agentId === "string" && typeof s.sessionId === "string")
      : [];
  }
}
