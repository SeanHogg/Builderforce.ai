import type { BrainTraceEvent } from '@seanhogg/builderforce-brain-embedded';
import type { BrainMessage, ManagerChatHandle } from '../builderforceApi';

/** Everything the report needs, already gathered by the surface (pure in). */
export interface ManagerChatDiagnosticsInput {
  projectId: number;
  /** Which chat + who answers in it. `null` when the handle itself could not be read. */
  handle: ManagerChatHandle | null;
  handleError?: string | null;
  messages: BrainMessage[];
  messagesError?: string | null;
  /**
   * The persisted tool trace — the chat's step rows as trace events (`chatStepTrace`).
   * `null` when the read failed — STATED, never rendered as an empty trace, which would
   * fire the "the manager never called anything" finding off a network error and send the
   * reader after a bug that is not there.
   */
  trace: BrainTraceEvent[] | null;
  traceError?: string | null;
}
