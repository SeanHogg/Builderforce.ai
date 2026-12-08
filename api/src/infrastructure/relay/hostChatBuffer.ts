/**
 * The relay's warm replay cache: the last chat messages and log lines, plus the session
 * key and message sequence that number them. In-memory only and rebuilt empty after a
 * hibernation wake: Postgres is the record, this just lets a late browser see recent traffic.
 */

import type { PersistedChatMessage } from './hostPersistQueue';

export type BufferedMessage = PersistedChatMessage;

export interface BufferedLog {
  ts: string;
  level: string;
  message: string;
  /** The execution this line belongs to, when the host was running one. Lets the
   *  portal scope a live log tail to a single run — without it the relay stream is
   *  host-wide even though the tool-audit read is already execution-scoped. */
  executionId?: number;
}

/** The `log` frame a browser's Logs tab renders. */
export function logFrame(entry: BufferedLog): Record<string, unknown> {
  return {
    type: 'log',
    level: entry.level,
    message: entry.message,
    ts: entry.ts,
    ...(entry.executionId != null ? { executionId: entry.executionId } : {}),
  };
}

export class HostChatBuffer {
  private static readonly MSG_BUFFER_MAX = 100;
  private static readonly LOG_BUFFER_MAX = 200;

  currentSessionKey = 'default';
  private msgSeq = 0;
  /** Circular buffer of last 100 messages for history replay on reconnect */
  private messages: BufferedMessage[] = [];
  /** Circular buffer of last 200 log lines for replay in Logs tab */
  private logs: BufferedLog[] = [];

  get history(): readonly BufferedMessage[] {
    return this.messages;
  }

  get logLines(): readonly BufferedLog[] {
    return this.logs;
  }

  /** A new session resets the message buffer and sequence but keeps tracking. */
  resetSession(): void {
    this.messages = [];
    this.msgSeq = 0;
  }

  /** Add a message to the in-memory history and return the buffered entry (for persistence). */
  append(msg: { role: string; content: string }): BufferedMessage {
    this.msgSeq++;
    const buffered: BufferedMessage = { role: msg.role, content: msg.content, seq: this.msgSeq };
    this.messages.push(buffered);
    if (this.messages.length > HostChatBuffer.MSG_BUFFER_MAX) this.messages.shift();
    return buffered;
  }

  /** Record a log line and return it (for broadcast). */
  appendLog(level: string, message: string, executionId?: number): BufferedLog {
    const entry: BufferedLog = {
      ts: new Date().toISOString(),
      level,
      message,
      ...(executionId != null ? { executionId } : {}),
    };
    this.logs.push(entry);
    if (this.logs.length > HostChatBuffer.LOG_BUFFER_MAX) this.logs.shift();
    return entry;
  }
}
