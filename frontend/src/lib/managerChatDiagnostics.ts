/**
 * managerChatDiagnostics — turn an "Ask the manager" conversation into ONE pasteable
 * report: the transcript, AND what the manager actually did to produce it (the persisted
 * tool trace, so a reply that narrates tools can be told apart from one that called them).
 *
 * Split by responsibility, this file is the public surface:
 *   • `types`    — the input the surface gathers;
 *   • `trace`    — reading the persisted step rows and rolling the trace up;
 *   • `findings` — the ranked likely causes, answer first;
 *   • `render`   — the transcript and tool-trace section bodies;
 *   • `report`   — the section provider and the one-builder call with its appendix.
 *
 * PURE — no clock, no fetch, no DOM, no i18n; the body is English while the button around
 * it is localized.
 */
export type { ManagerChatDiagnosticsInput } from './managerChatDiagnostics/types';
export {
  chatStepTrace,
  conversationTurns,
  provenanceOf,
  summarizeTrace,
  type TraceRollup,
} from './managerChatDiagnostics/trace';
export {
  looksLikeToolNarration,
  managerChatFindings,
  narratedToolNaming,
  type NarratedToolNaming,
} from './managerChatDiagnostics/findings';
export {
  MESSAGE_WINDOW_HEAD,
  MESSAGE_WINDOW_TAIL,
  TRACE_WINDOW_HEAD,
  TRACE_WINDOW_TAIL,
} from './managerChatDiagnostics/render';
export { buildManagerChatDiagnosticsReport, managerChatDiagnosticsSections } from './managerChatDiagnostics/report';
