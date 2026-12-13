"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var src_exports = {};
__export(src_exports, {
  ActionsPane: () => ActionsPane,
  AiSurface: () => AiSurface,
  AttachmentPreview: () => AttachmentPreview,
  Avatar: () => Avatar,
  BUILDERFORCE_PRODUCT_NAME: () => import_builderforce_brain_embedded44.BUILDERFORCE_PRODUCT_NAME,
  BrainComposer: () => BrainComposer,
  BrainConversationView: () => BrainConversationView,
  BrainMark: () => BrainMark,
  BrainTimeline: () => BrainTimeline,
  ChatErrorBanner: () => ChatErrorBanner,
  ChatHistoryList: () => ChatHistoryList,
  ChatHistoryRow: () => ChatHistoryRow,
  ChatTicketStats: () => ChatTicketStats,
  ChatTicketsPanel: () => ChatTicketsPanel,
  ComposerCommandReply: () => ComposerCommandReply,
  ConnectionsPanel: () => ConnectionsPanel,
  ContextChip: () => ContextChip,
  CopyButton: () => CopyButton,
  DEFAULT_AGENTS_LABELS: () => DEFAULT_AGENTS_LABELS,
  DEFAULT_ASK_USER_LABELS: () => DEFAULT_ASK_USER_LABELS,
  DEFAULT_ATTACHMENT_PREVIEW_LABELS: () => DEFAULT_ATTACHMENT_PREVIEW_LABELS,
  DEFAULT_CHAT_ERROR_LABELS: () => DEFAULT_CHAT_ERROR_LABELS,
  DEFAULT_CHAT_HISTORY_LABELS: () => DEFAULT_CHAT_HISTORY_LABELS,
  DEFAULT_CHAT_TICKETS_LABELS: () => DEFAULT_CHAT_TICKETS_LABELS,
  DEFAULT_COMPOSER_COMMAND_ROW_LABELS: () => DEFAULT_COMPOSER_COMMAND_ROW_LABELS,
  DEFAULT_COMPOSER_LABELS: () => DEFAULT_COMPOSER_LABELS,
  DEFAULT_CONNECTIONS_LABELS: () => DEFAULT_CONNECTIONS_LABELS,
  DEFAULT_EVERMIND_LABELS: () => DEFAULT_EVERMIND_LABELS,
  DEFAULT_FAILOVER_LABELS: () => DEFAULT_FAILOVER_LABELS,
  DEFAULT_INFERENCE_MODE_LABELS: () => DEFAULT_INFERENCE_MODE_LABELS,
  DEFAULT_INLINE_CHAT_TITLE_LABELS: () => DEFAULT_INLINE_CHAT_TITLE_LABELS,
  DEFAULT_LIVE_ACTIVITY_LABELS: () => DEFAULT_LIVE_ACTIVITY_LABELS,
  DEFAULT_LOCAL_MODEL_LABELS: () => DEFAULT_LOCAL_MODEL_LABELS,
  DEFAULT_LOCAL_RAIL_LABELS: () => DEFAULT_LOCAL_RAIL_LABELS,
  DEFAULT_MENTION_LABELS: () => DEFAULT_MENTION_LABELS,
  DEFAULT_MODEL_FALLBACK_LABELS: () => DEFAULT_MODEL_FALLBACK_LABELS,
  DEFAULT_MODEL_IDENTITY: () => import_builderforce_brain_embedded44.DEFAULT_MODEL_IDENTITY,
  DEFAULT_MODEL_MOVE_LABELS: () => DEFAULT_MODEL_MOVE_LABELS,
  DEFAULT_PENDING_CHANGES_LABELS: () => DEFAULT_PENDING_CHANGES_LABELS,
  DEFAULT_PERSONA_PICKER_LABELS: () => DEFAULT_PERSONA_PICKER_LABELS,
  DEFAULT_PREFETCH_CHIP_LABELS: () => DEFAULT_PREFETCH_CHIP_LABELS,
  DEFAULT_PROJECT360_LABELS: () => DEFAULT_PROJECT360_LABELS,
  DEFAULT_PROJECT_LIST_LABELS: () => DEFAULT_PROJECT_LIST_LABELS,
  DEFAULT_PROMPT_OPTIONS_LABELS: () => DEFAULT_PROMPT_OPTIONS_LABELS,
  DEFAULT_QUEUED_TURN_LABELS: () => DEFAULT_QUEUED_TURN_LABELS,
  DEFAULT_RECIPIENT_PICKER_LABELS: () => DEFAULT_RECIPIENT_PICKER_LABELS,
  DEFAULT_SPEND_LABELS: () => DEFAULT_SPEND_LABELS,
  DEFAULT_SURFACE_HEADER_LABELS: () => DEFAULT_SURFACE_HEADER_LABELS,
  DEFAULT_TICKET_TAG_LABELS: () => DEFAULT_TICKET_TAG_LABELS,
  DEFAULT_TIMELINE_LABELS: () => DEFAULT_TIMELINE_LABELS,
  DEFAULT_TOOL_CONFIRM_LABELS: () => DEFAULT_TOOL_CONFIRM_LABELS,
  DEFAULT_TRANSLATION_LABELS: () => DEFAULT_TRANSLATION_LABELS,
  DEFAULT_WORK_STATUS_LABELS: () => DEFAULT_WORK_STATUS_LABELS,
  EXPAND_ICON_PATH: () => EXPAND_ICON_PATH,
  EvermindConsole: () => EvermindConsole,
  FailoverControl: () => FailoverControl,
  HeaderIcon: () => HeaderIcon,
  HealthRing: () => HealthRing,
  INFERENCE_MODE_LABEL_FIELDS: () => INFERENCE_MODE_LABEL_FIELDS,
  InferenceModeFirstRun: () => InferenceModeFirstRun,
  InlineChatTitle: () => InlineChatTitle,
  InterruptedRunRow: () => InterruptedRunRow,
  LOCAL_BACKEND_LABEL: () => LOCAL_BACKEND_LABEL,
  LOCAL_MODEL_LABEL_FIELDS: () => LOCAL_MODEL_LABEL_FIELDS,
  LOCAL_UNSUPPORTED_LABEL: () => LOCAL_UNSUPPORTED_LABEL,
  LiveActivity: () => LiveActivity,
  LocalModelList: () => LocalModelList,
  LocalModelRow: () => LocalModelRow,
  MIN_DETECT_CONFIDENCE: () => MIN_DETECT_CONFIDENCE,
  MODEL_CATEGORIES: () => import_builderforce_brain_embedded44.MODEL_CATEGORIES,
  Markdown: () => Markdown,
  ModelFallbackNotice: () => ModelFallbackNotice,
  OriginalRequest: () => OriginalRequest,
  PROJECT_EVERMIND_MODEL_PREFIX: () => import_builderforce_brain_embedded44.PROJECT_EVERMIND_MODEL_PREFIX,
  PROMPT_HISTORY_CAP: () => PROMPT_HISTORY_CAP,
  PendingChangesList: () => PendingChangesList,
  PendingQuestionBanner: () => PendingQuestionBanner,
  PersonaPicker: () => PersonaPicker,
  PrefetchAnswerChips: () => PrefetchAnswerChips,
  PrefetchConfirmChip: () => PrefetchConfirmChip,
  Project360View: () => Project360View,
  ProjectListView: () => ProjectListView,
  PromptOptionsMenu: () => PromptOptionsMenu,
  PromptPanel: () => PromptPanel,
  QuestionCard: () => QuestionCard,
  QueuedTurnChips: () => QueuedTurnChips,
  RUNNABLE_KINDS: () => RUNNABLE_KINDS,
  RailFreshnessLine: () => RailFreshnessLine,
  RailSyncSummary: () => RailSyncSummary,
  RecipientPicker: () => RecipientPicker,
  RecipientsBadge: () => RecipientsBadge,
  SLOW_AFTER_MS: () => SLOW_AFTER_MS,
  SpendBreakdown: () => SpendBreakdown,
  SpendPill: () => SpendPill,
  StarterGroup: () => StarterGroup,
  StarterTile: () => StarterTile,
  SuggestionRow: () => SuggestionRow,
  Sunburst: () => Sunburst,
  SurfaceEmptyState: () => SurfaceEmptyState,
  SurfaceFooter: () => SurfaceFooter,
  SurfaceHeader: () => SurfaceHeader,
  SurfaceLauncher: () => SurfaceLauncher,
  SurfaceTabs: () => SurfaceTabs,
  SyncStatusBadge: () => SyncStatusBadge,
  TICKET_KINDS: () => TICKET_KINDS,
  TRANSLATE_BATCH_MAX: () => TRANSLATE_BATCH_MAX,
  TRANSLATION_LABEL_FIELDS: () => TRANSLATION_LABEL_FIELDS,
  ToolConfirmBar: () => ToolConfirmBar,
  ToolStep: () => ToolStep,
  TranslatableText: () => TranslatableText,
  TranslationPickerScope: () => TranslationPickerScope,
  TranslationProvider: () => TranslationProvider,
  WorkSpendPanel: () => WorkSpendPanel,
  WorkStatusPanel: () => WorkStatusPanel,
  activeModelKey: () => import_builderforce_brain_embedded44.activeModelKey,
  answeredJobIds: () => answeredJobIds,
  askUserAnchorId: () => import_builderforce_brain_embedded4.askUserAnchorId,
  attachmentPreviewLabels: () => attachmentPreviewLabels,
  attachmentPreviewLabelsFrom: () => attachmentPreviewLabelsFrom,
  attachmentsOf: () => attachmentsOf,
  avatarColor: () => avatarColor,
  brainComposerLabelsFrom: () => brainComposerLabelsFrom,
  browserDownload: () => browserDownload,
  buildModelItems: () => import_builderforce_brain_embedded44.buildModelItems,
  buildSettledTimeline: () => buildSettledTimeline,
  buildTimeline: () => buildTimeline,
  bundleLookup: () => bundleLookup,
  byoVendorLabel: () => import_builderforce_brain_embedded44.byoVendorLabel,
  cachedConsumptionSnapshot: () => cachedConsumptionSnapshot,
  chatActivityLabelsFrom: () => chatActivityLabelsFrom,
  chatDiagnosticsReads: () => chatDiagnosticsReads,
  chatErrorMessage: () => chatErrorMessage,
  chatHistoryLabelsFrom: () => chatHistoryLabelsFrom,
  chatQuestionsReader: () => chatQuestionsReader,
  chatSwitcherLabel: () => chatSwitcherLabel,
  chatTicketStatsText: () => chatTicketStatsText,
  chatTicketsLabelsFrom: () => chatTicketsLabelsFrom,
  chatTicketsLabelsFromBundle: () => chatTicketsLabelsFromBundle,
  chipPreviewItem: () => chipPreviewItem,
  commandOf: () => commandOf,
  composerCatalogLoaded: () => composerCatalogLoaded,
  composerCommandRowLabels: () => composerCommandRowLabels,
  composerLabels: () => composerLabels,
  composerLabelsFrom: () => composerLabelsFrom,
  composerModel: () => composerModel,
  connectionsLabelsFrom: () => connectionsLabelsFrom,
  createChatTicketsRestAdapter: () => createChatTicketsRestAdapter,
  createCloudTranslate: () => createCloudTranslate,
  createEvermindRestAdapter: () => createEvermindRestAdapter,
  createTranslateBatcher: () => createTranslateBatcher,
  dataCopyOf: () => dataCopyOf,
  defaultTranslationCache: () => defaultTranslationCache,
  detectForeignLanguage: () => detectForeignLanguage,
  displayModelName: () => import_builderforce_brain_embedded44.displayModelName,
  evermindLabelsFromBundle: () => evermindLabelsFromBundle,
  evermindLearnedStatus: () => evermindLearnedStatus,
  evermindNextAction: () => evermindNextAction,
  fetchConsumptionSnapshot: () => fetchConsumptionSnapshot,
  filterModelItems: () => import_builderforce_brain_embedded44.filterModelItems,
  flowAgentName: () => flowAgentName,
  flowChipLabel: () => flowChipLabel,
  flowRoleModelText: () => flowRoleModelText,
  formatContextTokens: () => formatContextTokens,
  formatDownloadSize: () => formatDownloadSize,
  formatDuration: () => formatDuration,
  formatElapsed: () => formatElapsed,
  formatFileSize: () => formatFileSize,
  formatParams: () => formatParams,
  formatTokens: () => formatTokens,
  formatUsd: () => formatUsd,
  groupAbsorbed: () => groupAbsorbed,
  healthRingColor: () => healthRingColor,
  indexedDbTranslationCache: () => indexedDbTranslationCache,
  inferenceModeCopy: () => inferenceModeCopy,
  inferenceModeOption: () => inferenceModeOption,
  initialsOf: () => initialsOf,
  invalidateConsumptionSnapshot: () => invalidateConsumptionSnapshot,
  isManagerRole: () => import_builderforce_brain_embedded45.isManagerRole,
  languageDisplayName: () => languageDisplayName,
  liveActivityLabelsFrom: () => liveActivityLabelsFrom,
  loadEvermindBuilds: () => loadEvermindBuilds,
  localModelLabelsFrom: () => localModelLabelsFrom,
  localRailLabelsFrom: () => localRailLabelsFrom,
  localRailLabelsFromBundle: () => localRailLabelsFromBundle,
  memoryTranslationCache: () => memoryTranslationCache,
  modelCategoryLabel: () => import_builderforce_brain_embedded44.modelCategoryLabel,
  modelInUse: () => import_builderforce_brain_embedded44.modelInUse,
  modelMoveLine: () => modelMoveLine,
  modelMoveOf: () => modelMoveOf,
  modelRemedies: () => modelRemedies,
  modelSelectionFrom: () => modelSelectionFrom,
  ownMessageOf: () => ownMessageOf,
  parseAskUser: () => import_builderforce_brain_embedded4.parseAskUser,
  pendingChangesSummary: () => pendingChangesSummary,
  perMillionUsd: () => import_builderforce_brain_embedded44.perMillionUsd,
  planIsPaid: () => planIsPaid,
  preferredEvermindBuild: () => preferredEvermindBuild,
  prefetchChipLabelsFrom: () => prefetchChipLabelsFrom,
  prefetchLabelText: () => prefetchLabelText,
  premiumCostLabel: () => import_builderforce_brain_embedded44.premiumCostLabel,
  productForPlan: () => import_builderforce_brain_embedded44.productForPlan,
  productModelName: () => import_builderforce_brain_embedded44.productModelName,
  promptOptionsLabels: () => promptOptionsLabels,
  promptOptionsLabelsFrom: () => promptOptionsLabelsFrom,
  promptTrailingAction: () => promptTrailingAction,
  publishedEvermindModels: () => publishedEvermindModels,
  railTicketLabel: () => railTicketLabel,
  requestComposerMenu: () => requestComposerMenu,
  resolvePendingChangesLabels: () => resolvePendingChangesLabels,
  resolveTeacherOptions: () => resolveTeacherOptions,
  revealsModelId: () => import_builderforce_brain_embedded44.revealsModelId,
  rovingRadioNextIndex: () => rovingRadioNextIndex,
  safeAttachmentUrl: () => safeAttachmentUrl,
  saveBlobAs: () => saveBlobAs,
  selectPendingAskUser: () => import_builderforce_brain_embedded4.selectPendingAskUser,
  serializeAskUser: () => import_builderforce_brain_embedded4.serializeAskUser,
  shellOutcomeOf: () => shellOutcomeOf,
  spendLabels: () => spendLabels,
  spendLabelsFrom: () => spendLabelsFrom,
  stepHistory: () => stepHistory,
  strandedReplyKey: () => strandedReplyKey,
  streamingNode: () => streamingNode,
  stringsFrom: () => stringsFrom,
  stripAskUser: () => import_builderforce_brain_embedded4.stripAskUser,
  subscribeConsumptionSnapshot: () => subscribeConsumptionSnapshot,
  timelineCatalogLookup: () => timelineCatalogLookup,
  timelineLabelsFrom: () => timelineLabelsFrom,
  toolConfirmLabelsFrom: () => toolConfirmLabelsFrom,
  toolConfirmPreview: () => toolConfirmPreview,
  toolPreview: () => toolPreview,
  toolStepView: () => toolStepView,
  translateWithEngines: () => translateWithEngines,
  translationCacheKey: () => translationCacheKey,
  translationLabelsFrom: () => translationLabelsFrom,
  useAttachmentPreview: () => useAttachmentPreview,
  useChatActivitySignal: () => useChatActivitySignal,
  useChatMemorySwitch: () => useChatMemorySwitch,
  useChatParticipants: () => useChatParticipants,
  useChatRowActions: () => useChatRowActions,
  useCommandRowRenderer: () => useCommandRowRenderer,
  useComposerCommands: () => useComposerCommands,
  useComposerMenuRequest: () => useComposerMenuRequest,
  useConsumptionSnapshot: () => useConsumptionSnapshot,
  useDismissibleNotice: () => useDismissibleNotice,
  useHideDoneTickets: () => useHideDoneTickets,
  useInferenceModeGate: () => useInferenceModeGate,
  useLocalModels: () => useLocalModels,
  useMentionAutocomplete: () => useMentionAutocomplete,
  useModelFallback: () => useModelFallback,
  usePickerOpener: () => usePickerOpener,
  usePopover: () => usePopover,
  usePromptHistory: () => usePromptHistory,
  useProviderReconnect: () => useProviderReconnect,
  useRecipientChoice: () => useRecipientChoice,
  useRovingRadioGroup: () => useRovingRadioGroup,
  useTicketAutocomplete: () => useTicketAutocomplete,
  useTranslatedText: () => useTranslatedText,
  useTranslationContext: () => useTranslationContext,
  useUploadGate: () => useUploadGate,
  useUserPromptHistory: () => useUserPromptHistory,
  useViewerTier: () => useViewerTier,
  useVoiceDictation: () => useVoiceDictation,
  userPromptHistory: () => userPromptHistory,
  withLocalModels: () => withLocalModels,
  workStatusLabels: () => workStatusLabels,
  workStatusLabelsFrom: () => workStatusLabelsFrom
});
module.exports = __toCommonJS(src_exports);

// src/BrainTimeline.tsx
var import_react21 = __toESM(require("react"), 1);
var import_builderforce_brain_embedded11 = require("@seanhogg/builderforce-brain-embedded");

// src/Markdown.tsx
var import_react = __toESM(require("react"), 1);
var import_react_markdown = __toESM(require("react-markdown"), 1);
var import_remark_gfm = __toESM(require("remark-gfm"), 1);

// ../agent-loop/src/runNarration.ts
var NARRATION_MIN_CHARS = 40;
var NARRATION_OPENER = new RegExp(
  "^(?:(?:now|next|first|then|so|okay|ok|alright|actually|great|good|perfect|but|and|also|finally)[,!.]?\\s+)*(?:let me|let's|i(?:'ll| will| need to| should| want to| am going to|'m going to| think| see| can see| notice| ran)\\b|looking (?:at|back|for)\\b|checking\\b|now the\\b|that was expected\\b)",
  "i"
);
var NARRATION_ANYWHERE = [
  /\btool calls?\b/i,
  /\brun_command\b/i,
  /\bgit_status\b/i,
  /\bmy (?:previous|last) turn\b/i,
  /\brather than (?:just )?assum/i
];
var FENCE = /```[\s\S]*?(?:```|$)/g;
function isNarrationSentence(sentence, leadsIntoCode) {
  const s = sentence.trim();
  if (!s) return false;
  if (NARRATION_OPENER.test(s)) return true;
  if (NARRATION_ANYWHERE.some((re) => re.test(s))) return true;
  return s.endsWith(":") && !leadsIntoCode;
}
function piecesOf(prose) {
  return prose.split(/((?<=[.!?:])[ \t]+|\s*\n\s*)/);
}
function stripRunNarration(text) {
  let out = "";
  let dropped = 0;
  const keepProse = (prose, leadsIntoCode) => {
    const pieces = piecesOf(prose);
    let lastIdx = pieces.length - 1;
    while (lastIdx > 0 && !pieces[lastIdx].trim()) lastIdx -= 2;
    for (let i = 0; i < pieces.length; i += 2) {
      const piece = pieces[i];
      const sep = pieces[i + 1] ?? "";
      if (isNarrationSentence(piece, leadsIntoCode && i === lastIdx)) {
        dropped += 1;
        continue;
      }
      out += piece + sep;
    }
  };
  let last = 0;
  for (const m of text.matchAll(FENCE)) {
    keepProse(text.slice(last, m.index), true);
    out += m[0];
    last = m.index + m[0].length;
  }
  keepProse(text.slice(last), false);
  return { text: out.replace(/\n{3,}/g, "\n\n").trim(), dropped };
}
function looksLikeRunNarration(text) {
  const t = text.trim();
  if (t.length < NARRATION_MIN_CHARS) return false;
  const { text: kept, dropped } = stripRunNarration(t);
  return dropped > 0 && kept.length * 2 <= t.length;
}

// ../agent-loop/src/taskClosedState.ts
var ARCHIVED_TASK_STATUS = "archived";
var TASK_CLOSED_STATUSES = ["done", "cancelled", "canceled", "completed", ARCHIVED_TASK_STATUS];
var CLOSED = new Set(TASK_CLOSED_STATUSES);
function isClosedTaskStatus(status) {
  return status != null && CLOSED.has(status.trim().toLowerCase());
}
var TASK_CANCELLED_STATUSES = ["cancelled", "canceled"];
var CANCELLED = new Set(TASK_CANCELLED_STATUSES);
function isCancelledTaskStatus(status) {
  return CANCELLED.has((status ?? "").trim().toLowerCase());
}

// ../agent-loop/src/ticketClosedStates.ts
var TASK_TABLE = { closed: TASK_CLOSED_STATUSES, cancelled: TASK_CANCELLED_STATUSES };
var CEREMONY_SESSION_CLOSED_STATUSES = ["completed", "cancelled", "closed", "archived"];
var CEREMONY_SESSION = { closed: CEREMONY_SESSION_CLOSED_STATUSES, cancelled: [] };
var PORTFOLIO_STATUSES = ["active", "archived", "cancelled"];
var INITIATIVE_STATUSES = ["proposed", "active", "completed", "archived", "cancelled"];
var OBJECTIVE_STATUSES = ["active", "achieved", "missed", "archived", "cancelled"];
var ROADMAP_STATUSES = ["planned", "in_progress", "shipped", "cancelled"];
var ROADMAP_LEGACY_DELIVERED_STATUSES = ["done", "complete", "completed", "released"];
function pick(_vocabulary, ...words) {
  return words;
}
var TICKET_STATUS_ALIASES = {
  roadmap: Object.fromEntries(ROADMAP_LEGACY_DELIVERED_STATUSES.map((word) => [word, "shipped"]))
};
var TICKET_CLOSED_STATES = {
  // agent-loop `taskClosedState.ts` TASK_CLOSED_STATUSES / TASK_CANCELLED_STATUSES.
  task: TASK_TABLE,
  gap: TASK_TABLE,
  epic: TASK_TABLE,
  portfolio: { closed: pick(PORTFOLIO_STATUSES, "archived"), cancelled: [] },
  initiative: { closed: pick(INITIATIVE_STATUSES, "completed", "archived"), cancelled: [] },
  // A MISSED objective is over without delivering, so it is skipped like a cancelled lane
  // rather than counted done (its own ring still reads 100: it is closed).
  objective: { closed: pick(OBJECTIVE_STATUSES, "achieved", "missed", "archived"), cancelled: pick(OBJECTIVE_STATUSES, "missed") },
  // Legacy delivered spellings are still read as closed: older rows carry them.
  roadmap: { closed: [...pick(ROADMAP_STATUSES, "shipped"), ...ROADMAP_LEGACY_DELIVERED_STATUSES], cancelled: [] },
  // api schema/kernel.ts `specStatusEnum`: draft | ready | in_progress | complete (a pg
  // enum, so the api test asserts this word is one of its values).
  spec: { closed: ["complete"], cancelled: [] },
  retro: CEREMONY_SESSION,
  poker: CEREMONY_SESSION
};
var CLOSED_BY_KIND = new Map(
  Object.entries(TICKET_CLOSED_STATES).map(([kind, v]) => [kind, { closed: new Set(v.closed), cancelled: new Set(v.cancelled) }])
);
function norm(value) {
  return (value ?? "").trim().toLowerCase();
}
function hasTicketStatusVocabulary(kind) {
  return CLOSED_BY_KIND.has(norm(kind));
}
function isClosedTicketStatus(kind, status) {
  const vocab = CLOSED_BY_KIND.get(norm(kind));
  if (!vocab) return isClosedTaskStatus(status);
  return vocab.closed.has(norm(status)) || isCancelledTaskStatus(status);
}
function isCancelledTicketStatus(kind, status) {
  if (isCancelledTaskStatus(status)) return true;
  return CLOSED_BY_KIND.get(norm(kind))?.cancelled.has(norm(status)) ?? false;
}

// ../agent-loop/src/chatTicketHealth.ts
var CLAIMED_COMPLETE_PROGRESS_CAP = 75;
function isExcludedFromChatHealth(status, kind) {
  return isCancelledTicketStatus(kind, status);
}
function effectiveTicketProgress(status, progressPct, kind) {
  const raw = typeof progressPct === "number" && Number.isFinite(progressPct) ? progressPct : 0;
  if (isClosedTicketStatus(kind, status)) return Math.max(raw, 100);
  if (raw >= 100 && hasTicketStatusVocabulary(kind)) return CLAIMED_COMPLETE_PROGRESS_CAP;
  return raw;
}
function effectiveProgressPct(t) {
  return effectiveTicketProgress(t.status, t.progressPct, t.kind ?? null);
}
function rollupChatTicketHealth(tickets) {
  let done = 0;
  let total = 0;
  let weightedPct = 0;
  let counted = 0;
  let completedTickets = 0;
  for (const tk of tickets) {
    if (tk.exists === false) continue;
    if (isExcludedFromChatHealth(tk.status, tk.kind)) continue;
    const pct = effectiveProgressPct(tk);
    const weight = Number.isFinite(tk.total) && tk.total > 0 ? tk.total : 1;
    done += Number.isFinite(tk.done) ? tk.done : 0;
    total += weight;
    weightedPct += pct * weight;
    counted++;
    if (pct >= 100) completedTickets++;
  }
  if (counted === 0) {
    return { pct: tickets.length ? 100 : 0, done: 0, total: 0, openTickets: 0, completedTickets: 0 };
  }
  return {
    pct: Math.round(weightedPct / total),
    done,
    total,
    openTickets: counted - completedTickets,
    completedTickets
  };
}
function displayChatProgressPct(pct) {
  if (typeof pct !== "number" || !Number.isFinite(pct)) return null;
  return Math.min(100, Math.max(0, Math.round(pct)));
}
function chatProgressIsStale(row, tickets) {
  if (!row || row.ticketCount == null) return false;
  if (row.ticketCount !== tickets.length) return true;
  if (tickets.length === 0) return false;
  return displayChatProgressPct(row.ticketProgressPct) !== rollupChatTicketHealth(tickets).pct;
}

// ../agent-loop/src/reasoning.ts
var REASONING_TAG = "think(?:ing)?|thought|antthinking|scratchpad|reasoning";
var QUICK_TAG_RE = new RegExp(`<\\s*/?\\s*(?:${REASONING_TAG}|final)\\b`, "i");
var FINAL_TAG_RE = /<\s*\/?\s*final\b[^<>]*>/gi;
var REASONING_TAG_RE = new RegExp(`<\\s*(/?)\\s*(?:${REASONING_TAG})\\b[^<>]*>`, "gi");
function findCodeRegions(text) {
  const regions = [];
  const fencedRe = /(^|\n)(```|~~~)[^\n]*\n[\s\S]*?(?:(\n\2(?:\n|$))|$)/g;
  for (const match of text.matchAll(fencedRe)) {
    const lead = match[1] ?? "";
    const start = (match.index ?? 0) + lead.length;
    regions.push({ start, end: start + match[0].length - lead.length, unterminated: match[3] === void 0 });
  }
  const inlineRe = /`+(?:[^`\n]|\n(?![ \t]*\n))+`+/g;
  for (const match of text.matchAll(inlineRe)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const insideFenced = regions.some((r) => start >= r.start && end <= r.end);
    if (!insideFenced) regions.push({ start, end });
  }
  regions.sort((a, b) => a.start - b.start);
  return regions;
}
function isInsideCode(pos, regions) {
  return regions.some((r) => pos >= r.start && pos < r.end);
}
function codeRegionAt(pos, regions) {
  return regions.find((r) => pos >= r.start && pos < r.end);
}
function scanReasoning(text) {
  const regions = findCodeRegions(text);
  const spans = [];
  let kind = "answer";
  let start = 0;
  let contentStart = 0;
  REASONING_TAG_RE.lastIndex = 0;
  for (const match of text.matchAll(REASONING_TAG_RE)) {
    const idx = match.index ?? 0;
    const isClose = match[1] === "/";
    const region = codeRegionAt(idx, regions);
    if (region) {
      const releases = region.unterminated === true && kind === "thought" && isClose && region.start >= contentStart;
      if (!releases) continue;
      region.end = idx;
    }
    if (kind === "thought" && !isClose) continue;
    const after = idx + match[0].length;
    spans.push({ kind, start, contentStart, contentEnd: idx, end: isClose ? after : idx, unterminated: false });
    kind = isClose ? "answer" : "thought";
    start = isClose ? after : idx;
    contentStart = after;
  }
  spans.push({
    kind,
    start,
    contentStart,
    contentEnd: text.length,
    end: text.length,
    unterminated: kind === "thought"
  });
  return spans;
}
function splitReasoningSegments(text) {
  if (!text) return [];
  if (!QUICK_TAG_RE.test(text)) return [{ kind: "answer", content: text }];
  const cleaned = unwrapFinalTags(text);
  const segments = segmentsOf(cleaned, scanReasoning(cleaned));
  if (segments.length === 0) return [{ kind: "answer", content: text }];
  return stitchSplitSentence(promoteSwallowedAnswer(segments));
}
var EMPTY_TOOL_CALL_WRAPPER = /<([a-z][\w-]*:tool_call)\b[^<>]*>\s*<\/\1>/gi;
function segmentsOf(text, spans) {
  const out = [];
  for (const span of spans) {
    const raw = text.slice(span.contentStart, span.contentEnd);
    const content = (span.kind === "thought" ? raw.replace(EMPTY_TOOL_CALL_WRAPPER, "") : raw).trim();
    if (content) out.push({ kind: span.kind, content });
  }
  return out;
}
function unwrapFinalTags(text) {
  FINAL_TAG_RE.lastIndex = 0;
  if (!FINAL_TAG_RE.test(text)) {
    FINAL_TAG_RE.lastIndex = 0;
    return text;
  }
  FINAL_TAG_RE.lastIndex = 0;
  const regions = findCodeRegions(text);
  const cuts = [];
  for (const match of text.matchAll(FINAL_TAG_RE)) {
    const start = match.index ?? 0;
    if (!isInsideCode(start, regions)) cuts.push({ start, length: match[0].length });
  }
  let out = text;
  for (let i = cuts.length - 1; i >= 0; i--) {
    const cut = cuts[i];
    out = out.slice(0, cut.start) + out.slice(cut.start + cut.length);
  }
  return out;
}
var MAX_FRAGMENT_CHARS = 40;
var REPLY_OPENER = /^[A-Z0-9#*\-_>`[|("']/;
function isFragment(text) {
  return text.length > 0 && text.length <= MAX_FRAGMENT_CHARS && !REPLY_OPENER.test(text);
}
function promoteSwallowedAnswer(segments) {
  const answers = segments.filter((s) => s.kind === "answer");
  if (answers.length === 0) return segments;
  const answerText = answers.map((s) => s.content).join(" ").trim();
  if (!isFragment(answerText)) return segments;
  const thoughts = segments.filter((s) => s.kind === "thought");
  const richest = thoughts.reduce(
    (best, s) => !best || s.content.length > best.content.length ? s : best,
    null
  );
  if (!richest || richest.content.length <= answerText.length) return segments;
  const promoted = [{ kind: "answer", content: `${richest.content} ${answerText}`.trim() }];
  for (const s of thoughts) if (s !== richest) promoted.unshift(s);
  return promoted;
}
var UNFINISHED_TAIL = /[\p{L}\p{N},]$/u;
var LOWERCASE_OPENER = /^\p{Ll}/u;
function lastSentenceStart(text) {
  let cut = text.lastIndexOf("\n") + 1;
  for (const match of text.matchAll(/[.!?](?=\s)/g)) {
    const after = (match.index ?? 0) + 1;
    if (after > cut) cut = after;
  }
  return cut;
}
function stitchSplitSentence(segments) {
  const out = [...segments];
  for (let i = 1; i < out.length; i++) {
    const prev = out[i - 1];
    const cur = out[i];
    if (prev.kind !== "thought" || cur.kind !== "answer") continue;
    if (cur.content.length <= MAX_FRAGMENT_CHARS) continue;
    if (!LOWERCASE_OPENER.test(cur.content) || !UNFINISHED_TAIL.test(prev.content)) continue;
    const cut = lastSentenceStart(prev.content);
    const head = prev.content.slice(0, cut).trim();
    out[i] = { kind: "answer", content: `${prev.content.slice(cut).trim()} ${cur.content}` };
    if (head) {
      out[i - 1] = { kind: "thought", content: head };
    } else {
      out.splice(i - 1, 1);
      i -= 1;
    }
  }
  return out;
}
function answerTextOf(content) {
  return splitReasoningSegments(content).filter((s) => s.kind === "answer").map((s) => s.content).join("\n\n").trim();
}
function thoughtTextOf(content) {
  return splitReasoningSegments(content).filter((s) => s.kind === "thought").map((s) => s.content).join("\n\n").trim();
}

// ../agent-loop/src/chartSpec.ts
var FENCE2 = "```";
var CHART_FENCE_GUIDE = `Rich answers: besides prose, a reply may carry a fenced block that the chat draws inline. ${FENCE2}mermaid holds Mermaid source (flowchart, sequence, ER, gantt, ...). ${FENCE2}chart holds JSON for a 2D chart: {"type":"bar|line|area|pie|scatter","title":"Sales","x":"Quarter","y":"USD","categories":["Q1","Q2"],"series":[{"name":"2026","data":[3,5]}]}; line, area and scatter data may also be [x,y] pairs. ${FENCE2}chart3d holds JSON for a 3D chart the reader can drag to rotate: {"type":"bar3d|scatter3d|surface","title":"Load","x":"Hour","y":"Day","z":"Requests","data":[[1,2],[3,4]]}; bar3d and surface take a grid of rows, scatter3d takes [[x,y,z],...] points. Rules: strict JSON only (no comments, no trailing commas), finite numbers, at most 5000 numbers, one block per idea, and one sentence saying what it shows. Chart only data you actually have; never invent figures.`;

// ../agent-loop/src/index.ts
function brainMessageAnchorId(messageId) {
  return `bf-msg-${messageId}`;
}

// src/Markdown.tsx
var import_jsx_runtime = require("react/jsx-runtime");
var DEFAULT_LABELS = { copy: "Copy", copied: "Copied", apply: "Apply", createFile: "Create file", thought: "Thought" };
function detectPath(code) {
  const first = code.split("\n", 1)[0] ?? "";
  const m = first.match(/(?:\/\/|#|<!--)\s*(?:path|file):\s*([^\s>]+)/i);
  return m ? m[1].trim() : "";
}
function isExternal(href) {
  return /^(https?:)?\/\//i.test(href) || href.startsWith("mailto:");
}
function CodeBlock({
  code,
  onApplyCode,
  onCreateFile,
  labels
}) {
  const [copied, setCopied] = (0, import_react.useState)(false);
  const copy = () => {
    void navigator.clipboard?.writeText(code).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      },
      () => {
      }
    );
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "bf-md__code", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "bf-md__code-actions", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "bf-md__code-btn", onClick: copy, children: copied ? labels.copied : labels.copy }),
      onApplyCode && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "bf-md__code-btn", onClick: () => onApplyCode(code), children: labels.apply }),
      onCreateFile && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "bf-md__code-btn", onClick: () => onCreateFile(detectPath(code), code), children: labels.createFile })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: code }) })
  ] });
}
function MarkdownInner({ content, onInternalLink, onApplyCode, onCreateFile, labels, fences }) {
  const lab = (0, import_react.useMemo)(() => ({ ...DEFAULT_LABELS, ...labels }), [labels]);
  const segments = (0, import_react.useMemo)(() => splitReasoningSegments(content), [content]);
  const components = {
    a({ href, children, ...rest }) {
      const target = href ?? "";
      if (target && !isExternal(target) && onInternalLink) {
        return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "a",
          {
            href: target,
            onClick: (e) => {
              e.preventDefault();
              onInternalLink(target);
            },
            ...rest,
            children
          }
        );
      }
      return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", { href: target, target: "_blank", rel: "noopener noreferrer", ...rest, children });
    },
    code(props) {
      const { className, children } = props;
      const raw = String(children ?? "");
      const text = raw.replace(/\n$/, "");
      const isBlock = className != null || raw.endsWith("\n");
      if (!isBlock) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { className: "bf-md__inline", children });
      const language = /language-([\w-]+)/.exec(className ?? "")?.[1]?.toLowerCase();
      const Fence = language && fences && Object.prototype.hasOwnProperty.call(fences, language) ? fences[language] : void 0;
      if (Fence) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Fence, { code: text });
      return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CodeBlock, { code: text, onApplyCode, onCreateFile, labels: lab });
    },
    pre({ children }) {
      return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_jsx_runtime.Fragment, { children });
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "bf-md", children: segments.map((segment, index) => segment.kind === "thought" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("details", { className: "bf-md__think", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("summary", { children: lab.thought }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "bf-md__think-body", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_react_markdown.default, { remarkPlugins: [import_remark_gfm.default], components, children: segment.content }) })
  ] }, `${segment.kind}-${index}`) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_react_markdown.default, { remarkPlugins: [import_remark_gfm.default], components, children: segment.content }, `${segment.kind}-${index}`)) });
}
var Markdown = import_react.default.memo(MarkdownInner);

// src/translation/TranslatableText.tsx
var import_react4 = require("react");

// src/translation/context.tsx
var import_react2 = require("react");

// ../code/src/hash/fnv.ts
var FNV_OFFSET_BASIS = 2166136261;
var FNV_PRIME = 16777619;
function fnv1a32(text, seed = FNV_OFFSET_BASIS) {
  let hash = seed >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return hash >>> 0;
}

// src/translation/translationCache.ts
var TRANSLATION_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1e3;
var TRANSLATION_CACHE_MAX_ENTRIES = 2e3;
var PRUNE_EVERY = 100;
function textFingerprint(text) {
  return `${text.length}.${fnv1a32(text).toString(36)}`;
}
function translationCacheKey(contentId, locale, text) {
  return `${contentId}|${locale}|${textFingerprint(text)}`;
}
function memoryTranslationCache() {
  const map = /* @__PURE__ */ new Map();
  return {
    get: async (key) => map.get(key),
    set: async (key, entry) => {
      map.set(key, entry);
    },
    clear: async () => {
      map.clear();
    }
  };
}
function retirableTranslationCache(inner) {
  let retired = false;
  return {
    get: (key) => inner.get(key),
    set: async (key, entry) => {
      if (!retired) await inner.set(key, entry);
    },
    clear: () => inner.clear(),
    retire: () => {
      retired = true;
    }
  };
}
function selectEvictions(rows, now, max = TRANSLATION_CACHE_MAX_ENTRIES) {
  const live = rows.filter((row) => now - row.at <= TRANSLATION_CACHE_TTL_MS);
  const expired = rows.filter((row) => now - row.at > TRANSLATION_CACHE_TTL_MS);
  const overflow = [...live].sort((a, b) => a.at - b.at).slice(0, Math.max(0, live.length - max));
  return [...expired, ...overflow].map((row) => row.key);
}
var DB_NAME = "bf-translation-cache";
var STORE = "kv";
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function request(db, mode, run) {
  return new Promise((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function prune(db, now) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const rows = [];
    const cursor = store.openCursor();
    cursor.onsuccess = () => {
      const at = cursor.result;
      if (at) {
        rows.push({ key: at.key, at: at.value?.at ?? 0 });
        at.continue();
        return;
      }
      for (const key of selectEvictions(rows, now)) store.delete(key);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
function indexedDbTranslationCache() {
  const memory = memoryTranslationCache();
  let db;
  let writes = 0;
  const open = () => {
    db ??= typeof indexedDB === "undefined" ? Promise.resolve(null) : openDb().then(async (handle) => {
      await prune(handle, Date.now()).catch(() => void 0);
      return handle;
    }, () => null);
    return db;
  };
  const strip = ({ at: _at, ...entry }) => entry;
  return {
    async get(key) {
      const hit = await memory.get(key);
      if (hit) return hit;
      try {
        const handle = await open();
        if (!handle) return void 0;
        const stored = await request(handle, "readonly", (s) => s.get(key));
        if (!stored) return void 0;
        if (Date.now() - (stored.at ?? 0) > TRANSLATION_CACHE_TTL_MS) {
          await request(handle, "readwrite", (s) => s.delete(key)).catch(() => void 0);
          return void 0;
        }
        const entry = strip(stored);
        await memory.set(key, entry);
        await request(handle, "readwrite", (s) => s.put({ ...entry, at: Date.now() }, key)).catch(() => void 0);
        return entry;
      } catch {
        return void 0;
      }
    },
    async set(key, entry) {
      await memory.set(key, entry);
      try {
        const handle = await open();
        if (!handle) return;
        await request(handle, "readwrite", (s) => s.put({ ...entry, at: Date.now() }, key));
        writes += 1;
        if (writes % PRUNE_EVERY === 0) await prune(handle, Date.now());
      } catch {
      }
    },
    async clear() {
      await memory.clear();
      try {
        const handle = await open();
        if (handle) await request(handle, "readwrite", (s) => s.clear());
      } catch {
      }
    }
  };
}
var shared;
function defaultTranslationCache() {
  return shared ??= indexedDbTranslationCache();
}

// src/translation/recentOutcomes.ts
var FAILED_OUTCOME_TTL_MS = 6e4;
var recentOutcomes = /* @__PURE__ */ new Map();
var recentOutcome = (key) => {
  const hit = recentOutcomes.get(key);
  if (!hit) return void 0;
  if (hit.until < Date.now()) {
    recentOutcomes.delete(key);
    return void 0;
  }
  return hit.outcome;
};
var clearRecentOutcomes = () => recentOutcomes.clear();
var rememberOutcome = (key, outcome) => {
  if (recentOutcomes.size > 500) recentOutcomes.clear();
  recentOutcomes.set(key, { until: Date.now() + FAILED_OUTCOME_TTL_MS, outcome });
};

// src/spend/format.ts
function formatUsd(usd, locale) {
  const abs = Math.abs(usd);
  if (abs > 0 && abs < 0.01) {
    const tiny = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(0.01);
    return `${usd < 0 ? "\u2212" : ""}<${tiny}`;
  }
  const maxDigits = abs >= 100 ? 0 : 2;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: maxDigits,
    maximumFractionDigits: maxDigits
  }).format(usd);
}
function formatTokens(tokens, locale) {
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(tokens);
}
function formatPct(fraction) {
  return String(Math.round(fraction * 100));
}
function fill(template, values) {
  return template.replace(/\{(\w+)\}/g, (whole, key) => key in values ? String(values[key]) : whole);
}

// src/labelCatalog.ts
function stringsFrom(defaults, lookup, prefix = "") {
  const out = { ...defaults };
  for (const [key, fallback] of Object.entries(defaults)) {
    if (typeof fallback === "string") out[key] = lookup(`${prefix}${key}`) || fallback;
  }
  return out;
}
function bundleLookup(bundle, keyOf, format = String) {
  return (key, values) => {
    const bundleKey = keyOf(key);
    const text = bundleKey ? bundle[bundleKey] : void 0;
    if (!text) return void 0;
    if (!values) return text;
    const formatted = {};
    for (const [k, v] of Object.entries(values)) formatted[k] = typeof v === "number" ? format(v) : v;
    return fill(text, formatted);
  };
}

// src/translation/labels.ts
var DEFAULT_TRANSLATION_LABELS = {
  translatedFrom: "Translated from {language}",
  showOriginal: "Show original",
  showTranslation: "Show translation",
  translating: "Translating\u2026",
  needsTranslator: "Translation needs this browser's built-in translator",
  getTranslator: "Download"
};
var TRANSLATION_LABEL_FIELDS = Object.keys(DEFAULT_TRANSLATION_LABELS);
function translationLabelsFrom(lookup) {
  return stringsFrom(DEFAULT_TRANSLATION_LABELS, lookup, "translation.");
}

// src/translation/context.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
var TranslationContext = (0, import_react2.createContext)(null);
function TranslationProvider({ tasks, cloud, locale, cache: cache2, labels, openModelPicker, identity, children }) {
  const resolvedCache = cache2 === void 0 ? defaultTranslationCache() : cache2;
  const scopedCache = (0, import_react2.useMemo)(() => resolvedCache ? retirableTranslationCache(resolvedCache) : null, [resolvedCache, identity]);
  const lastIdentity = (0, import_react2.useRef)(identity);
  const lastScoped = (0, import_react2.useRef)(scopedCache);
  (0, import_react2.useLayoutEffect)(() => {
    if (lastScoped.current !== scopedCache) lastScoped.current?.retire();
    lastScoped.current = scopedCache;
    if (identity === void 0) return;
    if (lastIdentity.current !== identity && lastIdentity.current) {
      clearRecentOutcomes();
      void resolvedCache?.clear().catch(() => void 0);
    }
    lastIdentity.current = identity;
  }, [identity, resolvedCache, scopedCache]);
  const value = (0, import_react2.useMemo)(() => ({
    tasks,
    cloud,
    locale,
    cache: scopedCache,
    labels: { ...DEFAULT_TRANSLATION_LABELS, ...labels },
    ...openModelPicker ? { openModelPicker } : {}
  }), [tasks, cloud, locale, scopedCache, labels, openModelPicker]);
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(TranslationContext.Provider, { value, children });
}
function useTranslationContext() {
  return (0, import_react2.useContext)(TranslationContext);
}
var PickerScopeContext = (0, import_react2.createContext)(null);
function TranslationPickerScope({ openModelPicker, children }) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PickerScopeContext.Provider, { value: openModelPicker, children });
}
function usePickerOpener() {
  const scoped = (0, import_react2.useContext)(PickerScopeContext);
  const hosted = (0, import_react2.useContext)(TranslationContext)?.openModelPicker;
  return scoped ?? hosted;
}

// src/translation/engine.ts
var MIN_DETECT_CONFIDENCE = 0.6;
var baseLanguage = (code) => code.toLowerCase().split(/[-_]/)[0] ?? "";
function languageDisplayName(code, locale) {
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}
async function detectForeignLanguage(wiring, text) {
  const detected = wiring.tasks ? await wiring.tasks.detectLanguage(text).catch(() => null) : null;
  if (!detected) return { foreign: false, known: false };
  if (detected.confidence < MIN_DETECT_CONFIDENCE || baseLanguage(detected.lang) === baseLanguage(wiring.locale)) {
    return { foreign: false, known: true };
  }
  return { foreign: true, lang: detected.lang };
}
async function translateWithEngines(wiring, texts, from, signal) {
  const out = [];
  for (const text of texts) {
    if (signal?.aborted) return { ok: false, reason: "failed" };
    out.push(wiring.tasks ? await wiring.tasks.translate(text, { from, to: wiring.locale, ...signal ? { signal } : {} }).catch(() => null) : null);
  }
  const missing = out.flatMap((value, index) => value === null ? [index] : []);
  if (missing.length === 0) return { ok: true, texts: out };
  if (!wiring.cloud) return { ok: false, reason: "needs-device" };
  try {
    const cloud = await wiring.cloud(missing.map((i) => texts[i]), wiring.locale, from);
    for (const [slot, index] of missing.entries()) {
      const value = cloud[slot];
      if (typeof value !== "string") return { ok: false, reason: "failed" };
      out[index] = value;
    }
    return { ok: true, texts: out };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

// src/translation/useTranslatedText.ts
var import_react3 = require("react");
function useTranslatedText(text, contentId, enabled) {
  const ctx = useTranslationContext();
  const wiring = (0, import_react3.useRef)(ctx);
  wiring.current = ctx;
  const present = !!ctx;
  const tasks = ctx?.tasks ?? null;
  const cloud = ctx?.cloud ?? null;
  const locale = ctx?.locale ?? "";
  const cache2 = ctx?.cache ?? null;
  const [state, setState] = (0, import_react3.useState)({ status: "plain" });
  (0, import_react3.useEffect)(() => {
    const current = wiring.current;
    if (!current || !enabled || text.trim().length < 2) {
      setState({ status: "plain" });
      return void 0;
    }
    const ac = new AbortController();
    const live = () => !ac.signal.aborted;
    const key = translationCacheKey(contentId, locale, text);
    const remember = (entry) => {
      void cache2?.set(key, entry).catch(() => void 0);
    };
    const outcomeKey = cloud ? `${key}|cloud` : key;
    const recent = recentOutcome(outcomeKey);
    if (recent) {
      setState(recent);
      return void 0;
    }
    void (async () => {
      const hit = await cache2?.get(key).catch(() => void 0);
      if (!live()) return;
      if (hit) {
        setState(hit.kind === "plain" ? { status: "plain" } : { status: "translated", text: hit.text, from: hit.from });
        return;
      }
      const verdict = await detectForeignLanguage(current, text);
      if (!live()) return;
      if (!verdict.foreign) {
        if (verdict.known) remember({ kind: "plain" });
        setState({ status: "plain" });
        return;
      }
      setState({ status: "pending" });
      const result = await translateWithEngines(current, [text], verdict.lang, ac.signal);
      if (!live()) return;
      if (!result.ok) {
        const outcome = result.reason === "needs-device" ? { status: "needs-device", from: verdict.lang } : { status: "failed" };
        rememberOutcome(outcomeKey, outcome);
        setState(outcome);
        return;
      }
      remember({ kind: "translated", from: verdict.lang, text: result.texts[0] });
      setState({ status: "translated", text: result.texts[0], from: verdict.lang });
    })();
    return () => ac.abort();
  }, [present, tasks, cloud, locale, cache2, enabled, text, contentId]);
  return state;
}

// src/translation/TranslatableText.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
function useEverVisible(ref, active) {
  const [seen, setSeen] = (0, import_react4.useState)(false);
  (0, import_react4.useEffect)(() => {
    if (seen || !active) return void 0;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return void 0;
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setSeen(true);
        io.disconnect();
      }
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen, active, ref]);
  return seen;
}
var plainText = (text) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "bf-tr__text", children: text });
function TranslatableText({ text, contentId, enabled = true, render = plainText }) {
  const ctx = useTranslationContext();
  const openModelPicker = usePickerOpener();
  const ref = (0, import_react4.useRef)(null);
  const visible = useEverVisible(ref, !!ctx && enabled);
  const state = useTranslatedText(text, contentId, visible && enabled);
  const [original, setOriginal] = (0, import_react4.useState)(false);
  if (!ctx || !enabled) return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(import_jsx_runtime3.Fragment, { children: render(text) });
  const { labels, locale } = ctx;
  const shown = state.status === "translated" && !original ? state.text : text;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "bf-tr", ref, children: [
    render(shown),
    state.status === "pending" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "bf-tr__meta", "aria-busy": "true", children: labels.translating }),
    state.status === "translated" && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "bf-tr__meta", children: [
      labels.translatedFrom.replace("{language}", languageDisplayName(state.from, locale)),
      " \xB7 ",
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "bf-tr__link", onClick: () => setOriginal((v) => !v), "aria-pressed": original, children: original ? labels.showTranslation : labels.showOriginal })
    ] }),
    state.status === "needs-device" && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "bf-tr__meta", children: [
      labels.needsTranslator,
      openModelPicker && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
        " \xB7 ",
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "bf-tr__link", onClick: openModelPicker, children: labels.getTranslator })
      ] })
    ] })
  ] });
}

// src/translation/batcher.ts
var TRANSLATE_BATCH_MAX = 20;
var TRANSLATE_BATCH_WINDOW_MS = 40;
function createTranslateBatcher(send, max = TRANSLATE_BATCH_MAX) {
  const queues = /* @__PURE__ */ new Map();
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    const groups = [...queues.values()];
    queues.clear();
    for (const group of groups) {
      const unique = [...new Set(group.waiters.map((w) => w.text))];
      for (let i = 0; i < unique.length; i += max) {
        const chunk = unique.slice(i, i + max);
        const waiting = group.waiters.filter((w) => chunk.includes(w.text));
        send(chunk, group.to, group.from).then(
          (out) => {
            for (const w of waiting) {
              const translated = out[chunk.indexOf(w.text)];
              if (typeof translated === "string") w.resolve(translated);
              else w.reject(new Error("translate: short response"));
            }
          },
          (err) => {
            for (const w of waiting) w.reject(err);
          }
        );
      }
    }
  };
  return (texts, to, from) => {
    const key = `${to}|${from ?? ""}`;
    let group = queues.get(key);
    if (!group) {
      group = { to, ...from ? { from } : {}, waiters: [] };
      queues.set(key, group);
    }
    const target = group;
    const pending = texts.map((text) => new Promise((resolve, reject) => {
      target.waiters.push({ text, resolve, reject });
    }));
    if (!scheduled) {
      scheduled = true;
      setTimeout(flush, TRANSLATE_BATCH_WINDOW_MS);
    }
    return Promise.all(pending);
  };
}

// src/translation/cloudTranslate.ts
function createCloudTranslate(request2) {
  const batched = createTranslateBatcher(async (texts, to, from) => {
    const { translations } = await request2({ texts, to, from });
    return translations;
  });
  return (texts, to, from) => from ? batched(texts, to, from) : Promise.reject(new Error("translate: the source language is required"));
}

// src/timelineModel.ts
var import_builderforce_brain_embedded2 = require("@seanhogg/builderforce-brain-embedded");

// src/timelineModelMoves.ts
var DEFAULT_MODEL_MOVE_LABELS = {
  modelMovePacked: "Conversation fitted to {models} \u2014 {dropped} earlier messages {how}, ~{tokens} tokens",
  modelMoveVerbatim: "Conversation handed to {models} in full, ~{tokens} tokens",
  modelMoveOverWindow: "It is still larger than the model\u2019s context window.",
  modelMoveHowSummarized: "summarized",
  modelMoveHowRecalled: "replaced by recalled memory",
  modelMoveHowElided: "left out",
  modelMoveLocalFallback: "{from} could not take this turn \u2014 {to} answered it",
  modelMoveHint: "The run moved to another model, so the conversation was fitted to that model\u2019s context window."
};
var MODEL_MOVE_STEP_LABELS = ["llm.handoff", "llm.local_fallback"];
var str = (v) => typeof v === "string" && v.length > 0 ? v : void 0;
var num = (v) => typeof v === "number" && Number.isFinite(v) ? v : 0;
function modelMoveOf(label, args) {
  if (!MODEL_MOVE_STEP_LABELS.includes(label) || !args || typeof args !== "object") return null;
  const a = args;
  const to = str(a.to);
  if (!to) return null;
  const from = str(a.from);
  if (label === "llm.local_fallback") return from ? { kind: "localFallback", from, to } : null;
  const dropped = num(a.dropped);
  if (dropped <= 0) return { kind: "verbatim", ...from ? { from } : {}, to, tokens: num(a.estimatedTokens) };
  const how = a.summarized === true ? "summarized" : a.recalled === true ? "recalled" : "elided";
  return { kind: "packed", ...from ? { from } : {}, to, dropped, how, tokens: num(a.estimatedTokens), fits: a.fits !== false };
}
function modelMoveLine(move, labels) {
  if (move.kind === "localFallback") {
    return labels.modelMoveLocalFallback.replace("{from}", move.from).replace("{to}", move.to);
  }
  const models = move.from ? `${move.from} \u2192 ${move.to}` : move.to;
  if (move.kind === "verbatim") {
    return labels.modelMoveVerbatim.replace("{models}", models).replace("{tokens}", String(move.tokens));
  }
  const how = move.how === "summarized" ? labels.modelMoveHowSummarized : move.how === "recalled" ? labels.modelMoveHowRecalled : labels.modelMoveHowElided;
  const line3 = labels.modelMovePacked.replace("{models}", models).replace("{dropped}", String(move.dropped)).replace("{how}", how).replace("{tokens}", String(move.tokens));
  return move.fits ? line3 : `${line3}. ${labels.modelMoveOverWindow}`;
}

// src/timeline/retryStep.ts
var RETRY_STEP_LABEL = "run.retry";
var DEFAULT_RETRY_LABELS = {
  retryTruncated: "Response hit the output limit \u2014 retrying in smaller steps ({attempt} of {max})",
  retryMalformed: "Unreadable tool call \u2014 asking again ({attempt} of {max})"
};
var count = (v) => typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
function retryOf(result) {
  if (!result || typeof result !== "object") return null;
  const r = result;
  if (r.reason !== "truncated" && r.reason !== "malformed") return null;
  const attempt = count(r.attempt);
  if (attempt === 0) return null;
  return { reason: r.reason, attempt, max: Math.max(count(r.max), attempt) };
}
function retryLine(retry, labels) {
  const template = retry.reason === "truncated" ? labels.retryTruncated : labels.retryMalformed;
  return template.replace("{attempt}", String(retry.attempt)).replace("{max}", String(retry.max));
}

// src/attachments/safeUrl.ts
var ALLOWED = /* @__PURE__ */ new Set(["https:", "http:", "data:", "blob:"]);
function safeAttachmentUrl(url) {
  if (!url) return void 0;
  const trimmed = url.trim();
  if (!trimmed) return void 0;
  let protocol;
  try {
    protocol = new URL(trimmed, "https://relative.invalid/").protocol.toLowerCase();
  } catch {
    return void 0;
  }
  return ALLOWED.has(protocol) ? trimmed : void 0;
}

// src/timelineNodes.ts
var import_builderforce_brain_embedded = require("@seanhogg/builderforce-brain-embedded");
function answerChipsOf(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((c) => !!c && typeof c === "object" && typeof c.labelKey === "string" && typeof c.command === "string");
}
var LEARN_SKIP_REASONS = ["not-attached", "not-seeded", "frozen"];
function isLearnSkipReason(v) {
  return typeof v === "string" && LEARN_SKIP_REASONS.includes(v);
}
var PENDING_USER_KEY = "pending-user";
function pendingUserNode(text) {
  const message = { id: -1, role: "user", content: text, metadata: null, seq: Number.MAX_SAFE_INTEGER, createdAt: "" };
  return { key: PENDING_USER_KEY, kind: "user", ts: Number.MAX_SAFE_INTEGER, order: 0, message, text, images: [] };
}
var ORDER = {
  user: 0,
  recall: 1,
  memoryAnswer: 1,
  thinking: 2,
  assistant: 3,
  // An activity line reports what happened AFTER the turn that triggered it, so it sorts
  // with the tool steps rather than ahead of the narration.
  activity: 4,
  tool: 4,
  modelMove: 4,
  retry: 4,
  compacted: 4,
  learn: 5,
  reconcile: 6,
  error: 7,
  streaming: 8
};
var TRACE_RANK = ORDER.tool;
function parseTs(iso, fallback) {
  if (!iso) return fallback;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : fallback;
}
function attachmentsOf(message) {
  if (!message.metadata) return [];
  try {
    const meta = JSON.parse(message.metadata);
    return Array.isArray(meta.attachments) ? meta.attachments : [];
  } catch {
    return [];
  }
}
var ATTACHED_LINE = /^\[Attached:\s*(.+?)\]\((.*)\)\s*$/;
function attachedLinks(text) {
  const links = [];
  for (const line3 of text.split("\n")) {
    const m = line3.match(ATTACHED_LINE);
    const href = m ? safeAttachmentUrl(m[2]) : void 0;
    if (m && href) links.push({ name: m[1].trim(), href });
  }
  return links;
}
function keyTail(href) {
  const path = href.split(/[?#]/)[0] ?? "";
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}
function linkFor(a, links, claimed) {
  const byKey = a.key ? links.findIndex((l, i) => !claimed.has(i) && keyTail(l.href).endsWith(`/${a.key}`)) : -1;
  const index = byKey >= 0 ? byKey : links.findIndex((l, i) => !claimed.has(i) && l.name === a.name.trim());
  if (index < 0) return void 0;
  claimed.add(index);
  return links[index].href;
}
function stripAttachmentRefs(text, names) {
  if (names.size === 0) return text;
  return text.split("\n").filter((line3) => {
    const m = line3.match(ATTACHED_LINE);
    return !(m && names.has(m[1].trim()));
  }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
function userAttachmentsOf(message) {
  const recorded = attachmentsOf(message).filter((a) => a && typeof a.name === "string");
  if (recorded.length === 0) return { images: [], files: [] };
  const links = attachedLinks(message.content);
  const claimed = /* @__PURE__ */ new Set();
  const images = [];
  const files = [];
  for (const a of recorded) {
    const href = linkFor(a, links, claimed);
    const facts = { ...a.key ? { key: a.key } : {}, ...a.type ? { type: a.type } : {}, ...href ? { href } : {} };
    const imageUrl = safeAttachmentUrl(a.imageUrl);
    if (imageUrl) images.push({ url: imageUrl, name: a.name, ...facts });
    else files.push({ name: a.name, ...facts });
  }
  return { images, files };
}
function stepNode(step, ts, key) {
  switch (step.category) {
    case "tool":
      return { key, kind: "tool", ts, order: ORDER.tool, label: step.label, args: step.args, result: step.result, isError: !!step.isError, durationMs: step.durationMs };
    case "error":
      return { key, kind: "error", ts, order: ORDER.error, label: step.label, message: typeof step.result === "string" ? step.result : JSON.stringify(step.result ?? "") };
    case "recall": {
      const r = step.result ?? {};
      if (r.skippedLlm === true || step.label === "memory.answer" || step.label === "evermind.answer") {
        const source = r.source === "evermind" || step.label === "evermind.answer" ? "evermind" : r.source === "symbol-index" || r.source === "symbols.where-defined" ? "symbol-index" : r.route === "answer" && step.label !== "memory.answer" ? "prefetch" : "qa-cache";
        const chips = answerChipsOf(r.chips);
        return {
          key,
          kind: "memoryAnswer",
          ts,
          order: ORDER.memoryAnswer,
          source,
          version: typeof r.version === "number" && r.version > 0 ? r.version : null,
          ...source === "prefetch" ? { actionId: step.label } : {},
          ...chips.length ? { chips } : {}
        };
      }
      return { key, kind: "recall", ts, order: ORDER.recall, version: typeof r.version === "number" ? r.version : 0, count: typeof r.count === "number" ? r.count : Array.isArray(r.items) ? r.items.length : 0, items: Array.isArray(r.items) ? r.items : [] };
    }
    case "learn": {
      const r = step.result ?? {};
      const skipped = r.skipped && isLearnSkipReason(r.reason) ? r.reason : void 0;
      const targets = Array.isArray(r.targets) ? r.targets : void 0;
      return { key, kind: "learn", ts, order: ORDER.learn, version: typeof r.version === "number" ? r.version : 0, ...skipped ? { skipped } : {}, ...targets ? { targets } : {} };
    }
    case "reconcile": {
      const r = step.result ?? {};
      return { key, kind: "reconcile", ts, order: ORDER.reconcile, version: typeof r.version === "number" ? r.version : 0, count: typeof r.count === "number" ? r.count : 0 };
    }
    case "message": {
      if (step.label === COMPACTED_STEP) {
        const dropped = step.args?.droppedMessages;
        return { key, kind: "compacted", ts, order: ORDER.compacted, message: null, count: typeof dropped === "number" ? dropped : 0, note: "" };
      }
      if (step.label === RETRY_STEP_LABEL) {
        const retry = retryOf(step.result);
        return retry ? { key, kind: "retry", ts, order: ORDER.retry, ...retry } : null;
      }
      const move = modelMoveOf(step.label, step.args);
      return move ? { key, kind: "modelMove", ts, order: ORDER.modelMove, move } : null;
    }
    default:
      return null;
  }
}
var COMPACTED_STEP = "context.compacted";
var MARKER_SKEW_MS = 6e4;
function withoutCoveredFolds(nodes) {
  const markers = nodes.filter((n2) => n2.kind === "compacted" && n2.message).map((n2) => n2.ts);
  if (markers.length === 0) return nodes;
  return nodes.filter((n2) => !(n2.kind === "compacted" && !n2.message && markers.some((t) => t >= n2.ts - MARKER_SKEW_MS)));
}
var traceDerived = /* @__PURE__ */ new WeakMap();
function traceNode(ev, index, step) {
  const hit = traceDerived.get(ev);
  if (hit && hit.index === index && hit.step === step) return hit.node;
  const ts = parseTs(ev.ts, 1e15 + index);
  const node = ev.category === "llm" ? { key: `trace-${index}`, kind: "thinking", ts, order: ORDER.thinking, durationMs: ev.ttftMs ?? ev.durationMs, step } : stepNode({ category: ev.category, label: ev.label, args: ev.args, result: ev.result, isError: ev.isError, durationMs: ev.durationMs }, ts, `trace-${index}`);
  traceDerived.set(ev, { index, step, node });
  return node;
}
var derived = /* @__PURE__ */ new WeakMap();
function messageNode(message, index) {
  const hit = derived.get(message);
  if (hit) return hit;
  const out = deriveMessageNode(message, index);
  derived.set(message, out);
  return out;
}
function deriveMessageNode(message, index) {
  const key = `msg-${message.id}`;
  const ts = parseTs(message.createdAt, index);
  if (message.role === "user") {
    const { images, files } = userAttachmentsOf(message);
    const names = new Set([...images.map((im) => im.name), ...files.map((f) => f.name)].filter((n2) => !!n2).map((n2) => n2.trim()));
    const text = stripAttachmentRefs(message.content, names);
    return { node: { key, kind: "user", ts, order: ORDER.user, message, text, images, ...files.length > 0 ? { files } : {} } };
  }
  if ((0, import_builderforce_brain_embedded.isStepMessage)(message)) {
    const parsed = (0, import_builderforce_brain_embedded.parseStepMessage)(message.metadata);
    if (!parsed) return { node: null };
    return {
      node: stepNode(parsed.step, parseTs(parsed.tsIso, ts), key),
      stepSig: (0, import_builderforce_brain_embedded.stepSig)(parsed.step.category, parsed.step.label, parsed.tsIso)
    };
  }
  const marker = (0, import_builderforce_brain_embedded.consolidationMarkerOf)(message);
  if (marker?.auto) {
    const note = message.content.startsWith(import_builderforce_brain_embedded.CONSOLIDATION_MARKER_PREFIX) ? message.content.slice(import_builderforce_brain_embedded.CONSOLIDATION_MARKER_PREFIX.length) : message.content;
    return { node: { key, kind: "compacted", ts, order: ORDER.compacted, message, count: marker.folded ?? 0, note } };
  }
  const activity = (0, import_builderforce_brain_embedded.parseChatActivity)(message);
  if (activity) {
    return { node: { key, kind: "activity", ts, order: ORDER.activity, message, activity, fallbackText: message.content } };
  }
  return { node: { key, kind: "assistant", ts, order: ORDER.assistant, message, text: message.content } };
}

// src/timelineModel.ts
function buildTimeline(input) {
  const nodes = buildSettledTimeline(input.messages, input.trace);
  const streaming = streamingNode(input.streamingText, input.isRunning);
  if (streaming) nodes.push(streaming);
  return nodes;
}
function buildSettledTimeline(messages, trace) {
  const nodes = [];
  const traceStepSigs = /* @__PURE__ */ new Set();
  for (const ev of trace) {
    if (ev.category !== "llm" && ev.category !== "message" || ev.label === RETRY_STEP_LABEL || modelMoveOf(ev.label, ev.args)) traceStepSigs.add((0, import_builderforce_brain_embedded2.stepSig)(ev.category, ev.label, ev.ts));
  }
  messages.forEach((message, i) => {
    const { node, stepSig: sig } = messageNode(message, i);
    if (node && !(sig && traceStepSigs.has(sig))) nodes.push(node);
  });
  const messageNodeCount = nodes.length;
  let step = 0;
  trace.forEach((ev, i) => {
    const node = traceNode(ev, i, step);
    if (ev.category === "llm") step++;
    if (node) nodes.push(node);
  });
  const rank = (n2, i) => i < messageNodeCount ? n2.order : TRACE_RANK;
  const sorted = nodes.map((node, i) => ({ node, i, rank: rank(node, i) })).sort((a, b) => a.node.ts - b.node.ts || a.rank - b.rank || a.i - b.i).map((e) => e.node);
  return withoutCoveredFolds(sorted);
}
function strandedReplyKey(nodes, isRunning) {
  if (isRunning) return null;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i];
    if (node.kind === "streaming" || node.kind === "user") return null;
    if (node.kind !== "assistant") continue;
    const text = node.text.trim();
    return text && !answerTextOf(node.text) ? node.key : null;
  }
  return null;
}
function streamingNode(streamingText, isRunning) {
  if (!isRunning || !streamingText.trim()) return null;
  return { key: "streaming", kind: "streaming", ts: Number.MAX_SAFE_INTEGER, order: ORDER.streaming, text: streamingText };
}
function formatDuration(ms) {
  if (ms == null || !Number.isFinite(ms)) return "0s";
  if (ms < 1e3) return `${Math.max(0, Math.round(ms / 1e3))}s`;
  if (ms < 6e4) return `${Math.round(ms / 1e3)}s`;
  const m = Math.floor(ms / 6e4);
  const s = Math.round(ms % 6e4 / 1e3);
  return s ? `${m}m ${s}s` : `${m}m`;
}
function formatPayload(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

// src/LiveActivity.tsx
var import_react5 = __toESM(require("react"), 1);
var import_builderforce_brain_embedded3 = require("@seanhogg/builderforce-brain-embedded");
var import_jsx_runtime4 = require("react/jsx-runtime");
var SLOW_AFTER_MS = 12e3;
var TICK_MS = 1e3;
var DEFAULT_LIVE_ACTIVITY_LABELS = {
  starting: "Starting\u2026",
  thinking: "Thinking\u2026",
  writing: "Writing the reply\u2026",
  composing: "Composing a {tool} call\u2026",
  composed: " \u2014 {bytes} so far",
  tool: "Running {tool}",
  awaiting: "Waiting for you to approve {tool}",
  finishing: "Wrapping up\u2026",
  on: " on {target}",
  step: "step {step}",
  slow: "Still working \u2014 {elapsed} elapsed",
  ariaLabel: "Current activity"
};
function formatElapsed(ms) {
  const total = Math.max(0, Math.floor(ms / 1e3));
  if (total < 60) return `${total}s`;
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}
var PHASE_GLYPH = {
  starting: "\u25C7",
  thinking: "\u25CD",
  writing: "\u258D",
  composing: "\u270E",
  tool: "\u27F3",
  awaiting: "\u23F8",
  finishing: "\u25C6"
};
function phaseLine(activity, labels) {
  const tool = activity.label ?? "";
  if (activity.phase === "composing") {
    const composing = labels.composing.replace("{tool}", tool);
    return activity.bytes != null ? `${composing}${labels.composed.replace("{bytes}", (0, import_builderforce_brain_embedded3.formatBytes)(activity.bytes))}` : composing;
  }
  const base = activity.phase === "starting" ? labels.starting : activity.phase === "thinking" ? labels.thinking : activity.phase === "writing" ? labels.writing : activity.phase === "finishing" ? labels.finishing : activity.phase === "awaiting" ? labels.awaiting.replace("{tool}", tool) : labels.tool.replace("{tool}", tool);
  return activity.detail ? `${base}${labels.on.replace("{target}", activity.detail)}` : base;
}
function LiveActivityInner({ activity, isRunning, labels: partial, model, modelTitle }) {
  const labels = { ...DEFAULT_LIVE_ACTIVITY_LABELS, ...partial };
  const [fallbackStart, setFallbackStart] = (0, import_react5.useState)(() => isRunning ? Date.now() : null);
  (0, import_react5.useEffect)(() => {
    setFallbackStart((prev) => isRunning ? prev ?? Date.now() : null);
  }, [isRunning]);
  const live = activity ?? (isRunning && fallbackStart != null ? { phase: "starting", startedAt: fallbackStart, step: 0 } : null);
  const [now, setNow] = (0, import_react5.useState)(() => Date.now());
  const startedAt = live?.startedAt;
  (0, import_react5.useEffect)(() => {
    if (startedAt == null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, [startedAt]);
  if (!live) return null;
  const elapsed = Math.max(0, now - live.startedAt);
  const slow = elapsed >= SLOW_AFTER_MS;
  const waiting = live.phase === "awaiting";
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
    "li",
    {
      className: `bf-tl__item bf-tl__item--live bf-tl__item--live-${live.phase}`,
      "aria-live": "polite",
      "aria-label": labels.ariaLabel,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: `bf-tl__dot ${waiting ? "bf-tl__dot--muted" : "bf-tl__dot--working"}`, "aria-hidden": true, children: PHASE_GLYPH[live.phase] }) }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "bf-tl__body", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "bf-tl__live-head", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: `bf-tl__live-line${waiting ? "" : " bf-tl__live-line--shimmer"}`, children: phaseLine(live, labels) }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "bf-tl__live-elapsed", children: formatElapsed(elapsed) }),
            live.step > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "bf-tl__live-step", children: labels.step.replace("{step}", String(live.step)) }),
            model && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "bf-tl__live-model", title: modelTitle ?? model, children: model })
          ] }),
          !waiting && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "bf-tl__live-bar", "aria-hidden": true, children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "bf-tl__live-bar-fill" }) }),
          slow && !waiting && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "bf-tl__live-slow", children: labels.slow.replace("{elapsed}", formatElapsed(elapsed)) })
        ] })
      ]
    }
  );
}
var LiveActivity = import_react5.default.memo(LiveActivityInner);

// src/ModelMoveStep.tsx
var import_react6 = require("react");
var import_jsx_runtime5 = require("react/jsx-runtime");
function ModelMoveStepInner({ move, labels }) {
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("li", { className: "bf-tl__item bf-tl__item--memory", children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "bf-tl__dot bf-tl__dot--muted", children: "\u21C4" }) }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "bf-tl__body", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "bf-tl__memory-line", title: labels.modelMoveHint, children: modelMoveLine(move, labels) }) })
  ] });
}
var ModelMoveStep = (0, import_react6.memo)(ModelMoveStepInner);

// src/timeline/labels.ts
var import_builderforce_brain_embedded5 = require("@seanhogg/builderforce-brain-embedded");

// src/askUser.tsx
var import_react7 = require("react");
var import_builderforce_brain_embedded4 = require("@seanhogg/builderforce-brain-embedded");
var import_jsx_runtime6 = require("react/jsx-runtime");
var DEFAULT_ASK_USER_LABELS = {
  askSubmit: "Send",
  askAnswered: "Answered",
  askPending: "Answer needed",
  askJumpTo: "Show in conversation",
  askDismiss: "Dismiss"
};
function QuestionCard({
  payload,
  labels,
  onAnswer,
  anchorId
}) {
  const lab = (0, import_react7.useMemo)(() => ({ ...DEFAULT_ASK_USER_LABELS, ...labels }), [labels]);
  const [answered, setAnswered] = (0, import_react7.useState)(null);
  const [checked, setChecked] = (0, import_react7.useState)(() => /* @__PURE__ */ new Set());
  const multi = payload.multiSelect === true;
  const commit = (answer) => {
    if (answered || !answer.trim()) return;
    setAnswered(answer);
    onAnswer(answer);
  };
  const toggle = (i) => {
    setChecked((cur) => {
      const next = new Set(cur);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  };
  const submitMulti = () => {
    const picks = payload.options.filter((_, i) => checked.has(i)).map((o) => o.label);
    if (picks.length) commit(picks.join(", "));
  };
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { id: anchorId, className: `bf-qcard${answered ? " bf-qcard--done" : ""}`, role: "group", "aria-label": payload.question, children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "bf-qcard__q", children: payload.question }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "bf-qcard__opts", children: payload.options.map(
      (opt, i) => multi ? /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("label", { className: `bf-qcard__opt bf-qcard__opt--check${checked.has(i) ? " is-checked" : ""}`, children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          "input",
          {
            type: "checkbox",
            className: "bf-qcard__cb",
            checked: checked.has(i),
            disabled: !!answered,
            onChange: () => toggle(i)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "bf-qcard__opt-body", children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "bf-qcard__opt-label", children: opt.label }),
          opt.description && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "bf-qcard__opt-desc", children: opt.description })
        ] })
      ] }, i) : /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
        "button",
        {
          type: "button",
          className: "bf-qcard__opt bf-qcard__opt--btn",
          disabled: !!answered,
          onClick: () => commit(opt.label),
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "bf-qcard__opt-label", children: opt.label }),
            opt.description && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "bf-qcard__opt-desc", children: opt.description })
          ]
        },
        i
      )
    ) }),
    multi && !answered && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "bf-qcard__submit", disabled: checked.size === 0, onClick: submitMulti, children: lab.askSubmit }),
    answered && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "bf-qcard__answered", children: `${lab.askAnswered}: ${answered}` })
  ] });
}
function PendingQuestionBanner({
  payload,
  labels,
  onAnswer,
  onReveal
}) {
  const lab = (0, import_react7.useMemo)(() => ({ ...DEFAULT_ASK_USER_LABELS, ...labels }), [labels]);
  const [closed, setClosed] = (0, import_react7.useState)(false);
  if (closed) return null;
  const answer = (choice) => {
    setClosed(true);
    onAnswer(choice);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "bf-qpend", role: "region", "aria-label": lab.askPending, children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "bf-qpend__bar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "bf-qpend__badge", children: lab.askPending }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "bf-qpend__actions", children: [
        onReveal && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "bf-qpend__jump", onClick: onReveal, children: lab.askJumpTo }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          "button",
          {
            type: "button",
            className: "bf-qpend__close",
            "aria-label": lab.askDismiss,
            title: lab.askDismiss,
            onClick: () => setClosed(true),
            children: "\xD7"
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(QuestionCard, { payload, labels: lab, onAnswer: answer })
  ] });
}

// src/attachments/labels.ts
var DEFAULT_ATTACHMENT_PREVIEW_LABELS = {
  open: "Open preview",
  dialog: "Attachment preview",
  close: "Close preview",
  download: "Download",
  downloading: "Downloading\u2026",
  downloaded: "Saved",
  downloadFailed: "Download failed",
  noPreview: "No preview for this kind of file",
  image: "Image",
  unavailable: "This file is no longer available to download"
};
function attachmentPreviewLabels(overrides) {
  return overrides ? { ...DEFAULT_ATTACHMENT_PREVIEW_LABELS, ...overrides } : DEFAULT_ATTACHMENT_PREVIEW_LABELS;
}
function attachmentPreviewLabelsFrom(lookup) {
  return stringsFrom(DEFAULT_ATTACHMENT_PREVIEW_LABELS, lookup);
}

// src/timeline/labels.ts
var DEFAULT_TIMELINE_LABELS = {
  toolGroupCommands: "Ran commands ({count})",
  toolGroupUsed: "Used {tools} ({count})",
  toolGroupFailed: "{count} failed",
  toolGroupRetried: "{count} retried",
  toolGroupMemory: "Memory ({count})",
  ...DEFAULT_RETRY_LABELS,
  thinking: "Thinking\u2026",
  attachmentPreview: DEFAULT_ATTACHMENT_PREVIEW_LABELS,
  live: DEFAULT_LIVE_ACTIVITY_LABELS,
  thoughtFor: "Thought for {duration}",
  thought: "Thought",
  replyFromThought: "Recovered from the model's reasoning \u2014 the turn ended without a separate reply.",
  stoppedReply: "Stopped by you \u2014 this is what the model had written when you pressed Stop.",
  stoppedBeforeStart: "Stopped by you before the run started \u2014 nothing was done.",
  you: "You",
  assistant: "BuilderForce",
  subagentOf: "sub-agent of {owner}",
  ownerTag: "owner",
  input: "Input",
  output: "Output",
  error: "Error",
  loading: "Loading\u2026",
  empty: "Ask BuilderForce to build or change something.",
  copy: "Copy",
  copied: "Copied",
  replay: "Send again",
  rateUp: "Good response",
  rateDown: "Bad response",
  apply: "Apply",
  createFile: "Create file",
  preview: "Preview",
  noOutput: "No output",
  exitCode: "Exit {code}",
  askSubmit: DEFAULT_ASK_USER_LABELS.askSubmit,
  askAnswered: DEFAULT_ASK_USER_LABELS.askAnswered,
  accountOwn: "Your account",
  accountShared: "Shared pool",
  accountByoUnused: "Your connected account wasn't used",
  accountOnDevice: "On this device",
  ranOnEvermind: "Generated by this project's Evermind model",
  recallTitle: "Recalled {count} memories from Evermind v{version}",
  recallHint: "This project's self-learning Evermind recalled these prior learnings and grounded the answer on them.",
  memoryAnswerCache: "Answered from a saved reply \u2014 no model was called",
  memoryAnswerEvermind: "Answered by Evermind v{version} \u2014 no other model was called",
  memoryAnswerHint: "This project's memory already held an answer to this exact question, so it was replayed instead of running a model.",
  memoryAnswerSymbols: "Answered from the workspace symbol index \u2014 no model was called",
  memoryAnswerSymbolsHint: "The request only asked where these names are defined, and the symbol index resolved every one of them, so the definitions were listed instead of running a model.",
  learnTitle: "Contributed this turn to Evermind v{version}",
  learnHint: "This turn was contributed back to the project Evermind \u2014 it will be merged into the learned model.",
  learnSkippedTitle: "Not learned this turn \u2014 {reason}",
  learnSkippedHint: "This turn wasn't contributed to the project Evermind. \u201CLearning \u2014 Connected\u201D reflects the selected project's model, not whether this chat feeds it.",
  learnSkipReason: {
    "not-attached": "this chat isn\u2019t attached to a project",
    "not-seeded": "this project has no Evermind model yet",
    frozen: "this project\u2019s Evermind is frozen (read-only)"
  },
  learnTargetContributed: "Contributed to {name} (project #{projectId} v{version})",
  learnTargetSkipped: "Skipped {name} (project #{projectId}) \u2014 {reason}",
  reconcileTitle: "Reconciled {count} learned memories in Evermind v{version}",
  reconcileHint: "The answer restated these recalled learnings, so it updates them (write-through cognition).",
  contextCompacted: "Context auto-compacted: older steps summarized into a memory ({count})",
  contextCompactedHint: "The conversation outgrew its working budget, so the older part was summarized into a memory note the model keeps working from. Nothing is deleted from this transcript.",
  showEarlier: "Show earlier steps ({count})",
  showNewer: "Show newer steps ({count})",
  jumpToLatest: "Jump to latest",
  scrollToLatest: "Scroll to latest",
  ...DEFAULT_MODEL_MOVE_LABELS,
  activity: import_builderforce_brain_embedded5.DEFAULT_CHAT_ACTIVITY_LABELS
};

// src/timeline/useTranscriptScroll.ts
var import_react8 = require("react");
function useTranscriptScroll(autoScroll, revealMessage, conversationKey) {
  const scrollRef = (0, import_react8.useRef)(null);
  const contentRef = (0, import_react8.useRef)(null);
  const pinnedRef = (0, import_react8.useRef)(true);
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };
  (0, import_react8.useEffect)(() => {
    if (!autoScroll) return;
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    const stick = () => {
      if (pinnedRef.current) scroller.scrollTop = scroller.scrollHeight;
    };
    stick();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(stick);
    ro.observe(content);
    return () => ro.disconnect();
  }, [autoScroll]);
  const prevConversationRef = (0, import_react8.useRef)(void 0);
  (0, import_react8.useEffect)(() => {
    if (prevConversationRef.current === conversationKey) return;
    prevConversationRef.current = conversationKey;
    pinnedRef.current = true;
    const scroller = scrollRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [conversationKey]);
  (0, import_react8.useEffect)(() => {
    if (revealMessage == null) return;
    pinnedRef.current = false;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const jump = () => {
      const scroller = scrollRef.current;
      if (!scroller) return;
      const target = document.getElementById(brainMessageAnchorId(revealMessage.id));
      if (!target || !scroller.contains(target)) return;
      const sRect = scroller.getBoundingClientRect();
      const tRect = target.getBoundingClientRect();
      const delta = tRect.top - sRect.top - (sRect.height - tRect.height) / 2;
      scroller.scrollTo({ top: scroller.scrollTop + delta, behavior: reduce ? "auto" : "smooth" });
    };
    jump();
    const raf = requestAnimationFrame(jump);
    const later = window.setTimeout(jump, 80);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(later);
    };
  }, [revealMessage]);
  return { scrollRef, contentRef, onScroll };
}

// src/timeline/useRenderWindow.ts
var import_react9 = require("react");
var TIMELINE_PAGE_SIZE = 150;
var REVEAL_LEAD = 10;
function renderRange(keys, anchor, revealIndex) {
  const length = keys.length;
  const newest = Math.max(0, length - TIMELINE_PAGE_SIZE);
  const at = (key) => key === null ? -1 : keys.indexOf(key);
  const anchoredStart = at(anchor.startKey);
  const anchoredEnd = at(anchor.endKey);
  const start = anchoredStart >= 0 ? Math.min(anchoredStart, newest) : newest;
  const end = anchoredEnd >= 0 ? Math.max(anchoredEnd + 1, Math.min(length, start + TIMELINE_PAGE_SIZE)) : length;
  if (revealIndex >= 0 && (revealIndex < start || revealIndex >= end)) {
    const from = Math.max(0, revealIndex - REVEAL_LEAD);
    return { start: from, end: Math.min(length, from + TIMELINE_PAGE_SIZE) };
  }
  return { start, end };
}
function lastStableKey(keys, end) {
  for (let i = end - 1; i >= 0; i--) if (keys[i] !== "streaming") return keys[i];
  return null;
}
var NEWEST = { startKey: null, endKey: null };
function useRenderWindow(nodes, conversationKey, reveal, scrollRef) {
  const [state, setState] = (0, import_react9.useState)(
    { conversation: conversationKey, anchor: NEWEST, seenReveal: null }
  );
  const keys = (0, import_react9.useMemo)(() => nodes.map((n2) => n2.key), [nodes]);
  let current = state;
  if (current.conversation !== conversationKey) {
    current = { conversation: conversationKey, anchor: NEWEST, seenReveal: current.seenReveal };
    setState(current);
  }
  const pending = reveal && reveal.nonce !== current.seenReveal ? reveal : null;
  if (pending) {
    const shown = renderRange(keys, current.anchor, -1);
    const inView = pending.index >= shown.start && pending.index < shown.end;
    const around = renderRange(keys, current.anchor, pending.index);
    current = {
      ...current,
      seenReveal: pending.nonce,
      anchor: inView ? current.anchor : { startKey: keys[around.start] ?? null, endKey: around.end >= keys.length ? null : lastStableKey(keys, around.end) }
    };
    setState(current);
  }
  const range = renderRange(keys, current.anchor, -1);
  const fromBottom = (0, import_react9.useRef)(null);
  const move = (0, import_react9.useCallback)((next, keepPlace) => {
    const el = scrollRef.current;
    if (keepPlace && el) fromBottom.current = el.scrollHeight - el.scrollTop;
    setState((prev) => ({ ...prev, conversation: conversationKey, anchor: next }));
  }, [scrollRef, conversationKey]);
  (0, import_react9.useLayoutEffect)(() => {
    const el = scrollRef.current;
    if (el && fromBottom.current != null) el.scrollTop = el.scrollHeight - fromBottom.current;
    fromBottom.current = null;
  }, [scrollRef, range.start]);
  const pinnedEnd = lastStableKey(keys, range.end);
  const earlier = range.start > 0 ? { count: Math.min(range.start, TIMELINE_PAGE_SIZE), show: () => move({ startKey: keys[Math.max(0, range.start - TIMELINE_PAGE_SIZE)] ?? null, endKey: pinnedEnd }, true) } : null;
  const atLatest = range.end >= keys.length;
  const newer = !atLatest ? {
    count: Math.min(keys.length - range.end, TIMELINE_PAGE_SIZE),
    show: () => {
      const end = range.end + TIMELINE_PAGE_SIZE;
      move(end >= keys.length ? NEWEST : { startKey: keys[range.start] ?? null, endKey: lastStableKey(keys, end) }, false);
    },
    latest: () => move(NEWEST, false)
  } : null;
  return { visible: nodes.slice(range.start, range.end), earlier, newer, atLatest, latest: () => move(NEWEST, false) };
}

// src/timeline/MessageRows.tsx
var import_react14 = require("react");

// src/timeline/MessageAttachments.tsx
var import_react12 = require("react");

// src/attachments/AttachmentPreview.tsx
var import_react10 = require("react");
var import_react_dom = require("react-dom");

// src/attachments/browserDownload.ts
function clickLink(href, name, newTab = false) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.rel = "noopener";
  if (newTab) a.target = "_blank";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}
function saveBlobAs(blob, name) {
  const objectUrl = URL.createObjectURL(blob);
  try {
    clickLink(objectUrl, name);
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }
}
function dataCopyOf(item) {
  const copy = safeAttachmentUrl(item.previewUrl);
  return copy?.startsWith("data:") ? copy : void 0;
}
async function browserDownload(item) {
  const url = safeAttachmentUrl(item.downloadUrl);
  if (!url) throw new Error("");
  if (url.startsWith("blob:") || url.startsWith("data:")) {
    clickLink(url, item.name);
    return true;
  }
  let res;
  try {
    res = await fetch(url, { credentials: "include" });
  } catch {
    const copy = dataCopyOf(item);
    clickLink(copy ?? url, item.name, !copy);
    return true;
  }
  if (!res.ok) {
    const copy = dataCopyOf(item);
    if (!copy) throw new Error("");
    clickLink(copy, item.name);
    return true;
  }
  saveBlobAs(await res.blob(), item.name);
  return true;
}

// src/attachments/types.ts
var isImageItem = (item) => !!item.previewUrl || !!item.type?.startsWith("image/");

// src/attachments/AttachmentPreview.tsx
var import_jsx_runtime7 = require("react/jsx-runtime");
function formatFileSize(bytes, locale) {
  const [value, unit] = bytes >= 1024 * 1024 ? [bytes / (1024 * 1024), "megabyte"] : bytes >= 1024 ? [bytes / 1024, "kilobyte"] : [bytes, "byte"];
  try {
    return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: 1 }).format(value);
  } catch {
    return `${Math.round(value * 10) / 10} ${unit === "megabyte" ? "MB" : unit === "kilobyte" ? "KB" : "B"}`;
  }
}
var FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
function PreviewPanel({ item, onClose, labels, download, locale }) {
  const panelRef = (0, import_react10.useRef)(null);
  const closeRef = (0, import_react10.useRef)(null);
  const [status, setStatus] = (0, import_react10.useState)({ kind: "idle" });
  const [broken, setBroken] = (0, import_react10.useState)(false);
  const alive = (0, import_react10.useRef)(true);
  (0, import_react10.useEffect)(() => () => {
    alive.current = false;
  }, []);
  (0, import_react10.useEffect)(() => {
    closeRef.current?.focus();
  }, []);
  (0, import_react10.useEffect)(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const trapTab = (e) => {
    if (e.key !== "Tab") return;
    const nodes = Array.from(panelRef.current?.querySelectorAll(FOCUSABLE) ?? []);
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  const onBackdrop = (e) => {
    if (e.target === e.currentTarget) onClose();
  };
  const save = (0, import_react10.useCallback)(async () => {
    setStatus({ kind: "busy" });
    try {
      const saved = await download(item);
      if (alive.current) setStatus(saved === false ? { kind: "idle" } : { kind: "done" });
    } catch (e) {
      const message = e instanceof Error && e.message ? e.message : labels.downloadFailed;
      if (alive.current) setStatus({ kind: "error", message });
    }
  }, [download, item, labels.downloadFailed]);
  const imageSrc = safeAttachmentUrl(item.previewUrl ?? (item.type?.startsWith("image/") ? item.downloadUrl : void 0));
  const showImage = isImageItem(item) && !!imageSrc && !broken;
  const meta = [item.type, item.size != null ? formatFileSize(item.size, locale) : null].filter(Boolean).join(" \xB7 ");
  const canDownload = !!item.downloadUrl;
  const note = status.kind === "done" ? labels.downloaded : status.kind === "error" ? status.message : canDownload ? "" : labels.unavailable;
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "bf-attp", onMouseDown: onBackdrop, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
    "div",
    {
      ref: panelRef,
      className: "bf-attp__panel",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": `${labels.dialog}: ${item.name}`,
      onKeyDown: trapTab,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "bf-attp__head", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "bf-attp__title", title: item.name, children: item.name }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { ref: closeRef, type: "button", className: "bf-attp__close", onClick: onClose, "aria-label": labels.close, title: labels.close, children: "\xD7" })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "bf-attp__body", children: showImage ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("img", { src: imageSrc, alt: item.name, className: "bf-attp__image", onError: () => setBroken(true) }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "bf-attp__file", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "bf-attp__glyph", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("svg", { viewBox: "0 0 24 24", width: "40", height: "40", fill: "none", stroke: "currentColor", strokeWidth: "1.5", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("path", { d: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("path", { d: "M14 3v5h5" })
          ] }) }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "bf-attp__filename", children: item.name }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "bf-attp__hint", children: labels.noPreview })
        ] }) }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "bf-attp__foot", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "bf-attp__info", children: [
            meta && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "bf-attp__meta", children: meta }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: `bf-attp__note${status.kind === "error" ? " bf-attp__note--error" : ""}`, role: "status", "aria-live": "polite", children: note })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              type: "button",
              className: "bf-attp__download",
              onClick: () => {
                void save();
              },
              disabled: !canDownload || status.kind === "busy",
              "aria-busy": status.kind === "busy",
              children: status.kind === "busy" ? labels.downloading : labels.download
            }
          )
        ] })
      ]
    }
  ) });
}
function AttachmentPreviewInner({ item, onClose, labels, download = browserDownload, locale }) {
  if (!item) return null;
  const panel = /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
    PreviewPanel,
    {
      item,
      onClose,
      labels: attachmentPreviewLabels(labels),
      download,
      locale
    },
    `${item.key ?? ""}|${item.name}|${item.downloadUrl ?? item.previewUrl ?? ""}`
  );
  return typeof document !== "undefined" ? (0, import_react_dom.createPortal)(panel, document.body) : panel;
}
var AttachmentPreview = (0, import_react10.memo)(AttachmentPreviewInner);

// src/attachments/useAttachmentPreview.ts
var import_react11 = require("react");
function useAttachmentPreview() {
  const [item, setItem] = (0, import_react11.useState)(null);
  const trigger = (0, import_react11.useRef)(null);
  const open = (0, import_react11.useCallback)((next, from) => {
    trigger.current = from ?? null;
    setItem(next);
  }, []);
  const close = (0, import_react11.useCallback)(() => {
    setItem(null);
    const el = trigger.current;
    trigger.current = null;
    if (el && el.isConnected) el.focus();
  }, []);
  const replace = (0, import_react11.useCallback)((next) => setItem(next), []);
  return (0, import_react11.useMemo)(() => ({ item, open, close, replace }), [item, open, close, replace]);
}

// src/timeline/MessageAttachments.tsx
var import_jsx_runtime8 = require("react/jsx-runtime");
var durableUrl = (url) => url && !url.startsWith("blob:") ? url : void 0;
function attachmentDownloadUrl(href, preview) {
  const link = safeAttachmentUrl(href);
  const copy = safeAttachmentUrl(preview);
  return durableUrl(link) ?? durableUrl(copy) ?? link ?? copy;
}
var imageItem = (im, fallbackName) => ({
  name: im.name || fallbackName,
  ...im.type ? { type: im.type } : {},
  ...im.key ? { key: im.key } : {},
  ...safeAttachmentUrl(im.url) ? { previewUrl: im.url } : {},
  downloadUrl: attachmentDownloadUrl(im.href, im.url)
});
var fileItem = (f) => {
  const downloadUrl = attachmentDownloadUrl(f.href, void 0);
  return {
    name: f.name,
    ...f.type ? { type: f.type } : {},
    ...f.key ? { key: f.key } : {},
    ...downloadUrl ? { downloadUrl } : {}
  };
};
function MessageAttachmentsInner({ images, files, labels, download }) {
  const imageFallbackName = labels.image;
  const preview = useAttachmentPreview();
  if (images.length === 0 && files.length === 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(import_jsx_runtime8.Fragment, { children: [
    images.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { className: "bf-tl__images", children: images.map((im, i) => {
      const item = imageItem(im, imageFallbackName);
      return /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
        "button",
        {
          type: "button",
          className: "bf-tl__image-btn",
          "aria-haspopup": "dialog",
          "aria-label": `${labels.open}: ${item.name}`,
          title: item.name,
          onClick: (e) => preview.open(item, e.currentTarget),
          children: /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("img", { src: safeAttachmentUrl(im.url), alt: "", className: "bf-tl__image" })
        },
        i
      );
    }) }),
    files.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { className: "bf-tl__files", children: files.map((f, i) => {
      const item = fileItem(f);
      return /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
        "button",
        {
          type: "button",
          className: "bf-tl__file",
          "aria-haspopup": "dialog",
          "aria-label": `${labels.open}: ${f.name}`,
          title: f.name,
          onClick: (e) => preview.open(item, e.currentTarget),
          children: /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { className: "bf-tl__file-name", children: f.name })
        },
        i
      );
    }) }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(AttachmentPreview, { item: preview.item, onClose: preview.close, labels, download })
  ] });
}
var MessageAttachments = (0, import_react12.memo)(MessageAttachmentsInner);

// src/timeline/MessageRows.tsx
var import_builderforce_brain_embedded8 = require("@seanhogg/builderforce-brain-embedded");

// src/ParticipantBadge.tsx
var import_jsx_runtime9 = require("react/jsx-runtime");
function initialsOf(name) {
  const words = name.trim().replace(/[()[\]{}]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
var AVATAR_COLORS = ["#2563eb", "#7c3aed", "#db2777", "#dc2626", "#ea580c", "#0891b2", "#059669", "#4f46e5"];
function avatarColor(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = h * 31 + seed.charCodeAt(i) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}
function Avatar({ name, kind = "agent", size = 18, title, style }) {
  return /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(
    "span",
    {
      "aria-hidden": true,
      title: title ?? name,
      style: {
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        flex: `0 0 ${size}px`,
        borderRadius: kind === "human" ? "50%" : Math.round(size * 0.3),
        background: avatarColor(name),
        color: "#fff",
        fontSize: Math.max(8, Math.round(size * 0.44)),
        fontWeight: 700,
        lineHeight: 1,
        letterSpacing: "-0.02em",
        userSelect: "none",
        ...style
      },
      children: initialsOf(name)
    }
  );
}
function RecipientsBadge({ recipients, max = 3, size = 15 }) {
  if (recipients.length === 0) return null;
  const shown = recipients.slice(0, max);
  const extra = recipients.length - shown.length;
  const overlap = Math.round(size * 0.3);
  return /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("span", { title: recipients.map((r) => r.name).join(", "), style: { display: "inline-flex", alignItems: "center", gap: 4, minWidth: 0, opacity: 0.9 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { "aria-hidden": true, style: { opacity: 0.6 }, children: "\u2192" }),
    /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { style: { display: "inline-flex", alignItems: "center", flex: "0 0 auto" }, children: shown.map((r, i) => /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(
      Avatar,
      {
        name: r.name,
        kind: r.kind,
        size,
        style: i > 0 ? { marginLeft: -overlap, boxShadow: "0 0 0 1.5px var(--bf-surface, #1b1b1b)" } : void 0
      },
      `${r.kind}:${r.ref}`
    )) }),
    /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("span", { style: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: [
      shown.map((r) => r.name).join(", "),
      extra > 0 ? ` +${extra}` : ""
    ] })
  ] });
}

// src/timeline/dotIcon.ts
function dotIcon(kind, isError) {
  if (isError) return "\u2717";
  switch (kind) {
    case "user":
      return "\u203A";
    case "assistant":
      return "\u2726";
    case "thinking":
      return "\u2234";
    case "tool":
      return "\u2699";
    case "error":
      return "\u2717";
    case "recall":
    case "memoryAnswer":
    case "learn":
    case "reconcile":
      return "\u{1F9E0}";
    case "compacted":
      return "\u21CA";
    default:
      return "\u2022";
  }
}

// src/timeline/MessageActions.tsx
var import_builderforce_brain_embedded6 = require("@seanhogg/builderforce-brain-embedded");

// src/CopyButton.tsx
var import_react13 = require("react");
var import_jsx_runtime10 = require("react/jsx-runtime");
var CONFIRM_MS = 1500;
function CopyButton({ text, labels, icon = false }) {
  const [copied, setCopied] = (0, import_react13.useState)(false);
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
    "button",
    {
      type: "button",
      className: icon ? "bf-tl__act" : "bf-tl__copy",
      title: copied ? labels.copied : labels.copy,
      "aria-label": copied ? labels.copied : labels.copy,
      "data-state": copied ? "done" : void 0,
      onClick: (e) => {
        e.stopPropagation();
        void navigator.clipboard?.writeText(text).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), CONFIRM_MS);
          },
          () => {
          }
        );
      },
      children: icon ? /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { "aria-hidden": true, children: copied ? "\u2713" : "\u29C9" }) : copied ? labels.copied : labels.copy
    }
  );
}

// src/timeline/MessageActions.tsx
var import_jsx_runtime11 = require("react/jsx-runtime");
function MessageActions({
  message,
  role,
  text,
  labels,
  onReplay,
  onRunCommand,
  onRate,
  rating
}) {
  if (!text.trim()) return null;
  const commandRow = (0, import_builderforce_brain_embedded6.parseComposerCommandRow)(message);
  if (commandRow?.kind === "reply") return null;
  const replay = commandRow?.kind === "input" && onRunCommand ? () => onRunCommand(message.content) : onReplay ? () => onReplay(message, role) : void 0;
  const rate = (next) => (event) => {
    event.stopPropagation();
    onRate?.(message, rating === next ? 0 : next);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)(import_jsx_runtime11.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(CopyButton, { text, labels, icon: true }),
    replay && /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
      "button",
      {
        type: "button",
        className: "bf-tl__act",
        title: labels.replay,
        "aria-label": labels.replay,
        onClick: (e) => {
          e.stopPropagation();
          replay();
        },
        children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { "aria-hidden": true, children: "\u21BB" })
      }
    ),
    onRate && role === "assistant" && /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)(import_jsx_runtime11.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
        "button",
        {
          type: "button",
          className: "bf-tl__act",
          title: labels.rateUp,
          "aria-label": labels.rateUp,
          "aria-pressed": rating === 1,
          "data-state": rating === 1 ? "done" : void 0,
          onClick: rate(1),
          children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { "aria-hidden": true, children: "\u{1F44D}" })
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
        "button",
        {
          type: "button",
          className: "bf-tl__act",
          title: labels.rateDown,
          "aria-label": labels.rateDown,
          "aria-pressed": rating === -1,
          "data-state": rating === -1 ? "done" : void 0,
          onClick: rate(-1),
          children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { "aria-hidden": true, children: "\u{1F44E}" })
        }
      )
    ] })
  ] });
}

// src/timeline/ProvenanceChip.tsx
var import_builderforce_brain_embedded7 = require("@seanhogg/builderforce-brain-embedded");
var import_jsx_runtime12 = require("react/jsx-runtime");
function ProvenanceChip({
  prov,
  labels,
  identity
}) {
  const unused = prov.account === "shared_byo_unused";
  const served = (0, import_builderforce_brain_embedded7.servedModelLabel)(prov.model);
  const account = served.hostedFromHere ? "own" : prov.account;
  const badge2 = served.onDevice ? labels.accountOnDevice : account === "own" ? labels.accountOwn : unused ? labels.accountByoUnused : account === "shared" ? labels.accountShared : null;
  const variant = served.onDevice || account === "own" ? "bf-tl__prov--own" : unused ? "bf-tl__prov--unused" : "bf-tl__prov--shared";
  const name = served.name ?? (0, import_builderforce_brain_embedded7.displayModelName)(prov.model, identity, { account });
  const modelTitle = served.name ? prov.model : prov.vendor && name === prov.model ? `${name} \xB7 ${prov.vendor}` : name;
  return /* @__PURE__ */ (0, import_jsx_runtime12.jsxs)("div", { className: `bf-tl__prov ${variant}`, children: [
    /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("span", { className: "bf-tl__prov-model", title: modelTitle, children: name }),
    badge2 && /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("span", { className: "bf-tl__prov-badge", children: badge2 }),
    prov.evermind ? /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("span", { className: "bf-tl__prov-evermind", title: labels.ranOnEvermind, children: `\u{1F9E0} Evermind v${prov.evermind.version}` }) : null
  ] });
}

// src/timeline/MessageRows.tsx
var import_jsx_runtime13 = require("react/jsx-runtime");
var NO_FILES = [];
function UserRowInner({
  node,
  labels,
  focusClass,
  renderMsg,
  onReplay,
  onRunCommand,
  onDownloadAttachment,
  pending = false
}) {
  const previewLabels = (0, import_react14.useMemo)(() => attachmentPreviewLabels(labels.attachmentPreview), [labels.attachmentPreview]);
  const to = (0, import_builderforce_brain_embedded8.parseDirectedRecipients)(node.message);
  const author = (0, import_builderforce_brain_embedded8.parseMessageAuthor)(node.message);
  return /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("li", { id: pending ? void 0 : brainMessageAnchorId(node.message.id), className: `bf-tl__item bf-tl__item--user${focusClass}`, children: [
    /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "bf-tl__dot", children: author ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(Avatar, { name: author.name, kind: author.kind, size: 16 }) : dotIcon("user") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "bf-tl__body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "bf-tl__role", style: to.length > 0 ? { display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" } : void 0, children: [
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { children: author ? author.name : labels.you }),
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(RecipientsBadge, { recipients: to })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(
        MessageAttachments,
        {
          images: node.images,
          files: node.files ?? NO_FILES,
          labels: previewLabels,
          download: onDownloadAttachment
        }
      ),
      node.text && /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("div", { className: "bf-tl__bubble bf-tl__bubble--user", children: renderMsg(node.message, "user", node.text) }),
      !pending && /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("div", { className: "bf-tl__actions bf-tl__actions--hover", children: /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(MessageActions, { message: node.message, role: "user", text: node.text, labels, onReplay, onRunCommand }) })
    ] })
  ] });
}
function AssistantRowInner({
  node,
  labels,
  focusClass,
  renderMsg,
  assistant,
  stranded,
  hasSubagents,
  modelIdentity,
  onAnswerQuestion,
  onReplay,
  onRate,
  rating,
  renderAssistantActions,
  renderAfterMessage
}) {
  const author = (0, import_builderforce_brain_embedded8.parseMessageAuthor)(node.message);
  const card = onAnswerQuestion ? (0, import_builderforce_brain_embedded4.parseAskUser)(node.text) : null;
  const bodyText = card ? (0, import_builderforce_brain_embedded4.stripAskUser)(node.text) : node.text;
  const prov = (0, import_builderforce_brain_embedded8.parseMessageProvenance)(node.message);
  const answer = answerTextOf(bodyText);
  const rescued = node.key === stranded ? thoughtTextOf(bodyText) : "";
  const stopped = (0, import_builderforce_brain_embedded8.isStoppedTurn)(node.message);
  const neverStarted = (0, import_builderforce_brain_embedded8.isStoppedBeforeStart)(node.message);
  if (!answer && bodyText && !card && !rescued && !stopped) {
    return /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("li", { id: brainMessageAnchorId(node.message.id), className: `bf-tl__item bf-tl__item--thought${focusClass}`, children: [
      /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "bf-tl__dot bf-tl__dot--muted", children: dotIcon("thinking") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "bf-tl__body bf-tl__thought-line", children: [
        renderMsg(node.message, "assistant", bodyText),
        prov && /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(ProvenanceChip, { prov, labels, identity: modelIdentity }),
        renderAfterMessage?.(node.message)
      ] })
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("li", { id: brainMessageAnchorId(node.message.id), className: `bf-tl__item bf-tl__item--assistant${focusClass}`, children: [
    /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "bf-tl__dot", children: author ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(Avatar, { name: author.name, kind: author.kind, size: 16 }) : dotIcon("assistant") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "bf-tl__body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "bf-tl__role", children: [
        author ? author.name : assistant,
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(OriginTag, { message: node.message, owner: !author && hasSubagents, labels })
      ] }),
      rescued && /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("div", { className: "bf-tl__rescued", children: labels.replyFromThought }),
      stopped && /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("div", { className: "bf-tl__rescued", children: neverStarted ? labels.stoppedBeforeStart : labels.stoppedReply }),
      bodyText && !neverStarted && /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("div", { className: "bf-tl__bubble", children: renderMsg(node.message, "assistant", rescued || bodyText) }),
      card && onAnswerQuestion && /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(
        QuestionCard,
        {
          payload: card,
          labels: { askSubmit: labels.askSubmit, askAnswered: labels.askAnswered },
          onAnswer: onAnswerQuestion,
          anchorId: (0, import_builderforce_brain_embedded4.askUserAnchorId)(node.message.id)
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "bf-tl__foot", children: [
        prov && /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(ProvenanceChip, { prov, labels, identity: modelIdentity }),
        /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)("div", { className: "bf-tl__actions bf-tl__actions--hover", children: [
          /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(
            MessageActions,
            {
              message: node.message,
              role: "assistant",
              text: answer || rescued,
              labels,
              onReplay,
              onRate,
              rating
            }
          ),
          renderAssistantActions?.(node.message)
        ] })
      ] }),
      renderAfterMessage?.(node.message)
    ] })
  ] });
}
function OriginTag({ message, owner, labels }) {
  const origin = (0, import_builderforce_brain_embedded8.parseSubagentOrigin)(message);
  if (origin) {
    return /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "bf-tl__origin", children: `${labels.subagentOf.replace("{owner}", origin.owner)} \xB7 ${origin.handle}` });
  }
  return owner ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("span", { className: "bf-tl__origin", children: labels.ownerTag }) : null;
}
var UserRow = (0, import_react14.memo)(UserRowInner);
var AssistantRow = (0, import_react14.memo)(AssistantRowInner);

// src/timeline/MemoryRows.tsx
var import_react16 = require("react");

// src/prefetch/PrefetchChips.tsx
var import_react15 = require("react");
var import_jsx_runtime14 = require("react/jsx-runtime");
var DEFAULT_PREFETCH_CHIP_LABELS = {
  confirmPrompt: "Run {action}? It changes files in your workspace.",
  confirm: "Run",
  dismiss: "Dismiss",
  aria: "Confirm a workspace change",
  answeredBy: "Answered by {action} \u2014 no model was called",
  answeredHint: "A deterministic tool answered this request directly, so no model ran.",
  nextSteps: "Next steps"
};
function prefetchChipLabelsFrom(lookup) {
  return stringsFrom(DEFAULT_PREFETCH_CHIP_LABELS, lookup);
}
function prefetchLabelText(labelOf, labelKey, fallback) {
  return labelOf?.(labelKey) || fallback;
}
function withAction(sentence, action) {
  const [before, after = ""] = sentence.split("{action}");
  return /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)(import_jsx_runtime14.Fragment, { children: [
    before,
    /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("strong", { children: action }),
    after
  ] });
}
var PrefetchConfirmChip = (0, import_react15.memo)(function PrefetchConfirmChip2({
  confirm,
  onConfirm,
  onDismiss,
  labels: overrides,
  labelOf,
  className
}) {
  const labels = { ...DEFAULT_PREFETCH_CHIP_LABELS, ...overrides };
  const runRef = (0, import_react15.useRef)(null);
  (0, import_react15.useEffect)(() => runRef.current?.focus(), [confirm]);
  const action = prefetchLabelText(labelOf, confirm.labelKey, confirm.actionId);
  const onKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onDismiss();
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)(
    "div",
    {
      role: "group",
      "aria-label": labels.aria,
      className: ["bf-prefetch-confirm", className].filter(Boolean).join(" "),
      onKeyDown,
      "data-action": confirm.actionId,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "bf-prefetch-confirm__prompt", children: withAction(labels.confirmPrompt, action) }),
        confirm.request && /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "bf-prefetch-confirm__request", title: confirm.request, children: confirm.request }),
        confirm.detail && /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("span", { className: "bf-prefetch-confirm__detail", children: confirm.detail }),
        /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("span", { className: "bf-prefetch-confirm__actions", children: [
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("button", { ref: runRef, type: "button", className: "bf-chip-btn bf-chip-btn--primary", onClick: onConfirm, children: labels.confirm }),
          /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("button", { type: "button", className: "bf-chip-btn", onClick: onDismiss, children: labels.dismiss })
        ] })
      ]
    }
  );
});
var PrefetchAnswerChips = (0, import_react15.memo)(function PrefetchAnswerChips2({ chips, onChip, labels: overrides, labelOf }) {
  if (chips.length === 0) return null;
  const labels = { ...DEFAULT_PREFETCH_CHIP_LABELS, ...overrides };
  return /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("div", { role: "group", "aria-label": labels.nextSteps, className: "bf-prefetch-chips", children: chips.map((chip) => /* @__PURE__ */ (0, import_jsx_runtime14.jsx)("button", { type: "button", className: "bf-chip-btn", onClick: () => onChip(chip), children: prefetchLabelText(labelOf, chip.labelKey, chip.labelKey) }, `${chip.command}:${chip.labelKey}`)) });
});
function prefetchAnsweredTitle(labels, labelOf, actionId) {
  const l = { ...DEFAULT_PREFETCH_CHIP_LABELS, ...labels };
  return withAction(l.answeredBy, prefetchLabelText(labelOf, `prefetch.action.${actionId}`, actionId));
}

// src/timeline/MemoryRows.tsx
var import_jsx_runtime15 = require("react/jsx-runtime");
function MemoryLine({ kind, title, hint, children }) {
  return /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("li", { className: "bf-tl__item bf-tl__item--memory", children: [
    /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__dot bf-tl__dot--muted", children: dotIcon(kind) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("div", { className: "bf-tl__body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__memory-line", title: hint, children: title }),
      children
    ] })
  ] });
}
function RecallRowInner({ node, labels }) {
  const title = labels.recallTitle.replace("{count}", String(node.count)).replace("{version}", String(node.version));
  return /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("li", { className: "bf-tl__item bf-tl__item--memory", children: [
    /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__dot bf-tl__dot--muted", children: dotIcon("recall") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("div", { className: "bf-tl__body", children: /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("details", { className: "bf-tl__tool bf-tl__memory", children: [
      /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("summary", { className: "bf-tl__tool-head", title: labels.recallHint, children: [
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__tool-name", children: title }),
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__tool-caret", "aria-hidden": true, children: "\u25B8" })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("div", { className: "bf-tl__tool-body", children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("ol", { className: "bf-tl__memory-list", children: node.items.map((it) => /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("li", { className: "bf-tl__memory-item", children: [
        /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("span", { className: "bf-tl__memory-score", "aria-hidden": true, children: [
          Math.round(it.score * 100),
          "%"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__memory-text", children: it.text })
      ] }, it.id)) }) })
    ] }) })
  ] });
}
function MemoryAnswerRowInner({ node, labels, prefetch }) {
  if (node.source === "prefetch" && node.actionId) {
    const hint = prefetch?.labels?.answeredHint ?? DEFAULT_PREFETCH_CHIP_LABELS.answeredHint;
    return /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(MemoryLine, { kind: "memoryAnswer", title: prefetchAnsweredTitle(prefetch?.labels, prefetch?.labelOf, node.actionId), hint, children: prefetch?.onChip && node.chips?.length ? /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(PrefetchAnswerChips, { chips: node.chips, onChip: prefetch.onChip, ...prefetch.labels ? { labels: prefetch.labels } : {}, ...prefetch.labelOf ? { labelOf: prefetch.labelOf } : {} }) : null });
  }
  if (node.source === "symbol-index") {
    return /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(MemoryLine, { kind: "memoryAnswer", title: labels.memoryAnswerSymbols, hint: labels.memoryAnswerSymbolsHint });
  }
  const title = node.source === "evermind" && node.version != null ? labels.memoryAnswerEvermind.replace("{version}", String(node.version)) : labels.memoryAnswerCache;
  return /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(MemoryLine, { kind: "memoryAnswer", title, hint: labels.memoryAnswerHint });
}
function LearnRowInner({ node, labels }) {
  if (node.targets && node.targets.length > 0) {
    const lines = node.targets.map((tg) => {
      if (tg.learned) {
        return labels.learnTargetContributed.replace("{name}", tg.name).replace("{projectId}", String(tg.projectId)).replace("{version}", String(tg.version));
      }
      const reasonLabel = tg.reason && tg.reason !== "too-short" ? labels.learnSkipReason[tg.reason] : null;
      return reasonLabel ? labels.learnTargetSkipped.replace("{name}", tg.name).replace("{projectId}", String(tg.projectId)).replace("{reason}", reasonLabel) : null;
    }).filter((s) => !!s);
    if (lines.length === 0) return null;
    return /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(MemoryLine, { kind: "learn", title: lines.join("; ") });
  }
  const title = node.skipped ? labels.learnSkippedTitle.replace("{reason}", labels.learnSkipReason[node.skipped]) : labels.learnTitle.replace("{version}", String(node.version));
  const hint = node.skipped ? labels.learnSkippedHint : labels.learnHint;
  return /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(MemoryLine, { kind: "learn", title, hint });
}
function ReconcileRowInner({ node, labels }) {
  const title = labels.reconcileTitle.replace("{count}", String(node.count)).replace("{version}", String(node.version));
  return /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(MemoryLine, { kind: "reconcile", title, hint: labels.reconcileHint });
}
function CompactedRowInner({ node, labels }) {
  const title = labels.contextCompacted.replace("{count}", String(node.count));
  return /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("li", { className: "bf-tl__item bf-tl__item--memory", children: [
    /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__dot bf-tl__dot--muted", children: dotIcon("compacted") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("div", { className: "bf-tl__body", children: node.note ? /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("details", { className: "bf-tl__tool bf-tl__memory", children: [
      /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("summary", { className: "bf-tl__tool-head", title: labels.contextCompactedHint, children: [
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__tool-name", children: title }),
        /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__tool-caret", "aria-hidden": true, children: "\u25B8" })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("div", { className: "bf-tl__tool-body", children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("p", { className: "bf-tl__memory-note", children: node.note }) })
    ] }) : (
      // Known only from the run's step: there is no saved note to expand.
      /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("div", { className: "bf-tl__tool-head bf-tl__memory", title: labels.contextCompactedHint, children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { className: "bf-tl__tool-name", children: title }) })
    ) })
  ] });
}
var RecallRow = (0, import_react16.memo)(RecallRowInner);
var MemoryAnswerRow = (0, import_react16.memo)(MemoryAnswerRowInner);
var LearnRow = (0, import_react16.memo)(LearnRowInner);
var ReconcileRow = (0, import_react16.memo)(ReconcileRowInner);
var CompactedRow = (0, import_react16.memo)(CompactedRowInner);

// src/timeline/StepRows.tsx
var import_react18 = require("react");
var import_builderforce_brain_embedded10 = require("@seanhogg/builderforce-brain-embedded");

// src/chatErrorMessage.ts
function engineMessage(code, labels, fallback) {
  switch (code) {
    case "bfi_engine_crashed":
      return labels.engineCrashed;
    case "page_engine_detached":
      return labels.engineDetached;
    case "model_keeps_crashing":
      return labels.modelKeepsCrashing;
    default:
      return fallback;
  }
}
function platformRefusedMessage(setting, labels) {
  if (setting === "synchronize") return labels.platformRefusedSync;
  if (setting === "inferenceMode" || setting === void 0) return labels.platformRefusedMode;
  return labels.platformRefusedSetting;
}
function chatErrorMessage(error, action, labels) {
  switch (action?.kind) {
    case "sign_in":
      return labels.noModel;
    case "no_local_model":
      return labels.noLocalModel;
    case "no_specific_model":
      return labels.noSpecificModel;
    case "model_lacks_tools":
      return labels.modelLacksTools;
    case "local_engine_failed":
      return engineMessage(action.engineCode, labels, error);
    case "platform_refused":
      return platformRefusedMessage(action.setting, labels);
    case "continuation_timed_out":
      return labels.continuationTimedOut;
    case "model_unresponsive":
      return labels.modelUnresponsive.replace("{model}", action.model ?? "");
    case "failover_off":
      return labels.failoverOff;
    case "provider_sign_in":
      return labels.providerSignIn.replace("{label}", action.label ?? action.provider ?? "");
    default:
      return error;
  }
}

// src/ChatErrorBanner.tsx
var import_jsx_runtime16 = require("react/jsx-runtime");
var DEFAULT_CHAT_ERROR_LABELS = {
  reconnect: "Reconnect",
  upgrade: "Upgrade",
  upgradeToPlan: "Upgrade to {plan}",
  addCard: "Add a card",
  signIn: "Sign in",
  noModel: "No model is available. Sign in, or start a model on this device.",
  noLocalModel: "No model on this device can answer. Switch to Hybrid, or download a local model.",
  switchToHybrid: "Switch to Hybrid",
  downloadLocalModel: "Download a local model",
  noSpecificModel: "Specific model is on, but no model is picked. Pick one, or switch to Hybrid.",
  modelLacksTools: "The model you picked can only chat \u2014 it can't use the tools that change your board or app. Pick a model marked Tools, or switch to Hybrid.",
  pickModel: "Pick a model",
  engineCrashed: "The on-device model crashed. Send again to restart it.",
  engineDetached: "The on-device model stopped before it finished. Send again to retry.",
  modelKeepsCrashing: "This model keeps crashing on this device. Remove it, or try another model.",
  continuationTimedOut: "That took too long. Your message is kept and will be read with your next message.",
  modelUnresponsive: "{model} isn't responding. Choose another model to continue.",
  chooseAnotherModel: "Choose model",
  failoverOff: "Your model failed and failover is off, so no other model answered. Turn on auto-select failover, or choose another model.",
  failoverSettings: "Failover settings",
  providerSignIn: "{label} needs you to sign in again.",
  signInToProvider: "Sign in to {label}",
  manageLocalModels: "Manage on-device models",
  platformRefusedMode: "Local only keeps this run on this device, so it could not reach BuilderForce. Pick a model in the / menu under Agents to let it.",
  platformRefusedSync: "Account sync is off, so this could not be saved to your account. Turn on sync in your platform settings, or keep working locally.",
  platformRefusedSetting: "One of your platform settings turned off what this run needed. Change it in your platform settings, or pick another model in the / menu.",
  dismiss: "Dismiss"
};
function planLabel(plan) {
  return plan.replace(/^./, (ch) => ch.toUpperCase());
}
function ChatErrorBanner({
  error,
  action,
  onDismiss,
  onReconnect,
  onUpgrade,
  onValidateCard,
  onSignIn,
  onSwitchToHybrid,
  onDownloadLocalModel,
  onPickModel,
  onProviderSignIn,
  labels: labelOverrides,
  style,
  className,
  role = "alert"
}) {
  const labels = { ...DEFAULT_CHAT_ERROR_LABELS, ...labelOverrides };
  if (!error) return null;
  const kind = action?.kind;
  const keepsCrashing = kind === "local_engine_failed" && action?.engineCode === "model_keeps_crashing";
  const plan = action?.requiredPlan ? planLabel(action.requiredPlan) : null;
  const providerSignIn = kind === "provider_sign_in" && action?.provider && onProviderSignIn ? { provider: action.provider, label: action.label ?? action.provider, run: onProviderSignIn } : null;
  const pickModel = onPickModel ? () => onPickModel() : void 0;
  const primary = providerSignIn ? {
    label: labels.signInToProvider.replace("{label}", providerSignIn.label),
    onClick: () => providerSignIn.run(providerSignIn.provider, providerSignIn.label)
  } : kind === "auth" && onReconnect ? { label: labels.reconnect, onClick: onReconnect } : kind === "upgrade" && onUpgrade ? {
    label: plan ? labels.upgradeToPlan.replace("{plan}", plan) : labels.upgrade,
    onClick: onUpgrade
  } : kind === "validate_card" && onValidateCard ? { label: labels.addCard, onClick: onValidateCard } : kind === "sign_in" && onSignIn ? { label: labels.signIn, onClick: onSignIn } : (kind === "no_local_model" || kind === "platform_refused" && action?.setting === "inferenceMode") && onSwitchToHybrid ? { label: labels.switchToHybrid, onClick: onSwitchToHybrid } : kind === "no_local_model" && onDownloadLocalModel ? { label: labels.downloadLocalModel, onClick: onDownloadLocalModel } : kind === "failover_off" && onPickModel ? { label: labels.failoverSettings, onClick: () => onPickModel("failover") } : kind === "model_unresponsive" && pickModel ? { label: labels.chooseAnotherModel, onClick: pickModel } : (kind === "no_specific_model" || kind === "model_lacks_tools" || keepsCrashing) && pickModel ? { label: labels.pickModel, onClick: pickModel } : keepsCrashing && onDownloadLocalModel ? { label: labels.manageLocalModels, onClick: onDownloadLocalModel } : null;
  const secondary = kind === "no_local_model" && onSwitchToHybrid && onDownloadLocalModel ? { label: labels.downloadLocalModel, onClick: onDownloadLocalModel } : keepsCrashing && onPickModel && onDownloadLocalModel ? { label: labels.manageLocalModels, onClick: onDownloadLocalModel } : kind === "failover_off" && pickModel ? { label: labels.chooseAnotherModel, onClick: pickModel } : null;
  const message = chatErrorMessage(error, action, labels);
  const actionStyle = {
    flex: "0 0 auto",
    padding: "4px 10px",
    fontSize: 12,
    fontWeight: 700,
    color: "inherit",
    background: "transparent",
    border: "1px solid currentColor",
    borderRadius: 6,
    cursor: "pointer"
  };
  return /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)(
    "div",
    {
      className,
      role,
      style: {
        display: "flex",
        alignItems: "flex-start",
        gap: 8,
        flexWrap: "wrap",
        fontSize: 13,
        ...style
      },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("span", { style: { flex: 1, minWidth: 0, overflowWrap: "anywhere" }, children: message }),
        [primary, secondary].map((entry) => entry && /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("button", { type: "button", onClick: entry.onClick, style: actionStyle, children: entry.label }, entry.label)),
        /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(
          "button",
          {
            type: "button",
            onClick: onDismiss,
            title: labels.dismiss,
            "aria-label": labels.dismiss,
            style: {
              flex: "0 0 auto",
              background: "transparent",
              border: "none",
              color: "inherit",
              cursor: "pointer",
              lineHeight: 0,
              padding: 2
            },
            children: /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", "aria-hidden": true, children: /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("path", { d: "M6 6l12 12M18 6L6 18" }) })
          }
        )
      ]
    }
  );
}

// src/ToolStep.tsx
var import_react17 = require("react");

// src/toolStepView.ts
var import_builderforce_brain_embedded9 = require("@seanhogg/builderforce-brain-embedded");
var COMMAND_KEYS = ["command", "cmd"];
var SHELL_RESULT_KEYS = /* @__PURE__ */ new Set([
  "ok",
  "stdout",
  "stderr",
  "output",
  "exitCode",
  "exit_code",
  "error",
  "truncated",
  "command",
  "durationMs",
  "signal",
  "timedOut"
]);
var SHELL_TEXT_KEYS = ["stdout", "output", "stderr", "error"];
function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function trimTrailingBlank(text) {
  return text.replace(/\s+$/, "");
}
function commandOf(args) {
  const record = asRecord(args);
  if (!record) return null;
  for (const key of COMMAND_KEYS) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}
function shellResultRecord(result) {
  const direct = asRecord(result);
  if (direct) return direct;
  if (typeof result === "string") {
    const text = result.trim();
    if (text.startsWith("{")) {
      try {
        return asRecord(JSON.parse(text));
      } catch {
        return null;
      }
    }
  }
  return null;
}
function numberAt(record, key) {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function shellOutcomeOf(result) {
  if (result == null) return { output: "", exitCode: null, ok: true, outputComplete: true };
  const record = shellResultRecord(result);
  if (!record) {
    const text = typeof result === "string" ? result : formatPayload(result);
    return { output: trimTrailingBlank(text), exitCode: null, ok: true, outputComplete: typeof result === "string" };
  }
  const parts = [];
  for (const key of SHELL_TEXT_KEYS) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) parts.push(value);
  }
  const exitCode = numberAt(record, "exitCode") ?? numberAt(record, "exit_code");
  const ok = typeof record.ok === "boolean" ? record.ok : exitCode == null ? true : exitCode === 0;
  const outputComplete = Object.keys(record).every((key) => SHELL_RESULT_KEYS.has(key));
  return { output: trimTrailingBlank(parts.join("\n")), exitCode, ok, outputComplete };
}
function toolPreview(args) {
  const a = asRecord(args);
  if (!a) return null;
  const path = typeof a.path === "string" ? a.path : "";
  if (typeof a.old_string === "string" && typeof a.new_string === "string") {
    return { kind: "edit", path, oldText: a.old_string, newText: a.new_string };
  }
  if (path && typeof a.content === "string") {
    return { kind: "write", path, content: a.content };
  }
  return null;
}
function residualArgs(args, command) {
  if (!command) return args;
  const record = asRecord(args);
  if (!record) return args;
  const rest = {};
  for (const [key, value] of Object.entries(record)) {
    if (!COMMAND_KEYS.includes(key)) rest[key] = value;
  }
  return Object.keys(rest).length > 0 ? rest : null;
}
function residualResult(result) {
  const record = shellResultRecord(result);
  if (!record) return "";
  const rest = {};
  for (const [key, value] of Object.entries(record)) {
    if (!SHELL_RESULT_KEYS.has(key)) rest[key] = value;
  }
  return Object.keys(rest).length > 0 ? formatPayload(rest) : "";
}
function subjectOf(args, isCommand) {
  const paths = asRecord(args)?.paths;
  const names = Array.isArray(paths) ? paths.filter((path) => typeof path === "string" && !!path.trim()) : [];
  if (names.length > 1) return { subject: names.map((path) => path.trim().split(/[\\/]/).pop()).join(", "), subjectIsPath: false };
  const target = (0, import_builderforce_brain_embedded9.activityTarget)(args);
  if (target) return { subject: target, subjectIsPath: !isCommand && target.includes("/") && !/\s/.test(target) };
  return { subject: null, subjectIsPath: false };
}
function toolStepView({ args, result, isError }) {
  const commandLine = commandOf(args);
  const command = commandLine ? { command: commandLine, ...shellOutcomeOf(result) } : null;
  return {
    ...subjectOf(args, !!command),
    command,
    preview: toolPreview(args),
    argsText: formatPayload(residualArgs(args, commandLine)),
    resultText: command ? residualResult(result) : formatPayload(result),
    // Only a FAILURE opens by default — it is the step nobody should have to click to
    // read. A command is exactly the opposite: its header already carries the command
    // line (the subject), so opening it would push the transcript's body down with
    // terminal noise the reader has not asked for.
    defaultOpen: isError
  };
}

// src/ToolStep.tsx
var import_jsx_runtime17 = require("react/jsx-runtime");
function IoPanel({
  heading,
  text,
  labels,
  extra,
  className
}) {
  return /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "bf-tl__io", children: [
    /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "bf-tl__io-label", children: [
      /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("span", { children: [
        heading,
        extra
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(CopyButton, { text, labels })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("pre", { className: className ? `bf-tl__io-pre ${className}` : "bf-tl__io-pre", children: /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("code", { children: text }) })
  ] });
}
function DiffLines({ text, sign }) {
  const cls = sign === "+" ? "bf-tl__diff-add" : "bf-tl__diff-del";
  return /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(import_jsx_runtime17.Fragment, { children: text.split("\n").map((line3, i) => /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: `bf-tl__diff-line ${cls}`, children: [
    /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { className: "bf-tl__diff-sign", "aria-hidden": true, children: sign }),
    /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { className: "bf-tl__diff-text", children: line3 || " " })
  ] }, i)) });
}
function ChangePreview({ preview, labels }) {
  const text = preview.kind === "edit" ? preview.newText : preview.content;
  if (preview.kind === "write") {
    return /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(IoPanel, { heading: `${labels.preview}${preview.path ? ` \xB7 ${preview.path}` : ""}`, text, labels });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "bf-tl__io", children: [
    /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "bf-tl__io-label", children: [
      /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("span", { children: [
        labels.preview,
        preview.path ? ` \xB7 ${preview.path}` : ""
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(CopyButton, { text, labels })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "bf-tl__diff", children: [
      /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(DiffLines, { text: preview.oldText, sign: "-" }),
      /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(DiffLines, { text: preview.newText, sign: "+" })
    ] })
  ] });
}
function CommandCard({ run, labels }) {
  const failed = run.exitCode != null && run.exitCode !== 0;
  return /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)(import_jsx_runtime17.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "bf-tl__io", children: [
      /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "bf-tl__io-label", children: [
        /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { children: labels.input }),
        /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(CopyButton, { text: run.command, labels })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("pre", { className: "bf-tl__io-pre bf-tl__cmd-in", children: /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("code", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { className: "bf-tl__cmd-prompt", "aria-hidden": true, children: "$" }),
        run.command
      ] }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "bf-tl__io", children: [
      /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "bf-tl__io-label", children: [
        /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("span", { children: [
          labels.output,
          failed && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("em", { className: "bf-tl__cmd-exit", children: labels.exitCode.replace("{code}", String(run.exitCode)) })
        ] }),
        run.output && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(CopyButton, { text: run.output, labels })
      ] }),
      run.output ? /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("pre", { className: `bf-tl__io-pre bf-tl__cmd-out${run.ok ? "" : " bf-tl__cmd-out--error"}`, children: /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("code", { children: run.output }) }) : /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("p", { className: "bf-tl__cmd-empty", children: labels.noOutput })
    ] })
  ] });
}
function ToolStep({ node, labels }) {
  const view = toolStepView(node);
  const [open, setOpen] = (0, import_react17.useState)(view.defaultOpen);
  return /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)(
    "details",
    {
      className: `bf-tl__tool${node.isError ? " bf-tl__tool--error" : ""}`,
      open,
      onToggle: (e) => setOpen(e.currentTarget.open),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("summary", { className: "bf-tl__tool-head", children: [
          /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { className: "bf-tl__tool-status", "aria-hidden": true, children: node.isError ? "\u2717" : "\u2713" }),
          /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { className: "bf-tl__tool-name", children: node.label }),
          view.subject && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { className: `bf-tl__tool-subject${view.subjectIsPath ? " bf-tl__tool-subject--path" : ""}`, title: view.subject, children: view.subjectIsPath ? /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("bdi", { dir: "ltr", children: view.subject }) : view.subject }),
          node.durationMs != null && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { className: "bf-tl__tool-dur", children: formatDuration(node.durationMs) }),
          /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("span", { className: "bf-tl__tool-caret", "aria-hidden": true, children: "\u25B8" })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: "bf-tl__tool-body", children: [
          view.command && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(CommandCard, { run: view.command, labels }),
          view.preview && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(ChangePreview, { preview: view.preview, labels }),
          view.argsText && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(IoPanel, { heading: labels.input, text: view.argsText, labels }),
          view.resultText && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(IoPanel, { heading: labels.output, text: view.resultText, labels })
        ] })
      ]
    }
  );
}

// src/timeline/StepRows.tsx
var import_jsx_runtime18 = require("react/jsx-runtime");
function ThinkingRowInner({ node, labels }) {
  const label = labels.thoughtFor.replace("{duration}", formatDuration(node.durationMs));
  return /* @__PURE__ */ (0, import_jsx_runtime18.jsxs)("li", { className: "bf-tl__item bf-tl__item--thinking", children: [
    /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: "bf-tl__dot bf-tl__dot--muted", children: dotIcon("thinking") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("div", { className: "bf-tl__body", children: /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: "bf-tl__thinking", children: label }) })
  ] });
}
function ToolRowInner({ node, labels }) {
  return /* @__PURE__ */ (0, import_jsx_runtime18.jsxs)("li", { className: "bf-tl__item bf-tl__item--tool", children: [
    /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: `bf-tl__dot${node.isError ? " bf-tl__dot--error" : ""}`, children: dotIcon("tool", node.isError) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("div", { className: "bf-tl__body", children: /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(ToolStep, { node, labels }) })
  ] });
}
function ErrorRowInner({ node, labels }) {
  return /* @__PURE__ */ (0, import_jsx_runtime18.jsxs)("li", { className: "bf-tl__item bf-tl__item--error", children: [
    /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: "bf-tl__dot bf-tl__dot--error", children: dotIcon("error") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime18.jsxs)("div", { className: "bf-tl__body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("div", { className: "bf-tl__role bf-tl__role--error", children: labels.error }),
      /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("div", { className: "bf-tl__bubble bf-tl__bubble--error", children: chatErrorMessage(node.message, (0, import_builderforce_brain_embedded10.chatErrorAction)(node.message), { ...DEFAULT_CHAT_ERROR_LABELS, ...labels.chatError }) })
    ] })
  ] });
}
function ActivityRowInner({ node, labels }) {
  const text = (0, import_builderforce_brain_embedded10.chatActivityText)(node.activity, labels.activity) || node.fallbackText;
  const tone = (0, import_builderforce_brain_embedded10.activityTone)(node.activity);
  return /* @__PURE__ */ (0, import_jsx_runtime18.jsxs)("li", { className: `bf-tl__item bf-tl__item--activity bf-tl__item--activity-${tone}`, children: [
    /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: "bf-tl__dot bf-tl__dot--activity", "aria-hidden": true, children: (0, import_builderforce_brain_embedded10.activityIcon)(node.activity) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime18.jsxs)("div", { className: "bf-tl__body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: "bf-tl__activity-line", children: text }),
      node.activity.kind === "milestone" && node.activity.note && /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: "bf-tl__activity-note", children: node.activity.note })
    ] })
  ] });
}
function StreamingRow({
  node,
  labels,
  assistant,
  renderStreaming,
  onInternalLink,
  fences
}) {
  return /* @__PURE__ */ (0, import_jsx_runtime18.jsxs)("li", { className: "bf-tl__item bf-tl__item--assistant bf-tl__item--streaming", children: [
    /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: "bf-tl__dot bf-tl__dot--pulse", children: dotIcon("assistant") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime18.jsxs)("div", { className: "bf-tl__body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("div", { className: "bf-tl__role", children: assistant }),
      /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("div", { className: "bf-tl__bubble", children: renderStreaming ? renderStreaming(node.text) : /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(Markdown, { content: node.text, onInternalLink, labels, fences }) })
    ] })
  ] });
}
var ThinkingRow = (0, import_react18.memo)(ThinkingRowInner);
var ToolRow = (0, import_react18.memo)(ToolRowInner);
var ErrorRow = (0, import_react18.memo)(ErrorRowInner);
var ActivityRow = (0, import_react18.memo)(ActivityRowInner);

// src/timeline/executionNodes.ts
var EXECUTION_KINDS = /* @__PURE__ */ new Set(["tool", "retry", "thinking", "recall", "learn", "reconcile"]);
function isExecutionNode(node) {
  return EXECUTION_KINDS.has(node.kind);
}
function withoutExecutionNodes(nodes) {
  return nodes.filter((node) => !isExecutionNode(node));
}

// src/timeline/toolGroups.ts
function groupToolNodes(nodes) {
  const rows = [];
  for (const node of nodes) {
    if (!isExecutionNode(node)) {
      rows.push(node);
      continue;
    }
    let group = rows[rows.length - 1];
    if (group?.kind !== "toolGroup") {
      group = { kind: "toolGroup", key: `tools:${node.key}`, items: [], tools: [] };
      rows.push(group);
    }
    group.items.push(node);
    if (node.kind === "tool") group.tools.push(node);
  }
  return rows;
}
function groupItems(group) {
  return group.items;
}
function toolGroupSummary(tools, labels, retries = 0, extras = {}) {
  const commands = tools.filter((node) => commandOf(node.args) !== null).length;
  const others = tools.filter((node) => commandOf(node.args) === null);
  const parts = [];
  if (extras.thoughtMs !== void 0) parts.push(labels.thoughtFor.replace("{duration}", formatDuration(extras.thoughtMs)));
  if (others.length) parts.push(labels.toolGroupUsed.replace("{tools}", [...new Set(others.map((node) => node.label))].join(", ")).replace("{count}", String(others.length)));
  if (commands) parts.push(labels.toolGroupCommands.replace("{count}", String(commands)));
  if (extras.memory) parts.push(labels.toolGroupMemory.replace("{count}", String(extras.memory)));
  if (retries) parts.push(labels.toolGroupRetried.replace("{count}", String(retries)));
  return parts.join(" \xB7 ");
}
function executionGroupSummary(group, labels) {
  let thoughtMs;
  let memory = 0;
  let retries = 0;
  for (const item of group.items) {
    if (item.kind === "thinking") thoughtMs = (thoughtMs ?? 0) + (item.durationMs ?? 0);
    else if (item.kind === "retry") retries += 1;
    else if (item.kind !== "tool") memory += 1;
  }
  return toolGroupSummary(group.tools, labels, retries, { ...thoughtMs !== void 0 ? { thoughtMs } : {}, memory });
}

// src/timeline/ToolGroupRow.tsx
var import_react20 = require("react");

// src/timeline/RetryRow.tsx
var import_react19 = require("react");
var import_jsx_runtime19 = require("react/jsx-runtime");
var RetryRow = (0, import_react19.memo)(function RetryRow2({ node, labels }) {
  return /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("li", { className: "bf-tl__item bf-tl__item--retry", children: /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("div", { className: "bf-tl__body", children: /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("span", { className: "bf-tl__retry-line", children: retryLine(node, labels) }) }) });
});

// src/timeline/ToolGroupRow.tsx
var import_jsx_runtime20 = require("react/jsx-runtime");
function ExecutionRow({ node, labels }) {
  switch (node.kind) {
    case "retry":
      return /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(RetryRow, { node, labels });
    case "tool":
      return /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(ToolRow, { node, labels });
    case "thinking":
      return /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(ThinkingRow, { node, labels });
    case "recall":
      return /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(RecallRow, { node, labels });
    case "learn":
      return /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(LearnRow, { node, labels });
    case "reconcile":
      return /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(ReconcileRow, { node, labels });
  }
}
var ToolGroupRow = (0, import_react20.memo)(function ToolGroupRow2({ group, labels }) {
  const summary = executionGroupSummary(group, labels);
  const failures = group.tools.filter((tool) => tool.isError).length;
  return /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("li", { className: "bf-tl__item bf-tl__item--tool-group", children: [
    /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: "bf-tl__gutter", children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: "bf-tl__dot bf-tl__dot--muted", "aria-hidden": true, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("svg", { viewBox: "0 0 16 16", width: "13", height: "13", fill: "none", stroke: "currentColor", children: [
      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("rect", { x: "2", y: "2", width: "4", height: "4", rx: "1" }),
      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("rect", { x: "10", y: "2", width: "4", height: "4", rx: "1" }),
      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("rect", { x: "2", y: "10", width: "4", height: "4", rx: "1" }),
      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("rect", { x: "10", y: "10", width: "4", height: "4", rx: "1" })
    ] }) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("div", { className: "bf-tl__body", children: /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("details", { className: "bf-tl__tool-group", children: [
      /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("summary", { className: "bf-tl__tool-group-head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: "bf-tl__tool-group-label", title: summary, children: summary }),
        failures > 0 && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: "bf-tl__tool-group-failed", children: labels.toolGroupFailed.replace("{count}", String(failures)) }),
        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: "bf-tl__tool-group-caret", "aria-hidden": true, children: "\u25B8" })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("ol", { className: "bf-tl bf-tl__tool-group-list", children: groupItems(group).map((node) => /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(ExecutionRow, { node, labels }, node.key)) })
    ] }) })
  ] });
});

// src/BrainTimeline.tsx
var import_jsx_runtime21 = require("react/jsx-runtime");
function BrainTimelineInner({
  messages,
  trace,
  streamingText,
  isRunning,
  activity,
  pendingUserText,
  liveModel,
  liveAccount,
  loading,
  labels: labelOverrides,
  modelIdentity = import_builderforce_brain_embedded11.DEFAULT_MODEL_IDENTITY,
  assistantName,
  emptyState,
  renderMessage,
  isOwnMessage,
  renderStreaming,
  renderAssistantActions,
  renderAfterMessage,
  onReplayMessage,
  onRunCommand,
  onRateMessage,
  ratings,
  onInternalLink,
  fences,
  onApplyCode,
  onCreateFile,
  onAnswerQuestion,
  autoScroll = true,
  showExecutionSteps = true,
  revealMessage = null,
  conversationKey,
  prefetch,
  onDownloadAttachment
}) {
  const labels = (0, import_react21.useMemo)(() => ({ ...DEFAULT_TIMELINE_LABELS, ...labelOverrides }), [labelOverrides]);
  const assistant = assistantName ?? labels.assistant;
  const settled = (0, import_react21.useMemo)(() => buildSettledTimeline(messages, trace), [messages, trace]);
  const shown = (0, import_react21.useMemo)(() => showExecutionSteps ? settled : withoutExecutionNodes(settled), [settled, showExecutionSteps]);
  const nodes = (0, import_react21.useMemo)(() => {
    const streaming = streamingNode(streamingText, isRunning);
    return streaming ? [...shown, streaming] : shown;
  }, [shown, streamingText, isRunning]);
  const stranded = (0, import_react21.useMemo)(() => strandedReplyKey(nodes, isRunning), [nodes, isRunning]);
  const { scrollRef, contentRef, onScroll } = useTranscriptScroll(autoScroll, revealMessage, conversationKey);
  const renderMsg = (0, import_react21.useCallback)((msg, role, text) => {
    const custom = renderMessage?.(msg, { role, text, translate: role === "user" && isOwnMessage?.(msg) === false });
    if (custom !== void 0) return custom;
    return /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(
      TranslatableText,
      {
        text,
        contentId: `msg:${msg.id}`,
        enabled: role === "user" && isOwnMessage?.(msg) === false,
        render: (shown2) => /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(
          Markdown,
          {
            content: shown2,
            onInternalLink,
            onApplyCode: role === "assistant" ? onApplyCode : void 0,
            onCreateFile: role === "assistant" ? onCreateFile : void 0,
            labels,
            fences
          }
        )
      }
    );
  }, [renderMessage, isOwnMessage, onInternalLink, onApplyCode, onCreateFile, labels, fences]);
  const revealIndex = (0, import_react21.useMemo)(
    () => revealMessage ? nodes.findIndex((n2) => (n2.kind === "user" || n2.kind === "assistant") && n2.message.id === revealMessage.id) : -1,
    [nodes, revealMessage]
  );
  const { visible, earlier, newer, atLatest, latest } = useRenderWindow(
    nodes,
    conversationKey ?? nodes[0]?.key ?? null,
    revealMessage && revealIndex >= 0 ? { index: revealIndex, nonce: revealMessage.nonce } : null,
    scrollRef
  );
  const isEmpty = nodes.length === 0 && !loading && !pendingUserText;
  const pendingNode = (0, import_react21.useMemo)(() => pendingUserText ? pendingUserNode(pendingUserText) : null, [pendingUserText]);
  const live = (0, import_react21.useMemo)(() => {
    if (!liveModel) return {};
    const served = (0, import_builderforce_brain_embedded11.servedModelLabel)(liveModel);
    const name = served.name ?? (0, import_builderforce_brain_embedded11.displayModelName)(liveModel, modelIdentity, { account: liveAccount === "own" ? "own" : void 0 });
    return { model: name, modelTitle: liveModel };
  }, [liveModel, liveAccount, modelIdentity]);
  const hasSubagents = (0, import_react21.useMemo)(
    () => messages.some((m) => m.role === "assistant" && (0, import_builderforce_brain_embedded11.parseSubagentOrigin)(m) !== null),
    [messages]
  );
  const focusedId = revealMessage?.id ?? null;
  const focusClass = (messageId) => focusedId === messageId ? " bf-tl__item--focus" : "";
  return /* @__PURE__ */ (0, import_jsx_runtime21.jsxs)("div", { className: "bf-tl-scroll", ref: scrollRef, onScroll, children: [
    loading && /* @__PURE__ */ (0, import_jsx_runtime21.jsx)("div", { className: "bf-tl-status", children: labels.loading }),
    isEmpty && (emptyState ?? /* @__PURE__ */ (0, import_jsx_runtime21.jsx)("div", { className: "bf-tl-empty", children: labels.empty })),
    earlier && /* @__PURE__ */ (0, import_jsx_runtime21.jsx)("button", { type: "button", className: "bf-tl-earlier", onClick: earlier.show, children: labels.showEarlier.replace("{count}", String(earlier.count)) }),
    /* @__PURE__ */ (0, import_jsx_runtime21.jsxs)("ol", { className: "bf-tl", ref: contentRef, children: [
      groupToolNodes(visible).map((node) => {
        switch (node.kind) {
          case "user":
            return /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(
              UserRow,
              {
                node,
                labels,
                focusClass: focusClass(node.message.id),
                renderMsg,
                onReplay: onReplayMessage,
                onRunCommand,
                onDownloadAttachment
              },
              node.key
            );
          case "assistant":
            return /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(
              AssistantRow,
              {
                node,
                labels,
                focusClass: focusClass(node.message.id),
                renderMsg,
                assistant,
                stranded,
                hasSubagents,
                modelIdentity,
                onAnswerQuestion,
                onReplay: onReplayMessage,
                onRate: onRateMessage,
                rating: ratings?.[node.message.id],
                renderAssistantActions,
                renderAfterMessage
              },
              node.key
            );
          // Thinking, tool calls, retries and the recall / learn / reconcile steps are the group's (`groupToolNodes`).
          case "toolGroup":
            return /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(ToolGroupRow, { group: node, labels }, node.key);
          case "error":
            return /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(ErrorRow, { node, labels }, node.key);
          case "memoryAnswer":
            return /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(MemoryAnswerRow, { node, labels, ...prefetch ? { prefetch } : {} }, node.key);
          case "activity":
            return /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(ActivityRow, { node, labels }, node.key);
          case "modelMove":
            return /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(ModelMoveStep, { move: node.move, labels }, node.key);
          case "compacted":
            return /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(CompactedRow, { node, labels }, node.key);
          default:
            return /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(
              StreamingRow,
              {
                node,
                labels,
                assistant,
                renderStreaming,
                onInternalLink,
                fences
              },
              node.key
            );
        }
      }),
      pendingNode && /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(UserRow, { node: pendingNode, labels, focusClass: "", renderMsg, pending: true }, pendingNode.key),
      isRunning && !(streamingText.trim() && activity?.phase === "writing") && /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(LiveActivity, { activity, isRunning, labels: labels.live, ...live })
    ] }),
    newer && /* @__PURE__ */ (0, import_jsx_runtime21.jsxs)("div", { className: "bf-tl-newer", children: [
      /* @__PURE__ */ (0, import_jsx_runtime21.jsx)("button", { type: "button", className: "bf-tl-earlier", onClick: newer.show, children: labels.showNewer.replace("{count}", String(newer.count)) }),
      /* @__PURE__ */ (0, import_jsx_runtime21.jsx)("button", { type: "button", className: "bf-tl-earlier", onClick: newer.latest, children: labels.jumpToLatest })
    ] }),
    !atLatest && /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(
      "button",
      {
        type: "button",
        className: "bf-tl-jump",
        onClick: latest,
        "aria-label": labels.scrollToLatest,
        title: labels.scrollToLatest,
        children: /* @__PURE__ */ (0, import_jsx_runtime21.jsx)("svg", { viewBox: "0 0 16 16", width: "16", height: "16", "aria-hidden": "true", fill: "none", children: /* @__PURE__ */ (0, import_jsx_runtime21.jsx)("path", { d: "M3 6l5 5 5-5", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round", strokeLinejoin: "round" }) })
      }
    )
  ] });
}
var BrainTimeline = import_react21.default.memo(BrainTimelineInner);

// src/BrainConversationView.tsx
var import_jsx_runtime22 = require("react/jsx-runtime");
function BrainConversationView({ conv, showExecutionSteps, running, activity, noticeDismissLabel, ...timeline }) {
  const isRunning = running ?? conv.sending;
  return /* @__PURE__ */ (0, import_jsx_runtime22.jsxs)(import_jsx_runtime22.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(
      BrainTimeline,
      {
        ...timeline,
        messages: conv.messages,
        trace: conv.trace,
        streamingText: isRunning ? conv.streamingText : "",
        isRunning,
        activity: activity === void 0 ? conv.activity : activity,
        pendingUserText: conv.pendingTurn?.text,
        liveModel: conv.servedBy?.model,
        liveAccount: conv.servedBy?.account,
        loading: conv.loadingMessages,
        showExecutionSteps
      }
    ),
    conv.ratingNotice ? /* @__PURE__ */ (0, import_jsx_runtime22.jsxs)(
      "div",
      {
        role: "status",
        style: { display: "flex", alignItems: "flex-start", gap: 8, flexWrap: "wrap", fontSize: 12, padding: "6px 12px", color: "var(--text-muted, inherit)", overflowWrap: "anywhere" },
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("span", { style: { flex: 1, minWidth: 0 }, children: conv.ratingNotice }),
          conv.clearRatingNotice && /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(
            "button",
            {
              type: "button",
              onClick: conv.clearRatingNotice,
              "aria-label": noticeDismissLabel ?? "\xD7",
              title: noticeDismissLabel,
              style: { flex: "0 0 auto", background: "transparent", border: "none", color: "inherit", cursor: "pointer", padding: 2, lineHeight: 1 },
              children: "\xD7"
            }
          )
        ]
      }
    ) : null
  ] });
}

// src/ownMessage.ts
function ownMessageOf(viewerUserId) {
  return (msg) => msg.authorUserId && viewerUserId ? msg.authorUserId === viewerUserId : void 0;
}

// src/timelineCatalog.ts
function timelineCatalogLookup(namespace) {
  return (path) => {
    let node = namespace;
    for (const part of path.split(".")) {
      if (!node || typeof node !== "object") return void 0;
      node = node[part];
    }
    return typeof node === "string" && node.length > 0 ? node : void 0;
  };
}
function liveActivityLabelsFrom(lookup, overrides) {
  return { ...stringsFrom(DEFAULT_LIVE_ACTIVITY_LABELS, lookup, "live."), ...overrides };
}
function chatActivityLabelsFrom(lookup) {
  const d = DEFAULT_TIMELINE_LABELS.activity;
  return {
    milestoneStarted: lookup("activityStarted") ?? d.milestoneStarted,
    milestoneCompleted: lookup("activityCompleted") ?? d.milestoneCompleted,
    milestoneCompletedWithLane: lookup("activityCompletedWithLane") ?? d.milestoneCompletedWithLane,
    milestoneFailed: lookup("activityFailed") ?? d.milestoneFailed,
    milestonePaused: lookup("activityPaused") ?? d.milestonePaused,
    milestonePausedWithQuestion: lookup("activityPausedWithQuestion") ?? d.milestonePausedWithQuestion,
    milestoneResumed: lookup("activityResumed") ?? d.milestoneResumed,
    milestoneCancelled: lookup("activityCancelled") ?? d.milestoneCancelled,
    agentDispatched: lookup("activityDispatched") ?? d.agentDispatched
  };
}
function timelineLabelsFrom(lookup, overrides) {
  const d = DEFAULT_TIMELINE_LABELS;
  return {
    ...stringsFrom(d, lookup),
    live: liveActivityLabelsFrom(lookup),
    learnSkipReason: {
      "not-attached": lookup("learnSkipReasonNotAttached") ?? d.learnSkipReason["not-attached"],
      "not-seeded": lookup("learnSkipReasonNotSeeded") ?? d.learnSkipReason["not-seeded"],
      frozen: lookup("learnSkipReasonFrozen") ?? d.learnSkipReason.frozen
    },
    activity: chatActivityLabelsFrom(lookup),
    chatError: stringsFrom(DEFAULT_CHAT_ERROR_LABELS, lookup, "chatError."),
    attachmentPreview: stringsFrom(DEFAULT_ATTACHMENT_PREVIEW_LABELS, lookup, "attachmentPreview."),
    ...overrides
  };
}

// src/inlineTitle/InlineChatTitle.tsx
var import_react22 = require("react");
var import_jsx_runtime23 = require("react/jsx-runtime");
var DEFAULT_INLINE_CHAT_TITLE_LABELS = {
  edit: "Edit chat title",
  label: "Chat title",
  save: "Save chat title",
  cancel: "Cancel"
};
function InlineChatTitle({
  title,
  chatId = null,
  onRename,
  labels: overrides,
  className,
  titleClassName
}) {
  const labels = { ...DEFAULT_INLINE_CHAT_TITLE_LABELS, ...overrides };
  const [editing, setEditing] = (0, import_react22.useState)(false);
  const [draft, setDraft] = (0, import_react22.useState)("");
  const [shown, setShown] = (0, import_react22.useState)(null);
  const settled = (0, import_react22.useRef)(false);
  const from = (0, import_react22.useRef)("");
  const input = (0, import_react22.useRef)(null);
  (0, import_react22.useEffect)(() => {
    setShown(null);
    if (editing) {
      setEditing(false);
      setDraft("");
      settled.current = false;
    }
  }, [chatId]);
  const start = () => {
    if (chatId == null) return;
    settled.current = false;
    from.current = shown ?? title;
    setDraft(from.current);
    setEditing(true);
  };
  const end = () => {
    setEditing(false);
    setDraft("");
  };
  const commit = async (value) => {
    if (settled.current) return;
    settled.current = true;
    const next = value.trim();
    const previous = from.current.trim();
    end();
    if (!next || next === previous || chatId == null) return;
    setShown(next);
    try {
      await onRename?.(chatId, next);
    } catch {
    }
  };
  const revert = () => {
    if (settled.current) return;
    settled.current = true;
    end();
  };
  (0, import_react22.useEffect)(() => {
    if (!editing) return;
    const el = input.current;
    if (!el) return;
    el.focus();
    el.select();
  }, [editing]);
  const text = shown ?? title;
  const name = editing ? labels.label : `${labels.edit}: ${text}`;
  if (!editing) {
    if (chatId == null) return /* @__PURE__ */ (0, import_jsx_runtime23.jsx)("span", { className: ["bf-inline-title", titleClassName].filter(Boolean).join(" "), children: text });
    return /* @__PURE__ */ (0, import_jsx_runtime23.jsx)("span", { className: ["bf-inline-title", className].filter(Boolean).join(" "), children: /* @__PURE__ */ (0, import_jsx_runtime23.jsx)(
      "button",
      {
        type: "button",
        className: ["bf-inline-title__button", titleClassName].filter(Boolean).join(" "),
        onClick: start,
        title: text,
        "aria-label": name,
        style: TITLE_BUTTON,
        children: text
      }
    ) });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime23.jsxs)("span", { className: ["bf-inline-title", className].filter(Boolean).join(" "), children: [
    /* @__PURE__ */ (0, import_jsx_runtime23.jsx)(
      "input",
      {
        ref: input,
        className: "bf-inline-title__input",
        style: TITLE_INPUT,
        value: draft,
        onChange: (e) => setDraft(e.target.value),
        onKeyDown: (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void commit(draft);
          } else if (e.key === "Escape") {
            e.preventDefault();
            revert();
          }
        },
        onBlur: () => void commit(draft),
        "aria-label": labels.label,
        placeholder: labels.label,
        title: labels.label
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime23.jsxs)("span", { className: "bf-inline-title__hint", style: TITLE_HINT, "aria-hidden": true, children: [
      labels.save,
      " \xB7 ",
      labels.cancel
    ] })
  ] });
}
var TITLE_BUTTON = {
  font: "inherit",
  color: "inherit",
  padding: 0,
  margin: 0,
  border: "none",
  background: "none",
  textAlign: "inherit",
  cursor: "text",
  maxWidth: "100%",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap"
};
var TITLE_INPUT = {
  font: "inherit",
  color: "inherit",
  background: "var(--bf-surface, transparent)",
  border: "1px solid var(--bf-border, currentColor)",
  borderRadius: 4,
  padding: "0 4px",
  margin: 0,
  minWidth: 120,
  maxWidth: "100%"
};
var TITLE_HINT = { display: "none" };

// src/ModelFallbackNotice.tsx
var import_react23 = require("react");
var import_builderforce_brain_embedded12 = require("@seanhogg/builderforce-brain-embedded");
var import_jsx_runtime24 = require("react/jsx-runtime");
var DEFAULT_MODEL_FALLBACK_LABELS = {
  fallback: import_builderforce_brain_embedded12.DEFAULT_MODEL_FALLBACK_TEMPLATE,
  remapped: import_builderforce_brain_embedded12.DEFAULT_MODEL_REMAPPED_TEMPLATE,
  failedOver: import_builderforce_brain_embedded12.DEFAULT_MODEL_FAILOVER_TEMPLATE,
  dismiss: "Dismiss"
};
var NO_EVENT = () => null;
var NO_SUBSCRIBE = () => () => void 0;
function useModelFallback(channel) {
  return (0, import_react23.useSyncExternalStore)(channel?.subscribe ?? NO_SUBSCRIBE, channel?.latest ?? NO_EVENT, NO_EVENT);
}
function ModelFallbackNotice({ channel, labels: partial, className }) {
  const event = useModelFallback(channel);
  if (!event || !channel) return null;
  const labels = { ...DEFAULT_MODEL_FALLBACK_LABELS, ...partial };
  return /* @__PURE__ */ (0, import_jsx_runtime24.jsxs)("div", { className: ["bf-fallback-notice", className].filter(Boolean).join(" "), role: "status", "aria-live": "polite", children: [
    /* @__PURE__ */ (0, import_jsx_runtime24.jsx)("span", { className: "bf-fallback-notice__text", children: (0, import_builderforce_brain_embedded12.modelFallbackText)(event.code === "PIN_REMAPPED" ? labels.remapped : event.code === "FAILED_OVER" ? labels.failedOver : labels.fallback, event) }),
    /* @__PURE__ */ (0, import_jsx_runtime24.jsx)(
      "button",
      {
        type: "button",
        className: "bf-fallback-notice__dismiss",
        onClick: channel.clear,
        title: labels.dismiss,
        "aria-label": labels.dismiss,
        children: /* @__PURE__ */ (0, import_jsx_runtime24.jsx)("svg", { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", "aria-hidden": true, children: /* @__PURE__ */ (0, import_jsx_runtime24.jsx)("path", { d: "M6 6l12 12M18 6L6 18" }) })
      }
    )
  ] });
}

// src/ToolConfirmBar.tsx
var import_react24 = require("react");
var import_builderforce_brain_embedded13 = require("@seanhogg/builderforce-brain-embedded");
var import_jsx_runtime25 = require("react/jsx-runtime");
var DEFAULT_TOOL_CONFIRM_LABELS = {
  prompt: "Run {name}?",
  approve: "Approve",
  approveAll: "Always",
  deny: "Cancel",
  aria: "Approve this action",
  evidence: "Checks: {evidence}"
};
function toolConfirmLabelsFrom(lookup) {
  const approveAllTitle = lookup("approveAllTitle");
  return { ...stringsFrom(DEFAULT_TOOL_CONFIRM_LABELS, lookup), ...approveAllTitle ? { approveAllTitle } : {} };
}
var PREVIEW_MAX = 240;
function toolConfirmPreview(req) {
  const command = req.name === "run_command" && typeof req.args?.command === "string" ? req.args.command : null;
  let args = "";
  try {
    const s = JSON.stringify(req.args ?? {});
    args = s === "{}" ? "" : s.length > PREVIEW_MAX ? `${s.slice(0, PREVIEW_MAX)}\u2026` : s;
  } catch {
    args = "";
  }
  return { command, args };
}
var ToolConfirmBar = (0, import_react24.memo)(function ToolConfirmBar2({
  req,
  onApprove,
  onDeny,
  onApproveAll,
  title,
  children,
  note,
  labels: labelOverrides,
  className,
  prefetchLabels,
  prefetchLabelOf
}) {
  const labels = { ...DEFAULT_TOOL_CONFIRM_LABELS, ...labelOverrides };
  const approveRef = (0, import_react24.useRef)(null);
  (0, import_react24.useEffect)(() => approveRef.current?.focus(), [req]);
  const prefetch = (0, import_builderforce_brain_embedded13.prefetchConfirmOf)(req);
  if (prefetch) {
    return /* @__PURE__ */ (0, import_jsx_runtime25.jsx)(
      PrefetchConfirmChip,
      {
        confirm: prefetch,
        onConfirm: onApprove,
        onDismiss: onDeny,
        ...prefetchLabels ? { labels: prefetchLabels } : {},
        ...prefetchLabelOf ? { labelOf: prefetchLabelOf } : {},
        ...className ? { className } : {}
      }
    );
  }
  const { command, args } = toolConfirmPreview(req);
  const [before, after = ""] = labels.prompt.split("{name}");
  return /* @__PURE__ */ (0, import_jsx_runtime25.jsxs)("div", { role: "alertdialog", "aria-label": labels.aria, className: ["bf-confirm", className].filter(Boolean).join(" "), children: [
    /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("div", { className: "bf-confirm__title", children: title ?? /* @__PURE__ */ (0, import_jsx_runtime25.jsxs)(import_jsx_runtime25.Fragment, { children: [
      before,
      /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("code", { children: req.name }),
      after
    ] }) }),
    children ?? (command ? /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("pre", { className: "bf-confirm__cmd", children: command }) : args ? /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("div", { className: "bf-confirm__args", children: args }) : null),
    note ? /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("div", { className: "bf-confirm__note", role: "note", children: note }) : null,
    req.evidence ? /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("div", { className: "bf-confirm__evidence", children: labels.evidence.split("{evidence}").join(req.evidence) }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime25.jsxs)("div", { className: "bf-confirm__actions", children: [
      /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("button", { ref: approveRef, type: "button", className: "bf-confirm__btn bf-confirm__btn--primary", onClick: onApprove, children: labels.approve }),
      onApproveAll && /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("button", { type: "button", className: "bf-confirm__btn", onClick: onApproveAll, title: labels.approveAllTitle, children: labels.approveAll }),
      /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("button", { type: "button", className: "bf-confirm__btn", onClick: onDeny, children: labels.deny })
    ] })
  ] });
});

// src/surface/brandLogo.ts
var BRAND_LOGO_SRC = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAWhUlEQVR42t17eZRlZXXvb+/vO3eooau7aVq6oZkasGkCzZAXhCQ2gxIkJEHhlggmgj6N0aysxA7RvJdQVVlZJhKMggkKYlgkoqauc6JLlyRQgTwxCCr2QAeeaNPS81DzrXvPt3/54/vOvdXQU3Xz3pLUWmeduveeOvfs355+eyjg5fgZoOJn4YdUDNPN5U/8y/ClAhGrvG/DxTO9836LWlmCTExUBE4BpcCRdACcAAoBSKgQSpH4vlABURAOoADiCGYCOABCCBSggQ4QEUhjRqXVGrNq9mw2Obq2Ofb84xD5SfuZBgcFQ0P2/xaAASpETP9o8/Uz8xZ9hpWyQOJdqYgP7wFoOlw6JJ0VoOt83v7dAfSdayDpfpIwF4C96RkUaPUthvQt2yNf3/VvsmfnPUHk6wCI4WGH/v5wMBHkKFQvgBBv+eoiPfmyDVbpXgTLW+Kg0PTAnoDKPsKLJEFnCb4PQFqAxmgxxXsA4RQoq5dmDhpCBxEAzjmUATEAU7u/wo1Pvg/ve/2PDgXCkftuDQoIdPHPXcVS9yI0WgEmGU0cKU4IBxMHQzrEIX1W/A6KA9LBdC3FIRcnQeM1QRxyCMR7yeB1YvvvYWz3J9DlHQKAwPg3rUCM54FTwdi78Dd05cWP4u4fXoz+/nCwGHXkAKwEAYLordFAGCCBgBEIBA2AATBJZ0btGCBM5/Y1SYuUzmsDEADkCHBehTMNbn3hN+3qV30MeekcTAFoURAkXmeQCCQUo3luvmuJLDvtS6VPPbYSQ2oHAuEIARhQDImVb3jkVKDnUkxTEEQZHzgeQTDr4dpAiHXAYSAQAEnXSNQoYAQJIGdA2TkJ09t18zPX4IZln9Z7/vNGmTf/YowHQy6KIEAe74OQABT1mA45eiqL8/ln3IvadaUDufyRATAwqADQ6j7lTShVutHKAwwCE0ih2VBomIDJLOHiOVqLRGHTeyAghRXkzKXbO52e2sCN37k8vOvsb+JtAxWWFq+xaTCCXFgd2vdqW5HAcywEzl9wkV7zFzdiSAzDL7WCIwNgEAGAo/RcxxYgOSRqoGO+YowaLrRtBE3ApCXOBsfidWQBhOTo9R579z5aXvvvr8Mtl64FKfrz179JuvvOw5QZCAU71jbbncSYrIGggagsfA8Ahxrs6AGIqY+45rFzoV3no2EkRKIPF18sHZNsA5OsoIgFlHYcoBV/Q5IS0O287No+zK9+9A3TQ1e8gLu/m+GmwTLLS/6QOQALbcDJeE/uz6IMDtMApXouPvLo2RDhi2PB3HnA+uhH0nVyDZJlaLVCCj4AATpCEhd5UdoE0claIAEv7fcAI1QpVeewe+tH+K4lawAh7maG35aWfnBDP0t953HCApy2vw+Mni2avqF47QCaAhYCuyoevYvPB/B94GFNtnIkAFBQ14Bz/qob6Hojm0X0TTl8X4YYo45IR2hI9HMQRLIOAKAZSpmKy0W2/+T99vsn3wZSMTgoeBdyPFgrsXrcLQyghCCEdrIGE9cAY3ZJpIlASjcp8pV7zyQAnHUJj9wCalDUGdwpV/+SafcZ0ghGLwpJqM9SevpuUNrSx7Nn50IBhBZYyZyExpRse/5d9r/OeADDdBAx1BLTHNhwHbvmr8JUMDhVYSJaygg8U9bQF8V5AQQUCuC6sp7wclHhgAX9oEJCyyCqbfTbipe2BQCEOIkvHTvXxAfP2ZV5aU5v5faNb+GHznsYw3TolwBAsBLElVeWWVn8frYA5CQpUePGCABlXyYp6b0ECOMDw6A8ylqAgroEvGZ4oVjX1WwSFDgEzkYm+n/hi21vIOATDZa2eeSoeC8To09z18br8NEL12GAHv2SAwCGqeiXoB9Yex0rC8/BVG7QFGuUsVhCSnme+7pDEZALczCAY6FxdESooL69F1wF37sYzRAQpBONA8CUmxGKvI92Oton9QXJUfJeJnY/xKf/5TJ89MJ1GKbDUBIeENRguPKOMson3MIWiJxtkiWBMZ2G9v0S/yhSKjuZiKAEQCfGnwMArNuXDPk5U1/2vZkBBMGo/RdF+zxVcxTEGG+gJEBAEmJScV7H9z4QHnr3O/FYfToWLNJx0WEqRIKuWdfPUt8qTOUGrwpGyyLivUkAXtoxnQQk2WDHCtRhMg/a3P24te1hzgBE6osLHzoZ6F6NpomoOUajmBXhpOP3RSiQaAVkoNBRys5h2+a/DnctWwNI5BWzhQej9lfWSnBL1zCACMltNN40Ci/x6QvAZ+WadlwADBUVmR5/On/sQ0+m3gXn7gK1QQEAdae9EVLpRSsPDCKRcRWUV2IRlF6TBedXSB4MKAkkiOzY9Pu8a9kakAqaYEjsJa4mQv3loWtZnr8K08EEopH2StvdxJLwiUxF+p2YZsFAczFRCCb23It6vZnkPYI0WIcBqz21q5/R7wQiRZop9A1Q2ppH0BiQLQRWSk45MykTP70p3Lv88+0096KHASgYhuHX7u5idekaBgQEi9FTJToQmVhwyv35rOyjHUsUMrDbe+wafdq+N/yp5JNHQoWpgDA7+8PnwLr/B5qBwqgRhk7RIykQ0YpgSDBnDl9y2hrbLjufuTrcu/zzKdKHlwoPoFZXiNAfd8E5Uum7ADkczDnmEpBbkGCM7C5R6ramE9XuFEVGqGqzkbvRH78Tf/f+cQxG1jF3AGpRqblfWgPLTlohtM2sKH6SwLHKS2bZYg7nvTZGN7jdT14e/vHshzHwkJ8V6fdjabFzk482f4Ddm/5Ap0ZH1JoT8M5JKXPQkkiAITDAzAq3j+kwuVxuAfCq3gTbX3h3/oFzHwWpL3G1w2yJRdRO+ruK77vmKcn6Tg9omnlV8cmBfNHsJOgk5mdFLtXMSxh72J775lvweP9W1OhQlzBX0lW++VuntiqnXsrKvCvoyr8sld4lKCdDNyMdKQqNPIcBPZkTa0xg7/O/Y7ee8elZxOpIeoJ0gFj51T+8QitnfgMwM6UGBcwL6CWSEFc0NAVwQqk6QWP7l7l15CY88eZRrDaPkYNofr+WR4dh2D5R+/KPHYPTL79I5i14A7R6mVS6VrCSATMtsuRFugWY2v2IH3v291ofvPD7hxL+0AAkrc1bue2T6hf/z8CZ3FS8OcCcIJ4BegEdAQeDp6C1+XY+uPyP9nu/7RAsBrESxFBsgRw8Aw8oHr5Eccklto8ZX3B1V/aLf3Jm7o69Dn0nfQCaT8vohvfah8+7L3GJQwp/KABimO27a8GC425Y5/28JUFmaCISnEQAlDAvHTAUoMtNOPEFlakfU1rr1aY25mNPP4fH+3cDaB7lEEJQg2IlHIakiSvvmCfn3/gAq8f8KhBa0tz9eU48O4CPXPzs0QOw+iGPkUvzVy1/5s2udOrnzFpmDkoVBO1YQPy9OARBBSg7IEskCAEIE6MQew5o/gjafFq0tUGbe57JJ3+4ESM372232A+Lkz3kMXRpXv6tR5e3lp71VfbNX4mp3OhUpUeBqekdOrnld8KHln/hKF2ACogtPWX7F7PSsW/MbTrQqTMFTAV0AlMgFMIrYB4IIjDHYB40FYGHo3qgFAOmtEvWAOWeteH5+mvx6Hv2HBYIA/QYkjy7+bFVYdFZX7Jqzylo5rlk4iEx+CLzXjRA9jy7xm5b8deHAsEfZOhhS5d+Y1lJq5dpyCECJQGzogdJWMqjllqCFuI0LIg4C+m6HDDXImdItEB6iWOxsncMlW64Ra3CVg5HeH/zk6vz+a+uU7uOxVQziFdPa3M8j7xlVAWOe/WH9U+fa1i/3HWwDKQHmxdkOP3qEnr61FrBU8Qb4Y3IjMgM8MURCB/S2YBSILKc8Hn7WvGmqnROTbwEKgyKqd13YqR/IlWaB9b+6ii8u3H9G0PPmV8juo6VRh6E6mgF9ZXYUaaomAkbCOw9/g73/rWXoS4B3P9c4EBUmAAk056aSzW+JKcwRLZX1CdFM1ZmzzcYX6sAFiJzNgWMBGk075WT49vCCz/4dOwzwA4q/IjkesP/fUeYd+LHEVwmoWX04mDSbi5RCIoUtFkQctBn3qonfAxv/atfADC1PzfT/VZ+EDvzVY+sLEvvxY4z8KR6djTuOMsKApAFoGRsa94FwOWEz4EsF5RCxyqylliJKjo9cR+e+PWdB9Y+BTU6jEiu129eg65T70VTPJq50dJAZJ9ZQ6cDzQCA4jATcvT1rfSnvukmiBDDOPRcYDXi0EPdideUpFqWkAcPEWdEPABvgg4g0S18HsHwFgHJgiRwmFxEUApgZk5LjcZ4V2PTPVH7g/sXngDqErJrN39QqsffjkZOyQ1C1aLylETHi1lDm453xm3CFhgw/+3Aan84cwEZAQJQc8Lua0HCA+IM0FRyRsELIIjMBJkBGZPgebKGNhDoAJHTSlBx0xPDo4+85rmo/RfN8AcGFKKEiHZfu/UuVz3+j91UHuJ3imiIFqbt2YNC0oSo6ArNGsUppgPEV1f599527mHMBWL0P33h4xdk0nW2WMNUKKClalPihEdSt8cpjBAaYCBMBWaE5bEBquk5VCRNrVSl1cyttf1vY5SovzT1DonhhD+o9p37J/dbtrCGqZA7Z44qYsZ2GWxp9mCIJXLRnYckFwABUsRJzkrVW2nBKgDfPehcYDUe1hHAFnSdcIOXqm+FaQrKMosXplmExI6MCQQ5TCM4s4fBknqUxewiCINkmbPGzm9sfuys72GAiqFZqSmlqr6zH1jgl77hc/QLrpDJVq6OHiJgCqbFPRUCI9sdDglIfbp9++JF2LNS9Qwcai5wCS6xEQDCfB1tYqei6cFUjaS+BJQOUIgpaKR3ld5ABUP8atHUH0CqE0K0DlUV5C3OTL7wUQDAUF1eLHz1vC8v7Trmsi/C916YN5q5OniItLOLkglkASV+n6UUZan9ZpICYZzKxIktgazaPa91qDQ4FMMHvvPTZZ989TH3fq2czyu7atMajQoqAFABQjAF+uCs5IKOBVf6+ZuybOmtAdNGcxpBiP6oEjVgwcxJSfPm3n/b9MNV/5pcLbQpd13yRed86wzf8wtfcdK7go2Z3Hv1ZsVwY59WP4pRIvGiVns6UwRUwoq2iwF5M+ecmODGXfICAGD04ATt3BM2mabhTDGhEQPUJRewqDHNCbZ23QGAtRpcvY5Q5Pjjz/z2heW+VZ+Hr54QGo2AzHnavryCRWCXGIcsWUbhdgVIceIWZVVHGIRsARhr7J0DAMV4ZfAAFPUsAWo8dcE9vRl63yEkXNRF9Lti8m0ESBNfkdDc+wOuf/KfAUq9Lm3hT1u1/gopnfI5tcoCm5kJzjtnVgjMdE6+LJHwtAMek8eH+DqENCYUwEwSQUt9w3zyWQOAdQ8f7lxAuN++HYAa6OoQW1TZeFUl61sW2DCIaDEJAIFAxqxBYQZow0b/Zj36m6tXP+RHFpOoS77irOfflJUWfhZaLoVWIzjvHC0JadIJqIWWZVb4Tt3XILEhhQQOTaAiRWueEPWcnmnpzOgT8W8vsaOeDQ6nWFPJFr09E4ksNAluTHt9cYxi4ipqM6PPTe/+j8+lkSZQl3DeOZvf7krHfjIPqmDT1DlHYxr6pv4CBSG1TGKHOUFc+Dti/98YeQpUYQYEiaMTCE29qs1MrW3d95q1xU7jUQEwAKpA7OKl3zm3JNXVDE1kIo6zpuQsUiLJskAbtvfj63f0T9RWslQfkeb5p//olpIcdxuNFOYEVK3I7RbNXTVWnjGoEyIx5xfqF5lVgKR5EKwzeS7uB0LQGP17AAH9cOgM5Y8MgPUJ+6ouu6ms1awVpoKIupR12pWUwShSUrbGt+VjT9wPCOrrpXnRGc/dVqqcfEuwPBhydU6lHTOKxRFGUxYFhDEcFalVAIgwMr7Z3ymREjMtoxJm8JnK+Pjz+U//z/0HKrp0ri2pOjRc3vvFY8rorakFZCKSAciKBnEa1jqDVdWJ5nvv+/a2a7cD9K9dvuXj3dnJt2hoBs9cPVU0ma8rDjDSbQLOCA2dz9TiRFwMkNyg7c9jXSCB0JwQI9TUFBCZeOEP8bUb9xyo6NK57UfEibt2/dw1ZelZKtYMGaAeRHFkBDzIipYc8qnxsannPwHU3OuX77x/XvW4d6vN5J7mPEQ8Y//Ap9UBh9nCMgJDiUUY0/sBsRZgHMZoiEtRMntDLUdLSs5jbOsnGg+sGMYA9UANkTm5QD0F5S6/8GafmJjK7BJbijF9KInzU7b3nm9v/cVNv376nq+qm391s9XIvYinapvGGmLEl6Sfdr63GAdQBMbEMnXW+JVx9AgxSZSYpGhwFZfZxM4vTDYe+d1IucGj3hUuUt9VC568qLdnxaMGgQhFVNrrMWyvvtBUSjptux4EHEvZwtfPhEaAimPa4SnYnElqlkjqLRYLY5pWC9Jnefua1JRNzdjgBaZkcAiWZT6UgdDcdffOf1z03sg27aC9xrkGQfZ2Hf+OqlalxamAIvjNwjHyAFVDjm537OtMgJm8YV7VJbIIprpCNJ3T4lRB6ahMaS3tFIrAg7HjbHHhBACNceKppcyph8/DxI7mru1/vPPryz/V4YUHb7TKXDbDf6VrZMlxC85f63x1oaEVq2KZdZeC+xcVIGiEUFRcLmZGMQqcYV8rCNqhtCF1nS1ZQF5YjKbGqxMx5xBc3A8wBwSZ2jbDiU+3mk/dueXB129KleYBidycLaAGaB0ISxeceH2371k4w0bwKkn7bK/AFby9SGdOROPAmKGqFScCbZohIBUss9eJ0xp9SwR5qrtF475f7H3E3YZgARYmm5K1Ngv5PWuOfrM58ZN/2vT4pVvbleXQ4c8g/eGlPtiVuKNctflvy4QwRuV39uASDU0EKMYuwoDgXcU5wE02x77f4I7PCmSdK3U3cwliEtfGLG2NSbH+hwCDi+5gQPABORzAKWm2JsYbU5u3T+7+zpYtW4am9i2pYXMdwPrD076Ek5Y89dp5vndVK7SsKqpMlJdtzRd1uyBHCCJOq1JyzVZjx4ztuG3Dj//8ridwz9TL+S9CtRpdvVjgOILJ82HFACbqe8uSHZ+dV1p0fcMaASIupO1MtpexgCCkQViSsjasEXIbv3fb+Hf//Eu7r9oMCFavNr94pM6DoX3IVFyvERgEMMjDHqcdKQADGNAhDNl7Kv9y0qsWXLhWs0qPSb5PsAsgDGSAmNOyUwDT+fi/jjZfuPVTW1b8e2y1PeRHcGk4nKD0//vnoC5wFgYFGMLi+ae9db7v7pm2ZoCLjtseiBABkrmyOjcRJn40Hrb92Z3Pn3Z/hzvARjDH3YCfFQD6AXvbSfdVqq15b1UAZUn/7UJBII0i6JGSmw7TExOt8Tt/PP7g7Z8ZvXEPQelHXes4Mr/8mQBgGHT9kHDqxNO/0tfVuyKXlmUQDTQqELqk5IMBk2HXV3ZPPnPr7XsveqrQ+qw9UbxiAaglf11YXvTOLnGYZjADWNKyKwN+Ih9bO9ba8qf/e/uKL3cAg70StH5IAIqmx58t/PaZ3ei5LLcQMqh2q9dpTu/e29p1+8YtX/nYXfjdCYI6CKD/FSb4QQE4K2WHxZVlvznPl8uB0EDDWHPHA1smvz906/gVzxRal1eo4AfL+wIIPtD7rWP+YfHktm+cSH7m+D3/cefip143y0L8YS01vBItYDD9t8OS3r4TSxL2/rSx6S//Yvvldz2LZ2eGQbcOgxz6GU5rL9vPAAa0duxAz+ys8N9Rzv8CgHAR5hKBsbwAAAAASUVORK5CYII=";

// src/surface/BrainMark.tsx
var import_jsx_runtime26 = require("react/jsx-runtime");
function BrainMark({ running = false, size = "1em" }) {
  return /* @__PURE__ */ (0, import_jsx_runtime26.jsxs)(
    "span",
    {
      className: "bf-mark",
      style: { fontSize: typeof size === "number" ? `${size}px` : size },
      "data-state": running ? "running" : "idle",
      "aria-hidden": true,
      children: [
        running && /* @__PURE__ */ (0, import_jsx_runtime26.jsxs)(import_jsx_runtime26.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime26.jsx)("span", { className: "bf-mark__pulse" }),
          /* @__PURE__ */ (0, import_jsx_runtime26.jsx)("span", { className: "bf-mark__pulse bf-mark__pulse--trail" })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime26.jsx)("span", { className: "bf-mark__glyph", children: /* @__PURE__ */ (0, import_jsx_runtime26.jsx)("img", { className: "bf-mark__img", src: BRAND_LOGO_SRC, width: 24, height: 24, alt: "", draggable: false }) })
      ]
    }
  );
}

// src/surface/SurfaceHeader.tsx
var import_jsx_runtime27 = require("react/jsx-runtime");
var DEFAULT_SURFACE_HEADER_LABELS = {
  historyShow: "Chat history",
  historyHide: "Back to the chat",
  newChat: "New chat",
  close: "Close"
};
function SurfaceHeader({
  title,
  running = false,
  context,
  presence,
  actions,
  history,
  onNewChat,
  expand,
  onClose,
  labels: overrides,
  className
}) {
  const labels = { ...DEFAULT_SURFACE_HEADER_LABELS, ...overrides };
  const historyLabel = history?.open ? labels.historyHide : labels.historyShow;
  return /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("header", { className: ["bf-shead", className].filter(Boolean).join(" "), children: [
    /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("span", { className: "bf-shead__brand", children: [
      /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("span", { className: "bf-shead__mark", children: /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(BrainMark, { running }) }),
      title != null && /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("span", { className: "bf-shead__title", children: title })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("div", { className: "bf-shead__context", children: context }),
    presence && /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("div", { className: "bf-shead__presence", children: presence }),
    actions,
    history && /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("span", { className: "bf-shead__badged", children: [
      /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(
        "button",
        {
          type: "button",
          className: "bf-shead__btn",
          onClick: history.onToggle,
          title: historyLabel,
          "aria-label": historyLabel,
          "aria-pressed": history.open,
          "aria-controls": history.open ? history.controls : void 0,
          children: /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(HeaderIcon, { d: "M3 12a9 9 0 1 0 3-6.7M3 4v4h4M12 8v4l3 2" })
        }
      ),
      (history.unread ?? 0) > 0 && /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("span", { className: "bf-shead__badge", children: history.unread > 99 ? "99+" : history.unread })
    ] }),
    onNewChat && /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("button", { type: "button", className: "bf-shead__btn", onClick: onNewChat, title: labels.newChat, "aria-label": labels.newChat, children: /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(HeaderIcon, { d: "M12 5v14M5 12h14" }) }),
    expand,
    onClose && /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("button", { type: "button", className: "bf-shead__btn", onClick: onClose, title: labels.close, "aria-label": labels.close, children: /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(HeaderIcon, { d: "M6 6l12 12M18 6L6 18" }) })
  ] });
}
function HeaderIcon({ d }) {
  return /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("svg", { width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, children: /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("path", { d }) });
}
var EXPAND_ICON_PATH = "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7";

// src/surface/SurfaceLauncher.tsx
var import_jsx_runtime28 = require("react/jsx-runtime");
function SurfaceLauncher({ onOpen, label, running = false, text, badge: badge2, markSize, className, dataAttrs }) {
  return /* @__PURE__ */ (0, import_jsx_runtime28.jsxs)(
    "button",
    {
      type: "button",
      onClick: onOpen,
      "aria-label": label,
      title: label,
      className: ["bf-launcher", className].filter(Boolean).join(" "),
      "data-state": running ? "running" : badge2 ? badge2.tone : "idle",
      ...dataAttrs,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime28.jsx)(BrainMark, { running, ...markSize !== void 0 ? { size: markSize } : {} }),
        text,
        badge2 && badge2.count > 0 && /* @__PURE__ */ (0, import_jsx_runtime28.jsx)(
          "span",
          {
            className: `bf-launcher__badge bf-launcher__badge--${badge2.tone}`,
            role: "status",
            "aria-label": badge2.label,
            title: badge2.label,
            children: badge2.count > 99 ? "99+" : badge2.count
          }
        )
      ]
    }
  );
}

// src/surface/SurfaceTabs.tsx
var import_react25 = require("react");

// src/optionStyle.ts
var nativeOptionStyle = {
  background: "var(--bf-ev-surface-solid, var(--bg-surface, var(--vscode-dropdown-background, Canvas)))",
  color: "var(--bf-ev-text, var(--bf-text, var(--vscode-dropdown-foreground, CanvasText)))"
};

// src/evermind/consoleStyles.ts
var C = {
  surface: "var(--bf-ev-surface, var(--bg-surface, var(--bf-surface, var(--vscode-editorWidget-background, transparent))))",
  surface2: "var(--bf-ev-surface-2, var(--bg-elevated, var(--bf-surface-2, var(--vscode-textBlockQuote-background, rgba(148,163,184,0.08)))))",
  border: "var(--bf-ev-border, var(--border-subtle, var(--bf-border, var(--vscode-panel-border, rgba(148,163,184,0.3)))))",
  text: "var(--bf-ev-text, var(--bf-text, inherit))",
  text2: "var(--bf-ev-text-2, var(--bf-text-muted))",
  accent: "var(--bf-ev-accent, var(--bf-accent))",
  danger: "var(--bf-ev-danger, var(--danger-text, #d9534f))",
  ok: "var(--bf-ev-ok, var(--success-text, #16a34a))",
  warnText: "var(--bf-warning-text, #92400e)",
  warnBg: "var(--bf-warning-bg, #fef3c7)",
  warnBorder: "var(--bf-warning-border, #f59e0b)"
};
var italic = { margin: 0, fontSize: "0.78rem", color: C.text2, fontStyle: "italic" };
var fieldLabel = { fontSize: "0.78rem", fontWeight: 600, color: C.text2 };
var fieldTitle = { fontSize: "0.82rem", fontWeight: 600, color: C.text };
var fieldHint = { fontSize: "0.72rem", color: C.text2, lineHeight: 1.4 };
var select = {
  padding: "7px 9px",
  fontSize: "0.8rem",
  borderRadius: 8,
  border: `1px solid ${C.border}`,
  background: C.surface2,
  color: C.text,
  boxSizing: "border-box"
};
var optionStyle = nativeOptionStyle;
var sectionBlock = {
  display: "flex",
  flexDirection: "column",
  gap: 6,
  borderTop: `1px solid ${C.border}`,
  paddingTop: 10
};
var outputBox = {
  fontFamily: "var(--vscode-editor-font-family, ui-monospace, SFMono-Regular, Menlo, monospace)",
  fontSize: "0.74rem",
  lineHeight: 1.5,
  whiteSpace: "pre-wrap",
  wordBreak: "break-word",
  background: C.surface,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: "8px 10px",
  color: C.text,
  maxHeight: 220,
  overflow: "auto"
};
function primaryBtn(disabled) {
  return {
    padding: "8px 14px",
    fontSize: "0.8rem",
    fontWeight: 600,
    borderRadius: 8,
    border: "1px solid transparent",
    background: disabled ? C.surface2 : C.accent,
    color: disabled ? C.text2 : "#fff",
    cursor: disabled ? "not-allowed" : "pointer",
    whiteSpace: "nowrap"
  };
}
function outlineBtn(disabled, border, color) {
  return {
    padding: "8px 14px",
    fontSize: "0.8rem",
    fontWeight: 600,
    borderRadius: 8,
    border: `1px solid ${border}`,
    background: "transparent",
    color: disabled ? C.text2 : color,
    cursor: disabled ? "not-allowed" : "pointer",
    whiteSpace: "nowrap",
    opacity: disabled ? 0.7 : 1
  };
}
var secondaryBtn = (disabled) => outlineBtn(disabled, C.border, C.text);
var dangerBtn = (disabled) => outlineBtn(disabled, disabled ? C.border : C.danger, C.danger);
var ghostBtn = {
  marginLeft: "auto",
  padding: "2px 8px",
  fontSize: "0.9rem",
  lineHeight: 1,
  borderRadius: 6,
  border: `1px solid ${C.border}`,
  background: "transparent",
  color: C.text2,
  cursor: "pointer"
};
var linkBtn = {
  padding: 0,
  fontSize: "0.7rem",
  fontWeight: 600,
  border: "none",
  background: "transparent",
  color: C.accent,
  cursor: "pointer"
};
function pill(seeded) {
  return {
    fontSize: 11,
    fontWeight: 600,
    padding: "3px 10px",
    borderRadius: 999,
    border: `1px solid ${C.border}`,
    background: C.surface2,
    color: seeded ? C.accent : C.text2
  };
}
function tag(muted) {
  return {
    fontSize: "0.64rem",
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    padding: "1px 6px",
    borderRadius: 5,
    border: `1px solid ${C.border}`,
    color: muted ? C.text2 : C.accent,
    background: C.surface
  };
}
function verdictTag(tone) {
  const color = tone === "ok" ? C.ok : tone === "warn" ? C.warnText : C.danger;
  return {
    fontSize: "0.62rem",
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    padding: "1px 6px",
    borderRadius: 5,
    whiteSpace: "nowrap",
    color,
    border: `1px solid ${color}`,
    ...tone === "warn" ? { background: C.warnBg } : {}
  };
}
var warnBox = {
  margin: 0,
  fontSize: "0.74rem",
  lineHeight: 1.5,
  borderRadius: 6,
  padding: "6px 8px",
  color: C.warnText,
  background: C.warnBg,
  border: `1px solid ${C.warnBorder}`
};

// src/surface/SurfaceTabs.tsx
var import_jsx_runtime29 = require("react/jsx-runtime");
function SurfaceTabs({ tabs, activeId, onSelect, label, idPrefix, className, panelClassName }) {
  const stripRef = (0, import_react25.useRef)(null);
  const onKeyDown = (0, import_react25.useCallback)((e) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    const i = tabs.findIndex((t) => t.id === activeId);
    const last = tabs.length - 1;
    const next = e.key === "Home" ? 0 : e.key === "End" ? last : e.key === "ArrowLeft" ? i <= 0 ? last : i - 1 : i >= last ? 0 : i + 1;
    const target = tabs[next];
    if (!target) return;
    onSelect(target.id);
    stripRef.current?.querySelector(`[id="${idPrefix}-tab-${target.id}"]`)?.focus();
  }, [activeId, idPrefix, onSelect, tabs]);
  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];
  return /* @__PURE__ */ (0, import_jsx_runtime29.jsxs)("div", { className: ["bf-tabs", className].filter(Boolean).join(" "), children: [
    /* @__PURE__ */ (0, import_jsx_runtime29.jsx)(
      "div",
      {
        ref: stripRef,
        role: "tablist",
        "aria-label": label,
        onKeyDown,
        style: {
          display: "flex",
          flexWrap: "wrap",
          gap: 4,
          borderBottom: `1px solid ${C.border}`,
          paddingBottom: 0,
          marginTop: 2
        },
        children: tabs.map((tab) => {
          const selected = tab.id === active?.id;
          return /* @__PURE__ */ (0, import_jsx_runtime29.jsxs)(
            "button",
            {
              id: `${idPrefix}-tab-${tab.id}`,
              type: "button",
              role: "tab",
              "aria-selected": selected,
              "aria-controls": `${idPrefix}-panel-${tab.id}`,
              tabIndex: selected ? 0 : -1,
              onClick: () => onSelect(tab.id),
              style: {
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 12px",
                fontSize: "0.79rem",
                fontWeight: selected ? 700 : 600,
                border: "none",
                background: "transparent",
                cursor: "pointer",
                color: selected ? C.accent : C.text2,
                // The active marker is a bottom rule flush with the strip's own border,
                // so the selected tab reads as attached to its panel in both themes
                // without depending on a filled background colour.
                boxShadow: selected ? `inset 0 -2px 0 0 ${C.accent}` : "none",
                whiteSpace: "nowrap"
              },
              children: [
                tab.label,
                tab.badge && /* @__PURE__ */ (0, import_jsx_runtime29.jsx)(
                  "span",
                  {
                    "aria-hidden": true,
                    style: {
                      fontSize: "0.62rem",
                      fontWeight: 700,
                      lineHeight: 1.6,
                      minWidth: 16,
                      textAlign: "center",
                      padding: "0 5px",
                      borderRadius: 999,
                      color: tab.badgeTone === "bad" ? C.danger : C.text2,
                      border: `1px solid ${tab.badgeTone === "bad" ? C.danger : C.border}`
                    },
                    children: tab.badge
                  }
                )
              ]
            },
            tab.id
          );
        })
      }
    ),
    active && /* @__PURE__ */ (0, import_jsx_runtime29.jsx)(
      "div",
      {
        id: `${idPrefix}-panel-${active.id}`,
        role: "tabpanel",
        "aria-labelledby": `${idPrefix}-tab-${active.id}`,
        tabIndex: 0,
        className: ["bf-tabs__panel", panelClassName].filter(Boolean).join(" "),
        children: active.content
      }
    )
  ] });
}

// src/surface/AiSurface.tsx
var import_jsx_runtime30 = require("react/jsx-runtime");
function AiSurface({ header, rail, thread, empty, notices, footer, className, label, dataAttrs }) {
  return /* @__PURE__ */ (0, import_jsx_runtime30.jsxs)("section", { className: ["bf-surface", className].filter(Boolean).join(" "), "aria-label": label, ...dataAttrs, children: [
    header,
    rail != null && rail !== false && /* @__PURE__ */ (0, import_jsx_runtime30.jsx)("div", { className: "bf-surface__rail", children: rail }),
    /* @__PURE__ */ (0, import_jsx_runtime30.jsx)("div", { className: "bf-surface__body", children: empty ?? thread }),
    notices != null && notices !== false && /* @__PURE__ */ (0, import_jsx_runtime30.jsx)("div", { className: "bf-surface__notices", children: notices }),
    footer
  ] });
}

// src/surface/SurfaceFooter.tsx
var import_jsx_runtime31 = require("react/jsx-runtime");
function SurfaceFooter({ confirm, question, above, composer, status, footnote, className, dataAttrs }) {
  return /* @__PURE__ */ (0, import_jsx_runtime31.jsxs)("div", { className: ["bf-surface__footer", className].filter(Boolean).join(" "), ...dataAttrs, children: [
    above,
    confirm,
    question,
    composer,
    status != null && status !== false && /* @__PURE__ */ (0, import_jsx_runtime31.jsx)("div", { className: "bf-surface__status", role: "status", children: status }),
    footnote
  ] });
}

// src/surface/SurfaceEmptyState.tsx
var import_jsx_runtime32 = require("react/jsx-runtime");
function SurfaceEmptyState({ layout, title, hint, controls, composer, starters }) {
  const docked = layout === "docked";
  return /* @__PURE__ */ (0, import_jsx_runtime32.jsxs)("div", { className: `bf-empty bf-empty--${layout}`, children: [
    docked ? /* @__PURE__ */ (0, import_jsx_runtime32.jsx)("div", { className: "bf-empty__greet", children: /* @__PURE__ */ (0, import_jsx_runtime32.jsxs)("div", { className: "bf-empty__copy", children: [
      /* @__PURE__ */ (0, import_jsx_runtime32.jsx)("div", { className: "bf-empty__title", children: title }),
      /* @__PURE__ */ (0, import_jsx_runtime32.jsx)("div", { className: "bf-empty__hint", children: hint })
    ] }) }) : /* @__PURE__ */ (0, import_jsx_runtime32.jsxs)(import_jsx_runtime32.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime32.jsx)("div", { className: "bf-empty__title", children: title }),
      /* @__PURE__ */ (0, import_jsx_runtime32.jsx)("div", { className: "bf-empty__hint", children: hint })
    ] }),
    controls != null && /* @__PURE__ */ (0, import_jsx_runtime32.jsx)("div", { className: "bf-empty__controls", children: controls }),
    !docked && composer != null && /* @__PURE__ */ (0, import_jsx_runtime32.jsx)("div", { className: "bf-empty__composer", children: composer }),
    starters != null && /* @__PURE__ */ (0, import_jsx_runtime32.jsx)("div", { className: "bf-empty__starters", children: starters })
  ] });
}

// src/surface/StarterTiles.tsx
var import_jsx_runtime33 = require("react/jsx-runtime");
function StarterGroup({ heading, ariaLabel, children }) {
  return /* @__PURE__ */ (0, import_jsx_runtime33.jsxs)("section", { className: "bf-starters", children: [
    /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("h3", { className: "bf-starters__heading", children: heading }),
    /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("div", { role: "group", "aria-label": ariaLabel ?? heading, className: "bf-starters__grid", children })
  ] });
}
function StarterTile({ icon, label, hint, onClick, pressed, disabled }) {
  return /* @__PURE__ */ (0, import_jsx_runtime33.jsxs)(
    "button",
    {
      type: "button",
      className: "bf-starter",
      onClick,
      disabled,
      "aria-pressed": pressed,
      title: hint,
      children: [
        icon != null && /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("span", { "aria-hidden": true, className: "bf-starter__icon", children: icon }),
        /* @__PURE__ */ (0, import_jsx_runtime33.jsxs)("span", { className: "bf-starter__text", children: [
          /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("span", { className: "bf-starter__label", children: label }),
          /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("span", { className: "bf-starter__hint", children: hint })
        ] })
      ]
    }
  );
}

// src/surface/ChatHistory.tsx
var import_react26 = require("react");

// src/surface/ChatTicketStats.tsx
var import_jsx_runtime34 = require("react/jsx-runtime");
var isCount = (n2) => typeof n2 === "number" && Number.isFinite(n2) && n2 >= 0;
function chatTicketStatsText(input, labels) {
  if (!isCount(input.ticketCount)) return null;
  const count2 = input.ticketCount;
  if (count2 === 0) return { text: labels.ticketStatsNone, aria: labels.ticketStatsNone, empty: true };
  const pct = displayChatProgressPct(input.ticketProgressPct);
  if (pct == null) {
    const text = fill(count2 === 1 ? labels.ticketStatsCountOne : labels.ticketStatsCountOnly, { count: count2 });
    return { text, aria: text, empty: false };
  }
  if (isCount(input.ticketOpenCount) && isCount(input.ticketDoneCount) && input.ticketOpenCount + input.ticketDoneCount > 0) {
    const values2 = { pct, open: input.ticketOpenCount, done: input.ticketDoneCount, count: count2 };
    return { text: fill(labels.ticketStats, values2), aria: fill(labels.ticketStatsAria, values2), empty: false };
  }
  const values = { pct, count: count2 };
  return { text: fill(labels.ticketStatsCount, values), aria: fill(labels.ticketStatsCountAria, values), empty: false };
}
function ChatTicketStats({ chat, labels }) {
  const stats = chatTicketStatsText(chat, labels);
  if (!stats) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime34.jsx)(
    "span",
    {
      className: "bf-chatrow__tickets",
      "data-empty": stats.empty ? "true" : void 0,
      title: stats.aria,
      children: stats.text
    }
  );
}

// src/surface/ChatHistory.tsx
var import_jsx_runtime35 = require("react/jsx-runtime");
function ActionIcon({ label, children }) {
  return /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)("svg", { width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round", role: "img", "aria-label": label, children: [
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("title", { children: label }),
    children
  ] });
}
var ACTION_ICONS = {
  /** Rename — a pencil. */
  rename: /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)(import_jsx_runtime35.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M12 20h9" }),
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" })
  ] }),
  /** Summarize — a four-point sparkle. */
  summarize: /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8Z" }),
  /** Archive — a box with a slot. */
  archive: /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)(import_jsx_runtime35.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("rect", { x: "3", y: "4", width: "18", height: "4", rx: "1" }),
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8" }),
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M10 12h4" })
  ] }),
  /** Unarchive — a box with an up arrow (the mirror of Archive). */
  unarchive: /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)(import_jsx_runtime35.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("rect", { x: "3", y: "4", width: "18", height: "4", rx: "1" }),
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8" }),
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M12 11v6" }),
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "m9 13 3-3 3 3" })
  ] }),
  /** Delete — a trash can. */
  delete: /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)(import_jsx_runtime35.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M3 6h18" }),
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" }),
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" }),
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M10 11v6" }),
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M14 11v6" })
  ] }),
  /** Open chat — a speech bubble. */
  openChat: /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" }),
  /** Resume — a play triangle. */
  resume: /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "m6 4 14 8-14 8Z" }),
  /** Dismiss — an ×. */
  dismiss: /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)(import_jsx_runtime35.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M18 6 6 18" }),
    /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "m6 6 12 12" })
  ] })
};
var DEFAULT_CHAT_HISTORY_LABELS = {
  loading: "Loading\u2026",
  empty: "No chats yet",
  noMatch: "No chats match",
  actions: "Chat actions",
  actionsAria: "Actions for {title}",
  rename: "Rename",
  summarize: "Summarize",
  delete: "Delete",
  archive: "Archive",
  unarchive: "Unarchive",
  untitled: "Chat {id}",
  daysIdle: "{days}D",
  ticketStats: "{pct}% \xB7 {open} open \xB7 {done} done",
  ticketStatsAria: "{pct}% complete: {open} open and {done} done tickets",
  ticketStatsCount: "{pct}% \xB7 {count} tickets",
  ticketStatsCountAria: "{pct}% complete across {count} tickets",
  ticketStatsCountOnly: "{count} tickets",
  ticketStatsCountOne: "{count} ticket",
  ticketStatsNone: "No tickets",
  interrupted: "Interrupted",
  openChat: "Open chat",
  resume: "Resume",
  dismiss: "Dismiss",
  resumeFailed: "Couldn't resume"
};
function chatHistoryLabelsFrom(lookup) {
  return stringsFrom(DEFAULT_CHAT_HISTORY_LABELS, lookup);
}
function InterruptedRunRow({ state, className }) {
  const labels = { ...DEFAULT_CHAT_HISTORY_LABELS, ...state.labels };
  const disabled = state.pending;
  return /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)(
    "div",
    {
      className: ["bf-chatrow", "bf-chatrow--interrupted", className].filter(Boolean).join(" "),
      role: "listitem",
      "data-run-id": state.runId,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)("div", { className: "bf-chatrow__head", children: [
          /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("span", { className: "bf-chatrow__marker", "aria-hidden": true, children: /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)("svg", { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.2", strokeLinecap: "round", children: [
            /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M12 2a10 10 0 0 1 10 10" }),
            /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("path", { d: "M12 22A10 10 0 1 1 22 12" })
          ] }) }),
          /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("span", { className: "bf-chatrow__title", children: state.interruptedAtLabel }),
          /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)("span", { className: "bf-chatrow__meta", children: [
            "\xB7 ",
            labels.interrupted ?? "Interrupted"
          ] })
        ] }),
        state.failed && !state.pending && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("div", { className: "bf-chatrow__meta", role: "alert", children: labels.resumeFailed ?? "Couldn't resume" }),
        /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)("div", { className: "bf-chatrow__actions", children: [
          state.resumable && state.onOpen && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("button", { type: "button", className: "bf-chatrow__action", disabled, title: labels.openChat ?? "Open chat", "aria-label": labels.openChat ?? "Open chat", onClick: state.onOpen, children: /* @__PURE__ */ (0, import_jsx_runtime35.jsx)(ActionIcon, { label: labels.openChat ?? "Open chat", children: ACTION_ICONS.openChat }) }),
          state.resumable && state.onResume && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("button", { type: "button", className: "bf-chatrow__action", disabled, title: labels.resume ?? "Resume", "aria-label": labels.resume ?? "Resume", onClick: state.onResume, children: /* @__PURE__ */ (0, import_jsx_runtime35.jsx)(ActionIcon, { label: labels.resume ?? "Resume", children: ACTION_ICONS.resume }) }),
          state.onDismiss && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("button", { type: "button", className: "bf-chatrow__action", disabled, title: labels.dismiss ?? "Dismiss", "aria-label": labels.dismiss ?? "Dismiss", onClick: state.onDismiss, children: /* @__PURE__ */ (0, import_jsx_runtime35.jsx)(ActionIcon, { label: labels.dismiss ?? "Dismiss", children: ACTION_ICONS.dismiss }) })
        ] })
      ]
    }
  );
}
function ChatHistoryList({ loading, total, children, filter, labels: overrides, id, className }) {
  const labels = { ...DEFAULT_CHAT_HISTORY_LABELS, ...overrides };
  const hasRows = Array.isArray(children) ? children.length > 0 : children != null && children !== false;
  const status = hasRows ? null : loading ? labels.loading : total === 0 ? labels.empty : labels.noMatch;
  return /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)("div", { id, className: ["bf-history", className].filter(Boolean).join(" "), "aria-busy": loading || void 0, children: [
    filter != null && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("div", { className: "bf-history__filter", children: filter }),
    status != null && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("div", { className: "bf-history__status", role: "status", children: status }),
    hasRows && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("div", { role: "list", className: "bf-history__rows", children })
  ] });
}
var ChatHistoryRow = (0, import_react26.memo)(function ChatHistoryRow2({
  chat,
  active,
  onOpen,
  meta,
  marker,
  renaming = false,
  renameValue = "",
  onStartRename,
  onRenameChange,
  onSubmitRename,
  onCancelRename,
  onSummarize,
  summarizing = false,
  onArchive,
  archiving = false,
  archived = false,
  onUnarchive,
  unarchiving = false,
  onDelete,
  deleting = false,
  extraActions,
  labels: overrides,
  className
}) {
  const labels = { ...DEFAULT_CHAT_HISTORY_LABELS, ...overrides };
  const submitRename = () => onSubmitRename?.(chat.id, renameValue);
  const daysIdle = chat.daysIdle != null && Number.isFinite(chat.daysIdle) && chat.daysIdle >= 1 ? fill(labels.daysIdle, { days: Math.floor(chat.daysIdle) }) : null;
  const canArchive = Boolean(onArchive) && !archived;
  const hasActions = Boolean(onStartRename || onSummarize || canArchive || onUnarchive || onDelete || extraActions);
  return /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)(
    "div",
    {
      className: ["bf-chatrow", className].filter(Boolean).join(" "),
      "data-active": active ? "true" : void 0,
      role: "listitem",
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)("div", { className: "bf-chatrow__head", children: [
          renaming ? marker != null && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("span", { className: "bf-chatrow__marker", children: marker }) : /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)(
            "button",
            {
              type: "button",
              className: "bf-chatrow__open",
              "aria-current": active ? "true" : void 0,
              onClick: () => onOpen(chat.id),
              children: [
                marker != null && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("span", { className: "bf-chatrow__marker", children: marker }),
                /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("span", { className: "bf-chatrow__title", children: chat.title.trim() || fill(labels.untitled, { id: chat.id }) })
              ]
            }
          ),
          renaming && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)(
            "input",
            {
              autoFocus: true,
              className: "bf-chatrow__rename",
              value: renameValue,
              "aria-label": labels.rename,
              onChange: (e) => onRenameChange?.(e.target.value),
              onBlur: submitRename,
              onKeyDown: (e) => {
                e.stopPropagation();
                if (e.key === "Enter") submitRename();
                if (e.key === "Escape") onCancelRename?.();
              }
            }
          ),
          !renaming && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)(ChatTicketStats, { chat, labels }),
          !renaming && daysIdle != null && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("span", { className: "bf-chatrow__days", title: daysIdle, children: daysIdle }),
          !renaming && chat.stats != null && chat.stats !== "" && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("span", { className: "bf-chatrow__stats", title: chat.stats, children: chat.stats })
        ] }),
        meta != null && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("div", { className: "bf-chatrow__meta", children: meta }),
        !renaming && hasActions && /* @__PURE__ */ (0, import_jsx_runtime35.jsxs)("div", { className: "bf-chatrow__actions", children: [
          onStartRename && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("button", { type: "button", className: "bf-chatrow__action", title: labels.rename, "aria-label": labels.rename, onClick: () => onStartRename(chat), children: /* @__PURE__ */ (0, import_jsx_runtime35.jsx)(ActionIcon, { label: labels.rename, children: ACTION_ICONS.rename }) }),
          onSummarize && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("button", { type: "button", className: "bf-chatrow__action", title: labels.summarize, "aria-label": labels.summarize, onClick: () => onSummarize(chat.id), disabled: summarizing, "aria-busy": summarizing || void 0, children: /* @__PURE__ */ (0, import_jsx_runtime35.jsx)(ActionIcon, { label: labels.summarize, children: ACTION_ICONS.summarize }) }),
          canArchive && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("button", { type: "button", className: "bf-chatrow__action", title: labels.archive, "aria-label": labels.archive, onClick: () => onArchive?.(chat), disabled: archiving, "aria-busy": archiving || void 0, children: /* @__PURE__ */ (0, import_jsx_runtime35.jsx)(ActionIcon, { label: labels.archive, children: ACTION_ICONS.archive }) }),
          onUnarchive && archived && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("button", { type: "button", className: "bf-chatrow__action", title: labels.unarchive, "aria-label": labels.unarchive, onClick: () => onUnarchive(chat), disabled: unarchiving, "aria-busy": unarchiving || void 0, children: /* @__PURE__ */ (0, import_jsx_runtime35.jsx)(ActionIcon, { label: labels.unarchive, children: ACTION_ICONS.unarchive }) }),
          onDelete && /* @__PURE__ */ (0, import_jsx_runtime35.jsx)("button", { type: "button", className: "bf-chatrow__action bf-chatrow__action--danger", title: labels.delete, "aria-label": labels.delete, onClick: () => onDelete(chat), disabled: deleting, "aria-busy": deleting || void 0, children: /* @__PURE__ */ (0, import_jsx_runtime35.jsx)(ActionIcon, { label: labels.delete, children: ACTION_ICONS.delete }) }),
          extraActions
        ] })
      ]
    }
  );
});

// src/surface/useChatRowActions.ts
var import_react27 = require("react");
function useChatRowActions(options) {
  const opts = (0, import_react27.useRef)(options);
  opts.current = options;
  const [renamingId, setRenamingId] = (0, import_react27.useState)(null);
  const [renameValue, setRenameValue] = (0, import_react27.useState)("");
  const [summarizingId, setSummarizingId] = (0, import_react27.useState)(null);
  const [archivingId, setArchivingId] = (0, import_react27.useState)(null);
  const [unarchivingId, setUnarchivingId] = (0, import_react27.useState)(null);
  const [deletingId, setDeletingId] = (0, import_react27.useState)(null);
  const [busyId, setBusyId] = (0, import_react27.useState)(null);
  const renameFrom = (0, import_react27.useRef)("");
  const settled = (0, import_react27.useRef)(null);
  const openChat = (0, import_react27.useCallback)((id) => {
    opts.current.onOpen(id);
  }, []);
  const startRename = (0, import_react27.useCallback)((chat) => {
    settled.current = null;
    renameFrom.current = chat.title;
    setRenamingId(chat.id);
    setRenameValue(chat.title);
  }, []);
  const endRename = (0, import_react27.useCallback)((id) => {
    settled.current = id;
    setRenamingId(null);
    setRenameValue("");
  }, []);
  const renamingRef = (0, import_react27.useRef)(renamingId);
  renamingRef.current = renamingId;
  const cancelRename = (0, import_react27.useCallback)(() => endRename(renamingRef.current), [endRename]);
  const submitRename = (0, import_react27.useCallback)(async (id, value) => {
    if (settled.current === id) return;
    endRename(id);
    const title = value.trim();
    if (!title || title === renameFrom.current.trim()) return;
    await opts.current.rename(id, title);
  }, [endRename]);
  const onSummarize = (0, import_react27.useCallback)(async (id) => {
    setSummarizingId(id);
    try {
      await opts.current.summarize?.(id);
    } finally {
      setSummarizingId((cur) => cur === id ? null : cur);
    }
  }, []);
  const onArchive = (0, import_react27.useCallback)(async (chat) => {
    const { archive, isArchived } = opts.current;
    if (!archive || isArchived?.(chat.id)) return;
    setArchivingId(chat.id);
    try {
      await archive({ id: chat.id, title: chat.title });
    } finally {
      setArchivingId((cur) => cur === chat.id ? null : cur);
    }
  }, []);
  const onUnarchive = (0, import_react27.useCallback)(async (chat) => {
    const { unarchive, isArchived } = opts.current;
    if (!unarchive || !isArchived?.(chat.id)) return;
    setUnarchivingId(chat.id);
    try {
      await unarchive({ id: chat.id, title: chat.title });
    } finally {
      setUnarchivingId((cur) => cur === chat.id ? null : cur);
    }
  }, []);
  const onDelete = (0, import_react27.useCallback)(async (chat) => {
    const { confirmDelete, remove } = opts.current;
    if (!remove) return;
    if (confirmDelete && !await confirmDelete({ id: chat.id, title: chat.title })) return;
    setDeletingId(chat.id);
    try {
      await remove({ id: chat.id, title: chat.title });
    } finally {
      setDeletingId((cur) => cur === chat.id ? null : cur);
    }
  }, []);
  const onAssign = (0, import_react27.useCallback)(async (chatId, projectId) => {
    setBusyId(chatId);
    try {
      await opts.current.assign?.(chatId, projectId);
    } finally {
      setBusyId((cur) => cur === chatId ? null : cur);
    }
  }, []);
  const hasSummarize = Boolean(options.summarize);
  const hasArchive = Boolean(options.archive);
  const hasUnarchive = Boolean(options.unarchive);
  const hasRemove = Boolean(options.remove);
  const rowProps = (id) => {
    const renaming = renamingId === id;
    const archived = options.isArchived?.(id) ?? false;
    return {
      onOpen: openChat,
      renaming,
      renameValue: renaming ? renameValue : "",
      onStartRename: startRename,
      onRenameChange: setRenameValue,
      onSubmitRename: submitRename,
      onCancelRename: cancelRename,
      onSummarize: hasSummarize ? onSummarize : void 0,
      summarizing: summarizingId === id,
      onArchive: hasArchive && !archived ? onArchive : void 0,
      archiving: archivingId === id,
      archived,
      // Unarchive is the mirror: offered on an ALREADY-archived row only.
      onUnarchive: hasUnarchive && archived ? onUnarchive : void 0,
      unarchiving: unarchivingId === id,
      onDelete: hasRemove ? onDelete : void 0,
      deleting: deletingId === id
    };
  };
  return {
    renamingId,
    renameValue,
    setRenameValue,
    summarizingId,
    archivingId,
    unarchivingId,
    deletingId,
    busyId,
    openChat,
    startRename,
    cancelRename,
    submitRename,
    onSummarize,
    onArchive,
    onUnarchive,
    onDelete,
    onAssign,
    rowProps
  };
}

// src/surface/useDismissibleNotice.ts
var import_react28 = require("react");
function useDismissibleNotice(values) {
  const [dismissed, setDismissed] = (0, import_react28.useState)("");
  const key = values.join(",");
  const dismiss = (0, import_react28.useCallback)(() => setDismissed(key), [key]);
  return { show: values.length > 0 && dismissed !== key, dismiss };
}

// src/composer/SuggestionRow.tsx
var import_react29 = require("react");
var import_jsx_runtime36 = require("react/jsx-runtime");
var SuggestionRow = (0, import_react29.memo)(function SuggestionRow2({ items, ariaLabel }) {
  if (items.length === 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime36.jsx)("div", { className: "bf-suggest", role: "group", "aria-label": ariaLabel, "data-testid": "composer-suggestions", children: items.map((item) => /* @__PURE__ */ (0, import_jsx_runtime36.jsx)("button", { type: "button", className: "bf-suggest__chip", onClick: item.onSelect, children: item.label }, item.id)) });
});

// src/composer/QueuedTurnChips.tsx
var import_jsx_runtime37 = require("react/jsx-runtime");
var DEFAULT_QUEUED_TURN_LABELS = {
  list: "Queued messages",
  hint: "Queued \u2014 sends when the run finishes",
  steer: "Steer now",
  steerHint: "Send it into the running turn now instead of after it",
  remove: "Remove"
};
function QueuedTurnChips({ items, textOf, onRemove, onSteer, canSteer, labels: overrides }) {
  if (items.length === 0) return null;
  const labels = { ...DEFAULT_QUEUED_TURN_LABELS, ...overrides };
  return /* @__PURE__ */ (0, import_jsx_runtime37.jsxs)("div", { className: "bf-queued", role: "list", "aria-label": labels.list, children: [
    /* @__PURE__ */ (0, import_jsx_runtime37.jsx)("span", { className: "bf-queued__hint", children: labels.hint }),
    items.map((item) => {
      const text = textOf(item.value);
      return /* @__PURE__ */ (0, import_jsx_runtime37.jsxs)("span", { className: "bf-queued__chip", role: "listitem", title: text, children: [
        /* @__PURE__ */ (0, import_jsx_runtime37.jsx)("span", { className: "bf-queued__text", children: text }),
        onSteer && (canSteer?.(item) ?? true) && /* @__PURE__ */ (0, import_jsx_runtime37.jsx)("button", { type: "button", className: "bf-queued__steer", onClick: () => onSteer(item), title: labels.steerHint, children: labels.steer }),
        /* @__PURE__ */ (0, import_jsx_runtime37.jsx)("button", { type: "button", className: "bf-queued__x", onClick: () => onRemove(item.id), "aria-label": labels.remove, children: "\xD7" })
      ] }, item.id);
    })
  ] });
}

// src/composer/ContextChip.tsx
var import_react30 = require("react");
var import_jsx_runtime38 = require("react/jsx-runtime");
function ContextChipImpl({ label, value, options = [], onChange, icon, className }) {
  const classes = ["bf-ctxchip", className].filter(Boolean).join(" ");
  if (!onChange) {
    return /* @__PURE__ */ (0, import_jsx_runtime38.jsxs)("span", { className: classes, role: "note", "aria-label": `${label}: ${value}`, title: value, children: [
      icon && /* @__PURE__ */ (0, import_jsx_runtime38.jsx)("span", { className: "bf-ctxchip__icon", "aria-hidden": true, children: icon }),
      /* @__PURE__ */ (0, import_jsx_runtime38.jsx)("span", { className: "bf-ctxchip__text", children: value })
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime38.jsxs)("label", { className: classes, children: [
    icon && /* @__PURE__ */ (0, import_jsx_runtime38.jsx)("span", { className: "bf-ctxchip__icon", "aria-hidden": true, children: icon }),
    /* @__PURE__ */ (0, import_jsx_runtime38.jsx)("select", { "aria-label": label, value, onChange: (event) => onChange(event.target.value), children: options.map((option) => /* @__PURE__ */ (0, import_jsx_runtime38.jsx)("option", { value: option.value, disabled: option.disabled, children: option.label }, option.value)) })
  ] });
}
var ContextChip = (0, import_react30.memo)(ContextChipImpl);

// src/PromptPanel.tsx
var import_jsx_runtime39 = require("react/jsx-runtime");
function PromptPanel({
  input,
  context,
  actions,
  primaryAction,
  status,
  overlay,
  active = false,
  dragging = false,
  className,
  style,
  ...rest
}) {
  const actionGap = "var(--prompt-panel-action-gap, var(--bf-ctl-gap, 6px))";
  const panelStyle = {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    gap: "var(--prompt-panel-gap, var(--bf-ctl-gap, 6px))",
    width: "100%",
    boxSizing: "border-box",
    padding: "var(--prompt-panel-pad-y, var(--bf-ctl-pad-y, 10px)) var(--prompt-panel-pad-x, var(--bf-ctl-pad-x, 12px))",
    borderRadius: "var(--prompt-panel-radius, 18px)",
    border: `1px solid ${active ? "var(--prompt-panel-active-border, var(--bf-accent, #3b82f6))" : "var(--prompt-panel-border, var(--bf-border, rgba(148,163,184,.35)))"}`,
    background: "var(--prompt-panel-bg, var(--bf-field, var(--bf-surface, rgba(15,23,42,.96))))",
    boxShadow: active ? "var(--prompt-panel-active-ring, 0 0 0 1px var(--bf-accent, #3b82f6))" : "var(--prompt-panel-shadow, none)",
    transition: "border-color 120ms ease, box-shadow 120ms ease, background 120ms ease",
    ...dragging ? { borderStyle: "dashed", background: "var(--prompt-panel-drag-bg, var(--surface-interactive, var(--bf-accent-soft, rgba(59,130,246,.1))))" } : null,
    ...style
  };
  return /* @__PURE__ */ (0, import_jsx_runtime39.jsxs)(
    "div",
    {
      ...rest,
      className: ["bf-prompt-panel", active && "bf-prompt-panel--active", dragging && "bf-prompt-panel--drag", className].filter(Boolean).join(" "),
      style: panelStyle,
      children: [
        overlay,
        status ? /* @__PURE__ */ (0, import_jsx_runtime39.jsx)("div", { className: "bf-prompt-panel__status", children: status }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime39.jsx)("div", { className: "bf-prompt-panel__input", style: { display: "flex", width: "100%", minWidth: 0 }, children: input }),
        /* @__PURE__ */ (0, import_jsx_runtime39.jsxs)(
          "div",
          {
            className: "bf-prompt-panel__actions",
            style: { display: "flex", alignItems: "center", gap: actionGap, minWidth: 0 },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime39.jsxs)(
                "div",
                {
                  className: "bf-prompt-panel__actions-lead",
                  style: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: actionGap, minWidth: 0, flex: "1 1 auto" },
                  children: [
                    actions,
                    context
                  ]
                }
              ),
              primaryAction ? /* @__PURE__ */ (0, import_jsx_runtime39.jsx)(
                "div",
                {
                  className: "bf-prompt-panel__actions-primary",
                  style: { display: "flex", alignItems: "center", gap: actionGap, flex: "0 0 auto", marginLeft: "auto" },
                  children: primaryAction
                }
              ) : null
            ]
          }
        )
      ]
    }
  );
}

// src/promptTrailingAction.ts
function promptTrailingAction({ canSubmit, running, canStop, voice, recording }) {
  if (recording) return "voice";
  if (canSubmit) return "send";
  if (running && canStop) return "stop";
  if (voice) return "voice";
  return "send";
}

// src/useVoiceDictation.ts
var import_react31 = require("react");
function recognitionCtor() {
  if (typeof window === "undefined") return null;
  const w = window;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
var subscribeToSupport = () => () => {
};
var browserSupportsDictation = () => recognitionCtor() != null;
var serverSupportsDictation = () => false;
function useVoiceDictation(getValue, onChange) {
  const recognitionRef = (0, import_react31.useRef)(null);
  const [recording, setRecording] = (0, import_react31.useState)(false);
  const supported = (0, import_react31.useSyncExternalStore)(subscribeToSupport, browserSupportsDictation, serverSupportsDictation);
  const stopVoice = (0, import_react31.useCallback)(() => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setRecording(false);
  }, []);
  const startVoice = (0, import_react31.useCallback)(() => {
    const Recognition = recognitionCtor();
    if (!Recognition) return;
    if (recognitionRef.current) {
      stopVoice();
      return;
    }
    const r = new Recognition();
    recognitionRef.current = r;
    r.continuous = true;
    r.interimResults = true;
    r.lang = typeof navigator !== "undefined" && navigator.language || "en-US";
    r.onresult = (event) => {
      let phrase = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) phrase += event.results[i][0].transcript;
      }
      if (!phrase) return;
      const current = getValue();
      onChange(current + (current && !/\s$/.test(current) ? " " : "") + phrase.trim());
    };
    const done = () => {
      recognitionRef.current = null;
      setRecording(false);
    };
    r.onend = done;
    r.onerror = done;
    try {
      r.start();
      setRecording(true);
    } catch {
      done();
    }
  }, [getValue, onChange, stopVoice]);
  (0, import_react31.useEffect)(() => () => {
    recognitionRef.current?.stop();
  }, []);
  return { supported, recording, startVoice, stopVoice };
}

// src/promptOptions/PromptOptionsMenu.tsx
var import_react42 = require("react");
var import_builderforce_brain_embedded28 = require("@seanhogg/builderforce-brain-embedded");

// src/promptOptions/types.ts
var import_builderforce_brain_embedded14 = require("@seanhogg/builderforce-brain-embedded");

// src/localModels/labels.ts
var DEFAULT_LOCAL_MODEL_LABELS = {
  localCatalogHeading: "Download to run in this window",
  localDownload: "Download ({size})",
  localDownloading: "Downloading\u2026 {percent}%",
  localCancel: "Cancel",
  localRemove: "Remove",
  localMoreActions: "More actions",
  localTools: "Tools",
  localContext: "{tokens} context",
  localDownloadFailed: "Download failed \u2014 try again.",
  localDownloadBuiltIn: "Download",
  localDownloadingUnknown: "Downloading\u2026",
  localBuiltInRequirement: "Needs about 22 GB of free disk and a GPU with over 4 GB of video memory, or 16 GB of RAM and 4 CPU cores. The browser manages this model.",
  localReasonWebgpu: "Needs WebGPU, which this browser or GPU does not offer.",
  localReasonF16: "Needs WebGPU 16-bit shaders, which this GPU does not offer.",
  localReasonBuffer: "Needs larger GPU buffers than this device allows.",
  localReasonVram: "Needs more GPU memory than this device has.",
  localReasonMemory: "Needs more memory than this device has to run without a GPU.",
  localReasonEngine: "This engine is not available here yet.",
  localBackendGpu: "GPU",
  localBackendCpu: "CPU",
  localGroupTools: "Agents & tools",
  localGroupChat: "Chat",
  localGroupCoding: "Coding",
  localGroupReasoning: "Reasoning",
  localGroupMath: "Math",
  localAllModels: "All models ({count})",
  localFewerModels: "Fewer models"
};
var LOCAL_MODEL_LABEL_FIELDS = Object.keys(DEFAULT_LOCAL_MODEL_LABELS);
function localModelLabelsFrom(lookup) {
  return stringsFrom(DEFAULT_LOCAL_MODEL_LABELS, (key) => lookup(key));
}
var LOCAL_UNSUPPORTED_LABEL = {
  webgpu_unavailable: "localReasonWebgpu",
  shader_f16_unavailable: "localReasonF16",
  buffer_too_small: "localReasonBuffer",
  vram_too_small: "localReasonVram",
  memory_insufficient: "localReasonMemory",
  engine_unavailable: "localReasonEngine"
};
var LOCAL_BACKEND_LABEL = {
  webgpu: "localBackendGpu",
  cpu: "localBackendCpu"
};
var LOCAL_PICKER_GROUP_LABEL = {
  tools: "localGroupTools",
  chat: "localGroupChat",
  coding: "localGroupCoding",
  reasoning: "localGroupReasoning",
  math: "localGroupMath"
};

// src/inferenceMode/labels.ts
var DEFAULT_INFERENCE_MODE_LABELS = {
  inferenceMode: "Run models",
  inferenceModeHybrid: "Hybrid",
  inferenceModeHybridHint: "This device first, then BuilderForce cloud when it needs to",
  inferenceModeLocalOnly: "Local only",
  inferenceModeLocalOnlyHint: "Only models on this device \u2014 nothing is sent to the cloud",
  inferenceModeSpecific: "Specific model",
  inferenceModeSpecificHint: "The model you pick always runs \u2014 cloud, your connected accounts or one local model",
  inferenceModeRecommended: "Recommended",
  inferenceModeAskTitle: "How should BuilderForce run models?",
  inferenceModeAskBody: "You can change this any time by choosing a model in the / menu, under Agents."
};
var INFERENCE_MODE_LABEL_FIELDS = Object.keys(DEFAULT_INFERENCE_MODE_LABELS);
var NAME = {
  hybrid: "inferenceModeHybrid",
  "local-only": "inferenceModeLocalOnly",
  specific: "inferenceModeSpecific"
};
var HINT = {
  hybrid: "inferenceModeHybridHint",
  "local-only": "inferenceModeLocalOnlyHint",
  specific: "inferenceModeSpecificHint"
};
function inferenceModeCopy(mode, labels) {
  return { name: labels[NAME[mode]], hint: labels[HINT[mode]] };
}

// src/promptOptions/agentsLabels.ts
var DEFAULT_AGENTS_LABELS = {
  agentsTab: "Agents",
  agentsFlow: "Flow",
  agentsSwitchAria: "How agents work together",
  agentsAutoFlow: "Auto Flow",
  agentsManual: "Manual",
  agentsAutoHint: "BuilderForce coordinates and picks who makes the changes and who reviews them.",
  agentsManualHint: "You pick who makes the changes and who reviews them.",
  agentsCoordinator: "Coordinator",
  agentsOrAgent: "Or an installed agent coordinates",
  agentsBuilderForce: "BuilderForce",
  agentsUsesOwnModel: "Uses {name}'s own model",
  agentsRolesAuto: "Roles \xB7 picked by the coordinator",
  agentsRolesManual: "Roles",
  agentsExecutes: "Executes",
  agentsReviews: "Reviews",
  agentsReviewClone: "Independent BuilderForce review",
  agentsRolesChatNote: "Chat answers only, so nobody executes or reviews. Picking an installed agent here sends the chat to that agent.",
  agentsOwnSubscription: "its own subscription",
  agentsNoModel: "no model",
  agentsExecutesChanges: "Executes changes",
  agentsReviewsChanges: "Reviews changes",
  agentsRoleModel: "Model for {role}",
  agentsPoolDefault: "Routed pool",
  agentsInstalled: "Installed agents \xB7 may take part",
  agentsMayTakePart: "{name} may take part",
  agentsReady: "Ready",
  agentsUnavailable: "Not installed",
  agentsNoAgents: "No installed agents found",
  agentsManage: "Manage local agents\u2026",
  agentsRefresh: "Re-detect agents",
  agentsNotSignedIn: "Not signed in. Builderforce Free and PRO need an account.",
  agentsSignIn: "Sign in",
  agentsNeedsAccount: "Needs an account",
  agentsGroupBuilderforce: "Builderforce",
  agentsGroupDevice: "This device",
  agentsGroupLogins: "Your own logins",
  agentsGroupAccounts: "Connected accounts",
  agentsGroupWorkspace: "Workspace models",
  agentsPinPool: "Pin a pool model",
  agentsProBadge: "PRO",
  agentsFreeHint: "Builderforce Free picks a pool model each turn and fails over inside the pool. You cannot pin a pool model. Connecting a provider account lets you pin its models.",
  agentsSignedOutHint: "Signed out, BuilderForce runs on your own logins and models on this device.",
  agentsChipAuto: "Auto Flow \xB7 {model}",
  agentsChipAutoNone: "Auto Flow",
  agentsChipManual: "Manual \xB7 {executor} \u2192 {reviewer}",
  agentsChipManualSolo: "Manual \xB7 {executor}"
};

// src/promptOptions/types.ts
var DEFAULT_PROMPT_OPTIONS_LABELS = {
  ...import_builderforce_brain_embedded14.DEFAULT_MODEL_CHOICE_LABELS,
  ...DEFAULT_LOCAL_MODEL_LABELS,
  ...DEFAULT_INFERENCE_MODE_LABELS,
  ...DEFAULT_AGENTS_LABELS,
  options: "Options",
  mode: "Mode",
  memory: "Memory",
  autoMode: "Auto mode",
  autoModeHint: "Auto-approve actions without asking",
  conversation: "Conversation",
  consolidate: "Consolidate",
  consolidating: "Consolidating\u2026",
  consolidateHint: "Summarize this chat into a compact context the rest of the conversation builds on",
  fork: "Fork",
  forking: "Forking\u2026",
  forkHint: "Summarize this chat and continue in a new one from that summary",
  sessionUnavailable: "Available once this chat has a few messages and no run in flight",
  effort: "Effort",
  effortQuick: "Quick",
  effortBalanced: "Balanced",
  effortThorough: "Thorough",
  thinking: "Thinking",
  executionSteps: "Show execution steps",
  on: "On",
  off: "Off",
  model: "Model",
  modelInUse: "Model in use",
  searchModels: "Search models\u2026",
  filterModels: "Filter models",
  chooseModel: "Choose model",
  noModels: "No matching models",
  all: "All",
  modelLocked: "Model choice needs a paid plan or a connected provider account.",
  accountSettings: "Account settings",
  status: "Status",
  actionsTab: "Actions",
  actionsEmpty: "No commands are available here",
  commandUnavailable: "Unavailable",
  noSuchCommand: "No such command: /{name}",
  commandValues: "{name} values:",
  commandOpenValue: "or another value",
  commandOpenPath: "or a file or folder path"
};
function promptOptionsLabels(overrides) {
  return overrides ? { ...DEFAULT_PROMPT_OPTIONS_LABELS, ...overrides } : DEFAULT_PROMPT_OPTIONS_LABELS;
}
function promptOptionsLabelsFrom(lookup) {
  return stringsFrom(DEFAULT_PROMPT_OPTIONS_LABELS, lookup);
}

// src/popover/usePopover.ts
var import_react32 = require("react");
function usePopover() {
  const [open, setOpen] = (0, import_react32.useState)(false);
  const rootRef = (0, import_react32.useRef)(null);
  const close = (0, import_react32.useCallback)(() => setOpen(false), []);
  const toggle = (0, import_react32.useCallback)(() => setOpen((value) => !value), []);
  const show = (0, import_react32.useCallback)(() => setOpen(true), []);
  (0, import_react32.useEffect)(() => {
    if (!open) return;
    const onDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, toggle, close, show, rootRef };
}

// src/promptOptions/ActionsPane.tsx
var import_react33 = require("react");

// src/promptOptions/CommandChoices.tsx
var import_jsx_runtime40 = require("react/jsx-runtime");
function openNoteOf(openHint, labels) {
  const hints = { commandOpenPath: labels.commandOpenPath };
  return (openHint !== void 0 ? hints[openHint] : void 0) ?? labels.commandOpenValue;
}
function groupsOf(entry, labels) {
  const groups = [];
  for (const arg of entry.args) {
    if (arg.choices?.length) {
      groups.push({
        key: `arg:${arg.name}`,
        heading: labels.commandValues.replace("{name}", arg.name),
        choices: arg.choices,
        ...arg.open === true ? { openNote: openNoteOf(arg.openHint, labels) } : {}
      });
    }
  }
  for (const flag of entry.flags) {
    if (flag.choices?.length) {
      groups.push({ key: `flag:${flag.name}`, heading: labels.commandValues.replace("{name}", `--${flag.name}`), choices: flag.choices });
    }
  }
  return groups;
}
function CommandChoices({ entry, labels }) {
  const groups = groupsOf(entry, labels);
  if (groups.length === 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime40.jsx)("div", { className: "bf-pmenu__choices", children: groups.map((group) => /* @__PURE__ */ (0, import_jsx_runtime40.jsxs)("div", { className: "bf-pmenu__choice-group", children: [
    /* @__PURE__ */ (0, import_jsx_runtime40.jsx)("span", { className: "bf-pmenu__choice-head", children: group.heading }),
    /* @__PURE__ */ (0, import_jsx_runtime40.jsx)("ul", { className: "bf-pmenu__choice-list", children: group.choices.map((choice) => /* @__PURE__ */ (0, import_jsx_runtime40.jsxs)("li", { className: "bf-pmenu__choice", children: [
      /* @__PURE__ */ (0, import_jsx_runtime40.jsx)("code", { children: choice.value }),
      choice.label !== void 0 && choice.label !== choice.value && /* @__PURE__ */ (0, import_jsx_runtime40.jsx)("span", { className: "bf-pmenu__desc", children: choice.label })
    ] }, choice.value)) }),
    group.openNote !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime40.jsx)("span", { className: "bf-pmenu__desc", children: group.openNote })
  ] }, group.key)) });
}

// src/promptOptions/ActionsPane.tsx
var import_jsx_runtime41 = require("react/jsx-runtime");
function ActionsPane({ commands, labels, close }) {
  const { entries, unknown } = commands.help;
  const focused = entries.length === 1 && unknown === void 0;
  return /* @__PURE__ */ (0, import_jsx_runtime41.jsxs)(import_jsx_runtime41.Fragment, { children: [
    unknown !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime41.jsx)("div", { className: "bf-pmenu__info", role: "status", children: labels.noSuchCommand.replace("{name}", unknown) }),
    entries.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime41.jsx)("div", { className: "bf-pmenu__empty", children: labels.actionsEmpty }),
    entries.map((entry) => {
      const unavailable = entry.availability.ok ? void 0 : entry.availability.reason;
      return /* @__PURE__ */ (0, import_jsx_runtime41.jsxs)(import_react33.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime41.jsxs)(
          "button",
          {
            type: "button",
            className: "bf-pmenu__item",
            disabled: unavailable !== void 0,
            "aria-disabled": unavailable !== void 0,
            title: unavailable ?? entry.example,
            onClick: () => {
              if (unavailable !== void 0) return;
              commands.onChoose(entry.id);
              close?.();
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime41.jsx)("span", { className: "bf-pmenu__ico", "aria-hidden": "true", children: "/" }),
              /* @__PURE__ */ (0, import_jsx_runtime41.jsxs)("span", { className: "bf-pmenu__lbl", children: [
                /* @__PURE__ */ (0, import_jsx_runtime41.jsx)("code", { children: entry.syntax }),
                /* @__PURE__ */ (0, import_jsx_runtime41.jsx)("span", { className: "bf-pmenu__desc", children: entry.description }),
                /* @__PURE__ */ (0, import_jsx_runtime41.jsx)("span", { className: "bf-pmenu__desc", children: unavailable ?? /* @__PURE__ */ (0, import_jsx_runtime41.jsx)("code", { children: entry.example }) })
              ] }),
              unavailable !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime41.jsx)("span", { className: "bf-pmenu__hint", children: labels.commandUnavailable })
            ]
          }
        ),
        focused && /* @__PURE__ */ (0, import_jsx_runtime41.jsx)(CommandChoices, { entry, labels })
      ] }, entry.id);
    })
  ] });
}

// src/promptOptions/AgentsPane.tsx
var import_builderforce_brain_embedded25 = require("@seanhogg/builderforce-brain-embedded");

// src/promptOptions/CoordinatorSection.tsx
var import_react39 = require("react");
var import_builderforce_brain_embedded22 = require("@seanhogg/builderforce-brain-embedded");

// src/persona/LocalAgentGroup.tsx
var import_builderforce_brain_embedded15 = require("@seanhogg/builderforce-brain-embedded");

// src/picker/PickerShell.tsx
var import_jsx_runtime42 = require("react/jsx-runtime");
function PickerShell({
  eyebrow,
  leading,
  name,
  title,
  active = false,
  disabled = false,
  children
}) {
  const { open, toggle, close, rootRef } = usePopover();
  return /* @__PURE__ */ (0, import_jsx_runtime42.jsxs)("div", { ref: rootRef, className: `bf-picker${active ? " is-active" : ""}${open ? " is-open" : ""}`, children: [
    /* @__PURE__ */ (0, import_jsx_runtime42.jsx)("span", { className: "bf-picker__eyebrow", "aria-hidden": "true", children: eyebrow }),
    leading != null && /* @__PURE__ */ (0, import_jsx_runtime42.jsx)("span", { className: "bf-picker__lead", children: leading }),
    /* @__PURE__ */ (0, import_jsx_runtime42.jsxs)(
      "button",
      {
        type: "button",
        className: "bf-picker__btn",
        disabled,
        title,
        "aria-label": `${title}: ${name}`,
        "aria-haspopup": "menu",
        "aria-expanded": open,
        onClick: toggle,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime42.jsx)("span", { className: "bf-picker__name", children: name }),
          /* @__PURE__ */ (0, import_jsx_runtime42.jsx)("span", { className: "bf-picker__caret", "aria-hidden": "true", children: "\u25BE" })
        ]
      }
    ),
    open && /* @__PURE__ */ (0, import_jsx_runtime42.jsx)("div", { className: "bf-pmenu__pop", role: "menu", "aria-label": title, children: children(close) })
  ] });
}
function PickerItem({ icon, label, hint, active = false, disabled = false, onClick }) {
  return /* @__PURE__ */ (0, import_jsx_runtime42.jsxs)(
    "button",
    {
      type: "button",
      role: "menuitemradio",
      "aria-checked": active,
      disabled,
      className: `bf-pmenu__item${active ? " is-active" : ""}`,
      onClick,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime42.jsx)("span", { className: "bf-pmenu__ico", "aria-hidden": "true", children: icon }),
        /* @__PURE__ */ (0, import_jsx_runtime42.jsx)("span", { className: "bf-pmenu__lbl", children: label }),
        hint != null && /* @__PURE__ */ (0, import_jsx_runtime42.jsx)("span", { className: "bf-pmenu__hint", children: hint }),
        /* @__PURE__ */ (0, import_jsx_runtime42.jsx)("span", { className: "bf-pmenu__check", "aria-hidden": "true", children: active ? "\u2713" : "" })
      ]
    }
  );
}
var IconBolt = () => /* @__PURE__ */ (0, import_jsx_runtime42.jsx)("svg", { width: "13", height: "13", viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime42.jsx)("path", { d: "M9.2 1 3.4 8.6h3.4L6 15l6.2-8.1H8.6L9.2 1z" }) });

// src/persona/LocalAgentGroup.tsx
var import_jsx_runtime43 = require("react/jsx-runtime");
function LocalAgentGroup({ agents, value, labels, onPick, onManage, onRefresh }) {
  const selected = (0, import_builderforce_brain_embedded15.localAgentIdOf)(value);
  return /* @__PURE__ */ (0, import_jsx_runtime43.jsxs)(import_jsx_runtime43.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime43.jsx)("div", { className: "bf-pmenu__sep" }),
    /* @__PURE__ */ (0, import_jsx_runtime43.jsx)("div", { className: "bf-pmenu__group", children: labels.localAgents }),
    agents.map((a) => /* @__PURE__ */ (0, import_jsx_runtime43.jsx)(
      PickerItem,
      {
        icon: /* @__PURE__ */ (0, import_jsx_runtime43.jsx)(Avatar, { name: a.label, kind: "agent", size: 16 }),
        label: a.label,
        hint: a.available ? void 0 : a.detail ?? labels.localAgentUnavailable,
        active: selected === a.id,
        disabled: !a.available,
        onClick: () => onPick((0, import_builderforce_brain_embedded15.localAgentPersonaChoice)(a.id))
      },
      a.id
    )),
    onRefresh && /* @__PURE__ */ (0, import_jsx_runtime43.jsx)(PickerItem, { icon: "", label: labels.localAgentsRefresh, onClick: onRefresh }),
    onManage && /* @__PURE__ */ (0, import_jsx_runtime43.jsx)(PickerItem, { icon: "", label: labels.localAgentsManage, onClick: onManage })
  ] });
}

// src/promptOptions/agentFlowView.ts
var import_builderforce_brain_embedded16 = require("@seanhogg/builderforce-brain-embedded");
function flowAgentName(id, agents, labels) {
  if (id === import_builderforce_brain_embedded16.BUILDERFORCE_FLOW_AGENT_ID) return labels.agentsBuilderForce;
  return agents.find((agent) => agent.id === id)?.label ?? id;
}
function flowRoleModelText(role, items, identity, labels) {
  const model = role.model;
  if (model === "agent-own") return labels.agentsOwnSubscription;
  if (model === "none") return labels.agentsNoModel;
  if (model.mode === "auto") return (0, import_builderforce_brain_embedded16.productModelName)(identity);
  if (model.mode === "byo_pool") return labels.poolLabel;
  return items.find((item) => item.key === `model:${model.model}`)?.label ?? model.model;
}
function fillTokens(template, values) {
  return template.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
}
function flowChipLabel(input) {
  const { plan, policy, agents, labels, modelName } = input;
  if (policy.mode !== "manual") {
    return modelName ? fillTokens(labels.agentsChipAuto, { model: modelName }) : labels.agentsChipAutoNone;
  }
  const executor = flowAgentName(plan.executor.agent, agents, labels);
  if (!plan.reviewer || (0, import_builderforce_brain_embedded16.isCloneReviewer)(plan)) return fillTokens(labels.agentsChipManualSolo, { executor });
  const reviewer = flowAgentName(plan.reviewer.agent, agents, labels);
  return fillTokens(labels.agentsChipManual, { executor, reviewer });
}

// src/promptOptions/ModelPane.tsx
var import_react38 = require("react");
var import_builderforce_brain_embedded21 = require("@seanhogg/builderforce-brain-embedded");

// src/promptOptions/ModelGroupList.tsx
var import_builderforce_brain_embedded17 = require("@seanhogg/builderforce-brain-embedded");
var import_jsx_runtime44 = require("react/jsx-runtime");
var GROUP_LABEL = {
  builderforce: "agentsGroupBuilderforce",
  device: "agentsGroupDevice",
  logins: "agentsGroupLogins",
  accounts: "agentsGroupAccounts",
  workspace: "agentsGroupWorkspace"
};
function modelGroupLabel(group, labels) {
  return labels[GROUP_LABEL[group]];
}
function ModelOption({ item, active, labels, onPick }) {
  return /* @__PURE__ */ (0, import_jsx_runtime44.jsxs)(
    "button",
    {
      type: "button",
      role: "option",
      "aria-selected": active,
      className: `bf-pmenu__option${active ? " is-active" : ""}`,
      title: item.title,
      onClick: () => onPick(item),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime44.jsx)("span", { className: "bf-pmenu__optName", children: item.label }),
        /* @__PURE__ */ (0, import_jsx_runtime44.jsx)("span", { className: "bf-pmenu__optTag", children: (0, import_builderforce_brain_embedded17.modelCategoryLabel)(item.category, labels) }),
        item.detail ? /* @__PURE__ */ (0, import_jsx_runtime44.jsx)("span", { className: "bf-pmenu__optDetail", children: item.detail }) : null
      ]
    }
  );
}
function ModelGroupList({ sections, activeKey, labels, onPick }) {
  return /* @__PURE__ */ (0, import_jsx_runtime44.jsx)("div", { className: "bf-pmenu__list", role: "listbox", "aria-label": labels.chooseModel, children: sections.map((section) => /* @__PURE__ */ (0, import_jsx_runtime44.jsxs)("div", { role: "group", "aria-label": modelGroupLabel(section.group, labels), children: [
    /* @__PURE__ */ (0, import_jsx_runtime44.jsx)("div", { className: "bf-pmenu__group", "aria-hidden": "true", children: modelGroupLabel(section.group, labels) }),
    section.items.map((item) => /* @__PURE__ */ (0, import_jsx_runtime44.jsx)(ModelOption, { item, active: item.key === activeKey, labels, onPick }, item.key)),
    section.poolPinsLocked && /* @__PURE__ */ (0, import_jsx_runtime44.jsxs)("div", { className: "bf-pmenu__option is-locked", role: "option", "aria-selected": "false", "aria-disabled": "true", children: [
      /* @__PURE__ */ (0, import_jsx_runtime44.jsx)("span", { className: "bf-pmenu__optName", children: labels.agentsPinPool }),
      /* @__PURE__ */ (0, import_jsx_runtime44.jsx)("span", { className: "bf-pmenu__optTag", children: labels.agentsProBadge }),
      /* @__PURE__ */ (0, import_jsx_runtime44.jsx)("span", { className: "bf-pmenu__optDetail", children: labels.agentsFreeHint })
    ] })
  ] }, section.group)) });
}

// src/localModels/LocalModelList.tsx
var import_react35 = require("react");
var import_builderforce_brain_embedded19 = require("@seanhogg/builderforce-brain-embedded");

// src/localModels/localModelView.ts
var import_builderforce_brain_embedded18 = require("@seanhogg/builderforce-brain-embedded");
var GB = 1e9;
var MB = 1e6;
function formatDownloadSize(bytes, locale) {
  const big = bytes >= GB;
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: big ? "gigabyte" : "megabyte",
    maximumFractionDigits: big ? 1 : 0
  }).format(big ? bytes / GB : Math.max(1, Math.round(bytes / MB)));
}
function formatParams(params, locale) {
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(params);
}
function formatContextTokens(tokens) {
  return `${Math.round(tokens / 1024)}K`;
}
var isBuiltInRow = (row) => row.source.kind === "browser";
function downloadActionLabel(row, labels, locale) {
  return isBuiltInRow(row) ? labels.localDownloadBuiltIn : fill(labels.localDownload, { size: formatDownloadSize(row.bytes, locale) });
}
function localModelMeta(row, labels, locale) {
  if (isBuiltInRow(row)) return labels[import_builderforce_brain_embedded18.BUILT_IN_REQUIREMENT_KEY];
  return [formatParams(row.params, locale), fill(labels.localContext, { tokens: formatContextTokens(row.contextTokens) })].join(" \xB7 ");
}
function unsupportedReason(row, labels) {
  return labels[LOCAL_UNSUPPORTED_LABEL[row.reason ?? "engine_unavailable"]];
}
function progressPercent(row) {
  return Math.max(0, Math.min(100, Math.round((row.progress ?? 0) * 100)));
}
function backendBadge(row, labels) {
  if (!row.requires.cpu || !row.backend || row.state === "unsupported") return null;
  return labels[LOCAL_BACKEND_LABEL[row.backend]];
}

// src/localModels/LocalModelRow.tsx
var import_react34 = require("react");
var import_jsx_runtime45 = require("react/jsx-runtime");
function LocalModelRow({ row, labels, active, failed, locale, onSelect, onDownload, onCancel, onRemove }) {
  const [menuOpen, setMenuOpen] = (0, import_react34.useState)(false);
  const ready = row.state === "ready";
  const builtIn = isBuiltInRow(row);
  const removable = !builtIn && (ready || row.state === "unsupported" && row.downloaded === true);
  const percent = progressPercent(row);
  const indeterminate = row.progress === void 0;
  const progressText = indeterminate ? labels.localDownloadingUnknown : fill(labels.localDownloading, { percent });
  const meta = localModelMeta(row, labels, locale);
  const backend = backendBadge(row, labels);
  return /* @__PURE__ */ (0, import_jsx_runtime45.jsxs)("li", { className: `bf-lmodel${active ? " is-active" : ""}${row.state === "unsupported" ? " is-unsupported" : ""}`, "data-state": row.state, children: [
    /* @__PURE__ */ (0, import_jsx_runtime45.jsxs)(
      "button",
      {
        type: "button",
        className: "bf-lmodel__main",
        disabled: !ready,
        "aria-pressed": ready ? active : void 0,
        onClick: () => onSelect(row.ref),
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime45.jsxs)("span", { className: "bf-lmodel__name", children: [
            row.label,
            row.tools && /* @__PURE__ */ (0, import_jsx_runtime45.jsx)("span", { className: "bf-lmodel__badge", children: labels.localTools }),
            backend && /* @__PURE__ */ (0, import_jsx_runtime45.jsx)("span", { className: "bf-lmodel__badge", "data-backend": row.backend, children: backend })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime45.jsx)("span", { className: "bf-lmodel__meta", children: meta }),
          row.state === "unsupported" && /* @__PURE__ */ (0, import_jsx_runtime45.jsx)("span", { className: "bf-lmodel__reason", children: unsupportedReason(row, labels) }),
          failed && row.state === "absent" && /* @__PURE__ */ (0, import_jsx_runtime45.jsx)("span", { className: "bf-lmodel__reason", role: "alert", children: labels.localDownloadFailed })
        ]
      }
    ),
    row.state === "absent" && /* @__PURE__ */ (0, import_jsx_runtime45.jsx)("button", { type: "button", className: "bf-lmodel__action", onClick: () => onDownload(row.ref), children: downloadActionLabel(row, labels, locale) }),
    row.state === "downloading" && /* @__PURE__ */ (0, import_jsx_runtime45.jsxs)("div", { className: "bf-lmodel__progress", children: [
      /* @__PURE__ */ (0, import_jsx_runtime45.jsx)(
        "div",
        {
          className: `bf-lmodel__bar${indeterminate ? " is-indeterminate" : ""}`,
          role: "progressbar",
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          ...indeterminate ? {} : { "aria-valuenow": percent },
          "aria-label": progressText,
          children: /* @__PURE__ */ (0, import_jsx_runtime45.jsx)("span", { className: "bf-lmodel__fill", style: indeterminate ? void 0 : { width: `${percent}%` } })
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime45.jsx)("span", { className: "bf-lmodel__pct", children: progressText }),
      !(indeterminate && builtIn) && /* @__PURE__ */ (0, import_jsx_runtime45.jsx)("button", { type: "button", className: "bf-lmodel__action", onClick: () => onCancel(row.ref), children: labels.localCancel })
    ] }),
    removable && /* @__PURE__ */ (0, import_jsx_runtime45.jsxs)("div", { className: "bf-lmodel__more", children: [
      /* @__PURE__ */ (0, import_jsx_runtime45.jsx)(
        "button",
        {
          type: "button",
          className: "bf-lmodel__kebab",
          "aria-label": labels.localMoreActions,
          "aria-expanded": menuOpen,
          onClick: () => setMenuOpen((open) => !open),
          children: "\u22EF"
        }
      ),
      menuOpen && /* @__PURE__ */ (0, import_jsx_runtime45.jsx)(
        "button",
        {
          type: "button",
          className: "bf-lmodel__action bf-lmodel__action--danger",
          onClick: () => {
            setMenuOpen(false);
            onRemove(row.ref);
          },
          children: labels.localRemove
        }
      )
    ] })
  ] });
}

// src/localModels/LocalModelList.tsx
var import_jsx_runtime46 = require("react/jsx-runtime");
var isHeld = (row, activeRef) => row.state === "ready" || row.state === "downloading" || row.downloaded === true || row.ref === activeRef;
function LocalModelList({ state, labels, activeRef, locale, hideHeading, onSelect }) {
  const { rows } = state;
  const [showAll, setShowAll] = (0, import_react35.useState)(false);
  const view = (0, import_react35.useMemo)(
    () => (0, import_builderforce_brain_embedded19.localPickerView)(rows ?? [], {
      fits: (row) => row.state !== "unsupported",
      pinned: (row) => isHeld(row, activeRef)
    }),
    [rows, activeRef]
  );
  if (!rows || rows.length === 0) return null;
  const renderRows = (list) => /* @__PURE__ */ (0, import_jsx_runtime46.jsx)("ul", { className: "bf-lmodels__list", children: list.map((row) => /* @__PURE__ */ (0, import_jsx_runtime46.jsx)(
    LocalModelRow,
    {
      row,
      labels,
      active: row.ref === activeRef,
      failed: state.failed.has(row.ref),
      ...locale ? { locale } : {},
      onSelect,
      onDownload: state.download,
      onCancel: state.cancel,
      onRemove: state.remove
    },
    row.ref
  )) });
  const nothingRuns = view.groups.length === 0 && view.more.length === 0;
  const firstHidden = view.hidden[0];
  return /* @__PURE__ */ (0, import_jsx_runtime46.jsxs)("div", { className: "bf-lmodels", children: [
    !hideHeading && /* @__PURE__ */ (0, import_jsx_runtime46.jsx)("div", { className: "bf-pmenu__group", children: labels.localCatalogHeading }),
    nothingRuns && firstHidden && /* @__PURE__ */ (0, import_jsx_runtime46.jsx)("p", { className: "bf-lmodels__notice", children: unsupportedReason(firstHidden, labels) }),
    /* @__PURE__ */ (0, import_jsx_runtime46.jsxs)("div", { className: "bf-lmodels__scroll", children: [
      view.groups.map(({ group, rows: listed }) => /* @__PURE__ */ (0, import_jsx_runtime46.jsxs)("section", { className: "bf-lmodels__group", "aria-label": labels[LOCAL_PICKER_GROUP_LABEL[group]], children: [
        /* @__PURE__ */ (0, import_jsx_runtime46.jsx)("div", { className: "bf-lmodels__heading", children: labels[LOCAL_PICKER_GROUP_LABEL[group]] }),
        renderRows(listed)
      ] }, group)),
      view.more.length + view.hidden.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime46.jsxs)(import_jsx_runtime46.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime46.jsx)(
          "button",
          {
            type: "button",
            className: "bf-lmodels__toggle",
            "aria-expanded": showAll,
            onClick: () => setShowAll((open) => !open),
            children: showAll ? labels.localFewerModels : fill(labels.localAllModels, { count: view.more.length + view.hidden.length })
          }
        ),
        showAll && renderRows([...view.more, ...view.hidden])
      ] })
    ] })
  ] });
}

// src/localModels/useLocalModels.ts
var import_react36 = require("react");
var controllersByStore = /* @__PURE__ */ new WeakMap();
function controllersOf(store) {
  let map = controllersByStore.get(store);
  if (!map) {
    map = /* @__PURE__ */ new Map();
    controllersByStore.set(store, map);
  }
  return map;
}
var NO_ROWS = [];
function useLocalModels(store) {
  const [rows, setRows] = (0, import_react36.useState)(store ? null : NO_ROWS);
  const [failed, setFailed] = (0, import_react36.useState)(() => /* @__PURE__ */ new Set());
  const live = (0, import_react36.useRef)(true);
  (0, import_react36.useEffect)(() => {
    live.current = true;
    if (!store) {
      setRows(NO_ROWS);
      return () => {
        live.current = false;
      };
    }
    setRows(null);
    let running = false;
    let queued = false;
    const refresh = () => {
      if (running) {
        queued = true;
        return;
      }
      running = true;
      void store.listLocalModels().then(
        (next) => {
          if (live.current) setRows(next);
        },
        () => {
          if (live.current) setRows((prev) => prev ?? NO_ROWS);
        }
      ).finally(() => {
        running = false;
        if (queued && live.current) {
          queued = false;
          refresh();
        }
      });
    };
    refresh();
    const unsubscribe = store.subscribe(refresh);
    return () => {
      live.current = false;
      unsubscribe();
    };
  }, [store]);
  const download = (0, import_react36.useCallback)(
    (ref) => {
      if (!store) return;
      const controllers = controllersOf(store);
      if (controllers.has(ref)) return;
      const controller = new AbortController();
      controllers.set(ref, controller);
      setFailed((prev) => {
        if (!prev.has(ref)) return prev;
        const next = new Set(prev);
        next.delete(ref);
        return next;
      });
      void store.download(ref, void 0, controller.signal).catch(() => {
        if (!controller.signal.aborted && live.current) setFailed((prev) => new Set(prev).add(ref));
      }).finally(() => {
        if (controllers.get(ref) === controller) controllers.delete(ref);
      });
    },
    [store]
  );
  const cancel = (0, import_react36.useCallback)(
    (ref) => {
      if (store) controllersOf(store).get(ref)?.abort();
    },
    [store]
  );
  const remove = (0, import_react36.useCallback)(
    (ref) => {
      if (store) void store.remove(ref).catch(() => void 0);
    },
    [store]
  );
  return { rows, failed, download, cancel, remove };
}

// src/promptOptions/FailoverControl.tsx
var import_react37 = require("react");
var import_builderforce_brain_embedded20 = require("@seanhogg/builderforce-brain-embedded");
var import_jsx_runtime47 = require("react/jsx-runtime");
var DEFAULT_FAILOVER_LABELS = {
  autoSelect: "Auto-select another model on failover",
  autoSelectHint: "If the model you picked fails, try another one of yours instead of stopping.",
  listHeading: "Failover models, in order",
  listEmpty: "No failover models yet - the turn stops if your pick fails.",
  addModel: "Add a failover model",
  listFull: "The failover list is full - remove a model to add another.",
  moveUp: "Move up",
  moveDown: "Move down",
  remove: "Remove"
};
function FailoverControl({ failover, pickedModel, candidates, focus, onFocused }) {
  const switchRef = (0, import_react37.useRef)(null);
  (0, import_react37.useEffect)(() => {
    if (!focus) return;
    const el = switchRef.current;
    el?.focus();
    el?.scrollIntoView?.({ block: "nearest" });
    onFocused?.();
  }, [focus, onFocused]);
  const labels = { ...DEFAULT_FAILOVER_LABELS, ...failover.labels };
  const { settings, onChange } = failover;
  const list = settings.failoverModels;
  const set = (patch) => onChange({ ...settings, ...patch });
  const move = (index, by) => {
    const next = [...list];
    const to = index + by;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to], next[index]];
    set({ failoverModels: next });
  };
  const labelOf = (id) => candidates.find((c) => c.id === id)?.label ?? id;
  const addable = candidates.filter((c) => c.id !== pickedModel && !list.includes(c.id));
  const full = list.length >= import_builderforce_brain_embedded20.MAX_FAILOVER_MODELS;
  return /* @__PURE__ */ (0, import_jsx_runtime47.jsxs)("div", { className: "bf-pmenu__failover", children: [
    /* @__PURE__ */ (0, import_jsx_runtime47.jsxs)("label", { className: "bf-pmenu__failoverSwitch", children: [
      /* @__PURE__ */ (0, import_jsx_runtime47.jsx)(
        "input",
        {
          ref: switchRef,
          type: "checkbox",
          role: "switch",
          checked: settings.autoSelectOnFailover,
          onChange: (e) => set({ autoSelectOnFailover: e.target.checked })
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime47.jsxs)("span", { className: "bf-pmenu__lbl", children: [
        labels.autoSelect,
        /* @__PURE__ */ (0, import_jsx_runtime47.jsx)("span", { className: "bf-pmenu__desc", children: labels.autoSelectHint })
      ] })
    ] }),
    pickedModel && /* @__PURE__ */ (0, import_jsx_runtime47.jsxs)("div", { className: "bf-pmenu__failoverList", children: [
      /* @__PURE__ */ (0, import_jsx_runtime47.jsx)("span", { className: "bf-pmenu__desc", children: labels.listHeading }),
      list.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime47.jsx)("span", { className: "bf-pmenu__desc", children: labels.listEmpty }) : /* @__PURE__ */ (0, import_jsx_runtime47.jsx)("ol", { className: "bf-pmenu__failoverItems", children: list.map((id, index) => /* @__PURE__ */ (0, import_jsx_runtime47.jsxs)("li", { className: "bf-pmenu__failoverItem", children: [
        /* @__PURE__ */ (0, import_jsx_runtime47.jsx)("span", { className: "bf-pmenu__optName", children: labelOf(id) }),
        /* @__PURE__ */ (0, import_jsx_runtime47.jsx)("button", { type: "button", className: "bf-pmenu__filter", disabled: index === 0, "aria-label": labels.moveUp, title: labels.moveUp, onClick: () => move(index, -1), children: "\u2191" }),
        /* @__PURE__ */ (0, import_jsx_runtime47.jsx)("button", { type: "button", className: "bf-pmenu__filter", disabled: index === list.length - 1, "aria-label": labels.moveDown, title: labels.moveDown, onClick: () => move(index, 1), children: "\u2193" }),
        /* @__PURE__ */ (0, import_jsx_runtime47.jsx)("button", { type: "button", className: "bf-pmenu__filter", "aria-label": labels.remove, title: labels.remove, onClick: () => set({ failoverModels: list.filter((m) => m !== id) }), children: "\xD7" })
      ] }, id)) }),
      addable.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime47.jsxs)(
        "select",
        {
          className: "bf-pmenu__search",
          "aria-label": labels.addModel,
          value: "",
          disabled: full,
          onChange: (e) => {
            if (e.target.value && list.length < import_builderforce_brain_embedded20.MAX_FAILOVER_MODELS) set({ failoverModels: [...list, e.target.value] });
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime47.jsx)("option", { value: "", style: nativeOptionStyle, children: labels.addModel }),
            addable.map((c) => /* @__PURE__ */ (0, import_jsx_runtime47.jsx)("option", { value: c.id, style: nativeOptionStyle, children: c.label }, c.id))
          ]
        }
      ),
      full && /* @__PURE__ */ (0, import_jsx_runtime47.jsx)("span", { className: "bf-pmenu__desc", role: "status", children: labels.listFull })
    ] }),
    failover.error && /* @__PURE__ */ (0, import_jsx_runtime47.jsx)("span", { className: "bf-pmenu__desc", role: "alert", children: failover.error })
  ] });
}

// src/promptOptions/ModelPane.tsx
var import_jsx_runtime48 = require("react/jsx-runtime");
function ModelPane({ model, labels, identity, inUse, inferenceMode, tier, onPicked, focusFailover, onFailoverFocused }) {
  const [query, setQuery] = (0, import_react38.useState)("");
  const [filter, setFilter] = (0, import_react38.useState)("all");
  const local = useLocalModels(model.localStore);
  const hasStore = !!model.localStore;
  const items = (0, import_react38.useMemo)(
    () => (0, import_builderforce_brain_embedded21.buildModelItems)((0, import_builderforce_brain_embedded21.withReadyPageModels)(model.options, local.rows), labels, identity),
    [model.options, local.rows, labels, identity]
  );
  const storeKeys = (0, import_react38.useMemo)(() => new Set((local.rows ?? []).map((row) => `model:${row.ref}`)), [local.rows]);
  const categories = (0, import_react38.useMemo)(
    () => import_builderforce_brain_embedded21.MODEL_CATEGORIES.filter((category) => items.some((item) => item.category === category) || category === "local" && hasStore),
    [items, hasStore]
  );
  const activeKey = (0, import_builderforce_brain_embedded21.activeModelKey)(model.selection);
  const activeRef = model.selection.mode === "model" ? model.selection.model : void 0;
  const pick2 = (selection) => {
    if (inferenceMode) {
      const mode = (0, import_builderforce_brain_embedded21.inferenceModeForModelPick)(inferenceMode.value, selection, { undecided: !!inferenceMode.needsChoice });
      if (mode) void Promise.resolve(inferenceMode.onChange(mode)).catch(() => void 0);
    }
    model.onChange(selection);
    setQuery("");
    onPicked();
  };
  const pickLocal = (ref) => pick2({ mode: "model", model: ref });
  const renderItems = (rows) => rows.map((item) => /* @__PURE__ */ (0, import_jsx_runtime48.jsx)(ModelOption, { item, active: item.key === activeKey, labels, onPick: (picked) => pick2(picked.selection) }, item.key));
  const localSection = /* @__PURE__ */ (0, import_jsx_runtime48.jsx)(LocalModelList, { state: local, labels, ...activeRef ? { activeRef } : {}, onSelect: pickLocal });
  const visible = (0, import_builderforce_brain_embedded21.filterModelItems)(items, labels, query, filter);
  const listed = filter === "local" ? visible.filter((item) => !storeKeys.has(item.key)) : visible;
  const lockedLocal = items.filter((item) => item.category === "auto" ? model.selection.mode !== "auto" : item.category === "local" && !storeKeys.has(item.key));
  const failoverCandidates = (0, import_react38.useMemo)(
    () => items.flatMap((item) => item.selection.mode === "model" && item.category !== "local" ? [{ id: item.selection.model, label: item.label }] : []),
    [items]
  );
  const searchable = identity.canChoose && tier !== "signedOut";
  const groupedList = (rows) => {
    const shown = new Set(rows.map((item) => item.key));
    const sections = (0, import_builderforce_brain_embedded21.groupModelItems)(items, tier).map((section) => ({ ...section, items: section.items.filter((item) => shown.has(item.key)), poolPinsLocked: section.poolPinsLocked && !model.identityPending })).filter((section) => section.items.length > 0 || section.poolPinsLocked);
    return /* @__PURE__ */ (0, import_jsx_runtime48.jsx)(ModelGroupList, { sections, activeKey, labels, onPick: (picked) => pick2(picked.selection) });
  };
  if (tier) {
    return /* @__PURE__ */ (0, import_jsx_runtime48.jsxs)(import_jsx_runtime48.Fragment, { children: [
      inUse && /* @__PURE__ */ (0, import_jsx_runtime48.jsx)("div", { className: "bf-pmenu__info", children: /* @__PURE__ */ (0, import_jsx_runtime48.jsxs)("span", { className: "bf-pmenu__lbl", children: [
        labels.modelInUse,
        /* @__PURE__ */ (0, import_jsx_runtime48.jsx)("span", { className: "bf-pmenu__desc", children: inUse.name })
      ] }) }),
      tier === "signedOut" && /* @__PURE__ */ (0, import_jsx_runtime48.jsx)("div", { className: "bf-pmenu__info", children: /* @__PURE__ */ (0, import_jsx_runtime48.jsx)("span", { className: "bf-pmenu__desc", children: labels.agentsSignedOutHint }) }),
      searchable ? /* @__PURE__ */ (0, import_jsx_runtime48.jsxs)(import_jsx_runtime48.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime48.jsx)(
          "input",
          {
            className: "bf-pmenu__search",
            value: query,
            onChange: (e) => setQuery(e.target.value),
            placeholder: labels.searchModels,
            "aria-label": labels.searchModels
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime48.jsx)("div", { className: "bf-pmenu__filters", "aria-label": labels.filterModels, children: ["all", ...categories].map((category) => /* @__PURE__ */ (0, import_jsx_runtime48.jsx)(
          "button",
          {
            type: "button",
            className: `bf-pmenu__filter${filter === category ? " is-active" : ""}`,
            "aria-pressed": filter === category,
            onClick: () => setFilter(category),
            children: category === "all" ? labels.all : (0, import_builderforce_brain_embedded21.modelCategoryLabel)(category, labels)
          },
          category
        )) }),
        groupedList(listed),
        filter === "local" && localSection,
        tier === "paid" && model.failover && /* @__PURE__ */ (0, import_jsx_runtime48.jsx)(FailoverControl, { failover: model.failover, ...activeRef ? { pickedModel: activeRef } : {}, candidates: failoverCandidates, ...focusFailover ? { focus: true } : {}, ...onFailoverFocused ? { onFocused: onFailoverFocused } : {} })
      ] }) : /* @__PURE__ */ (0, import_jsx_runtime48.jsxs)(import_jsx_runtime48.Fragment, { children: [
        groupedList(items.filter((item) => !storeKeys.has(item.key))),
        localSection
      ] })
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime48.jsxs)(import_jsx_runtime48.Fragment, { children: [
    inUse && /* @__PURE__ */ (0, import_jsx_runtime48.jsx)("div", { className: "bf-pmenu__info", children: /* @__PURE__ */ (0, import_jsx_runtime48.jsxs)("span", { className: "bf-pmenu__lbl", children: [
      labels.modelInUse,
      /* @__PURE__ */ (0, import_jsx_runtime48.jsx)("span", { className: "bf-pmenu__desc", children: inUse.name })
    ] }) }),
    identity.canChoose ? /* @__PURE__ */ (0, import_jsx_runtime48.jsxs)(import_jsx_runtime48.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime48.jsx)(
        "input",
        {
          className: "bf-pmenu__search",
          value: query,
          onChange: (e) => setQuery(e.target.value),
          placeholder: labels.searchModels,
          "aria-label": labels.searchModels
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime48.jsx)("div", { className: "bf-pmenu__filters", "aria-label": labels.filterModels, children: ["all", ...categories].map((category) => /* @__PURE__ */ (0, import_jsx_runtime48.jsx)(
        "button",
        {
          type: "button",
          className: `bf-pmenu__filter${filter === category ? " is-active" : ""}`,
          "aria-pressed": filter === category,
          onClick: () => setFilter(category),
          children: category === "all" ? labels.all : (0, import_builderforce_brain_embedded21.modelCategoryLabel)(category, labels)
        },
        category
      )) }),
      /* @__PURE__ */ (0, import_jsx_runtime48.jsxs)("div", { className: "bf-pmenu__list", role: "listbox", "aria-label": labels.chooseModel, children: [
        renderItems(listed),
        !listed.length && filter !== "local" && /* @__PURE__ */ (0, import_jsx_runtime48.jsx)("div", { className: "bf-pmenu__empty", children: labels.noModels })
      ] }),
      filter === "local" && localSection,
      model.failover && /* @__PURE__ */ (0, import_jsx_runtime48.jsx)(FailoverControl, { failover: model.failover, ...activeRef ? { pickedModel: activeRef } : {}, candidates: failoverCandidates, ...focusFailover ? { focus: true } : {}, ...onFailoverFocused ? { onFocused: onFailoverFocused } : {} })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime48.jsxs)(import_jsx_runtime48.Fragment, { children: [
      !model.identityPending && /* @__PURE__ */ (0, import_jsx_runtime48.jsx)("div", { className: "bf-pmenu__info", children: /* @__PURE__ */ (0, import_jsx_runtime48.jsx)("span", { className: "bf-pmenu__desc", children: labels.modelLocked }) }),
      lockedLocal.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime48.jsx)("div", { className: "bf-pmenu__list", role: "listbox", "aria-label": labels.chooseModel, children: renderItems(lockedLocal) }),
      localSection
    ] })
  ] });
}

// src/promptOptions/CoordinatorSection.tsx
var import_jsx_runtime49 = require("react/jsx-runtime");
function withRemembered(installed, pickedId) {
  if (pickedId === void 0 || installed.some((agent) => agent.id === pickedId)) return [...installed];
  return [...installed, { id: pickedId, label: pickedId, available: false }];
}
function CoordinatorSection({
  labels,
  agents,
  tier,
  model,
  identity,
  inUse,
  inferenceMode,
  focusSection,
  focusFailover,
  onFocused,
  onPicked
}) {
  const ref = (0, import_react39.useRef)(null);
  (0, import_react39.useEffect)(() => {
    if (!focusSection) return;
    ref.current?.scrollIntoView?.({ block: "nearest" });
    ref.current?.focus();
    onFocused();
  }, [focusSection, onFocused]);
  const coordinator = agents?.coordinator;
  const pickedId = (0, import_builderforce_brain_embedded22.localAgentIdOf)(coordinator?.value);
  const listed = withRemembered(agents?.installed ?? [], pickedId);
  const picked = pickedId !== void 0 ? listed.find((agent) => agent.id === pickedId) : void 0;
  return /* @__PURE__ */ (0, import_jsx_runtime49.jsxs)("div", { ref, tabIndex: -1, className: "bf-agents__section", "data-section": "coordinator", "aria-label": labels.agentsCoordinator, children: [
    /* @__PURE__ */ (0, import_jsx_runtime49.jsx)("div", { className: "bf-pmenu__group", children: labels.agentsCoordinator }),
    coordinator && listed.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime49.jsxs)(import_jsx_runtime49.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime49.jsx)(
        PickerItem,
        {
          icon: /* @__PURE__ */ (0, import_jsx_runtime49.jsx)(IconBolt, {}),
          label: labels.agentsBuilderForce,
          active: pickedId === void 0,
          onClick: () => {
            if (pickedId !== void 0) coordinator.onChange(import_builderforce_brain_embedded22.DEFAULT_PERSONA);
          }
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime49.jsx)(
        LocalAgentGroup,
        {
          agents: listed,
          value: coordinator.value,
          labels: {
            localAgents: labels.agentsOrAgent,
            localAgentsManage: labels.agentsManage,
            localAgentsRefresh: labels.agentsRefresh,
            localAgentUnavailable: labels.agentsUnavailable
          },
          onPick: coordinator.onChange,
          onManage: agents?.onManage,
          onRefresh: agents?.onRefresh
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime49.jsx)("div", { className: "bf-pmenu__sep" })
    ] }),
    picked ? /* @__PURE__ */ (0, import_jsx_runtime49.jsx)("div", { className: "bf-pmenu__info", children: /* @__PURE__ */ (0, import_jsx_runtime49.jsx)("span", { className: "bf-pmenu__desc", children: fillTokens(labels.agentsUsesOwnModel, { name: picked.label }) }) }) : model && /* @__PURE__ */ (0, import_jsx_runtime49.jsx)(
      ModelPane,
      {
        model,
        labels,
        identity,
        inUse,
        tier,
        ...inferenceMode ? { inferenceMode } : {},
        focusFailover,
        onFailoverFocused: onFocused,
        onPicked
      }
    )
  ] });
}

// src/promptOptions/FlowSwitch.tsx
var import_jsx_runtime50 = require("react/jsx-runtime");
function FlowSwitch({ mode, labels, onChange }) {
  const choices = [
    { id: "auto", name: labels.agentsAutoFlow, hint: labels.agentsAutoHint },
    { id: "manual", name: labels.agentsManual, hint: labels.agentsManualHint }
  ];
  return /* @__PURE__ */ (0, import_jsx_runtime50.jsxs)("div", { role: "radiogroup", "aria-label": labels.agentsSwitchAria, children: [
    /* @__PURE__ */ (0, import_jsx_runtime50.jsx)("div", { className: "bf-pmenu__group", "aria-hidden": "true", children: labels.agentsFlow }),
    /* @__PURE__ */ (0, import_jsx_runtime50.jsx)("div", { className: "bf-agents__seg", children: choices.map((choice) => /* @__PURE__ */ (0, import_jsx_runtime50.jsx)(
      "button",
      {
        type: "button",
        role: "radio",
        "aria-checked": choice.id === mode,
        className: `bf-agents__segBtn${choice.id === mode ? " is-active" : ""}`,
        onClick: () => {
          if (choice.id !== mode) onChange(choice.id);
        },
        children: choice.name
      },
      choice.id
    )) }),
    /* @__PURE__ */ (0, import_jsx_runtime50.jsx)("div", { className: "bf-pmenu__info", children: /* @__PURE__ */ (0, import_jsx_runtime50.jsx)("span", { className: "bf-pmenu__desc", children: choices.find((choice) => choice.id === mode).hint }) })
  ] });
}

// src/promptOptions/InstalledAgentsSection.tsx
var import_builderforce_brain_embedded23 = require("@seanhogg/builderforce-brain-embedded");
var import_jsx_runtime51 = require("react/jsx-runtime");
function InstalledAgentsSection({ labels, installed, policy, commit }) {
  return /* @__PURE__ */ (0, import_jsx_runtime51.jsxs)(import_jsx_runtime51.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("div", { className: "bf-pmenu__group", children: labels.agentsInstalled }),
    installed.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("div", { className: "bf-pmenu__info", children: /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("span", { className: "bf-pmenu__desc", children: labels.agentsNoAgents }) }),
    installed.map((agent) => {
      const allowed = !policy.disabled.includes(agent.id);
      return /* @__PURE__ */ (0, import_jsx_runtime51.jsxs)("div", { className: `bf-agents__agent${agent.available ? "" : " is-off"}`, children: [
        /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("span", { className: "bf-agents__dot", "aria-hidden": "true" }),
        /* @__PURE__ */ (0, import_jsx_runtime51.jsxs)("span", { className: "bf-pmenu__lbl", children: [
          agent.label,
          /* @__PURE__ */ (0, import_jsx_runtime51.jsx)("span", { className: "bf-pmenu__desc", children: agent.available ? labels.agentsReady : agent.detail ?? labels.agentsUnavailable })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime51.jsx)(
          "button",
          {
            type: "button",
            role: "checkbox",
            "aria-checked": agent.available && allowed,
            "aria-label": fillTokens(labels.agentsMayTakePart, { name: agent.label }),
            disabled: !agent.available,
            className: `bf-agents__toggle${agent.available && allowed ? " is-on" : ""}`,
            onClick: () => commit((0, import_builderforce_brain_embedded23.setAgentAllowed)(policy, agent.id, !allowed))
          }
        )
      ] }, agent.id);
    })
  ] });
}

// src/promptOptions/ModePane.tsx
var import_jsx_runtime52 = require("react/jsx-runtime");
var ActionIcon2 = ({ children }) => /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("svg", { width: "13", height: "13", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", children });
var ICON_STROKE = { stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round", strokeLinejoin: "round" };
var IconConsolidate = () => /* @__PURE__ */ (0, import_jsx_runtime52.jsx)(ActionIcon2, { children: /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("path", { d: "M2 5.5 4.5 8 2 10.5M14 5.5 11.5 8 14 10.5M6.5 3v10M9.5 3v10", ...ICON_STROKE }) });
var IconFork = () => /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)(ActionIcon2, { children: [
  /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("circle", { cx: "4", cy: "3.5", r: "1.5", fill: "currentColor" }),
  /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("circle", { cx: "4", cy: "12.5", r: "1.5", fill: "currentColor" }),
  /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("circle", { cx: "12", cy: "3.5", r: "1.5", fill: "currentColor" }),
  /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("path", { d: "M4 5v6M4 8h4.5A3.5 3.5 0 0 0 12 4.5V5", ...ICON_STROKE })
] });
function ModePane({ labels, mode, memory, autoMode, session, close, closeOnModePick = true }) {
  return /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)(import_jsx_runtime52.Fragment, { children: [
    mode && /* @__PURE__ */ (0, import_jsx_runtime52.jsx)(import_jsx_runtime52.Fragment, { children: mode.choices.map((choice) => /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)(
      "button",
      {
        type: "button",
        role: "radio",
        "aria-checked": choice.value === mode.value,
        className: `bf-pmenu__item${choice.value === mode.value ? " is-active" : ""}`,
        onClick: () => {
          mode.onChange(choice.value);
          if (closeOnModePick) close();
        },
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__ico", "aria-hidden": "true", children: choice.icon ?? "" }),
          /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)("span", { className: "bf-pmenu__lbl", children: [
            choice.label,
            choice.hint && /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__desc", children: choice.hint })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__check", "aria-hidden": "true", children: choice.value === mode.value ? "\u2713" : "" })
        ]
      },
      choice.value
    )) }),
    memory && /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)(import_jsx_runtime52.Fragment, { children: [
      mode && /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("div", { className: "bf-pmenu__sep" }),
      /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)(
        "button",
        {
          type: "button",
          role: "checkbox",
          "aria-checked": memory.enabled,
          disabled: !!memory.unavailableReason,
          className: `bf-pmenu__item${memory.enabled && !memory.unavailableReason ? " is-active" : ""}`,
          title: memory.unavailableReason,
          onClick: () => {
            if (!memory.unavailableReason) memory.onChange(!memory.enabled);
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__ico", "aria-hidden": "true", children: "\u{1F9E0}" }),
            /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)("span", { className: "bf-pmenu__lbl", children: [
              labels.memory,
              (memory.unavailableReason ?? memory.describe?.(memory.enabled)) && /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__desc", children: memory.unavailableReason ?? memory.describe?.(memory.enabled) })
            ] }),
            !memory.unavailableReason && /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__hint", children: memory.enabled ? labels.on : labels.off }),
            /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__check", "aria-hidden": "true", children: memory.enabled && !memory.unavailableReason ? "\u2713" : "" })
          ]
        }
      )
    ] }),
    autoMode && /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)(import_jsx_runtime52.Fragment, { children: [
      (mode || memory) && /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("div", { className: "bf-pmenu__sep" }),
      /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)(
        "button",
        {
          type: "button",
          role: "checkbox",
          "aria-checked": autoMode.enabled,
          className: `bf-pmenu__item${autoMode.enabled ? " is-active" : ""}`,
          onClick: () => autoMode.onChange(!autoMode.enabled),
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__ico", "aria-hidden": "true", children: "\u26A1" }),
            /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)("span", { className: "bf-pmenu__lbl", children: [
              labels.autoMode,
              /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__desc", children: autoMode.description ?? labels.autoModeHint })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__hint", children: autoMode.enabled ? labels.on : labels.off }),
            /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__check", "aria-hidden": "true", children: autoMode.enabled ? "\u2713" : "" })
          ]
        }
      )
    ] }),
    session && /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)(import_jsx_runtime52.Fragment, { children: [
      (mode || memory || autoMode) && /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("div", { className: "bf-pmenu__sep" }),
      /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("div", { className: "bf-pmenu__group", children: labels.conversation }),
      /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)(
        "button",
        {
          type: "button",
          disabled: !session.canConsolidate || session.consolidating,
          className: "bf-pmenu__item",
          title: !session.canConsolidate ? labels.sessionUnavailable : void 0,
          onClick: () => {
            if (session.canConsolidate && !session.consolidating) {
              session.onConsolidate();
              close();
            }
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__ico", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime52.jsx)(IconConsolidate, {}) }),
            /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)("span", { className: "bf-pmenu__lbl", children: [
              session.consolidating ? labels.consolidating : labels.consolidate,
              /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__desc", children: labels.consolidateHint })
            ] })
          ]
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)(
        "button",
        {
          type: "button",
          disabled: !session.canConsolidate || session.forking,
          className: "bf-pmenu__item",
          title: !session.canConsolidate ? labels.sessionUnavailable : void 0,
          onClick: () => {
            if (session.canConsolidate && !session.forking) {
              session.onFork();
              close();
            }
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__ico", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime52.jsx)(IconFork, {}) }),
            /* @__PURE__ */ (0, import_jsx_runtime52.jsxs)("span", { className: "bf-pmenu__lbl", children: [
              session.forking ? labels.forking : labels.fork,
              /* @__PURE__ */ (0, import_jsx_runtime52.jsx)("span", { className: "bf-pmenu__desc", children: labels.forkHint })
            ] })
          ]
        }
      )
    ] })
  ] });
}

// src/promptOptions/RolesSection.tsx
var import_builderforce_brain_embedded24 = require("@seanhogg/builderforce-brain-embedded");
var import_jsx_runtime53 = require("react/jsx-runtime");
function AutoRoles({ labels, plan, installed, items, identity }) {
  const row = (title, role) => /* @__PURE__ */ (0, import_jsx_runtime53.jsxs)("div", { className: "bf-agents__roleRow", children: [
    /* @__PURE__ */ (0, import_jsx_runtime53.jsx)("dt", { children: title }),
    /* @__PURE__ */ (0, import_jsx_runtime53.jsxs)("dd", { children: [
      role ? flowAgentName(role.agent, installed, labels) : labels.agentsReviewClone,
      role && /* @__PURE__ */ (0, import_jsx_runtime53.jsxs)("small", { children: [
        " \xB7 ",
        flowRoleModelText(role, items, identity, labels)
      ] })
    ] })
  ] }, title);
  return /* @__PURE__ */ (0, import_jsx_runtime53.jsxs)(import_jsx_runtime53.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime53.jsx)("div", { className: "bf-pmenu__group", children: labels.agentsRolesAuto }),
    /* @__PURE__ */ (0, import_jsx_runtime53.jsxs)("dl", { className: "bf-agents__roles", children: [
      row(labels.agentsExecutes, plan.executor),
      row(labels.agentsReviews, plan.reviewer)
    ] })
  ] });
}
function RoleModelSelect({ labels, role, plan, items, tier, onPick }) {
  const current = plan[role]?.model;
  const value = current && typeof current === "object" ? (0, import_builderforce_brain_embedded24.activeModelKey)(current) : "";
  const sections = (0, import_builderforce_brain_embedded24.groupModelItems)(items, tier);
  const roleName = role === "executor" ? labels.agentsExecutes : labels.agentsReviews;
  return /* @__PURE__ */ (0, import_jsx_runtime53.jsxs)(
    "select",
    {
      className: "bf-agents__select",
      value,
      "aria-label": fillTokens(labels.agentsRoleModel, { role: roleName }),
      onChange: (e) => {
        const picked = items.find((item) => item.key === e.target.value);
        if (picked) onPick(picked);
      },
      children: [
        value === "" && /* @__PURE__ */ (0, import_jsx_runtime53.jsx)("option", { value: "", disabled: true, children: labels.agentsNoModel }),
        sections.map((section) => /* @__PURE__ */ (0, import_jsx_runtime53.jsxs)("optgroup", { label: modelGroupLabel(section.group, labels), children: [
          section.items.map((item) => /* @__PURE__ */ (0, import_jsx_runtime53.jsx)("option", { value: item.key, children: item.label }, item.key)),
          section.poolPinsLocked && /* @__PURE__ */ (0, import_jsx_runtime53.jsxs)("option", { disabled: true, value: "", children: [
            labels.agentsPinPool,
            " \xB7 ",
            labels.agentsProBadge
          ] })
        ] }, section.group))
      ]
    }
  );
}
function ManualRole({ labels, role, title, props }) {
  const { policy, plan, installed, items, tier, commit } = props;
  const holder = plan[role];
  const choices = [{ id: import_builderforce_brain_embedded24.BUILDERFORCE_FLOW_AGENT_ID, label: labels.agentsBuilderForce }, ...installed.filter((agent) => agent.available).map((agent) => ({ id: agent.id, label: agent.label }))];
  return /* @__PURE__ */ (0, import_jsx_runtime53.jsxs)("div", { className: "bf-agents__roleBlock", children: [
    /* @__PURE__ */ (0, import_jsx_runtime53.jsxs)("label", { className: "bf-agents__label", children: [
      title,
      /* @__PURE__ */ (0, import_jsx_runtime53.jsx)(
        "select",
        {
          className: "bf-agents__select",
          value: holder?.agent ?? import_builderforce_brain_embedded24.BUILDERFORCE_FLOW_AGENT_ID,
          onChange: (e) => commit((0, import_builderforce_brain_embedded24.pinAgentRole)(policy, plan, role, e.target.value)),
          children: choices.map((choice) => /* @__PURE__ */ (0, import_jsx_runtime53.jsx)("option", { value: choice.id, children: choice.label }, choice.id))
        }
      )
    ] }),
    holder && holder.agent === import_builderforce_brain_embedded24.BUILDERFORCE_FLOW_AGENT_ID ? /* @__PURE__ */ (0, import_jsx_runtime53.jsx)(
      RoleModelSelect,
      {
        labels,
        role,
        plan,
        items,
        tier,
        onPick: (item) => commit((0, import_builderforce_brain_embedded24.pinRoleModel)(policy, role, item.selection))
      }
    ) : holder ? /* @__PURE__ */ (0, import_jsx_runtime53.jsx)("span", { className: "bf-agents__own", children: fillTokens(labels.agentsUsesOwnModel, { name: flowAgentName(holder.agent, installed, labels) }) }) : null
  ] });
}
function RolesSection(props) {
  const { labels, policy } = props;
  if (policy.mode !== "manual") return /* @__PURE__ */ (0, import_jsx_runtime53.jsx)(AutoRoles, { ...props });
  return /* @__PURE__ */ (0, import_jsx_runtime53.jsxs)(import_jsx_runtime53.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime53.jsx)("div", { className: "bf-pmenu__group", children: labels.agentsRolesManual }),
    /* @__PURE__ */ (0, import_jsx_runtime53.jsxs)("div", { className: "bf-agents__pick", children: [
      /* @__PURE__ */ (0, import_jsx_runtime53.jsx)(ManualRole, { labels, role: "executor", title: labels.agentsExecutesChanges, props }),
      /* @__PURE__ */ (0, import_jsx_runtime53.jsx)(ManualRole, { labels, role: "reviewer", title: labels.agentsReviewsChanges, props }),
      "      "
    ] })
  ] });
}

// src/promptOptions/AgentsPane.tsx
var import_jsx_runtime54 = require("react/jsx-runtime");
function AgentsPane({
  labels,
  agents,
  agentsModel,
  mode,
  memory,
  autoMode,
  session,
  model,
  identity,
  inUse,
  inferenceMode,
  focusSection,
  onSectionFocused,
  close
}) {
  const { tier, installed, items, plan } = agentsModel;
  const policy = agents?.flow;
  const onFlowChange = agents?.onFlowChange;
  const flowWired = !!policy && !!onFlowChange;
  const commit = (next) => onFlowChange?.((0, import_builderforce_brain_embedded25.normalizeAgentFlow)(next));
  const chat = mode?.value === "chat";
  const signedOutMemory = memory && tier === "signedOut" ? { ...memory, unavailableReason: labels.agentsNeedsAccount } : memory;
  const hasMode = !!(mode || memory || autoMode || session);
  return /* @__PURE__ */ (0, import_jsx_runtime54.jsxs)(import_jsx_runtime54.Fragment, { children: [
    tier === "signedOut" && /* @__PURE__ */ (0, import_jsx_runtime54.jsxs)("div", { className: "bf-agents__banner", role: "note", children: [
      /* @__PURE__ */ (0, import_jsx_runtime54.jsx)("span", { children: labels.agentsNotSignedIn }),
      agents?.onSignIn && /* @__PURE__ */ (0, import_jsx_runtime54.jsx)("button", { type: "button", className: "bf-agents__action", onClick: () => {
        close();
        agents?.onSignIn?.();
      }, children: labels.agentsSignIn })
    ] }),
    flowWired && /* @__PURE__ */ (0, import_jsx_runtime54.jsx)(FlowSwitch, { mode: policy.mode, labels, onChange: (next) => commit({ ...policy, mode: next }) }),
    hasMode && /* @__PURE__ */ (0, import_jsx_runtime54.jsxs)(import_jsx_runtime54.Fragment, { children: [
      flowWired && /* @__PURE__ */ (0, import_jsx_runtime54.jsx)("div", { className: "bf-pmenu__sep" }),
      /* @__PURE__ */ (0, import_jsx_runtime54.jsx)("div", { className: "bf-pmenu__group", children: labels.mode }),
      /* @__PURE__ */ (0, import_jsx_runtime54.jsx)(
        ModePane,
        {
          labels,
          mode,
          memory: signedOutMemory,
          autoMode,
          session: mode && !chat ? void 0 : session,
          close,
          closeOnModePick: false
        }
      )
    ] }),
    (model || agents?.coordinator) && /* @__PURE__ */ (0, import_jsx_runtime54.jsxs)(import_jsx_runtime54.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime54.jsx)("div", { className: "bf-pmenu__sep" }),
      /* @__PURE__ */ (0, import_jsx_runtime54.jsx)(
        CoordinatorSection,
        {
          labels,
          agents,
          tier,
          model,
          identity,
          inUse,
          inferenceMode,
          focusSection: focusSection === "coordinator",
          focusFailover: focusSection === "failover",
          onFocused: onSectionFocused,
          onPicked: close
        }
      )
    ] }),
    flowWired && plan && /* @__PURE__ */ (0, import_jsx_runtime54.jsxs)(import_jsx_runtime54.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime54.jsx)("div", { className: "bf-pmenu__sep" }),
      chat ? /* @__PURE__ */ (0, import_jsx_runtime54.jsx)("div", { className: "bf-pmenu__info", children: /* @__PURE__ */ (0, import_jsx_runtime54.jsx)("span", { className: "bf-pmenu__desc", children: labels.agentsRolesChatNote }) }) : /* @__PURE__ */ (0, import_jsx_runtime54.jsx)(RolesSection, { labels, policy, plan, installed, items, identity, tier, commit }),
      /* @__PURE__ */ (0, import_jsx_runtime54.jsx)("div", { className: "bf-pmenu__sep" }),
      /* @__PURE__ */ (0, import_jsx_runtime54.jsx)(InstalledAgentsSection, { labels, installed, policy, commit })
    ] })
  ] });
}

// src/promptOptions/useAgentsModel.ts
var import_react41 = require("react");
var import_builderforce_brain_embedded27 = require("@seanhogg/builderforce-brain-embedded");

// src/promptOptions/useViewerTier.ts
var import_react40 = require("react");
var import_builderforce_brain_embedded26 = require("@seanhogg/builderforce-brain-embedded");
function useViewerTier(signedIn, identity) {
  const product = identity?.product;
  return (0, import_react40.useMemo)(() => (0, import_builderforce_brain_embedded26.viewerTierFromIdentity)(signedIn, product ? { product, canChoose: false } : void 0), [signedIn, product]);
}

// src/promptOptions/useAgentsModel.ts
var NO_AGENTS = [];
function useAgentsModel(agents, model, labels, identity) {
  const tier = useViewerTier(agents?.signedIn ?? true, identity);
  const installed = agents?.installed ?? NO_AGENTS;
  const items = (0, import_react41.useMemo)(() => model ? (0, import_builderforce_brain_embedded27.buildModelItems)(model.options, labels, identity) : [], [model, labels, identity]);
  const byoIds = (0, import_react41.useMemo)(() => (0, import_builderforce_brain_embedded27.byoModelIds)(items), [items]);
  const policy = agents?.flow;
  const plan = (0, import_react41.useMemo)(() => policy ? (0, import_builderforce_brain_embedded27.planAgentFlow)(installed, policy, tier, byoIds) : null, [policy, installed, tier, byoIds]);
  return (0, import_react41.useMemo)(() => ({ tier, installed, items, byoIds, plan }), [tier, installed, items, byoIds, plan]);
}

// src/promptOptions/PromptOptionsMenu.tsx
var import_jsx_runtime55 = require("react/jsx-runtime");
var EFFORT_LEVELS = ["quick", "balanced", "thorough"];
var EFFORT_ICON = { quick: "\u{1F3C3}", balanced: "\u2696\uFE0F", thorough: "\u{1F3AF}" };
var EFFORT_LABEL = {
  quick: "effortQuick",
  balanced: "effortBalanced",
  thorough: "effortThorough"
};
function PromptOptionsMenu({
  labels: labelOverrides,
  disabled = false,
  mode,
  memory,
  autoMode,
  session,
  effort,
  onEffortChange,
  describeEffort,
  thinking,
  onThinkingChange,
  describeThinking,
  executionSteps,
  onExecutionStepsChange,
  model,
  inferenceMode,
  agents,
  openOn,
  status,
  spend,
  commands,
  menuActions,
  onAccountSettings,
  className
}) {
  const labels = (0, import_react42.useMemo)(() => promptOptionsLabels(labelOverrides), [labelOverrides]);
  const { open, toggle, close, show, rootRef } = usePopover();
  const [tab, setTab] = (0, import_react42.useState)("agents");
  const openTab = openOn?.tab;
  const openToken = openOn?.token;
  const handledToken = (0, import_react42.useRef)(openToken);
  const openSection = openOn?.section;
  const [focusSection, setFocusSection] = (0, import_react42.useState)(void 0);
  (0, import_react42.useEffect)(() => {
    if (openToken === void 0 || !openTab || openToken === handledToken.current) return;
    handledToken.current = openToken;
    setTab(openTab);
    setFocusSection(openSection);
    show();
  }, [openToken, openTab, openSection, show]);
  (0, import_react42.useEffect)(() => {
    if (!open && focusSection) setFocusSection(void 0);
  }, [open, focusSection]);
  const sectionFocused = (0, import_react42.useCallback)(() => setFocusSection(void 0), []);
  const identity = model?.identity ?? import_builderforce_brain_embedded28.DEFAULT_MODEL_IDENTITY;
  const agentsModel = useAgentsModel(agents, model, labels, identity);
  const { tier, items, plan } = agentsModel;
  const modelInUseNow = (0, import_react42.useMemo)(
    () => model ? (0, import_builderforce_brain_embedded28.modelInUse)(model.selection, items, labels, model.effective, identity) : null,
    [model, items, labels, identity]
  );
  const inUse = agents && tier === "signedOut" && model?.selection.mode === "auto" ? null : modelInUseNow;
  const flowChip = (0, import_react42.useMemo)(() => {
    if (!agents?.flow || !agents.onFlowChange || !plan || mode?.value === "chat") return null;
    return flowChipLabel({ plan, policy: agents.flow, agents: agentsModel.installed, labels, ...inUse ? { modelName: inUse.name } : {} });
  }, [agents, plan, agentsModel.installed, mode?.value, labels, inUse]);
  const hasAgentsTab = !!(mode || memory || autoMode || session || model || agents);
  const hasEffortTab = !!(onEffortChange || onThinkingChange || onExecutionStepsChange);
  const accountless = !!agents && tier === "signedOut";
  const hasStatusTab = !accountless && !!(status || onAccountSettings);
  const hasSpendTab = !accountless && !!spend;
  const hasActionsTab = !!commands || !!menuActions?.length;
  if (!hasAgentsTab && !hasEffortTab && !hasActionsTab && !hasStatusTab && !hasSpendTab) return null;
  const activeMode = mode?.choices.find((choice) => choice.value === mode.value);
  const title = [
    labels.options,
    activeMode && `${labels.mode}: ${activeMode.label}`,
    flowChip,
    inUse && `${labels.modelInUse}: ${inUse.name}`
  ].filter(Boolean).join(" \xB7 ");
  const tabs = [];
  if (hasAgentsTab) tabs.push({ id: "agents", label: labels.agentsTab });
  if (hasEffortTab) tabs.push({ id: "effort", label: labels.effort });
  if (hasActionsTab) tabs.push({ id: "actions", label: labels.actionsTab });
  if (hasStatusTab) tabs.push({ id: "status", label: labels.status ?? "Status" });
  if (hasSpendTab && spend) tabs.push({ id: "spend", label: spend.label });
  const activeTab = tabs.some((entry) => entry.id === tab) ? tab : tabs[0].id;
  return /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)("div", { ref: rootRef, className: ["bf-pmenu", className].filter(Boolean).join(" "), children: [
    /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)(
      "button",
      {
        type: "button",
        className: `bf-pmenu__trigger${open ? " is-open" : ""}`,
        disabled,
        title,
        "aria-label": title,
        "aria-haspopup": "dialog",
        "aria-expanded": open,
        onClick: toggle,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__slash", "aria-hidden": "true", children: "/" }),
          activeMode && /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)("span", { className: "bf-pmenu__mode", children: [
            activeMode.icon && /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { "aria-hidden": "true", children: activeMode.icon }),
            activeMode.label
          ] }),
          flowChip && /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__flow", children: flowChip }),
          inUse && /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__model", children: inUse.name })
        ]
      }
    ),
    open && /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)("div", { className: "bf-pmenu__pop bf-pmenu__pop--tabs", role: "dialog", "aria-label": labels.options, children: [
      /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("div", { className: "bf-pmenu__tabs", role: "tablist", "aria-label": labels.options, children: tabs.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime55.jsx)(
        "button",
        {
          type: "button",
          role: "tab",
          id: `bf-pmenu-tab-${entry.id}`,
          "aria-selected": entry.id === activeTab,
          "aria-controls": `bf-pmenu-pane-${entry.id}`,
          className: `bf-pmenu__tab${entry.id === activeTab ? " is-active" : ""}`,
          onClick: () => setTab(entry.id),
          children: entry.label
        },
        entry.id
      )) }),
      /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)(
        "div",
        {
          className: "bf-pmenu__pane",
          role: "tabpanel",
          id: `bf-pmenu-pane-${activeTab}`,
          "aria-labelledby": `bf-pmenu-tab-${activeTab}`,
          children: [
            activeTab === "agents" && /* @__PURE__ */ (0, import_jsx_runtime55.jsx)(
              AgentsPane,
              {
                labels,
                agents,
                agentsModel,
                mode,
                memory,
                autoMode,
                session,
                model,
                identity,
                inUse,
                inferenceMode,
                focusSection,
                onSectionFocused: sectionFocused,
                close
              }
            ),
            activeTab === "effort" && /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)(import_jsx_runtime55.Fragment, { children: [
              onEffortChange && EFFORT_LEVELS.map((level) => /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)(
                "button",
                {
                  type: "button",
                  role: "radio",
                  "aria-checked": effort === level,
                  className: `bf-pmenu__item${effort === level ? " is-active" : ""}`,
                  onClick: () => onEffortChange(level),
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__ico", "aria-hidden": "true", children: EFFORT_ICON[level] }),
                    /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)("span", { className: "bf-pmenu__lbl", children: [
                      labels[EFFORT_LABEL[level]],
                      describeEffort && /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__desc", children: describeEffort(level) })
                    ] }),
                    /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__check", "aria-hidden": "true", children: effort === level ? "\u2713" : "" })
                  ]
                },
                level
              )),
              onThinkingChange && /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)(import_jsx_runtime55.Fragment, { children: [
                onEffortChange && /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("div", { className: "bf-pmenu__sep" }),
                /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)(
                  "button",
                  {
                    type: "button",
                    role: "checkbox",
                    "aria-checked": !!thinking,
                    className: `bf-pmenu__item${thinking ? " is-active" : ""}`,
                    onClick: () => onThinkingChange(!thinking),
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__ico", "aria-hidden": "true", children: "\u{1F4AD}" }),
                      /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)("span", { className: "bf-pmenu__lbl", children: [
                        labels.thinking,
                        describeThinking && /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__desc", children: describeThinking(!!thinking) })
                      ] }),
                      /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__hint", children: thinking ? labels.on : labels.off }),
                      /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__check", "aria-hidden": "true", children: thinking ? "\u2713" : "" })
                    ]
                  }
                )
              ] }),
              onExecutionStepsChange && /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)(import_jsx_runtime55.Fragment, { children: [
                (onEffortChange || onThinkingChange) && /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("div", { className: "bf-pmenu__sep" }),
                /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)(
                  "button",
                  {
                    type: "button",
                    role: "checkbox",
                    "aria-checked": !!executionSteps,
                    className: `bf-pmenu__item${executionSteps ? " is-active" : ""}`,
                    onClick: () => onExecutionStepsChange(!executionSteps),
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__ico", "aria-hidden": "true", children: "\u{1FA9C}" }),
                      /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__lbl", children: labels.executionSteps }),
                      /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__hint", children: executionSteps ? labels.on : labels.off }),
                      /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__check", "aria-hidden": "true", children: executionSteps ? "\u2713" : "" })
                    ]
                  }
                )
              ] })
            ] }),
            activeTab === "actions" && menuActions?.map((action) => /* @__PURE__ */ (0, import_jsx_runtime55.jsx)(
              "button",
              {
                type: "button",
                className: "bf-pmenu__item",
                disabled: action.disabled,
                onClick: () => {
                  action.onChoose();
                  close();
                },
                children: /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__lbl", children: action.label })
              },
              action.id
            )),
            activeTab === "actions" && commands && /* @__PURE__ */ (0, import_jsx_runtime55.jsx)(ActionsPane, { commands, labels, close }),
            activeTab === "status" && /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)("div", { className: "bf-pmenu__status", children: [
              status,
              onAccountSettings && /* @__PURE__ */ (0, import_jsx_runtime55.jsxs)(
                "button",
                {
                  type: "button",
                  className: "bf-pmenu__item",
                  onClick: () => {
                    close();
                    onAccountSettings();
                  },
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__ico", "aria-hidden": "true", children: "\u2699\uFE0F" }),
                    /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("span", { className: "bf-pmenu__lbl", children: labels.accountSettings })
                  ]
                }
              )
            ] }),
            activeTab === "spend" && spend && /* @__PURE__ */ (0, import_jsx_runtime55.jsx)("div", { className: "bf-pmenu__status", children: spend.content })
          ]
        }
      )
    ] })
  ] });
}

// src/promptOptions/composerMenuRequest.ts
var import_react43 = require("react");
var requests = /* @__PURE__ */ new Map();
var listeners = /* @__PURE__ */ new Set();
var lastToken = 0;
function requestComposerMenu(composerId, tab = "agents", section) {
  lastToken += 1;
  requests.set(composerId, { tab, token: lastToken, ...section ? { section } : {} });
  for (const listener of [...listeners]) listener();
}
function subscribe(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function useComposerMenuRequest(composerId) {
  const current = (0, import_react43.useCallback)(() => composerId ? requests.get(composerId) : void 0, [composerId]);
  return (0, import_react43.useSyncExternalStore)(subscribe, current, () => void 0);
}

// src/inferenceMode/InferenceModeFirstRun.tsx
var import_react44 = require("react");
var import_jsx_runtime56 = require("react/jsx-runtime");
var ASKED = ["hybrid", "local-only"];
function InferenceModeFirstRun({ labels, onChoose }) {
  const titleId = (0, import_react44.useId)();
  const first = (0, import_react44.useRef)(null);
  const region = (0, import_react44.useRef)(null);
  const announcement = `${labels.inferenceModeAskTitle} ${labels.inferenceModeAskBody}`;
  (0, import_react44.useEffect)(() => {
    first.current?.focus();
    if (region.current) region.current.textContent = announcement;
  }, [announcement]);
  return /* @__PURE__ */ (0, import_jsx_runtime56.jsxs)("div", { className: "bf-imode-ask", role: "group", "aria-labelledby": titleId, children: [
    /* @__PURE__ */ (0, import_jsx_runtime56.jsx)("div", { ref: region, className: "bf-imode-ask__announce", role: "status", "aria-live": "polite" }),
    /* @__PURE__ */ (0, import_jsx_runtime56.jsx)("div", { className: "bf-imode-ask__title", id: titleId, children: labels.inferenceModeAskTitle }),
    /* @__PURE__ */ (0, import_jsx_runtime56.jsx)("div", { className: "bf-imode-ask__choices", children: ASKED.map((mode, index) => {
      const { name, hint } = inferenceModeCopy(mode, labels);
      return /* @__PURE__ */ (0, import_jsx_runtime56.jsxs)(
        "button",
        {
          ref: index === 0 ? first : void 0,
          type: "button",
          className: `bf-imode-ask__choice${mode === "hybrid" ? " is-recommended" : ""}`,
          onClick: () => onChoose(mode),
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime56.jsxs)("span", { className: "bf-imode-ask__name", children: [
              name,
              mode === "hybrid" && /* @__PURE__ */ (0, import_jsx_runtime56.jsx)("span", { className: "bf-imode__tag", children: labels.inferenceModeRecommended })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime56.jsx)("span", { className: "bf-imode-ask__hint", children: hint })
          ]
        },
        mode
      );
    }) }),
    /* @__PURE__ */ (0, import_jsx_runtime56.jsx)("div", { className: "bf-imode-ask__body", children: labels.inferenceModeAskBody })
  ] });
}

// src/inferenceMode/useInferenceModeGate.ts
var import_react45 = require("react");
function useInferenceModeGate(inferenceMode) {
  const needsChoice = !!inferenceMode?.needsChoice;
  const held = (0, import_react45.useRef)([]);
  const [holding, setHolding] = (0, import_react45.useState)(false);
  const onChange = inferenceMode?.onChange;
  const onChangeRef = (0, import_react45.useRef)(onChange);
  onChangeRef.current = onChange;
  const answered = (0, import_react45.useRef)(false);
  const needsRef = (0, import_react45.useRef)(needsChoice);
  needsRef.current = needsChoice && !answered.current;
  const release = (0, import_react45.useCallback)(() => {
    const sends = held.current;
    held.current = [];
    setHolding(false);
    return sends;
  }, []);
  const request2 = (0, import_react45.useCallback)((send) => {
    if (!needsRef.current) {
      send();
      return true;
    }
    held.current = [...held.current, send];
    setHolding(true);
    return false;
  }, []);
  const choose = (0, import_react45.useCallback)((mode) => {
    answered.current = true;
    needsRef.current = false;
    const sends = release();
    const run = () => {
      for (const send of sends) send();
    };
    void Promise.resolve(onChangeRef.current?.(mode)).then(run, run);
  }, [release]);
  (0, import_react45.useEffect)(() => {
    if (needsChoice || held.current.length === 0) return;
    for (const send of release()) send();
  }, [needsChoice, release]);
  return { asking: holding && needsChoice && !answered.current, request: request2, choose };
}

// src/inferenceMode/modelRemedies.ts
function modelRemedies({ mode, setMode, composerId, onDismiss, downloadLocalModel, retry }) {
  const openModelTab = () => requestComposerMenu(composerId, "agents", "coordinator");
  return {
    ...mode === "local-only" ? {
      onSwitchToHybrid: () => {
        onDismiss();
        const resend = () => retry?.();
        void Promise.resolve(setMode("hybrid")).then(resend, resend);
      }
    } : {},
    onDownloadLocalModel: () => {
      (downloadLocalModel ?? openModelTab)();
      onDismiss();
    },
    // `failover` opens the Agents tab focused on the failover control (the `failover_off` remedy); otherwise on the coordinator.
    onPickModel: (section) => {
      requestComposerMenu(composerId, "agents", section ?? "coordinator");
      onDismiss();
    }
  };
}
function inferenceModeOption(state) {
  return { value: state.value, onChange: state.onChange, needsChoice: !state.chosen };
}

// src/useRovingRadioGroup.ts
var import_react46 = require("react");
function rovingRadioNextIndex(key, index, count2) {
  if (count2 <= 0) return null;
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
      return (index + 1) % count2;
    case "ArrowUp":
    case "ArrowLeft":
      return (index - 1 + count2) % count2;
    case "Home":
      return 0;
    case "End":
      return count2 - 1;
    default:
      return null;
  }
}
function useRovingRadioGroup(count2, checkedIndex) {
  const items = (0, import_react46.useRef)([]);
  const stop = checkedIndex >= 0 && checkedIndex < count2 ? checkedIndex : 0;
  const itemProps = (0, import_react46.useCallback)((index) => ({
    ref: (el) => {
      items.current[index] = el;
    },
    tabIndex: index === stop ? 0 : -1,
    onKeyDown: (event) => {
      const to = rovingRadioNextIndex(event.key, index, count2);
      if (to === null) return;
      event.preventDefault();
      items.current[to]?.focus();
    }
  }), [count2, stop]);
  return { itemProps };
}

// src/index.ts
var import_builderforce_brain_embedded44 = require("@seanhogg/builderforce-brain-embedded");

// src/recipient/RecipientPicker.tsx
var import_jsx_runtime57 = require("react/jsx-runtime");
var DEFAULT_RECIPIENT_PICKER_LABELS = {
  to: "To",
  title: "Send to",
  brain: "BuilderForce",
  brainHint: "Runs it",
  agentHint: "Replies & acts",
  humanHint: "Notified"
};
function RecipientPicker({ participants, recipient, onChoose, labels, disabled, renderAvatar }) {
  if (participants.length === 0) return null;
  const l = { ...DEFAULT_RECIPIENT_PICKER_LABELS, ...labels };
  const avatar = recipient ? /* @__PURE__ */ (0, import_jsx_runtime57.jsx)(Avatar, { name: recipient.name, kind: recipient.kind, size: 16 }) : /* @__PURE__ */ (0, import_jsx_runtime57.jsx)(IconBolt, {});
  return /* @__PURE__ */ (0, import_jsx_runtime57.jsx)(
    PickerShell,
    {
      eyebrow: l.to,
      leading: recipient && renderAvatar ? renderAvatar(recipient, avatar) : avatar,
      name: recipient ? recipient.name : l.brain,
      title: l.title,
      active: recipient != null,
      disabled,
      children: (close) => /* @__PURE__ */ (0, import_jsx_runtime57.jsxs)(import_jsx_runtime57.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime57.jsx)("div", { className: "bf-pmenu__group", children: l.title }),
        /* @__PURE__ */ (0, import_jsx_runtime57.jsx)(
          PickerItem,
          {
            icon: /* @__PURE__ */ (0, import_jsx_runtime57.jsx)(IconBolt, {}),
            label: l.brain,
            hint: l.brainHint,
            active: recipient == null,
            onClick: () => {
              onChoose("brain");
              close();
            }
          }
        ),
        participants.map((p) => /* @__PURE__ */ (0, import_jsx_runtime57.jsx)(
          PickerItem,
          {
            icon: /* @__PURE__ */ (0, import_jsx_runtime57.jsx)(Avatar, { name: p.name, kind: p.kind, size: 16 }),
            label: p.name,
            hint: p.kind === "agent" ? l.agentHint : l.humanHint,
            active: recipient?.kind === p.kind && recipient.ref === p.ref,
            onClick: () => {
              onChoose(p);
              close();
            }
          },
          `${p.kind}:${p.ref}`
        ))
      ] })
    }
  );
}

// src/recipient/useRecipientChoice.ts
var import_react47 = require("react");
var import_builderforce_brain_embedded30 = require("@seanhogg/builderforce-brain-embedded");

// src/composer/unusedDraftStore.ts
var import_builderforce_brain_embedded29 = require("@seanhogg/builderforce-brain-embedded");
var UNUSED_STORE = (0, import_builderforce_brain_embedded29.createComposerDraftStore)();

// src/recipient/useRecipientChoice.ts
function useRecipientChoice({ participants, input, draftStore, resetKey }) {
  const [choice, setChoice] = (0, import_react47.useState)(null);
  (0, import_react47.useEffect)(() => {
    setChoice(null);
  }, [resetKey]);
  (0, import_react47.useEffect)(() => {
    setChoice((c) => c && c !== "brain" && !participants.some((p) => p.kind === c.kind && p.ref === c.ref) ? null : c);
  }, [participants]);
  const fromInput = (0, import_react47.useMemo)(() => (0, import_builderforce_brain_embedded30.mentionRecipient)(input ?? "", participants), [input, participants]);
  const mentionedKey = (0, import_builderforce_brain_embedded30.useDraftSelector)(
    draftStore ?? UNUSED_STORE,
    (text) => {
      const m = (0, import_builderforce_brain_embedded30.mentionRecipient)(text, participants);
      return m ? `${m.kind}:${m.ref}` : null;
    }
  );
  const mentioned = draftStore ? participants.find((p) => mentionedKey !== null && `${p.kind}:${p.ref}` === mentionedKey) ?? null : fromInput;
  return { recipient: (0, import_builderforce_brain_embedded30.resolveRecipient)(choice, mentioned), choice, choose: setChoice };
}

// src/persona/PersonaPicker.tsx
var import_builderforce_brain_embedded31 = require("@seanhogg/builderforce-brain-embedded");
var import_jsx_runtime58 = require("react/jsx-runtime");
var DEFAULT_PERSONA_PICKER_LABELS = {
  actingAs: "Acting as",
  title: "Brain agent or persona",
  defaultBrain: "Default Brain",
  personas: "Personas",
  assignedAgents: "Assigned agents"
};
function PersonaPicker({ value, onChange, modalities, agents, labels, disabled, quietAt, localAgents: offeredAgents = [] }) {
  const localId = (0, import_builderforce_brain_embedded31.localAgentIdOf)(value);
  const stale = localId !== void 0 && !offeredAgents.some((a) => a.id === localId) ? { id: localId, label: localId, available: false } : void 0;
  const localAgents = stale ? [...offeredAgents, stale] : offeredAgents;
  if (quietAt !== void 0 && agents.length === 0 && value === quietAt) return null;
  const l = { ...DEFAULT_PERSONA_PICKER_LABELS, ...labels };
  const modality = modalities.find((m) => (0, import_builderforce_brain_embedded31.modalityPersonaChoice)(m.id) === value);
  const agent = (0, import_builderforce_brain_embedded31.personaAgentOf)(value, agents);
  const local = localId !== void 0 ? localAgents.find((a) => a.id === localId) : void 0;
  const leading = agent ? /* @__PURE__ */ (0, import_jsx_runtime58.jsx)(Avatar, { name: agent.name, kind: "agent", size: 16 }) : local ? /* @__PURE__ */ (0, import_jsx_runtime58.jsx)(Avatar, { name: local.label, kind: "agent", size: 16 }) : modality?.icon ? /* @__PURE__ */ (0, import_jsx_runtime58.jsx)("span", { "aria-hidden": "true", children: modality.icon }) : /* @__PURE__ */ (0, import_jsx_runtime58.jsx)(IconBolt, {});
  return /* @__PURE__ */ (0, import_jsx_runtime58.jsx)(
    PickerShell,
    {
      eyebrow: l.actingAs,
      leading,
      name: modality?.label ?? agent?.name ?? local?.label ?? l.defaultBrain,
      title: l.title,
      active: value !== import_builderforce_brain_embedded31.DEFAULT_PERSONA && (modality != null || agent != null || local != null),
      disabled,
      children: (close) => {
        const pick2 = (next) => {
          onChange(next);
          close();
        };
        return /* @__PURE__ */ (0, import_jsx_runtime58.jsxs)(import_jsx_runtime58.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime58.jsx)(PickerItem, { icon: /* @__PURE__ */ (0, import_jsx_runtime58.jsx)(IconBolt, {}), label: l.defaultBrain, active: !modality && !agent && !local, onClick: () => pick2(import_builderforce_brain_embedded31.DEFAULT_PERSONA) }),
          modalities.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime58.jsxs)(import_jsx_runtime58.Fragment, { children: [
            /* @__PURE__ */ (0, import_jsx_runtime58.jsx)("div", { className: "bf-pmenu__sep" }),
            /* @__PURE__ */ (0, import_jsx_runtime58.jsx)("div", { className: "bf-pmenu__group", children: l.personas }),
            modalities.map((m) => /* @__PURE__ */ (0, import_jsx_runtime58.jsx)(
              PickerItem,
              {
                icon: m.icon ?? "",
                label: m.label,
                active: modality?.id === m.id,
                onClick: () => pick2((0, import_builderforce_brain_embedded31.modalityPersonaChoice)(m.id))
              },
              m.id
            ))
          ] }),
          agents.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime58.jsxs)(import_jsx_runtime58.Fragment, { children: [
            /* @__PURE__ */ (0, import_jsx_runtime58.jsx)("div", { className: "bf-pmenu__sep" }),
            /* @__PURE__ */ (0, import_jsx_runtime58.jsx)("div", { className: "bf-pmenu__group", children: l.assignedAgents }),
            agents.map((a) => /* @__PURE__ */ (0, import_jsx_runtime58.jsx)(
              PickerItem,
              {
                icon: /* @__PURE__ */ (0, import_jsx_runtime58.jsx)(Avatar, { name: a.name, kind: "agent", size: 16 }),
                label: a.name,
                active: agent != null && (0, import_builderforce_brain_embedded31.agentPersonaChoice)(agent) === (0, import_builderforce_brain_embedded31.agentPersonaChoice)(a),
                onClick: () => pick2((0, import_builderforce_brain_embedded31.agentPersonaChoice)(a))
              },
              (0, import_builderforce_brain_embedded31.agentPersonaChoice)(a)
            ))
          ] })
        ] });
      }
    }
  );
}

// src/HealthRing.tsx
var import_jsx_runtime59 = require("react/jsx-runtime");
function healthRingColor(percent, muted = false) {
  if (muted) return "var(--bf-health-muted, #9ca3af)";
  if (percent >= 100) return "var(--bf-health-done, #16a34a)";
  if (percent >= 67) return "var(--bf-health-good, #22c55e)";
  if (percent >= 34) return "var(--bf-health-mid, #f59e0b)";
  if (percent > 0) return "var(--bf-health-low, #f97316)";
  return "var(--bf-health-none, #ef4444)";
}
function HealthRing({ percent, size = 40, stroke = 4, caption, muted = false, ariaLabel }) {
  const pct = Math.max(0, Math.min(100, Math.round(percent || 0)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const dash = pct / 100 * c;
  const color = healthRingColor(pct, muted);
  const label = ariaLabel ?? `${pct}% complete`;
  return /* @__PURE__ */ (0, import_jsx_runtime59.jsxs)("span", { className: "bf-health-ring", style: { display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 2 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime59.jsxs)("svg", { width: size, height: size, viewBox: `0 0 ${size} ${size}`, role: "img", "aria-label": label, children: [
      /* @__PURE__ */ (0, import_jsx_runtime59.jsx)(
        "circle",
        {
          cx: size / 2,
          cy: size / 2,
          r,
          fill: "none",
          stroke: "var(--bf-health-track, rgba(148,163,184,0.25))",
          strokeWidth: stroke
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime59.jsx)(
        "circle",
        {
          cx: size / 2,
          cy: size / 2,
          r,
          fill: "none",
          stroke: color,
          strokeWidth: stroke,
          strokeLinecap: "round",
          strokeDasharray: `${dash.toFixed(2)} ${(c - dash).toFixed(2)}`,
          transform: `rotate(-90 ${size / 2} ${size / 2})`
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime59.jsx)(
        "text",
        {
          x: "50%",
          y: "50%",
          textAnchor: "middle",
          dominantBaseline: "central",
          fill: "var(--bf-health-text, currentColor)",
          style: { fontSize: Math.max(9, size * 0.28), fontWeight: 600 },
          children: pct
        }
      )
    ] }),
    caption ? /* @__PURE__ */ (0, import_jsx_runtime59.jsx)("span", { style: { fontSize: 10, color: "var(--bf-health-caption, var(--bf-text-muted, #6b7280))", lineHeight: 1 }, children: caption }) : null
  ] });
}

// src/pendingChanges/PendingChangesList.tsx
var import_jsx_runtime60 = require("react/jsx-runtime");
var DEFAULT_PENDING_CHANGES_LABELS = {
  pill: "Changes",
  summary: "{count} uncommitted changes",
  summaryOne: "1 uncommitted change",
  hint: "Changed in your workspace and not committed yet.",
  review: "Review",
  staged: "staged",
  status: {
    modified: "modified",
    added: "added",
    deleted: "deleted",
    renamed: "renamed",
    untracked: "new",
    conflict: "conflict",
    typechange: "type changed"
  }
};
function resolvePendingChangesLabels(overrides) {
  return {
    ...DEFAULT_PENDING_CHANGES_LABELS,
    ...overrides,
    status: { ...DEFAULT_PENDING_CHANGES_LABELS.status, ...overrides?.status }
  };
}
function pendingChangesSummary(count2, labels) {
  return count2 === 1 ? labels.summaryOne : labels.summary.replace("{count}", String(count2));
}
var SUCCESS = "var(--bf-success, #2e9e5b)";
var STATUS_COLOR = {
  added: SUCCESS,
  untracked: SUCCESS,
  deleted: "var(--bf-danger, #d64545)",
  conflict: "var(--bf-warning, #c98a1b)"
};
var statusColor = (status) => STATUS_COLOR[status] ?? "var(--bf-accent, #4a8cf7)";
function splitPath(path) {
  const cut = path.lastIndexOf("/");
  return cut < 0 ? { dir: "", file: path } : { dir: path.slice(0, cut + 1), file: path.slice(cut + 1) };
}
function PendingChangesList({
  changes,
  onOpenChange,
  onReview,
  labels: labelOverrides,
  className,
  style
}) {
  const labels = resolvePendingChangesLabels(labelOverrides);
  if (!changes.length) return null;
  const showRepo = new Set(changes.map((c) => c.repo ?? "")).size > 1;
  return /* @__PURE__ */ (0, import_jsx_runtime60.jsxs)(
    "section",
    {
      className,
      "aria-label": pendingChangesSummary(changes.length, labels),
      style: { fontSize: 12, color: "var(--bf-text, inherit)", ...style },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime60.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "2px 0 6px" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime60.jsx)("span", { style: { flex: "1 1 auto", minWidth: 0, color: "var(--bf-text-muted, #8a8a8a)" }, children: labels.hint }),
          onReview && /* @__PURE__ */ (0, import_jsx_runtime60.jsx)(
            "button",
            {
              type: "button",
              onClick: onReview,
              style: {
                flex: "0 0 auto",
                padding: "3px 10px",
                fontSize: 11,
                fontWeight: 700,
                color: "inherit",
                background: "transparent",
                border: "1px solid currentColor",
                borderRadius: 6,
                cursor: "pointer"
              },
              children: labels.review
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime60.jsx)("ul", { style: { listStyle: "none", margin: 0, padding: 0, maxHeight: "min(40vh, 280px)", overflowY: "auto" }, children: changes.map((change) => {
          const { dir, file } = splitPath(change.path);
          const state = change.staged ? `${labels.status[change.status]} \xB7 ${labels.staged}` : labels.status[change.status];
          return /* @__PURE__ */ (0, import_jsx_runtime60.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime60.jsxs)(
            "button",
            {
              type: "button",
              onClick: () => onOpenChange(change),
              title: `${change.path} \u2014 ${state}`,
              style: {
                display: "flex",
                alignItems: "baseline",
                gap: 6,
                width: "100%",
                padding: "3px 4px",
                background: "transparent",
                border: "none",
                borderRadius: 4,
                color: "inherit",
                font: "inherit",
                textAlign: "left",
                cursor: "pointer"
              },
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime60.jsx)(
                  "span",
                  {
                    "aria-hidden": true,
                    style: { flex: "0 0 auto", width: 6, height: 6, borderRadius: "50%", background: statusColor(change.status) }
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime60.jsxs)("span", { style: { minWidth: 0, overflowWrap: "anywhere", fontFamily: "var(--bf-font-mono, monospace)" }, children: [
                  dir && /* @__PURE__ */ (0, import_jsx_runtime60.jsx)("span", { style: { opacity: 0.6 }, children: dir }),
                  /* @__PURE__ */ (0, import_jsx_runtime60.jsx)("span", { children: file })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime60.jsx)("span", { style: { flex: "1 1 auto" } }),
                showRepo && change.repo && /* @__PURE__ */ (0, import_jsx_runtime60.jsx)("span", { style: { flex: "0 0 auto", color: "var(--bf-text-muted, #8a8a8a)" }, children: change.repo }),
                /* @__PURE__ */ (0, import_jsx_runtime60.jsx)("span", { style: { flex: "0 0 auto", color: "var(--bf-text-muted, #8a8a8a)" }, children: state })
              ]
            }
          ) }, change.id ?? `${change.repo ?? ""}:${change.path}`);
        }) })
      ]
    }
  );
}

// src/chatTickets/ChatTicketsPanel.tsx
var import_react55 = require("react");

// src/chatTickets/tokens.ts
var V = {
  border: "var(--border-subtle, var(--bf-border, var(--vscode-panel-border, rgba(148,163,184,0.3))))",
  surface: "var(--bg-elevated, var(--bf-surface, var(--vscode-editorWidget-background, transparent)))",
  surface2: "var(--bg-base, var(--bf-surface-2, var(--vscode-textBlockQuote-background, transparent)))",
  // Form controls specifically prefer the editor's dropdown/input tokens so the
  // native <select> and its option list match VS Code's own dropdowns.
  field: "var(--bg-base, var(--vscode-dropdown-background, var(--bf-surface, transparent)))",
  fieldText: "var(--bf-text, var(--vscode-dropdown-foreground, inherit))",
  text: "var(--bf-text, inherit)",
  text2: "var(--bf-text-secondary, var(--bf-text, inherit))",
  muted: "var(--text-muted, var(--bf-text-muted, #6b7280))",
  accent: "var(--bf-accent)",
  // Status colours (the sync badge, the summary's conflict / failure counts): the web app's
  // semantic tokens, then the webview's `--bf-*` theme variables, then the editor's own. No literal:
  // each host's theme owns the hue, so there is no second palette here.
  success: "var(--success, var(--bf-success, var(--vscode-testing-iconPassed)))",
  warning: "var(--warning, var(--bf-warning, var(--vscode-editorWarning-foreground)))",
  danger: "var(--danger, var(--bf-danger, var(--vscode-errorForeground)))"
};

// src/chatTickets/panelStyles.ts
var select2 = { minWidth: 120, padding: "4px 8px", fontSize: 12, borderRadius: 8, border: `1px solid ${V.border}`, background: V.field, color: V.fieldText, colorScheme: "inherit" };
var TICKET_CHIP_HEIGHT = 64;
var TICKET_GRID_GAP = 12;
var TICKET_GRID_ROWS = 2;
var S = {
  root: { margin: "4px 0 0", padding: "8px 10px", border: `1px solid ${V.border}`, borderRadius: 10, background: V.surface, display: "flex", flexDirection: "column", gap: 8 },
  muted: { fontSize: 12, color: V.muted },
  // The chat's ORIGINAL request — read-only historical record (the first prompt,
  // migration 1245), shown as a labelled quote above the linked-ticket grid. Line-
  // clamped so a pasted paragraph cannot push the transcript off-screen; the full
  // text is on the element's title/accessible name.
  originalRequest: { display: "flex", flexDirection: "column", gap: 2, minWidth: 0 },
  originalRequestLabel: { fontSize: 10, color: V.muted, textTransform: "uppercase", letterSpacing: 0.4 },
  originalRequestText: {
    fontSize: 12,
    color: V.text,
    display: "-webkit-box",
    WebkitLineClamp: 3,
    WebkitBoxOrient: "vertical",
    overflow: "hidden",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    textAlign: "left"
  },
  // Collapsible ticket-summary header — full-width, button-reset, subtle hover-less
  // affordance that carries a caret, an overall health ring and the linked count.
  // The header row: ticket health on the left, the sort control on the right. Wraps
  // on a narrow panel rather than pushing the select off the edge.
  headerRow: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, minWidth: 0 },
  // The drawer toggles, wrapping on a narrow panel; the cost pill closes the row on the right.
  actionRow: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 },
  ticketsHeader: { display: "flex", alignItems: "center", gap: 8, padding: "2px 4px", flex: "1 1 auto", minWidth: 0, background: "transparent", border: "none", cursor: "pointer", textAlign: "left", color: V.text },
  caret: { display: "inline-block", fontSize: 11, color: V.muted, transition: "transform 120ms ease" },
  ticketsCount: { fontSize: 12, fontWeight: 600, color: V.text },
  ticketsAgg: { fontSize: 11, color: V.muted },
  // Expanded ring grid — a chat can link hundreds of tickets, so the grid shows TWO rows of
  // cards and scrolls the rest, keeping the transcript in view below it. The cards have a
  // fixed height so "two rows" is exact whatever a card holds.
  ticketGrid: { display: "flex", alignItems: "center", alignContent: "flex-start", gap: TICKET_GRID_GAP, flexWrap: "wrap", maxHeight: TICKET_GRID_ROWS * TICKET_CHIP_HEIGHT + (TICKET_GRID_ROWS - 1) * TICKET_GRID_GAP, overflowY: "auto", overscrollBehavior: "contain", paddingRight: 4 },
  chip: { display: "flex", alignItems: "center", gap: 6, height: TICKET_CHIP_HEIGHT, boxSizing: "border-box", overflow: "hidden", padding: "2px 6px", border: `1px solid ${V.border}`, borderRadius: 8 },
  ticketLabel: { fontSize: 12, fontWeight: 600, color: V.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  // Clickable variant of the label — opens the artifact. Underlined-on-hover link
  // affordance, theme-driven accent, left-aligned and truncating like the span.
  ticketLink: { fontSize: 12, fontWeight: 600, color: V.accent, background: "transparent", border: "none", padding: 0, textAlign: "left", cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textDecoration: "underline", textUnderlineOffset: 2 },
  ticketMeta: { fontSize: 10, color: V.muted, textTransform: "uppercase", letterSpacing: 0.4 },
  drawer: { fontSize: 12, color: V.text2, borderTop: `1px dashed ${V.border}`, paddingTop: 6 },
  section: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", borderTop: `1px dashed ${V.border}`, paddingTop: 8 },
  agentChip: { display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 8px", borderRadius: 999, background: V.surface2, border: `1px solid ${V.border}`, fontSize: 12, color: V.text },
  select: select2,
  // Compact sort control in the rail header — sits outside the collapse button so
  // changing the order never toggles the grid. The `select` look, just tighter.
  sortSelect: { ...select2, minWidth: 132, maxWidth: 180, padding: "3px 6px", fontSize: 11, flex: "0 0 auto" },
  // "Hide done" checkbox beside the sort control — same row, same height.
  hideDoneLabel: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: V.text2, cursor: "pointer", flex: "0 0 auto", whiteSpace: "nowrap" },
  // The option popup is drawn by the OS and does NOT inherit `select`'s background,
  // so each option needs its own opaque pair — see nativeOptionStyle.
  option: nativeOptionStyle,
  icon: { fontSize: 12, lineHeight: 1, padding: "2px 4px", cursor: "pointer", background: "transparent", border: "none", color: V.muted },
  pill: (active) => ({
    fontSize: 12,
    fontWeight: 600,
    padding: "4px 10px",
    borderRadius: 999,
    cursor: "pointer",
    border: `1px solid ${active ? V.accent : V.border}`,
    background: active ? V.accent : V.surface2,
    color: active ? "#fff" : V.text2
  })
};

// src/chatTickets/TicketParentLine.tsx
var import_jsx_runtime61 = require("react/jsx-runtime");
function TicketParentLine({ parent, inParent, onOpen, openTitle }) {
  if (!parent) return null;
  const text = inParent(parent.label);
  return /* @__PURE__ */ (0, import_jsx_runtime61.jsxs)("span", { style: S2.row, title: text, children: [
    /* @__PURE__ */ (0, import_jsx_runtime61.jsx)("span", { "aria-hidden": true, style: S2.arrow, children: "\u21B3" }),
    onOpen ? /* @__PURE__ */ (0, import_jsx_runtime61.jsx)("button", { type: "button", onClick: onOpen, title: openTitle ? `${openTitle} \xB7 ${parent.label}` : text, style: S2.link, children: text }) : /* @__PURE__ */ (0, import_jsx_runtime61.jsx)("span", { style: S2.text, children: text })
  ] });
}
var S2 = {
  row: { display: "flex", alignItems: "baseline", gap: 3, minWidth: 0, maxWidth: "100%" },
  arrow: { fontSize: 9, color: V.muted, flex: "0 0 auto" },
  // `minWidth: 0` on the flex ITEM is what actually lets it shrink and ellipsise —
  // without it a long epic title blows the chip's 160px text column wide open.
  text: { fontSize: 10, color: V.muted, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  link: {
    fontSize: 10,
    color: V.muted,
    background: "transparent",
    border: "none",
    padding: 0,
    textAlign: "left",
    cursor: "pointer",
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textDecoration: "underline",
    textUnderlineOffset: 2
  }
};

// src/chatTickets/TicketChip.tsx
var import_jsx_runtime62 = require("react/jsx-runtime");
function TicketChip(props) {
  const { tk, labels, parentTk, onOpenTicket, badge: badge2, runnable, runGate, lineage, runOpen, busy, agents, pool, poolName } = props;
  return /* @__PURE__ */ (0, import_jsx_runtime62.jsxs)("div", { style: S.chip, children: [
    /* @__PURE__ */ (0, import_jsx_runtime62.jsx)(HealthRing, { percent: tk.progressPct, size: 36, caption: tk.total > 0 ? `${tk.done}/${tk.total}` : void 0, muted: !tk.exists, ariaLabel: labels.ringAria(tk.label, tk.progressPct) }),
    /* @__PURE__ */ (0, import_jsx_runtime62.jsxs)("div", { style: { display: "flex", flexDirection: "column", minWidth: 0, maxWidth: 160 }, children: [
      onOpenTicket && tk.exists ? /* @__PURE__ */ (0, import_jsx_runtime62.jsx)("button", { type: "button", title: `${labels.open} \xB7 ${tk.label}`, onClick: () => onOpenTicket(tk), style: S.ticketLink, children: tk.label }) : /* @__PURE__ */ (0, import_jsx_runtime62.jsx)("span", { style: S.ticketLabel, title: tk.label, children: tk.label }),
      /* @__PURE__ */ (0, import_jsx_runtime62.jsxs)("span", { style: S.ticketMeta, children: [
        "#",
        tk.ref,
        " \xB7 ",
        labels.kind[tk.kind],
        " \xB7 ",
        tk.status,
        tk.linkType === "created" ? ` \xB7 ${labels.spawned}` : ""
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime62.jsx)(
        TicketParentLine,
        {
          parent: tk.parent,
          inParent: labels.inParent,
          openTitle: labels.open,
          onOpen: onOpenTicket && parentTk ? () => onOpenTicket(parentTk) : void 0
        }
      ),
      badge2
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime62.jsxs)("div", { style: { display: "flex", gap: 2 }, children: [
      onOpenTicket && tk.exists && /* @__PURE__ */ (0, import_jsx_runtime62.jsx)("button", { type: "button", title: `${labels.open} \xB7 ${tk.label}`, onClick: () => onOpenTicket(tk), style: S.icon, children: "\u2197" }),
      runnable && tk.exists && /* @__PURE__ */ (0, import_jsx_runtime62.jsx)(
        "button",
        {
          type: "button",
          disabled: !runGate.allowed,
          "aria-disabled": !runGate.allowed,
          title: runGate.allowed ? labels.run : runGate.reason ?? labels.run,
          onClick: props.onToggleRun,
          style: runGate.allowed ? S.icon : { ...S.icon, opacity: 0.45, cursor: "not-allowed" },
          children: "\u25B6"
        }
      ),
      lineage && /* @__PURE__ */ (0, import_jsx_runtime62.jsx)("button", { type: "button", title: labels.lineage, onClick: props.onLineage, style: S.icon, children: "\u2443" }),
      /* @__PURE__ */ (0, import_jsx_runtime62.jsx)("button", { type: "button", title: labels.unlink, disabled: busy, onClick: props.onUnlink, style: S.icon, children: "\u2715" })
    ] }),
    runOpen && /* @__PURE__ */ (0, import_jsx_runtime62.jsxs)("select", { "aria-label": labels.pickAgent, value: "", onChange: (e) => {
      if (e.target.value) props.onRun(e.target.value);
    }, style: S.select, children: [
      /* @__PURE__ */ (0, import_jsx_runtime62.jsx)("option", { style: S.option, value: "", children: labels.pickAgent }),
      agents.map((a) => /* @__PURE__ */ (0, import_jsx_runtime62.jsxs)("option", { style: S.option, value: a.agentRef, children: [
        "\u2605 ",
        poolName(a.agentRef)
      ] }, a.id)),
      pool.filter((p) => !agents.some((a) => a.agentRef === p.ref)).map((p) => /* @__PURE__ */ (0, import_jsx_runtime62.jsx)("option", { style: S.option, value: p.ref, children: p.name }, p.ref))
    ] })
  ] });
}

// src/chatTickets/LineageDrawer.tsx
var import_jsx_runtime63 = require("react/jsx-runtime");
function LineageDrawer({ lineage, chatId, labels }) {
  return /* @__PURE__ */ (0, import_jsx_runtime63.jsxs)("div", { style: S.drawer, children: [
    /* @__PURE__ */ (0, import_jsx_runtime63.jsx)("strong", { style: { color: V.text }, children: labels.lineageTitle }),
    lineage.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime63.jsx)("span", { style: { marginLeft: 8, ...S.muted }, children: labels.lineageEmpty }) : /* @__PURE__ */ (0, import_jsx_runtime63.jsx)("ul", { style: { margin: "4px 0 0", paddingLeft: 18 }, children: lineage.map((c) => /* @__PURE__ */ (0, import_jsx_runtime63.jsxs)("li", { style: { marginBottom: 2 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime63.jsx)("span", { style: { fontWeight: c.chatId === chatId ? 700 : 400 }, children: c.title }),
      c.linkType === "created" ? /* @__PURE__ */ (0, import_jsx_runtime63.jsx)("em", { style: { color: V.accent, marginLeft: 6 }, children: labels.spawned }) : null,
      c.isArchived ? /* @__PURE__ */ (0, import_jsx_runtime63.jsxs)("span", { style: { marginLeft: 6, ...S.muted }, children: [
        "(",
        labels.merged,
        ")"
      ] }) : null
    ] }, c.chatId)) })
  ] });
}

// src/chatTickets/runGate.ts
function resolveRunGate(adapter) {
  const probe = adapter.canRunTicket?.();
  if (!probe) return { allowed: true };
  return { allowed: probe.allowed, reason: probe.reason };
}

// src/chatTickets/useChatProgressSync.ts
var import_react48 = require("react");
function ticketCountsAreStale(row, tickets) {
  if (!row || row.ticketCount == null || row.ticketOpenCount == null || row.ticketDoneCount == null) return false;
  const health = rollupChatTicketHealth(tickets);
  return row.ticketOpenCount !== health.openTickets || row.ticketDoneCount !== health.completedTickets;
}
function useChatProgressSync(chatId, chatList, onStale) {
  const rowRef = (0, import_react48.useRef)(void 0);
  const onStaleRef = (0, import_react48.useRef)(onStale);
  const reported = (0, import_react48.useRef)(null);
  (0, import_react48.useEffect)(() => {
    rowRef.current = chatList.find((c) => c.id === chatId);
    onStaleRef.current = onStale;
  }, [chatList, chatId, onStale]);
  return (0, import_react48.useCallback)((tickets) => {
    const row = rowRef.current;
    if (!onStaleRef.current || !(chatProgressIsStale(row, tickets) || ticketCountsAreStale(row, tickets))) return;
    const signature = `${chatId}:${tickets.length}:${tickets.map((t) => `${t.progressPct}/${t.status ?? ""}`).join(",")}`;
    if (reported.current === signature) return;
    reported.current = signature;
    onStaleRef.current();
  }, [chatId]);
}

// src/chatTickets/AgentsSection.tsx
var import_react49 = require("react");
var import_jsx_runtime64 = require("react/jsx-runtime");
function AgentsSection({ agents, subagents, pool, members, labels, visibility, onSetVisibility, onInviteAgent, onRemoveAgent, onInviteMember, onRemoveMember, busy }) {
  const [email, setEmail] = (0, import_react49.useState)("");
  const submit = async () => {
    const e = email.trim();
    if (!e) return;
    await onInviteMember(e);
    setEmail("");
  };
  const locked = visibility === "locked";
  const poolName = (ref) => pool.find((p) => p.ref === ref)?.name ?? ref;
  const uninvited = pool.filter((p) => !agents.some((a) => a.agentRef === p.ref));
  return /* @__PURE__ */ (0, import_jsx_runtime64.jsxs)("div", { style: { ...S.section, flexDirection: "column", alignItems: "stretch" }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime64.jsxs)("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" }, children: [
      agents.length + subagents.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("span", { style: S.muted, children: labels.noAgents }) : agents.map((a) => /* @__PURE__ */ (0, import_jsx_runtime64.jsxs)("span", { style: S.agentChip, children: [
        /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("span", { "aria-hidden": true, children: "\u{1F916}" }),
        poolName(a.agentRef),
        /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("button", { type: "button", title: labels.removeAgent, disabled: busy, onClick: () => void onRemoveAgent(a.id), style: { ...S.icon, fontSize: 11 }, children: "\u2715" })
      ] }, a.id)),
      subagents.map((c) => /* @__PURE__ */ (0, import_jsx_runtime64.jsxs)("span", { style: S.agentChip, title: c.label, children: [
        /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("span", { "aria-hidden": true, children: "\u{1F916}" }),
        c.name,
        /* @__PURE__ */ (0, import_jsx_runtime64.jsxs)("span", { style: { fontSize: 11, color: V.muted }, children: [
          c.handle,
          " \xB7 ",
          labels.subagentOf.replace("{owner}", c.owner)
        ] })
      ] }, c.key))
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime64.jsxs)("select", { "aria-label": labels.inviteAgent, value: "", onChange: (e) => {
      const p = pool.find((x) => x.ref === e.target.value);
      if (p) void onInviteAgent(p.ref, p.kind);
    }, style: { ...S.select, maxWidth: 260 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("option", { style: S.option, value: "", children: labels.inviteAgent }),
      uninvited.map((p) => /* @__PURE__ */ (0, import_jsx_runtime64.jsxs)("option", { style: S.option, value: p.ref, children: [
        p.name,
        " \u2014 ",
        p.meta
      ] }, p.ref))
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("span", { style: { fontSize: 11, ...S.muted }, children: labels.agentsHint }),
    /* @__PURE__ */ (0, import_jsx_runtime64.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", borderTop: `1px dashed ${V.border}`, paddingTop: 8, marginTop: 2 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("span", { style: { fontSize: 10, color: V.muted, textTransform: "uppercase", letterSpacing: 0.4 }, children: labels.people }),
      visibility && onSetVisibility && /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("button", { type: "button", disabled: busy, onClick: () => void onSetVisibility(locked ? "shared" : "locked"), style: S.pill(locked), children: locked ? `\u{1F512} ${labels.visibilityLocked}` : `\u{1F513} ${labels.visibilityShared}` }),
      /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("span", { style: { fontSize: 11, ...S.muted }, children: labels.lockHint })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" }, children: members.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("span", { style: S.muted, children: labels.noPeople }) : members.map((m) => /* @__PURE__ */ (0, import_jsx_runtime64.jsxs)("span", { style: S.agentChip, children: [
      /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("span", { "aria-hidden": true, children: m.status === "pending" ? "\u2709\uFE0F" : "\u{1F464}" }),
      m.name,
      /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("button", { type: "button", title: labels.removePerson, disabled: busy, onClick: () => void onRemoveMember(m.id), style: { ...S.icon, fontSize: 11 }, children: "\u2715" })
    ] }, m.id)) }),
    /* @__PURE__ */ (0, import_jsx_runtime64.jsxs)("div", { style: { display: "flex", gap: 6 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime64.jsx)(
        "input",
        {
          type: "email",
          value: email,
          disabled: busy,
          onChange: (e) => setEmail(e.target.value),
          onKeyDown: (e) => {
            if (e.key === "Enter") void submit();
          },
          placeholder: labels.invitePerson,
          "aria-label": labels.invitePerson,
          style: { ...S.select, flex: 1, maxWidth: 260 }
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("button", { type: "button", disabled: busy || !email.trim(), onClick: () => void submit(), style: S.pill(false), children: "\uFF0B" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime64.jsx)("span", { style: { fontSize: 11, ...S.muted }, children: labels.invitePersonHint })
  ] });
}

// src/spend/SpendBreakdown.tsx
var import_jsx_runtime65 = require("react/jsx-runtime");
function SpendBreakdown({ summary, labels, locale }) {
  const { spend, saved, savedPct } = summary;
  const usd = (n2) => formatUsd(n2, locale);
  const spent = (n2) => `${spend.estimated ? "\u2248" : ""}${usd(n2)}`;
  return /* @__PURE__ */ (0, import_jsx_runtime65.jsxs)("div", { className: "bf-spend", children: [
    /* @__PURE__ */ (0, import_jsx_runtime65.jsx)("div", { className: "bf-spend__group", children: labels.spendHeading }),
    /* @__PURE__ */ (0, import_jsx_runtime65.jsxs)("div", { className: "bf-spend__row", children: [
      /* @__PURE__ */ (0, import_jsx_runtime65.jsx)("span", { className: "bf-spend__k", children: labels.platform }),
      /* @__PURE__ */ (0, import_jsx_runtime65.jsx)("span", { className: "bf-spend__v", children: spent(spend.platformUsd) })
    ] }),
    spend.yourKeyUsd > 0 && /* @__PURE__ */ (0, import_jsx_runtime65.jsxs)("div", { className: "bf-spend__row", title: labels.yourKeyHint, children: [
      /* @__PURE__ */ (0, import_jsx_runtime65.jsx)("span", { className: "bf-spend__k", children: labels.yourKey }),
      /* @__PURE__ */ (0, import_jsx_runtime65.jsx)("span", { className: "bf-spend__v", children: spent(spend.yourKeyUsd) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime65.jsxs)("div", { className: "bf-spend__meta", children: [
      fill(labels.tokens, { tokens: formatTokens(spend.totalTokens, locale) }),
      spend.unpricedTokens > 0 && ` \xB7 ${fill(labels.unpriced, { tokens: formatTokens(spend.unpricedTokens, locale) })}`
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime65.jsxs)("div", { className: "bf-spend__group", children: [
      labels.savedHeading,
      savedPct != null && savedPct > 0 && /* @__PURE__ */ (0, import_jsx_runtime65.jsx)("span", { className: "bf-spend__share", children: fill(labels.savedShare, { pct: formatPct(savedPct) }) })
    ] }),
    saved.bySource.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime65.jsx)("div", { className: "bf-spend__meta", children: labels.nothingSaved }),
    saved.bySource.map((row) => /* @__PURE__ */ (0, import_jsx_runtime65.jsxs)("div", { className: "bf-spend__row", title: labels.sourceHints[row.source], children: [
      /* @__PURE__ */ (0, import_jsx_runtime65.jsxs)("span", { className: "bf-spend__k", children: [
        labels.sources[row.source],
        row.events > 0 && /* @__PURE__ */ (0, import_jsx_runtime65.jsx)("span", { className: "bf-spend__count", children: fill(labels.events, { count: String(row.events) }) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime65.jsxs)("span", { className: `bf-spend__v${row.usd < 0 ? " bf-spend__v--cost" : " bf-spend__v--saved"}`, children: [
        row.estimated ? "\u2248" : "",
        usd(row.usd)
      ] })
    ] }, `${row.source}:${row.estimated ? "e" : "m"}`)),
    saved.bySource.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime65.jsxs)("div", { className: "bf-spend__meta", children: [
      saved.measuredUsd !== 0 && `${labels.measured} ${usd(saved.measuredUsd)}`,
      saved.measuredUsd !== 0 && saved.estimatedUsd !== 0 && " \xB7 ",
      saved.estimatedUsd !== 0 && `${labels.estimated} \u2248${usd(saved.estimatedUsd)}`
    ] })
  ] });
}

// src/spend/labels.ts
var DEFAULT_SPEND_LABELS = {
  spent: "{amount} spent",
  saved: "{amount} saved",
  savedApprox: "\u2248{amount} saved",
  tokens: "{tokens} tok",
  pillTitle: "What this conversation cost, and what memory saved",
  spendHeading: "Spent",
  platform: "Builderforce plan",
  yourKey: "Your key",
  yourKeyHint: "At the provider\u2019s list price",
  unpriced: "{tokens} tokens on unpriced models",
  savedHeading: "Saved by memory",
  savedShare: "{pct}% of the bill",
  estimated: "estimate",
  measured: "recorded",
  events: "{count}\xD7",
  nothingSaved: "Nothing saved yet",
  periodHeading: "AI spend \xB7 last {days} days",
  sources: {
    prompt_cache: "Prompt cache",
    memory_answer: "Answered from memory",
    evermind_answer: "Answered by Evermind",
    response_cache: "Repeated request",
    context_trim: "Context kept lean",
    recall_overhead: "Recall added",
    local_model: "On this machine",
    deterministic: "Answered by a workspace tool"
  },
  sourceHints: {
    prompt_cache: "The provider served part of the prompt from its cache at a tenth of the price",
    memory_answer: "A question asked before was answered from memory \u2014 no model call",
    evermind_answer: "The project\u2019s Evermind answered \u2014 no paid model call",
    response_cache: "An identical request was answered from the gateway cache \u2014 no model call",
    context_trim: "Compaction kept earlier turns out of each call",
    recall_overhead: "What recalled memories added to each prompt \u2014 the cost of recall",
    local_model: "A model on this machine served the call \u2014 what your paid route would have charged for the same tokens",
    deterministic: "A deterministic workspace action answered \u2014 no model call (estimated at a median turn)"
  }
};
function spendLabels(overrides) {
  if (!overrides) return DEFAULT_SPEND_LABELS;
  return {
    ...DEFAULT_SPEND_LABELS,
    ...overrides,
    sources: { ...DEFAULT_SPEND_LABELS.sources, ...overrides.sources },
    sourceHints: { ...DEFAULT_SPEND_LABELS.sourceHints, ...overrides.sourceHints }
  };
}
function spendLabelsFrom(lookup) {
  const d = DEFAULT_SPEND_LABELS;
  return {
    ...stringsFrom(d, lookup),
    sources: stringsFrom(d.sources, lookup, "sources."),
    sourceHints: stringsFrom(d.sourceHints, lookup, "sourceHints.")
  };
}

// src/spend/SpendPill.tsx
var import_jsx_runtime66 = require("react/jsx-runtime");
function hasSpendToShow(summary) {
  if (!summary) return false;
  const { spend, saved } = summary;
  return spend.totalTokens > 0 || spend.totalUsd > 0 || saved.bySource.length > 0;
}
function SpendPill({ summary, labels: overrides, locale }) {
  const labels = spendLabels(overrides);
  const { open, toggle, rootRef } = usePopover();
  if (!hasSpendToShow(summary)) return null;
  const { spend, saved } = summary;
  const anyEstimate = saved.bySource.some((s) => s.estimated);
  const savedText = saved.netUsd > 0 ? fill(anyEstimate ? labels.savedApprox : labels.saved, { amount: formatUsd(saved.netUsd, locale) }) : null;
  return /* @__PURE__ */ (0, import_jsx_runtime66.jsxs)("span", { ref: rootRef, className: "bf-spend-pill-wrap", children: [
    /* @__PURE__ */ (0, import_jsx_runtime66.jsxs)(
      "button",
      {
        type: "button",
        className: `bf-spend-pill${open ? " is-open" : ""}`,
        title: labels.pillTitle,
        "aria-label": labels.pillTitle,
        "aria-expanded": open,
        onClick: toggle,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime66.jsxs)("span", { className: "bf-spend-pill__spent", children: [
            spend.estimated ? "\u2248" : "",
            formatUsd(spend.totalUsd, locale)
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime66.jsx)("span", { className: "bf-spend-pill__sep", "aria-hidden": true, children: "\xB7" }),
          /* @__PURE__ */ (0, import_jsx_runtime66.jsx)("span", { className: "bf-spend-pill__tok", children: fill(labels.tokens, { tokens: formatTokens(spend.totalTokens, locale) }) }),
          savedText && /* @__PURE__ */ (0, import_jsx_runtime66.jsxs)(import_jsx_runtime66.Fragment, { children: [
            /* @__PURE__ */ (0, import_jsx_runtime66.jsx)("span", { className: "bf-spend-pill__sep", "aria-hidden": true, children: "\xB7" }),
            /* @__PURE__ */ (0, import_jsx_runtime66.jsx)("span", { className: "bf-spend-pill__saved", children: savedText })
          ] })
        ]
      }
    ),
    open && /* @__PURE__ */ (0, import_jsx_runtime66.jsx)("div", { className: "bf-spend-pill__pop", role: "dialog", "aria-label": labels.pillTitle, children: /* @__PURE__ */ (0, import_jsx_runtime66.jsx)(SpendBreakdown, { summary, labels, locale }) })
  ] });
}

// src/chatTickets/LinkForm.tsx
var import_react50 = require("react");

// src/chatTickets/types.ts
var TICKET_KINDS = ["task", "epic", "gap", "objective", "initiative", "portfolio", "roadmap", "spec", "retro", "poker"];
var RUNNABLE_KINDS = ["task", "epic", "gap"];
var DEFAULT_CHAT_TICKETS_LABELS = {
  none: "No tickets linked yet.",
  spawned: "spawned here",
  run: "Run agent on ticket",
  open: "Open",
  lineage: "Chat lineage",
  unlink: "Unlink",
  pickAgent: "Run as agent\u2026",
  lineageTitle: "Chats for this ticket",
  lineageEmpty: "No other chats reference this ticket.",
  merged: "merged",
  runNoAgent: "No agent could run this ticket \u2014 assign one first.",
  runFailed: "Could not start the run.",
  link: "Link ticket",
  agents: "Agents",
  /** The info pill — opens the drawer with the host's sync/details line(s). */
  info: "Info",
  merge: "Merge",
  questions: "Questions",
  noQuestions: "No pending questions.",
  answerPlaceholder: "Type your answer\u2026",
  submitAnswer: "Answer",
  answering: "Sending\u2026",
  linkFailed: "Could not link \u2014 check the ticket exists.",
  kindLabel: "Ticket type",
  pickTicket: "Choose a ticket\u2026",
  searchTicket: "Search tickets\u2026",
  searching: "Searching\u2026",
  noMatches: "No matching tickets.",
  refine: "Showing the top matches \u2014 type to narrow.",
  linkTypeLabel: "Link type",
  linkTypeLinked: "Linked",
  linkTypeCreated: "Created from chat",
  linkAction: "Link",
  noAgents: "No agents in this chat yet.",
  removeAgent: "Remove",
  inviteAgent: "Invite an agent\u2026",
  subagentOf: "sub-agent of {owner}",
  agentsHint: "Type @ in the message box to tag an invited agent \u2014 it replies in the chat and can act on the team's work \u2014 or run it on a linked task/epic above.",
  people: "People",
  noPeople: "No people invited yet.",
  invitePerson: "Invite by email\u2026",
  invitePersonHint: "Invite a teammate to view and collaborate on this chat.",
  removePerson: "Remove",
  inviteSent: "Invitation sent.",
  invitePending: "Invite sent \u2014 they will join when they sign in.",
  visibilityShared: "Shared",
  visibilityLocked: "Locked",
  lockHint: "Shared chats are visible to the whole team; lock to keep this chat to its members only.",
  mergeHint: "Merge other chats into this one. Their messages, tickets and agents move here; the sources are archived.",
  mergeNoOthers: "No other chats to merge.",
  showTickets: "Show linked tickets",
  hideTickets: "Hide linked tickets",
  originalRequest: "Original request",
  originalRequestText: (text) => `Original request: ${text}`,
  sortLabel: "Sort tickets",
  sortOpen: "Incomplete first",
  sortDone: "Complete first",
  sortTitle: "Title",
  sortLinked: "Linked order",
  hideDone: "Hide done",
  allDone: "All linked tickets are done.",
  kind: { task: "Task", epic: "Epic", gap: "Gap", objective: "Objective", initiative: "Initiative", portfolio: "Portfolio", roadmap: "Roadmap", spec: "Spec", retro: "Retrospective", poker: "Planning poker" },
  ringAria: (label, pct) => `${label}: ${pct}% done`,
  inParent: (parent) => `in ${parent}`,
  ticketCount: (n2) => `${n2} ticket${n2 === 1 ? "" : "s"}`,
  overallAria: (pct) => `Overall progress: ${pct}% done`,
  runStarted: (agent) => `Started ${agent} on the ticket.`,
  mergeAction: (n2) => `Merge ${n2} here`,
  mergedN: (n2) => `Merged ${n2} chat(s).`
};

// src/chatTickets/LinkForm.tsx
var import_jsx_runtime67 = require("react/jsx-runtime");
var SEARCH_LIMIT = 40;
function LinkForm({ search, projectId, existing, labels, onLink }) {
  const [kind, setKind] = (0, import_react50.useState)("task");
  const [ref, setRef] = (0, import_react50.useState)("");
  const [query, setQuery] = (0, import_react50.useState)("");
  const [linkType, setLinkType] = (0, import_react50.useState)("linked");
  const [busy, setBusy] = (0, import_react50.useState)(false);
  const [results, setResults] = (0, import_react50.useState)([]);
  const [loading, setLoading] = (0, import_react50.useState)(false);
  (0, import_react50.useEffect)(() => {
    let live = true;
    setLoading(true);
    const h = setTimeout(() => {
      search(kind, query, projectId).then((r) => {
        if (live) setResults(r);
      }).catch(() => {
        if (live) setResults([]);
      }).finally(() => {
        if (live) setLoading(false);
      });
    }, 250);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [search, kind, query, projectId]);
  const shown = (0, import_react50.useMemo)(
    () => results.filter((o) => !existing.some((e) => e.kind === kind && e.ref === o.ref)),
    [results, existing, kind]
  );
  const atCap = results.length >= SEARCH_LIMIT;
  (0, import_react50.useEffect)(() => {
    if (ref && !shown.some((o) => o.ref === ref)) setRef("");
  }, [shown, ref]);
  const submit = async () => {
    if (!ref) return;
    setBusy(true);
    try {
      await onLink(kind, ref, linkType);
      setRef("");
      setQuery("");
    } finally {
      setBusy(false);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime67.jsxs)("div", { style: S.section, children: [
    /* @__PURE__ */ (0, import_jsx_runtime67.jsx)("select", { "aria-label": labels.kindLabel, value: kind, onChange: (e) => {
      setKind(e.target.value);
      setRef("");
      setQuery("");
    }, style: S.select, children: TICKET_KINDS.map((k) => /* @__PURE__ */ (0, import_jsx_runtime67.jsx)("option", { style: S.option, value: k, children: labels.kind[k] }, k)) }),
    /* @__PURE__ */ (0, import_jsx_runtime67.jsx)(
      "input",
      {
        type: "search",
        "aria-label": labels.searchTicket,
        placeholder: labels.searchTicket,
        value: query,
        onChange: (e) => setQuery(e.target.value),
        style: { ...S.select, minWidth: 150 }
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime67.jsxs)("select", { "aria-label": labels.pickTicket, value: ref, onChange: (e) => setRef(e.target.value), style: { ...S.select, minWidth: 200 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime67.jsx)("option", { style: S.option, value: "", children: labels.pickTicket }),
      shown.map((o) => /* @__PURE__ */ (0, import_jsx_runtime67.jsx)("option", { style: S.option, value: o.ref, children: o.label }, o.ref))
    ] }),
    loading ? /* @__PURE__ */ (0, import_jsx_runtime67.jsx)("span", { style: S.muted, children: labels.searching }) : shown.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime67.jsx)("span", { style: S.muted, children: labels.noMatches }) : atCap ? /* @__PURE__ */ (0, import_jsx_runtime67.jsx)("span", { style: S.muted, children: labels.refine }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime67.jsxs)("select", { "aria-label": labels.linkTypeLabel, value: linkType, onChange: (e) => setLinkType(e.target.value), style: S.select, children: [
      /* @__PURE__ */ (0, import_jsx_runtime67.jsx)("option", { style: S.option, value: "linked", children: labels.linkTypeLinked }),
      /* @__PURE__ */ (0, import_jsx_runtime67.jsx)("option", { style: S.option, value: "created", children: labels.linkTypeCreated })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime67.jsx)("button", { type: "button", onClick: () => void submit(), disabled: busy || !ref, style: S.pill(true), children: busy ? "\u2026" : labels.linkAction })
  ] });
}

// src/chatTickets/MergeSection.tsx
var import_react51 = require("react");

// src/chatTickets/chatSwitcherLabel.ts
function chatSwitcherLabel(input) {
  const title = input.title.trim() || `Chat ${input.id}`;
  const glyph = input.runGlyph ?? "";
  const count2 = input.ticketCount ?? 0;
  const pct = displayChatProgressPct(input.ticketProgressPct);
  if (count2 <= 0 || pct == null) return `${glyph}${title}`;
  return `${glyph}${count2} tickets \xB7 ${pct}% \xB7 ${title}`;
}

// src/chatTickets/MergeSection.tsx
var import_jsx_runtime68 = require("react/jsx-runtime");
function MergeSection({ chatId, chatList, labels, onMerge, busy }) {
  const [selected, setSelected] = (0, import_react51.useState)([]);
  const candidates = chatList.filter((c) => c.id !== chatId);
  const toggle = (id) => setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id]);
  return /* @__PURE__ */ (0, import_jsx_runtime68.jsxs)("div", { style: { ...S.section, flexDirection: "column", alignItems: "stretch" }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime68.jsx)("span", { style: { fontSize: 12, color: V.text2 }, children: labels.mergeHint }),
    /* @__PURE__ */ (0, import_jsx_runtime68.jsx)("div", { style: { maxHeight: 160, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }, children: candidates.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime68.jsx)("span", { style: S.muted, children: labels.mergeNoOthers }) : candidates.map((c) => /* @__PURE__ */ (0, import_jsx_runtime68.jsxs)("label", { style: { display: "flex", alignItems: "center", gap: 8, fontSize: 12, padding: "3px 4px", cursor: "pointer" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime68.jsx)("input", { type: "checkbox", checked: selected.includes(c.id), onChange: () => toggle(c.id) }),
      /* @__PURE__ */ (0, import_jsx_runtime68.jsx)("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: chatSwitcherLabel({ title: c.title, id: c.id, ticketCount: c.ticketCount, ticketProgressPct: c.ticketProgressPct }) })
    ] }, c.id)) }),
    /* @__PURE__ */ (0, import_jsx_runtime68.jsx)("button", { type: "button", onClick: () => {
      if (selected.length) void onMerge(selected).then(() => setSelected([]));
    }, disabled: busy || selected.length === 0, style: S.pill(true), children: busy ? "\u2026" : labels.mergeAction(selected.length) })
  ] });
}

// src/chatTickets/OriginalRequest.tsx
var import_jsx_runtime69 = require("react/jsx-runtime");
function OriginalRequest({ text, labels }) {
  if (!text?.trim()) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime69.jsxs)("div", { style: S.originalRequest, children: [
    /* @__PURE__ */ (0, import_jsx_runtime69.jsx)("span", { style: S.originalRequestLabel, children: labels.originalRequest }),
    /* @__PURE__ */ (0, import_jsx_runtime69.jsx)("span", { style: S.originalRequestText, title: labels.originalRequestText(text), children: text })
  ] });
}

// src/chatTickets/QuestionsSection.tsx
var import_react52 = require("react");
var import_jsx_runtime70 = require("react/jsx-runtime");
function QuestionsSection({ questions, labels, onAnswer }) {
  const [answers, setAnswers] = (0, import_react52.useState)({});
  const [sending, setSending] = (0, import_react52.useState)(null);
  return /* @__PURE__ */ (0, import_jsx_runtime70.jsx)("div", { style: S.drawer, children: questions.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime70.jsx)("span", { style: S.muted, children: labels.noQuestions }) : questions.map((q, index) => {
    const value = answers[q.id] ?? "";
    return /* @__PURE__ */ (0, import_jsx_runtime70.jsxs)("div", { style: { padding: "10px 0", borderBottom: index < questions.length - 1 ? `1px solid ${V.border}` : void 0 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime70.jsx)("div", { style: { color: V.text, fontSize: 13, lineHeight: 1.45, whiteSpace: "pre-wrap", marginBottom: 8 }, children: q.description }),
      /* @__PURE__ */ (0, import_jsx_runtime70.jsxs)("div", { style: { display: "flex", gap: 8, alignItems: "flex-start" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime70.jsx)(
          "textarea",
          {
            value,
            onChange: (e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value })),
            placeholder: labels.answerPlaceholder,
            rows: 2,
            disabled: sending === q.id,
            style: { ...S.select, flex: 1, resize: "vertical", minHeight: 54, fontFamily: "inherit" }
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime70.jsx)("button", { type: "button", disabled: !value.trim() || sending === q.id, style: S.pill(true), onClick: () => {
          setSending(q.id);
          void onAnswer(q.id, value.trim()).finally(() => setSending(null));
        }, children: sending === q.id ? labels.answering : labels.submitAnswer })
      ] })
    ] }, q.id);
  }) });
}

// src/chatTickets/sortChatTickets.ts
var CHAT_TICKET_SORTS = ["open", "done", "title", "linked"];
function isChatTicketComplete(progressPct) {
  return progressPct === 100;
}
function parseChatTicketSort(value) {
  return CHAT_TICKET_SORTS.includes(value) ? value : "open";
}
function sortChatTickets(tickets, sort) {
  if (sort === "linked" || tickets.length < 2) return tickets.slice();
  const copy = tickets.slice();
  copy.sort((a, b) => {
    if (sort === "title") return a.label.localeCompare(b.label);
    const aDone = isChatTicketComplete(a.progressPct) ? 1 : 0;
    const bDone = isChatTicketComplete(b.progressPct) ? 1 : 0;
    if (sort === "open") {
      if (aDone !== bDone) return aDone - bDone;
      if (a.progressPct !== b.progressPct) return a.progressPct - b.progressPct;
      return a.label.localeCompare(b.label);
    }
    if (aDone !== bDone) return bDone - aDone;
    if (a.progressPct !== b.progressPct) return b.progressPct - a.progressPct;
    return a.label.localeCompare(b.label);
  });
  return copy;
}

// src/chatTickets/useChatTicketSort.ts
var import_react53 = require("react");
var SORT_KEY = "bf.chatTickets.sort";
function readSort() {
  try {
    const stored = typeof localStorage === "undefined" ? null : localStorage.getItem(SORT_KEY);
    return stored ? parseChatTicketSort(stored) : "open";
  } catch {
    return "open";
  }
}
function writeSort(sort) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(SORT_KEY, sort);
  } catch {
  }
}
function useChatTicketSort() {
  const [sort, setSort] = (0, import_react53.useState)(readSort);
  const choose = (0, import_react53.useCallback)((next) => {
    setSort(next);
    writeSort(next);
  }, []);
  return [sort, choose];
}

// src/chatTickets/useHideDoneTickets.ts
var import_react54 = require("react");
var HIDE_DONE_KEY = "bf.chatTickets.hideDone";
function readHideDone() {
  try {
    const stored = typeof localStorage === "undefined" ? null : localStorage.getItem(HIDE_DONE_KEY);
    return stored === null ? true : stored === "1";
  } catch {
    return true;
  }
}
function writeHideDone(hide) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(HIDE_DONE_KEY, hide ? "1" : "0");
  } catch {
  }
}
function useHideDoneTickets() {
  const [hideDone, setHideDone] = (0, import_react54.useState)(readHideDone);
  const choose = (0, import_react54.useCallback)((next) => {
    setHideDone(next);
    writeHideDone(next);
  }, []);
  return [hideDone, choose];
}

// src/chatTickets/ChatTicketsPanel.tsx
var import_jsx_runtime71 = require("react/jsx-runtime");
var RUNNABLE = new Set(RUNNABLE_KINDS);
var COLLAPSE_THRESHOLD = 8;
var NO_SUBAGENTS = [];
function ChatTicketsPanelInner({ chatId, projectId, chatList, adapter, labels, onChanged, refreshSignal, visibility, onSetVisibility, onOpenTicket, extensions, subagents = NO_SUBAGENTS, spend, spendLabels: spendLabels2, locale, originalRequest, railHeader, ticketBadge, liveTickets, platformSections = true }) {
  const [tickets, setTickets] = (0, import_react55.useState)([]);
  const [agents, setAgents] = (0, import_react55.useState)([]);
  const [members, setMembers] = (0, import_react55.useState)([]);
  const [pool, setPool] = (0, import_react55.useState)([]);
  const [questions, setQuestions] = (0, import_react55.useState)([]);
  const [panel, setPanel] = (0, import_react55.useState)(null);
  const togglePanel = (key) => setPanel((open) => open === key ? null : key);
  const openExtension = extensions?.find((ext) => ext.key === panel) ?? null;
  (0, import_react55.useEffect)(() => {
    if (panel && !isBuiltinPanel(panel) && !extensions?.some((ext) => ext.key === panel)) setPanel(null);
  }, [panel, extensions]);
  const [lineageKey, setLineageKey] = (0, import_react55.useState)(null);
  const [lineage, setLineage] = (0, import_react55.useState)([]);
  const [runKey, setRunKey] = (0, import_react55.useState)(null);
  const [msg, setMsg] = (0, import_react55.useState)(null);
  const [busy, setBusy] = (0, import_react55.useState)(false);
  const [collapsed, setCollapsed] = (0, import_react55.useState)(null);
  const userCollapsed = (0, import_react55.useRef)(false);
  const [sort, setSort] = useChatTicketSort();
  const [hideDone, setHideDone] = useHideDoneTickets();
  const syncChatProgress = useChatProgressSync(chatId, chatList, onChanged);
  const showTickets = (0, import_react55.useCallback)((tk) => {
    setTickets(tk);
    syncChatProgress(tk);
    if (!userCollapsed.current) setCollapsed(tk.length > COLLAPSE_THRESHOLD);
  }, [syncChatProgress]);
  const load = (0, import_react55.useCallback)(async () => {
    const none = () => Promise.resolve([]);
    const [tk, ag, mem, qs] = await Promise.all([
      adapter.listTickets(chatId).catch(() => []),
      platformSections ? adapter.listAgents(chatId).catch(() => []) : none(),
      platformSections ? adapter.listMembers(chatId).catch(() => []) : none(),
      platformSections ? adapter.listQuestions(chatId).catch(() => []) : none()
    ]);
    showTickets(tk);
    setAgents(ag);
    setMembers(mem);
    setQuestions(qs);
  }, [adapter, chatId, platformSections, showTickets]);
  (0, import_react55.useEffect)(() => {
    void load();
  }, [load, refreshSignal]);
  (0, import_react55.useEffect)(() => {
    if (liveTickets) showTickets([...liveTickets]);
  }, [liveTickets, showTickets]);
  (0, import_react55.useEffect)(() => {
    if (platformSections) adapter.loadAgentPool().then(setPool).catch(() => setPool([]));
  }, [adapter, platformSections]);
  const flash = (m) => {
    setMsg(m);
    if (typeof window !== "undefined") window.setTimeout(() => setMsg(null), 3500);
  };
  const poolName = (0, import_react55.useCallback)((ref) => pool.find((p) => p.ref === ref)?.name ?? ref, [pool]);
  const parentLink = (0, import_react55.useCallback)((tk) => tk.parent ? tickets.find((t) => t.kind === tk.parent.kind && t.ref === tk.parent.ref) : void 0, [tickets]);
  const unlink = async (tk) => {
    setBusy(true);
    try {
      await adapter.unlinkTicket(chatId, tk.kind, tk.ref);
      await load();
    } finally {
      setBusy(false);
    }
  };
  const openLineage = async (tk) => {
    const key = `${tk.kind}:${tk.ref}`;
    if (lineageKey === key) {
      setLineageKey(null);
      return;
    }
    setLineageKey(key);
    setLineage(await adapter.listTicketChats(tk.kind, tk.ref).catch(() => []));
  };
  const runGate = resolveRunGate(adapter);
  const runTicket = async (tk, agentRef) => {
    setBusy(true);
    try {
      const res = await adapter.runTicket(tk.kind, tk.ref, agentRef, chatId);
      flash(res.started ? labels.runStarted(res.agentName || poolName(agentRef)) : labels.runNoAgent);
      setRunKey(null);
      await load();
    } catch (e) {
      flash(e instanceof Error ? e.message : labels.runFailed);
    } finally {
      setBusy(false);
    }
  };
  const agg = (0, import_react55.useMemo)(() => rollupChatTicketHealth(tickets), [tickets]);
  const displayedTickets = (0, import_react55.useMemo)(
    () => sortChatTickets(tickets, sort).filter((t) => !hideDone || !isChatTicketComplete(t.progressPct)),
    [tickets, sort, hideDone]
  );
  const isCollapsed = tickets.length > 0 && (collapsed ?? tickets.length > COLLAPSE_THRESHOLD);
  const toggleCollapsed = () => {
    userCollapsed.current = true;
    setCollapsed(!isCollapsed);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)("div", { style: S.root, children: [
    /* @__PURE__ */ (0, import_jsx_runtime71.jsx)(OriginalRequest, { text: originalRequest, labels }),
    tickets.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)("div", { style: S.headerRow, children: [
      /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)(
        "button",
        {
          type: "button",
          onClick: toggleCollapsed,
          "aria-expanded": !isCollapsed,
          title: isCollapsed ? labels.showTickets : labels.hideTickets,
          style: S.ticketsHeader,
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("span", { "aria-hidden": true, style: { ...S.caret, transform: isCollapsed ? "rotate(0deg)" : "rotate(90deg)" }, children: "\u25B8" }),
            /* @__PURE__ */ (0, import_jsx_runtime71.jsx)(HealthRing, { percent: agg.pct, size: 22, muted: false, ariaLabel: labels.overallAria(agg.pct) }),
            /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("span", { style: S.ticketsCount, children: labels.ticketCount(tickets.length) }),
            /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)("span", { style: S.ticketsAgg, children: [
              agg.pct,
              "%",
              agg.total > 0 ? ` \xB7 ${agg.done}/${agg.total}` : ""
            ] })
          ]
        }
      ),
      tickets.length > 1 && /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)(
        "select",
        {
          "aria-label": labels.sortLabel,
          value: sort,
          onChange: (e) => setSort(parseChatTicketSort(e.target.value)),
          style: S.sortSelect,
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("option", { value: "open", style: S.option, children: labels.sortOpen }),
            /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("option", { value: "done", style: S.option, children: labels.sortDone }),
            /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("option", { value: "title", style: S.option, children: labels.sortTitle }),
            /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("option", { value: "linked", style: S.option, children: labels.sortLinked })
          ]
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)("label", { style: S.hideDoneLabel, title: labels.hideDone, children: [
        /* @__PURE__ */ (0, import_jsx_runtime71.jsx)(
          "input",
          {
            type: "checkbox",
            checked: hideDone,
            onChange: (e) => setHideDone(e.target.checked)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("span", { children: labels.hideDone })
      ] })
    ] }),
    !isCollapsed && /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("div", { style: S.ticketGrid, children: tickets.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("span", { style: S.muted, children: labels.none }) : displayedTickets.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("span", { style: S.muted, children: labels.allDone }) : displayedTickets.map((tk) => {
      const key = `${tk.kind}:${tk.ref}`;
      return /* @__PURE__ */ (0, import_jsx_runtime71.jsx)(
        TicketChip,
        {
          tk,
          labels,
          parentTk: parentLink(tk),
          onOpenTicket,
          badge: ticketBadge?.(tk),
          runnable: platformSections && RUNNABLE.has(tk.kind),
          runGate,
          lineage: platformSections,
          runOpen: runKey === key,
          onToggleRun: () => setRunKey(runKey === key ? null : key),
          onRun: (agentRef) => void runTicket(tk, agentRef),
          onLineage: () => void openLineage(tk),
          onUnlink: () => void unlink(tk),
          busy,
          agents,
          pool,
          poolName
        },
        tk.linkId
      );
    }) }),
    lineageKey && /* @__PURE__ */ (0, import_jsx_runtime71.jsx)(LineageDrawer, { lineage, chatId, labels }),
    /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)("div", { style: S.actionRow, children: [
      /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)("button", { type: "button", onClick: () => togglePanel("link"), style: S.pill(panel === "link"), children: [
        "\uFF0B ",
        labels.link
      ] }),
      platformSections && /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)(import_jsx_runtime71.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)("button", { type: "button", onClick: () => togglePanel("agents"), style: S.pill(panel === "agents"), children: [
          "\u{1F465} ",
          labels.agents,
          agents.length + subagents.length + members.length ? ` (${agents.length + subagents.length + members.length})` : ""
        ] }),
        railHeader && /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)("button", { type: "button", onClick: () => togglePanel("info"), style: S.pill(panel === "info"), children: [
          "\u2139 ",
          labels.info
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)("button", { type: "button", onClick: () => togglePanel("merge"), style: S.pill(panel === "merge"), children: [
          "\u29C9 ",
          labels.merge
        ] })
      ] }),
      questions.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)("button", { type: "button", onClick: () => togglePanel("questions"), style: S.pill(panel === "questions"), children: [
        "\u2753 ",
        labels.questions,
        " (",
        questions.length,
        ")"
      ] }),
      extensions?.map((ext) => /* @__PURE__ */ (0, import_jsx_runtime71.jsxs)(
        "button",
        {
          type: "button",
          title: ext.title ?? ext.label,
          "aria-label": ext.title ?? ext.label,
          "aria-expanded": panel === ext.key,
          onClick: () => togglePanel(ext.key),
          style: S.pill(panel === ext.key),
          children: [
            ext.icon ? /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("span", { "aria-hidden": true, style: { display: "inline-flex", verticalAlign: "-2px", marginRight: 4 }, children: ext.icon }) : null,
            ext.label,
            ext.count ? ` (${ext.count})` : ""
          ]
        },
        ext.key
      )),
      msg && /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("span", { style: { fontSize: 12, color: V.accent, alignSelf: "center" }, children: msg }),
      /* @__PURE__ */ (0, import_jsx_runtime71.jsx)(SpendPill, { summary: spend, labels: spendLabels2, locale })
    ] }),
    openExtension && /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("div", { style: S.drawer, children: openExtension.render() }),
    panel === "link" && /* @__PURE__ */ (0, import_jsx_runtime71.jsx)(LinkForm, { search: adapter.searchTickets, projectId, existing: tickets, labels, onLink: async (kind, ref, linkType) => {
      try {
        await adapter.linkTicket(chatId, { kind, ref, linkType });
        await load();
      } catch (e) {
        flash(e instanceof Error ? e.message : labels.linkFailed);
      }
    } }),
    panel === "agents" && /* @__PURE__ */ (0, import_jsx_runtime71.jsx)(
      AgentsSection,
      {
        agents,
        subagents,
        pool,
        members,
        labels,
        visibility,
        onSetVisibility,
        onInviteAgent: async (ref, kind) => {
          setBusy(true);
          try {
            await adapter.inviteAgent(chatId, { agentRef: ref, agentKind: kind });
            await load();
            onChanged?.();
          } finally {
            setBusy(false);
          }
        },
        onRemoveAgent: async (id) => {
          setBusy(true);
          try {
            await adapter.removeAgent(chatId, id);
            await load();
            onChanged?.();
          } finally {
            setBusy(false);
          }
        },
        onInviteMember: async (email) => {
          setBusy(true);
          try {
            const r = await adapter.inviteMember(chatId, email);
            flash(r.status === "pending" ? labels.invitePending : labels.inviteSent);
            await load();
            onChanged?.();
          } catch (e) {
            flash(e instanceof Error ? e.message : labels.linkFailed);
          } finally {
            setBusy(false);
          }
        },
        onRemoveMember: async (id) => {
          setBusy(true);
          try {
            await adapter.removeMember(chatId, id);
            await load();
            onChanged?.();
          } finally {
            setBusy(false);
          }
        },
        busy
      }
    ),
    panel === "info" && railHeader && /* @__PURE__ */ (0, import_jsx_runtime71.jsx)("div", { style: { ...S.drawer, color: V.danger }, children: railHeader }),
    panel === "merge" && /* @__PURE__ */ (0, import_jsx_runtime71.jsx)(
      MergeSection,
      {
        chatId,
        chatList,
        labels,
        onMerge: async (ids) => {
          setBusy(true);
          try {
            await adapter.consolidate(chatId, ids);
            flash(labels.mergedN(ids.length));
            await load();
            onChanged?.();
          } finally {
            setBusy(false);
          }
        },
        busy
      }
    ),
    panel === "questions" && /* @__PURE__ */ (0, import_jsx_runtime71.jsx)(
      QuestionsSection,
      {
        questions,
        labels,
        onAnswer: async (id, answer) => {
          await adapter.answerQuestion(id, answer);
          await load();
          onChanged?.();
        }
      }
    )
  ] });
}
var BUILTIN_PANELS = /* @__PURE__ */ new Set(["link", "agents", "info", "merge", "questions"]);
function isBuiltinPanel(key) {
  return BUILTIN_PANELS.has(key);
}
var ChatTicketsPanel = (0, import_react55.memo)(ChatTicketsPanelInner);

// src/chatTickets/localRail/components.tsx
var import_jsx_runtime72 = require("react/jsx-runtime");
var STATUS_COLOR2 = {
  pending: V.muted,
  syncing: V.accent,
  synced: V.success,
  conflict: V.warning,
  "dead-letter": V.danger
};
var badge = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  fontSize: 10,
  lineHeight: 1.3,
  color: V.text2,
  padding: "1px 6px",
  borderRadius: 999,
  border: `1px solid ${V.border}`,
  maxWidth: "100%",
  minWidth: 0
};
var line = { fontSize: 11, color: "currentColor", overflowWrap: "anywhere", minWidth: 0 };
var summaryRow = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  columnGap: 10,
  rowGap: 2,
  minWidth: 0,
  fontSize: 11,
  color: "currentColor",
  padding: "2px 0"
};
function statusWord(status, labels) {
  switch (status) {
    case "synced":
      return labels.syncStatusSynced;
    case "syncing":
      return labels.syncStatusSyncing;
    case "conflict":
      return labels.syncStatusConflict;
    case "dead-letter":
      return labels.syncStatusDeadLetter;
    default:
      return labels.syncStatusPending;
  }
}
function SyncStatusBadge({ status, labels }) {
  const word = statusWord(status, labels);
  return /* @__PURE__ */ (0, import_jsx_runtime72.jsxs)("span", { style: badge, role: "status", "aria-label": fill(labels.syncStatusAria, { status: word }), title: word, children: [
    /* @__PURE__ */ (0, import_jsx_runtime72.jsx)("span", { "aria-hidden": true, style: { width: 6, height: 6, borderRadius: "50%", background: STATUS_COLOR2[status], flex: "0 0 auto" } }),
    /* @__PURE__ */ (0, import_jsx_runtime72.jsx)("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: word })
  ] });
}
function timeText(iso, locale) {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? iso : at.toLocaleString(locale);
}
function RailFreshnessLine({ freshness, labels, locale }) {
  const text = freshness.lastIngestedAt ? fill(labels.freshnessUpdated, { time: timeText(freshness.lastIngestedAt, locale) }) : freshness.source === "device" ? labels.freshnessDeviceOnly : labels.freshnessNever;
  return /* @__PURE__ */ (0, import_jsx_runtime72.jsx)("span", { style: line, children: text });
}
function railTicketLabel(label, kindName, ref, labels) {
  return label || fill(labels.untitledTicket, { kind: kindName, ref });
}
function sizeText(bytes, labels, locale) {
  const number = (n2) => n2.toLocaleString(locale, { maximumFractionDigits: 1 });
  if (bytes < 1024) return fill(labels.sizeBytes, { n: number(bytes) });
  if (bytes < 1024 * 1024) return fill(labels.sizeKilobytes, { n: number(bytes / 1024) });
  return fill(labels.sizeMegabytes, { n: number(bytes / (1024 * 1024)) });
}
function modeWord(mode, labels) {
  if (mode === "local-only") return labels.summaryModeLocalOnly;
  if (mode === "specific") return labels.summaryModeSpecific;
  return labels.summaryModeHybrid;
}
function RailSyncSummary({ summary, labels, locale }) {
  const when = (iso) => iso ? timeText(iso, locale) : labels.summaryNever;
  return /* @__PURE__ */ (0, import_jsx_runtime72.jsxs)("div", { style: summaryRow, role: "group", "aria-label": labels.summaryAria, children: [
    /* @__PURE__ */ (0, import_jsx_runtime72.jsx)("span", { children: fill(labels.summaryMode, { mode: modeWord(summary.mode, labels) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime72.jsx)("span", { children: summary.destination.kind === "bound" ? fill(labels.summaryDestination, { destination: summary.destination.label }) : labels.summaryNoAccount }),
    /* @__PURE__ */ (0, import_jsx_runtime72.jsx)("span", { children: fill(labels.summaryQueued, { n: summary.queued.items, size: sizeText(summary.queued.bytes, labels, locale) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime72.jsx)("span", { style: summary.conflicts > 0 ? { color: STATUS_COLOR2.conflict } : void 0, children: fill(labels.summaryConflicts, { n: summary.conflicts }) }),
    /* @__PURE__ */ (0, import_jsx_runtime72.jsx)("span", { style: summary.deadLetters > 0 ? { color: STATUS_COLOR2["dead-letter"] } : void 0, children: fill(labels.summaryDeadLetters, { n: summary.deadLetters }) }),
    /* @__PURE__ */ (0, import_jsx_runtime72.jsx)("span", { children: fill(labels.summaryLastPush, { time: when(summary.lastPushAt) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime72.jsx)("span", { children: fill(labels.summaryLastPull, { time: when(summary.lastPullAt) }) })
  ] });
}

// src/chatTickets/localRail/labels.ts
var DEFAULT_LOCAL_RAIL_LABELS = {
  syncStatusPending: "Not synced yet",
  syncStatusSyncing: "Syncing",
  syncStatusSynced: "Synced",
  syncStatusConflict: "Conflict",
  syncStatusDeadLetter: "Failed to sync",
  syncStatusAria: "Sync status: {status}",
  freshnessUpdated: "Updated {time}",
  freshnessNever: "Not read from the platform yet",
  freshnessDeviceOnly: "Only on this device",
  summaryAria: "Sync summary",
  summaryMode: "Mode: {mode}",
  summaryModeLocalOnly: "Local only",
  summaryModeHybrid: "Hybrid",
  summaryModeSpecific: "Specific",
  summaryDestination: "To {destination}",
  summaryNoAccount: "This device only",
  summaryQueued: "Queued: {n} ({size})",
  summaryConflicts: "Conflicts: {n}",
  summaryDeadLetters: "Failed: {n}",
  summaryLastPush: "Last push: {time}",
  summaryLastPull: "Last pull: {time}",
  summaryNever: "never",
  sizeBytes: "{n} B",
  sizeKilobytes: "{n} KB",
  sizeMegabytes: "{n} MB",
  untitledTicket: "{kind} {ref}"
};
function localRailLabelsFrom(lookup) {
  return stringsFrom(DEFAULT_LOCAL_RAIL_LABELS, lookup);
}
function localRailLabelsFromBundle(bundle, prefix = "ct.") {
  return localRailLabelsFrom(bundleLookup(bundle, (key) => `${prefix}${key}`));
}

// src/chatTickets/restAdapter.ts
var import_builderforce_brain_embedded32 = require("@seanhogg/builderforce-brain-embedded");
var emptyRunHistory = () => ({ linkedRunnableTickets: 0, runs: [], dispatchers: [], executors: [] });
var RUNNABLE2 = new Set(RUNNABLE_KINDS);
function chatQuestionsReader(req) {
  return async (links) => {
    const taskIds = new Set(links.filter((link) => RUNNABLE2.has(link.kind)).map((link) => Number(link.ref)));
    if (taskIds.size === 0) return [];
    const pending = await req("/api/approvals?status=pending").then((r) => r.approvals);
    return pending.filter((q) => (q.kind === "question" || q.kind === "feedback") && q.taskId != null && taskIds.has(q.taskId));
  };
}
function createChatTicketsRestAdapter(opts) {
  const { request: req } = opts;
  const questionsFor = chatQuestionsReader(req);
  let poolPromise = null;
  const fetchAgentPool = async () => {
    const [mine, purchased, registered] = await Promise.all([
      req("/api/workforce/agents/mine").catch(() => []),
      req("/api/workforce/agents/purchased").catch(() => []),
      req("/api/agent-registrations").then((r) => r.agents ?? []).catch(() => [])
    ]);
    const wfById = /* @__PURE__ */ new Map();
    for (const agent of [...mine, ...purchased]) wfById.set(String(agent.id), agent);
    const workforce = [...wfById.values()].map((a) => ({
      kind: "workforce",
      ref: String(a.id),
      name: a.name,
      meta: a.title || a.base_model || ""
    }));
    const agents = registered.filter((a) => a.status === "active").map((a) => ({ kind: "registered", ref: String(a.id), name: a.name, meta: a.framework }));
    return [...workforce, ...agents];
  };
  return {
    listTickets: (chatId) => (0, import_builderforce_brain_embedded32.readChatTicketLinks)(req, chatId),
    linkTicket: (chatId, input) => req(`/api/brain/chats/${chatId}/tickets`, { method: "POST", body: JSON.stringify(input) }).then(() => void 0),
    unlinkTicket: (chatId, kind, ref) => req(
      `/api/brain/chats/${chatId}/tickets?kind=${encodeURIComponent(kind)}&ref=${encodeURIComponent(ref)}`,
      { method: "DELETE" }
    ).then(() => void 0),
    listRuns: (chatId) => (0, import_builderforce_brain_embedded32.readChatRunHistory)(req, chatId).then((history) => history ?? emptyRunHistory()).catch(emptyRunHistory),
    listTicketChats: (kind, ref) => req(
      `/api/brain/tickets/${encodeURIComponent(kind)}/${encodeURIComponent(ref)}/chats`
    ).then((r) => r.chats.map((c) => ({
      chatId: c.chatId,
      title: c.title,
      linkType: c.linkType,
      isArchived: c.isArchived
    }))),
    consolidate: (targetChatId, sourceChatIds) => req("/api/brain/chats/consolidate", {
      method: "POST",
      body: JSON.stringify({ targetChatId, sourceChatIds })
    }).then(() => void 0),
    listAgents: (chatId) => req(`/api/brain/chats/${chatId}/agents`).then((r) => r.agents.map((a) => ({ id: a.id, agentRef: a.agentRef, role: a.role }))),
    inviteAgent: (chatId, input) => req(`/api/brain/chats/${chatId}/agents`, { method: "POST", body: JSON.stringify(input) }).then(() => void 0),
    removeAgent: (chatId, assignmentId) => req(`/api/brain/chats/${chatId}/agents/${assignmentId}`, { method: "DELETE" }).then(() => void 0),
    listMembers: (chatId) => req(
      `/api/brain/chats/${chatId}/members`
    ).then((r) => r.members),
    inviteMember: (chatId, email) => req(`/api/brain/chats/${chatId}/members`, {
      method: "POST",
      body: JSON.stringify({ email })
    }).then((r) => ({ status: r.status })),
    removeMember: (chatId, memberId) => req(`/api/brain/chats/${chatId}/members/${memberId}`, { method: "DELETE" }).then(() => void 0),
    loadAgentPool: () => {
      if (!poolPromise) poolPromise = fetchAgentPool().catch((error) => {
        poolPromise = null;
        throw error;
      });
      return poolPromise;
    },
    /** Server-side typeahead per tier (the shared LinkForm debounces). Replaces the
     *  old fan-out that fetched EVERY task/objective/initiative/portfolio/roadmap/spec. */
    searchTickets: async (kind, query, projectId) => {
      const qs = new URLSearchParams({ kind, q: query });
      if (projectId != null) qs.set("project_id", String(projectId));
      const r = await req(`/api/brain/tickets/search?${qs.toString()}`).catch(() => ({ results: [] }));
      return r.results ?? [];
    },
    ...opts.canRun ? { canRunTicket: opts.canRun } : {},
    /**
     * "Tag to execute" — three steps, in this order, and all three matter:
     *
     *  1. INVITE the agent into the chat. Without it the agent is not a
     *     participant, so its reply has nowhere to be attributed.
     *  2. ASSIGN it to the ticket, so the board shows who is working it.
     *  3. RUN, bound to THIS chat. Without `chatId` the run narrates nowhere and
     *     is unreachable from the conversation that asked for it — which is
     *     exactly what the VS Code copy of this adapter did.
     *
     * The capability probe is what DISABLES the affordance; the throw here is the
     * enforcement backstop, for a stale render or a role that changed between
     * paint and click.
     */
    runTicket: async (_kind, ref, agentRef, chatId) => {
      const gate = opts.canRun?.();
      if (gate && !gate.allowed) throw new Error(gate.reason ?? "Running a ticket is not permitted here.");
      const id = Number(ref);
      await req(`/api/brain/chats/${chatId}/agents`, {
        method: "POST",
        body: JSON.stringify({ agentRef })
      }).catch(() => void 0);
      await req(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify({ assignedAgentRef: agentRef }) });
      const res = await req(
        `/api/tasks/${id}/run-now`,
        { method: "POST", body: JSON.stringify({ chatId }) }
      );
      return { started: !!res.executionId, agentName: res.agentRef };
    },
    listQuestions: async (chatId) => questionsFor(await (0, import_builderforce_brain_embedded32.readChatTicketLinks)(req, chatId)),
    answerQuestion: (id, responseText) => req(`/api/approvals/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "answered", responseText })
    }).then(() => void 0)
  };
}

// src/chatTickets/useChatParticipants.ts
var import_react56 = require("react");
function useChatParticipants(adapter, chatId, refreshSignal = 0) {
  const [pool, setPool] = (0, import_react56.useState)([]);
  const [invited, setInvited] = (0, import_react56.useState)([]);
  const [members, setMembers] = (0, import_react56.useState)([]);
  (0, import_react56.useEffect)(() => {
    if (chatId == null) {
      setInvited([]);
      setMembers([]);
      return;
    }
    let ok = true;
    adapter.listAgents(chatId).then((a) => {
      if (ok) setInvited(a);
    }).catch(() => {
      if (ok) setInvited([]);
    });
    adapter.listMembers(chatId).then((m) => {
      if (ok) setMembers(m);
    }).catch(() => {
      if (ok) setMembers([]);
    });
    return () => {
      ok = false;
    };
  }, [adapter, chatId, refreshSignal]);
  const needsPool = invited.some((a) => !a.name);
  (0, import_react56.useEffect)(() => {
    if (!needsPool) return;
    let ok = true;
    adapter.loadAgentPool().then((p) => {
      if (ok) setPool(p);
    }).catch(() => {
      if (ok) setPool([]);
    });
    return () => {
      ok = false;
    };
  }, [adapter, needsPool]);
  return (0, import_react56.useMemo)(
    () => [
      // The NAME comes off the invited row, which the server resolves in one batched
      // query. The pool lookup behind it is the legacy path, kept only for a client
      // talking to an API that predates the named roster: an agent that has since left
      // the pool (unhired, archived) still has to render as something a human can read,
      // and a raw uuid in the recipient picker is how a chat's participants became
      // unreadable in the first place.
      ...invited.map((a) => ({
        kind: "agent",
        ref: a.agentRef,
        name: a.name || pool.find((p) => p.ref === a.agentRef)?.name || a.agentRef
      })),
      // Active human members are addressable too (kind='human', ref=user id).
      ...members.filter((m) => m.status === "active" && m.userId).map((m) => ({ kind: "human", ref: m.userId, name: m.name }))
    ],
    [invited, pool, members]
  );
}

// src/chatTickets/useChatActivitySignal.ts
var import_react57 = require("react");
var import_builderforce_brain_embedded33 = require("@seanhogg/builderforce-brain-embedded");
function useChatActivitySignal(messages) {
  return (0, import_react57.useMemo)(() => (0, import_builderforce_brain_embedded33.activityMessageCount)(messages), [messages]);
}

// src/mention/MentionAutocomplete.tsx
var import_react60 = require("react");
var import_builderforce_brain_embedded34 = require("@seanhogg/builderforce-brain-embedded");

// src/mention/useTriggerAutocomplete.tsx
var import_react59 = require("react");

// src/mention/TriggerPopup.tsx
var import_react58 = require("react");
var import_jsx_runtime73 = require("react/jsx-runtime");
function TriggerPopup(props) {
  const { listId, optionId, items, active, itemKey, renderItem, isDisabled, onHover, onPick, listLabel, heading, emptyLabel } = props;
  const activeId = items.length ? optionId(active) : null;
  (0, import_react58.useEffect)(() => {
    if (!activeId) return;
    document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);
  if (items.length === 0) {
    return /* @__PURE__ */ (0, import_jsx_runtime73.jsx)("div", { className: "bf-cmp-typeahead", children: /* @__PURE__ */ (0, import_jsx_runtime73.jsx)("div", { className: "bf-cmp-typeahead__empty", role: "status", "aria-live": "polite", children: emptyLabel }) });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime73.jsx)("div", { className: "bf-cmp-typeahead", children: /* @__PURE__ */ (0, import_jsx_runtime73.jsxs)("div", { className: "bf-cmp-typeahead__panel", children: [
    heading && /* @__PURE__ */ (0, import_jsx_runtime73.jsx)("div", { className: "bf-cmp-typeahead__heading", "aria-hidden": "true", children: heading }),
    /* @__PURE__ */ (0, import_jsx_runtime73.jsx)("ul", { id: listId, role: "listbox", "aria-label": listLabel, className: "bf-cmp-typeahead__list", children: items.map((item, i) => {
      const disabled = isDisabled?.(item) ?? false;
      return /* @__PURE__ */ (0, import_jsx_runtime73.jsx)(
        "li",
        {
          id: optionId(i),
          role: "option",
          "aria-selected": i === active,
          "aria-disabled": disabled || void 0,
          className: ["bf-cmp-typeahead__item", i === active ? "is-active" : "", disabled ? "is-disabled" : ""].filter(Boolean).join(" "),
          onMouseDown: (e) => {
            e.preventDefault();
            if (!disabled) onPick(item);
          },
          onMouseEnter: () => onHover(i),
          children: renderItem(item)
        },
        itemKey(item)
      );
    }) })
  ] }) });
}

// src/mention/useTriggerAutocomplete.tsx
var import_jsx_runtime74 = require("react/jsx-runtime");
var sameToken = (a, b) => a === b || !!a && !!b && a.query === b.query && a.start === b.start && a.end === b.end;
function useTriggerAutocomplete(opts) {
  const {
    textareaRef,
    value,
    setValue,
    enabled,
    detect,
    candidates,
    filter,
    itemKey,
    renderItem,
    isDisabled,
    edit,
    onPick,
    listLabel,
    heading,
    emptyLabel,
    openWithoutCandidates = false,
    disabledEnterEdit
  } = opts;
  const [token, setToken] = (0, import_react59.useState)(null);
  const [index, setIndex] = (0, import_react59.useState)(0);
  const baseId = (0, import_react59.useId)();
  const listId = `${baseId}-list`;
  const optionId = (0, import_react59.useCallback)((i) => `${baseId}-opt-${i}`, [baseId]);
  const lastPick = (0, import_react59.useRef)(null);
  const matches = (0, import_react59.useMemo)(
    () => token && enabled ? filter(candidates, token.query) : [],
    [token, enabled, filter, candidates]
  );
  const open = enabled && token != null && (candidates.length > 0 || openWithoutCandidates);
  const active = matches.length ? Math.min(index, matches.length - 1) : 0;
  const recompute = (0, import_react59.useCallback)(() => {
    const el = textareaRef.current;
    if (!el || !enabled) {
      setToken(null);
      return;
    }
    const caret = el.selectionStart ?? el.value.length;
    const pick2 = lastPick.current;
    if (pick2 && el.value === pick2.text && (pick2.settling || caret === pick2.caret)) {
      setToken(null);
      return;
    }
    lastPick.current = null;
    const next = detect(el.value, caret);
    setToken((prev) => sameToken(prev, next) ? prev : next);
    setIndex(0);
  }, [textareaRef, enabled, detect]);
  (0, import_react59.useEffect)(() => {
    recompute();
  }, [value, recompute]);
  const apply = (0, import_react59.useCallback)((next) => {
    const pick2 = { ...next, settling: true };
    lastPick.current = pick2;
    setValue(next.text);
    requestAnimationFrame(() => {
      const node = textareaRef.current;
      if (node) {
        node.focus();
        try {
          node.setSelectionRange(next.caret, next.caret);
        } catch {
        }
      }
      pick2.settling = false;
    });
  }, [setValue, textareaRef]);
  const tokenNow = (0, import_react59.useCallback)(() => {
    const el = textareaRef.current;
    return token ?? (el ? detect(el.value, el.selectionStart ?? 0) : null);
  }, [token, detect, textareaRef]);
  const choose = (0, import_react59.useCallback)((item) => {
    const tk = tokenNow();
    const next = tk ? edit(item, tk, value) : null;
    if (next) apply(next);
    setToken(null);
    onPick(item);
  }, [tokenNow, edit, value, apply, onPick]);
  const onKeyDown = (0, import_react59.useCallback)((e) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return false;
    if (!open) return false;
    if (e.key === "Escape") {
      e.preventDefault();
      setToken(null);
      return true;
    }
    if (matches.length === 0) return false;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setIndex((active + 1) % matches.length);
        return true;
      case "ArrowUp":
        e.preventDefault();
        setIndex((active - 1 + matches.length) % matches.length);
        return true;
      case "Enter":
      case "Tab": {
        if (e.key === "Enter" && e.shiftKey) return false;
        const item = matches[active];
        if (isDisabled?.(item)) {
          if (e.key === "Enter") {
            const tk = tokenNow();
            const next = tk && disabledEnterEdit ? disabledEnterEdit(item, tk, value) : null;
            if (next) {
              lastPick.current = { ...next, settling: true };
              setValue(next.text);
              setToken(null);
            }
          }
          return false;
        }
        e.preventDefault();
        choose(item);
        return true;
      }
      default:
        return false;
    }
  }, [open, matches, active, isDisabled, disabledEnterEdit, tokenNow, value, setValue, choose]);
  const popup = open ? /* @__PURE__ */ (0, import_jsx_runtime74.jsx)(
    TriggerPopup,
    {
      listId,
      optionId,
      items: matches,
      active,
      itemKey,
      renderItem,
      isDisabled,
      onHover: setIndex,
      onPick: choose,
      listLabel,
      heading,
      emptyLabel
    }
  ) : null;
  const inputAria = open && matches.length ? { "aria-controls": listId, "aria-activedescendant": optionId(active) } : {};
  return { onKeyDown, onSelect: recompute, popup, open, inputAria };
}

// src/mention/MentionAutocomplete.tsx
var import_jsx_runtime75 = require("react/jsx-runtime");
var DEFAULT_MENTION_LABELS = {
  title: "Direct to",
  agent: "Agent",
  human: "Person",
  noMatches: "No one to direct to"
};
var mentionFilter = (all, query) => (0, import_builderforce_brain_embedded34.filterMentionCandidates)(all, query);
var mentionKey = (r) => `${r.kind}:${r.ref}`;
function mentionPickEdit(_r, token, text) {
  let after = text.slice(token.end);
  if (after.startsWith(" ")) after = after.slice(1);
  return { text: text.slice(0, token.start) + after, caret: token.start };
}
function useMentionAutocomplete(opts) {
  const { textareaRef, value, setValue, participants, onPick, labels, disabled, detail } = opts;
  const renderItem = (0, import_react60.useCallback)((m) => {
    const sub = detail?.(m);
    return /* @__PURE__ */ (0, import_jsx_runtime75.jsxs)(import_jsx_runtime75.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime75.jsx)(Avatar, { name: m.name, kind: m.kind, size: 20 }),
      /* @__PURE__ */ (0, import_jsx_runtime75.jsxs)("span", { className: "bf-cmp-typeahead__col", children: [
        /* @__PURE__ */ (0, import_jsx_runtime75.jsx)("span", { className: "bf-cmp-typeahead__name", children: m.name }),
        sub && /* @__PURE__ */ (0, import_jsx_runtime75.jsx)("span", { className: "bf-cmp-typeahead__detail", children: sub })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime75.jsx)("span", { className: "bf-cmp-typeahead__tag", children: m.kind === "agent" ? labels?.agent ?? DEFAULT_MENTION_LABELS.agent : labels?.human ?? DEFAULT_MENTION_LABELS.human })
    ] });
  }, [detail, labels?.agent, labels?.human]);
  return useTriggerAutocomplete({
    textareaRef,
    value,
    setValue,
    enabled: !disabled,
    detect: import_builderforce_brain_embedded34.activeMentionToken,
    candidates: participants,
    filter: mentionFilter,
    itemKey: mentionKey,
    renderItem,
    edit: mentionPickEdit,
    onPick,
    listLabel: labels?.title ?? DEFAULT_MENTION_LABELS.title,
    heading: labels?.title,
    emptyLabel: labels?.noMatches ?? DEFAULT_MENTION_LABELS.noMatches
  });
}

// src/mention/TicketAutocomplete.tsx
var import_react61 = require("react");
var import_builderforce_brain_embedded35 = require("@seanhogg/builderforce-brain-embedded");
var import_jsx_runtime76 = require("react/jsx-runtime");
var DEFAULT_TICKET_TAG_LABELS = { title: "Tag ticket", status: "Status", noMatches: "No tickets found" };
var ticketRef = (t) => t.key ?? String(t.id);
var ticketFilter = (all, query) => (0, import_builderforce_brain_embedded35.filterTicketCandidates)(all, query);
function ticketPickEdit(t, token, text) {
  const after = text.slice(token.end);
  const tag2 = `#${ticketRef(t)}${/^\s/.test(after) ? "" : " "}`;
  return { text: text.slice(0, token.start) + tag2 + after, caret: token.start + tag2.length };
}
function useTicketAutocomplete(opts) {
  const { textareaRef, value, setValue, tickets, onPick, labels, disabled } = opts;
  const statusLabel = labels?.status ?? DEFAULT_TICKET_TAG_LABELS.status;
  const renderItem = (0, import_react61.useCallback)((t) => /* @__PURE__ */ (0, import_jsx_runtime76.jsxs)(import_jsx_runtime76.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime76.jsxs)("span", { className: "bf-cmp-typeahead__code", children: [
      "#",
      ticketRef(t)
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime76.jsx)("span", { className: "bf-cmp-typeahead__title", children: t.title }),
    t.status && /* @__PURE__ */ (0, import_jsx_runtime76.jsx)("span", { className: "bf-cmp-typeahead__tag", title: `${statusLabel}: ${t.status}`, children: t.status })
  ] }), [statusLabel]);
  return useTriggerAutocomplete({
    textareaRef,
    value,
    setValue,
    enabled: !disabled,
    detect: import_builderforce_brain_embedded35.activeTicketToken,
    candidates: tickets,
    filter: ticketFilter,
    itemKey: ticketRef,
    renderItem,
    edit: ticketPickEdit,
    onPick,
    listLabel: labels?.title ?? DEFAULT_TICKET_TAG_LABELS.title,
    heading: labels?.title,
    emptyLabel: labels?.noMatches ?? DEFAULT_TICKET_TAG_LABELS.noMatches
  });
}

// src/chatTickets/labelBundle.ts
function chatTicketsLabelsFrom(lookup) {
  const d = DEFAULT_CHAT_TICKETS_LABELS;
  const tpl = (key, fallback, vars) => (...args) => lookup(key, vars(...args)) || fallback(...args);
  return {
    ...stringsFrom(d, lookup),
    kind: stringsFrom(d.kind, lookup, "kind."),
    ringAria: tpl("ringAria", d.ringAria, (label, pct) => ({ label, pct })),
    inParent: tpl("inParent", d.inParent, (parent) => ({ parent })),
    ticketCount: (n2) => lookup(n2 === 1 ? "ticketCountOne" : "ticketCountMany", { n: n2 }) || d.ticketCount(n2),
    overallAria: tpl("overallAria", d.overallAria, (pct) => ({ pct })),
    // Parametric like the ones above, so it needs its own `tpl` — `stringsFrom` only
    // binds the static fields. `{text}` is the user's own prompt: the catalog renders it
    // into a localized wrapper and the host owns the word order around it.
    originalRequestText: tpl("originalRequestText", d.originalRequestText, (text) => ({ text })),
    runStarted: tpl("runStarted", d.runStarted, (agent) => ({ agent })),
    mergeAction: tpl("mergeAction", d.mergeAction, (n2) => ({ n: n2 })),
    mergedN: tpl("mergedN", d.mergedN, (n2) => ({ n: n2 }))
  };
}
function chatTicketsLabelsFromBundle(bundle, prefix = "ct.") {
  return chatTicketsLabelsFrom(bundleLookup(bundle, (key) => `${prefix}${key}`));
}

// src/chatTickets/chatDiagnosticsReads.ts
function chatDiagnosticsReads(adapter, chatId) {
  return {
    readAgents: () => chatId != null ? adapter.listAgents(chatId) : Promise.resolve([]),
    readTickets: () => chatId != null ? adapter.listTickets(chatId) : Promise.resolve([]),
    // WHAT ACTUALLY RAN. The two reads above describe INTENT — who was invited, what was
    // filed — and a chat can have both while nothing has ever executed. `null` means the
    // read did not happen, which the report states as "not gathered"; it must never be
    // confused with an empty history, which is the much stronger claim that nothing ran.
    readRuns: () => chatId != null ? adapter.listRuns(chatId) : Promise.resolve(null)
  };
}

// src/evermind/EvermindConsole.tsx
var import_react66 = require("react");

// src/evermind/types.ts
function defaultFormatWhen(atMs) {
  const diff = atMs - Date.now();
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const min = 6e4, hr = 60 * min, day = 24 * hr;
  if (abs < min) return rtf.format(Math.round(diff / 1e3), "second");
  if (abs < hr) return rtf.format(Math.round(diff / min), "minute");
  if (abs < day) return rtf.format(Math.round(diff / hr), "hour");
  return rtf.format(Math.round(diff / day), "day");
}
var DEFAULT_EVERMIND_LABELS = {
  title: "Project Evermind",
  description: "The self-learning model for this project. It adapts as this project\u2019s agents run \u2014 inspect what it has learned and steer its training below.",
  loading: "Loading\u2026",
  managerOnlyHint: "Only a project manager can change these settings.",
  inheritedHint: "This build shares its parent project\u2019s Evermind, so everything it has learned is available here. Training and settings live on the parent project.",
  statusSeeded: (v) => `Learning \xB7 v${v}`,
  statusUnseeded: "Not set up",
  quarantinedBadge: "Quarantined",
  quarantinedHint: (reason) => `This Evermind auto-disabled after producing incoherent output (${reason}). Retrain it past the coherence bar to re-enable inference.`,
  codingGateQualified: (pct, bar) => `Coding eval ${pct}% of baseline \u2014 qualified to serve IDE coding turns (needs ${bar}%).`,
  codingGateBelowBar: (pct, bar) => `Coding eval ${pct}% of baseline, needs ${bar}% \u2014 IDE coding turns stay on the frontier model.`,
  codingGateNoEval: (bar) => `No coding eval recorded for this version \u2014 needs ${bar}% of the frontier baseline before it can serve IDE coding turns.`,
  codingGateStale: (evaluated, head, bar) => `Coding eval was recorded for v${evaluated}; the head is now v${head}. Re-run it \u2014 needs ${bar}% of the frontier baseline to serve IDE coding turns.`,
  targetsTitle: "Everminds under this project",
  targetsHint: "Every Evermind this project contributes learning to.",
  targetsEmpty: "No Everminds resolved for this project yet.",
  targetSelfBadge: "This project",
  targetBuildBadge: "IDE build",
  targetSeeded: (version) => `v${version}`,
  targetUnseeded: "not seeded",
  targetInferenceOn: "inference",
  targetConnected: "connected",
  targetFrozen: "frozen",
  targetProjectId: (id) => `project #${id}`,
  evalDelta: (pct) => `${pct}% vs prev`,
  evalFlat: "no change",
  evalTooltip: (version, base, next, size) => `Regression check on v${version}: held-out loss ${base} \u2192 ${next} across ${size} prior task(s).`,
  pickModelLabel: "Base model",
  noModels: "No published Evermind models to start from yet. Train and publish one in Studio first.",
  notSetUp: "This project\u2019s Evermind hasn\u2019t been set up yet. A project manager can enable it.",
  enableCta: "Enable",
  working: "Working\u2026",
  versionLabel: "Version",
  contributionsLabel: "Learned",
  pendingLabel: "Queued",
  lastLearnedLabel: "Last learned",
  neverLearned: "Never",
  formatWhen: defaultFormatWhen,
  inferenceLabel: "Run on Evermind",
  inferenceHint: "When on, this project\u2019s agent runs execute on its own learned model.",
  learningLabel: "Learning",
  learningHint: "When connected, runs contribute what they learn back into the model.",
  on: "On",
  off: "Off",
  connected: "Connected",
  frozen: "Frozen",
  teacherLabel: "Teacher model",
  teacherHint: "Distil learning through a frontier model (task \u2192 its ideal answer) instead of raw run text. Pick one to enable \u2014 then every agent run learns from its answer, and you can teach it a task directly below.",
  teacherNone: "None (learn from raw runs)",
  teacherPaidOnly: "A teacher model is available on paid plans.",
  teacherActiveHint: (m) => `Teaching from ${m}. Every agent run \u2014 and each task you teach below \u2014 is answered by ${m}, and your Evermind learns from its ideal answer. There is nothing else to switch on.`,
  teachTitle: "Teach from a transcript",
  teachHint: "Paste a chat transcript or exemplar to contribute it to the model now.",
  teachPromptPlaceholder: "Task this answered (optional)\u2026",
  teachTextPlaceholder: "Paste the transcript or exemplar text\u2026",
  teachCta: "Teach",
  teaching: "Teaching\u2026",
  taught: "Queued for learning.",
  taughtDistilled: (m, v) => `Taught: ${m} answered it and the model learned that answer (v${v}).`,
  taughtSelf: (v) => `Taught: learned from your text, with no teacher model (v${v}).`,
  taughtTeacherFault: (m, reason) => `Learned, but the teacher ${m} produced nothing (${reason}) \u2014 so the model learned your raw text, not an ideal answer.`,
  taughtDropped: "Not learned: the merge could not use this contribution.",
  taughtStillPending: "Still queued \u2014 this will merge on the next learning pass.",
  teachTeacherTitle: "Teach a task",
  teachTeacherHint: (m) => `Describe a task and ${m} answers it \u2014 your Evermind learns from the ideal answer. No transcript needed.`,
  teachTaskPlaceholder: "Describe a task to teach \u2014 the teacher will answer it\u2026",
  teachTeacherCta: "Teach from teacher",
  flushCta: "Learn now",
  flushing: "Learning\u2026",
  flushedNone: "Nothing queued to learn yet.",
  flushedN: (merged, version) => `Merged ${merged} contribution(s) into v${version}.`,
  importTitle: "Import from builderforce-memory",
  importHint: "Fold a local memory snapshot into this model, then compact the absorbed facts to stubs so they stop filling your context.",
  importCta: "Import & compact\u2026",
  importing: "Importing\u2026",
  importDone: (absorbed, version, compacted, savedKb) => `Absorbed ${absorbed} memor${absorbed === 1 ? "y" : "ies"} into v${version}; compacted ${compacted} to stubs (~${savedKb} KB recovered).`,
  importNothing: "Nothing to import \u2014 no learnable facts in that file.",
  validateCta: "Validate",
  validating: "Checking\u2026",
  validateHint: "Check which learned memories would answer this task \u2014 before you teach it.",
  validateResultTitle: (p) => `Memories that would answer \u201C${p}\u201D`,
  validateEmpty: "No learned memory matches this task yet \u2014 teaching it would add new knowledge.",
  validatePrimaryBadge: "Most likely used",
  validateScore: (pct) => `${pct}% match`,
  validateClear: "Clear",
  validateMethod: (m) => m === "embedding" ? "Semantic recall" : "Lexical recall (fallback)",
  inspectTitle: "Recently learned",
  inspectEmpty: "Nothing learned yet. Runs and teaching will appear here.",
  kindText: "Run",
  kindDelta: "Delta",
  deltaEntry: "Weight delta contributed by an agent run.",
  versionTag: (v) => `v${v}`,
  weightTag: (w) => `\xD7${w}`,
  viewDetail: "View detail",
  hideDetail: "Hide detail",
  detailPromptLabel: "Task",
  detailTextLabel: "Learned",
  notDistilled: "Not distilled",
  distilledBy: (model) => `via ${model}`,
  teacherFault: (model, reason) => `The teacher${model ? ` (${model})` : ""} produced no answer (${reason}), so nothing was learned for this task. Check the pinned teacher model and your frontier credit, then teach it again.`,
  testTitle: "Test bench",
  testHint: "Run a prompt through the model and see exactly what it writes, graded the same way a real reply is. This is how you check the model is worth switching on \u2014 before anyone chats with it.",
  testPlaceholder: "Ask the model something, e.g. \u201CSummarise where this project stands.\u201D",
  testRunCta: "Run prompt",
  testReadinessCta: "Readiness check",
  testRunning: "Generating\u2026",
  testResultReadiness: (passed, total) => `Readiness check \u2014 ${passed} of ${total} answers usable`,
  testResultPrompt: "What the model produced",
  testServable: "Usable",
  testRefused: "Refused",
  testRefusedBecause: (detail) => `This would not be shown to a user: ${detail}.`,
  testEmptyOutput: "(the model produced nothing)",
  testVerdictReady: "This model is coherent enough to serve replies.",
  testVerdictNotReady: "This model is not coherent enough to serve replies yet. Teach it more, set a teacher model, or re-seed it below.",
  maintenanceTitle: "Maintenance",
  maintenanceHint: "Repair and tidy the model when it has gone wrong. None of this deletes your project\u2019s work.",
  reseedLabel: "Replace the model",
  reseedHint: "Start over from a known-good base, keeping the project. Use this when the model has trained itself into nonsense. Replies stay switched off until it passes a readiness check again.",
  reseedCta: "Replace\u2026",
  reseedConfirm: "Replace this model\u2019s brain with a fresh base? What it has learned so far will no longer shape its answers. This cannot be undone.",
  reseedStarterOption: "Fresh starter base (untrained)",
  reseedDone: (version) => `Model replaced \u2014 now at v${version}. Run a readiness check before switching replies back on.`,
  reindexLabel: "Rebuild recall index",
  reindexHint: "Re-file every memory against the current model. Memories are filed when they are learned, so recall drifts as the model changes \u2014 rebuild if it starts recalling the wrong things.",
  reindexCta: "Rebuild index",
  reindexDone: (reindexed) => `Re-filed ${reindexed} memor${reindexed === 1 ? "y" : "ies"}.`,
  cleanupLabel: "Clean up",
  cleanupHint: "Throw away anything queued but not yet learned, and clear cached answers so repeat questions are answered fresh. Learned knowledge is untouched.",
  cleanupCta: "Clean up",
  cleanupConfirm: "Discard everything queued but not yet learned, and clear cached answers?",
  cleanupDone: (discarded, cached) => `Discarded ${discarded} queued item(s) and cleared ${cached} cached answer(s).`,
  analyzeTitle: "Check what it has learned",
  analyzeHint: "Read back everything the model has learned and have a frontier model check it for mistakes, stale facts and nonsense \u2014 then fix what is wrong by teaching the corrections.",
  analyzeCta: "Check knowledge",
  analyzing: "Checking\u2026",
  analyzeClean: (analyzed) => `Checked ${analyzed} memor${analyzed === 1 ? "y" : "ies"} \u2014 nothing looks wrong.`,
  analyzeSummary: (issues, analyzed, model) => `${issues} of ${analyzed} memories need attention (checked by ${model}).`,
  analyzeSummaryLocal: (issues, analyzed) => `${issues} of ${analyzed} memories need attention.`,
  analyzeVerdict: (verdict) => ({
    ok: "Fine",
    incoherent: "Nonsense",
    incorrect: "Wrong",
    outdated: "Out of date",
    unusable: "Not an answer",
    redundant: "Duplicate"
  })[verdict] ?? verdict,
  analyzeCorrectionLabel: "Will be replaced with",
  analyzeSelectAll: "Select all",
  analyzeSelectNone: "Clear selection",
  analyzeApplyCta: (count2) => `Fix ${count2} selected`,
  analyzeApplying: "Fixing\u2026",
  analyzeApplied: (corrected, forgotten, version) => `${corrected} corrected and re-taught, ${forgotten} removed from recall (already-learned influence is superseded by the correction, not erased). Model is now at v${version}.`,
  analyzeCoverage: (analyzed, total) => `Reviewed the ${analyzed} most recent of ${total} memories \u2014 run again to continue through the rest.`,
  analyzeSkipped: (count2, reasons) => `${count2} could not be applied: ${reasons}`,
  tabsLabel: "Evermind controls",
  tabTeach: "Teach",
  tabTest: "Test",
  tabCheck: "Check",
  tabMaintain: "Maintain",
  diagnosticsTitle: "Diagnostics",
  diagnosticsHint: "Copy a full triage pack: model state, path-to-serve checklist, coding gate, learn-quality mix (distilled vs raw-run), readiness samples with verbatim output, and recent memories. Run readiness first when you can \u2014 the report says when it was skipped.",
  diagnosticsCta: "Copy full diagnostics",
  diagnosticsCopied: "Copied to your clipboard.",
  diagnosticsShow: "Show report",
  diagnosticsHide: "Hide report",
  diagnosticsManualHint: "Copying automatically was blocked here \u2014 the report is selected below, press Ctrl/Cmd+C to copy it.",
  refresh: "Refresh",
  errorGeneric: "Something went wrong. Try again."
};

// src/evermind/learnedStatus.ts
function evermindLearnedStatus(entry) {
  if (entry.kind === "delta") return { state: "delta" };
  if (entry.distilled) {
    return { state: "distilled", ...entry.teacherModel ? { teacherModel: entry.teacherModel } : {} };
  }
  if (entry.skipReason) {
    if (entry.skipReason === "not_pinned" || entry.skipReason === "legacy") return { state: "self" };
    return {
      state: "fault",
      reason: entry.skipReason,
      ...entry.attemptedTeacherModel ? { teacherModel: entry.attemptedTeacherModel } : {},
      ...entry.skipDetail ? { detail: entry.skipDetail } : {}
    };
  }
  const prompt = entry.prompt?.trim();
  const text = entry.text?.trim();
  if (prompt && text && prompt === text) return { state: "fault", reason: "unknown" };
  return { state: "self" };
}

// src/evermind/actionGuide.ts
function evermindNextAction(input) {
  if (!input.seeded) return { id: "seed", tone: "attention", title: "Set up the model", detail: "Choose a known-good base before teaching or serving replies.", destination: "Setup", cta: "Choose base model" };
  if (input.quarantinedAt) {
    if (input.probe?.ready) return { id: "enable", tone: "good", title: "Readiness passed \u2014 enable replies", detail: "The current version passed the coherence gate and can be promoted back to serving.", destination: "Run on Evermind", cta: "Enable replies" };
    if (input.probe && !input.probe.ready && !input.teacherModel) return { id: "teacher", tone: "danger", title: "Readiness failed \u2014 add a teacher", detail: "Pin a frontier teacher so future tasks become clean exemplars instead of raw run transcripts, then teach and test again.", destination: "Teach \u2192 Teacher model", cta: "Choose teacher" };
    if (input.probe && !input.probe.ready) return { id: "check", tone: "danger", title: "Readiness failed \u2014 check learned knowledge", detail: "Audit recent learnings, repair bad memories, then rerun the readiness check.", destination: "Check", cta: "Check knowledge" };
    return { id: "test", tone: "danger", title: "Quarantined \u2014 run readiness first", detail: "Replies are safely off. Test the current version before changing inference or replacing the model.", destination: "Test \u2192 Readiness check", cta: "Run readiness check" };
  }
  const recent = input.recent ?? [];
  const teacherFaults = recent.filter((entry) => evermindLearnedStatus(entry).state === "fault").length;
  if (teacherFaults > 0) return { id: "teacher", tone: "danger", title: "Fix failed distillation", detail: `${teacherFaults} recent learning${teacherFaults === 1 ? "" : "s"} received no usable teacher answer. Check the pinned teacher before teaching again.`, destination: "Teach \u2192 Teacher model", cta: "Check teacher" };
  if ((input.pending ?? 0) > 0) return { id: "merge", tone: "attention", title: "Merge queued learning", detail: `${input.pending} contribution${input.pending === 1 ? " is" : "s are"} waiting to be folded into the next version.`, destination: "Teach \u2192 Learn now", cta: "Learn now" };
  if ((input.eval?.delta ?? 0) < 0) return { id: "check", tone: "attention", title: "Review the latest regression", detail: "Held-out loss increased on the latest version. Audit what changed before serving it.", destination: "Check", cta: "Check knowledge" };
  if (!input.inferenceEnabled) return { id: "test", tone: "attention", title: "Test before enabling replies", detail: "Run the readiness suite against the current version, then enable inference only if it passes.", destination: "Test \u2192 Readiness check", cta: "Run readiness check" };
  if (input.mode === "offline-frozen") return { id: "learn", tone: "neutral", title: "Learning is frozen", detail: "Replies are live, but completed work is not updating this model.", destination: "Learning", cta: "Connect learning" };
  return { id: "none", tone: "good", title: "No action required", detail: "Learning is connected and replies are enabled. Review recent learnings as new work lands.", destination: "Recently learned", cta: "Review learnings" };
}

// src/evermind/EvermindTestBench.tsx
var import_react62 = require("react");
var import_jsx_runtime77 = require("react/jsx-runtime");
function EvermindTestBench({ t, disabled, onProbe, result, onResult }) {
  const [prompt, setPrompt] = (0, import_react62.useState)("");
  const [running, setRunning] = (0, import_react62.useState)(false);
  const [error, setError] = (0, import_react62.useState)(null);
  const run = (0, import_react62.useCallback)(async (withPrompt) => {
    setRunning(true);
    setError(null);
    try {
      onResult(await onProbe(withPrompt ? prompt.trim() : void 0));
    } catch (err) {
      onResult(null);
      setError(err instanceof Error ? err.message : t.errorGeneric);
    } finally {
      setRunning(false);
    }
  }, [onProbe, onResult, prompt, t.errorGeneric]);
  const busy = disabled || running;
  const canRunPrompt = prompt.trim().length >= 3;
  const passed = result?.samples.filter((s) => s.coherent).length ?? 0;
  return /* @__PURE__ */ (0, import_jsx_runtime77.jsxs)("div", { style: sectionBlock, children: [
    /* @__PURE__ */ (0, import_jsx_runtime77.jsx)("div", { style: fieldTitle, children: t.testTitle }),
    /* @__PURE__ */ (0, import_jsx_runtime77.jsx)("div", { style: fieldHint, children: t.testHint }),
    /* @__PURE__ */ (0, import_jsx_runtime77.jsx)(
      "textarea",
      {
        value: prompt,
        onChange: (e) => setPrompt(e.target.value),
        disabled: busy,
        placeholder: t.testPlaceholder,
        rows: 2,
        style: { ...select, width: "100%", resize: "vertical", fontFamily: "inherit" }
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime77.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime77.jsx)("button", { type: "button", onClick: () => void run(true), disabled: busy || !canRunPrompt, style: primaryBtn(busy || !canRunPrompt), children: running ? t.testRunning : t.testRunCta }),
      /* @__PURE__ */ (0, import_jsx_runtime77.jsx)("button", { type: "button", onClick: () => void run(false), disabled: busy, style: secondaryBtn(busy), children: t.testReadinessCta })
    ] }),
    error && /* @__PURE__ */ (0, import_jsx_runtime77.jsx)("p", { style: { margin: 0, fontSize: "0.76rem", color: C.danger }, role: "alert", children: error }),
    result && /* @__PURE__ */ (0, import_jsx_runtime77.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 8, marginTop: 2 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime77.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime77.jsx)("span", { style: { ...fieldTitle, flex: "1 1 auto", minWidth: 0 }, children: result.mode === "readiness" ? t.testResultReadiness(passed, result.samples.length) : t.testResultPrompt }),
        /* @__PURE__ */ (0, import_jsx_runtime77.jsx)("span", { style: verdictTag(result.ready ? "ok" : "bad"), children: result.ready ? t.testServable : t.testRefused })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime77.jsx)("p", { style: { margin: 0, fontSize: "0.74rem", lineHeight: 1.5, color: result.ready ? C.text2 : C.danger }, children: result.ready ? t.testVerdictReady : t.testVerdictNotReady }),
      result.samples.map((s, i) => /* @__PURE__ */ (0, import_jsx_runtime77.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 4 }, children: [
        result.samples.length > 1 && /* @__PURE__ */ (0, import_jsx_runtime77.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime77.jsx)("span", { style: verdictTag(s.coherent ? "ok" : "bad"), children: s.coherent ? t.testServable : t.testRefused }),
          /* @__PURE__ */ (0, import_jsx_runtime77.jsx)("span", { style: { fontSize: "0.72rem", fontWeight: 600, color: C.text, wordBreak: "break-word", minWidth: 0 }, children: s.prompt })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime77.jsx)("div", { style: outputBox, children: s.text.trim() || t.testEmptyOutput }),
        !s.coherent && s.detail && /* @__PURE__ */ (0, import_jsx_runtime77.jsx)("p", { style: { ...italic, color: C.danger, fontStyle: "normal", fontSize: "0.72rem" }, children: t.testRefusedBecause(s.detail) })
      ] }, `${s.prompt}-${i}`))
    ] })
  ] });
}

// src/evermind/EvermindMaintenance.tsx
var import_react63 = require("react");
var import_jsx_runtime78 = require("react/jsx-runtime");
function EvermindMaintenance({
  t,
  disabled,
  seedModels,
  onReseed,
  onReindex,
  onCleanup
}) {
  const [slug, setSlug] = (0, import_react63.useState)("");
  const [pending, setPending] = (0, import_react63.useState)(null);
  const doReseed = (0, import_react63.useCallback)(async () => {
    setPending(null);
    await onReseed?.(slug || void 0);
  }, [onReseed, slug]);
  const doCleanup = (0, import_react63.useCallback)(async () => {
    setPending(null);
    await onCleanup?.();
  }, [onCleanup]);
  if (!onReseed && !onReindex && !onCleanup) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime78.jsxs)("div", { style: sectionBlock, children: [
    /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("div", { style: fieldTitle, children: t.maintenanceTitle }),
    /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("div", { style: fieldHint, children: t.maintenanceHint }),
    onReindex && /* @__PURE__ */ (0, import_jsx_runtime78.jsx)(
      Row,
      {
        title: t.reindexLabel,
        hint: t.reindexHint,
        action: /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("button", { type: "button", onClick: () => void onReindex(), disabled, style: secondaryBtn(disabled), children: t.reindexCta })
      }
    ),
    onCleanup && /* @__PURE__ */ (0, import_jsx_runtime78.jsx)(
      Row,
      {
        title: t.cleanupLabel,
        hint: t.cleanupHint,
        action: /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("button", { type: "button", onClick: () => setPending("cleanup"), disabled: disabled || pending === "cleanup", style: secondaryBtn(disabled || pending === "cleanup"), children: t.cleanupCta }),
        confirm: pending === "cleanup" ? /* @__PURE__ */ (0, import_jsx_runtime78.jsx)(
          Confirm,
          {
            message: t.cleanupConfirm,
            confirmLabel: t.cleanupCta,
            cancelLabel: t.validateClear,
            disabled,
            onConfirm: () => void doCleanup(),
            onCancel: () => setPending(null)
          }
        ) : null
      }
    ),
    onReseed && /* @__PURE__ */ (0, import_jsx_runtime78.jsx)(
      Row,
      {
        title: t.reseedLabel,
        hint: t.reseedHint,
        action: /* @__PURE__ */ (0, import_jsx_runtime78.jsxs)("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime78.jsxs)(
            "select",
            {
              value: slug,
              onChange: (e) => setSlug(e.target.value),
              disabled,
              "aria-label": t.reseedLabel,
              style: { ...select, maxWidth: 200 },
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("option", { value: "", style: optionStyle, children: t.reseedStarterOption }),
                seedModels.map((m) => /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("option", { value: m.slug, style: optionStyle, children: m.name }, m.slug))
              ]
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("button", { type: "button", onClick: () => setPending("reseed"), disabled: disabled || pending === "reseed", style: dangerBtn(disabled || pending === "reseed"), children: t.reseedCta })
        ] }),
        confirm: pending === "reseed" ? /* @__PURE__ */ (0, import_jsx_runtime78.jsx)(
          Confirm,
          {
            message: t.reseedConfirm,
            confirmLabel: t.reseedCta,
            cancelLabel: t.validateClear,
            danger: true,
            disabled,
            onConfirm: () => void doReseed(),
            onCancel: () => setPending(null)
          }
        ) : null
      }
    )
  ] });
}
function Row({ title, hint, action, confirm }) {
  return /* @__PURE__ */ (0, import_jsx_runtime78.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime78.jsxs)("div", { style: { display: "flex", gap: 10, alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime78.jsxs)("div", { style: { flex: "1 1 200px", minWidth: 0 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("div", { style: { fontSize: "0.8rem", fontWeight: 600, color: C.text }, children: title }),
        /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("div", { style: fieldHint, children: hint })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("div", { style: { flex: "0 1 auto" }, children: action })
    ] }),
    confirm
  ] });
}
function Confirm({
  message,
  confirmLabel,
  cancelLabel,
  danger,
  disabled,
  onConfirm,
  onCancel
}) {
  return /* @__PURE__ */ (0, import_jsx_runtime78.jsxs)("div", { style: { ...warnBox, display: "flex", flexDirection: "column", gap: 8 }, role: "alertdialog", "aria-label": message, children: [
    /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("span", { children: message }),
    /* @__PURE__ */ (0, import_jsx_runtime78.jsxs)("div", { style: { display: "flex", gap: 8, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("button", { type: "button", onClick: onConfirm, disabled, style: danger ? dangerBtn(disabled) : secondaryBtn(disabled), children: confirmLabel }),
      /* @__PURE__ */ (0, import_jsx_runtime78.jsx)("button", { type: "button", onClick: onCancel, disabled, style: secondaryBtn(disabled), children: cancelLabel })
    ] })
  ] });
}

// src/evermind/EvermindAnalyzer.tsx
var import_react64 = require("react");
var import_jsx_runtime79 = require("react/jsx-runtime");
var TONE = {
  ok: "ok",
  incoherent: "bad",
  incorrect: "bad",
  outdated: "warn",
  unusable: "bad",
  redundant: "warn"
};
function EvermindAnalyzer({ t, disabled, onAnalyze, onApply, onRepaired, analysis, onAnalysis }) {
  const [selected, setSelected] = (0, import_react64.useState)(/* @__PURE__ */ new Set());
  const [running, setRunning] = (0, import_react64.useState)(false);
  const [applying, setApplying] = (0, import_react64.useState)(false);
  const [repair, setRepair] = (0, import_react64.useState)(null);
  const [error, setError] = (0, import_react64.useState)(null);
  (0, import_react64.useEffect)(() => {
    setSelected(new Set(analysis?.findings.map((f) => f.id) ?? []));
  }, [analysis]);
  const run = (0, import_react64.useCallback)(async () => {
    setRunning(true);
    setError(null);
    setRepair(null);
    try {
      onAnalysis(await onAnalyze());
    } catch (err) {
      onAnalysis(null);
      setError(err instanceof Error ? err.message : t.errorGeneric);
    } finally {
      setRunning(false);
    }
  }, [onAnalyze, onAnalysis, t.errorGeneric]);
  const apply = (0, import_react64.useCallback)(async () => {
    if (!onApply || !analysis) return;
    const picked = analysis.findings.filter((f) => selected.has(f.id));
    if (picked.length === 0) return;
    setApplying(true);
    setError(null);
    try {
      const result = await onApply(picked);
      setRepair(result);
      const unresolved = new Set(result.skipped.map((s) => s.id));
      const remaining = analysis.findings.filter((f) => unresolved.has(f.id) || !selected.has(f.id));
      onAnalysis(remaining.length > 0 ? { ...analysis, findings: remaining } : null);
      if (result.corrected + result.forgotten > 0) onRepaired?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errorGeneric);
    } finally {
      setApplying(false);
    }
  }, [analysis, onAnalysis, onApply, onRepaired, selected, t.errorGeneric]);
  const toggle = (0, import_react64.useCallback)((id) => {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const findings = analysis?.findings ?? [];
  const allSelected = (0, import_react64.useMemo)(() => findings.length > 0 && findings.every((f) => selected.has(f.id)), [findings, selected]);
  const busy = disabled || running || applying;
  return /* @__PURE__ */ (0, import_jsx_runtime79.jsxs)("div", { style: sectionBlock, children: [
    /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("div", { style: fieldTitle, children: t.analyzeTitle }),
    /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("div", { style: fieldHint, children: t.analyzeHint }),
    /* @__PURE__ */ (0, import_jsx_runtime79.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("button", { type: "button", onClick: () => void run(), disabled: busy, style: secondaryBtn(busy), children: running ? t.analyzing : t.analyzeCta }),
      findings.length > 0 && onApply && /* @__PURE__ */ (0, import_jsx_runtime79.jsxs)(import_jsx_runtime79.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("button", { type: "button", onClick: () => void apply(), disabled: busy || selected.size === 0, style: primaryBtn(busy || selected.size === 0), children: applying ? t.analyzeApplying : t.analyzeApplyCta(selected.size) }),
        /* @__PURE__ */ (0, import_jsx_runtime79.jsx)(
          "button",
          {
            type: "button",
            onClick: () => setSelected(allSelected ? /* @__PURE__ */ new Set() : new Set(findings.map((f) => f.id))),
            disabled: busy,
            style: linkBtn,
            children: allSelected ? t.analyzeSelectNone : t.analyzeSelectAll
          }
        )
      ] })
    ] }),
    error && /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("p", { style: { margin: 0, fontSize: "0.76rem", color: C.danger }, role: "alert", children: error }),
    repair && /* @__PURE__ */ (0, import_jsx_runtime79.jsx)(RepairOutcome, { t, repair }),
    analysis?.warning && /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("p", { style: warnBox, role: "note", children: analysis.warning }),
    analysis && findings.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("p", { style: italic, children: t.analyzeClean(analysis.analyzed) }),
    analysis?.truncated && typeof analysis.total === "number" && /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("p", { style: italic, children: t.analyzeCoverage(analysis.analyzed, analysis.total) }),
    analysis && findings.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime79.jsxs)(import_jsx_runtime79.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("p", { style: { margin: 0, fontSize: "0.74rem", color: C.text2 }, children: analysis.model ? t.analyzeSummary(findings.length, analysis.analyzed, analysis.model) : t.analyzeSummaryLocal(findings.length, analysis.analyzed) }),
      /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("ul", { style: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }, children: findings.map((f) => /* @__PURE__ */ (0, import_jsx_runtime79.jsx)(
        FindingRow,
        {
          t,
          finding: f,
          selectable: !!onApply,
          selected: selected.has(f.id),
          disabled: busy,
          onToggle: () => toggle(f.id)
        },
        f.id
      )) })
    ] })
  ] });
}
function RepairOutcome({ t, repair }) {
  const applied = repair.corrected + repair.forgotten > 0;
  const reasons = [...new Set(repair.skipped.map((s) => s.reason))].join("; ");
  if (!applied && !reasons) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime79.jsxs)(
    "p",
    {
      style: applied ? { margin: 0, fontSize: "0.76rem", color: C.accent } : warnBox,
      role: "status",
      children: [
        applied ? t.analyzeApplied(repair.corrected, repair.forgotten, repair.version) : "",
        applied && reasons ? " " : "",
        reasons ? t.analyzeSkipped(repair.skipped.length, reasons) : ""
      ]
    }
  );
}
function FindingRow({
  t,
  finding,
  selected,
  selectable,
  disabled,
  onToggle
}) {
  const tone = TONE[finding.verdict] ?? "warn";
  return /* @__PURE__ */ (0, import_jsx_runtime79.jsxs)("li", { style: {
    background: C.surface2,
    border: `1px solid ${selected ? C.accent : C.border}`,
    borderRadius: 8,
    padding: "8px 10px",
    display: "flex",
    flexDirection: "column",
    gap: 5
  }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime79.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
      selectable && /* @__PURE__ */ (0, import_jsx_runtime79.jsx)(
        "input",
        {
          type: "checkbox",
          checked: selected,
          onChange: onToggle,
          disabled,
          "aria-label": finding.issue,
          style: { margin: 0, cursor: disabled ? "not-allowed" : "pointer" }
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("span", { style: verdictTag(tone), children: t.analyzeVerdict(finding.verdict) }),
      finding.prompt && /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("span", { style: { fontSize: "0.74rem", fontWeight: 600, color: C.text, wordBreak: "break-word", minWidth: 0 }, children: finding.prompt })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("div", { style: { fontSize: "0.74rem", lineHeight: 1.45, color: C.text }, children: finding.issue }),
    /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("div", { style: { ...outputBox, maxHeight: 96, fontSize: "0.7rem", color: C.text2 }, children: finding.excerpt }),
    finding.correction && /* @__PURE__ */ (0, import_jsx_runtime79.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 3 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("div", { style: { fontSize: "0.62rem", textTransform: "uppercase", letterSpacing: "0.04em", color: C.text2 }, children: t.analyzeCorrectionLabel }),
      /* @__PURE__ */ (0, import_jsx_runtime79.jsx)("div", { style: { ...outputBox, maxHeight: 140, fontSize: "0.7rem" }, children: finding.correction })
    ] })
  ] });
}

// src/evermind/EvermindDiagnostics.tsx
var import_react65 = require("react");
var import_jsx_runtime80 = require("react/jsx-runtime");
function useDiagnosticsCopy({ buildReport, onCopy, onManualFallback }) {
  const [report, setReport] = (0, import_react65.useState)(null);
  const [copied, setCopied] = (0, import_react65.useState)(false);
  const [revealed, setRevealed] = (0, import_react65.useState)(false);
  const copy = (0, import_react65.useCallback)(async () => {
    const text = buildReport();
    setReport(text);
    try {
      if (onCopy) await onCopy(text);
      else if (navigator?.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else throw new Error("no clipboard");
      setCopied(true);
      setRevealed(false);
    } catch {
      setCopied(false);
      setRevealed(true);
      onManualFallback?.();
    }
  }, [buildReport, onCopy, onManualFallback]);
  const toggleReveal = (0, import_react65.useCallback)(() => setRevealed((v) => !v), []);
  return { report, copied, revealed, copy, toggleReveal };
}
function EvermindDiagnostics({ t, disabled, copy }) {
  const { report, copied, revealed } = copy;
  const areaRef = (0, import_react65.useRef)(null);
  (0, import_react65.useEffect)(() => {
    if (!revealed) return;
    areaRef.current?.focus();
    areaRef.current?.select();
  }, [revealed]);
  return /* @__PURE__ */ (0, import_jsx_runtime80.jsxs)("div", { style: sectionBlock, children: [
    /* @__PURE__ */ (0, import_jsx_runtime80.jsx)("div", { style: fieldTitle, children: t.diagnosticsTitle }),
    /* @__PURE__ */ (0, import_jsx_runtime80.jsx)("div", { style: fieldHint, children: t.diagnosticsHint }),
    /* @__PURE__ */ (0, import_jsx_runtime80.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime80.jsx)("button", { type: "button", onClick: () => void copy.copy(), disabled, style: secondaryBtn(disabled), children: t.diagnosticsCta }),
      report !== null && /* @__PURE__ */ (0, import_jsx_runtime80.jsx)("button", { type: "button", onClick: copy.toggleReveal, style: linkBtn, children: revealed ? t.diagnosticsHide : t.diagnosticsShow })
    ] }),
    revealed && report !== null && /* @__PURE__ */ (0, import_jsx_runtime80.jsxs)(import_jsx_runtime80.Fragment, { children: [
      !copied && /* @__PURE__ */ (0, import_jsx_runtime80.jsx)("p", { style: { margin: 0, fontSize: "0.72rem", color: C.text2, lineHeight: 1.4 }, children: t.diagnosticsManualHint }),
      /* @__PURE__ */ (0, import_jsx_runtime80.jsx)(
        "textarea",
        {
          ref: areaRef,
          readOnly: true,
          value: report,
          rows: 12,
          "aria-label": t.diagnosticsTitle,
          onFocus: (e) => e.currentTarget.select(),
          style: { ...outputBox, width: "100%", maxHeight: 320, resize: "vertical", boxSizing: "border-box" }
        }
      )
    ] })
  ] });
}

// src/evermind/CodingGateNote.tsx
var import_jsx_runtime81 = require("react/jsx-runtime");
function wholePct(fraction) {
  return Math.floor(fraction * 100 + 1e-6);
}
function codingGateMessage(gate, t) {
  if (!gate) return null;
  const bar = Math.round(gate.bar * 100);
  switch (gate.reason) {
    case "qualified":
      return { text: t.codingGateQualified(wholePct(gate.ratio ?? gate.bar), bar), tone: "ok" };
    case "below_bar":
      return { text: t.codingGateBelowBar(wholePct(gate.ratio ?? 0), bar), tone: "warn" };
    case "no_eval":
      return { text: t.codingGateNoEval(bar), tone: "warn" };
    case "stale_eval":
      return { text: t.codingGateStale(gate.evaluatedVersion ?? 0, gate.headVersion, bar), tone: "warn" };
    default:
      return null;
  }
}
function CodingGateNote({ gate, t }) {
  const message = codingGateMessage(gate, t);
  if (!message) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime81.jsx)("p", { style: { margin: 0, fontSize: "0.72rem", lineHeight: 1.5 }, role: "note", "data-testid": "evermind-coding-gate", children: /* @__PURE__ */ (0, import_jsx_runtime81.jsx)("span", { style: verdictTag(message.tone), children: message.text }) });
}

// ../diagnostics-report/src/primitives.ts
function line2(label, value) {
  const v = value === null || value === void 0 || value === "" ? "(none)" : typeof value === "boolean" ? value ? "yes" : "no" : String(value);
  return `${label}: ${v}`;
}
function environmentLines(ctx, extra = []) {
  return [
    "-- Environment --",
    line2("capturedAt", ctx.capturedAt),
    line2("uiVersion", ctx.uiVersion),
    line2("apiVersion", ctx.apiVersion),
    line2("host", ctx.host),
    line2("hostVersion", ctx.hostVersion),
    line2("engine", ctx.engine),
    line2("brainVersion", ctx.brainVersion),
    line2("runtimeVersion", ctx.runtimeVersion),
    line2("sourceUrl", ctx.sourceUrl),
    ...extra.map(([label, value]) => line2(label, value))
  ];
}

// ../diagnostics-report/src/jsonAppendix.ts
var REPORT_BUDGET_CHARS = 45e3;
function jsonAppendix(bodyChars, payload, opts) {
  const full = JSON.stringify(payload, null, 2);
  if (bodyChars + full.length <= REPORT_BUDGET_CHARS) return ["-- Raw payload (JSON) --", full];
  return ["-- Raw payload (JSON) --", opts.note, JSON.stringify(opts.compact(), null, 2)];
}

// ../diagnostics-report/src/report.ts
var markdownHeading = (title) => ["", `## ${title}`];
function sectionLines(section, heading = markdownHeading) {
  return section.title ? [...heading(section.title), ...section.lines] : [...section.lines];
}
function diagnosticsReport(context, sections, options = {}) {
  const lines = [];
  if (options.banner !== void 0) lines.push(options.banner, "");
  if (context) lines.push(...environmentLines(context, options.environment ?? []), "");
  for (const section of sections) lines.push(...sectionLines(section, options.heading));
  if (options.payload) {
    const body = lines.join("\n");
    const appendix = jsonAppendix(body.length, options.payload.data, options.payload);
    lines.push(...options.blankBeforePayload ? ["", ...appendix] : appendix);
  }
  const rendered = options.redact ? lines.map(options.redact) : lines;
  return `${rendered.join("\n")}${options.trailingNewline ? "\n" : ""}`;
}

// src/evermind/diagnosticsReport.ts
var MAX_OUTPUT_CHARS = 1200;
var MAX_EXCERPT_CHARS = 400;
var MAX_RECENT = 10;
var MAX_FINDINGS = 20;
var SURFACE = { web: "web console", vscode: "VS Code sidebar" };
function clamp(text, max) {
  const s = text.trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max)}
\u2026[truncated ${s.length - max} more characters]`;
}
function fence(text) {
  return `~~~
${text || "(empty)"}
~~~`;
}
function yesNo(v) {
  return v ? "yes" : "no";
}
function isoOrNever(value) {
  return value ? new Date(value).toISOString() : "never";
}
function headSection(d) {
  const lines = [
    "## Model state",
    "",
    `- Version: v${d.version}`,
    `- Seeded: ${yesNo(d.seeded)}`,
    `- Learning: ${d.mode === "connected" ? "connected" : "frozen"}`,
    `- Serving replies (inference): ${d.inferenceEnabled ? "ON" : "off"}`,
    `- Teacher model: ${d.teacherModel || "none (learns from raw runs)"}`,
    `- Learned contributions: ${d.contributions}`,
    `- Queued (unmerged): ${d.pending}`,
    `- Last learned: ${isoOrNever(d.lastLearnedAt)}`
  ];
  if (d.inherited) {
    lines.push(`- INHERITED from project #${d.inheritedFromProjectId ?? "?"} (this build has no Evermind of its own; the console is read-only)`);
  }
  if (d.quarantinedAt) {
    lines.push(`- QUARANTINED at ${isoOrNever(d.quarantinedAt)} \u2014 ${d.quarantineReason?.trim() || "no reason recorded"}`);
  }
  const e = d.eval;
  if (e) {
    const dir = e.delta > 0 ? "improved" : e.delta < 0 ? "REGRESSED" : "flat";
    lines.push(`- Regression check on v${e.version}: held-out loss ${e.baseLoss.toFixed(4)} \u2192 ${e.newLoss.toFixed(4)} over ${e.evalSize} prior task(s) (${dir})`);
  }
  return lines;
}
function probeSection(p) {
  const passed = p.samples.filter((s) => s.coherent).length;
  const lines = [
    "## Test bench",
    "",
    `- Run: ${p.mode === "readiness" ? "readiness suite (the gate for switching replies on)" : "operator prompt"}`,
    `- Model version: v${p.version}`,
    `- Verdict: ${p.ready ? "WOULD SERVE" : "REFUSED"}`,
    `- Usable answers: ${passed} of ${p.samples.length} (pass rate ${Math.round(p.passRate * 100)}%)`,
    ""
  ];
  p.samples.forEach((s, i) => {
    lines.push(`### Sample ${i + 1} \u2014 ${s.coherent ? "USABLE" : "REFUSED"}`);
    lines.push("");
    lines.push(`Prompt: ${s.prompt}`);
    if (!s.coherent) lines.push(`Rejected by: \`${s.failure ?? "unknown"}\` \u2014 ${s.detail || "no detail"}`);
    lines.push("");
    lines.push("Raw output (verbatim):");
    lines.push(fence(clamp(s.text, MAX_OUTPUT_CHARS)));
    lines.push("");
  });
  return lines;
}
function analysisSection(a) {
  const lines = [
    "## Knowledge audit",
    "",
    `- Memories reviewed: ${a.analyzed}`,
    `- Graded by: ${a.model ?? "local coherence screen only (no frontier reviewer)"}`,
    `- Findings: ${a.findings.length}`
  ];
  if (a.warning) lines.push(`- Partial audit: ${a.warning}`);
  lines.push("");
  if (a.findings.length === 0) {
    lines.push("Nothing flagged.");
    lines.push("");
    return lines;
  }
  for (const f of a.findings.slice(0, MAX_FINDINGS)) {
    lines.push(`### Memory #${f.id} \u2014 ${f.verdict} (${f.source})`);
    lines.push("");
    if (f.prompt) lines.push(`Task: ${f.prompt}`);
    lines.push(`Issue: ${f.issue}`);
    lines.push("");
    lines.push("As learned:");
    lines.push(fence(clamp(f.excerpt, MAX_EXCERPT_CHARS)));
    if (f.correction) {
      lines.push("");
      lines.push("Proposed correction:");
      lines.push(fence(clamp(f.correction, MAX_EXCERPT_CHARS)));
    }
    lines.push("");
  }
  if (a.findings.length > MAX_FINDINGS) {
    lines.push(`_\u2026and ${a.findings.length - MAX_FINDINGS} more finding(s) not included._`);
    lines.push("");
  }
  return lines;
}
function targetsSection(targets) {
  const lines = ["## Everminds under this project", ""];
  targets.forEach((tg, i) => {
    const state = [
      tg.seeded ? `v${tg.version}` : "not seeded",
      tg.mode === "connected" ? "connected" : "frozen",
      tg.inferenceEnabled ? "serving replies" : "not serving"
    ].join(", ");
    lines.push(`- ${i === 0 ? "[this project]" : "[IDE build]"} ${tg.name} (project #${tg.projectId}) \u2014 ${state}`);
  });
  lines.push("");
  return lines;
}
function recentSection(d) {
  const entries = d.recent.slice(0, MAX_RECENT);
  const lines = [`## Recently learned (${entries.length} of ${d.recent.length} shown)`, ""];
  if (entries.length === 0) {
    lines.push("Nothing learned yet.");
    lines.push("");
    return lines;
  }
  for (const e of entries) {
    const when = new Date(e.at).toISOString();
    const status = evermindLearnedStatus(e);
    const provenance = status.state === "distilled" ? `distilled by ${status.teacherModel ?? "a teacher"}` : status.state === "fault" ? `NOT distilled (${status.reason}${status.detail ? `: ${status.detail}` : ""})` : status.state === "self" ? "self-learned from run output" : "weight delta";
    const narration = e.text && looksLikeRunNarration(e.text) ? " \xB7 \u26A0 narration-like" : "";
    lines.push(`- v${e.version} \xD7${e.weight} ${when} [${e.kind}] ${provenance}${narration}`);
    if (e.prompt) lines.push(`  - task: ${clamp(e.prompt, 200)}`);
    if (e.text) lines.push(`  - learned: ${clamp(e.text, 500).replace(/\n/g, " ")}`);
  }
  lines.push("");
  return lines;
}
function codingGateSection(d) {
  const g = d.codingGate;
  if (!g) {
    return [
      "## Coding gate (IDE)",
      "",
      "_Not reported by this server \u2014 upgrade the API to include `codingGate` on the console payload._",
      ""
    ];
  }
  const pct = g.ratio == null ? null : Math.round(g.ratio * 100);
  const barPct = Math.round(g.bar * 100);
  const lines = [
    "## Coding gate (IDE)",
    "",
    `- Qualified for coding turns: ${g.qualified ? "yes" : "no"}`,
    `- Reason: \`${g.reason}\``,
    `- Bar: ${barPct}% of frontier baseline on this head version`
  ];
  if (pct != null) lines.push(`- Score vs baseline: ${pct}%`);
  if (g.evaluatedVersion != null) lines.push(`- Eval recorded for: v${g.evaluatedVersion} (head is v${g.headVersion})`);
  if (g.baselineModel) lines.push(`- Baseline model: ${g.baselineModel}`);
  if (g.dataset) lines.push(`- Dataset: ${g.dataset}`);
  lines.push("");
  return lines;
}
function learnQualitySection(d) {
  const recent = d.recent;
  let distilled = 0, self = 0, fault = 0, delta = 0, narration = 0;
  for (const e of recent) {
    const status = evermindLearnedStatus(e);
    if (e.kind === "delta" || status.state === "delta") {
      delta += 1;
      continue;
    }
    if (status.state === "distilled") distilled += 1;
    else if (status.state === "fault") fault += 1;
    else self += 1;
    if (e.text && looksLikeRunNarration(e.text)) narration += 1;
  }
  const lines = [
    "## Learn quality",
    "",
    `- Teacher pinned: ${d.teacherModel ? d.teacherModel : "no \u2014 raw runs self-learn into the head"}`,
    `- Recent mix (of ${recent.length}): distilled ${distilled} \xB7 self-learned ${self} \xB7 teacher-fault ${fault} \xB7 weight-delta ${delta}`,
    `- Narration-like self-learns (heuristic): ${narration} of ${recent.length}`
  ];
  if (!d.teacherModel && self > 0) {
    lines.push("- Signal: teacher is unset while self-learned run text is landing \u2014 pin a frontier teacher before expecting coherence/coding gates to recover.");
  }
  if (narration > 0) {
    lines.push(`- Signal: ${narration} recent memor(y/ies) look like agent mid-turn narration ("let me\u2026", tool-call play-by-play), not clean task\u2192answer exemplars.`);
  }
  if (d.eval && d.eval.delta < 0 && self + narration > distilled) {
    lines.push("- Signal: held-out loss REGRESSED while learning is mostly raw/self \u2014 stop absorbing run chatter or pin a teacher before more merges.");
  }
  lines.push("");
  return lines;
}
function pathToServeSection(d, probe) {
  const ready = probe ? probe.ready ? "PASS" : "FAIL" : "not run this session";
  const coding = d.codingGate ? d.codingGate.qualified ? "PASS" : `FAIL (${d.codingGate.reason})` : "unknown (server omitted codingGate)";
  const lines = [
    "## Path to serve (local LLM)",
    "",
    `- [ ] Coherence / quarantine cleared: ${d.quarantinedAt ? "BLOCKED (quarantined)" : "ok"}`,
    `- [ ] Readiness probe: ${ready}`,
    `- [ ] Teacher pinned for clean exemplars: ${d.teacherModel ? `ok (${d.teacherModel})` : "MISSING"}`,
    `- [ ] Coding gate (\u226590% frontier): ${coding}`,
    `- [ ] Inference switch: ${d.inferenceEnabled ? "ON" : "off"}`,
    ""
  ];
  return lines;
}
function buildEvermindDiagnostics(input) {
  return diagnosticsReport(null, evermindDiagnosticsSections(input));
}
function evermindDiagnosticsSections(input) {
  const { data, projectName, host, targets, probe, analysis, error, now } = input;
  const sections = [];
  const add = (id, lines) => {
    sections.push({ id, lines });
  };
  add("header", [
    `# Evermind diagnostics${projectName ? ` \u2014 ${projectName}` : ""}`,
    "",
    `- Generated: ${new Date(now).toISOString()}`,
    `- Surface: ${SURFACE[host]}`,
    ""
  ]);
  if (error) add("last-error", ["## Last error", "", error, ""]);
  if (!data) {
    add("model-state", ["## Model state", "", "The console could not load this project\u2019s Evermind \u2014 no head state is available.", ""]);
    return sections;
  }
  add("model-state", [...headSection(data), ""]);
  const next = evermindNextAction({
    seeded: data.seeded,
    inferenceEnabled: data.inferenceEnabled,
    mode: data.mode,
    pending: data.pending,
    teacherModel: data.teacherModel,
    quarantinedAt: data.quarantinedAt,
    recent: data.recent,
    eval: data.eval,
    probe
  });
  add("next-action", ["## Recommended next action", "", `- ${next.title}`, `- Why: ${next.detail}`, `- Go to: ${next.destination}`, ""]);
  add("path-to-serve", pathToServeSection(data, probe));
  add("coding-gate", codingGateSection(data));
  add("learn-quality", learnQualitySection(data));
  if (targets && targets.length > 0) add("targets", targetsSection(targets));
  if (probe) add("test-bench", probeSection(probe));
  else add("test-bench", ["## Test bench", "", "_Not run in this session \u2014 run readiness (Test \u2192 Readiness check) before exporting so the report includes verbatim model output._", ""]);
  if (analysis) add("knowledge-audit", analysisSection(analysis));
  add("recent", recentSection(data));
  return sections;
}

// src/evermind/EvermindConsole.tsx
var import_jsx_runtime82 = require("react/jsx-runtime");
var TEACH_POLL_INTERVAL_MS = 3e3;
var TEACH_POLL_TIMEOUT_MS = 12e4;
function EvermindConsole({ adapter, canManage, labels, refreshMs = 2e4, projectName, showRecent = true, showHeaderRefresh = true, refreshSignal, onValidate, host = "web" }) {
  const t = (0, import_react66.useMemo)(() => ({ ...DEFAULT_EVERMIND_LABELS, ...labels ?? {} }), [labels]);
  const [data, setData] = (0, import_react66.useState)(null);
  const [targets, setTargets] = (0, import_react66.useState)(null);
  const [seedModels, setSeedModels] = (0, import_react66.useState)([]);
  const [teacherOpts, setTeacherOpts] = (0, import_react66.useState)(null);
  const [selectedSlug, setSelectedSlug] = (0, import_react66.useState)("");
  const [teachPrompt, setTeachPrompt] = (0, import_react66.useState)("");
  const [teachText, setTeachText] = (0, import_react66.useState)("");
  const [busy, setBusy] = (0, import_react66.useState)(false);
  const [validating, setValidating] = (0, import_react66.useState)(false);
  const [validateResult, setValidateResult] = (0, import_react66.useState)(null);
  const [notice, setNotice] = (0, import_react66.useState)(null);
  const [noticeTone, setNoticeTone] = (0, import_react66.useState)("good");
  const [error, setError] = (0, import_react66.useState)(null);
  const [loaded, setLoaded] = (0, import_react66.useState)(false);
  const [tab, setTab] = (0, import_react66.useState)("teach");
  const [probeResult, setProbeResult] = (0, import_react66.useState)(null);
  const [analysis, setAnalysis] = (0, import_react66.useState)(null);
  const [loadFailed, setLoadFailed] = (0, import_react66.useState)(false);
  const reload = (0, import_react66.useCallback)(async () => {
    const targetsP = adapter.loadTargets?.().catch(() => null);
    try {
      const d = await adapter.loadData();
      setData(d);
      setLoadFailed(false);
    } catch {
      setData(null);
      setLoadFailed(true);
    } finally {
      setLoaded(true);
    }
    if (targetsP) {
      const tg = await targetsP;
      if (tg) setTargets(tg);
    }
  }, [adapter]);
  (0, import_react66.useEffect)(() => {
    setLoaded(false);
    void reload();
  }, [reload]);
  (0, import_react66.useEffect)(() => {
    if (!canManage) return;
    let cancelled = false;
    void adapter.loadSeedModels().then((m) => {
      if (!cancelled) {
        setSeedModels(m);
        setSelectedSlug((cur) => cur || (m[0]?.slug ?? ""));
      }
    }).catch(() => {
    });
    void adapter.loadTeacherOptions().then((o) => {
      if (!cancelled) setTeacherOpts(o);
    }).catch(() => {
    });
    return () => {
      cancelled = true;
    };
  }, [adapter, canManage]);
  (0, import_react66.useEffect)(() => {
    if (!refreshMs) return;
    const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
    const id = setInterval(() => {
      if (!busy && !hidden()) void reload();
    }, refreshMs);
    const onVisibility = () => {
      if (!busy && !hidden()) void reload();
    };
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(id);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refreshMs, busy, reload]);
  const lastRefreshSignal = (0, import_react66.useRef)(refreshSignal);
  (0, import_react66.useEffect)(() => {
    if (refreshSignal == null || refreshSignal === lastRefreshSignal.current) return;
    lastRefreshSignal.current = refreshSignal;
    void reload();
  }, [refreshSignal, reload]);
  const runValidate = (0, import_react66.useCallback)(async (prompt) => {
    const task = prompt.trim();
    if (task.length < 3) return;
    setValidating(true);
    setError(null);
    setNotice(null);
    try {
      const result = await adapter.validate(task);
      setValidateResult(result);
      onValidate?.(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errorGeneric);
    } finally {
      setValidating(false);
    }
  }, [adapter, onValidate, t.errorGeneric]);
  const clearValidate = (0, import_react66.useCallback)(() => {
    setValidateResult(null);
    onValidate?.(null);
  }, [onValidate]);
  const pollTimer = (0, import_react66.useRef)(null);
  const mounted = (0, import_react66.useRef)(true);
  (0, import_react66.useEffect)(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, []);
  const describeTeachOutcome = (0, import_react66.useCallback)((status) => {
    if (status.state === "dropped") return { text: t.taughtDropped, tone: "warn" };
    if (status.state !== "merged") return { text: t.taughtStillPending, tone: "warn" };
    const verdict = evermindLearnedStatus({
      kind: status.kind ?? "text",
      ...status.distilled !== void 0 ? { distilled: status.distilled } : {},
      ...status.teacherModel ? { teacherModel: status.teacherModel } : {},
      ...status.skipReason ? { skipReason: status.skipReason } : {},
      ...status.skipDetail ? { skipDetail: status.skipDetail } : {},
      ...status.attemptedTeacherModel ? { attemptedTeacherModel: status.attemptedTeacherModel } : {}
    });
    const version = status.version ?? 0;
    if (verdict.state === "distilled") return { text: t.taughtDistilled(verdict.teacherModel ?? "", version), tone: "good" };
    if (verdict.state === "fault") return { text: t.taughtTeacherFault(verdict.teacherModel ?? "", verdict.reason), tone: "warn" };
    return { text: t.taughtSelf(version), tone: "good" };
  }, [t]);
  const trackTeach = (0, import_react66.useCallback)((contributionId) => {
    const readStatus = adapter.teachStatus;
    if (!readStatus || !Number.isInteger(contributionId) || contributionId <= 0) return;
    if (pollTimer.current) clearTimeout(pollTimer.current);
    const deadline = Date.now() + TEACH_POLL_TIMEOUT_MS;
    const tick = async () => {
      let status = null;
      try {
        status = await readStatus(contributionId);
      } catch {
        status = null;
      }
      if (!mounted.current) return;
      if (!status || status.state === "unknown") return;
      if (status.state === "merged" || status.state === "dropped") {
        const outcome = describeTeachOutcome(status);
        setNotice(outcome.text);
        setNoticeTone(outcome.tone);
        if (status.state === "merged") void reload();
        return;
      }
      if (Date.now() >= deadline) {
        setNotice(t.taughtStillPending);
        setNoticeTone("warn");
        return;
      }
      pollTimer.current = setTimeout(() => {
        void tick();
      }, TEACH_POLL_INTERVAL_MS);
    };
    pollTimer.current = setTimeout(() => {
      void tick();
    }, TEACH_POLL_INTERVAL_MS);
  }, [adapter, describeTeachOutcome, reload, t.taughtStillPending]);
  const run = (0, import_react66.useCallback)(async (op, successNotice) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    setNoticeTone("good");
    try {
      await op();
      await reload();
      if (successNotice) setNotice(successNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errorGeneric);
    } finally {
      setBusy(false);
    }
  }, [reload, t.errorGeneric]);
  const panelId = (0, import_react66.useId)();
  const buildReport = (0, import_react66.useCallback)(() => buildEvermindDiagnostics({
    data,
    projectName,
    host,
    targets,
    probe: probeResult,
    analysis,
    error,
    now: Date.now()
  }), [data, projectName, host, targets, probeResult, analysis, error]);
  const diagnostics = useDiagnosticsCopy({
    buildReport,
    onCopy: adapter.copyText,
    onManualFallback: () => setTab("maintain")
  });
  if (!loaded) return /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(Section, { "aria-busy": true, children: /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: { margin: 0, color: C.text2, fontSize: "0.82rem" }, children: t.loading }) });
  const seeded = !!data?.seeded;
  const frozen = data?.mode === "offline-frozen";
  const inherited = !!data?.inherited;
  const quarantined = !!data?.quarantinedAt;
  const quarantineReason = data?.quarantineReason?.trim() || "";
  const nextAction = data ? evermindNextAction({
    seeded: data.seeded,
    inferenceEnabled: data.inferenceEnabled,
    mode: data.mode,
    pending: data.pending,
    teacherModel: data.teacherModel,
    quarantinedAt: data.quarantinedAt,
    recent: data.recent,
    eval: data.eval,
    probe: probeResult
  }) : null;
  const scopeName = projectName?.trim();
  const Header = /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("header", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { "aria-hidden": true, style: { fontSize: "1.05rem" }, children: "\u{1F9E0}" }),
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("h3", { style: { margin: 0, fontSize: "0.95rem", fontWeight: 700, color: C.text }, children: t.title }),
    scopeName && /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("span", { style: { fontSize: "0.8rem", color: C.text2 }, title: scopeName, children: [
      "\xB7 ",
      scopeName
    ] }),
    !loadFailed && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: pill(seeded), children: seeded ? t.statusSeeded(data?.version ?? 0) : t.statusUnseeded }),
    !loadFailed && seeded && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(RegressionChip, { t, evalPoint: data?.eval ?? null }),
    !loadFailed && quarantined && /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("span", { style: quarantinePill, title: t.quarantinedHint(quarantineReason), children: [
      "\u26A0 ",
      t.quarantinedBadge
    ] }),
    diagnostics.copied && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { role: "status", style: { fontSize: "0.72rem", color: C.accent }, children: t.diagnosticsCopied }),
    /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("span", { style: { marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)(
        "button",
        {
          type: "button",
          onClick: () => void diagnostics.copy(),
          style: { ...ghostBtn, marginLeft: 0, fontSize: "0.72rem", display: "inline-flex", alignItems: "center", gap: 4 },
          title: t.diagnosticsCta,
          "aria-label": t.diagnosticsCta,
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { "aria-hidden": true, children: diagnostics.copied ? "\u2713" : "\u29C9" }),
            t.diagnosticsTitle
          ]
        }
      ),
      showHeaderRefresh && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("button", { type: "button", onClick: () => void reload(), disabled: busy, style: { ...ghostBtn, marginLeft: 0 }, title: t.refresh, "aria-label": t.refresh, children: "\u21BB" })
    ] })
  ] });
  if (loadFailed) {
    return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)(Section, { "aria-label": t.title, children: [
      Header,
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: { margin: 0, fontSize: "0.8rem", lineHeight: 1.5, color: C.danger }, role: "alert", children: t.errorGeneric }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("button", { type: "button", onClick: () => void reload(), disabled: busy, style: primaryBtn(busy), children: t.refresh })
    ] });
  }
  const tabs = [];
  if (data && seeded && !inherited) {
    const head = data;
    tabs.push({
      id: "teach",
      label: t.tabTeach,
      // The queue depth belongs here: "3 waiting" is a prompt to press Learn now, and
      // it is the one number that changes while you are on another tab.
      ...head.pending > 0 ? { badge: String(head.pending), badgeTone: "info" } : {},
      content: /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)(import_jsx_runtime82.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
          TeacherPicker,
          {
            t,
            canManage,
            busy,
            opts: teacherOpts,
            value: head.teacherModel ?? "",
            onChange: (m) => run(() => adapter.setTeacher(m || null))
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
          TeachBox,
          {
            t,
            busy,
            validating,
            teacherModel: head.teacherModel ?? "",
            prompt: teachPrompt,
            text: teachText,
            onPrompt: setTeachPrompt,
            onText: setTeachText,
            onTeach: () => run(
              async () => {
                const task = teachPrompt.trim();
                const body = teachText.trim();
                const result = head.teacherModel && body.length < 20 && task.length >= 20 ? await adapter.teach(task, task) : await adapter.teach(body, task || void 0);
                setTeachText("");
                setTeachPrompt("");
                if (result?.contributionId) trackTeach(result.contributionId);
              },
              t.taught
            ),
            onValidate: () => runValidate(head.teacherModel ? teachPrompt : teachPrompt.trim() || teachText)
          }
        ),
        validateResult && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(ValidateResults, { t, result: validateResult, onClear: clearValidate }),
        canManage && /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
            "button",
            {
              type: "button",
              disabled: busy || frozen,
              onClick: () => run(async () => {
                const r = await adapter.flush();
                setNotice(r.merged > 0 ? t.flushedN(r.merged, r.version) : t.flushedNone);
              }, void 0),
              style: primaryBtn(busy || frozen),
              children: busy ? t.flushing : t.flushCta
            }
          ),
          head.pending > 0 && /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("span", { style: { fontSize: "0.74rem", color: C.text2 }, children: [
            t.pendingLabel,
            ": ",
            head.pending
          ] })
        ] }),
        canManage && adapter.importMemory && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
          ImportBox,
          {
            t,
            busy,
            frozen,
            onImport: () => run(async () => {
              const report = await adapter.importMemory();
              if (!report) return;
              setNotice(
                report.absorbed > 0 ? t.importDone(report.absorbed, report.version, report.compacted, (report.bytesSaved / 1024).toFixed(1)) : t.importNothing
              );
            })
          }
        )
      ] })
    });
    if (adapter.probe) {
      const refused = probeResult ? !probeResult.ready : false;
      tabs.push({
        id: "test",
        label: t.tabTest,
        // A failed readiness check follows you to the other tabs. A refusal you can only
        // see while standing on the tab that found it is a refusal you forget.
        ...refused ? { badge: "!", badgeTone: "bad" } : {},
        content: /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
          EvermindTestBench,
          {
            t,
            disabled: !canManage || busy,
            onProbe: (p) => adapter.probe(p),
            result: probeResult,
            onResult: setProbeResult
          }
        )
      });
    }
    if (canManage && adapter.analyze) {
      const issues = analysis?.findings.length ?? 0;
      tabs.push({
        id: "check",
        label: t.tabCheck,
        ...issues > 0 ? { badge: String(issues), badgeTone: "bad" } : {},
        content: /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
          EvermindAnalyzer,
          {
            t,
            disabled: busy,
            onAnalyze: () => adapter.analyze(),
            ...adapter.applyFindings ? { onApply: (f) => adapter.applyFindings(f) } : {},
            onRepaired: () => void reload(),
            analysis,
            onAnalysis: setAnalysis
          }
        )
      });
    }
    tabs.push({
      id: "maintain",
      label: t.tabMaintain,
      content: /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)(import_jsx_runtime82.Fragment, { children: [
        canManage && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
          EvermindMaintenance,
          {
            t,
            disabled: busy,
            seedModels,
            ...adapter.reseed ? {
              onReseed: (slug) => run(async () => {
                const r = await adapter.reseed(slug);
                setNotice(t.reseedDone(r.version));
              })
            } : {},
            ...adapter.reindex ? {
              onReindex: () => run(async () => {
                const r = await adapter.reindex();
                setNotice(t.reindexDone(r.reindexed));
              })
            } : {},
            ...adapter.cleanup ? {
              onCleanup: () => run(async () => {
                const r = await adapter.cleanup();
                setNotice(t.cleanupDone(r.discarded, r.cachedAnswers));
              })
            } : {}
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(EvermindDiagnostics, { t, disabled: busy, copy: diagnostics })
      ] })
    });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)(Section, { "aria-label": t.title, children: [
    Header,
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: { margin: 0, fontSize: "0.8rem", lineHeight: 1.5, color: C.text2 }, children: t.description }),
    !canManage && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: { margin: 0, fontSize: "0.72rem", color: C.text2, fontStyle: "italic" }, children: t.managerOnlyHint }),
    inherited && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
      "p",
      {
        style: { margin: 0, fontSize: "0.72rem", lineHeight: 1.5, color: C.text2, fontStyle: "italic" },
        role: "note",
        children: t.inheritedHint
      }
    ),
    quarantined && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: warnBox, role: "alert", children: t.quarantinedHint(quarantineReason) }),
    !loadFailed && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(CodingGateNote, { gate: data?.codingGate, t }),
    nextAction && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(NextActionCard, { action: nextAction, canAct: canManage && !busy && !inherited, onAction: () => {
      if (nextAction.id === "test") setTab("test");
      else if (nextAction.id === "teacher" || nextAction.id === "merge" || nextAction.id === "learn") setTab("teach");
      else if (nextAction.id === "check") setTab("check");
      else if (nextAction.id === "enable") void run(() => adapter.setInference(true));
    } }),
    targets && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(TargetsList, { t, targets }),
    inherited ? (
      // INHERITED — read-only. This build has no `project_evermind` row of its own;
      // it is displaying its container project's. Every write endpoint keeps exact-id
      // semantics, so a seed/toggle/teach issued here would post to a row that does
      // not exist: zero rows updated, HTTP OK, nothing changes, and the panel keeps
      // rendering the container's unchanged stats. Rendering the stats WITHOUT the
      // controls is the honest surface — the model is genuinely shared and genuinely
      // shown; it is just not managed from here.
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(StatRow, { t, data })
    ) : !seeded ? /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
      SeedControls,
      {
        t,
        canManage,
        busy,
        models: seedModels,
        selectedSlug,
        onSelect: setSelectedSlug,
        onSeed: () => selectedSlug && run(() => adapter.seedFromModel(selectedSlug))
      }
    ) : /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)(import_jsx_runtime82.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(StatRow, { t, data }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
        ToggleRow,
        {
          label: t.inferenceLabel,
          hint: t.inferenceHint,
          on: !!data?.inferenceEnabled,
          onText: t.on,
          offText: t.off,
          disabled: !canManage || busy,
          onToggle: () => run(() => adapter.setInference(!data?.inferenceEnabled))
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
        ToggleRow,
        {
          label: t.learningLabel,
          hint: t.learningHint,
          on: !frozen,
          onText: t.connected,
          offText: t.frozen,
          disabled: !canManage || busy,
          onToggle: () => run(() => adapter.setMode(frozen ? "connected" : "offline-frozen"))
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
        SurfaceTabs,
        {
          tabs,
          activeId: tabs.some((x) => x.id === tab) ? tab : tabs[0]?.id ?? "teach",
          onSelect: setTab,
          label: t.tabsLabel,
          idPrefix: `ev${panelId}`
        }
      ),
      showRecent && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(RecentList, { t, entries: data?.recent ?? [] })
    ] }),
    notice && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: { margin: 0, fontSize: "0.74rem", lineHeight: 1.5, color: noticeTone === "warn" ? C.warnText : C.accent }, role: "status", children: notice }),
    error && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: { margin: 0, fontSize: "0.76rem", color: C.danger }, role: "alert", children: error })
  ] });
}
function NextActionCard({ action, canAct, onAction }) {
  const color = action.tone === "danger" ? C.danger : action.tone === "attention" ? C.warnText : action.tone === "good" ? C.accent : C.text2;
  const actionable = !["seed", "none"].includes(action.id);
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("section", { "aria-label": "Recommended next action", style: { display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "6px 12px", alignItems: "center", padding: "11px 12px", border: `1px solid ${color}`, borderRadius: 10, background: C.surface2 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: { gridColumn: "1 / -1", color, fontSize: "0.62rem", fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase" }, children: "Recommended next action" }),
    /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { minWidth: 0 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("strong", { style: { display: "block", color: C.text, fontSize: "0.82rem" }, children: action.title }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: { margin: "3px 0 0", color: C.text2, fontSize: "0.72rem", lineHeight: 1.45 }, children: action.detail }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("small", { style: { display: "block", marginTop: 5, color, fontSize: "0.66rem", fontWeight: 700 }, children: [
        "Go to: ",
        action.destination
      ] })
    ] }),
    actionable && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("button", { type: "button", disabled: !canAct, onClick: onAction, style: { border: `1px solid ${color}`, borderRadius: 8, padding: "7px 10px", background: "transparent", color, fontSize: "0.7rem", fontWeight: 800, cursor: canAct ? "pointer" : "not-allowed", opacity: canAct ? 1 : 0.55 }, children: action.cta })
  ] });
}
function RegressionChip({ t, evalPoint }) {
  if (!evalPoint || !(evalPoint.baseLoss > 0)) return null;
  const frac = evalPoint.delta / evalPoint.baseLoss;
  const pct = Math.abs(frac) * 100;
  const tone = pct < 0.5 ? "flat" : frac > 0 ? "up" : "down";
  const arrow = tone === "up" ? "\u25B2" : tone === "down" ? "\u25BC" : "\u2248";
  const color = tone === "up" ? "#22c55e" : tone === "down" ? "#f87171" : C.text2;
  const label = tone === "flat" ? t.evalFlat : t.evalDelta(pct.toFixed(1));
  const title = t.evalTooltip(evalPoint.version, evalPoint.baseLoss.toFixed(3), evalPoint.newLoss.toFixed(3), evalPoint.evalSize);
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)(
    "span",
    {
      title,
      "aria-label": title,
      style: {
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        fontSize: 11,
        fontWeight: 700,
        color,
        border: `1px solid ${color}`,
        borderRadius: 999,
        padding: "2px 8px"
      },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { "aria-hidden": true, children: arrow }),
        label
      ]
    }
  );
}
function Section({ children, ...rest }) {
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
    "section",
    {
      ...rest,
      style: {
        border: `1px solid ${C.border}`,
        borderRadius: 10,
        background: C.surface,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10
      },
      children
    }
  );
}
function SeedControls({
  t,
  canManage,
  busy,
  models,
  selectedSlug,
  onSelect,
  onSeed
}) {
  if (!canManage) return /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: italic, children: t.notSetUp });
  if (models.length === 0) return /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: italic, children: t.noModels });
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 8 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("label", { style: fieldLabel, children: t.pickModelLabel }),
    /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("select", { value: selectedSlug, onChange: (e) => onSelect(e.target.value), disabled: busy, style: { ...select, flex: "1 1 200px" }, children: models.map((m) => /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("option", { value: m.slug, style: optionStyle, children: m.name }, m.slug)) }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("button", { type: "button", onClick: onSeed, disabled: busy || !selectedSlug, style: primaryBtn(busy || !selectedSlug), children: busy ? t.working : t.enableCta })
    ] })
  ] });
}
function StatRow({ t, data }) {
  const last = data.lastLearnedAt ? t.formatWhen(new Date(data.lastLearnedAt).getTime()) : t.neverLearned;
  const stats = [
    { label: t.versionLabel, value: `v${data.version}` },
    { label: t.contributionsLabel, value: String(data.contributions) },
    { label: t.pendingLabel, value: String(data.pending) },
    { label: t.lastLearnedLabel, value: last }
  ];
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(88px, 1fr))", gap: 8 }, children: stats.map((s) => /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px" }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { fontSize: "0.66rem", textTransform: "uppercase", letterSpacing: "0.04em", color: C.text2 }, children: s.label }),
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { fontSize: "0.9rem", fontWeight: 700, color: C.text, marginTop: 2, wordBreak: "break-word" }, children: s.value })
  ] }, s.label)) });
}
function ToggleRow({
  label,
  hint,
  on,
  disabled,
  onToggle,
  onText,
  offText
}) {
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { display: "flex", gap: 10, alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap" }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { flex: "1 1 200px", minWidth: 0 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: fieldTitle, children: label }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: fieldHint, children: hint })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(
      "button",
      {
        type: "button",
        onClick: onToggle,
        disabled,
        "aria-pressed": on,
        style: {
          padding: "6px 14px",
          fontSize: "0.78rem",
          fontWeight: 700,
          borderRadius: 999,
          border: `1px solid ${on ? C.accent : C.border}`,
          background: on ? C.accent : C.surface2,
          color: on ? "#fff" : C.text2,
          cursor: disabled ? "not-allowed" : "pointer",
          whiteSpace: "nowrap",
          opacity: disabled ? 0.7 : 1
        },
        children: on ? onText : offText
      }
    )
  ] });
}
function TeacherPicker({
  t,
  canManage,
  busy,
  opts,
  value,
  onChange
}) {
  const models = opts?.models ?? [];
  const options = value && !models.includes(value) ? [value, ...models] : models;
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: fieldTitle, children: t.teacherLabel }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: fieldHint, children: t.teacherHint })
    ] }),
    !canManage ? /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { ...select, color: C.text2 }, children: value || t.teacherNone }) : opts && !opts.isPaid ? /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: italic, children: t.teacherPaidOnly }) : /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("select", { value, onChange: (e) => onChange(e.target.value), disabled: busy, "aria-label": t.teacherLabel, style: { ...select, maxWidth: 340 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("option", { value: "", style: optionStyle, children: t.teacherNone }),
      options.map((m) => /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("option", { value: m, style: optionStyle, children: m }, m))
    ] }),
    value && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { fontSize: "0.72rem", lineHeight: 1.4, color: C.accent, background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 6, padding: "6px 8px" }, children: t.teacherActiveHint(value) })
  ] });
}
function TeachBox({
  t,
  busy,
  validating,
  prompt,
  text,
  onPrompt,
  onText,
  onTeach,
  onValidate,
  teacherModel
}) {
  const teaching = !!teacherModel;
  const canTeach = teaching ? prompt.trim().length >= 20 : text.trim().length >= 20;
  const canValidate = (teaching ? prompt : prompt.trim() || text).trim().length >= 3;
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: sectionBlock, children: [
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: fieldTitle, children: teaching ? t.teachTeacherTitle : t.teachTitle }),
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: fieldHint, children: teaching ? t.teachTeacherHint(teacherModel) : t.teachHint }),
    teaching ? /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("textarea", { value: prompt, onChange: (e) => onPrompt(e.target.value), disabled: busy, placeholder: t.teachTaskPlaceholder, rows: 3, style: { ...select, width: "100%", resize: "vertical", fontFamily: "inherit" } }) : /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)(import_jsx_runtime82.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("input", { value: prompt, onChange: (e) => onPrompt(e.target.value), disabled: busy, placeholder: t.teachPromptPlaceholder, style: { ...select, width: "100%" } }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("textarea", { value: text, onChange: (e) => onText(e.target.value), disabled: busy, placeholder: t.teachTextPlaceholder, rows: 3, style: { ...select, width: "100%", resize: "vertical", fontFamily: "inherit" } })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("button", { type: "button", onClick: onTeach, disabled: busy || !canTeach, style: primaryBtn(busy || !canTeach), children: busy ? t.teaching : teaching ? t.teachTeacherCta : t.teachCta }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("button", { type: "button", onClick: onValidate, disabled: busy || validating || !canValidate, style: secondaryBtn(busy || validating || !canValidate), title: t.validateHint, children: validating ? t.validating : t.validateCta })
    ] })
  ] });
}
function ImportBox({ t, busy, frozen, onImport }) {
  const disabled = busy || frozen;
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: sectionBlock, children: [
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: fieldTitle, children: t.importTitle }),
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: fieldHint, children: t.importHint }),
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("button", { type: "button", onClick: onImport, disabled, style: { ...secondaryBtn(disabled), alignSelf: "flex-start" }, children: busy ? t.importing : t.importCta })
  ] });
}
function ValidateResults({ t, result, onClear }) {
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px 12px" }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: { ...fieldTitle, flex: 1, minWidth: 0 }, children: t.validateResultTitle(result.prompt) }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: { fontSize: "0.64rem", fontWeight: 600, color: C.text2, border: `1px solid ${C.border}`, borderRadius: 999, padding: "1px 8px" }, children: t.validateMethod(result.method) }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("button", { type: "button", onClick: onClear, style: { ...ghostBtn, marginLeft: 0 }, children: t.validateClear })
    ] }),
    result.matches.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: italic, children: t.validateEmpty }) : /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("ul", { style: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }, children: result.matches.map((m) => {
      const primary = m.id === result.primaryId;
      const pct = Math.round(m.score * 100);
      return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("li", { style: { display: "flex", flexDirection: "column", gap: 4, border: `1px solid ${primary ? C.accent : C.border}`, borderRadius: 6, padding: "6px 8px", background: C.surface }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
          primary && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: tag(false), children: t.validatePrimaryBadge }),
          /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: { fontSize: "0.68rem", color: C.text2 }, children: t.versionTag(m.version) }),
          /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: { marginLeft: "auto", fontSize: "0.68rem", fontWeight: 700, color: C.accent }, children: t.validateScore(pct) })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { height: 4, borderRadius: 999, background: C.border, overflow: "hidden" }, children: /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { width: `${pct}%`, height: "100%", background: C.accent } }) }),
        m.prompt && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { fontSize: "0.74rem", fontWeight: 600, color: C.text, wordBreak: "break-word" }, children: m.prompt }),
        m.text && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { fontSize: "0.72rem", color: C.text2, lineHeight: 1.4, wordBreak: "break-word", whiteSpace: "pre-wrap", maxHeight: 54, overflow: "hidden" }, children: m.text })
      ] }, m.id);
    }) })
  ] });
}
function TargetsList({ t, targets }) {
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: sectionBlock, children: [
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: fieldTitle, children: t.targetsTitle }),
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: fieldHint, children: t.targetsHint }),
    targets.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: italic, children: t.targetsEmpty }) : /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("ul", { style: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }, children: targets.map((tg, i) => /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)(
      "li",
      {
        style: { background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" },
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: tag(false), children: i === 0 ? t.targetSelfBadge : t.targetBuildBadge }),
          /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: { fontSize: "0.78rem", fontWeight: 600, color: C.text, wordBreak: "break-word", minWidth: 0 }, children: tg.name }),
          /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: { fontSize: "0.68rem", color: C.text2 }, children: t.targetProjectId(tg.projectId) }),
          /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("span", { style: { marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: targetChip, children: tg.seeded ? t.targetSeeded(tg.version) : t.targetUnseeded }),
            /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: targetChip, children: tg.mode === "connected" ? t.targetConnected : t.targetFrozen }),
            tg.inferenceEnabled && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: { ...targetChip, color: C.accent, borderColor: C.accent }, children: t.targetInferenceOn })
          ] })
        ]
      },
      tg.projectId
    )) })
  ] });
}
function RecentList({ t, entries }) {
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: sectionBlock, children: [
    /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: fieldTitle, children: t.inspectTitle }),
    entries.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("p", { style: italic, children: t.inspectEmpty }) : /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("ul", { style: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }, children: entries.map((e) => /* @__PURE__ */ (0, import_jsx_runtime82.jsx)(RecentRow, { t, entry: e }, e.id)) })
  ] });
}
function RecentRow({ t, entry }) {
  const [open, setOpen] = (0, import_react66.useState)(false);
  const status = evermindLearnedStatus(entry);
  const faulted = status.state === "fault";
  const body = entry.kind === "delta" ? t.deltaEntry : faulted ? "" : entry.text ?? "";
  const hasDetail = entry.kind !== "delta" && (!!entry.prompt || !!entry.text || faulted);
  return /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("li", { style: { background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", display: "flex", flexDirection: "column", gap: 3 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: tag(entry.kind === "delta"), children: entry.kind === "delta" ? t.kindDelta : t.kindText }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: { fontSize: "0.68rem", color: C.text2 }, children: t.versionTag(entry.version) }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: { fontSize: "0.68rem", color: C.text2 }, children: t.weightTag(entry.weight) }),
      faulted && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: faultTag, children: t.notDistilled }),
      status.state === "distilled" && status.teacherModel && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: { fontSize: "0.68rem", color: C.text2 }, children: t.distilledBy(status.teacherModel) }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("span", { style: { marginLeft: "auto", fontSize: "0.68rem", color: C.text2 }, children: t.formatWhen(entry.at) })
    ] }),
    entry.prompt && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { fontSize: "0.76rem", fontWeight: 600, color: C.text, wordBreak: "break-word" }, children: entry.prompt }),
    open ? /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 6, marginTop: 2 }, children: faulted ? /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { fontSize: "0.74rem", color: C.text2, lineHeight: 1.5 }, children: t.teacherFault(status.teacherModel ?? "", status.reason) }) : entry.text && /* @__PURE__ */ (0, import_jsx_runtime82.jsxs)("div", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { fontSize: "0.62rem", textTransform: "uppercase", letterSpacing: "0.04em", color: C.text2 }, children: t.detailTextLabel }),
      /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { fontSize: "0.74rem", color: C.text, lineHeight: 1.5, wordBreak: "break-word", whiteSpace: "pre-wrap" }, children: entry.text })
    ] }) }) : body && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("div", { style: { fontSize: "0.74rem", color: C.text2, lineHeight: 1.45, wordBreak: "break-word", whiteSpace: "pre-wrap", maxHeight: 72, overflow: "hidden" }, children: body }),
    hasDetail && /* @__PURE__ */ (0, import_jsx_runtime82.jsx)("button", { type: "button", onClick: () => setOpen((v) => !v), style: { ...linkBtn, alignSelf: "flex-start" }, children: open ? t.hideDetail : t.viewDetail })
  ] });
}
var faultTag = {
  fontSize: "0.6rem",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  padding: "1px 6px",
  borderRadius: 5,
  color: C.warnText,
  background: C.warnBg,
  border: `1px solid ${C.warnBorder}`
};
var quarantinePill = {
  fontSize: 11,
  fontWeight: 700,
  padding: "2px 8px",
  borderRadius: 999,
  color: C.warnText,
  background: C.warnBg,
  border: `1px solid ${C.warnBorder}`,
  whiteSpace: "nowrap"
};
var targetChip = {
  fontSize: "0.64rem",
  fontWeight: 600,
  padding: "1px 7px",
  borderRadius: 999,
  border: `1px solid ${C.border}`,
  background: C.surface,
  color: C.text2,
  whiteSpace: "nowrap"
};

// src/evermind/restAdapter.ts
function publishedEvermindModels(rows) {
  return (rows ?? []).filter((m) => typeof m.slug === "string" && !!m.baseModel?.startsWith("evermind/")).map((m) => ({ slug: m.slug, name: m.name?.trim() || m.slug }));
}
function resolveTeacherOptions(models, plan) {
  const isPaid = models?.canUseFrontierModels === true || planIsPaid(plan);
  return { models: models?.teacherModels ?? (isPaid ? models?.codingModels ?? [] : []), isPaid };
}
function planIsPaid(snapshot) {
  const effective = snapshot?.plan?.effective;
  return typeof effective === "string" && effective !== "free";
}
var json = (body) => JSON.stringify(body);
function createEvermindRestAdapter(opts) {
  const { request: req, projectId } = opts;
  const base = `/api/projects/${projectId}/evermind`;
  const post = (path, body, expectedErrors) => req(`${base}${path}`, {
    method: "POST",
    ...body === void 0 ? {} : { body: json(body) },
    ...expectedErrors ? { expectedErrors } : {}
  });
  const patch = (path, body, expectedErrors) => req(`${base}${path}`, {
    method: "PATCH",
    body: json(body),
    ...expectedErrors ? { expectedErrors } : {}
  }).then(() => void 0);
  const adapter = {
    loadData: () => req(`${base}/contributions`),
    loadSeedModels: async () => publishedEvermindModels((await req("/api/llm/models")).models),
    loadTeacherOptions: async () => {
      const [models, plan] = await Promise.all([
        req("/llm/v1/models"),
        req("/api/consumption").catch(() => null)
      ]);
      return resolveTeacherOptions(models, plan);
    },
    seedFromModel: (slug) => post(`/seed-from-model`, { slug }).then(() => void 0),
    setInference: (enabled) => patch("/inference", { enabled }, [422]),
    setMode: (mode) => patch("/mode", { mode }),
    setTeacher: (model) => patch("/teacher", { model }),
    // The POST only means "queued" — the teacher runs later in the coordinator's debounced
    // merge — so hand the console the contribution id and let it poll the status door.
    teach: (text, prompt) => post("/learn-text", { text, ...prompt ? { prompt } : {} }).then((r) => r.contributionId ? { contributionId: r.contributionId } : {}),
    teachStatus: (contributionId) => req(`${base}/contribution/${contributionId}`),
    flush: () => post("/flush").then((r) => ({ merged: r.merged ?? 0, version: r.version ?? 0 })),
    validate: (prompt) => post("/validate", { prompt }),
    loadTargets: () => req(`${base}/targets`).then((r) => r.targets ?? []),
    probe: (prompt) => post("/probe", prompt ? { prompt } : {}, [409, 422]),
    reseed: (slug) => post("/reseed", slug ? { slug } : {}).then((r) => ({ version: r.version ?? 0 })),
    reindex: () => post("/reindex", void 0, [409, 503]).then((r) => ({ reindexed: r.reindexed ?? 0, skipped: r.skipped ?? 0, version: r.version ?? 0 })),
    cleanup: () => post("/cleanup").then((r) => ({ discarded: r.discarded ?? 0, cachedAnswers: r.cachedAnswers ?? 0 })),
    analyze: () => post("/analyze", {}, [402]),
    applyFindings: (findings) => post("/analyze", { apply: true, findings }, [400, 402])
  };
  if (opts.copyText) adapter.copyText = opts.copyText;
  const { pickMemory, compactMemory } = opts;
  if (pickMemory && compactMemory) {
    adapter.importMemory = async () => {
      const picked = await pickMemory();
      if (!picked || picked.entries.length === 0) return null;
      const entries = picked.entries.map(({ path: _localPath, ...entry }) => entry);
      const res = await post("/extract-memories", {
        entries,
        persistProjectFacts: true,
        ...picked.importId ? { syncProjectFacts: true } : {}
      });
      const comp = await compactMemory({
        files: groupAbsorbed(picked, res.absorbed),
        version: res.version,
        ...res.projectFactDelivery === "outbox" && picked.importId ? { importId: picked.importId } : {}
      });
      return {
        fileName: picked.fileName,
        absorbed: res.absorbed.length,
        skipped: res.skipped.length,
        merged: res.merged,
        version: res.version,
        compacted: comp.compacted,
        bytesSaved: comp.bytesSaved
      };
    };
  }
  return adapter;
}
function groupAbsorbed(picked, absorbed) {
  const keep = new Set(absorbed);
  const byPath = /* @__PURE__ */ new Map();
  for (const e of picked.entries) {
    if (!keep.has(e.key)) continue;
    const p = e.path ?? picked.path;
    byPath.set(p, [...byPath.get(p) ?? [], e.key]);
  }
  return [...byPath].map(([path, absorbedKeys]) => ({ path, absorbedKeys }));
}
async function loadEvermindBuilds(request2) {
  const rows = await request2("/api/ide-projects");
  return (rows ?? []).filter((r) => r.modality === "evermind" || r.modality === "llm");
}
function preferredEvermindBuild(builds, pick2 = {}) {
  const { current, resolvedProjectId, activeProjectId } = pick2;
  if (current != null && builds.some((b) => b.storageProjectId === current)) return current;
  const resolved = resolvedProjectId ?? activeProjectId;
  const preferred = builds.find((b) => b.storageProjectId === resolved) ?? builds.find((b) => activeProjectId != null && b.containerProjectId === activeProjectId) ?? builds[0];
  return preferred?.storageProjectId ?? null;
}

// src/index.ts
var import_builderforce_brain_embedded45 = require("@seanhogg/builderforce-brain-embedded");

// src/evermind/labelBundle.ts
var STATIC_KEYS = [
  "title",
  "description",
  "loading",
  "managerOnlyHint",
  "statusUnseeded",
  "pickModelLabel",
  "noModels",
  "notSetUp",
  "enableCta",
  "working",
  "versionLabel",
  "contributionsLabel",
  "pendingLabel",
  "lastLearnedLabel",
  "neverLearned",
  "inferenceLabel",
  "inferenceHint",
  "learningLabel",
  "learningHint",
  "on",
  "off",
  "connected",
  "frozen",
  "teacherLabel",
  "teacherHint",
  "teacherNone",
  "teacherPaidOnly",
  "teachTitle",
  "teachHint",
  "teachPromptPlaceholder",
  "teachTextPlaceholder",
  "teachCta",
  "teaching",
  "taught",
  "taughtDropped",
  "taughtStillPending",
  "flushCta",
  "flushing",
  "flushedNone",
  "inspectTitle",
  "inspectEmpty",
  "kindText",
  "kindDelta",
  "deltaEntry",
  "refresh",
  "errorGeneric",
  "importTitle",
  "importHint",
  "importCta",
  "importing",
  "importNothing",
  "quarantinedBadge",
  "targetsTitle",
  "targetsHint",
  "targetsEmpty",
  "targetSelfBadge",
  "targetBuildBadge",
  "targetUnseeded",
  "targetInferenceOn",
  "targetConnected",
  "targetFrozen",
  "testTitle",
  "testHint",
  "testPlaceholder",
  "testRunCta",
  "testReadinessCta",
  "testRunning",
  "testResultPrompt",
  "testServable",
  "testRefused",
  "testEmptyOutput",
  "testVerdictReady",
  "testVerdictNotReady",
  "maintenanceTitle",
  "maintenanceHint",
  "reseedLabel",
  "reseedHint",
  "reseedCta",
  "reseedConfirm",
  "reseedStarterOption",
  "reindexLabel",
  "reindexHint",
  "reindexCta",
  "cleanupLabel",
  "cleanupHint",
  "cleanupCta",
  "cleanupConfirm",
  "analyzeTitle",
  "analyzeHint",
  "analyzeCta",
  "analyzing",
  "analyzeCorrectionLabel",
  "analyzeSelectAll",
  "analyzeSelectNone",
  "analyzeApplying",
  "tabsLabel",
  "tabTeach",
  "tabTest",
  "tabCheck",
  "tabMaintain",
  "diagnosticsTitle",
  "diagnosticsHint",
  "diagnosticsCta",
  "diagnosticsCopied",
  "diagnosticsShow",
  "diagnosticsHide",
  "diagnosticsManualHint"
];
function evermindLabelsFromBundle(bundle, prefix = "ev.") {
  const s = (key) => bundle[`${prefix}${key}`];
  const out = {};
  for (const k of STATIC_KEYS) {
    const v = s(k);
    if (v != null) out[k] = v;
  }
  const seeded = s("statusSeeded");
  if (seeded) out.statusSeeded = (version) => fill(seeded, { version });
  const flushedN = s("flushedN");
  if (flushedN) out.flushedN = (merged, version) => fill(flushedN, { merged, version });
  const importDone = s("importDone");
  if (importDone) out.importDone = (absorbed, version, compacted, savedKb) => fill(importDone, { absorbed, version, compacted, savedKb });
  const quarantinedHint = s("quarantinedHint");
  if (quarantinedHint) out.quarantinedHint = (reason) => fill(quarantinedHint, { reason });
  const targetSeeded = s("targetSeeded");
  if (targetSeeded) out.targetSeeded = (version) => fill(targetSeeded, { version });
  const targetProjectId = s("targetProjectId");
  if (targetProjectId) out.targetProjectId = (id) => fill(targetProjectId, { id });
  const taughtDistilled = s("taughtDistilled");
  if (taughtDistilled) out.taughtDistilled = (model, version) => fill(taughtDistilled, { model, version });
  const taughtSelf = s("taughtSelf");
  if (taughtSelf) out.taughtSelf = (version) => fill(taughtSelf, { version });
  const taughtTeacherFault = s("taughtTeacherFault");
  if (taughtTeacherFault) out.taughtTeacherFault = (model, reason) => fill(taughtTeacherFault, { model, reason });
  return out;
}

// src/project360/Project360View.tsx
var import_react67 = require("react");

// src/project360/sunburstGeometry.ts
var VIEWBOX = 320;
var CX = 160;
var CY = 160;
var R_CENTER = 46;
var R_INNER_0 = 48;
var R_INNER_1 = 96;
var R_OUTER_0 = 100;
var R_OUTER_1 = 150;
function polar(r, angleDeg) {
  const a = (angleDeg - 90) * Math.PI / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
}
function sector(rInner, rOuter, startDeg, endDeg) {
  const large = endDeg - startDeg > 180 ? 1 : 0;
  const [ox0, oy0] = polar(rOuter, startDeg);
  const [ox1, oy1] = polar(rOuter, endDeg);
  const [ix1, iy1] = polar(rInner, endDeg);
  const [ix0, iy0] = polar(rInner, startDeg);
  return [
    `M${ox0.toFixed(2)},${oy0.toFixed(2)}`,
    `A${rOuter},${rOuter} 0 ${large} 1 ${ox1.toFixed(2)},${oy1.toFixed(2)}`,
    `L${ix1.toFixed(2)},${iy1.toFixed(2)}`,
    `A${rInner},${rInner} 0 ${large} 0 ${ix0.toFixed(2)},${iy0.toFixed(2)}`,
    "Z"
  ].join(" ");
}
function labelAt(r, angleDeg) {
  const [x, y] = polar(r, angleDeg);
  return { x, y };
}
function twoLines(label) {
  if (label.length <= 9) return [label];
  const mid = label.indexOf(" ", Math.floor(label.length / 2) - 3);
  if (mid > 0) return [label.slice(0, mid), label.slice(mid + 1)];
  return [label];
}
function slice(startDeg, spanDeg, index, count2) {
  const each = spanDeg / (count2 || 1);
  const from = startDeg + index * each;
  return [from, from + each];
}
function padSlice(startDeg, endDeg, padDeg) {
  if (endDeg - startDeg <= padDeg * 2) {
    const mid = (startDeg + endDeg) / 2;
    return [mid, mid];
  }
  return [startDeg + padDeg, endDeg - padDeg];
}
var ARC_PAD_DEG = 0.6;

// src/project360/Sunburst.tsx
var import_jsx_runtime83 = require("react/jsx-runtime");
function Sunburst({ pillars, dimensions, overall, selected, onSelect, ariaLabel }) {
  const nPillars = pillars.length || 1;
  const pillarSpan = 360 / nPillars;
  const dimsByPillar = pillars.map((p) => dimensions.filter((d) => d.pillar === p.key));
  return /* @__PURE__ */ (0, import_jsx_runtime83.jsxs)(
    "svg",
    {
      className: "bf-360-wheel",
      viewBox: `0 0 ${VIEWBOX} ${VIEWBOX}`,
      role: "img",
      "aria-label": ariaLabel ?? "Project 360 health wheel",
      children: [
        pillars.map((pillar, pi) => {
          const [pStart, pEnd] = slice(0, 360, pi, nPillars);
          const pMid = (pStart + pEnd) / 2;
          const dims = dimsByPillar[pi];
          const pLabel = labelAt((R_INNER_0 + R_INNER_1) / 2, pMid);
          return /* @__PURE__ */ (0, import_jsx_runtime83.jsxs)("g", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime83.jsx)(
              "path",
              {
                d: sector(R_INNER_0, R_INNER_1, ...padSlice(pStart, pEnd, ARC_PAD_DEG)),
                fill: pillar.color,
                fillOpacity: 0.9,
                className: "bf-360-arc bf-360-arc--pillar"
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime83.jsx)(
              "text",
              {
                x: pLabel.x,
                y: pLabel.y,
                className: "bf-360-arc-label bf-360-arc-label--pillar",
                textAnchor: "middle",
                dominantBaseline: "central",
                children: pillar.label
              }
            ),
            dims.map((dim, di) => {
              const [dStart, dEnd] = slice(pStart, pillarSpan, di, dims.length);
              const dMid = (dStart + dEnd) / 2;
              const isSel = selected === dim.key;
              const lab = labelAt((R_OUTER_0 + R_OUTER_1) / 2, dMid);
              const lines = twoLines(dim.label);
              return /* @__PURE__ */ (0, import_jsx_runtime83.jsxs)(
                "g",
                {
                  className: "bf-360-arc-group",
                  onClick: () => onSelect?.(isSel ? null : dim.key),
                  role: "button",
                  "aria-pressed": isSel,
                  "aria-label": `${dim.label}: ${dim.score} of 100`,
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime83.jsx)(
                      "path",
                      {
                        d: sector(R_OUTER_0, R_OUTER_1, ...padSlice(dStart, dEnd, ARC_PAD_DEG)),
                        fill: dim.color,
                        fillOpacity: isSel ? 1 : 0.82,
                        className: `bf-360-arc bf-360-arc--dim${isSel ? " is-selected" : ""}`
                      }
                    ),
                    /* @__PURE__ */ (0, import_jsx_runtime83.jsx)(
                      "text",
                      {
                        x: lab.x,
                        y: lab.y,
                        className: "bf-360-arc-label",
                        textAnchor: "middle",
                        dominantBaseline: "central",
                        children: lines.map((ln, li) => /* @__PURE__ */ (0, import_jsx_runtime83.jsx)("tspan", { x: lab.x, dy: li === 0 ? lines.length > 1 ? "-0.5em" : "0" : "1em", children: ln }, li))
                      }
                    )
                  ]
                },
                dim.key
              );
            })
          ] }, pillar.key);
        }),
        /* @__PURE__ */ (0, import_jsx_runtime83.jsx)("circle", { cx: CX, cy: CY, r: R_CENTER, className: "bf-360-center", onClick: () => onSelect?.(null), role: "button", "aria-label": "Clear selection" }),
        /* @__PURE__ */ (0, import_jsx_runtime83.jsx)("circle", { cx: CX, cy: CY, r: R_CENTER, fill: "none", stroke: overall.color, strokeWidth: 3, className: "bf-360-center-ring" }),
        /* @__PURE__ */ (0, import_jsx_runtime83.jsx)("text", { x: CX, y: CY - 8, className: "bf-360-center-score", textAnchor: "middle", dominantBaseline: "central", fill: overall.color, children: overall.score }),
        /* @__PURE__ */ (0, import_jsx_runtime83.jsx)("text", { x: CX, y: CY + 14, className: "bf-360-center-label", textAnchor: "middle", dominantBaseline: "central", children: "HEALTH" })
      ]
    }
  );
}

// src/project360/types.ts
var DEFAULT_PROJECT360_LABELS = {
  title: "Project 360",
  subtitle: "The whole picture \u2014 health, gaps, and who is moving the work.",
  overall: "Overall health",
  progress: "Progress",
  refresh: "Refresh",
  openBoard: "Open board",
  improveAll: "Improve with Brain",
  connecting: "Loading Project 360\u2026",
  loadError: "Couldn't load Project 360",
  noData: "No tasks yet",
  noDataHint: "Add tasks to this project to see its health, gaps, and team activity.",
  missingItems: "Missing items \u2014 improve health",
  noGaps: "No gaps found. This project is in good shape.",
  workforce: "Who's working / idle",
  noWorkforce: "Nobody is assigned to this project yet.",
  allDimensions: "All dimensions",
  counts_open: "open",
  counts_blocked: "blocked",
  counts_overdue: "overdue",
  counts_running: "running",
  status_working: "Working",
  status_awaiting: "Awaiting input",
  status_blocked: "Blocked",
  status_idle: "Idle",
  status_available: "Available",
  member_run: "Run",
  member_open: "Open",
  improveSeedIntro: "Here is my project\u2019s Project 360 health check. Help me work through these gaps, highest impact first."
};

// src/project360/Project360View.tsx
var import_jsx_runtime84 = require("react/jsx-runtime");
var STATUS_ORDER = ["working", "awaiting", "blocked", "idle", "available"];
function Project360View({ data, loading, error, labels, onAction, onRefresh }) {
  const L = (0, import_react67.useMemo)(() => ({ ...DEFAULT_PROJECT360_LABELS, ...labels ?? {} }), [labels]);
  const [selected, setSelected] = (0, import_react67.useState)(null);
  const sortedWorkforce = (0, import_react67.useMemo)(
    () => [...data?.workforce ?? []].sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)),
    [data?.workforce]
  );
  if (error) {
    return /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-state", children: [
      /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("div", { className: "bf-360-state__title", children: L.loadError }),
      /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("div", { className: "bf-360-state__hint", children: error }),
      onRefresh && /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("button", { className: "bf-btn", onClick: onRefresh, children: L.refresh })
    ] });
  }
  if (!data || loading) {
    return /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-state", children: [
      /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("div", { className: "bf-360-spinner" }),
      L.connecting
    ] });
  }
  const { project, overall, counts, pillars, dimensions, gaps, workforce, hasData } = data;
  const selectedDim = selected ? dimensions.find((d) => d.key === selected) ?? null : null;
  const shownGaps = selectedDim ? gaps.filter((g) => g.dimension === selected) : gaps;
  const improveAll = () => {
    if (!gaps.length) return;
    const lines = gaps.map((g) => `- ${g.title}`).join("\n");
    onAction?.({
      kind: "brain",
      label: L.improveAll,
      text: `${L.improveSeedIntro}

Project: "${project.name}" (overall health ${overall.score}/100).
Gaps:
${lines}`
    });
  };
  return /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360", children: [
    /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("header", { className: "bf-360-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-head__id", children: [
        /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { className: "bf-360-head__title", children: project.name }),
        project.key && /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { className: "bf-360-head__key", children: project.key })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("div", { className: "bf-360-head__spacer" }),
      /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("button", { className: "bf-btn", onClick: () => onAction?.({ kind: "board", label: L.openBoard }), children: L.openBoard }),
      gaps.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("button", { className: "bf-btn bf-btn--primary", onClick: improveAll, children: L.improveAll }),
      onRefresh && /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("button", { className: "bf-btn bf-btn--icon", title: L.refresh, "aria-label": L.refresh, onClick: onRefresh, children: "\u27F3" })
    ] }),
    !hasData ? /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-state", children: [
      /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("div", { className: "bf-360-state__title", children: L.noData }),
      /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("div", { className: "bf-360-state__hint", children: L.noDataHint }),
      /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("button", { className: "bf-btn", onClick: () => onAction?.({ kind: "board", label: L.openBoard }), children: L.openBoard })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-grid", children: [
      /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("section", { className: "bf-360-col bf-360-col--wheel", children: [
        /* @__PURE__ */ (0, import_jsx_runtime84.jsx)(
          Sunburst,
          {
            pillars,
            dimensions,
            overall,
            selected,
            onSelect: setSelected,
            ariaLabel: `${project.name} health wheel`
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-overall", children: [
          /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("div", { className: "bf-360-progress", "aria-label": `${L.progress} ${overall.progressPct}%`, children: /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("div", { className: "bf-360-progress__fill", style: { width: `${overall.progressPct}%`, background: overall.color } }) }),
          /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-progress__label", children: [
            L.progress,
            ": ",
            overall.progressPct,
            "%"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-counts", children: [
            /* @__PURE__ */ (0, import_jsx_runtime84.jsx)(Count, { n: counts.open, label: L.counts_open }),
            /* @__PURE__ */ (0, import_jsx_runtime84.jsx)(Count, { n: counts.blocked, label: L.counts_blocked, tone: counts.blocked ? "warn" : void 0 }),
            /* @__PURE__ */ (0, import_jsx_runtime84.jsx)(Count, { n: counts.overdue, label: L.counts_overdue, tone: counts.overdue ? "bad" : void 0 }),
            /* @__PURE__ */ (0, import_jsx_runtime84.jsx)(Count, { n: counts.activeRuns, label: L.counts_running, tone: counts.activeRuns ? "good" : void 0 })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("section", { className: "bf-360-col bf-360-col--detail", children: [
        /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-legend-head", children: [
          /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { children: selectedDim ? selectedDim.label : L.allDimensions }),
          selectedDim && /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("button", { className: "bf-360-clear", onClick: () => setSelected(null), children: [
            L.allDimensions,
            " \u2715"
          ] })
        ] }),
        selectedDim ? /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-dim-detail", children: [
          /* @__PURE__ */ (0, import_jsx_runtime84.jsx)(ScoreDot, { score: selectedDim.score, color: selectedDim.color }),
          /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("div", { className: "bf-360-dim-detail__summary", children: selectedDim.summary })
        ] }) : /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("ul", { className: "bf-360-dim-list", children: dimensions.map((d) => /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)(
          "button",
          {
            className: "bf-360-dim-row",
            onClick: () => setSelected(d.key),
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime84.jsx)(ScoreDot, { score: d.score, color: d.color }),
              /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { className: "bf-360-dim-row__label", children: d.label }),
              /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { className: "bf-360-dim-row__summary", children: d.summary })
            ]
          }
        ) }, d.key)) })
      ] })
    ] }),
    hasData && /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)(import_jsx_runtime84.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("section", { className: "bf-360-section", children: [
        /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("h3", { className: "bf-360-section__title", children: [
          L.missingItems,
          shownGaps.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { className: "bf-360-section__count", children: shownGaps.length })
        ] }),
        shownGaps.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("p", { className: "bf-360-empty", children: L.noGaps }) : /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("ul", { className: "bf-360-gaps", children: shownGaps.map((g) => /* @__PURE__ */ (0, import_jsx_runtime84.jsx)(GapRow, { gap: g, onAction }, g.id)) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("section", { className: "bf-360-section", children: [
        /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("h3", { className: "bf-360-section__title", children: [
          L.workforce,
          workforce.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { className: "bf-360-section__count", children: workforce.length })
        ] }),
        workforce.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("p", { className: "bf-360-empty", children: L.noWorkforce }) : /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("ul", { className: "bf-360-people", children: sortedWorkforce.map((m) => /* @__PURE__ */ (0, import_jsx_runtime84.jsx)(MemberRow, { member: m, labels: L, onAction }, m.ref)) })
      ] })
    ] })
  ] });
}
function Count({ n: n2, label, tone }) {
  return /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("span", { className: `bf-360-count${tone ? ` bf-360-count--${tone}` : ""}`, children: [
    /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("b", { children: n2 }),
    " ",
    label
  ] });
}
function ScoreDot({ score, color }) {
  return /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { className: "bf-360-scoredot", style: { borderColor: color, color }, children: score });
}
function GapRow({ gap, onAction }) {
  return /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("li", { className: `bf-360-gap bf-360-gap--${gap.severity}`, children: [
    /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { className: `bf-360-sev bf-360-sev--${gap.severity}`, "aria-hidden": true }),
    /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-gap__body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("div", { className: "bf-360-gap__title", children: gap.title }),
      gap.detail && /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("div", { className: "bf-360-gap__detail", children: gap.detail })
    ] }),
    gap.action && /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("button", { className: "bf-btn bf-360-gap__cta", onClick: () => onAction?.(gap.action), children: gap.action.label })
  ] });
}
function MemberRow({ member, labels, onAction }) {
  const statusLabel = {
    working: labels.status_working,
    awaiting: labels.status_awaiting,
    blocked: labels.status_blocked,
    idle: labels.status_idle,
    available: labels.status_available
  }[member.status];
  const task = member.taskId != null ? { id: member.taskId, key: member.taskKey, title: member.taskTitle ?? "", taskType: member.taskType } : void 0;
  return /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("li", { className: "bf-360-person", children: [
    /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { className: `bf-360-dot bf-360-dot--${member.status}`, title: statusLabel, "aria-label": statusLabel }),
    /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-person__body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-person__top", children: [
        /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { className: "bf-360-person__name", children: member.name }),
        /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { className: `bf-360-kind bf-360-kind--${member.kind}`, children: member.kind }),
        /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("span", { className: "bf-360-person__status", children: statusLabel })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("div", { className: "bf-360-person__reason", children: member.reason })
    ] }),
    task && /* @__PURE__ */ (0, import_jsx_runtime84.jsxs)("div", { className: "bf-360-person__actions", children: [
      (member.status === "idle" || member.status === "available") && member.kind !== "human" && /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("button", { className: "bf-btn bf-360-person__btn", onClick: () => onAction?.({ kind: "run-task", label: labels.member_run, task }), children: labels.member_run }),
      /* @__PURE__ */ (0, import_jsx_runtime84.jsx)("button", { className: "bf-btn bf-360-person__btn", onClick: () => onAction?.({ kind: "open-task", label: labels.member_open, task }), children: labels.member_open })
    ] })
  ] });
}

// src/projectList/ProjectListView.tsx
var import_react68 = require("react");

// src/projectList/types.ts
var DEFAULT_PROJECT_LIST_LABELS = {
  refresh: "Refresh",
  connecting: "Loading\u2026",
  loadError: "Couldn't load this page",
  empty: "Nothing here yet",
  emptyHint: "",
  items: "items"
};

// src/projectList/ProjectListView.tsx
var import_jsx_runtime85 = require("react/jsx-runtime");
function ProjectListView({ title, subtitle, data, loading, error, labels, onAction, onRefresh }) {
  const L = (0, import_react68.useMemo)(() => ({ ...DEFAULT_PROJECT_LIST_LABELS, ...labels ?? {} }), [labels]);
  const header = /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("header", { className: "bf-list-head", children: [
    /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("div", { className: "bf-list-head__id", children: [
      /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("span", { className: "bf-list-head__title", children: title }),
      data && /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("span", { className: "bf-list-head__count", children: [
        data.total,
        " ",
        L.items
      ] })
    ] }),
    subtitle && /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("div", { className: "bf-list-head__sub", children: subtitle }),
    /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("div", { className: "bf-list-head__spacer" }),
    onRefresh && /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("button", { className: "bf-btn bf-btn--icon", title: L.refresh, "aria-label": L.refresh, onClick: onRefresh, children: "\u27F3" })
  ] });
  if (error) {
    return /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("div", { className: "bf-list", children: [
      header,
      /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("div", { className: "bf-360-state", children: [
        /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("div", { className: "bf-360-state__title", children: L.loadError }),
        /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("div", { className: "bf-360-state__hint", children: error }),
        onRefresh && /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("button", { className: "bf-btn", onClick: onRefresh, children: L.refresh })
      ] })
    ] });
  }
  if (!data || loading) {
    return /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("div", { className: "bf-list", children: [
      header,
      /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("div", { className: "bf-360-state", children: [
        /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("div", { className: "bf-360-spinner" }),
        L.connecting
      ] })
    ] });
  }
  if (data.total === 0) {
    return /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("div", { className: "bf-list", children: [
      header,
      /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("div", { className: "bf-360-state", children: [
        /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("div", { className: "bf-360-state__title", children: L.empty }),
        L.emptyHint && /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("div", { className: "bf-360-state__hint", children: L.emptyHint })
      ] })
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("div", { className: "bf-list", children: [
    header,
    data.groups.filter((g) => g.items.length > 0).map((g) => /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("section", { className: "bf-list-group", children: [
      /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("h3", { className: "bf-list-group__title", children: [
        /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("span", { className: `bf-list-group__dot bf-list-tone--${g.tone ?? "default"}`, "aria-hidden": true }),
        g.label,
        /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("span", { className: "bf-360-section__count", children: g.items.length })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("ul", { className: "bf-list-rows", children: g.items.map((it) => /* @__PURE__ */ (0, import_jsx_runtime85.jsx)(Row2, { item: it, onAction }, it.id)) })
    ] }, g.key))
  ] });
}
function Row2({ item, onAction }) {
  const act = item.action;
  const clickable = !!act && !!onAction;
  return /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("li", { className: "bf-list-row", children: /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)(
    "button",
    {
      className: "bf-list-row__main",
      disabled: !clickable,
      onClick: clickable ? () => onAction(act) : void 0,
      title: clickable ? act.label : void 0,
      children: [
        item.key && /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("span", { className: "bf-list-row__key", children: item.key }),
        /* @__PURE__ */ (0, import_jsx_runtime85.jsxs)("span", { className: "bf-list-row__body", children: [
          /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("span", { className: "bf-list-row__title", children: item.title }),
          item.subtitle && /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("span", { className: "bf-list-row__sub", children: item.subtitle })
        ] }),
        item.badges && item.badges.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("span", { className: "bf-list-row__badges", children: item.badges.map((b, i) => /* @__PURE__ */ (0, import_jsx_runtime85.jsx)("span", { className: `bf-list-badge bf-list-tone--${b.tone ?? "default"}`, children: b.label }, i)) })
      ]
    }
  ) });
}

// src/composer/BrainComposer.tsx
var import_react83 = require("react");

// src/workStatus/consumptionSnapshot.ts
var TTL_MS = 6e4;
var cache = null;
var inFlight = null;
var listeners2 = /* @__PURE__ */ new Set();
function fetchConsumptionSnapshot(request2, forceRefresh = false) {
  if (!forceRefresh && cache && Date.now() - cache.ts < TTL_MS) return Promise.resolve(cache.data);
  if (!forceRefresh && inFlight) return inFlight;
  inFlight = request2("/api/consumption").then((data) => {
    cache = { ts: Date.now(), data };
    for (const l of listeners2) l(data);
    return data;
  }).catch(() => null).finally(() => {
    inFlight = null;
  });
  return inFlight;
}
function invalidateConsumptionSnapshot() {
  cache = null;
}
function cachedConsumptionSnapshot() {
  return cache?.data ?? null;
}
function subscribeConsumptionSnapshot(listener) {
  listeners2.add(listener);
  return () => {
    listeners2.delete(listener);
  };
}

// src/workStatus/useConsumptionSnapshot.ts
var import_react69 = require("react");
function useConsumptionSnapshot(request2) {
  const [snapshot, setSnapshot] = (0, import_react69.useState)(cachedConsumptionSnapshot());
  (0, import_react69.useEffect)(() => {
    if (!request2) return void 0;
    let alive = true;
    const off = subscribeConsumptionSnapshot((s) => {
      if (alive && s) setSnapshot(s);
    });
    void fetchConsumptionSnapshot(request2).then((s) => {
      if (alive && s) setSnapshot(s);
    });
    return () => {
      alive = false;
      off();
    };
  }, [request2]);
  return snapshot;
}

// src/workStatus/labels.ts
var DEFAULT_WORK_STATUS_LABELS = {
  loading: "Loading account\u2026",
  account: "Account",
  plan: "Plan",
  resets: "Resets",
  limitsLifted: "limits lifted",
  limitsLiftedHint: "You are a superadmin operator, so every limit is lifted for you \u2014 the plan\u2019s own limits still apply to its members.",
  usage: "Usage",
  usageEmpty: "No usage meters for this plan.",
  unlimited: "Unlimited",
  meterOf: "{used} / {limit} {unit}",
  upgrade: "Upgrade",
  managePlan: "Manage plan",
  billing: { past_due: "Past due", canceled: "Canceled", trialing: "Trial", incomplete: "Incomplete" },
  plans: { free: "Free", pro: "Pro", teams: "Teams", enterprise: "Enterprise" },
  meters: {
    ai_credits: "AI credits",
    cloud_runs: "Cloud runs",
    container_minutes: "Container minutes",
    ingestion: "Ingestion",
    error_events: "Error events",
    outbound_fetches: "Outbound fetches",
    feedback_submissions: "Feedback",
    replay_recordings: "Recordings"
  },
  units: { credits: "credits", minutes: "minutes", bytes: "bytes", runs: "runs", events: "events", fetches: "fetches", submissions: "submissions", recordings: "recordings" },
  evermind: "Evermind",
  evermindVersion: "v{version}",
  evermindLearning: "Learning",
  evermindFrozen: "Not learning",
  evermindAnswersOn: "Answers on",
  evermindAnswersOff: "Answers off",
  evermindHint: "Learning: this project\u2019s chats teach its Evermind. Answers: whether the Evermind may answer for a paid model. Change both in the Evermind view."
};
function workStatusLabels(overrides) {
  if (!overrides) return DEFAULT_WORK_STATUS_LABELS;
  const d = DEFAULT_WORK_STATUS_LABELS;
  return {
    ...d,
    ...overrides,
    billing: { ...d.billing, ...overrides.billing },
    plans: { ...d.plans, ...overrides.plans },
    meters: { ...d.meters, ...overrides.meters },
    units: { ...d.units, ...overrides.units }
  };
}
function labelForKey(map, key) {
  return map[key] ?? key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}
function workStatusLabelsFrom(lookup) {
  const d = DEFAULT_WORK_STATUS_LABELS;
  return {
    ...stringsFrom(d, lookup),
    billing: stringsFrom(d.billing, lookup, "billing."),
    plans: stringsFrom(d.plans, lookup, "plans."),
    meters: stringsFrom(d.meters, lookup, "meters."),
    units: stringsFrom(d.units, lookup, "units.")
  };
}

// src/workStatus/relativeTime.ts
function relativeFuture(iso, locale, now = Date.now()) {
  if (!iso) return null;
  const ms = Date.parse(iso) - now;
  if (!Number.isFinite(ms)) return null;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const minutes = Math.max(0, Math.round(ms / 6e4));
  if (minutes < 60) return rtf.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 48) return rtf.format(hours, "hour");
  return rtf.format(Math.round(hours / 24), "day");
}

// src/workStatus/AccountStatus.tsx
var import_jsx_runtime86 = require("react/jsx-runtime");
function AccountStatus({ snapshot, labels, locale, onUpgrade }) {
  const free = !planIsPaid(snapshot);
  const billing = snapshot.plan.billingStatus;
  const reset = relativeFuture(snapshot.period?.resetsAt, locale);
  const num2 = (n2) => n2.toLocaleString(locale);
  return /* @__PURE__ */ (0, import_jsx_runtime86.jsxs)("div", { className: "bf-acct", children: [
    /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("div", { className: "bf-pmenu__group", children: labels.account }),
    /* @__PURE__ */ (0, import_jsx_runtime86.jsxs)("div", { className: "bf-acct__row", children: [
      /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("span", { className: "bf-acct__k", children: labels.plan }),
      /* @__PURE__ */ (0, import_jsx_runtime86.jsxs)("span", { className: "bf-acct__v", children: [
        labelForKey(labels.plans, snapshot.plan.effective),
        billing && billing !== "active" && billing !== "none" ? ` \xB7 ${labelForKey(labels.billing, billing)}` : "",
        snapshot.limitsLiftedBySuperadmin && /* @__PURE__ */ (0, import_jsx_runtime86.jsxs)("span", { className: "bf-acct__note", title: labels.limitsLiftedHint, children: [
          " \xB7 ",
          labels.limitsLifted
        ] })
      ] })
    ] }),
    reset && /* @__PURE__ */ (0, import_jsx_runtime86.jsxs)("div", { className: "bf-acct__row", children: [
      /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("span", { className: "bf-acct__k", children: labels.resets }),
      /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("span", { className: "bf-acct__v", children: reset })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("div", { className: "bf-pmenu__group", children: labels.usage }),
    snapshot.meters.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("div", { className: "bf-pmenu__desc", children: labels.usageEmpty }),
    snapshot.meters.map((m) => {
      const pct = m.unlimited ? null : Math.max(0, Math.min(100, Math.round(m.percentUsed)));
      return /* @__PURE__ */ (0, import_jsx_runtime86.jsxs)("div", { className: "bf-acct__meter", children: [
        /* @__PURE__ */ (0, import_jsx_runtime86.jsxs)("div", { className: "bf-acct__row bf-acct__row--flush", children: [
          /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("span", { className: "bf-acct__k", children: labelForKey(labels.meters, m.key) }),
          /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("span", { className: "bf-acct__v", children: pct == null ? labels.unlimited : `${pct}%` })
        ] }),
        pct != null && /* @__PURE__ */ (0, import_jsx_runtime86.jsxs)(import_jsx_runtime86.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("div", { className: "bf-acct__bar", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("div", { className: "bf-acct__bar-fill", style: { width: `${pct}%` } }) }),
          /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("div", { className: "bf-acct__meta", children: fill(labels.meterOf, { used: num2(m.used), limit: num2(m.limit), unit: labelForKey(labels.units, m.unit) }) })
        ] })
      ] }, m.key);
    }),
    onUpgrade && /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("button", { type: "button", className: "bf-pmenu__item", onClick: () => onUpgrade(free ? "pricing" : "billing"), children: /* @__PURE__ */ (0, import_jsx_runtime86.jsx)("span", { className: "bf-pmenu__lbl", children: free ? labels.upgrade : labels.managePlan }) })
  ] });
}

// src/workStatus/EvermindStatus.tsx
var import_react70 = require("react");
var import_jsx_runtime87 = require("react/jsx-runtime");
function EvermindStatus({ request: request2, projectId, labels }) {
  const [head, setHead] = (0, import_react70.useState)(null);
  (0, import_react70.useEffect)(() => {
    if (projectId == null) {
      setHead(null);
      return void 0;
    }
    let alive = true;
    request2(`/api/projects/${projectId}/evermind/head`).then((h) => {
      if (alive) setHead(h);
    }).catch(() => {
      if (alive) setHead(null);
    });
    return () => {
      alive = false;
    };
  }, [request2, projectId]);
  if (!head || head.version < 1) return null;
  const learning = head.mode === "connected";
  return /* @__PURE__ */ (0, import_jsx_runtime87.jsxs)("div", { className: "bf-acct__row bf-evstatus", title: labels.evermindHint, children: [
    /* @__PURE__ */ (0, import_jsx_runtime87.jsxs)("span", { className: "bf-acct__k", children: [
      /* @__PURE__ */ (0, import_jsx_runtime87.jsx)("span", { "aria-hidden": true, children: "\u{1F9E0} " }),
      labels.evermind,
      " ",
      fill(labels.evermindVersion, { version: String(head.version) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime87.jsxs)("span", { className: "bf-acct__v", children: [
      /* @__PURE__ */ (0, import_jsx_runtime87.jsx)("span", { className: `bf-evstatus__dot${learning ? " is-on" : ""}`, "aria-hidden": true }),
      learning ? labels.evermindLearning : labels.evermindFrozen,
      " \xB7 ",
      head.inferenceEnabled ? labels.evermindAnswersOn : labels.evermindAnswersOff
    ] })
  ] });
}

// src/workStatus/WorkStatusPanel.tsx
var import_jsx_runtime88 = require("react/jsx-runtime");
function WorkStatusPanel({ request: request2, projectId, labels: overrides, locale, onUpgrade }) {
  const labels = workStatusLabels(overrides);
  const snapshot = useConsumptionSnapshot(request2);
  if (!snapshot) return /* @__PURE__ */ (0, import_jsx_runtime88.jsx)("div", { className: "bf-pmenu__desc", children: labels.loading });
  const upgrade = onUpgrade ? (target) => {
    invalidateConsumptionSnapshot();
    onUpgrade(target);
  } : void 0;
  return /* @__PURE__ */ (0, import_jsx_runtime88.jsxs)(import_jsx_runtime88.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime88.jsx)(AccountStatus, { snapshot, labels, locale, onUpgrade: upgrade }),
    /* @__PURE__ */ (0, import_jsx_runtime88.jsx)(EvermindStatus, { request: request2, projectId, labels })
  ] });
}

// src/workStatus/WorkSpendPanel.tsx
var import_jsx_runtime89 = require("react/jsx-runtime");
var SPEND_PERIOD_DAYS = 30;
function WorkSpendPanel({ request: request2, labels: overrides, loadingLabel, locale }) {
  const labels = spendLabels(overrides);
  const snapshot = useConsumptionSnapshot(request2);
  if (!snapshot) return /* @__PURE__ */ (0, import_jsx_runtime89.jsx)("div", { className: "bf-pmenu__desc", children: loadingLabel });
  return /* @__PURE__ */ (0, import_jsx_runtime89.jsxs)(import_jsx_runtime89.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime89.jsx)("div", { className: "bf-pmenu__group", children: fill(labels.periodHeading, { days: String(SPEND_PERIOD_DAYS) }) }),
    snapshot.spendSavings ? /* @__PURE__ */ (0, import_jsx_runtime89.jsx)(SpendBreakdown, { summary: snapshot.spendSavings, labels, locale }) : /* @__PURE__ */ (0, import_jsx_runtime89.jsx)("div", { className: "bf-pmenu__desc", children: fill(labels.spent, { amount: formatUsd(0, locale) }) })
  ] });
}

// src/connections/ConnectionRow.tsx
var import_react72 = require("react");

// src/connections/types.ts
var DEFAULT_CONNECTIONS_LABELS = {
  heading: "Connected accounts",
  empty: "No provider accounts connected.",
  loadFailed: "Could not load connected accounts.",
  unavailable: "Connected accounts are not available from here.",
  authOauth: "Subscription",
  authApiKey: "API key",
  healthOk: "Working",
  healthCapacity: "Usage limit reached \u2014 add credits or wait for the reset",
  healthNotEntitled: "Signed in, but the plan does not cover this model",
  healthRejected: "Sign-in expired \u2014 reconnect",
  healthUnresolved: "Credential could not be read \u2014 reconnect",
  test: "Test",
  testing: "Testing\u2026",
  testOk: "Connection works",
  reconnect: "Reconnect",
  pasteHint: "Sign in on the page that opened, then paste the code it shows.",
  pastePlaceholder: "Paste code",
  finish: "Finish",
  finishing: "Finishing\u2026",
  cancel: "Cancel",
  deviceHint: "Approve in your browser \u2014 the page shows code {code}.",
  reconnected: "Reconnected",
  errDenied: "The connection was declined.",
  errExpired: "That code expired \u2014 reconnect again.",
  errStart: "Could not start reconnecting.",
  errFailed: "Could not reconnect."
};
function connectionsLabels(overrides) {
  return overrides ? { ...DEFAULT_CONNECTIONS_LABELS, ...overrides } : DEFAULT_CONNECTIONS_LABELS;
}
function connectionsLabelsFrom(lookup) {
  return stringsFrom(DEFAULT_CONNECTIONS_LABELS, lookup);
}
var HEALTH_LABEL = {
  ok: "healthOk",
  capacity: "healthCapacity",
  not_entitled: "healthNotEntitled",
  rejected: "healthRejected",
  unresolved: "healthUnresolved"
};
function healthLabel(health, labels) {
  return labels[HEALTH_LABEL[health]];
}

// src/connections/useProviderReconnect.ts
var import_react71 = require("react");

// src/connections/reconnectFlow.ts
var REASONS = ["unavailable", "denied", "expired", "failed"];
function failureOf(error) {
  const reason = error?.reason;
  if (reason === "cancelled") return null;
  const detail = error?.detail;
  return {
    reason: REASONS.includes(reason) ? reason : "failed",
    detail: typeof detail === "string" && detail ? detail : error instanceof Error && !reason ? error.message : null
  };
}
var IDLE = { phase: "idle", userCode: null, code: "", failure: null, connected: 0 };
var ReconnectFlow = class {
  constructor(client, provider) {
    this.client = client;
    this.provider = provider;
  }
  client;
  provider;
  state = IDLE;
  listeners = /* @__PURE__ */ new Set();
  generation = 0;
  started = null;
  abort = null;
  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.state;
  set(patch) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  /** The ONE place a flow is torn down, so every ending leaves the same state. Returns the new generation. */
  reset(patch = {}) {
    this.generation += 1;
    this.abort?.abort();
    this.abort = null;
    this.started = null;
    this.set({ phase: "idle", userCode: null, code: "", ...patch });
    return this.generation;
  }
  succeed() {
    this.reset({ failure: null, connected: this.state.connected + 1 });
  }
  setCode = (code) => this.set({ code });
  /** Run the connect. Resolves true once the gateway stored the connection. */
  start = async (openUrl) => {
    const generation = this.reset({ failure: null });
    this.set({ phase: "starting" });
    let begun;
    try {
      begun = await this.client.start(this.provider);
    } catch (error) {
      if (generation === this.generation) this.reset({ failure: failureOf(error) });
      return false;
    }
    if (generation !== this.generation) return false;
    this.started = begun;
    openUrl(begun.authorizeUrl);
    if (begun.grant === "paste") {
      this.set({ phase: "paste" });
      return this.awaitPaste(generation);
    }
    this.set({ phase: "device", userCode: begun.userCode });
    const controller = new AbortController();
    this.abort = controller;
    try {
      await this.client.awaitDevice(this.provider, begun, controller.signal);
    } catch (error) {
      if (generation === this.generation && !controller.signal.aborted) this.reset({ failure: failureOf(error) });
      return false;
    }
    if (generation !== this.generation || controller.signal.aborted) return false;
    this.succeed();
    return true;
  };
  /** For a paste grant `start` resolves when the pasted code is redeemed, or the flow ends otherwise. */
  awaitPaste(generation) {
    return new Promise((resolve) => {
      const before = this.state.connected;
      const off = this.subscribe(() => {
        if (this.state.connected !== before) {
          off();
          resolve(true);
          return;
        }
        if (this.generation !== generation) {
          off();
          resolve(false);
        }
      });
    });
  }
  finish = async () => {
    const begun = this.started;
    const pasted = this.state.code.trim();
    if (!begun || !pasted || this.state.phase !== "paste") return;
    const generation = this.generation;
    this.set({ phase: "finishing", failure: null });
    try {
      await this.client.completePaste(this.provider, pasted, begun.state);
    } catch (error) {
      if (generation !== this.generation) return;
      const why = failureOf(error);
      if (why?.reason === "expired") this.reset({ failure: why });
      else this.set({ phase: "paste", failure: why });
      return;
    }
    if (generation === this.generation) this.succeed();
  };
  cancel = () => {
    this.reset({ failure: null });
  };
};
var flows = /* @__PURE__ */ new WeakMap();
function reconnectFlow(client, provider) {
  let byProvider = flows.get(client);
  if (!byProvider) {
    byProvider = /* @__PURE__ */ new Map();
    flows.set(client, byProvider);
  }
  let flow = byProvider.get(provider);
  if (!flow) {
    flow = new ReconnectFlow(client, provider);
    byProvider.set(provider, flow);
  }
  return flow;
}

// src/connections/useProviderReconnect.ts
function useProviderReconnect(client, provider, { openUrl, onConnected }) {
  const flow = (0, import_react71.useMemo)(() => reconnectFlow(client, provider), [client, provider]);
  const state = (0, import_react71.useSyncExternalStore)(flow.subscribe, flow.snapshot, flow.snapshot);
  const seen = (0, import_react71.useRef)(state.connected);
  const onConnectedRef = (0, import_react71.useRef)(onConnected);
  onConnectedRef.current = onConnected;
  (0, import_react71.useEffect)(() => {
    if (state.connected === seen.current) return;
    seen.current = state.connected;
    onConnectedRef.current?.();
  }, [state.connected]);
  const openUrlRef = (0, import_react71.useRef)(openUrl);
  openUrlRef.current = openUrl;
  const start = (0, import_react71.useCallback)(() => flow.start((url) => openUrlRef.current(url)), [flow]);
  return {
    phase: state.phase,
    userCode: state.userCode,
    code: state.code,
    failure: state.failure,
    setCode: flow.setCode,
    start,
    finish: flow.finish,
    cancel: flow.cancel
  };
}

// src/connections/ConnectionRow.tsx
var import_jsx_runtime90 = require("react/jsx-runtime");
function failureText(failure, labels) {
  switch (failure.reason) {
    case "denied":
      return labels.errDenied;
    case "expired":
      return labels.errExpired;
    case "unavailable":
      return failure.detail ? `${labels.errStart} ${failure.detail}` : labels.errStart;
    default:
      return failure.detail ? `${labels.errFailed} ${failure.detail}` : labels.errFailed;
  }
}
function ConnectionRow({ row, connections, labels, onChanged, onReconnected }) {
  const [testing, setTesting] = (0, import_react72.useState)(false);
  const [note, setNote] = (0, import_react72.useState)(null);
  const reconnect = useProviderReconnect(connections.client, row.provider, {
    openUrl: connections.openUrl,
    onConnected: () => {
      setNote({ ok: true, text: labels.reconnected });
      onReconnected();
    }
  });
  const test = async () => {
    setTesting(true);
    setNote(null);
    try {
      const result = await connections.client.test(row.provider);
      if (result.health) onChanged({ health: result.health });
      setNote(result.ok ? { ok: true, text: labels.testOk } : { ok: false, text: result.message ?? labels.errFailed });
    } catch (error) {
      setNote({ ok: false, text: error instanceof Error ? error.message : labels.errFailed });
    } finally {
      setTesting(false);
    }
  };
  const busy = testing || reconnect.phase === "starting" || reconnect.phase === "finishing";
  const healthy = row.health === "ok";
  return /* @__PURE__ */ (0, import_jsx_runtime90.jsxs)("div", { className: "bf-conn__row", children: [
    /* @__PURE__ */ (0, import_jsx_runtime90.jsxs)("div", { className: "bf-conn__head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("span", { className: `bf-conn__dot${healthy ? " is-ok" : row.health === "capacity" ? " is-warn" : " is-bad"}`, "aria-hidden": "true" }),
      /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("span", { className: "bf-conn__name", children: row.label }),
      /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("span", { className: "bf-conn__kind", children: row.authType === "oauth" ? labels.authOauth : labels.authApiKey })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("div", { className: `bf-conn__health${healthy ? "" : " is-alert"}`, role: "status", children: healthLabel(row.health, labels) }),
    reconnect.phase === "paste" || reconnect.phase === "finishing" ? /* @__PURE__ */ (0, import_jsx_runtime90.jsxs)("div", { className: "bf-conn__flow", children: [
      /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("span", { className: "bf-pmenu__desc", children: labels.pasteHint }),
      /* @__PURE__ */ (0, import_jsx_runtime90.jsxs)("div", { className: "bf-conn__actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime90.jsx)(
          "input",
          {
            className: "bf-pmenu__search bf-conn__input",
            value: reconnect.code,
            onChange: (e) => reconnect.setCode(e.target.value),
            onKeyDown: (e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void reconnect.finish();
              }
            },
            placeholder: labels.pastePlaceholder,
            "aria-label": labels.pastePlaceholder,
            disabled: reconnect.phase === "finishing",
            autoFocus: true
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("button", { type: "button", className: "bf-conn__btn is-primary", disabled: busy || !reconnect.code.trim(), onClick: () => void reconnect.finish(), children: reconnect.phase === "finishing" ? labels.finishing : labels.finish }),
        /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("button", { type: "button", className: "bf-conn__btn", disabled: reconnect.phase === "finishing", onClick: reconnect.cancel, children: labels.cancel })
      ] })
    ] }) : reconnect.phase === "device" ? /* @__PURE__ */ (0, import_jsx_runtime90.jsxs)("div", { className: "bf-conn__flow", children: [
      /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("span", { className: "bf-pmenu__desc", children: fill(labels.deviceHint, { code: reconnect.userCode ?? "\u2026" }) }),
      /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("div", { className: "bf-conn__actions", children: /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("button", { type: "button", className: "bf-conn__btn", onClick: reconnect.cancel, children: labels.cancel }) })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime90.jsxs)("div", { className: "bf-conn__actions", children: [
      /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("button", { type: "button", className: "bf-conn__btn", disabled: busy, onClick: () => void test(), children: testing ? labels.testing : labels.test }),
      row.reconnectable && /* @__PURE__ */ (0, import_jsx_runtime90.jsx)(
        "button",
        {
          type: "button",
          className: `bf-conn__btn${healthy || row.health === "capacity" ? "" : " is-primary"}`,
          disabled: busy,
          onClick: () => {
            setNote(null);
            void reconnect.start();
          },
          children: labels.reconnect
        }
      )
    ] }),
    reconnect.failure && /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("div", { className: "bf-conn__note is-bad", role: "alert", children: failureText(reconnect.failure, labels) }),
    !reconnect.failure && note && /* @__PURE__ */ (0, import_jsx_runtime90.jsx)("div", { className: `bf-conn__note${note.ok ? " is-ok" : " is-bad"}`, role: "status", children: note.text })
  ] });
}

// src/connections/useProviderConnections.ts
var import_react73 = require("react");
function useProviderConnections(client) {
  const [state, setState] = (0, import_react73.useState)({ kind: "loading" });
  const reload = (0, import_react73.useCallback)(async () => {
    try {
      const rows = await client.list();
      setState(rows === null ? { kind: "unavailable" } : { kind: "ready", rows });
    } catch {
      setState({ kind: "failed" });
    }
  }, [client]);
  (0, import_react73.useEffect)(() => {
    void reload();
  }, [reload]);
  const patch = (0, import_react73.useCallback)((provider, change) => {
    setState((prev) => prev.kind === "ready" ? { kind: "ready", rows: prev.rows.map((row) => row.provider === provider ? { ...row, ...change } : row) } : prev);
  }, []);
  return { state, reload, patch };
}

// src/connections/ConnectionsPanel.tsx
var import_jsx_runtime91 = require("react/jsx-runtime");
function ConnectionsPanel({ connections, labels: overrides }) {
  const labels = connectionsLabels(overrides);
  const { state, reload, patch } = useProviderConnections(connections.client);
  return /* @__PURE__ */ (0, import_jsx_runtime91.jsxs)("section", { className: "bf-conn", "aria-label": labels.heading, children: [
    /* @__PURE__ */ (0, import_jsx_runtime91.jsx)("div", { className: "bf-pmenu__group", children: labels.heading }),
    state.kind === "loading" && /* @__PURE__ */ (0, import_jsx_runtime91.jsx)("div", { className: "bf-pmenu__desc bf-conn__pad", children: "\u2026" }),
    state.kind === "failed" && /* @__PURE__ */ (0, import_jsx_runtime91.jsx)("div", { className: "bf-pmenu__desc bf-conn__pad", children: labels.loadFailed }),
    state.kind === "unavailable" && /* @__PURE__ */ (0, import_jsx_runtime91.jsx)("div", { className: "bf-pmenu__desc bf-conn__pad", children: labels.unavailable }),
    state.kind === "ready" && state.rows.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime91.jsx)("div", { className: "bf-pmenu__desc bf-conn__pad", children: labels.empty }),
    state.kind === "ready" && state.rows.map((row) => /* @__PURE__ */ (0, import_jsx_runtime91.jsx)(
      ConnectionRow,
      {
        row,
        connections,
        labels,
        onChanged: (change) => patch(row.provider, change),
        onReconnected: () => void reload()
      },
      row.provider
    ))
  ] });
}

// src/composer/ComposerAddMenu.tsx
var import_react75 = require("react");

// ../design-system/src/react/Icon.tsx
var import_react74 = require("react");

// ../design-system/src/icons/glyphIcons.ts
var GLYPH_ICONS = {
  "minimap": '<rect x="1.5" y="2" width="13" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 10.5 5.5 7l2.3 2.2L11 5.7l3 3" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/>',
  "clean-layout": '<rect x="1.75" y="2" width="4.25" height="4.25" rx=".8" fill="none" stroke="currentColor" stroke-width="1.25"/><rect x="10" y="2" width="4.25" height="4.25" rx=".8" fill="none" stroke="currentColor" stroke-width="1.25"/><rect x="1.75" y="9.75" width="4.25" height="4.25" rx=".8" fill="none" stroke="currentColor" stroke-width="1.25"/><rect x="10" y="9.75" width="4.25" height="4.25" rx=".8" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M8 1v14M1 8h14" stroke="currentColor" stroke-width="1" stroke-dasharray="1.3 1.3"/>',
  "three-d": '<path d="M8 1.4 14 4.6v6.8L8 14.6 2 11.4V4.6z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M2 4.6 8 7.9l6-3.3M8 7.9v6.7" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>',
  /** The conversation surface: a speech bubble. Drawn on the same 16×16 grid as every
   *  other rail command so the surface switcher reads as one control, not three fonts. */
  "chat-surface": '<path d="M2 4.1a1.6 1.6 0 0 1 1.6-1.6h8.8A1.6 1.6 0 0 1 14 4.1v5.3a1.6 1.6 0 0 1-1.6 1.6H6.6L3.4 13.6v-2.6a1.6 1.6 0 0 1-1.4-1.6z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M5.2 6.1h5.6M5.2 8.4h3.4" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  /** The flat board: two connected nodes. The counterpart to `ThreeDIcon` — same objects,
   *  read on a plane instead of in a space. */
  "graph-surface": '<rect x="1.5" y="2" width="5.4" height="4" rx=".9" fill="none" stroke="currentColor" stroke-width="1.25"/><rect x="9.1" y="10" width="5.4" height="4" rx=".9" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M6.9 4h3.4a1.5 1.5 0 0 1 1.5 1.5V10" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>',
  /** The app surface: a window with a play mark in it. Deliberately NOT a bare triangle —
   *  a play glyph beside "Board" and "Room" reads as "start something", and this tab
   *  answers the same question they do: what am I looking at. The frame is the answer. */
  "app-surface": '<rect x="1.6" y="2.6" width="12.8" height="10.8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M1.6 5.6h12.8" stroke="currentColor" stroke-width="1.1"/><path d="M6.6 7.9v3.2l2.9-1.6z" fill="currentColor"/>',
  "depth": '<path d="M8 1.6 14.4 5 8 8.4 1.6 5z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M2.4 8.2 8 11.1l5.6-2.9M2.4 11.4 8 14.3l5.6-2.9" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>',
  /** Marquee-select: a dashed selection box with a pointer at its corner — the gesture the
   *  toggle hands the primary drag to, drawn as the gesture rather than as a cursor. */
  "marquee-select": '<rect x="1.6" y="1.6" width="9.6" height="9.6" rx=".8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2 1.6"/><path d="M8.4 7.6 14.4 10l-2.5.9-.9 2.5z" fill="currentColor" stroke="currentColor" stroke-width=".9" stroke-linejoin="round"/>',
  "layer-guides": '<path d="M8 1.7 14.2 5 8 8.3 1.8 5z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M2.4 8.6 8 11.6l5.6-3" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="1.6 1.4" stroke-linejoin="round"/>',
  "drop-to-layers": '<path d="M8 1.6v6.2m0 0L5.7 5.6M8 7.8l2.3-2.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 9.6 14.2 12.6 8 15.6 1.8 12.6z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/>',
  "zoom-in": '<path d="M8 3.2v9.6M3.2 8h9.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  "zoom-out": '<path d="M3.2 8h9.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  "reset-view": '<path d="M13 8a5 5 0 1 1-1.6-3.7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M13.2 1.9v3h-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Frame the whole board — the phone rail's counterpart to React Flow's fit-view. */
  "fit-view": '<path d="M2 5.6V2.6h3M11 2.6h3v3M14 10.4v3h-3M5 13.4H2v-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><rect x="5.9" y="6.1" width="4.2" height="3.8" rx=".8" fill="none" stroke="currentColor" stroke-width="1.15"/>',
  /** Take the canvas full screen. */
  "fullscreen": '<path d="M2.2 6V2.2h3.8M10 2.2h3.8V6M13.8 10v3.8H10M6 13.8H2.2V10" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Leave full screen — the same corners, folded inwards. */
  "exit-fullscreen": '<path d="M6.2 2.4v3.8H2.4M9.8 2.4v3.8h3.8M13.6 9.8H9.8v3.8M6.2 13.6V9.8H2.4" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>',
  /** The stacked-sheets glyph for a canvas that publishes a file library. */
  "canvas-files": '<path d="M5.4 2.2h4l2.4 2.4v7a1 1 0 0 1-1 1H5.4a1 1 0 0 1-1-1v-8.4a1 1 0 0 1 1-1Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M9.2 2.4v2.4h2.4M6.4 8.2h3.2M6.4 10.2h3.2" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Connected cloud storage — a cloud over a folder, so it reads as "files that
   * are not on this machine" rather than as the session's own file library. */
  "canvas-drive": '<path d="M2.4 12.4V5.1a.9.9 0 0 1 .9-.9h2.9l1.2 1.4h4.3a.9.9 0 0 1 .9.9v5.9a.9.9 0 0 1-.9.9H3.3a.9.9 0 0 1-.9-.9Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M6.5 10.6a1.5 1.5 0 0 1 .3-2.97 2.1 2.1 0 0 1 4 .55 1.3 1.3 0 0 1-.3 2.42Z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>',
  /** An imported whiteboard: a board with sticky notes on it, and an arrow bringing
   *  one across. Deliberately NOT a Miro logo — the glyph names what the panel does
   *  (bring a board over) rather than borrowing another company's mark. */
  "canvas-miro": '<rect x="1.8" y="2.6" width="7.4" height="10.8" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M3.9 5.2h3.2M3.9 7.6h3.2M3.9 10h1.8" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><path d="M11 8h3.3m-1.5-1.6L14.4 8l-1.6 1.6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Connected social accounts: a share node — one source, several destinations,
   *  which is exactly what the panel behind it does. */
  "canvas-social": '<circle cx="11.6" cy="3.6" r="2" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="4.2" cy="8" r="2" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="11.6" cy="12.4" r="2" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M6 7 9.9 4.7M6 9l3.9 2.3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  /** Paid media: rising delivery plus the money that bought it. Deliberately unlike
   *  `canvas-social`'s share graph — the two sit next to each other on the rail
   *  and "post something" and "spend something" must not look like the same button. */
  "canvas-ads": '<path d="M2 13.5h12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><rect x="3" y="9" width="2.6" height="4.5" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="6.7" y="6.5" width="2.6" height="7" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="10.4" y="3.5" width="2.6" height="10" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  /** Step back through the canvas's own history. */
  "undo": '<path d="M3.1 6.4h6.3a3.6 3.6 0 0 1 0 7.2H6.2" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.8 3.5 2.9 6.4l2.9 2.9" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>',
  /** The same arc, mirrored — so the pair reads as one control with two directions. */
  "redo": '<path d="M12.9 6.4H6.6a3.6 3.6 0 0 0 0 7.2h3.2" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.2 3.5l2.9 2.9-2.9 2.9" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>',
  /** The outcome scorecard: measured bars with the trend drawn over them. It names a
   *  READING of this session, which is why it is not an arrow leaving the page. */
  /**
   * A path stepping between the cards on a board — the walkthrough of what was
   * generated. Deliberately not a question mark: this is not help, it is a tour of
   * the person's own work, and a `?` would file it under "I am confused".
   */
  "walkthrough": '<rect x="1.6" y="2.4" width="4.6" height="3.8" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="9.8" y="9.8" width="4.6" height="3.8" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M6.9 4.3h2.2a1.6 1.6 0 0 1 1.6 1.6v4.4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="1.8 1.5"/><circle cx="8.9" cy="11.7" r="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  "outcome-metrics": '<path d="M2 13.6h12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M4.1 13.6v-3.4M8 13.6V7.4M11.9 13.6V9.1" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/><path d="M3.4 6.6 7.2 3.4l2.4 2 3.1-2.6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1.7 1.4"/>',
  /** Diagnostics: a trace being read, not an alarm being raised. The report is usually
   *  clean, and a permanent warning triangle for a clean report is an alarm nobody reads. */
  "diagnostics": '<rect x="1.6" y="2.6" width="12.8" height="10.8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M3.4 8.6h2.2l1.3-2.9 1.6 5 1.1-2.1h2.9" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Start a call about this canvas: a headset, because the room is people talking about
   *  the thing on screen — not a telephone, which names a number rather than a session. */
  "start-call": '<path d="M3.2 9.4V8a4.8 4.8 0 0 1 9.6 0v1.4" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/><rect x="1.7" y="9" width="3" height="4.4" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="11.3" y="9" width="3" height="4.4" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  /** Start a standup: a ring of people around a point — the circle the room seats,
   *  not the headset `start-call` draws. A standup is a shape people make. */
  "standup": '<circle cx="8" cy="8" r="1.4" fill="currentColor"/><circle cx="8" cy="2.6" r="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="13" cy="10.9" r="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="3" cy="10.9" r="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  /** Record a narrated walkthrough: a record dot inside the board's own frame.
   *  Deliberately NOT the headset `start-call` draws — a call is people
   *  talking to each other, a talktrack is one person recording the board. */
  "record-talktrack": '<rect x="1.6" y="2.9" width="12.8" height="9.4" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="7.6" r="2.5" fill="currentColor"/>',
  /** Bring somebody in: a person with a plus. Deliberately NOT the share-node graph
   *  `canvas-social` draws — that one publishes to accounts, this one invites
   *  a human onto this board, and the two must not look like the same button. */
  "share-canvas": '<circle cx="6.2" cy="5.2" r="2.6" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M1.8 13.8a4.4 4.4 0 0 1 8.8 0" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><path d="M12.6 5.4v4.2M14.7 7.5h-4.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** Send it out: a box with something leaving the top of it. Distinct from
   *  `share-canvas`, which brings a person IN to this board — this one puts the
   *  work somewhere strangers can reach, and the two are opposite directions on purpose. */
  /** PROVE: a target, because choosing a proof is choosing which question you are
   *  willing to spend money answering — and every proof states the number that
   *  would stop it. */
  "prove-idea": '<circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.25"/><circle cx="8" cy="8" r="2.6" fill="none" stroke="currentColor" stroke-width="1.25"/><circle cx="8" cy="8" r="1" fill="currentColor"/>',
  /** Put a mark on the board by hand. A nib with its stroke trailing behind it, so the
   *  glyph says "this leaves ink" rather than "this selects something". */
  "draw": '<path d="M10.6 2.5a1.5 1.5 0 0 1 2.12 2.12l-6.4 6.4-2.83.71.71-2.83Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M9.5 3.6l2.12 2.12" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><path d="M2.6 14h10.8" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/>',
  /** Show the board to the room. A screen with a play mark inside it — deliberately NOT
   *  `run`'s bare triangle, because running the board and showing it
   *  running sit in the same group and must not be the same shape. */
  "present": '<rect x="1.9" y="3" width="12.2" height="8.2" rx="1.3" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M6.6 5.9v3.4l3-1.7Z" fill="currentColor"/><path d="M5.6 13.6h4.8" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/>',
  "publish-canvas": '<path d="M2.4 9.9v2.7a1.4 1.4 0 0 0 1.4 1.4h8.4a1.4 1.4 0 0 0 1.4-1.4V9.9" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><path d="M8 10.6V2.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M5.1 5.1 8 2.2l2.9 2.9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Take this board to the surface that runs it. A solid triangle, not an outline: it is
   *  the one control on the command bar that STARTS something, and the difference between
   *  "play" and "step forward" at 16px is whether the shape is filled. */
  "run": '<path d="M4.6 3.1a.7.7 0 0 1 1.06-.6l6.9 4.28a.7.7 0 0 1 0 1.19l-6.9 4.28a.7.7 0 0 1-1.06-.6Z" fill="currentColor"/>',
  /** Fold the session bar down to what the canvas IS DOING. A chevron INTO the row it
   *  collapses, so the direction says where the controls go rather than merely that
   *  something happens. Its opposite is `expand-bar`. */
  "collapse-bar": '<path d="M9.8 4.2 6 8l3.8 3.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 3.4v9.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** Bring the folded controls back. */
  "expand-bar": '<path d="M6.2 4.2 10 8l-3.8 3.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 3.4v9.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** Open the object palette. The board's create action, and now the first command on the
   *  phone's single board rail rather than a `+` character floating on its own.
   *
   *  The plus is INSIDE a card, and that is the whole point: on the rail this button sits
   *  directly above zoom-in, which is a bare plus. Two identical strokes stacked on one
   *  toolbar is a toolbar with one command drawn twice, so this one says what it adds. */
  "add-object": '<rect x="1.8" y="2.6" width="12.4" height="10.8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M8 5.6v5.2M5.4 8.2h5.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  /** Preview — the artifact as its reader sees it. An eye rather than a play triangle: Run
   *  is the triangle on this same bar, and two triangles that mean different things is the
   *  ambiguity the icon set exists to remove. */
  "preview-reading": '<path d="M1.4 8s2.5-4.3 6.6-4.3S14.6 8 14.6 8s-2.5 4.3-6.6 4.3S1.4 8 1.4 8Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><circle cx="8" cy="8" r="1.9" fill="currentColor"/>',
  /** Console — what the artifact SAID while it ran. A prompt caret and a line, the shape
   *  every terminal in the product already uses. */
  "console-reading": '<rect x="1.6" y="2.6" width="12.8" height="10.8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M4.4 6.4 6.6 8.4l-2.2 2M8.6 10.7h3.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Desktop width. */
  "viewport-desktop": '<rect x="1.4" y="2.6" width="13.2" height="8.6" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M5.6 13.6h4.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** Tablet width. */
  "viewport-tablet": '<rect x="3.2" y="1.8" width="9.6" height="12.4" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M6.9 12.2h2.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** Phone width. Narrower than the tablet by more than a stroke, because at 15px two
   *  rounded rectangles a pixel apart are the same icon drawn twice. */
  "viewport-mobile": '<rect x="4.9" y="1.6" width="6.2" height="12.8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M7.4 12.3h1.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** The universal-access glyph used by every canvas that publishes a text outline. */
  "accessible-outline": '<circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.25"/><circle cx="8" cy="3.9" r="1.15" fill="currentColor"/><path d="M4.6 6.1 8 6.9l3.4-.8M8 6.9v3.1l-1.5 3M8 10h1.4l1.5 3" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>',
  /** A scratchpad: a page with a folded corner and two jotted lines, one of them short —
   *  the half-formed note an idea starts as, which is the surface's whole subject. */
  "ideas-surface": '<path d="M3.2 1.9h6.6l3 3v9.2H3.2z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M9.6 2.1v3h3" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><path d="M5.4 8.2h5.2M5.4 10.8h2.8" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><circle cx="11.2" cy="10.8" r="1" fill="currentColor"/>',
  /** What a folder knows — three linked nodes on two planes: facts connected are knowledge. */
  "knowledge-surface": '<path d="M4.2 4.4l7.2 1.4M4.2 4.4l3 7.4M11.4 5.8l-4.2 6" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><circle cx="4.2" cy="4.4" r="2" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="11.4" cy="5.8" r="1.6" fill="currentColor"/><circle cx="7.2" cy="11.8" r="1.8" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  /** What is running — a pulse line across a status light: the app, live, being watched. */
  "operate-surface": '<rect x="1.8" y="2.6" width="12.4" height="10.8" rx="2" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M3.6 9h2.2l1.2-2.6 1.8 4.4 1.2-1.8h2.4" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Putting it in front of people — a paper plane leaving a short trail. */
  "launch-surface": '<path d="M14.2 1.9L1.9 7.1l4.6 1.6 1.6 4.6z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M6.5 8.7l3.4-3.4" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><path d="M2.2 12.6l1.6-1.6M4.4 14.1l.9-.9" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  /** What the session is worth, read back — two bars, one rising. The same reading
   *  every widget card gives, small enough for a 16px tab. */
  "insights-surface": '<path d="M1.7 14.3V1.9" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><path d="M1.7 14.3h12.6" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><rect x="4" y="9.4" width="2.1" height="4.2" rx=".5" fill="currentColor"/><rect x="7.6" y="6.6" width="2.1" height="7" rx=".5" fill="currentColor"/><rect x="11.2" y="4.1" width="2.1" height="9.5" rx=".5" fill="currentColor"/>',
  /** Watch how people used this — a play mark in a frame, small enough for a 16px tab. */
  "sessions-surface": '<rect x="1.8" y="3.4" width="12.4" height="9.2" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M6.4 6.1v3.8l3.4-1.9z" fill="currentColor"/>',
  /** A month: a grid under a header bar, which is the axis the flat board never had. */
  "calendar-surface": '<rect x="1.7" y="3" width="12.6" height="11" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M1.7 6.4h12.6M5.1 1.9v2.2M10.9 1.9v2.2" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><rect x="4.3" y="8.4" width="2.2" height="2.1" rx=".5" fill="currentColor"/><rect x="9.5" y="8.4" width="2.2" height="2.1" rx=".5" fill="currentColor"/>',
  /** A clipboard with lines — the form's axis is the questions people answer. */
  "form-surface": '<rect x="3" y="2.2" width="10" height="12" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M5.4 5.6h5.2M5.4 8.2h5.2M5.4 10.8h3.2" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  /** A sheet with a line of text on it — the page runtime's own axis is the measure. */
  "page-surface": '<path d="M3.4 1.9h6L12.8 5v9.1H3.4z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M9.2 2.1v3.2h3.4" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><path d="M5.6 8.4h5M5.6 11h3.4" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  /** A running build: a play mark, unframed — the frame is what `app` uses. */
  "play-surface": '<circle cx="8" cy="8" r="6.1" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M6.5 5.4v5.2l4.2-2.6z" fill="currentColor"/>',
  /** Pages you move between, at a width you pick — a browser frame with a nav row. */
  "site-surface": '<rect x="1.7" y="3" width="12.6" height="10" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M1.7 6h12.6" stroke="currentColor" stroke-width="1.1"/><path d="M4.4 8.6h4.2M4.4 10.7h6.2" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  /** Time, as tracks — two rows of clip, which is the axis a card cannot draw. */
  "timeline-surface": '<rect x="1.7" y="4" width="7.4" height="3.2" rx=".9" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="5" y="8.8" width="9.3" height="3.2" rx=".9" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M1.7 2v12" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  /** The people, not the work — a ring of bodies around a table seen from above.
   *  Deliberately not a headcount badge: the room's subject is that everyone is in
   *  the SAME place, which a circle says and a number does not. */
  "room-surface": '<circle cx="8" cy="8" r="2.5" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="8" cy="1.9" r="1.35" fill="currentColor"/><circle cx="13.3" cy="5" r="1.35" fill="currentColor"/><circle cx="13.3" cy="11" r="1.35" fill="currentColor"/><circle cx="8" cy="14.1" r="1.35" fill="currentColor"/><circle cx="2.7" cy="11" r="1.35" fill="currentColor"/><circle cx="2.7" cy="5" r="1.35" fill="currentColor"/>',
  /** A space you stand in: a horizon with something built on it. The counterpart to
   *  `ThreeDIcon`, which projects the board — this one is a PLACE. */
  "world-surface": '<path d="M1.4 11.6h13.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M4.3 11.6V7.2l3-1.7 3 1.7v4.4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M11.2 11.6V9l1.9-1.1 1.5.9v2.8" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>',
  /** A tally in front of a room: three bars of different heights under a count line.
   *  What a facilitator is actually watching while a poll is open. */
  "facilitate-surface": '<path d="M1.7 2.4h12.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><rect x="2.6" y="9.2" width="2.6" height="4.6" rx=".6" fill="currentColor"/><rect x="6.7" y="5.8" width="2.6" height="8" rx=".6" fill="currentColor"/><rect x="10.8" y="7.9" width="2.6" height="5.9" rx=".6" fill="currentColor"/>',
  /** The composer's microphone: a solid capsule on a stand. */
  "mic-filled": '<rect x="6" y="2" width="4" height="7.5" rx="2" fill="currentColor"/><path d="M3.75 8a4.25 4.25 0 0 0 8.5 0M8 12.25V14" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** Queue for after: a list with a waiting line, because it goes in line behind the run. */
  queue: '<path d="M3 4.5h10M3 8h10M3 11.5h5.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M11 10.25v2.5l1.75 1" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Resolve (run-delta): a check in a circle. */
  resolve: '<g stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11"/><path d="M5 8.2l2 2 3.8-4.2"/></g>',
  /** Open details (run-delta): an arrow leaving a panel. */
  "open-details": '<g stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6.5" width="8" height="7" rx="1.5"/><path d="M6 10L13.5 2.5"/><path d="M9.5 2.5H13.5V6.5"/></g>'
};

// ../design-system/src/icons/lineIcons.ts
var LINE_ICONS = {
  "archive": '<rect x="3" y="5" width="18" height="4" rx="1"/><path d="M5 9v11h14V9M9 13h6"/>',
  "attachment": '<path d="m8.5 12.5 6-6a3 3 0 0 1 4.2 4.2l-8 8a5 5 0 0 1-7.1-7.1l8-8a2 2 0 0 1 2.8 2.8l-8 8"/>',
  "activity": '<path d="M3 12h4l2-6 4 12 2-6h6"/>',
  "alert": '<path d="M6 16.5h12l-1.6-2.1V10a4.4 4.4 0 0 0-8.8 0v4.4L6 16.5Z"/><path d="M10 19a2.2 2.2 0 0 0 4 0"/>',
  "cursor": '<path d="M5 4l6.5 16 2.4-6.6L20.5 11 5 4Z"/>',
  "database": '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  "eye": '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  "refresh": '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  "tablet": '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M11 18h2"/>',
  "apps": '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  /* Send. Straight up — the composer's own direction of travel, not the diagonal
  `arrow-up-right` that means "leave this page". */
  "arrow-up": '<path d="M12 19V5M5 12l7-7 7 7"/>',
  "arrow-up-right": '<path d="M7 17 17 7M9 7h8v8"/>',
  "automation": '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 11 15.5 7M8.5 13l7 4"/>',
  "billing": '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',
  /* A work board: three columns of unequal depth. Provider-neutral on purpose — Jira,
  Linear and GitHub Projects all read as this shape, and the provider rides in the label. */
  "board": '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/>',
  "cart": '<circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/><path d="M2.5 3.5h3l2.4 11.2a1.8 1.8 0 0 0 1.8 1.4h7.6a1.8 1.8 0 0 0 1.8-1.4L21 7.5H6.2"/>',
  "brain": '<path d="M12 5.5A4 4 0 0 0 5.5 9a4 4 0 0 0 2 7.5A4 4 0 0 0 12 19M12 5.5A4 4 0 0 1 18.5 9a4 4 0 0 1-2 7.5A4 4 0 0 1 12 19M12 5.5V19M8 9.5h4M12 14.5h4"/>',
  /* Source control: a trunk and a branch merging back into it. Provider-neutral, like `board`. */
  "branch": '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M6 8.5v7M18 8.5a7 7 0 0 1-7 7H6"/>',
  "briefcase": '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12h18M10 12v2h4v-2"/>',
  "calendar": '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  "camera": '<path d="M4 7h3l1.5-2h7L17 7h3v12H4V7Z"/><circle cx="12" cy="13" r="3.5"/>',
  "canvas": '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 3v18M8 9h13"/>',
  "check": '<path d="m5 12 4 4L19 6"/>',
  "chevron-down": '<path d="m6 9 6 6 6-6"/>',
  "chevron-left": '<path d="m15 6-6 6 6 6"/>',
  "chevron-right": '<path d="m9 6 6 6-6 6"/>',
  "clock": '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  "close": '<path d="m6 6 12 12M18 6 6 18"/>',
  "code": '<path d="m8 9-3 3 3 3M16 9l3 3-3 3M14 5l-4 14"/>',
  "copy": '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  /* A canvas card's three readings, drawn as the CURRENT one — a three-position control
  has to say which position it is in: full rows, one row plus a rule, or a dot. */
  "density-expanded": '<rect x="3.9" y="4.5" width="16.2" height="3.9" rx="1.5" fill="currentColor" stroke="none"/><rect x="3.9" y="10.2" width="16.2" height="3.9" rx="1.5" fill="currentColor" stroke="none" opacity=".55"/><rect x="3.9" y="15.9" width="16.2" height="3.9" rx="1.5" fill="currentColor" stroke="none" opacity=".3"/>',
  "density-minimized": '<circle cx="12" cy="12" r="4.6" fill="currentColor" stroke="none"/>',
  "density-preview": '<rect x="3.9" y="5.1" width="16.2" height="4.5" rx="1.5" fill="currentColor" stroke="none"/><path d="M3.9 14.4h16.2"/>',
  "document": '<path d="M6 2h8l4 4v16H6V2Z"/><path d="M14 2v5h5M9 12h6M9 16h6"/>',
  "download": '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 20h16"/>',
  /* Two columns of three dots — the grip a floating card exposes so it can be dragged
  off its computed position, the same pictogram every drag-and-drop UI already uses. */
  "drag-handle": '<circle cx="9" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.3" fill="currentColor" stroke="none"/>',
  "edit": '<path d="m14.5 5.5 4 4L8 20H4v-4L14.5 5.5ZM12.5 7.5l4 4"/>',
  "external-link": '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6H5V6h6"/>',
  /* Widen / narrow a panel in place. Two arrows pushing a pair of walls apart, and the
  same pair pulling them together — the only pictogram people already read as "make
  this wider" without a label. */
  "expand-horizontal": '<path d="M4 5v14M20 5v14"/><path d="M8 12h8M11 9l-3 3 3 3M13 9l3 3-3 3"/>',
  "collapse-horizontal": '<path d="M4 5v14M20 5v14"/><path d="M6 12h5M13 12h5M8 9l3 3-3 3M16 9l-3 3 3 3"/>',
  "flag": '<path d="M5 21V4M5 5h12l-2 4 2 4H5"/>',
  "folder": '<path d="M3 6h7l2 2h9v11H3V6Z"/>',
  "heart": '<path d="M20.8 5.8a5 5 0 0 0-7.1 0L12 7.5l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 21l8.8-8.1a5 5 0 0 0 0-7.1Z"/>',
  "home": '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9h13v-9M9.5 19v-5h5v5"/>',
  "image": '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m4 17 5-5 3 3 2-2 6 6"/>',
  "info": '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  "insights": '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  "key": '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M17 12v3M20 12v2"/>',
  "knowledge": '<path d="M4 5.5A3.5 3.5 0 0 1 7.5 2H11v18H7.5A3.5 3.5 0 0 0 4 23V5.5ZM20 5.5A3.5 3.5 0 0 0 16.5 2H13v18h3.5A3.5 3.5 0 0 1 20 23V5.5Z"/>',
  "link": '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2"/>',
  "lock": '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  "mail": '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  /* Open full screen: two corners pushed out along the diagonal. */
  "maximize": '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  "megaphone": '<path d="M4 13.5v-3l14-5v13l-14-5Z"/><path d="M8 15v4h4v-2.5M18 10a3 3 0 0 1 0 4"/>',
  "menu": '<path d="M4 7h16M4 12h16M4 17h16"/>',
  "message": '<path d="M4 5h16v12H9l-5 4V5Z"/>',
  "mic": '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/>',
  /* "Not included" — the neutral partner to `check` in a comparison table. */
  "minus": '<path d="M5 12h14"/>',
  "mobile": '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  "monitor": '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 22h8M12 18v4"/>',
  "more-horizontal": '<circle cx="5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none"/>',
  "pause": '<path d="M9 5v14M15 5v14"/>',
  "people": '<path d="M16 20v-1.8a3.7 3.7 0 0 0-3.7-3.7H7.7A3.7 3.7 0 0 0 4 18.2V20"/><circle cx="10" cy="8" r="3.2"/><path d="M16 5.2a3.2 3.2 0 0 1 0 6.2M20 20v-1.8a3.7 3.7 0 0 0-2.8-3.6"/>',
  "person": '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
  "pin": '<path d="m9 3 6 6M7 8l9 9M14 4l6 6-4 2-4 4-2 4-6-6 4-2 4-4 2-4ZM8 16l-5 5"/>',
  "play": '<path d="m8 5 11 7-11 7V5Z"/>',
  "plus": '<path d="M12 5v14M5 12h14"/>',
  "project": '<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M8 4v16M8 9h12M8 14h12"/>',
  "quality": '<rect x="6" y="6" width="12" height="13" rx="6"/><path d="M8 9h8M12 10v9M6 13H3M21 13h-3M9 4l1 2M15 4l-1 2"/>',
  "search": '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  "settings": '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3A1.7 1.7 0 0 0 14 21v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14h-.2v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9A1.7 1.7 0 0 0 21 10h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/>',
  "shield": '<path d="M12 3 4.5 6v5c0 4.7 3.2 8.2 7.5 10 4.3-1.8 7.5-5.3 7.5-10V6L12 3Z"/><path d="M9.5 12 11 13.5l3.5-3.5"/>',
  "sign-out": '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  "sun": '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  "moon": '<path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z"/>',
  "sparkles": '<path d="M12 3 9.8 9.8 3 12l6.8 2.2L12 21l2.2-6.8L21 12l-6.8-2.2L12 3Z"/>',
  /* Stop / interrupt a run: the one filled glyph a media control has always used. */
  "stop": '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  "target": '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="m15.2 8.8 4-4M16.8 4.8h2.4v2.4"/>',
  "template": '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
  "tools": '<path d="m14.5 6.5 3-3 3 3-3 3M13 8l-9.5 9.5V21H7l9.5-9.5"/>',
  "trash": '<path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6"/>',
  "video": '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
  "volume": '<path d="M5 10v4h4l5 4V6L9 10H5Z"/><path d="M17 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
  "warning": '<path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5M12 18h.01"/>',
  "workflow": '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a4 4 0 0 1 4 4v5.5M15 13l3 3 3-3M15.5 18H10a4 4 0 0 1-4-4V8.5"/>',
  "workspace": '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 9v11"/>',
  // Brand-catalogue glyphs the agent catalogue draws (formerly the per-feature lucide module).
  "hash": '<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/>',
  "users": '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  "globe": '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  "bot": '<rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/>',
  "zap": '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  "message-circle": '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  "sticky-note": '<path d="M15 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V9z"/><polyline points="15 3 15 9 21 9"/>',
  "check-square": '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  "list-todo": '<rect x="3" y="5" width="6" height="6" rx="1"/><path d="m3 17 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  "pen-tool": '<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/>',
  "bed": '<path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/>',
  "monitor-smartphone": '<path d="M18 8V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8"/><path d="M10 19v-3"/><path d="M7 19h6"/><rect x="14" y="11" width="8" height="11" rx="1"/>',
  "webhook": '<path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2"/><path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1A4 4 0 1 1 13 4.04"/><path d="m11 12 5.95 9.14a4 4 0 1 1-3.81 1.68"/>',
  "cloud-sun": '<path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>',
  "shopping-cart": '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>',
  "printer": '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  "utensils-crossed": '<path d="m16 2-2.3 2.3a3 3 0 0 0 0 4.2l1.8 1.8a3 3 0 0 0 4.2 0L22 8"/><path d="M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6L7.5 13.5"/><path d="m18 18 6-6"/><path d="m21.6 14.6-6-6"/>',
  // The stage and the canvas's verbs.
  /** Step into a place: an arrow through a doorway. */
  "enter": '<path d="M10 4h7a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7"/><path d="M4 12h11M11 8l4 4-4 4"/>',
  /** Follow somebody: a crosshair held on one point. */
  "follow": '<circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>',
  /** Review: a comment thread with a verdict in it. */
  "review": '<path d="M3 5h18v11H12l-4 4v-4H3V5Z"/><path d="m8.5 10.5 2.2 2.2 4.3-4.4"/>',
  /** Who changed this: a person beside the lines they touched. */
  "who-changed": '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0M16 6h5M16 10h5M16 14h3"/>',
  /** Orient: the compass the stage draws to say which way is up. */
  "compass": '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
  /** Help: a question mark in a ring. */
  "help": '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 17h.01"/>',
  /** Move: four arrows out from a point. */
  "move": '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  /** Rotate: an orbit with its arrowhead. */
  "rotate": '<path d="M4 12a8 4 0 0 0 16 0 8 4 0 0 0-16 0"/><path d="m17 17.2 3-.7.9 3"/>'
};

// ../design-system/src/icons/registry.ts
var ICON_ALIASES = {
  admin: "shield",
  growth: "megaphone",
  "open-external": "external-link",
  grip: "drag-handle"
};
var LINE_VIEW_BOX = "0 0 24 24";
var GLYPH_VIEW_BOX = "0 0 16 16";
var has = (table, key) => Object.prototype.hasOwnProperty.call(table, key);
function iconDef(name) {
  const key = has(ICON_ALIASES, name) ? ICON_ALIASES[name] : name;
  if (has(LINE_ICONS, key)) return { body: LINE_ICONS[key], viewBox: LINE_VIEW_BOX, line: true };
  if (has(GLYPH_ICONS, key)) return { body: GLYPH_ICONS[key], viewBox: GLYPH_VIEW_BOX, line: false };
  return null;
}
var ICON_NAMES = [
  ...Object.keys(LINE_ICONS),
  ...Object.keys(GLYPH_ICONS),
  ...Object.keys(ICON_ALIASES)
];

// ../design-system/src/icons/legacy.ts
var LEGACY_ICON = {
  "\u{1F3E0}": "home",
  "\u2302": "home",
  "\u2726": "sparkles",
  "\u2728": "sparkles",
  "\u{1F680}": "sparkles",
  "\u{1F4C1}": "folder",
  "\u{1F5C2}": "folder",
  "\u{1F5C2}\uFE0F": "folder",
  "\u25A6": "project",
  "\u25A5": "project",
  "\u25A4": "document",
  "\u25A1": "template",
  "\u25C7": "apps",
  "\u25C6": "apps",
  "\u25A3": "apps",
  "\u{1F9E9}": "apps",
  "\u2317": "apps",
  "\u2713": "check",
  "\u2705": "check",
  "\u25CF": "activity",
  "!": "warning",
  "\u{1F6A7}": "warning",
  "\u2139": "info",
  "\u26A0": "warning",
  "\u2715": "close",
  "+": "plus",
  "\u2605": "sparkles",
  "\u2191": "arrow-up-right",
  "\u{1F4E5}": "document",
  "\u26A1": "automation",
  "\u{1F440}": "search",
  "\u{1F441}": "search",
  "\u{1F441}\uFE0F": "search",
  "\u{1F4E6}": "apps",
  "\u{1F52C}": "search",
  "\u{1F9EC}": "brain",
  "\u{1F916}": "brain",
  "\u{1F40D}": "code",
  "\u{1F393}": "knowledge",
  "\u{1F3EA}": "apps",
  "\u25B6": "play",
  "\u2B50": "sparkles",
  "\u{1F6D2}": "cart",
  "\u2665": "heart",
  "\u2764\uFE0F": "heart",
  "\u{1F90D}": "heart",
  "\u2661": "heart",
  "\u{1F44D}": "check",
  "\u{1F44E}": "close",
  "\u{1F4CE}": "attachment",
  "\u{1F3A4}": "mic",
  "\u{1F4F7}": "camera",
  "\u{1F5A5}": "monitor",
  "\u{1F5D1}": "trash",
  "\u{1F4A1}": "info",
  "\u{1F6AB}": "close",
  "\u26D4": "close",
  "\u274C": "close",
  "\u23F3": "clock",
  "\u23F8\uFE0F": "pause",
  "\u23F9": "close",
  "\u{1F50A}": "volume",
  "\u{1F44B}": "people",
  "\u2691": "flag",
  "\u{1F6A9}": "flag",
  "\u{1F4E1}": "activity",
  "\u{1F551}": "clock",
  "\u{1F389}": "sparkles",
  "\u{1F504}": "workflow",
  "\u2B07\uFE0F": "download",
  "\u2B07": "download",
  "\u2606": "sparkles",
  "\u2714": "check",
  "\u2716": "close",
  "\xD7": "close",
  "\u25C0": "chevron-left",
  "\u25FB": "template",
  "\u2637": "menu",
  "\u{1F464}": "person",
  "\u{1F465}": "people",
  "\u{1F9D1}\u200D\u{1F91D}\u200D\u{1F9D1}": "people",
  "\u{1F91D}": "people",
  "\u{1F9D1}\u200D\u{1F3ED}": "people",
  "\u{1F4BC}": "briefcase",
  "\u{1F3AD}": "person",
  "\u{1F575}\uFE0F": "person",
  "\u{1F4C8}": "insights",
  "\u{1F4CA}": "insights",
  "\u2197": "arrow-up-right",
  "\u{1F3AF}": "target",
  "\u{1F9ED}": "target",
  "\u{1F5FA}": "target",
  "\u{1F5FA}\uFE0F": "target",
  "\u{1F4E3}": "megaphone",
  "\u{1F4E2}": "megaphone",
  "\u{1F41E}": "quality",
  "\u{1F9EA}": "quality",
  "\u{1FA7A}": "activity",
  "\u{1F6A8}": "alert",
  "\u{1F514}": "alert",
  "\u{1F4D6}": "knowledge",
  "\u{1F4DA}": "knowledge",
  "\u{1F9E0}": "brain",
  "\u{1F331}": "brain",
  "\u2699": "settings",
  "\u2699\uFE0F": "settings",
  "\u{1F6E0}": "tools",
  "\u{1F6E0}\uFE0F": "tools",
  "\u{1F527}": "tools",
  "\u{1F6E1}": "shield",
  "\u{1F6E1}\uFE0F": "shield",
  "\u{1F512}": "lock",
  "\u{1F510}": "lock",
  "\u{1F511}": "key",
  "\u{1F39F}": "key",
  "\u{1F4B3}": "billing",
  "\uFF05": "billing",
  "\u{1F9EE}": "billing",
  "\u{1F4C4}": "document",
  "\u{1F4CB}": "document",
  "\u{1F4DD}": "edit",
  "\u270E": "edit",
  "\u270F\uFE0F": "edit",
  "\u2709\uFE0F": "mail",
  "\u{1F4EC}": "mail",
  "\u{1F4AC}": "message",
  "\u{1F310}": "workspace",
  "\u{1F3E2}": "workspace",
  "\u{1F517}": "link",
  "\u{1F50C}": "link",
  "\u{1F500}": "workflow",
  "\u{1F501}": "workflow",
  "\u{1F578}\uFE0F": "workflow",
  "\u23F1": "clock",
  "\u23F1\uFE0F": "clock",
  "\u{1F4C5}": "calendar",
  "\u{1F5D3}": "calendar",
  "\u{1F3AC}": "video",
  "\u{1F4F9}": "video",
  "\u{1F399}": "video",
  "\u{1F399}\uFE0F": "video",
  "\u{1F4F1}": "mobile",
  "\u{1F5A5}\uFE0F": "monitor",
  "\u{1F4BB}": "monitor",
  "\u{1F5BC}": "image",
  "\u{1F3A8}": "image",
  "\u{1F4CC}": "apps",
  "\u{1F50E}": "search",
  "\u2315": "search",
  "\uFF0B": "plus",
  "\u25E7": "apps",
  "\u25CE": "activity",
  "\u25CC": "activity",
  dashboard: "home",
  seat: "target",
  create: "sparkles",
  challenges: "target",
  projects: "project",
  workforce: "people",
  insights: "insights",
  growth: "growth",
  quality: "quality",
  reliability: "alert",
  knowledge: "knowledge",
  settings: "settings",
  admin: "admin",
  sales: "insights",
  "sales-admin": "admin",
  "freelancer-dashboard": "home",
  "freelancer-profile": "person",
  "freelancer-gigs": "search",
  "freelancer-workspace": "tools",
  "freelancer-timecard": "clock",
  // The rest of the rail. the nav rail resolves a row by its GROUP ID, and an id
  // with no entry here and no same-named path falls through to `apps` — so
  // thirteen destinations, Investors and Finance among them, all drew the same
  // four-square glyph and the rail read as one undifferentiated block. The rows
  // a founder is sold on were the ones with no icon of their own.
  inbox: "mail",
  finance: "billing",
  revenue: "arrow-up-right",
  learning: "brain",
  hiring: "person",
  career: "document",
  investor: "briefcase",
  governance: "shield",
  support: "message",
  embedded: "code",
  marketplace: "apps",
  developers: "tools",
  disputes: "flag"
};
var stripPresentationSelectors = (value) => value.replace(/[\uFE0E\uFE0F]/g, "");
var ICON_BY_SOURCE = Object.fromEntries(
  Object.entries(LEGACY_ICON).map(([source, name]) => [stripPresentationSelectors(source), name])
);
function iconName(source) {
  const key = stripPresentationSelectors(source);
  return ICON_BY_SOURCE[key] ?? (iconDef(key) ? key : "apps");
}

// ../design-system/src/react/Icon.tsx
var import_jsx_runtime92 = require("react/jsx-runtime");
function Icon({ name, source, size = 20, ...props }) {
  if ((0, import_react74.isValidElement)(source)) return /* @__PURE__ */ (0, import_jsx_runtime92.jsx)("span", { className: "ui-icon ui-icon--custom", "aria-hidden": "true", children: source });
  const resolved = name ?? iconName(typeof source === "string" ? source : "");
  const def = iconDef(resolved) ?? iconDef("apps");
  if (!def) return null;
  const sized = size === null ? {} : { width: size, height: size };
  return /* @__PURE__ */ (0, import_jsx_runtime92.jsx)(
    "svg",
    {
      viewBox: def.viewBox,
      ...sized,
      fill: "none",
      ...def.line ? { stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" } : {},
      "aria-hidden": "true",
      focusable: "false",
      className: "ui-icon",
      ...props,
      dangerouslySetInnerHTML: { __html: def.body }
    }
  );
}

// src/composer/ComposerAddMenu.tsx
var import_jsx_runtime93 = require("react/jsx-runtime");
function ComposerAddMenu({ labels, disabled = false, onAttachFiles, uploading = false, accept, onAddContext, webBrowsing, items }) {
  const { open, toggle, close, rootRef } = usePopover();
  const fileRef = (0, import_react75.useRef)(null);
  if (!onAttachFiles && !onAddContext && !webBrowsing && !items?.length) return null;
  const onFiles = (e) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length && onAttachFiles) onAttachFiles(files);
    e.target.value = "";
  };
  const row = (key, icon, label, onClick, hint, active) => /* @__PURE__ */ (0, import_jsx_runtime93.jsxs)("button", { type: "button", role: "menuitem", className: `bf-pmenu__item${active ? " is-active" : ""}`, onClick, children: [
    /* @__PURE__ */ (0, import_jsx_runtime93.jsx)("span", { className: "bf-pmenu__ico", "aria-hidden": "true", children: icon }),
    /* @__PURE__ */ (0, import_jsx_runtime93.jsx)("span", { className: "bf-pmenu__lbl", children: label }),
    hint != null && /* @__PURE__ */ (0, import_jsx_runtime93.jsx)("span", { className: "bf-pmenu__hint", children: hint })
  ] }, key);
  return /* @__PURE__ */ (0, import_jsx_runtime93.jsxs)("div", { className: "bf-pmenu", ref: rootRef, children: [
    onAttachFiles && /* @__PURE__ */ (0, import_jsx_runtime93.jsx)("input", { ref: fileRef, type: "file", multiple: true, hidden: true, accept, onChange: onFiles }),
    /* @__PURE__ */ (0, import_jsx_runtime93.jsx)(
      "button",
      {
        type: "button",
        className: `bf-cmp-iconbtn${open ? " is-active" : ""}`,
        "aria-haspopup": "menu",
        "aria-expanded": open,
        title: labels.add,
        "aria-label": labels.add,
        disabled,
        onClick: toggle,
        children: /* @__PURE__ */ (0, import_jsx_runtime93.jsx)(Icon, { name: "plus", size: 16 })
      }
    ),
    open && /* @__PURE__ */ (0, import_jsx_runtime93.jsxs)("div", { className: "bf-pmenu__pop", role: "menu", children: [
      onAttachFiles && row("upload", "\u{1F4BB}", uploading ? labels.uploading : labels.upload, () => {
        close();
        fileRef.current?.click();
      }),
      onAddContext && row("context", "\u25E7", labels.addContext, () => {
        close();
        onAddContext();
      }),
      items?.map((item) => row(item.id, item.icon, item.label, () => {
        close();
        item.onSelect();
      })),
      webBrowsing && row("web", "\u{1F310}", labels.browseWeb, () => webBrowsing.onChange(!webBrowsing.on), webBrowsing.on ? labels.on : labels.off, webBrowsing.on)
    ] })
  ] });
}

// src/composer/ComposerTrailingButton.tsx
var import_jsx_runtime94 = require("react/jsx-runtime");
function queueShortcutKeys(nav = typeof navigator === "undefined" ? void 0 : navigator) {
  const platform = nav?.userAgentData?.platform || nav?.platform || "";
  return /mac|iphone|ipad/i.test(platform) ? "\u2325+Enter" : "Alt+Enter";
}
var noopGet = () => "";
var noopSet = () => void 0;
function ComposerTrailingButton({ labels, canSubmit, running, disabled = false, onSend, onStop, onQueue, sendSteers, voice }) {
  const dictation = useVoiceDictation(voice?.getValue ?? noopGet, voice?.setValue ?? noopSet);
  const action = promptTrailingAction({
    canSubmit,
    running,
    canStop: !!onStop,
    voice: !!voice && dictation.supported,
    recording: dictation.recording
  });
  if (action === "voice") {
    const label2 = dictation.recording ? labels.stopDictation : labels.dictate;
    return /* @__PURE__ */ (0, import_jsx_runtime94.jsx)(
      "button",
      {
        type: "button",
        className: `bf-cmp-iconbtn bf-cmp-iconbtn--voice${dictation.recording ? " is-listening" : ""}`,
        title: label2,
        "aria-label": label2,
        "aria-pressed": dictation.recording,
        disabled,
        onClick: dictation.recording ? dictation.stopVoice : dictation.startVoice,
        children: /* @__PURE__ */ (0, import_jsx_runtime94.jsx)(Icon, { name: "mic-filled", size: 16 })
      }
    );
  }
  if (action === "stop") {
    return /* @__PURE__ */ (0, import_jsx_runtime94.jsx)("button", { type: "button", className: "bf-cmp-iconbtn bf-cmp-iconbtn--stop", onClick: () => onStop?.(), title: labels.stop, "aria-label": labels.stop, children: /* @__PURE__ */ (0, import_jsx_runtime94.jsx)(Icon, { name: "stop", size: 12 }) });
  }
  const label = running ? sendSteers === false ? labels.queueHold : labels.queueSend : labels.send;
  const send = /* @__PURE__ */ (0, import_jsx_runtime94.jsx)("button", { type: "submit", className: "bf-cmp-iconbtn bf-cmp-iconbtn--send", onClick: (e) => {
    e.preventDefault();
    onSend();
  }, disabled: !canSubmit || disabled, title: label, "aria-label": label, children: /* @__PURE__ */ (0, import_jsx_runtime94.jsx)(Icon, { name: "arrow-up", size: 16 }) });
  if (!(running && onQueue && canSubmit)) return send;
  const queueLabel = labels.queueAfter(queueShortcutKeys());
  return /* @__PURE__ */ (0, import_jsx_runtime94.jsxs)(import_jsx_runtime94.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime94.jsxs)("button", { type: "button", className: "bf-cmp-queuebtn", onClick: onQueue, disabled, title: queueLabel, "aria-label": queueLabel, children: [
      /* @__PURE__ */ (0, import_jsx_runtime94.jsx)(Icon, { name: "queue", size: 16 }),
      /* @__PURE__ */ (0, import_jsx_runtime94.jsx)("span", { className: "bf-cmp-queuebtn__text", children: labels.queueAfterShort })
    ] }),
    send
  ] });
}

// src/composer/AutoModeChip.tsx
var import_jsx_runtime95 = require("react/jsx-runtime");
function AutoModeChip({ autoMode, labels, disabled = false }) {
  if (!autoMode) return null;
  const hint = autoMode.enabled ? labels.autoChipOnHint : labels.autoChipOffHint;
  return /* @__PURE__ */ (0, import_jsx_runtime95.jsx)(
    "button",
    {
      type: "button",
      className: "bf-cmp-autochip",
      "aria-pressed": autoMode.enabled,
      title: hint,
      "aria-label": `${labels.autoChip}: ${hint}`,
      disabled,
      onClick: () => autoMode.onChange(!autoMode.enabled),
      children: labels.autoChip
    }
  );
}

// src/composer/AttachmentChips.tsx
var import_react78 = require("react");
var import_jsx_runtime96 = require("react/jsx-runtime");
function chipPreviewItem(a) {
  const image = !!a.imageUrl || !!a.type?.startsWith("image/");
  const local = safeAttachmentUrl(a.localUrl);
  const stored = safeAttachmentUrl(a.imageUrl);
  const previewUrl = image ? local ?? stored : void 0;
  const downloadUrl = local ?? (image ? stored : void 0);
  return {
    key: a.key,
    name: a.name,
    ...a.type ? { type: a.type } : {},
    ...a.size != null ? { size: a.size } : {},
    ...previewUrl ? { previewUrl } : {},
    ...downloadUrl ? { downloadUrl } : {}
  };
}
function AttachmentChipsInner({ items, onRemove, labels, previewLabels, download, locale }) {
  const preview = useAttachmentPreview();
  const openKey = preview.item?.key;
  const openLocal = preview.item?.downloadUrl;
  const { close, replace } = preview;
  (0, import_react78.useEffect)(() => {
    if (openKey == null) return;
    if (items.some((a) => a.key === openKey)) return;
    const swapped = openLocal ? items.find((a) => a.localUrl && a.localUrl === openLocal) : void 0;
    if (swapped) replace(chipPreviewItem(swapped));
    else close();
  }, [items, openKey, openLocal, close, replace]);
  if (items.length === 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime96.jsxs)("div", { className: "bf-cmp-attachments", children: [
    items.map((a) => {
      const thumb = safeAttachmentUrl(a.imageUrl ?? (a.type?.startsWith("image/") ? a.localUrl : void 0));
      const failed = a.status === "error";
      return /* @__PURE__ */ (0, import_jsx_runtime96.jsxs)(
        "span",
        {
          className: `bf-cmp-chip${a.status ? ` bf-cmp-chip--${a.status}` : ""}`,
          "aria-busy": a.status === "uploading" || void 0,
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime96.jsxs)("span", { className: "bf-cmp-chip__row", children: [
              /* @__PURE__ */ (0, import_jsx_runtime96.jsxs)(
                "button",
                {
                  type: "button",
                  className: "bf-cmp-chip__open",
                  "aria-haspopup": "dialog",
                  "aria-label": `${previewLabels.open}: ${a.name}`,
                  title: a.name,
                  onClick: (e) => preview.open(chipPreviewItem(a), e.currentTarget),
                  children: [
                    thumb && /* @__PURE__ */ (0, import_jsx_runtime96.jsx)("img", { src: thumb, alt: "", className: "bf-cmp-chip__thumb" }),
                    /* @__PURE__ */ (0, import_jsx_runtime96.jsx)("span", { className: "bf-cmp-chip__name", children: a.name })
                  ]
                }
              ),
              a.status === "uploading" && /* @__PURE__ */ (0, import_jsx_runtime96.jsx)("span", { className: "bf-cmp-chip__spinner", role: "status", "aria-label": labels.attachmentUploading, title: labels.attachmentUploading }),
              /* @__PURE__ */ (0, import_jsx_runtime96.jsx)("button", { type: "button", className: "bf-cmp-chip__x", onClick: () => onRemove(a.key), "aria-label": `${labels.remove} ${a.name}`, children: "\xD7" })
            ] }),
            failed && /* @__PURE__ */ (0, import_jsx_runtime96.jsx)("span", { className: "bf-cmp-chip__error", role: "alert", children: a.error || labels.attachmentFailed })
          ]
        },
        a.key
      );
    }),
    /* @__PURE__ */ (0, import_jsx_runtime96.jsx)(AttachmentPreview, { item: preview.item, onClose: preview.close, labels: previewLabels, download, locale })
  ] });
}
var AttachmentChips = (0, import_react78.memo)(AttachmentChipsInner);

// src/composer/composerOptions.ts
var import_builderforce_brain_embedded36 = require("@seanhogg/builderforce-brain-embedded");
function composerOptionGroups(options, labels) {
  const { mode, memory, effort, thinking, executionSteps, model, inferenceMode, agents, openMenu, autoMode, session, commands, menuActions } = options;
  const thinkingOn = thinking?.value ?? false;
  const modeGroup = mode ? {
    value: mode.value,
    onChange: (next) => mode.onChange(next),
    choices: import_builderforce_brain_embedded36.CHAT_MODES.map((m) => ({ value: m, label: labels.modeLabel(m), hint: labels.modeHint(m), icon: import_builderforce_brain_embedded36.CHAT_MODE_ICON[m] }))
  } : void 0;
  const memoryGroup = memory ? {
    enabled: memory.enabled,
    onChange: memory.onChange,
    describe: (on) => on ? labels.memoryOnHint : labels.memoryOffHint,
    ...memory.available ? {} : { unavailableReason: labels.memoryUnavailable }
  } : void 0;
  const autoGroup = autoMode ? { enabled: autoMode.enabled, onChange: autoMode.onChange, description: labels.autoModeHint } : void 0;
  return {
    mode: modeGroup,
    memory: memoryGroup,
    autoMode: autoGroup,
    session,
    ...effort ? {
      effort: effort.value,
      onEffortChange: effort.onChange,
      // What a level REALLY costs, read from the shared effort table, so the copy can
      // never promise a budget the request does not send.
      describeEffort: (level) => {
        const { maxTokens, thinkingBudgetTokens } = (0, import_builderforce_brain_embedded36.effortProfile)(level);
        const base = labels.effortDesc(level, Math.max(maxTokens, effort.minAnswerTokens ?? 0));
        return thinkingOn ? `${base} ${labels.effortThinkingSuffix(thinkingBudgetTokens)}` : base;
      }
    } : {},
    ...thinking ? {
      thinking: thinking.value,
      onThinkingChange: thinking.onChange,
      describeThinking: (on) => on ? labels.thinkingOnDesc((0, import_builderforce_brain_embedded36.effortProfile)(effort?.value ?? "balanced").thinkingBudgetTokens) : labels.thinkingOffDesc
    } : {},
    ...executionSteps ? { executionSteps: executionSteps.value, onExecutionStepsChange: executionSteps.onChange } : {},
    model,
    inferenceMode,
    ...agents ? { agents } : {},
    openOn: openMenu,
    ...menuActions ? { menuActions } : {},
    ...commands ? { commands } : {}
  };
}

// src/composer/ContextMeter.tsx
var import_jsx_runtime97 = require("react/jsx-runtime");
var R = 7;
var C2 = 2 * Math.PI * R;
function ContextMeter({ usage, labels, locale }) {
  if (!usage) return null;
  const used = formatTokens(usage.promptTokens, locale);
  const window2 = usage.contextWindow;
  if (!window2) {
    const hint2 = fill(labels.contextMeterHintTokens, { used });
    return /* @__PURE__ */ (0, import_jsx_runtime97.jsx)("span", { className: "bf-ctx-meter", title: hint2, "aria-label": hint2, role: "note", children: /* @__PURE__ */ (0, import_jsx_runtime97.jsx)("span", { className: "bf-ctx-meter__text", children: used }) });
  }
  const percent = Math.min(100, Math.round(usage.promptTokens / window2 * 100));
  const shown = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(percent / 100);
  const hint = fill(labels.contextMeterHint, { used, limit: formatTokens(window2, locale), percent: shown });
  const tone = percent >= 90 ? " bf-ctx-meter--full" : percent >= 70 ? " bf-ctx-meter--high" : "";
  return /* @__PURE__ */ (0, import_jsx_runtime97.jsxs)(
    "span",
    {
      className: `bf-ctx-meter${tone}`,
      title: hint,
      role: "meter",
      "aria-label": hint,
      "aria-valuemin": 0,
      "aria-valuemax": 100,
      "aria-valuenow": percent,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime97.jsxs)("svg", { className: "bf-ctx-meter__ring", width: "16", height: "16", viewBox: "0 0 18 18", "aria-hidden": "true", children: [
          /* @__PURE__ */ (0, import_jsx_runtime97.jsx)("circle", { className: "bf-ctx-meter__track", cx: "9", cy: "9", r: R, fill: "none", strokeWidth: "2.5" }),
          /* @__PURE__ */ (0, import_jsx_runtime97.jsx)(
            "circle",
            {
              className: "bf-ctx-meter__fill",
              cx: "9",
              cy: "9",
              r: R,
              fill: "none",
              strokeWidth: "2.5",
              strokeLinecap: "round",
              strokeDasharray: `${percent / 100 * C2} ${C2}`,
              transform: "rotate(-90 9 9)"
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime97.jsx)("span", { className: "bf-ctx-meter__text", children: shown })
      ]
    }
  );
}

// src/composer/BrainComposer.tsx
var import_builderforce_brain_embedded39 = require("@seanhogg/builderforce-brain-embedded");

// src/composer/ComposerTextBox.tsx
var import_react81 = require("react");
var import_builderforce_brain_embedded38 = require("@seanhogg/builderforce-brain-embedded");

// src/mention/CommandAutocomplete.tsx
var import_react79 = require("react");
var import_jsx_runtime98 = require("react/jsx-runtime");
var DEFAULT_COMMAND_LABELS = {
  noMatches: "No matching commands"
};
function activeCommandToken(text, caret) {
  const lead = /^\s*\//.exec(text);
  if (!lead) return null;
  const slash = lead[0].length - 1;
  if (caret <= slash) return null;
  const name = /^\S*/.exec(text.slice(slash + 1))?.[0] ?? "";
  const end = slash + 1 + name.length;
  if (caret > end) return null;
  if (name.includes("/")) return null;
  return { query: text.slice(slash + 1, caret), start: slash, end };
}
function filterCommandEntries(entries, query) {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  const rank = (e) => {
    const id = e.id.toLowerCase();
    if (id === q) return 0;
    if (id.startsWith(q)) return 1;
    if (id.includes(q)) return 2;
    return e.syntax.toLowerCase().includes(q) ? 3 : -1;
  };
  return entries.map((e) => ({ e, r: rank(e) })).filter((s) => s.r >= 0).sort((a, b) => a.r - b.r).map((s) => s.e);
}
function commandPickEdit(entry, token, text) {
  const before = text.slice(0, token.start).trimStart();
  let after = text.slice(token.end);
  if (entry.runnable) {
    if (after.startsWith(" ")) after = after.slice(1);
    return { text: before + after, caret: before.length };
  }
  const insert = entry.insertText;
  if (insert.endsWith(" ") && after.startsWith(" ")) after = after.slice(1);
  return { text: before + insert + after, caret: before.length + insert.length };
}
function commandDisabledEnterEdit(entry, token, text) {
  const before = text.slice(0, token.start).trimStart();
  const line3 = `/${entry.id}`;
  return { text: before + line3 + text.slice(token.end), caret: before.length + line3.length };
}
var NO_ENTRIES = [];
var commandKey = (e) => e.id;
var commandUnavailable = (e) => !e.availability.ok;
function useCommandAutocomplete(opts) {
  const { textareaRef, value, setValue, commands, labels, disabled } = opts;
  const unavailable = labels?.commandUnavailable ?? DEFAULT_PROMPT_OPTIONS_LABELS.commandUnavailable;
  const title = labels?.actionsTab ?? DEFAULT_PROMPT_OPTIONS_LABELS.actionsTab;
  const candidates = commands?.help.entries ?? NO_ENTRIES;
  const emptyLabel = candidates.length === 0 ? labels?.actionsEmpty ?? DEFAULT_PROMPT_OPTIONS_LABELS.actionsEmpty : labels?.noMatches ?? DEFAULT_COMMAND_LABELS.noMatches;
  const onChoose = commands?.onChoose;
  const onPick = (0, import_react79.useCallback)((entry) => {
    if (entry.runnable) onChoose?.(entry.id);
  }, [onChoose]);
  const renderItem = (0, import_react79.useCallback)((entry) => {
    const reason = entry.availability.ok ? void 0 : entry.availability.reason;
    return /* @__PURE__ */ (0, import_jsx_runtime98.jsxs)(import_jsx_runtime98.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime98.jsxs)("span", { className: "bf-cmp-typeahead__col", children: [
        /* @__PURE__ */ (0, import_jsx_runtime98.jsx)("span", { className: "bf-cmp-typeahead__code", children: entry.syntax }),
        /* @__PURE__ */ (0, import_jsx_runtime98.jsx)("span", { className: "bf-cmp-typeahead__detail", title: reason ?? entry.description, children: reason ?? entry.description })
      ] }),
      reason !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime98.jsx)("span", { className: "bf-cmp-typeahead__tag", children: unavailable })
    ] });
  }, [unavailable]);
  return useTriggerAutocomplete({
    textareaRef,
    value,
    setValue,
    enabled: !!commands && !disabled,
    detect: activeCommandToken,
    candidates,
    filter: filterCommandEntries,
    itemKey: commandKey,
    renderItem,
    isDisabled: commandUnavailable,
    edit: commandPickEdit,
    onPick,
    listLabel: title,
    heading: title,
    emptyLabel,
    // `/` was typed in the command position: even "no commands here" is worth saying.
    openWithoutCandidates: true,
    disabledEnterEdit: commandDisabledEnterEdit
  });
}

// src/composer/usePromptHistory.ts
var import_react80 = require("react");

// src/composer/promptHistory.ts
var import_builderforce_brain_embedded37 = require("@seanhogg/builderforce-brain-embedded");
var PROMPT_HISTORY_CAP = 100;
var IDLE_CURSOR = { index: null, draft: "" };
function userPromptHistory(messages) {
  const texts = [];
  for (const m of messages) {
    if (m.role !== "user" || typeof m.content !== "string") continue;
    if ((0, import_builderforce_brain_embedded37.isInjectedTurnMetadata)(m.metadata)) continue;
    texts.push(m.content);
  }
  return normalizeHistory(texts);
}
function normalizeHistory(entries) {
  const out = [];
  for (const entry of entries) {
    if (!entry.trim()) continue;
    if (out.length > 0 && out[out.length - 1] === entry) continue;
    out.push(entry);
  }
  return out.length > PROMPT_HISTORY_CAP ? out.slice(out.length - PROMPT_HISTORY_CAP) : out;
}
function sameEntries(a, b) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}
function stepHistory(entries, cursor, direction, currentValue) {
  if (direction === "up") {
    if (entries.length === 0) return null;
    if (cursor.index === null) {
      const index3 = entries.length - 1;
      return { cursor: { index: index3, draft: currentValue }, value: entries[index3] };
    }
    const index2 = Math.max(0, Math.min(cursor.index, entries.length - 1) - 1);
    return { cursor: { index: index2, draft: cursor.draft }, value: entries[index2] };
  }
  if (cursor.index === null) return null;
  if (cursor.index >= entries.length - 1) return { cursor: IDLE_CURSOR, value: cursor.draft };
  const index = cursor.index + 1;
  return { cursor: { index, draft: cursor.draft }, value: entries[index] };
}
function historyOwnsArrow(direction, value, selectionStart, selectionEnd, browsing) {
  if (selectionStart !== selectionEnd) return false;
  if (browsing) return true;
  if (direction === "up") return value === "" || selectionStart === 0;
  return selectionEnd === value.length;
}

// src/composer/usePromptHistory.ts
function usePromptHistory({ entries, value, setValue, textareaRef, blocked }) {
  const list = useStableEntries(entries);
  const cursor = (0, import_react80.useRef)(IDLE_CURSOR);
  const recalled = (0, import_react80.useRef)(null);
  const caretAtEnd = (0, import_react80.useRef)(false);
  const live = (0, import_react80.useRef)({ list, value, setValue, blocked });
  live.current = { list, value, setValue, blocked };
  const reset = (0, import_react80.useCallback)(() => {
    cursor.current = IDLE_CURSOR;
    recalled.current = null;
    caretAtEnd.current = false;
  }, []);
  const previous = (0, import_react80.useRef)(list);
  (0, import_react80.useLayoutEffect)(() => {
    if (previous.current !== list) {
      previous.current = list;
      reset();
    }
  }, [list, reset]);
  (0, import_react80.useLayoutEffect)(() => {
    if (cursor.current.index !== null && value !== recalled.current) reset();
  }, [value, reset]);
  (0, import_react80.useLayoutEffect)(() => {
    if (!caretAtEnd.current) return;
    caretAtEnd.current = false;
    const el = textareaRef.current;
    if (el) el.setSelectionRange(el.value.length, el.value.length);
  }, [value, textareaRef]);
  const onKeyDown = (0, import_react80.useCallback)((e) => {
    const state = live.current;
    if (state.blocked) return false;
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return false;
    if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return false;
    if (e.nativeEvent?.isComposing || e.keyCode === 229) return false;
    const el = textareaRef.current ?? e.currentTarget;
    const text = state.value;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const direction = e.key === "ArrowUp" ? "up" : "down";
    if (cursor.current.index !== null && text !== recalled.current) reset();
    if (!historyOwnsArrow(direction, text, start, end, cursor.current.index !== null)) return false;
    const step = stepHistory(state.list, cursor.current, direction, text);
    if (!step) return false;
    e.preventDefault();
    cursor.current = step.cursor;
    recalled.current = step.cursor.index === null ? null : step.value;
    if (step.value !== text) {
      caretAtEnd.current = true;
      state.setValue(step.value);
    } else if (el) {
      el.setSelectionRange(el.value.length, el.value.length);
    }
    return true;
  }, [textareaRef, reset]);
  return (0, import_react80.useMemo)(() => ({ onKeyDown, reset }), [onKeyDown, reset]);
}
function useStableEntries(entries) {
  const kept = (0, import_react80.useRef)([]);
  const next = normalizeHistory(entries);
  if (!sameEntries(kept.current, next)) kept.current = next;
  return kept.current;
}
function useUserPromptHistory(messages) {
  const kept = (0, import_react80.useRef)([]);
  const next = (0, import_react80.useMemo)(() => userPromptHistory(messages), [messages]);
  if (!sameEntries(kept.current, next)) kept.current = next;
  return kept.current;
}

// src/composer/ComposerTextBox.tsx
var import_jsx_runtime99 = require("react/jsx-runtime");
var noop = () => void 0;
var NO_HISTORY = [];
var NO_PARTICIPANTS = [];
var NO_TICKETS = [];
function ComposerTextBoxInner(props) {
  const {
    textareaRef,
    rows,
    placeholder,
    ariaLabel,
    disabled,
    submitOnEnter,
    running,
    canQueue,
    onSubmit,
    onQueue,
    onPaste,
    onFocus,
    onBlur,
    mentions,
    tickets,
    commands,
    pickersDisabled,
    mentionLabels,
    ticketLabels,
    commandLabels,
    draftStore,
    onChange,
    historyEntries
  } = props;
  const storeText = (0, import_builderforce_brain_embedded38.useDraftText)(draftStore ?? UNUSED_STORE);
  const value = draftStore ? storeText : props.value ?? "";
  const setValue = draftStore ? draftStore.set : onChange ?? noop;
  const command = useCommandAutocomplete({ textareaRef, value, setValue, commands, labels: commandLabels, disabled });
  const mention = useMentionAutocomplete({
    textareaRef,
    value,
    setValue,
    participants: mentions?.participants ?? NO_PARTICIPANTS,
    onPick: mentions?.onPick ?? noop,
    disabled: disabled || pickersDisabled || !mentions,
    labels: mentionLabels,
    detail: mentions?.detail
  });
  const ticket = useTicketAutocomplete({
    textareaRef,
    value,
    setValue,
    tickets: tickets?.tickets ?? NO_TICKETS,
    onPick: tickets?.onPick ?? noop,
    disabled: disabled || pickersDisabled || !tickets,
    labels: ticketLabels
  });
  const active = command.open ? command : ticket.open ? ticket : mention.open ? mention : null;
  const anyTrigger = !!commands || !!mentions || !!tickets;
  const history = usePromptHistory({ entries: historyEntries ?? NO_HISTORY, value, setValue, textareaRef, blocked: active !== null });
  const onKeyDown = (e) => {
    if (active?.onKeyDown(e)) return;
    if (history.onKeyDown(e)) return;
    if (submitOnEnter && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      history.reset();
      if (e.altKey && running && canQueue) onQueue();
      else onSubmit();
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime99.jsxs)(import_jsx_runtime99.Fragment, { children: [
    active?.popup,
    /* @__PURE__ */ (0, import_jsx_runtime99.jsx)(
      "textarea",
      {
        ref: textareaRef,
        className: "bf-cmp-input",
        rows,
        value,
        placeholder,
        "aria-label": ariaLabel,
        "aria-autocomplete": anyTrigger ? "list" : void 0,
        ...active?.inputAria,
        disabled,
        onChange: (e) => setValue(e.target.value),
        onFocus,
        onBlur,
        onPaste,
        onSelect: () => {
          command.onSelect();
          mention.onSelect();
          ticket.onSelect();
        },
        onKeyDown
      }
    )
  ] });
}
var ComposerTextBox = (0, import_react81.memo)(ComposerTextBoxInner);

// src/composer/labels.ts
var n = (v) => v.toLocaleString();
var DEFAULT_COMPOSER_LABELS = {
  placeholder: "Message\u2026",
  add: "Add",
  upload: "Upload from computer",
  uploading: "Uploading\u2026",
  addContext: "Add context",
  browseWeb: "Browse the web",
  on: "On",
  off: "Off",
  remove: "Remove",
  attachmentUploading: "Uploading",
  attachmentFailed: "Upload failed",
  sendWaitsForUploads: "Your message will send as soon as the attachments finish uploading.",
  sendBlockedByFailedUpload: "An attachment could not be uploaded. Remove it, or attach it again, before sending.",
  send: "Send",
  queueSend: "Send into the running turn now",
  queueHold: "Queue message \u2014 sends when the current run finishes",
  queueAfter: (keys) => `Queue for after the run (${keys})`,
  queueAfterShort: "Queue",
  stop: "Stop",
  dictate: "Dictate",
  stopDictation: "Stop dictation",
  modeLabel: (mode) => mode === "work" ? "Work" : "Chat",
  modeHint: (mode) => mode === "work" ? "Turn what we agree into tracked work \u2014 open the ticket, staff it, and dispatch an agent to run it" : "Just answer \u2014 read and reason as much as needed, but do not open or dispatch board work",
  memoryOnHint: "Memory on \u2014 this chat recalls and learns from the project memory",
  memoryOffHint: "Memory off \u2014 this chat is a scratch space (no recall, no learning)",
  memoryUnavailable: "This chat has no project memory to recall from \u2014 link it to a project first",
  autoModeHint: "Auto-approve tool actions without asking",
  autoChip: "Auto",
  autoChipOnHint: "Auto is on: tool actions are approved without asking. Click to turn off.",
  autoChipOffHint: "Auto is off: tool actions ask first. Click to approve them automatically.",
  effortDesc: (level, answer) => ({
    quick: `Fastest and cheapest \u2014 short, direct answers. Up to ${n(answer)} answer tokens.`,
    balanced: `The default \u2014 normal depth. Up to ${n(answer)} answer tokens.`,
    thorough: `Deepest and slowest \u2014 exhaustive, verifies its work. Up to ${n(answer)} answer tokens.`
  })[level],
  effortThinkingSuffix: (thinking) => `Plus up to ${n(thinking)} thinking tokens.`,
  thinkingOnDesc: (budget) => `The model reasons before answering, with a ${n(budget)}-token thinking budget at this effort. Slower, better on hard problems.`,
  thinkingOffDesc: "Off \u2014 the model answers directly. Turn on for a reasoning pass before the answer.",
  contextMeterHint: "Context: {used} of {limit} tokens on the last turn ({percent}). Older history is auto-compacted as it fills.",
  contextMeterHintTokens: "Context: {used} tokens on the last turn. Older history is auto-compacted as it fills."
};
function composerLabels(overrides) {
  return overrides ? { ...DEFAULT_COMPOSER_LABELS, ...overrides } : DEFAULT_COMPOSER_LABELS;
}
function composerLabelsFrom(lookup, overrides) {
  const d = DEFAULT_COMPOSER_LABELS;
  return {
    ...stringsFrom(d, lookup),
    queueAfter: (keys) => lookup("queueAfter", { keys }) || d.queueAfter(keys),
    modeLabel: (mode) => lookup(`modeLabel.${mode}`) || d.modeLabel(mode),
    modeHint: (mode) => lookup(`modeHint.${mode}`) || d.modeHint(mode),
    effortDesc: (level, answer) => lookup(`effortDesc.${level}`, { answer }) || d.effortDesc(level, answer),
    effortThinkingSuffix: (thinking) => lookup("effortThinkingSuffix", { thinking }) || d.effortThinkingSuffix(thinking),
    thinkingOnDesc: (budget) => lookup("thinkingOnDesc", { budget }) || d.thinkingOnDesc(budget),
    ...overrides
  };
}

// src/composer/useUploadGate.ts
var import_react82 = require("react");
function useUploadGate(items) {
  const uploading = !!items?.some((a) => a.status === "uploading");
  const failed = !!items?.some((a) => a.status === "error");
  const [held, setHeld] = (0, import_react82.useState)(null);
  const [refused, setRefused] = (0, import_react82.useState)(false);
  const live = (0, import_react82.useRef)({ uploading, failed });
  live.current = { uploading, failed };
  const intercept = (0, import_react82.useCallback)((resend) => {
    const { uploading: busy, failed: broken } = live.current;
    if (broken) {
      setHeld(null);
      setRefused(true);
      return true;
    }
    if (busy) {
      setHeld(() => resend);
      return true;
    }
    return false;
  }, []);
  (0, import_react82.useEffect)(() => {
    if (!held || uploading) return;
    setHeld(null);
    if (failed) setRefused(true);
    else held();
  }, [held, uploading, failed]);
  (0, import_react82.useEffect)(() => {
    if (refused && !failed) setRefused(false);
  }, [refused, failed]);
  const notice = held ? "waiting" : refused && failed ? "failed" : null;
  return { notice, intercept };
}

// src/composer/BrainComposer.tsx
var import_jsx_runtime100 = require("react/jsx-runtime");
function BrainComposerInner(props) {
  const {
    draftStore,
    value,
    onChange,
    onSubmit,
    running = false,
    onStop,
    onQueue,
    sendSteers,
    disabled = false,
    blockedNotice,
    placeholder,
    ariaLabel,
    rows = 2,
    submitOnEnter = true,
    focusToken,
    options,
    account,
    onAccountSettings,
    attachments,
    onAddContext,
    webBrowsing,
    addMenuItems,
    mentions,
    tickets,
    pickersDisabled = false,
    voice = false,
    context,
    contextUsage,
    historyEntries,
    above,
    suggestions,
    below,
    modeGate,
    labels: labelBundle,
    className
  } = props;
  const labels = composerLabels(labelBundle?.composer);
  const textareaRef = (0, import_react83.useRef)(null);
  const [focused, setFocused] = (0, import_react83.useState)(false);
  const [dragging, setDragging] = (0, import_react83.useState)(false);
  const storeEmpty = (0, import_builderforce_brain_embedded39.useDraftIsEmpty)(draftStore ?? UNUSED_STORE);
  const empty = draftStore ? storeEmpty : !(value ?? "").trim();
  const valueRef = (0, import_react83.useRef)(value ?? "");
  valueRef.current = value ?? "";
  const getValue = (0, import_react83.useCallback)(() => draftStore ? draftStore.get() : valueRef.current, [draftStore]);
  const onChangeRef = (0, import_react83.useRef)(onChange);
  onChangeRef.current = onChange;
  const setValue = (0, import_react83.useCallback)((next) => {
    if (draftStore) draftStore.set(next);
    else {
      valueRef.current = next;
      onChangeRef.current?.(next);
    }
  }, [draftStore]);
  (0, import_react83.useEffect)(() => {
    if (focusToken == null) return;
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [focusToken]);
  const canSubmit = !empty && !disabled;
  const ownGate = useInferenceModeGate(options.inferenceMode);
  const gate = modeGate ?? ownGate;
  const uploadGate = useUploadGate(attachments?.items);
  const live = (0, import_react83.useRef)({ onSubmit, onQueue, gate, disabled, getValue, uploadGate });
  live.current = { onSubmit, onQueue, gate, disabled, getValue, uploadGate };
  const submit = (0, import_react83.useCallback)(function submitNow() {
    const { onSubmit: send, gate: g, disabled: closed, getValue: read, uploadGate: uploads } = live.current;
    if (closed || !read().trim()) return;
    if (uploads.intercept(submitNow)) return;
    g.request(() => send());
  }, []);
  const queue = (0, import_react83.useCallback)(function queueNow() {
    const { onQueue: hold, gate: g, disabled: closed, getValue: read, uploadGate: uploads } = live.current;
    if (closed || !hold || !read().trim()) return;
    if (uploads.intercept(queueNow)) return;
    g.request(() => hold());
  }, []);
  const attachmentsRef = (0, import_react83.useRef)(attachments);
  attachmentsRef.current = attachments;
  const onPaste = (0, import_react83.useCallback)((e) => {
    const target = attachmentsRef.current;
    if (!target) return;
    const files = Array.from(e.clipboardData?.items ?? []).filter((i) => i.kind === "file" && i.type.startsWith("image/")).map((i) => i.getAsFile()).filter((f) => !!f);
    if (files.length) {
      e.preventDefault();
      target.onAdd(files);
    }
  }, []);
  const onFocus = (0, import_react83.useCallback)(() => setFocused(true), []);
  const onBlur = (0, import_react83.useCallback)(() => setFocused(false), []);
  const onDrop = (e) => {
    setDragging(false);
    if (!attachments) return;
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length) {
      e.preventDefault();
      attachments.onAdd(files);
    }
  };
  const groups = composerOptionGroups(options, labels);
  const showOnlyMenuActions = disabled && !!groups.menuActions?.length;
  const statusNode = account ? /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(
    WorkStatusPanel,
    {
      request: account.request,
      projectId: account.projectId,
      labels: labelBundle?.status,
      locale: account.locale,
      onUpgrade: account.onUpgrade
    }
  ) : void 0;
  const connectionsNode = account?.connections ? /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(ConnectionsPanel, { connections: account.connections, labels: labelBundle?.connections }) : null;
  const spendTab = account ? {
    label: spendLabels(labelBundle?.spend).spendHeading,
    content: /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(
      WorkSpendPanel,
      {
        request: account.request,
        labels: labelBundle?.spend,
        loadingLabel: workStatusLabels(labelBundle?.status).loading,
        locale: account.locale
      }
    )
  } : void 0;
  const previewLabels = (0, import_react83.useMemo)(() => attachmentPreviewLabels(labelBundle?.attachmentPreview), [labelBundle?.attachmentPreview]);
  const chips = attachments ? /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(
    AttachmentChips,
    {
      items: attachments.items,
      onRemove: attachments.onRemove,
      labels,
      previewLabels,
      download: attachments.onDownload,
      locale: account?.locale
    }
  ) : null;
  const uploadNote = uploadGate.notice ? /* @__PURE__ */ (0, import_jsx_runtime100.jsx)("div", { className: `bf-cmp-upload-note${uploadGate.notice === "failed" ? " bf-cmp-upload-note--error" : ""}`, role: "status", "aria-live": "polite", children: uploadGate.notice === "failed" ? labels.sendBlockedByFailedUpload : labels.sendWaitsForUploads }) : null;
  const showSuggestions = !!suggestions?.items.length && empty && !running;
  const modeQuestion = gate.asking ? /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(InferenceModeFirstRun, { labels: promptOptionsLabels(labelBundle?.options), onChoose: gate.choose }) : null;
  const aboveBox = modeQuestion || above || showSuggestions || uploadNote || attachments && attachments.items.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime100.jsxs)(import_jsx_runtime100.Fragment, { children: [
    modeQuestion,
    above,
    showSuggestions && /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(SuggestionRow, { items: suggestions.items, ariaLabel: suggestions.label }),
    chips,
    uploadNote
  ] }) : void 0;
  const optionCopy = labelBundle?.options;
  const commandCopy = labelBundle?.command;
  const commandLabels = (0, import_react83.useMemo)(() => ({
    actionsTab: optionCopy?.actionsTab,
    actionsEmpty: optionCopy?.actionsEmpty,
    commandUnavailable: optionCopy?.commandUnavailable,
    ...commandCopy
  }), [optionCopy, commandCopy]);
  const source = draftStore ? { draftStore } : { value: value ?? "", onChange: setValue };
  const resolvedPlaceholder = placeholder ?? labels.placeholder;
  return /* @__PURE__ */ (0, import_jsx_runtime100.jsxs)("div", { className: ["bf-cmp", className].filter(Boolean).join(" "), children: [
    blockedNotice,
    /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(
      PromptPanel,
      {
        active: focused || !empty,
        dragging,
        onDragOver: attachments ? (e) => {
          e.preventDefault();
          setDragging(true);
        } : void 0,
        onDragLeave: attachments ? () => setDragging(false) : void 0,
        onDrop: attachments ? onDrop : void 0,
        status: aboveBox,
        input: /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(
          ComposerTextBox,
          {
            ...source,
            textareaRef,
            rows,
            placeholder: resolvedPlaceholder,
            ariaLabel: ariaLabel ?? resolvedPlaceholder,
            disabled,
            submitOnEnter,
            running,
            canQueue: !!onQueue,
            onSubmit: submit,
            onQueue: queue,
            onPaste,
            onFocus,
            onBlur,
            mentions,
            tickets,
            commands: options.commands,
            pickersDisabled,
            mentionLabels: labelBundle?.mention,
            ticketLabels: labelBundle?.ticket,
            commandLabels,
            historyEntries
          }
        ),
        actions: /* @__PURE__ */ (0, import_jsx_runtime100.jsxs)(import_jsx_runtime100.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(
            ComposerAddMenu,
            {
              labels,
              disabled,
              onAttachFiles: attachments?.onAdd,
              uploading: attachments?.uploading,
              accept: attachments?.accept,
              onAddContext,
              webBrowsing,
              items: addMenuItems
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(
            PromptOptionsMenu,
            {
              labels: labelBundle?.options,
              disabled: disabled && !showOnlyMenuActions,
              ...showOnlyMenuActions ? { menuActions: groups.menuActions } : groups,
              status: !showOnlyMenuActions && statusNode && /* @__PURE__ */ (0, import_jsx_runtime100.jsxs)(import_jsx_runtime100.Fragment, { children: [
                statusNode,
                connectionsNode
              ] }),
              spend: showOnlyMenuActions ? void 0 : spendTab,
              onAccountSettings: showOnlyMenuActions ? void 0 : onAccountSettings
            }
          )
        ] }),
        context: context || contextUsage ? /* @__PURE__ */ (0, import_jsx_runtime100.jsxs)(import_jsx_runtime100.Fragment, { children: [
          context,
          /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(ContextMeter, { usage: contextUsage, labels, locale: account?.locale })
        ] }) : void 0,
        primaryAction: /* @__PURE__ */ (0, import_jsx_runtime100.jsxs)(import_jsx_runtime100.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(AutoModeChip, { autoMode: options.autoMode, labels, disabled }),
          /* @__PURE__ */ (0, import_jsx_runtime100.jsx)(
            ComposerTrailingButton,
            {
              labels,
              canSubmit,
              running,
              disabled,
              onSend: submit,
              onStop,
              ...onQueue ? { onQueue: queue } : {},
              ...sendSteers !== void 0 ? { sendSteers } : {},
              voice: voice ? { getValue, setValue } : void 0
            }
          )
        ] })
      }
    ),
    below
  ] });
}
var BrainComposer = (0, import_react83.memo)(BrainComposerInner);

// src/composer/useChatMemorySwitch.ts
var import_react84 = require("react");
function useChatMemorySwitch(opts) {
  const { chatId, serverValue, persist } = opts;
  const [enabled, setLocal] = (0, import_react84.useState)(serverValue ?? true);
  (0, import_react84.useEffect)(() => {
    setLocal(serverValue ?? true);
  }, [chatId, serverValue]);
  const setEnabled = (0, import_react84.useCallback)((on) => {
    setLocal(on);
    if (chatId == null) return;
    persist(chatId, on).catch(() => setLocal(!on));
  }, [chatId, persist]);
  return { enabled, setEnabled };
}

// src/composer/brainComposerLabels.ts
function scopedLookup(lookup, part) {
  return (key, values) => lookup(`${part}.${key}`, values);
}
function brainComposerLabelsFrom(lookup, overrides) {
  return {
    composer: composerLabelsFrom(scopedLookup(lookup, "composer"), overrides?.composer),
    options: { ...promptOptionsLabelsFrom(scopedLookup(lookup, "options")), ...overrides?.options },
    status: workStatusLabelsFrom(scopedLookup(lookup, "status")),
    spend: spendLabelsFrom(scopedLookup(lookup, "spend")),
    connections: connectionsLabelsFrom(scopedLookup(lookup, "connections")),
    mention: stringsFrom(DEFAULT_MENTION_LABELS, scopedLookup(lookup, "mention")),
    ticket: stringsFrom(DEFAULT_TICKET_TAG_LABELS, scopedLookup(lookup, "ticket")),
    command: stringsFrom(DEFAULT_COMMAND_LABELS, scopedLookup(lookup, "command")),
    attachmentPreview: attachmentPreviewLabelsFrom(scopedLookup(lookup, "attachmentPreview"))
  };
}

// src/composer/composerModel.ts
var import_builderforce_brain_embedded40 = require("@seanhogg/builderforce-brain-embedded");
function composerCatalogLoaded(catalog) {
  return catalog != null && catalog !== import_builderforce_brain_embedded40.EMPTY_GATEWAY_MODEL_OPTIONS;
}
function withLocalModels(catalog, local) {
  const base = catalog ?? import_builderforce_brain_embedded40.EMPTY_GATEWAY_MODEL_OPTIONS;
  if (!local || local.length === 0) return base;
  return { ...base, options: { ...base.options, local } };
}
function modelSelectionFrom(pin) {
  if (pin.model && pin.strict !== false) return { mode: "model", model: pin.model };
  return pin.routingMode === "byo_pool" ? { mode: "byo_pool" } : { mode: "auto" };
}
function composerModel(input) {
  const listed = withLocalModels(input.catalog, input.local);
  return {
    selection: input.selection,
    options: input.byoPool === false ? { ...listed.options, byoPool: false } : listed.options,
    onChange: input.onChange,
    effective: input.effective,
    identity: (input.catalog ? input.catalog.identity : void 0) ?? input.fallbackIdentity,
    localStore: input.localStore,
    identityPending: input.identityPending ?? !composerCatalogLoaded(input.catalog),
    ...input.failover ? { failover: input.failover } : {}
  };
}

// src/composerCommands/useComposerCommands.ts
var import_react86 = require("react");
var import_builderforce_brain_embedded43 = require("@seanhogg/builderforce-brain-embedded");

// src/composerCommands/ComposerCommandRows.tsx
var import_react85 = require("react");
var import_builderforce_brain_embedded42 = require("@seanhogg/builderforce-brain-embedded");

// src/composerCommands/ComposerCommandReply.tsx
var import_builderforce_brain_embedded41 = require("@seanhogg/builderforce-brain-embedded");

// src/composerCommands/labels.ts
var DEFAULT_COMPOSER_COMMAND_ROW_LABELS = {
  running: "Running\u2026",
  interrupted: "Interrupted \u2014 no reply was recorded.",
  dismiss: "Dismiss",
  noChat: "There is no chat to record the command in."
};
function composerCommandRowLabels(overrides) {
  return { ...DEFAULT_COMPOSER_COMMAND_ROW_LABELS, ...overrides };
}

// src/composerCommands/ComposerCommandReply.tsx
var import_jsx_runtime101 = require("react/jsx-runtime");
function ComposerCommandReply({ reply: given, labels, menuLabels, commands, onRun, onDismiss }) {
  const text = composerCommandRowLabels(labels);
  const reply = (0, import_builderforce_brain_embedded41.isComposerReply)(given) ? given : { kind: "text", tone: "info", lines: [] };
  const tone = reply.kind === "text" ? reply.tone : "info";
  return /* @__PURE__ */ (0, import_jsx_runtime101.jsxs)("div", { className: `bf-command-reply bf-command-reply--${tone}`, role: tone === "error" ? "alert" : "status", children: [
    /* @__PURE__ */ (0, import_jsx_runtime101.jsxs)("div", { className: "bf-command-reply__body", children: [
      (reply.lines ?? []).map((line3, index) => /* @__PURE__ */ (0, import_jsx_runtime101.jsx)("p", { className: "bf-command-reply__line", children: line3 }, index)),
      reply.kind === "help" && /* @__PURE__ */ (0, import_jsx_runtime101.jsx)("div", { className: "bf-command-reply__list", children: /* @__PURE__ */ (0, import_jsx_runtime101.jsx)(
        ActionsPane,
        {
          commands: { help: reply.help, onChoose: (id) => {
            onDismiss?.();
            commands?.onChoose(id);
          } },
          labels: promptOptionsLabels(menuLabels)
        }
      ) }),
      reply.kind === "text" && reply.link && /* @__PURE__ */ (0, import_jsx_runtime101.jsx)("code", { className: "bf-command-reply__link", children: reply.link }),
      reply.kind === "text" && reply.actions && reply.actions.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime101.jsx)("div", { className: "bf-command-reply__actions", children: reply.actions.map((action) => (
        // A label is free text from the transcript: the exact command the button runs is always shown beside it.
        /* @__PURE__ */ (0, import_jsx_runtime101.jsxs)("button", { type: "button", className: "bf-btn bf-command-reply__action", title: action.command, onClick: () => onRun(action.command), children: [
          /* @__PURE__ */ (0, import_jsx_runtime101.jsx)("span", { className: "bf-command-reply__action-label", children: action.label }),
          /* @__PURE__ */ (0, import_jsx_runtime101.jsx)("code", { className: "bf-command-reply__action-command", children: action.command })
        ] }, action.command)
      )) })
    ] }),
    onDismiss && /* @__PURE__ */ (0, import_jsx_runtime101.jsx)("button", { type: "button", className: "bf-btn bf-command-reply__dismiss", "aria-label": text.dismiss, title: text.dismiss, onClick: onDismiss, children: "\xD7" })
  ] });
}

// src/composerCommands/ComposerCommandRows.tsx
var import_jsx_runtime102 = require("react/jsx-runtime");
function answeredJobIds(messages) {
  const ids = /* @__PURE__ */ new Set();
  for (const message of messages) {
    const row = (0, import_builderforce_brain_embedded42.parseComposerCommandRow)(message);
    if (row?.kind === "reply" && row.jobId) ids.add(row.jobId);
  }
  return ids;
}
function CommandInput({ text, runId, ctx }) {
  const state = (0, import_react85.useSyncExternalStore)(ctx.runs.subscribe, ctx.runs.snapshot);
  const status = runId === void 0 ? "done" : (0, import_builderforce_brain_embedded42.commandRunStatus)(runId, state, ctx.persistedAnswered);
  return /* @__PURE__ */ (0, import_jsx_runtime102.jsxs)(import_jsx_runtime102.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime102.jsx)("span", { className: "bf-command-input", children: text }),
    status === "running" && /* @__PURE__ */ (0, import_jsx_runtime102.jsx)("span", { className: "bf-command-running", role: "status", children: ctx.labels.running }),
    status === "interrupted" && /* @__PURE__ */ (0, import_jsx_runtime102.jsx)("span", { className: "bf-command-running", role: "status", children: ctx.labels.interrupted })
  ] });
}
function CommandReply({ stored, content, runId, ctx, commands, onRun }) {
  const state = (0, import_react85.useSyncExternalStore)(ctx.runs.subscribe, ctx.runs.snapshot);
  const live = runId === void 0 ? void 0 : state.live.get(runId);
  const reply = live ?? (0, import_builderforce_brain_embedded42.storedComposerReply)(stored, commands?.help) ?? (0, import_builderforce_brain_embedded42.replyFromContent)(content);
  return /* @__PURE__ */ (0, import_jsx_runtime102.jsx)(ComposerCommandReply, { reply, labels: ctx.labels, menuLabels: ctx.menuLabels, commands, onRun });
}
function useCommandRowRenderer(live) {
  const latest = (0, import_react85.useRef)(live);
  latest.current = live;
  const answered = (0, import_react85.useRef)({ from: [], ids: /* @__PURE__ */ new Set() });
  if (answered.current.from !== live.messages) answered.current = { from: live.messages, ids: answeredJobIds(live.messages) };
  return (0, import_react85.useCallback)((msg) => {
    const row = (0, import_builderforce_brain_embedded42.parseComposerCommandRow)(msg);
    if (!row) return void 0;
    const { runs, commands, onRun, labels, menuLabels } = latest.current;
    const ctx = { runs, persistedAnswered: answered.current.ids, labels: composerCommandRowLabels(labels), menuLabels };
    if (row.kind === "input") return /* @__PURE__ */ (0, import_jsx_runtime102.jsx)(CommandInput, { text: msg.content, runId: row.jobId, ctx });
    return /* @__PURE__ */ (0, import_jsx_runtime102.jsx)(CommandReply, { stored: row.reply, content: msg.content, runId: row.jobId, ctx, commands, onRun });
  }, []);
}

// src/composerCommands/useComposerCommands.ts
function useComposerCommands({
  host,
  help,
  draftStore,
  submit,
  seed,
  persistence,
  ensureChatId,
  reloadMessages,
  activeChatId = null,
  messages,
  labels,
  menuLabels
}) {
  const runs = (0, import_react86.useMemo)(() => new import_builderforce_brain_embedded43.CommandRuns(), []);
  const refused = (0, import_react86.useMemo)(() => /* @__PURE__ */ new Map(), []);
  const [failure, setFailure] = (0, import_react86.useState)(null);
  const live = (0, import_react86.useRef)({ persistence, ensureChatId, reloadMessages });
  live.current = { persistence, ensureChatId, reloadMessages };
  const noChat = composerCommandRowLabels(labels).noChat;
  const noChatRef = (0, import_react86.useRef)(noChat);
  noChatRef.current = noChat;
  const awaitingChat = (0, import_react86.useRef)(null);
  (0, import_react86.useEffect)(() => {
    if (awaitingChat.current === null || activeChatId !== awaitingChat.current) return;
    awaitingChat.current = null;
    live.current.reloadMessages();
  }, [activeChatId]);
  (0, import_react86.useEffect)(() => host.onReply((frame) => {
    runs.settle(frame.jobId, frame.reply);
    live.current.reloadMessages();
    if (!frame.recorded) setFailure(frame.reply);
  }), [host, runs]);
  const ask = (0, import_react86.useCallback)((body) => host.input(body), [host]);
  const runCommand = (0, import_react86.useCallback)((line3) => {
    const record = async (rows) => {
      const id = await live.current.ensureChatId();
      if (id == null) throw new Error(noChatRef.current);
      await live.current.persistence.sendMessages(id, rows);
      live.current.reloadMessages();
      awaitingChat.current = id;
      return id;
    };
    return (0, import_builderforce_brain_embedded43.runCommandLine)(line3, { record, ask, runs, newRunId: () => crypto.randomUUID() }, refused);
  }, [ask, runs, refused]);
  const actions = (0, import_builderforce_brain_embedded43.composerCommandActions)({
    draft: draftStore,
    submit,
    seed,
    runCommand,
    ask: (line3) => ask({ text: line3 }),
    showFailure: setFailure
  });
  const latest = (0, import_react86.useRef)(actions);
  latest.current = actions;
  const submitLine = (0, import_react86.useCallback)(() => latest.current.submitLine(), []);
  const run = (0, import_react86.useCallback)((line3) => latest.current.run(line3), []);
  const queueOr = (0, import_react86.useCallback)((queueAfter) => latest.current.queueOr(queueAfter), []);
  const commands = (0, import_react86.useMemo)(() => help ? {
    help,
    onChoose: (id) => latest.current.choose(help, id)
  } : void 0, [help]);
  const renderMessage = useCommandRowRenderer({
    runs,
    messages,
    commands,
    onRun: run,
    ...labels ? { labels } : {},
    ...menuLabels ? { menuLabels } : {}
  });
  const dismissFailure = (0, import_react86.useCallback)(() => setFailure(null), []);
  return { submit: submitLine, queueOr, run, commands, renderMessage, failure, dismissFailure };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ActionsPane,
  AiSurface,
  AttachmentPreview,
  Avatar,
  BUILDERFORCE_PRODUCT_NAME,
  BrainComposer,
  BrainConversationView,
  BrainMark,
  BrainTimeline,
  ChatErrorBanner,
  ChatHistoryList,
  ChatHistoryRow,
  ChatTicketStats,
  ChatTicketsPanel,
  ComposerCommandReply,
  ConnectionsPanel,
  ContextChip,
  CopyButton,
  DEFAULT_AGENTS_LABELS,
  DEFAULT_ASK_USER_LABELS,
  DEFAULT_ATTACHMENT_PREVIEW_LABELS,
  DEFAULT_CHAT_ERROR_LABELS,
  DEFAULT_CHAT_HISTORY_LABELS,
  DEFAULT_CHAT_TICKETS_LABELS,
  DEFAULT_COMPOSER_COMMAND_ROW_LABELS,
  DEFAULT_COMPOSER_LABELS,
  DEFAULT_CONNECTIONS_LABELS,
  DEFAULT_EVERMIND_LABELS,
  DEFAULT_FAILOVER_LABELS,
  DEFAULT_INFERENCE_MODE_LABELS,
  DEFAULT_INLINE_CHAT_TITLE_LABELS,
  DEFAULT_LIVE_ACTIVITY_LABELS,
  DEFAULT_LOCAL_MODEL_LABELS,
  DEFAULT_LOCAL_RAIL_LABELS,
  DEFAULT_MENTION_LABELS,
  DEFAULT_MODEL_FALLBACK_LABELS,
  DEFAULT_MODEL_IDENTITY,
  DEFAULT_MODEL_MOVE_LABELS,
  DEFAULT_PENDING_CHANGES_LABELS,
  DEFAULT_PERSONA_PICKER_LABELS,
  DEFAULT_PREFETCH_CHIP_LABELS,
  DEFAULT_PROJECT360_LABELS,
  DEFAULT_PROJECT_LIST_LABELS,
  DEFAULT_PROMPT_OPTIONS_LABELS,
  DEFAULT_QUEUED_TURN_LABELS,
  DEFAULT_RECIPIENT_PICKER_LABELS,
  DEFAULT_SPEND_LABELS,
  DEFAULT_SURFACE_HEADER_LABELS,
  DEFAULT_TICKET_TAG_LABELS,
  DEFAULT_TIMELINE_LABELS,
  DEFAULT_TOOL_CONFIRM_LABELS,
  DEFAULT_TRANSLATION_LABELS,
  DEFAULT_WORK_STATUS_LABELS,
  EXPAND_ICON_PATH,
  EvermindConsole,
  FailoverControl,
  HeaderIcon,
  HealthRing,
  INFERENCE_MODE_LABEL_FIELDS,
  InferenceModeFirstRun,
  InlineChatTitle,
  InterruptedRunRow,
  LOCAL_BACKEND_LABEL,
  LOCAL_MODEL_LABEL_FIELDS,
  LOCAL_UNSUPPORTED_LABEL,
  LiveActivity,
  LocalModelList,
  LocalModelRow,
  MIN_DETECT_CONFIDENCE,
  MODEL_CATEGORIES,
  Markdown,
  ModelFallbackNotice,
  OriginalRequest,
  PROJECT_EVERMIND_MODEL_PREFIX,
  PROMPT_HISTORY_CAP,
  PendingChangesList,
  PendingQuestionBanner,
  PersonaPicker,
  PrefetchAnswerChips,
  PrefetchConfirmChip,
  Project360View,
  ProjectListView,
  PromptOptionsMenu,
  PromptPanel,
  QuestionCard,
  QueuedTurnChips,
  RUNNABLE_KINDS,
  RailFreshnessLine,
  RailSyncSummary,
  RecipientPicker,
  RecipientsBadge,
  SLOW_AFTER_MS,
  SpendBreakdown,
  SpendPill,
  StarterGroup,
  StarterTile,
  SuggestionRow,
  Sunburst,
  SurfaceEmptyState,
  SurfaceFooter,
  SurfaceHeader,
  SurfaceLauncher,
  SurfaceTabs,
  SyncStatusBadge,
  TICKET_KINDS,
  TRANSLATE_BATCH_MAX,
  TRANSLATION_LABEL_FIELDS,
  ToolConfirmBar,
  ToolStep,
  TranslatableText,
  TranslationPickerScope,
  TranslationProvider,
  WorkSpendPanel,
  WorkStatusPanel,
  activeModelKey,
  answeredJobIds,
  askUserAnchorId,
  attachmentPreviewLabels,
  attachmentPreviewLabelsFrom,
  attachmentsOf,
  avatarColor,
  brainComposerLabelsFrom,
  browserDownload,
  buildModelItems,
  buildSettledTimeline,
  buildTimeline,
  bundleLookup,
  byoVendorLabel,
  cachedConsumptionSnapshot,
  chatActivityLabelsFrom,
  chatDiagnosticsReads,
  chatErrorMessage,
  chatHistoryLabelsFrom,
  chatQuestionsReader,
  chatSwitcherLabel,
  chatTicketStatsText,
  chatTicketsLabelsFrom,
  chatTicketsLabelsFromBundle,
  chipPreviewItem,
  commandOf,
  composerCatalogLoaded,
  composerCommandRowLabels,
  composerLabels,
  composerLabelsFrom,
  composerModel,
  connectionsLabelsFrom,
  createChatTicketsRestAdapter,
  createCloudTranslate,
  createEvermindRestAdapter,
  createTranslateBatcher,
  dataCopyOf,
  defaultTranslationCache,
  detectForeignLanguage,
  displayModelName,
  evermindLabelsFromBundle,
  evermindLearnedStatus,
  evermindNextAction,
  fetchConsumptionSnapshot,
  filterModelItems,
  flowAgentName,
  flowChipLabel,
  flowRoleModelText,
  formatContextTokens,
  formatDownloadSize,
  formatDuration,
  formatElapsed,
  formatFileSize,
  formatParams,
  formatTokens,
  formatUsd,
  groupAbsorbed,
  healthRingColor,
  indexedDbTranslationCache,
  inferenceModeCopy,
  inferenceModeOption,
  initialsOf,
  invalidateConsumptionSnapshot,
  isManagerRole,
  languageDisplayName,
  liveActivityLabelsFrom,
  loadEvermindBuilds,
  localModelLabelsFrom,
  localRailLabelsFrom,
  localRailLabelsFromBundle,
  memoryTranslationCache,
  modelCategoryLabel,
  modelInUse,
  modelMoveLine,
  modelMoveOf,
  modelRemedies,
  modelSelectionFrom,
  ownMessageOf,
  parseAskUser,
  pendingChangesSummary,
  perMillionUsd,
  planIsPaid,
  preferredEvermindBuild,
  prefetchChipLabelsFrom,
  prefetchLabelText,
  premiumCostLabel,
  productForPlan,
  productModelName,
  promptOptionsLabels,
  promptOptionsLabelsFrom,
  promptTrailingAction,
  publishedEvermindModels,
  railTicketLabel,
  requestComposerMenu,
  resolvePendingChangesLabels,
  resolveTeacherOptions,
  revealsModelId,
  rovingRadioNextIndex,
  safeAttachmentUrl,
  saveBlobAs,
  selectPendingAskUser,
  serializeAskUser,
  shellOutcomeOf,
  spendLabels,
  spendLabelsFrom,
  stepHistory,
  strandedReplyKey,
  streamingNode,
  stringsFrom,
  stripAskUser,
  subscribeConsumptionSnapshot,
  timelineCatalogLookup,
  timelineLabelsFrom,
  toolConfirmLabelsFrom,
  toolConfirmPreview,
  toolPreview,
  toolStepView,
  translateWithEngines,
  translationCacheKey,
  translationLabelsFrom,
  useAttachmentPreview,
  useChatActivitySignal,
  useChatMemorySwitch,
  useChatParticipants,
  useChatRowActions,
  useCommandRowRenderer,
  useComposerCommands,
  useComposerMenuRequest,
  useConsumptionSnapshot,
  useDismissibleNotice,
  useHideDoneTickets,
  useInferenceModeGate,
  useLocalModels,
  useMentionAutocomplete,
  useModelFallback,
  usePickerOpener,
  usePopover,
  usePromptHistory,
  useProviderReconnect,
  useRecipientChoice,
  useRovingRadioGroup,
  useTicketAutocomplete,
  useTranslatedText,
  useTranslationContext,
  useUploadGate,
  useUserPromptHistory,
  useViewerTier,
  useVoiceDictation,
  userPromptHistory,
  withLocalModels,
  workStatusLabels,
  workStatusLabelsFrom
});
//# sourceMappingURL=index.cjs.map