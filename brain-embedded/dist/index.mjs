import {
  BROWSER_ENGINE_BASE_URL,
  DEFAULT_QUALITY_TOLERANCE,
  DEVICE_STRATEGIES,
  ENGINE_WORKER_FATAL,
  ENGINE_WORKER_IDLE_MS,
  ENGINE_WORKER_INVALIDATE,
  GATEWAY_ATTEMPT_TARGET,
  LOCAL_PICKER_GROUPS,
  PAGE_ENGINE_REPLY_TYPES,
  PAGE_ENGINE_REQUEST_TYPES,
  PagedKvCache,
  WEBLLM_ENGINE_BASE_URL,
  bandwidthBytes,
  canonicalLocalModelRef,
  catalogProbe,
  clientPinOf,
  compatibilityEquals,
  configPatchFromDeltas,
  createAdaptiveController,
  createBfiWorkerEngine,
  createControllerTuning,
  createEngineWorker,
  createHfModelStore,
  createLearner,
  createLocalModelStore,
  createPageEngineClient,
  defaultQualityScorer,
  deferredLocalModelStore,
  deviceStrategyOf,
  emptyStat,
  encodeCompatibilityKey,
  exactPrefixLength,
  fetchLocal,
  fingerprintWorkload,
  formatLocalModelRef,
  hostedDirectRef,
  isLocalModelRef,
  isOnDeviceRuntimeId,
  isPageEngineReply,
  isPageEngineRequest,
  isServableLocalModel,
  isServerStampedRuntimeId,
  isWasmTrap,
  kvBytesPerToken,
  localAuthHeaders,
  localCatalogModel,
  localChatCompletionsUrl,
  localFirstPlan,
  localModelLabel,
  localPickerView,
  localRuntime,
  normalizeLocalBaseUrl,
  normalizeLocalRuntimeId,
  observationFromExecution,
  observeStat,
  parseCompatibilityKey,
  parseLocalModelRef,
  planExecution,
  planQuantization,
  pricedId,
  probeHardware,
  rewriteToLocalUrl,
  runLocalFirst,
  runsOnDevice,
  serveEngineWorker,
  servePageEngines,
  servedIdentity,
  servedOnDevice,
  ucb1,
  variance,
  webGpuSupport
} from "./chunk-KTNJCFBP.mjs";
import {
  PREFLIGHT_PROBE_MS,
  bounded,
  budget,
  clearPendingWords,
  continuationLimits,
  forgetPendingWords,
  markPendingWordsRead,
  registerPendingWordsReplay,
  rememberPendingWords,
  replayPendingWords,
  setPendingWordsOwner,
  settledWithin,
  steerMetadata,
  within
} from "./chunk-2LW3MPZW.mjs";
import {
  BrainRequestError,
  FAILOVER_DISABLED,
  LOCAL_ENGINE_FAILURE_CODES,
  NOT_SIGNED_IN,
  NO_LOCAL_MODEL,
  NO_SPECIFIC_MODEL,
  PROVIDER_AUTH_REQUIRED,
  TOOLS_UNSUPPORTED,
  brainRequestError,
  chatErrorAction,
  markFailoverDisabled
} from "./chunk-DBJ3HAA6.mjs";
import {
  PageEngineError,
  abortReason,
  errorMessage,
  hasTools,
  memoizedProbe,
  reportPageEngineFailure
} from "./chunk-DQNLWD4K.mjs";
import {
  ANTHROPIC_RELEASES,
  BACK_TO_BACK_AT,
  BASE_BRANCHES,
  BIND_PENDING_HOLDER,
  BOUND_ONLY_VERSION,
  CHAT_STAMPED_CREATE_TOOLS,
  CHAT_TICKET_LIST_TOOL,
  CODE_CHANGE_TOOLS,
  CacheServedStreak,
  DECLINE_STATUS,
  DEFAULT_CHAT_ACTIVITY_LABELS,
  DEFAULT_EVIDENCE_POLICY,
  DEFAULT_ROUTE_THRESHOLD,
  DEFAULT_SHIP_POLICY,
  DEFAULT_TOOL_LIMIT,
  FAILURE_HARD_AT,
  FAILURE_NUDGE_AT,
  FINISH_RECORD_TURNS,
  FailureTally,
  HAND_OFF_CLASH_LABEL,
  HAND_OFF_MODE_LABEL,
  INFERENCE_MODES,
  LEXICAL_WEIGHTS,
  LOCAL_TICKET_CREATE_TOOL,
  LOCAL_WORKSPACE_TOOLS,
  MAX_ANNOUNCEMENT_RECOVERIES,
  MAX_BLOCKING_REVIEW_ROUNDS,
  MAX_FAILOVER_MODELS,
  MAX_OPEN_WORK_HOLDS,
  MAX_TOOL_RESULT_CHARS,
  MEDIAN_TURN_TOKENS,
  MISSING_ROLE_ERROR,
  NOT_STARTED_TASK_STATUSES,
  PREVIEW_REVIEW_TOOL,
  PROVENANCE_META_KEY,
  READS_BEFORE_DELEGATION_NUDGE,
  READ_FILE_RESULT_CHARS,
  REMEMBER_FACT_TOOLS,
  RESOLVE_OPEN_ISSUES,
  REVISIT_HARD_AT,
  REVISIT_NUDGE_AT,
  ROLE_GATE_REMEDIATION,
  RUN_CANCELLED_REASON,
  ReadCoverage,
  ReadsWithoutSpawn,
  RunKnowledgeRecorder,
  SCAN_STOP,
  SERVER_TICKET_CREATE_TOOL,
  SERVER_TICKET_LINK_TOOL,
  SERVER_TICKET_TOOLS,
  STEP_MESSAGE_ROLE,
  STOPPED_TURN_META_KEY,
  STOPPED_TURN_STEP,
  STUDIO_WORKSPACE_TOOLS,
  TICKETING_INTENTS,
  TICKET_FROM_DELTA_TOOL,
  TICKET_RECORDING_TOOLS,
  UNBACKED_TICKET_CLAIM_NOTICE,
  UNBACKED_WRITE_CLAIM_NOTICE,
  UNBOUND_DESTINATION,
  UNSCOPED_MUTATION_TOOLS,
  USAGE_SURFACES,
  USAGE_SURFACE_HEADER,
  VERIFY_DELEGATION_STEP,
  VERIFY_STEP,
  VISIT_QUESTION_SEPARATOR,
  WriteLedger,
  accountUsedInTrace,
  activityIcon,
  activityMessageCount,
  activityTarget,
  activityTone,
  advertisedToolName,
  announcesDeliverable,
  announcesUntakenAction,
  answeredInProseInTrace,
  applyReviewRoundCap,
  applyTaskStateUpdate,
  asProvenanceAccount,
  asksForChange,
  attachEvermindLearn,
  attemptedDelegation,
  betweenTurnsActivity,
  bracketDelta,
  buildBrainTriageReport,
  byoReasonHint,
  byoUnresolvedInTrace,
  byoUnresolvedSummary,
  canChangeCodeHere,
  canListChatTickets,
  canReviewInPreview,
  canRunInParallel,
  canShipHere,
  catalogToolNamesMentionedIn,
  changesBalance,
  chatActivityText,
  chatWorkLinkingDirective,
  chatWorkObligationTools,
  childWorkRefs,
  claimChatBind,
  claimsMissingToolData,
  classifyRequest,
  cleanFailoverModelIds,
  codeChangeFile,
  codeChangeTicketTitle,
  codeChangesOf,
  combineSpendSavings,
  computeBrainDiagnostics,
  computeCostMillicents,
  computeRunProgress,
  contextFoldActivity,
  continuationDirective,
  createComposingActivity,
  createEvidenceLedger,
  createLinkedToChat,
  declaresChatTicketListing,
  defaultInferenceMode,
  defaultPipelineRouting,
  defineRecordIndex,
  defineRecordPartition,
  describeBracketDelta,
  describeLiveStep,
  describeStreamFailure,
  destinationKey,
  detectAnnouncedButUnmadeToolCall,
  detectUnbackedTicketClaim,
  detectUnbackedWriteClaim,
  directCatalogId,
  dirtyPathsOf,
  downgradeDecision,
  drainRunSteering,
  dropPending,
  earlyDelegationNudge,
  editedFilesOf,
  editedPathsOf,
  entityIdsOf,
  estimateTokensFromChars,
  expandWithSynonyms,
  failureReason,
  fileIsUnchecked,
  fileToolKind,
  foldSpendSavings,
  formatAdvertised,
  formatAssistantTranscriptHeading,
  formatBrainDiagnostics,
  formatBrainProvenance,
  formatBytes,
  formatDispatchRefusals,
  formatEvermindLearnStep,
  formatModelScorecard,
  formatModelTurnLog,
  formatRunProgress,
  formatStaffingSummary,
  gatewayRoutingArgs,
  handOffModeSentence,
  handoffReserveTokens,
  handoffTokenBudget,
  hasEditIntent,
  hasExplicitQuestionIntent,
  hasRunInterrupt,
  hostOf,
  isActivityMessage,
  isCappedToolRole,
  isChildReportText,
  isCodeChangeTool,
  isCoderReask,
  isConnectedAccountUnused,
  isContinuationDirective,
  isCostLeverOn,
  isDelegationTool,
  isDispatchTool,
  isEvermindModel,
  isFailedToolResult,
  isImported,
  isInferenceMode,
  isLiveOwnStub,
  isLocalTicketCreateLabel,
  isLocalWorkspaceTool,
  isMalformedToolCall,
  isMatchableSpecItemId,
  isModelReply,
  isMutatingPlatformTool,
  isMutatingTool,
  isMutationTool,
  isOpenLinkedStatus,
  isOwnRecord,
  isOwnStub,
  isRateLimitFailure,
  isReadOnlyPlatformTool,
  isReadOnlyShellCall,
  isRepoPublishTool,
  isRepoStateReadTool,
  isRequestRefusalStatus,
  isShipMode,
  isSpawnTool,
  isStepMessage,
  isStoppedBeforeStart,
  isStoppedTurn,
  isTenantBudgetFailure,
  isTestPath,
  isTicketRecordingTool,
  isTicketWriteTool,
  isTruncatedTurn,
  isUnscopedMutationTool,
  isUsageSurface,
  isWorkItemWrite,
  journalWrite,
  judgeWith,
  lastServedModel,
  leftDelegationUndone,
  lexicalStems,
  limbicTraits,
  linkedTaskRows,
  linkedTicketsReviewedComplete,
  linkedTicketsStillOpen,
  linkedTicketsToAdvance,
  linkedTicketsToAdvanceFor,
  linkedTicketsToComplete,
  liveChatBindHolder,
  localToolsIn,
  measureWorkflow,
  measureWorkflowSync,
  memoryReplayable,
  memoryToolsIn,
  midRunNotice,
  modeOf,
  modelFailoverNotice,
  modelFailoversInTrace,
  modelScorecard,
  modelTurnLog,
  modelsUsedInTrace,
  narratedUnadvertisedInTrace,
  narrowByHold,
  newLocalRecord,
  newSteerKey,
  nextFallbackModel,
  normalizeEvidencePath,
  normalizeRelPath,
  normalizeRelPathKey,
  offersHandOff,
  onBaseBranch,
  openRun,
  outgoingGate,
  parseByoUnresolved,
  parseChatActivity,
  parseGitShortStatus,
  parseMessageProvenance,
  parseRoleGateRefusal,
  parseRunOutcomeTelemetry,
  parseSpecOpenItems,
  parseStepMessage,
  parseSyncId,
  perFileResults,
  placeholderLines,
  planModelWarning,
  planScopeClash,
  priceForUsage,
  priceTierBoundary,
  profileWorkload,
  progressDuration,
  promisesUnfinishedWork,
  publishAllowed,
  publishVerbOf,
  queueImport,
  queueRunSteering,
  rankLexically,
  recordShellFileRead,
  recordWorkSnapshot,
  reduceRunPolicy,
  releaseChatBind,
  renderPolicyDirectives,
  renderTaskState,
  repeatedFailureAdvisory,
  repeatedWriteNote,
  replacementAntiPatternNote,
  requestedReadWindow,
  requeueRunSteering,
  requiredDelegationRole,
  resolveAdvertisedToolName,
  resolveCallName,
  resolveContinuation,
  reviewGate,
  revisitAdvisory,
  roleCappedSelection,
  roleMayEdit,
  roleToolLimit,
  routeRun,
  runBudgetCapMillicents,
  runOutcomeRequestOf,
  runProgressVerdict,
  runSteeringSource,
  runToolInterruptibly,
  savedFactOf,
  scanByIndex,
  scopeClashCorrective,
  selectRecords,
  serverChatIdOf,
  sessionShippedInTrace,
  sessionWorkInTrace,
  shellPublishHint,
  shipDirective,
  shipNudge,
  shipPolicyOf,
  shipSourceLabel,
  shippedToBaseBranch,
  shortenTarget,
  singleReadsOf,
  snapshotPriceBook,
  specTicketCoverage,
  splitForParallel,
  splitLayoutLine,
  stableStringify,
  staffingSummaryInTrace,
  stallRecoveriesInTrace,
  stallUnrecoveredInTrace,
  stampRunChat,
  stepSig,
  stopIntent,
  stoppedBeforeStartRow,
  stoppedTurnMetadata,
  stripLeadingDotSlash,
  studioToolsIn,
  summarizeRouteRuns,
  syncIdText,
  ticketStatusMove,
  ticketToolVocabulary,
  toPosixPath,
  toolActivity,
  toolCallArgBytes,
  toolCallPaths,
  toolExposureInTrace,
  toolNameSet,
  toolNamesMentionedIn,
  toolResultRecord,
  toolSchemaTokens,
  traceWithPersistedSteps,
  trimToolResult,
  trivialDelegationRefusal,
  truncateMiddle,
  turnInterruption,
  undelegatedRequestNudge,
  utf8ByteLength,
  valueOfSlice,
  visitTarget,
  withAdvisory,
  withProvenanceMetadata,
  workFiledNotStaffedVerdict,
  workFinishPorts,
  workSupportsRoutingSample
} from "./chunk-EYDA5QVU.mjs";
import {
  ASK_USER_TOOL,
  ASK_USER_TOOL_SPEC,
  CHART_FENCE_GUIDE,
  DEFAULT_TOOL_FAILURE_STREAK,
  MALFORMED_CALL_RESULT,
  MID_TURN_META_KEY,
  TRUNCATED_CALL_RESULT,
  answerTextOf,
  asToolArgs,
  askUserAnchorId,
  askUserBlock,
  canonicalReasoningText,
  coerceAskUserPayload,
  detectRepetitionLoop,
  isMidTurnMetadata,
  liftProseAskUser,
  malformedCallLabel,
  malformedCallOutcome,
  parseAskUser,
  parseToolArgs,
  replayTextOf,
  selectPendingAskUser,
  serializeAskUser,
  splitVendorReasoning,
  stepRow,
  stripAskUser,
  stripReasoningTagsFromText,
  thoughtTextOf
} from "./chunk-4Z4TIP5B.mjs";
import {
  CommandRuns,
  ComposerCommandGoneError,
  HELP_COMMAND_ID,
  actionExecutor,
  classifyComposerLine,
  commandRunStatus,
  composerCommandActions,
  composerCommandName,
  createComposerCommandRegistry,
  createLocalComposerHost,
  describeComposerProblem,
  handleComposerInput,
  isCommandLine,
  mayBeComposerCommand,
  parseComposerInput,
  persistableReply,
  replyRowOf,
  replyText,
  replyToComposerLine,
  runCommandLine,
  startComposerJob
} from "./chunk-4B5UWL6N.mjs";
import {
  COMPOSER_COMMAND_META_KEY,
  composerCommandExchanges,
  composerCommandMetadata,
  isComposerCommandMessage,
  isComposerReply,
  parseComposerCommandRow,
  replyFromContent,
  storedComposerReply
} from "./chunk-LZ74H4IJ.mjs";

// src/config.tsx
import { createContext, useContext, useEffect, useMemo } from "react";

// src/xmlToolCalls.ts
var isSelfClosing = (dialect) => "closeAt" in dialect;
function skipSpace(text2, i) {
  while (i < text2.length && /\s/.test(text2[i])) i += 1;
  return i;
}
function objectEnd(text2, i) {
  let depth2 = 0;
  let inString = false;
  for (let j = i; j < text2.length; j += 1) {
    const c = text2[j];
    if (inString) {
      if (c === "\\") j += 1;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth2 += 1;
    else if (c === "}") {
      depth2 -= 1;
      if (depth2 === 0) return j + 1;
    }
  }
  return -1;
}
var PARTIAL_MAP_KEY = /^(?:"\d*"?\s*:?\s*)?$/;
var MAP_KEY = /^"\d+"\s*:\s*/;
var MAP_TERMINATOR = /^\}?\s*\??\s*\|?>?/;
function callMapEnd(buf, final) {
  const unfinished = (at) => final ? { at, length: buf.length - at } : null;
  let i = skipSpace(buf, 0);
  if (buf[i] === "{") i = skipSpace(buf, i + 1);
  for (; ; ) {
    const entryStart = i;
    const rest2 = buf.slice(i);
    const key = MAP_KEY.exec(rest2);
    if (!key) return PARTIAL_MAP_KEY.test(rest2) ? unfinished(entryStart) : { at: i, length: 0 };
    i += key[0].length;
    if (i >= buf.length) return unfinished(entryStart);
    if (buf[i] !== "{") return { at: entryStart, length: 0 };
    const end = objectEnd(buf, i);
    if (end < 0) return unfinished(entryStart);
    i = skipSpace(buf, end);
    if (i >= buf.length) return unfinished(end);
    if (buf[i] !== ",") break;
    i = skipSpace(buf, i + 1);
  }
  const rest = buf.slice(i);
  const terminator = MAP_TERMINATOR.exec(rest)[0];
  if (!final && terminator.length === rest.length && !terminator.endsWith(">")) return null;
  return { at: i, length: terminator.length };
}
function parseCallMap(body, seq) {
  const entries = body.trim().replace(/^\{/, "").replace(/,\s*$/, "");
  let map;
  try {
    map = JSON.parse(`{${entries}}`);
  } catch {
    return [];
  }
  return Object.values(map).flatMap((raw, index) => {
    const entry = raw;
    if (!entry || typeof entry.name !== "string" || !entry.name) return [];
    const args = entry.arguments ?? {};
    return [{ id: `xmltc_${seq}_${index}`, name: entry.name, args: typeof args === "string" ? args : JSON.stringify(args) }];
  });
}
var DIALECTS = [
  { prefix: "<tool_call>", open: /<tool_call>/, close: "</tool_call>", namedInOpenTag: false },
  { prefix: "<function_call>", open: /<function_call>/, close: "</function_call>", namedInOpenTag: false },
  { prefix: "<tool_use>", open: /<tool_use>/, close: "</tool_use>", namedInOpenTag: false },
  { prefix: "<invoke", open: /<invoke\s+name\s*=\s*"([^"]*)"\s*>/, close: "</invoke>", namedInOpenTag: true },
  { prefix: "<function=", open: /<function\s*=\s*([^>]+)>/, close: "</function>", namedInOpenTag: true },
  // Grok's own dialect, written when it drops out of native function calling:
  // `<xai:function_call name="read_file"><parameter name="path">…</parameter></xai:function_call>`.
  // `<function_call>` above needs the bare tag, so nothing matched it: the calls never
  // ran, the markup reached the transcript as "narration", and Grok, seeing its own
  // calls with no results, concluded the tools were not returning. The name is optional
  // in the pattern so a body carrying `{"name":…}` JSON is lifted too.
  { prefix: "<xai:function_call", open: /<xai:function_call(?:\s+name\s*=\s*"([^"]*)")?\s*>/, close: "</xai:function_call>", namedInOpenTag: true },
  // Grok's numbered call map (chat #106, grok-4.6): `<|"0":{"name":…,"arguments":{…}}, "1":{…} ?>`,
  // with or without the outer braces and never with a closing tag. Four calls written
  // this way ran nothing, and the turn decayed into counting.
  { prefix: "<|", open: /<\|\s*(?=\{?\s*"\d+"\s*:\s*\{)/, closeAt: callMapEnd, parseBody: parseCallMap }
];
var CALL_MAP_OPEN_TAIL = /<\|\s*\{?\s*(?:"\d*"?\s*:?\s*)?$/;
var CONTROL_TOKEN = /<+\|[a-z][a-z0-9_]{0,31}\|>/gi;
var CONTROL_TOKEN_TAIL = /<+(?:\|[a-z0-9_]{0,32}\|?)?$/i;
function stripControlTokens(text2) {
  return text2.replace(CONTROL_TOKEN, "");
}
function partialTailPrefix(buf, tag) {
  const max = Math.min(buf.length, tag.length - 1);
  for (let L = max; L > 0; L--) {
    if (buf.slice(buf.length - L) === tag.slice(0, L)) return L;
  }
  return 0;
}
function holdLength(buf) {
  let hold = 0;
  for (const d of DIALECTS) {
    hold = Math.max(hold, partialTailPrefix(buf, d.prefix));
    if (!isSelfClosing(d) && d.namedInOpenTag) {
      const idx = buf.lastIndexOf(d.prefix);
      if (idx >= 0 && !buf.slice(idx).includes(">")) hold = Math.max(hold, buf.length - idx);
    }
  }
  for (const tailPattern of [CALL_MAP_OPEN_TAIL, CONTROL_TOKEN_TAIL]) {
    const tail = tailPattern.exec(buf);
    if (tail) hold = Math.max(hold, tail[0].length);
  }
  return Math.min(hold, buf.length);
}
function findOpen(buf) {
  let best = null;
  for (const dialect of DIALECTS) {
    const m = dialect.open.exec(buf);
    if (!m) continue;
    if (best && m.index >= best.index) continue;
    best = { dialect, index: m.index, length: m[0].length, ...m[1] ? { name: m[1].trim() } : {} };
  }
  return best;
}
function callEnd(dialect, buf) {
  if (isSelfClosing(dialect)) return dialect.closeAt(buf, false);
  const at = buf.indexOf(dialect.close);
  return at >= 0 ? { at, length: dialect.close.length } : null;
}
function coerceArg(raw) {
  const v = raw.trim();
  if (v === "") return "";
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
}
function qwenText(raw) {
  return raw.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
}
function qwenArg(raw) {
  const v = qwenText(raw);
  if (/^(?:true|false|null)$/.test(v) || /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(v)) return JSON.parse(v);
  return v;
}
var ARG_KEY_VALUE = /<arg_key>([\s\S]*?)<\/arg_key>\s*<arg_value>([\s\S]*?)<\/arg_value>/g;
var PARAMETER_TAG = /<(?:xai:)?parameter(?:\s+name\s*=\s*"([^"]*)"|\s*=\s*([^>]+?))\s*>([\s\S]*?)<\/(?:xai:)?parameter>/g;
function argsFromTags(body) {
  const args = {};
  const rawArgs = {};
  let found = false;
  for (const re of [ARG_KEY_VALUE, PARAMETER_TAG]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(body)) !== null) {
      const key = (m.slice(1, -1).find((g) => g !== void 0) ?? "").trim();
      if (!key) continue;
      const value = m[m.length - 1];
      const qwen = re === PARAMETER_TAG && m[2] !== void 0;
      rawArgs[key] = qwen ? qwenText(value) : value.trim();
      args[key] = qwen ? qwenArg(value) : coerceArg(value);
      found = true;
    }
  }
  return found ? { args, rawArgs } : null;
}
function taggedCall(id, name, tagged) {
  return { id, name, args: JSON.stringify(tagged.args), rawArgs: tagged.rawArgs };
}
function parseNamedBody(name, body, seq) {
  if (!name) return null;
  const tagged = argsFromTags(body);
  if (tagged) return taggedCall(`xmltc_${seq}`, name, tagged);
  const jsonStart = body.indexOf("{");
  if (jsonStart >= 0) {
    try {
      const obj2 = JSON.parse(body.slice(jsonStart));
      return { id: `xmltc_${seq}`, name, args: JSON.stringify(obj2 ?? {}) };
    } catch {
    }
  }
  return { id: `xmltc_${seq}`, name, args: "{}" };
}
function parseWrappedNamed(trimmed, seq) {
  for (const dialect of DIALECTS) {
    if (isSelfClosing(dialect) || !dialect.namedInOpenTag) continue;
    const m = dialect.open.exec(trimmed);
    if (!m || m.index !== 0 || !m[1]) continue;
    const rest = trimmed.slice(m[0].length);
    const end = rest.lastIndexOf(dialect.close);
    return parseNamedBody(m[1].trim(), end >= 0 ? rest.slice(0, end) : rest, seq);
  }
  return null;
}
function parseInner(inner, seq) {
  const trimmed = inner.trim();
  if (!trimmed) return null;
  const wrapped = parseWrappedNamed(trimmed, seq);
  if (wrapped) return wrapped;
  const firstArg = trimmed.search(/<arg_key>|<(?:xai:)?parameter[\s=]/);
  if (firstArg >= 0) {
    const name = trimmed.slice(0, firstArg).trim();
    if (!name) return null;
    const tagged = argsFromTags(trimmed);
    return tagged ? taggedCall(`xmltc_${seq}`, name, tagged) : { id: `xmltc_${seq}`, name, args: "{}" };
  }
  const jsonStart = trimmed.indexOf("{");
  if (jsonStart >= 0) {
    const maybeName = trimmed.slice(0, jsonStart).trim();
    try {
      const obj2 = JSON.parse(trimmed.slice(jsonStart));
      if (maybeName) {
        return { id: `xmltc_${seq}`, name: maybeName, args: JSON.stringify(obj2 ?? {}) };
      }
      if (obj2 && typeof obj2 === "object" && typeof obj2.name === "string") {
        const a = obj2.arguments ?? obj2.parameters ?? obj2.input ?? {};
        const argsStr = typeof a === "string" ? a : JSON.stringify(a ?? {});
        return { id: `xmltc_${seq}`, name: obj2.name, args: argsStr };
      }
    } catch {
      if (maybeName) return { id: `xmltc_${seq}`, name: maybeName, args: "{}" };
    }
    return null;
  }
  return { id: `xmltc_${seq}`, name: trimmed, args: "{}" };
}
var CALL_MARKUP = /<\/?(?:[\w-]+:)?(?:function_call|tool_call|tool_use|invoke)\b/i;
function hasCallMarkup(text2) {
  return CALL_MARKUP.test(text2);
}
var XmlToolCallFilter = class {
  buf = "";
  inside = null;
  insideName;
  innerBuf = "";
  clean = "";
  calls = [];
  seq = 0;
  /** Close the call currently being accumulated and record it. A dialect whose name
   *  is optional in the open tag falls back to reading the name from the body. */
  commit() {
    const dialect = this.inside;
    const seq = this.seq++;
    if (dialect && isSelfClosing(dialect)) {
      this.calls.push(...dialect.parseBody(this.innerBuf, seq));
    } else {
      const parsed = dialect?.namedInOpenTag && this.insideName !== void 0 ? parseNamedBody(this.insideName, this.innerBuf, seq) : parseInner(this.innerBuf, seq);
      if (parsed) this.calls.push(parsed);
    }
    this.innerBuf = "";
    this.inside = null;
    this.insideName = void 0;
  }
  /** Feed a content delta; returns clean (markup-free) text to emit now. */
  push(delta) {
    this.buf += delta;
    let emit2 = "";
    for (; ; ) {
      if (!this.inside) {
        const open2 = findOpen(this.buf);
        if (open2) {
          emit2 += this.buf.slice(0, open2.index);
          this.buf = this.buf.slice(open2.index + open2.length);
          this.inside = open2.dialect;
          this.insideName = open2.name;
          this.innerBuf = "";
          continue;
        }
        const hold2 = holdLength(this.buf);
        emit2 += this.buf.slice(0, this.buf.length - hold2);
        this.buf = hold2 ? this.buf.slice(this.buf.length - hold2) : "";
        break;
      }
      const end = callEnd(this.inside, this.buf);
      if (end) {
        this.innerBuf += this.buf.slice(0, end.at);
        this.buf = this.buf.slice(end.at + end.length);
        this.commit();
        continue;
      }
      const hold = isSelfClosing(this.inside) ? this.buf.length : partialTailPrefix(this.buf, this.inside.close);
      this.innerBuf += this.buf.slice(0, this.buf.length - hold);
      this.buf = hold ? this.buf.slice(this.buf.length - hold) : "";
      break;
    }
    emit2 = stripControlTokens(emit2);
    this.clean += emit2;
    return emit2;
  }
  /** End of stream: flush held-back text and close any unterminated call. */
  flush() {
    let emit2 = "";
    if (this.inside && isSelfClosing(this.inside)) {
      const end = this.inside.closeAt(this.buf, true) ?? { at: this.buf.length, length: 0 };
      this.innerBuf += this.buf.slice(0, end.at);
      emit2 = stripControlTokens(this.buf.slice(end.at + end.length));
      this.commit();
    } else if (this.inside) {
      this.innerBuf += this.buf;
      this.commit();
    } else {
      emit2 = stripControlTokens(this.buf);
    }
    this.buf = "";
    this.innerBuf = "";
    this.clean += emit2;
    return emit2;
  }
  /** The full clean text accumulated so far. */
  cleanText() {
    return this.clean;
  }
  /** Tool calls lifted out of the text. */
  toolCalls() {
    return this.calls;
  }
};
function extractXmlToolCalls(raw) {
  const f = new XmlToolCallFilter();
  f.push(raw);
  f.flush();
  return { text: f.cleanText(), toolCalls: f.toolCalls() };
}

// src/xmlToolArgTypes.ts
function asType(value, type) {
  const types = Array.isArray(type) ? type : [type];
  const text2 = value.trim();
  for (const t of types) {
    if (t === "string") return void 0;
    if ((t === "object" || t === "array") && /^[[{]/.test(text2)) {
      let parsed;
      try {
        parsed = JSON.parse(text2);
      } catch {
        parsed = void 0;
      }
      if (t === "array" ? Array.isArray(parsed) : parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    }
    if ((t === "number" || t === "integer") && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(text2)) {
      const n2 = Number(text2);
      if (t === "number" || Number.isInteger(n2)) return n2;
    }
    if (t === "boolean" && (text2 === "true" || text2 === "false")) return text2 === "true";
  }
  return void 0;
}
var plain = ({ id, name, args }) => ({ id, name, args });
function typeXmlToolArgs(calls, tools) {
  const schemas = new Map((tools ?? []).map((t) => [t.function.name, t.function.parameters]));
  return calls.map((call2) => plain(typed(call2, schemas)));
}
function typed(call2, schemas) {
  const props = schemas.get(call2.name)?.properties ?? void 0;
  if (!props) return call2;
  let args;
  try {
    const parsed = JSON.parse(call2.args);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return call2;
    args = parsed;
  } catch {
    return call2;
  }
  let changed2 = false;
  for (const [key, value] of Object.entries(args)) {
    const type = props[key]?.type;
    if (type === void 0) continue;
    const text2 = call2.rawArgs?.[key] ?? (typeof value === "string" ? value : void 0);
    if (text2 === void 0) continue;
    const next = type === "string" || Array.isArray(type) && type[0] === "string" ? text2 : asType(text2, type);
    if (next === void 0 || next === value) continue;
    args[key] = next;
    changed2 = true;
  }
  return changed2 ? { ...call2, args: JSON.stringify(args) } : call2;
}

// src/networkErrorDetail.ts
var MAX_DEPTH = 4;
function causeChain(e) {
  const levels = [];
  let current = e;
  for (let depth2 = 0; current !== void 0 && current !== null && depth2 < MAX_DEPTH; depth2++) {
    levels.push(current instanceof AggregateError && current.errors.length > 0 ? current.errors : [current]);
    current = current instanceof Error ? current.cause : void 0;
  }
  return levels;
}
function describeOne(e) {
  if (!(e instanceof Error)) return String(e);
  const code = e.code;
  const message = e.message.trim();
  if (!message) return typeof code === "string" && code ? code : e.name;
  return typeof code === "string" && code && !message.includes(code) ? `${code}: ${message}` : message;
}
function describeNetworkError(e) {
  const parts = [];
  for (const level of causeChain(e)) {
    const part = level.map(describeOne).filter((s, i, all) => all.indexOf(s) === i).join(" | ");
    if (part && !parts.includes(part)) parts.push(part);
  }
  return parts.join(" \u2190 ");
}
var NEVER_CONNECTED = /* @__PURE__ */ new Set([
  "ECONNREFUSED",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT"
]);
function isConnectFailure(e) {
  return causeChain(e).some((level) => level.some((err) => {
    const { code, syscall } = err ?? {};
    return typeof code === "string" && (NEVER_CONNECTED.has(code) || code === "ETIMEDOUT" && syscall === "connect");
  }));
}
var CONNECT_RETRY_DELAYS_MS = [1e3, 2e3, 4e3, 8e3, 16e3];
function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
async function retryOnConnectFailure(send, opts = {}) {
  const delays = opts.delaysMs ?? CONNECT_RETRY_DELAYS_MS;
  for (let attempt = 0; ; attempt++) {
    try {
      return await send();
    } catch (e) {
      if (opts.signal?.aborted) throw opts.signal.reason ?? e;
      if (attempt >= delays.length || !isConnectFailure(e)) throw e;
      const delay = delays[attempt];
      opts.onRetry?.(attempt + 1, delay, describeNetworkError(e));
      await pause(delay, opts.signal);
    }
  }
}

// src/streamIdleWatchdog.ts
var STREAM_IDLE_MS = 24e4;
var StreamIdleError = class extends Error {
  /** The silence that was exceeded, so the caller can say it in its own message. */
  idleMs;
  constructor(idleMs) {
    super(`the stream produced no bytes for ${Math.round(idleMs / 1e3)}s`);
    this.name = "StreamIdleError";
    this.idleMs = idleMs;
  }
};
async function readWithIdleWatchdog(reader, opts = {}) {
  const idleMs = opts.idleMs ?? STREAM_IDLE_MS;
  const read = reader.read();
  if (!Number.isFinite(idleMs) || idleMs <= 0) return read;
  read.catch(() => void 0);
  let timer;
  const idle = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new StreamIdleError(idleMs);
      opts.onIdle?.(idleMs);
      reject(error);
      try {
        const cancelled = reader.cancel(error);
        if (cancelled && typeof cancelled.catch === "function") {
          cancelled.catch(() => void 0);
        }
      } catch {
      }
    }, idleMs);
  });
  try {
    return await Promise.race([read, idle]);
  } finally {
    if (timer !== void 0) clearTimeout(timer);
  }
}

// src/effort.ts
var DEFAULT_MAX_TOKENS = 4096;
var EFFORT_PROFILES = {
  quick: {
    effort: "quick",
    maxTokens: 2048,
    reasoningLevel: "low",
    thinkingBudgetTokens: 2048,
    directive: "Effort: favour a fast, concise, direct answer. Keep exploration minimal unless the task truly requires more."
  },
  balanced: {
    effort: "balanced",
    maxTokens: DEFAULT_MAX_TOKENS,
    reasoningLevel: "medium",
    thinkingBudgetTokens: 8192,
    directive: ""
  },
  thorough: {
    effort: "thorough",
    maxTokens: 16384,
    reasoningLevel: "high",
    thinkingBudgetTokens: 16384,
    directive: "Effort: apply maximum rigor. Be exhaustive, consider edge cases, verify your work, and do not stop until the task is fully complete."
  }
};
function effortProfile(effort) {
  return EFFORT_PROFILES[effort] ?? EFFORT_PROFILES.balanced;
}
var TOOL_TURN_MIN_MAX_TOKENS = EFFORT_PROFILES.thorough.maxTokens;
function turnMaxTokens(effortMaxTokens, canCallTools) {
  if (!canCallTools) return effortMaxTokens;
  return Math.max(effortMaxTokens ?? 0, TOOL_TURN_MIN_MAX_TOKENS);
}
function isEffort(value) {
  return value === "quick" || value === "balanced" || value === "thorough";
}
function reasoningForRun(o) {
  return o.thinking ? { level: effortProfile(o.effort).reasoningLevel } : void 0;
}

// src/streamErrors.ts
var StreamInterruptedError = class extends Error {
  model;
  /** What the failed request looked like (destination, phase, elapsed, size) - for logs and triage. */
  detail;
  /**
   * The model was PICKED (named and held strictly) and stayed silent or dropped the connection - the only interruption
   * where "choose another model" is the right offer. Never set for an in-band provider error.
   */
  pinned;
  constructor(message, model, detail, options) {
    super(message);
    this.name = "StreamInterruptedError";
    this.model = model;
    this.pinned = options?.pinned === true;
    if (detail) this.detail = detail;
  }
};
var TransportError = class extends Error {
  model;
  /**
   * The gateway could not be reached at all, and stayed unreachable through every
   * backoff retry. Another model cannot help — none was ever asked — so the caller
   * reports the outage instead of retrying.
   */
  unreachable;
  /** As {@link StreamInterruptedError.pinned}. */
  pinned;
  constructor(message, model = void 0, options) {
    super(message, options?.cause !== void 0 ? { cause: options.cause } : void 0);
    this.name = "TransportError";
    this.model = model;
    this.unreachable = options?.unreachable === true;
    this.pinned = options?.pinned === true;
  }
};
var LOOP_QUOTE_CHARS = 90;
var RepetitionLoopError = class extends StreamInterruptedError {
  kept;
  block;
  copies;
  // Structural, not `RepetitionLoop` by name: this class is published, and its
  // declaration must not reach into the source-only loop package for a type.
  constructor(loop, model) {
    const quote = loop.block.trim();
    const shown = quote.length > LOOP_QUOTE_CHARS ? `${quote.slice(0, LOOP_QUOTE_CHARS - 1).trimEnd()}\u2026` : quote;
    super(`the model got stuck repeating itself (${loop.copies}\xD7 "${shown}")`, model);
    this.name = "RepetitionLoopError";
    this.kept = loop.kept;
    this.block = loop.block;
    this.copies = loop.copies;
  }
};

// src/streamChatCompletion.ts
var UPSTREAM_EVIDENCE_FIELD = "x_builderforce_upstream";
function readUpstreamEvidence(frame) {
  const raw = frame?.[UPSTREAM_EVIDENCE_FIELD];
  if (!raw || typeof raw.functionCalls !== "number") return void 0;
  return {
    items: raw.items && typeof raw.items === "object" ? raw.items : {},
    functionCalls: raw.functionCalls,
    recovered: typeof raw.recovered === "number" ? raw.recovered : 0
  };
}
var GATEWAY_ROUTING_FIELD = "_builderforce";
function readGatewayRouting(frame) {
  const raw = frame?.[GATEWAY_ROUTING_FIELD];
  if (!raw || !Array.isArray(raw.failovers)) return void 0;
  const failovers = raw.failovers.flatMap((f) => {
    const o = f;
    return o && typeof o.model === "string" ? [{ model: o.model, vendor: String(o.vendor ?? ""), code: Number.isFinite(Number(o.code)) ? Number(o.code) : 0, ...o.kind ? { kind: String(o.kind) } : {} }] : [];
  });
  const candidates = Array.isArray(raw.candidates) ? raw.candidates.filter((c) => typeof c === "string") : void 0;
  return {
    failovers,
    ...candidates?.length ? { candidates } : {},
    ...typeof raw.traceId === "string" ? { traceId: raw.traceId } : {}
  };
}
async function defaultMapError(res) {
  return brainRequestError(res.status, await readErrorBody(res), res.statusText);
}
async function readErrorBody(res) {
  return res.json().catch(() => ({}));
}
async function streamChatCompletion(opts, handlers = {}) {
  const request = new AbortController();
  const onCallerAbort = () => request.abort();
  if (opts.signal?.aborted) request.abort();
  else opts.signal?.addEventListener("abort", onCallerAbort, { once: true });
  try {
    return await runStreamChatCompletion(opts, handlers, request);
  } finally {
    opts.signal?.removeEventListener("abort", onCallerAbort);
  }
}
async function runStreamChatCompletion(opts, handlers, request) {
  const { transport } = opts;
  const token = transport.getToken();
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const gateway = transport.wire !== "openai";
  const body = {
    messages: opts.messages,
    ...transport.providerSampling ? {} : { temperature: opts.temperature ?? 0.3 },
    max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
    stream: true,
    // Ask the gateway to emit a trailing `usage` chunk (OpenAI stream_options).
    // Providers that ignore it simply omit usage — the parse below is tolerant.
    stream_options: { include_usage: true }
  };
  const model = opts.model ?? transport.defaultModel;
  if (model) body.model = model;
  if (opts.prompt_cache_key) body.prompt_cache_key = opts.prompt_cache_key;
  if (gateway) {
    if (model && opts.modelStrict) body.strict = true;
    if (opts.routingMode) body.routingMode = opts.routingMode;
    if (opts.excludeModels && opts.excludeModels.length > 0) body.excludeModels = opts.excludeModels;
    if (opts.role) body.role = opts.role;
    if (opts.arcStage) body.arcStage = opts.arcStage;
  }
  if (opts.tools && opts.tools.length > 0) {
    body.tools = opts.tools;
    body.tool_choice = opts.tool_choice ?? "auto";
  }
  if (gateway && opts.reasoning && opts.reasoning.level !== "off") {
    body.reasoning = { level: opts.reasoning.level };
  }
  if (gateway && opts.metadata) {
    const meta = Object.fromEntries(
      Object.entries(opts.metadata).filter(([, v]) => v !== void 0 && v !== null)
    );
    if (Object.keys(meta).length > 0) body.metadata = meta;
  }
  const doFetch = transport.fetch ?? ((input, init) => fetch(input, init));
  const idleMs = opts.idleTimeoutMs ?? STREAM_IDLE_MS;
  const pinned = !!opts.model && !!opts.modelStrict;
  let attemptStartedAt = Date.now();
  let attemptSignal;
  const requestJson = JSON.stringify(body);
  const requestBytes = new TextEncoder().encode(requestJson).byteLength;
  const failureDetail = (phase, extra = {}) => {
    const credential = transport.credentialState?.(attemptSignal);
    return {
      phase,
      destination: transport.destination ? { kind: "provider", ...transport.destination } : { kind: "gateway", label: "the gateway", host: hostOf(transport.baseUrl) },
      elapsedMs: Date.now() - attemptStartedAt,
      idleMs: extra.idle ?? idleMs,
      requestBytes,
      messageCount: opts.messages.length,
      toolCount: opts.tools?.length ?? 0,
      ...extra.bytesReceived !== void 0 ? { bytesReceived: extra.bytesReceived } : {},
      ...credential ? { credential } : {}
    };
  };
  const headerDeadlineOn = Number.isFinite(idleMs) && idleMs > 0;
  let headerTimedOut = false;
  const sendOnce = () => {
    attemptStartedAt = Date.now();
    const attempt = new AbortController();
    attemptSignal = attempt.signal;
    const forwardStop = () => attempt.abort();
    if (request.signal.aborted) attempt.abort();
    else request.signal.addEventListener("abort", forwardStop, { once: true });
    const deadline = headerDeadlineOn ? setTimeout(() => {
      headerTimedOut = true;
      attempt.abort();
    }, idleMs) : void 0;
    return doFetch(`${transport.baseUrl}/llm/v1/chat/completions`, {
      method: "POST",
      headers,
      body: requestJson,
      signal: attempt.signal
    }).finally(() => clearTimeout(deadline));
  };
  let res;
  try {
    res = await retryOnConnectFailure(
      sendOnce,
      { signal: request.signal, ...handlers.onConnectRetry ? { onRetry: handlers.onConnectRetry } : {} }
    );
  } catch (e) {
    if (opts.signal?.aborted || request.signal.aborted) throw e;
    if (headerTimedOut) {
      const quiet = Math.round(idleMs / 1e3);
      throw new StreamInterruptedError(
        transport.destination ? `${transport.destination.label} (${transport.destination.host}) sent no response for ${quiet}s` : `the gateway sent nothing for ${quiet}s`,
        model,
        failureDetail("headers"),
        { pinned }
      );
    }
    if (e instanceof TypeError) {
      throw new TransportError(describeNetworkError(e), void 0, { cause: e, unreachable: isConnectFailure(e), pinned });
    }
    throw e;
  }
  if (res.status === 401) transport.onUnauthorized?.(res, !!token);
  if (!res.ok) throw await (transport.mapError ?? defaultMapError)(res);
  let headerModel = null;
  try {
    headerModel = res.headers?.get?.("x-builderforce-model") || null;
  } catch {
    headerModel = null;
  }
  let streamModel = null;
  const resolvedModel = () => headerModel ?? streamModel ?? void 0;
  let headerVendor = null;
  try {
    headerVendor = res.headers?.get?.("x-builderforce-vendor") || null;
  } catch {
    headerVendor = null;
  }
  const resolvedVendor = () => headerVendor ?? void 0;
  let headerAccount = null;
  try {
    headerAccount = res.headers?.get?.("x-builderforce-account") || null;
  } catch {
    headerAccount = null;
  }
  const account = () => headerAccount ?? void 0;
  let headerByoUnresolved = null;
  try {
    headerByoUnresolved = res.headers?.get?.("x-builderforce-byo-unresolved") || null;
  } catch {
    headerByoUnresolved = null;
  }
  const byoUnresolved = () => headerByoUnresolved ?? void 0;
  let headerProviderCap = null;
  try {
    headerProviderCap = res.headers?.get?.("x-builderforce-provider-cap") || null;
  } catch {
    headerProviderCap = null;
  }
  const providerCap = () => headerProviderCap ?? void 0;
  let modelAnnounced = false;
  const announceModel = () => {
    const known = resolvedModel();
    if (modelAnnounced || !known) return;
    modelAnnounced = true;
    handlers.onModel?.(known, account());
  };
  announceModel();
  let usage;
  const readUsage = (u) => {
    if (!u || typeof u !== "object") return;
    const o = u;
    const num2 = (x) => typeof x === "number" && Number.isFinite(x) ? x : void 0;
    const cacheRead = num2(o.cache_read_input_tokens) ?? num2(o.prompt_tokens_details?.cached_tokens);
    const cacheCreation = num2(o.cache_creation_input_tokens) ?? num2(o.prompt_tokens_details?.cache_write_tokens);
    const next = {
      prompt: num2(o.prompt_tokens),
      completion: num2(o.completion_tokens),
      total: num2(o.total_tokens),
      ...cacheRead != null ? { cacheRead } : {},
      ...cacheCreation != null ? { cacheCreation } : {}
    };
    if (next.prompt != null || next.completion != null || next.total != null) usage = next;
  };
  let upstream;
  let routing;
  const toolAcc = /* @__PURE__ */ new Map();
  const xml = new XmlToolCallFilter();
  let finishReason = null;
  let shown = "";
  const allToolCalls = () => [...assemble(toolAcc), ...typeXmlToolArgs(xml.toolCalls(), opts.tools)];
  const reader = res.body?.getReader();
  if (!reader) {
    const data = await res.json().catch(() => null);
    if (typeof data?.model === "string" && data.model) streamModel = data.model;
    announceModel();
    readUsage(data?.usage);
    upstream = readUpstreamEvidence(data);
    const choice = data?.choices?.[0];
    const { text: text2, toolCalls: xmlCalls } = extractXmlToolCalls(choice?.message?.content ?? "");
    const loop = detectRepetitionLoop(text2);
    if (loop) throw new RepetitionLoopError(loop, resolvedModel());
    if (text2) handlers.onTextDelta?.(text2);
    (choice?.message?.tool_calls ?? []).forEach((tc, i) => {
      const idx = tc.index ?? i;
      toolAcc.set(idx, { id: tc.id ?? "", name: tc.function?.name ?? "", args: tc.function?.arguments ?? "" });
    });
    finishReason = choice?.finish_reason ?? null;
    handlers.onDone?.(finishReason);
    return { text: text2, toolCalls: [...assemble(toolAcc), ...typeXmlToolArgs(xmlCalls, opts.tools)], finishReason, resolvedModel: resolvedModel(), resolvedVendor: resolvedVendor(), account: account(), byoUnresolved: byoUnresolved(), providerCap: providerCap(), usage, upstream, ...routing ? { gateway: routing } : {} };
  }
  const decoder = new TextDecoder();
  let buffer = "";
  let bytesReceived = 0;
  while (true) {
    let chunkRead;
    try {
      chunkRead = await readWithIdleWatchdog(reader, { idleMs });
    } catch (e) {
      if (opts.signal?.aborted) throw e;
      if (e instanceof StreamIdleError) {
        throw new StreamInterruptedError(`the stream went silent for ${Math.round(e.idleMs / 1e3)}s`, resolvedModel(), failureDetail("body", { idle: e.idleMs, bytesReceived }), { pinned });
      }
      throw new StreamInterruptedError(`the stream dropped mid-answer: ${describeNetworkError(e)}`, resolvedModel(), failureDetail("body", { bytesReceived }), { pinned });
    }
    const { done, value } = chunkRead;
    if (done) break;
    bytesReceived += value?.byteLength ?? 0;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line2 of lines) {
      const trimmed = line2.trim();
      if (!trimmed.startsWith("data: ")) continue;
      const payload = trimmed.slice(6).trim();
      if (payload === "[DONE]") {
        const tail2 = xml.flush();
        if (tail2) handlers.onTextDelta?.(tail2);
        handlers.onDone?.(finishReason);
        return { text: xml.cleanText(), toolCalls: allToolCalls(), finishReason, resolvedModel: resolvedModel(), resolvedVendor: resolvedVendor(), account: account(), byoUnresolved: byoUnresolved(), providerCap: providerCap(), usage, upstream, ...routing ? { gateway: routing } : {} };
      }
      let parsed;
      try {
        parsed = JSON.parse(payload);
      } catch {
        continue;
      }
      if (parsed.error) {
        const message = typeof parsed.error === "string" ? parsed.error : parsed.error.message ?? "unknown error";
        reader.cancel().catch(() => void 0);
        throw new StreamInterruptedError(`the model failed mid-answer: ${message}`, resolvedModel(), failureDetail("body", { bytesReceived }));
      }
      if (!streamModel && typeof parsed.model === "string" && parsed.model) streamModel = parsed.model;
      announceModel();
      if (parsed.usage) readUsage(parsed.usage);
      upstream = readUpstreamEvidence(parsed) ?? upstream;
      routing = readGatewayRouting(parsed) ?? routing;
      const choice = parsed.choices?.[0];
      if (choice?.finish_reason) finishReason = choice.finish_reason;
      const contentDelta = (typeof choice?.delta?.content === "string" ? choice.delta.content : null) || parsed.response || parsed.text || parsed.delta || "";
      if (contentDelta) {
        const visible = xml.push(contentDelta);
        if (visible) {
          shown += visible;
          const loop = detectRepetitionLoop(shown);
          if (loop) {
            reader.cancel().catch(() => void 0);
            throw new RepetitionLoopError(loop, resolvedModel());
          }
          handlers.onTextDelta?.(visible);
        }
      }
      const tcDeltas = choice?.delta?.tool_calls;
      if (tcDeltas) {
        for (let i = 0; i < tcDeltas.length; i++) {
          const d = tcDeltas[i];
          const idx = d.index ?? i;
          const cur = toolAcc.get(idx) ?? { id: "", name: "", args: "" };
          if (d.id) cur.id = d.id;
          if (d.function?.name) cur.name = d.function.name;
          if (d.function?.arguments) cur.args += d.function.arguments;
          toolAcc.set(idx, cur);
          handlers.onToolCallDelta?.(idx, {
            id: d.id,
            name: d.function?.name,
            argsFragment: d.function?.arguments
          });
        }
      }
    }
  }
  const tail = xml.flush();
  if (tail) handlers.onTextDelta?.(tail);
  handlers.onDone?.(finishReason);
  return { text: xml.cleanText(), toolCalls: allToolCalls(), finishReason, resolvedModel: resolvedModel(), resolvedVendor: resolvedVendor(), account: account(), byoUnresolved: byoUnresolved(), providerCap: providerCap(), usage, upstream, ...routing ? { gateway: routing } : {} };
}
function assemble(acc) {
  return [...acc.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => ({ id: v.id, name: v.name, args: v.args })).filter((c) => c.name.length > 0);
}

// src/config.tsx
import { jsx } from "react/jsx-runtime";
function resolveBrainStream(config) {
  return config.stream ?? ((opts, handlers) => streamChatCompletion({ ...opts, transport: config.transport }, handlers));
}
var DEFAULT_SYSTEM_PROMPT = "You are Brain, a helpful AI assistant. Be concise and use markdown when helpful.";
var BrainConfigContext = createContext(null);
function BrainProvider({
  config,
  children
}) {
  const runtime = useMemo(
    () => ({
      transport: config.transport,
      persistence: config.persistence,
      resolveSystemPrompt: config.resolveSystemPrompt ?? (() => DEFAULT_SYSTEM_PROMPT),
      stream: resolveBrainStream(config),
      ...config.imagePrep ? { imagePrep: config.imagePrep } : {}
    }),
    [config]
  );
  useEffect(() => {
    registerPendingWordsReplay(runtime.persistence);
    return () => registerPendingWordsReplay(null);
  }, [runtime.persistence]);
  return /* @__PURE__ */ jsx(BrainConfigContext.Provider, { value: runtime, children });
}
function useOptionalBrainConfig() {
  return useContext(BrainConfigContext);
}
function useBrainConfig() {
  const ctx = useContext(BrainConfigContext);
  if (!ctx) throw new Error("useBrainConfig must be used within a BrainProvider");
  return ctx;
}

// src/localFirstPersistence.ts
import { summarizeTranscript } from "@seanhogg/builderforce-memory/working";

// src/keyedRows.ts
function slotKeyedRows(rows, find) {
  const firstOf = /* @__PURE__ */ new Map();
  return rows.map((row, index) => {
    const key = row.eventKey;
    if (!key) return { kind: "new", row, key: void 0 };
    const prior = find(key);
    if (prior !== void 0) return { kind: "known", prior };
    const earlier = firstOf.get(key);
    if (earlier !== void 0) return { kind: "repeat", of: earlier };
    firstOf.set(key, index);
    return { kind: "new", row, key };
  });
}

// src/runStore/numericChatId.ts
function numericChatId(key) {
  return typeof key === "number" ? key : void 0;
}

// ../packages/creation-canvas-contract/src/roomDesign.ts
var CANVAS_ROOM_DESIGN_SCHEMA_VERSION = 1;
var ROOM_FURNITURE_SPECS = {
  tableRound: { footprint: [2.7, 0.74, 2.7], seats: [], rests: true, round: true, solid: true },
  tableLong: { footprint: [5.2, 0.74, 1.5], seats: [], rests: true, solid: true },
  desk: { footprint: [1.6, 0.74, 0.8], seats: [], rests: true, solid: true },
  counter: { footprint: [2.6, 0.9, 0.7], seats: [], rests: true, solid: true },
  // A seat's spot is just BEHIND the piece (+Z, the sitter's back): the room's
  // bodies are standing figures, and one drawn inside a chair reads as a collision.
  chair: { footprint: [0.55, 0.9, 0.55], seats: [[0, 0.45]], rests: false, solid: false },
  stool: { footprint: [0.4, 0.7, 0.4], seats: [[0, 0.35]], rests: false, solid: false },
  sofa: { footprint: [1.9, 0.8, 0.9], seats: [[-0.5, 0.75], [0.5, 0.75]], rests: false, solid: true },
  partition: { footprint: [1.7, 1.4, 0.06], seats: [], rests: false, solid: true },
  whiteboard: { footprint: [1.8, 1.2, 0.06], seats: [], rests: false, solid: true, wallMounted: true, color: "#f4f6f8", takesImage: true },
  screen: { footprint: [2.4, 1.4, 0.08], seats: [], rests: false, solid: true, wallMounted: true, color: "#0f172a", takesImage: true },
  poster: { footprint: [1, 1.4, 0.04], seats: [], rests: false, solid: false, wallMounted: true, takesImage: true },
  shelf: { footprint: [1.2, 1.8, 0.35], seats: [], rests: false, solid: true },
  fridge: { footprint: [0.8, 1.8, 0.75], seats: [], rests: false, solid: true, color: "#d9dee5" },
  plant: { footprint: [0.5, 1.3, 0.5], seats: [], rests: false, round: true, solid: true, color: "#3f8f4f" },
  lamp: { footprint: [0.35, 1.6, 0.35], seats: [], rests: false, round: true, solid: false, color: "#f5e6b8" },
  rug: { footprint: [3, 0.02, 2], seats: [], rests: false, solid: false, color: "#7c6f9c" },
  model: { footprint: [1, 1, 1], seats: [], rests: false, solid: true, takesModel: true }
};
var STANDUP_ROOM = {
  floorWidth: 14,
  floorDepth: 10.4,
  wallHeight: 4.2,
  tableRadius: 1.35,
  tableHeight: 0.74
};
function piece(id, kind, x, z, yaw = 0, extra = {}) {
  return { id, kind, position: extra.position ?? [x, 0, z], yaw, scale: extra.scale ?? [1, 1, 1], ...extra.color ? { color: extra.color } : {} };
}
function standupRoom() {
  const diameter = STANDUP_ROOM.tableRadius * 2;
  const [w, h, d] = ROOM_FURNITURE_SPECS.tableRound.footprint;
  return {
    schemaVersion: CANVAS_ROOM_DESIGN_SCHEMA_VERSION,
    layout: "standup",
    floor: { width: STANDUP_ROOM.floorWidth, depth: STANDUP_ROOM.floorDepth },
    wall: { height: STANDUP_ROOM.wallHeight },
    furniture: [
      piece("tableRound-1", "tableRound", 0, 0, 0, { scale: [diameter / w, STANDUP_ROOM.tableHeight / h, diameter / d] })
    ]
  };
}
function defaultCanvasRoomDesign() {
  return standupRoom();
}
function roomDesignGeometry(design) {
  const rests = design.furniture.flatMap((item) => {
    const spec = ROOM_FURNITURE_SPECS[item.kind];
    if (!spec.rests) return [];
    return [{
      x: item.position[0],
      z: item.position[2],
      halfX: spec.footprint[0] * item.scale[0] / 2,
      halfZ: spec.footprint[2] * item.scale[2] / 2,
      yaw: item.yaw,
      height: item.position[1] + spec.footprint[1] * item.scale[1],
      round: !!spec.round
    }];
  });
  return {
    halfWidth: design.floor.width / 2,
    halfDepth: design.floor.depth / 2,
    wallZ: -design.floor.depth / 2,
    wallHeight: design.wall.height,
    rests
  };
}

// ../packages/creation-canvas-contract/src/roomGeometryDefault.ts
var geometry = roomDesignGeometry(defaultCanvasRoomDesign());
var DEFAULT_ROOM_GEOMETRY = Object.freeze({
  ...geometry,
  rests: Object.freeze(geometry.rests.map((rest) => Object.freeze({ ...rest })))
});

// ../packages/creation-canvas-contract/src/agentCanvasTools.ts
var CANVAS_AGENT_TOOLS = [
  {
    key: "canvas.board.read",
    action: "canvas_read_snapshot",
    mutates: false,
    description: "Read the canvas board: every object with its id, kind, title and the fields it accepts, and the connections between them. Read it before adding, so you change what is there instead of duplicating it."
  },
  {
    key: "canvas.objects.read",
    action: "canvas_read_object",
    mutates: false,
    description: "Read one canvas object in full by its id or the title a person used for it."
  },
  {
    key: "canvas.objects.add",
    action: "canvas_add_object",
    mutates: true,
    description: "Add a fully authored object to the canvas board (a document, a board, a table, a pipeline, a chart \u2026). It appears on the board and in the room, attributed to you."
  },
  {
    key: "canvas.objects.update",
    action: "canvas_update_object",
    mutates: true,
    description: "Change the authored fields of an object already on the canvas board. The change is recorded under your name."
  },
  {
    key: "canvas.objects.delete",
    action: "canvas_delete_object",
    mutates: true,
    description: "Remove an object and its connections from the canvas board. A person reviews a removal before it applies."
  },
  {
    key: "canvas.objects.arrange",
    action: "canvas_arrange_objects",
    mutates: true,
    description: "Lay out objects on the canvas board (grid, row, column, flow) so related work sits together."
  },
  {
    key: "canvas.objects.connect",
    action: "canvas_connect_objects",
    mutates: true,
    description: "Draw a labelled relationship between two objects on the canvas board."
  },
  {
    key: "canvas.objects.disconnect",
    action: "canvas_delete_connection",
    mutates: true,
    description: "Remove a relationship between two objects on the canvas board."
  },
  {
    key: "canvas.room.create",
    action: "canvas_create_room",
    mutates: true,
    description: "Lay out a room in the canvas 3D space (theater seating facing a screen) for a meeting, a review or a demo."
  }
];
var CANVAS_AGENT_TOOL_KEYS = CANVAS_AGENT_TOOLS.map((tool) => tool.key);
var BY_KEY = new Map(CANVAS_AGENT_TOOLS.map((tool) => [tool.key, tool]));
function canvasAgentToolFunctionName(key) {
  return key.replace(/\./g, "_");
}
var BY_FUNCTION_NAME = new Map(
  CANVAS_AGENT_TOOLS.map((tool) => [canvasAgentToolFunctionName(tool.key), tool])
);

// ../packages/creation-canvas-contract/src/canvasTools.ts
var CANVAS_SHELL_TOOLS = {
  run: "canvas_run_build_command",
  status: "canvas_build_command_status",
  stop: "canvas_stop_build_command"
};
var GUEST_SAFE_CANVAS_TOOLS = [
  // Reads over the guest's own in-browser document.
  "canvas_read_snapshot",
  // Named by the system prompt as the check to run before saying an object is missing.
  // Its absence from the guest vocabulary meant the prompt was instructing the model to
  // call a tool the model had not been given.
  "canvas_read_object",
  "canvas_read_document",
  // Pure client-side computation over rows already loaded in the guest's own browser.
  // Without it a guest can only be told placeholder numbers.
  "canvas_query_dataset",
  // Authoring + layout over the local document. The API never executes these; they are
  // descriptions of operations the browser applies to the visitor's own canvas.
  "canvas_add_object",
  // Theater seating is a local-document layout (chairs facing a screen on the
  // visitor's own board). Same class as `canvas_add_object`; leaving it unclassified
  // made the model plan around a tool the gateway stripped, then land an empty room.
  "canvas_create_room",
  "canvas_update_object",
  "canvas_delete_object",
  "canvas_arrange_objects",
  "canvas_set_object_layout",
  "canvas_invoke_object_action",
  "canvas_connect_objects",
  "canvas_update_connection",
  "canvas_delete_connection",
  "canvas_convert_diagram",
  // Lifts one post out of a social feed tile that is ALREADY on this board, in the
  // browser, over the posts that tile is holding — no request, no tenant. Its sibling
  // tools, which do reach `/api/social/*`, are in the gated set below.
  "canvas_pin_social_post",
  // Ranks the résumé objects ALREADY ON THIS BOARD against a posting on this board, in
  // the browser, with no network call — the same deterministic analyzer the résumé
  // builder uses, composed N:1. Guest-safe because it reads nothing but the canvas: a
  // visitor evaluating the product can drop in five CVs and a job ad and watch a real
  // ranking come back with its evidence and its gaps, which is the strongest thing this
  // vocabulary can show without an account.
  "canvas_screen_resumes",
  // Re-renders a résumé that is ALREADY on the board through the built-in template
  // engine — pure function, no network, no tenant — so it is guest-safe on exactly the
  // reasoning `canvas_screen_resumes` is, and for the same person: the visitor most
  // likely to arrive logged out and ask for their CV in five styles is the one out of
  // work. Gating it would leave `canvas_add_object` as the only route, which is the
  // path that spent four minutes retyping the document and produced nothing.
  "canvas_render_resume_variants",
  // The step BEFORE both of those, and guest-safe for the same reason: it reads text
  // the visitor's own browser already extracted from the file they dropped, and runs
  // the deterministic JSON Resume reader over it — no network, no tenant, no model.
  // Gating it would leave a logged-out visitor with their CV on the board and no way
  // to make it a résumé, which is the exact dead end that had the model asking people
  // to paste a document the canvas was already holding.
  "canvas_import_resume",
  // ── Academic imports ─────────────────────────────────────────────────────────
  // Same reasoning as `canvas_import_resume`, for the two document formats the
  // academic set documents but never wired: a deterministic CSV/`.bib`/`.ris` reader
  // over text the visitor's own browser already extracted, writing only to a `cohort`
  // or `bibliography` object already on their own board. No network, no tenant.
  "canvas_import_roster",
  "canvas_import_references",
  // The free diagnostics and calculators. `GET /api/tools`, `GET /api/tools/:id` and
  // `POST /api/tools/:id/compute` are unauthenticated by design (they power the
  // marketing surface), so a visitor asking "how mature is our delivery?" gets a real
  // scored object on the board instead of an apology.
  "canvas_list_diagnostics",
  "canvas_add_diagnostic",
  // The 8-target "Idea → Real" catalog (`GET /api/realizations/targets`) — static
  // copy, no tenant. Guest-safe for the same reason `canvas_list_diagnostics` is:
  // a visitor can browse what a phone line, a pilot or a smoke test actually
  // build before `canvas_realize` ever asks for an account.
  "canvas_list_realization_targets",
  // Returns a STATIC executive use-case contract; its tenant-evidence branch already
  // degrades to `saved_session_required` without a session, so it is safe unauthenticated.
  "canvas_prepare_executive_use_case",
  // ── Founder objects ──────────────────────────────────────────────────────────
  // Pure client-side computation over `competitor` objects ALREADY on the visitor's own
  // board: it reads their `locations`, projects them, and authors a `map` object plus
  // the coverage gaps. No tenant data and no network — the research that PUT the
  // competitors there is `builtin_web_search`, which a guest already has, so a logged-out
  // founder can complete a geographic market analysis end to end.
  "canvas_map_competitors",
  // Evaluates `trigger` objects against the `liveMetric` objects on the same board. The
  // reading of a live metric may need an account; comparing two numbers that are already
  // in front of the visitor does not, and a guest who authors a threshold by hand should
  // see it fire.
  "canvas_evaluate_triggers",
  // ── Data architecture ────────────────────────────────────────────────────────
  // Every one of these is pure computation over the visitor's OWN board: a model
  // authored in the browser, a join between two datasets already loaded there, a
  // PII scan of rows the visitor uploaded themselves, a contract evaluated against
  // them, a check suite run over them, a metric defined on them, and the lineage
  // graph of the objects in front of them. No tenant, no network.
  //
  // `canvas_create_data_model` is the reason this matters: "create me an ERD" must
  // work for someone evaluating the product, and it ends in real DDL. Gating it
  // would make the model improvise a limitation the product does not have — the
  // exact failure the `canvas_add_image` note above records.
  "canvas_create_data_model",
  "canvas_export_data_model",
  "canvas_join_datasets",
  "canvas_classify_dataset",
  "canvas_set_data_contract",
  "canvas_run_data_quality",
  "canvas_define_metric",
  "canvas_trace_lineage",
  // ── Data science: analysis, model comparison, evaluation, governance ─────────
  // Every one is pure computation over the visitor's OWN board, which is what makes
  // them guest-safe on the same reasoning as the data-architecture set above.
  //
  // `canvas_run_notebook` deserves its own note: it EXECUTES code, which sounds like
  // the least guest-safe thing here and is the opposite. The kernel is a Web Worker
  // with `fetch`, `XMLHttpRequest`, `importScripts` and `WebSocket` deleted from its
  // global scope before any cell compiles, the rows are structured-cloned in, and it
  // is terminated on a hard timeout. A cell can compute and cannot reach the network,
  // the DOM or the session — so it is strictly more contained than a tool that calls
  // an API. Gating it would make "analyse this CSV" require an account, which is the
  // single most common thing a visitor arrives wanting to do.
  "canvas_run_notebook",
  "canvas_compare_runs",
  "canvas_sample_for_labels",
  "canvas_forecast_series",
  // Governance is authored locally and enforced locally. A guest who declares that a
  // dataset may not be used for training should see that refusal honoured.
  "canvas_set_data_use",
  // ── QA ───────────────────────────────────────────────────────────────────────
  // "Create automation tests for my website" is answered ENTIRELY in the visitor's own
  // browser: route discovery is a regex over HTML the model already fetched with
  // `builtin_web_fetch` (guest research), and the Playwright lowering is the pure
  // function in `qa.ts`. Gating these would make the most common QA request in the
  // product reachable only after signing up, and — worse, per the note above — would
  // have the model improvise a limitation instead of writing the tests.
  //
  // The page audit is the same shape as `canvas_add_diagnostic`: scored findings over
  // content the visitor supplied, no tenant and no network of its own.
  "canvas_create_test_plan",
  "canvas_test_coverage",
  "canvas_record_defect",
  "canvas_audit_page",
  "canvas_generate_test_data",
  // ── The build vocabulary (`lib/canvasBuildTools.ts`) ─────────────────────────
  // Creating, listing, reading, searching and editing the CODE behind a Builder
  // object. Guest-safe because a board with no account runs its app over files held
  // in the BROWSER (`lib/workspace/localFileStore.ts`) and the tools run there too:
  // nothing reaches a tenant. "Keep your work" uploads those files into a real
  // project. Only the history pair below stays account-required.
  "canvas_create_build",
  // Declares an agent team in the build's own manifest and files — browser-held for a guest.
  "canvas_add_agent_team",
  "canvas_list_build_files",
  "canvas_read_build_file",
  "canvas_search_build_files",
  "canvas_write_build_file",
  "canvas_edit_build_file",
  "canvas_read_build_diagnostics",
  // What the visitor's own preview printed to its console — read from this browser's
  // memory (`lib/previewConsole.ts`), so nothing reaches a tenant.
  "canvas_read_preview_console",
  // Runs one command (install, build, type-check, test) in the visitor's OWN browser
  // runtime over the same browser-held files (`lib/browserRuntime/workspaceShell.ts`) —
  // the runtime the preview already runs on, so nothing reaches a tenant.
  ...Object.values(CANVAS_SHELL_TOOLS),
  // Measures the RUNNING preview in a hidden frame of the visitor's own browser
  // (`lib/previewProbe`). Reads nothing but the app the visitor is already looking at.
  "canvas_inspect_preview"
];
var GUEST_GATED_CANVAS_TOOLS = [
  // Server-side stock search / image generation. The ONLY route to real pixels, so its
  // absence rewrote every "draw me…" turn into a drawing-tool failure.
  "canvas_add_image",
  // The ONLY route to pixels of a page that ALREADY EXISTS, and the same classification
  // for the same measured reason. Without it, "upgrade my website — show me a before and
  // after" produced an after and an apology: "as a large language model, I don't have the
  // ability to browse the web visually or take screenshots of live websites" (2026-08-19,
  // ui 2026.8.60). That is a fact about a model presented as a fact about the product,
  // which is exactly what an absent tool buys. Gated rather than absent so a visitor
  // hears the true, one-click reason instead.
  "canvas_capture_screenshot",
  // The ONLY route to the text of a SCANNED page, and classified by the failure its
  // absence causes rather than by what it touches. Without it a visitor who drops a
  // photographed contract hears "I can't read scanned documents" — a fact about a model
  // presented as a fact about the product, on a board where the true answer is one
  // click away. It self-gates on a saved session and returns the account gate.
  "canvas_read_attachment",
  // The ONLY route to a playable game. Deliberately here rather than in the safe set
  // even though HALF of it is guest-safe: a web game is authored in the visitor's own
  // browser and needs no account, while a Roblox place is written on the server. The
  // tool self-gates on that split. It is classified by the failure its ABSENCE causes,
  // which is the reason this set exists — without it a guest asking for a game gets
  // `canvas_add_object`, and that produces a design document nobody can play.
  "canvas_add_game",
  // The ONLY routes to moving pictures (`canvasVideoTools.ts`). Gated rather than
  // absent for the reason this set exists: with no video tool a model tells the user
  // "I can't make videos", which is false here. Clips are generated on the server, so
  // the gate is on credentials, exactly like `canvas_add_image`.
  "canvas_add_video",
  "canvas_create_scene",
  // Writes the board's cases into the tenant's QA library (`/api/qa/flows` +
  // `/api/qa/generate`) and reads its runs back. Gated rather than absent for the
  // reason the whole set exists: a visitor who has just watched the canvas write their
  // tests will ask to make them run, and "that needs a free account" is a true,
  // one-click answer, where an absent tool produces an invented one. It is also the
  // only tool a guest-visible description may name — `canvas_create_test_plan`'s
  // description does not, precisely so this classification stays free to change.
  "canvas_publish_tests",
  // Files a board dataset as a fine-tune training corpus under a project. Classified
  // here for the same reason as `canvas_publish_tests`, and by the same test: what does
  // its ABSENCE make the model say? Every step before it is guest-safe — a visitor can
  // import a CSV, profile it, chart it and classify its columns entirely in their own
  // browser — so "now train a model on this" is the natural next sentence on a guest
  // board. With the tool absent the model has no way to know the product fine-tunes at
  // all, and the improvisation it reaches for ("I can't train models") is false about a
  // product that ships adapters. The corpus itself is a tenant row, so the WORK needs an
  // account; the gate is on credentials, not on a saved board, exactly like the social
  // tools. Its description names only `canvas_set_data_use`, which is guest-safe — rule 2
  // holds.
  "canvas_promote_dataset_to_corpus",
  // Turns an idea into one of the 8 tested "Idea → Real" proofs — a phone line, a
  // pilot, a smoke test, a live system — through the exact pipeline `/realize`
  // uses (`planRealization` + `realize()`), never an improvisation. Gated rather
  // than absent for the reason this whole set exists, and on direct evidence:
  // measured 2026-08-29, a signed-in board asked to "stand up a phone line" with
  // no bridge into this pipeline got a legacy `workflow` object with zero
  // authored steps (unrunnable) and a hand-typed Twilio guide with the wrong
  // webhook URLs and no WEBHOOK_SHARED_SECRET — worse than absent, because it
  // looked done. A guest asking the same thing must hear the true reason a LIVE
  // proof needs an account, not be left to the same improvisation.
  //
  // What is real either way is the generated PLAN — the actual routes, runbook
  // and required connectors/secrets `target.build()` produces — which carries no
  // tenant credential and is guest-safe to author onto the board with
  // `canvas_add_object`; only PERSISTING it as a live, running project
  // (`POST /api/realizations` writes a tenant row) needs the account.
  "canvas_realize",
  // The gated second half: `POST /api/realizations/:id/build` provisions the real
  // project. Classified beside `canvas_realize` for the same reason — a guest asking
  // to "make it live" must hear the true account reason, not an improvised one. On a
  // signed-in board it still builds only after a HUMAN approves the landed website.
  "canvas_build_realization",
  // ── Connected social accounts (`/api/social/*`) ──────────────────────────────
  // Gated rather than absent, for the reason this whole set exists, and on the
  // strongest evidence yet that the reason is real.
  //
  // Measured 2026-08-15 (ui 2026.8.17 / api 2026.8.11), a board opened with "I want to
  // create a social media campaign. First I want to connect all my social media
  // accounts and then create a post that goes to all the social media." All five social
  // tools were account-required and therefore absent, while the SOCIAL block of the
  // canvas system prompt — which is unconditional — was busy naming every one of them.
  // The model, holding instructions for tools it had not been given, improvised: "I
  // can't directly perform those actions. You would need to connect your existing
  // accounts to a social media management platform." That is false twice over. The
  // product connects X, LinkedIn, Facebook, Instagram and TikTok through the connector
  // platform, publishes to all of them from one campaign, and the panel that does it is
  // on the same canvas. It then fell back to `canvas_add_object` kind `socialCampaign`,
  // was refused for carrying no authored ledger, and the session ended with nothing on
  // the board and a recommendation to go and buy a competitor's product.
  //
  // Every one of these is a stateless request carrying the tenant token, exactly like
  // `canvas_add_image` — so the gate is on CREDENTIALS, not on whether the board has
  // been saved, and a signed-in user on an unsaved board publishes for real.
  //
  // `canvas_pin_social_post` is NOT here: it lifts one post out of a feed tile already
  // on the board, in the browser, with no request of its own — so it belongs with the
  // local-document tools above. A guest can never hold a feed tile to pin from, and the
  // answer it gives them ("there is no social feed on this canvas yet") is true.
  "canvas_connect_social_account",
  "canvas_add_social_feed",
  "canvas_refresh_social_feed",
  "canvas_create_social_campaign",
  "canvas_publish_social_campaign"
];
var ACCOUNT_REQUIRED_CANVAS_TOOLS = [
  // Connected Microsoft 365 / Gmail mailboxes (`/api/mailboxes/*`).
  "canvas_add_inbox",
  "canvas_refresh_inbox",
  "canvas_pin_email",
  // The social tools used to be here. They are guest-GATED now — see the note above
  // them in GUEST_GATED_CANVAS_TOOLS for the session that moved them, and why absence
  // was the worse of the two answers.
  // Tenant-scoped Builderforce domain data and canonical project PRDs.
  "canvas_read_domain",
  "canvas_read_project_prds",
  "canvas_create_project_prd",
  // ── Founder objects, tenant half ─────────────────────────────────────────────
  // Writes the investor seat's `companies` row onto a canvas `company` object. It is a
  // WRITE-TO-BOARD action layered on the same kernel read `canvas_read_domain` performs
  // — the same relationship `canvas_add_diagnostic` has to `GET /api/tools` — not a
  // second way to read a tenant's company.
  "canvas_sync_company_profile",
  // ── Founder operations (0469) ────────────────────────────────────────────────
  // Every one reads or writes a TENANT record, which is what makes them
  // account-required rather than guest-gated: a counterparty register, a CRM's
  // deals, and a stage change that moves a real deal. A guest has none of the
  // three, and unlike an image or a test run there is no true one-sentence answer
  // that turns into a capability on sign-up — an empty workspace has no
  // counterparties either. Advertising them to a guest would spend the model's
  // attention on three routes it cannot take, on the surface where first
  // impressions are formed.
  //
  // `canvas_move_deal` is the one that matters structurally: it writes the deal
  // AND rewrites the board from the same response, which is what replaces the
  // mirroring instruction in the canvas system prompt with a mechanism.
  "canvas_sync_account",
  "canvas_sync_sales_pipeline",
  "canvas_move_deal",
  // The legal seat's own records, for the same reason one line up: `legal_entities`,
  // `intellectual_property` and `legal_matters` are tenant rows, and a guest board has
  // no entity to be incorporated, no mark to renew and nobody to argue with. Every field
  // on the three kinds it authors is a projection, so advertising it to a guest would
  // offer a card that can only ever come back empty.
  "canvas_sync_legal",
  // The RAISE is the same board through a different family (FO-E1): `deals.kind =
  // 'investment'`, `party_roles role='investor'`, and `pipeline_touchpoints` as the
  // thread. `canvas_open_deal` is the one that makes a firm an OBJECT rather than a
  // string in a cell, which is what `fundingRound.investors` never was.
  "canvas_sync_funding_round",
  // The round's PLAN, as a record. `funding_rounds` had no writer at all until
  // 0937, so a target and a valuation were board JSON beside an empty table.
  "canvas_plan_funding_round",
  "canvas_open_deal",
  "canvas_log_deal_touch",
  // ── The data room, actually sent (FO-E2) ─────────────────────────────────────
  // Account-required for the sharpest version of the reason: sharing one sends
  // diligence material to a named party outside the workspace, behind an NDA, with
  // every open logged. A guest board has no room, no recipient and no NDA.
  "canvas_sync_data_room",
  "canvas_share_data_room",
  "canvas_revoke_data_room_share",
  // A room holds TWO shapes: a diligence obligation and an encrypted legal file
  // filed into it (0937). This is how the second one gets there — and how it leaves.
  "canvas_file_document_in_data_room",
  // The founders' agreement and its siblings, drafted from the one template registry
  // (FO-D5). Account-required because it renders a real workspace's formation
  // paperwork and lands it on a `contract` card that is then SENT for signature.
  "canvas_draft_legal_document",
  // Reads the pay runs a connected payroll provider actually ran, onto a `payRun`
  // card. Account-required for the plainest possible reason: it makes an
  // authenticated call to the tenant's own Gusto, Rippling, ADP or Deel account. A
  // guest board has no payroll — and unlike an image, there is no true
  // one-sentence answer that becomes a capability on sign-up either, because an
  // empty workspace has no payroll provider connected.
  "canvas_sync_pay_run",
  // ── Ownership (0927) ─────────────────────────────────────────────────────────
  // Account-required for the same reason, with one addition that is specific to
  // this family: three of the five WRITE the ledger that says who owns the
  // company. There is no guest-safe reading of "issue shares", and a board with no
  // workspace has no ledger to fold, so advertising them to a visitor would spend
  // the model's attention on five routes it cannot take.
  //
  // `canvas_sync_cap_table` is the one that matters structurally: it replaces a
  // hand-typed `holders` array with a FOLD, which is what makes the percentages
  // total 100 by construction rather than by instruction.
  "canvas_sync_cap_table",
  "canvas_record_equity_grant",
  "canvas_record_convertible",
  "canvas_record_equity_event",
  "canvas_model_round",
  // Who gets what at an exit. Writes only the scenario INPUTS onto an `exitScenario`
  // card; the payouts are computed by POST /api/equity/waterfall and never stored.
  "canvas_model_exit",
  // Re-reads the domain metric series a `liveMetric` object was bound to. This is the
  // LIVE half the finance and investor answers never had: without it every runway, burn
  // and pipeline number on a board is a snapshot with an as-of date and no way to ask
  // again. Named for `liveMetric` rather than the semantic-layer `metric` it must not be
  // confused with — see the kind's note in index.ts.
  "canvas_refresh_live_metric",
  // ── The secure legal FILE (`/api/legal-documents/*`) ─────────────────────────
  //
  // These four and `canvas_request_signature` below were declared by the canvas and named
  // NOWHERE in this contract, because `check-canvas-tool-contract.mjs` scanned three
  // source files and their two modules were not among them — the guard's own "a new family
  // adds one line here" instruction, unfollowed twice. Nothing broke, and that is the
  // point: an unlisted `canvas_*` tool is dropped from a guest turn by
  // `restrictGuestTools`, which is the RIGHT outcome for these, arrived at by accident
  // rather than by decision. They are account-required for the ordinary reason: each one
  // reads or writes an encrypted tenant document, mints an external link to it, or emails
  // a counterparty for a signature. A guest has no document to share.
  "canvas_legal_document_sync",
  "canvas_legal_document_share",
  "canvas_legal_document_revoke_share",
  "canvas_legal_document_request_signature",
  // The generic e-signature request for an AUTHORED object (a contract, an offer) rather
  // than an uploaded file. Same reason: it emails a real counterparty.
  "canvas_request_signature",
  // The RETURN LEG. `canvas_request_signature` wrote "sent" and nothing ever wrote
  // what happened next, so `policy.roster` and `acknowledgementRate` — both declared
  // as "written by the signature subsystem" — had no writer at all. Account-required
  // for the same reason as its sibling: it reads a real tenant record.
  "canvas_sync_signature",
  // ── The sell motion ──────────────────────────────────────────────────────────
  //
  // The commercial half of "idea to real". Every one is account-required, and for a
  // sharper reason than "it reaches a tenant": each acts on a real relationship with a
  // real person outside the workspace. A prospect share mints a credential; an engagement
  // read projects `activity_log`; pricing reads the published contract and writes a figure
  // a buyer will be held to; a trial and a handoff create durable boards; a cadence sends
  // messages to named people. A guest board has no prospect, no cadence and no evidence to
  // assemble, so advertising these to one would spend the model's attention on ten routes
  // it cannot take — the failure this contract's own header measures.
  //
  // There is deliberately no `canvas_accept_quote`. Acceptance exists ONLY on the buyer's
  // own tokenised route, so no seller, agent or model can close a deal on the buyer's
  // behalf — see `canvasSellMotionTools.ts`.
  "canvas_share_with_prospect",
  "canvas_list_prospect_shares",
  "canvas_revoke_prospect_share",
  "canvas_refresh_prospect_engagement",
  "canvas_price_quote",
  "canvas_read_call",
  "canvas_assemble_trust_packet",
  "canvas_provision_trial",
  "canvas_handoff_plan",
  "canvas_enrol_in_sequence",
  "canvas_set_sequence_state",
  // ── Connected data sources (`/api/data-sources/*`) ───────────────────────────
  // The tenant's own connected warehouses — Postgres/Neon, ClickHouse, BigQuery.
  // Account-required for exactly the reason the mailbox tools are: the credential
  // is a tenant credential, and a guest has no warehouse to read. The GUEST path
  // to the same capability is a file upload, which is already complete.
  "canvas_list_data_sources",
  "canvas_add_data_source",
  "canvas_query_data_source",
  // Reads this workspace's fine-tuning runs (`/api/ide/training/*`) — a tenant
  // resource with a tenant credential, so a guest has no runs to read. This is the
  // tool that closes the loop a `build` object of modality "finetune" opens: without
  // it the board launches a training run and can never see the loss curve or the
  // scorecard it produced.
  "canvas_read_training_run",
  // The prompt library (`/api/prompts/*`, `prompt_library_entries` +
  // `prompt_library_versions`) — the other half of the same loop for prompt
  // engineering. Account-required for the same reason as the training run one line up:
  // a library entry is a tenant row behind a tenant JWT, and saving a version appends to
  // it. A guest board can still author a `prompt` card with `canvas_add_object`; what it
  // cannot have is the history, and there is no true one-sentence answer that turns an
  // empty workspace's library into one. See `lib/canvasPromptLibraryTools.ts`.
  "canvas_read_prompt",
  "canvas_save_prompt_version",
  // ── The recruiter's funnel (`/api/hiring/*`) ─────────────────────────────────
  // Account-required for the same reason `canvas_read_domain` is: every one reads or
  // writes tenant hiring data. The Recruiter built-in agent ships a good bio and, until
  // these existed, no domain tools at all — so it improvised limitations, which is the
  // failure mode `canvas_add_image` documents at length.
  //
  // `canvas_measure_funnel` is a WRITE-TO-BOARD over the same computation the seat
  // reads, not a second way to count a pipeline. `canvas_offer_interview_slots` mints
  // the candidate's self-schedule link over the availability solver that already
  // existed — the recruiter's largest time sink was never built OUT, only never wired
  // to anyone without an account.
  "canvas_measure_funnel",
  "canvas_offer_interview_slots",
  // The REQUISITION, bound to its real `job_postings` row (FO-B3). Account-required for
  // the sharpest version of the reason: one of its two paths CREATES a job posting in
  // the workspace, and the other counts the applications recorded against one. A guest
  // board has no requisition and nobody has applied to it — and unlike an image, there
  // is no true one-sentence answer that becomes a capability on sign-up either, because
  // an empty workspace has no postings to count.
  //
  // This is the tool that makes `jobPosting.applicantCount` a COUNT rather than a typed
  // number, which is what `canvas_sync_account` did for the counterparty half of the
  // board: the card carries `postingId`, and every application read joins on it instead
  // of on a title two requisitions can share.
  "canvas_sync_job_posting",
  // FO-B4: publish that requisition to the workspace's CONNECTED job boards. Account-
  // required twice over — it needs the real posting and a connector credential, and it
  // puts the workspace's name on a public board.
  "canvas_distribute_job_posting",
  // ── The build vocabulary's undo (`lib/canvasBuildTools.ts`) ──────────────────
  // File history is kept by a durable project's storage (`ide/projects/<id>/` in R2,
  // behind a tenant JWT). A guest's app is held in the browser and keeps none, so
  // these two stay account-required while the rest of the build vocabulary is
  // guest-safe (see GUEST_SAFE_CANVAS_TOOLS).
  "canvas_list_build_file_history",
  "canvas_restore_build_file"
];
var GUEST_RESEARCH_TOOL_NAMES = [
  "builtin_web_search",
  "builtin_web_fetch",
  "builtin_geo_geocode"
];
var GUEST_CAREER_TOOL_NAMES = [
  // Résumé readings — the whole point of the guest surface for this visitor.
  "builtin_recruiter_score_resume",
  "builtin_recruiter_optimize_resume",
  "builtin_recruiter_tailor_resume",
  "builtin_recruiter_match_job",
  "builtin_recruiter_summarize_resume",
  "builtin_recruiter_resume_sentiment",
  "builtin_recruiter_roast_resume",
  "builtin_recruiter_extract_skills",
  "builtin_recruiter_parse_resume",
  "builtin_recruiter_consolidate_resumes",
  // The hiring side of the same pure comparison. A logged-out visitor evaluating the
  // product by pasting a candidate's résumé and their own posting reaches no tenant and
  // no network — it is the identical overlap measurement the seeker half runs, reported
  // to the other party. Withholding it would only mean the model improvises a screening
  // verdict instead of computing one against stated criteria.
  "builtin_recruiter_screen_candidate",
  "builtin_recruiter_build_packet",
  // Preparation and positioning.
  "builtin_recruiter_interview_questions",
  "builtin_hr_coach",
  "builtin_hr_value_proposition",
  "builtin_hr_employer_research",
  "builtin_hr_profile_audit",
  // Direction.
  "builtin_hr_career360_suggest_targets",
  "builtin_hr_career360_select_target",
  // Money. `hr_runway` is the number that paces every other decision, and it is pure
  // arithmetic over figures the visitor typed — there is nothing to gate.
  "builtin_hr_salary_analyze",
  "builtin_hr_comp_analyze",
  "builtin_hr_runway",
  "builtin_hr_compare_work_options",
  // Drafting a listing they do not have an account to save yet. Deliberately included:
  // seeing the listing their own résumé produces is the strongest reason to make one.
  "builtin_listing_draft_from_resume",
  "builtin_listing_readiness",
  "builtin_listing_profile_blocks"
];
var CREATION_CANVAS_TOOLS = [
  ...GUEST_SAFE_CANVAS_TOOLS,
  ...GUEST_GATED_CANVAS_TOOLS,
  ...ACCOUNT_REQUIRED_CANVAS_TOOLS
];
var GUEST_CANVAS_TOOL_NAMES = /* @__PURE__ */ new Set([
  ...GUEST_SAFE_CANVAS_TOOLS,
  ...GUEST_GATED_CANVAS_TOOLS,
  ...GUEST_RESEARCH_TOOL_NAMES,
  ...GUEST_CAREER_TOOL_NAMES
]);
var ACCOUNT_REQUIRED_SET = new Set(ACCOUNT_REQUIRED_CANVAS_TOOLS);
var CANVAS_IMAGE_TOOL = "canvas_add_image";
var CANVAS_GAME_TOOL = "canvas_add_game";
var CANVAS_GAME_ACCOUNT_GATE = `Authoring a Roblox place needs a free Builderforce account: the Luau and the .rbxlx are written on the server, not in this browser. The account prompt is now open and the canvas is unchanged. Do BOTH of these in your reply: say in ONE sentence that the Roblox build needs a free account, and then offer to build a playable WEB game right now with ${CANVAS_GAME_TOOL} at platform "web" \u2014 that works on this board with no account, plays immediately, and installs on a phone. Do NOT say that you cannot make games, and do NOT describe this as a technical limitation: it is the account, and it is one click away.`;
var CANVAS_SCREENSHOT_TOOL = "canvas_capture_screenshot";
var CANVAS_SCREENSHOT_ACCOUNT_GATE = `${CANVAS_SCREENSHOT_TOOL} needs a free Builderforce account: the page is rendered by a real browser on the server, not in this tab. The account prompt is now open and the canvas is unchanged. Do BOTH of these in your reply: say in ONE sentence that the "before" screenshot needs a free account, and then build the comparison this board CAN hold right now \u2014 read the live page with builtin_web_fetch and set out its current headline, structure and calls to action beside the new design, so the user can see what changed. Do NOT say that you are unable to browse the web visually, that you cannot see or screenshot a website, or that this is a technical limitation of the product: the only reason is the account, and it is one click away.`;
var CANVAS_IMAGE_ACCOUNT_GATE = `${CANVAS_IMAGE_TOOL} needs a free Builderforce account: image search and generation run on the server, not in this browser. The account prompt is now open and the canvas is unchanged. Do BOTH of these in your reply: say in ONE sentence that the picture needs a free account, and then build what this canvas CAN hold right now \u2014 the authored plan, the labelled layout, the planting list \u2014 with canvas_add_object. Do NOT say that you are unable to generate images, that you cannot see or look things up, or that a tool is technically limited: the only reason is the account, and it is one click away.`;

// ../packages/creation-canvas-contract/src/agentTeamTool.ts
var CANVAS_AGENT_TEAM_TOOL = "canvas_add_agent_team";
var AGENT_TEAM_TOOL = {
  id: "add_agent_team",
  bindings: {
    /** The web Creation Canvas (`frontend/src/lib/canvasAgentTeamTool.ts`). */
    canvas: CANVAS_AGENT_TEAM_TOOL,
    /** The VS Code extension (`clients/vscode/src/tools/addAgentTeamTool.ts`). */
    workspace: "workspace_add_agent_team",
    /** The API's built-in MCP catalog (`api/src/application/llm/appManifestToolCatalog.ts`). */
    cloud: "app_manifest.add_agent_team"
  }
};
var AGENT_TEAM_TOOL_BY_SURFACE = `${AGENT_TEAM_TOOL.bindings.canvas} on the web, ${AGENT_TEAM_TOOL.bindings.workspace} in VS Code`;

// ../packages/creation-canvas-contract/src/canvasVideoTools.ts
var CANVAS_VIDEO_TOOL = "canvas_add_video";
var CANVAS_SCENE_TOOL = "canvas_create_scene";
var CANVAS_VIDEO_ACCOUNT_GATE = `${CANVAS_VIDEO_TOOL} and ${CANVAS_SCENE_TOOL} need a free Builderforce account: video is generated on the server, not in this browser. The account prompt is now open and the canvas is unchanged. Do BOTH of these in your reply: say in ONE sentence that the video needs a free account, and then build what this canvas CAN hold right now \u2014 the shot list, the script, the storyboard as authored objects \u2014 with canvas_add_object. Do NOT say that you are unable to make videos or that this is a technical limitation of the product: the only reason is the account, and it is one click away.`;

// ../packages/creation-canvas-contract/src/marketplaceListings.ts
var MARKETPLACE_LISTING_KINDS = [
  {
    // The reason this whole seam was built: a generated game is playable the moment
    // it exists, and until now only its author could play it.
    id: "game",
    launch: "play",
    from: ["game"],
    family: "asset",
    harness: "runtime",
    deliveries: ["copy"],
    pricing: "either",
    trial: "full",
    icon: "\u{1F3AE}"
  },
  {
    // A published site already has a real URL (`publishStaticSite`). Selling it is
    // selling the source, and the URL is the demo.
    id: "app",
    launch: "open",
    from: ["website", "prototype", "build", "project", "service"],
    family: "asset",
    harness: "runtime",
    // The only kind that IS a running system on an address somebody keeps
    // operating — so the only kind there is anything to give ACCESS to.
    deliveries: ["hosted", "copy"],
    pricing: "either",
    trial: "full",
    icon: "\u{1F680}"
  },
  {
    id: "automation",
    launch: "install",
    from: ["workflow"],
    family: "asset",
    harness: "system",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u2699\uFE0F"
  },
  {
    // Agents already have a registry of their own; a canvas-authored agent joins it
    // through the same listing row rather than through a second publish path.
    id: "agent",
    launch: "install",
    from: ["agent", "staff"],
    family: "agent",
    harness: "system",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F916}"
  },
  {
    id: "template",
    launch: "install",
    from: ["template", "frame"],
    family: "asset",
    harness: "system",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F9E9}"
  },
  {
    // The board itself. `from: []` — a pack is published from a session, and the
    // publish panel offers it only when the whole canvas is the product.
    id: "pack",
    launch: "install",
    from: [],
    family: "asset",
    harness: "system",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F4E6}"
  },
  {
    id: "dashboard",
    launch: "preview",
    from: ["dashboard", "chart", "kpi", "report", "metric", "liveMetric"],
    family: "asset",
    harness: "system",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F4CA}"
  },
  {
    id: "playbook",
    launch: "preview",
    from: ["document", "knowledge", "prd", "slides", "diagram", "roadmap", "pitch", "testPlan"],
    family: "asset",
    harness: "paged",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F4D8}"
  },
  {
    id: "course",
    launch: "run",
    from: ["course", "practice", "guidedTour"],
    family: "asset",
    harness: "instrument",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F393}"
  },
  {
    id: "dataset",
    launch: "preview",
    from: ["dataset", "table", "spreadsheet", "datasource"],
    family: "asset",
    harness: "system",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F5C2}\uFE0F"
  },
  {
    id: "tool",
    launch: "run",
    from: ["diagnostics", "mcp", "code", "evaluation"],
    family: "asset",
    harness: "instrument",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F6E0}\uFE0F"
  },
  {
    id: "creative",
    launch: "preview",
    from: ["image", "video", "animation", "podcast", "comic", "model3d", "cad", "mockup", "mockupSet", "drawing"],
    family: "asset",
    // The kind that proved `harness` cannot be one value per listing kind: a video is
    // time-based, a comic is paged and a 3D model is dimensioned, and all three are
    // legitimately `creative`. `resolveListingHarness` reads the source object first.
    harness: "media",
    deliveries: ["copy"],
    pricing: "either",
    trial: "full",
    icon: "\u{1F3A8}"
  },
  {
    // An INSTRUMENT, not its answers. What is sold is the questions and the scoring;
    // the responses belong to whoever runs it and are the one thing the seller must
    // never be able to read — which is why the buyer gets an empty response store and
    // the publish path strips the seller's own.
    id: "survey",
    launch: "run",
    from: ["form"],
    family: "asset",
    harness: "instrument",
    deliveries: ["copy"],
    pricing: "either",
    // `preview` even when free: an instrument someone can read in full is one they can
    // copy, and the sample is the sales pitch.
    trial: "preview",
    icon: "\u{1F4CB}"
  },
  {
    // Cover, pages and figures as one product with three outputs (reader, EPUB/PDF,
    // print). Separate from `playbook` because the harness differs: a playbook is read
    // on a screen and a book has to hold at print resolution as well.
    id: "book",
    launch: "preview",
    from: ["book"],
    family: "asset",
    harness: "paged",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F4D6}"
  },
  {
    // A designed room — boardroom, office kitchen, an open floor of cubicles — that
    // another session installs as the place it meets in. The buyer gets the design
    // itself (`copy`): a `room` object lands on their board and their room surface
    // draws it. Previewable before paying, since a room is judged by walking it.
    id: "room",
    launch: "install",
    from: ["room"],
    family: "asset",
    harness: "space",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F3E2}"
  },
  {
    // A CAPABILITY of the platform, sold through the same shop window as everything
    // else (PRD 33 D17: every workspace installs Insights through the Marketplace,
    // Builderforce's own included). Published by the platform (a migration row), never
    // from a canvas — `from` is empty and `sessionListingKinds` excludes it, because a
    // board cannot BE a capability. The buyer gets no copy: holding the licence grants
    // the capability (`deliveries: ['entitlement']`). `instrument` because what a buyer
    // does with it is take measurements and read their own results.
    id: "capability",
    launch: "run",
    from: [],
    family: "asset",
    harness: "instrument",
    deliveries: ["entitlement"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F3A5}"
  }
];
var LISTING_KIND_IDS = MARKETPLACE_LISTING_KINDS.map((spec) => spec.id);
var DAY_MS = 24 * 60 * 60 * 1e3;

// ../packages/creation-canvas-contract/src/academic.ts
var ACADEMIC_OBJECT_KINDS = [
  // ── Teaching: the assessment loop ──────────────────────────────────────────────
  // The class itself. A roster is the axis the canvas never had: without it, "hand
  // this out" and "who is behind?" have no subject.
  "cohort",
  // The task, its rubric, and one answer per learner. See the block comment above for
  // why the last of these is a kind rather than an array.
  "assignment",
  "rubric",
  "submission",
  // Marks, aggregated and moderated. Deliberately separate from `rubric`: a rubric is
  // the instrument, a gradebook is the record, and they have different lifetimes —
  // the instrument is reused for years, the record belongs to one cohort.
  "gradebook",
  // The lawful and reusable parts of running a class.
  "accommodation",
  "feedbackBank",
  // Delivering it: the session plan and the bookable hours after it.
  //
  // The live question asked DURING it is not here. `poll` was declared twice — once as a
  // teaching kind and once, the same week, as the facilitation primitive in
  // `SHARED_OBJECT_KINDS` — and two declarations of one word is not a duplicate the way
  // two similar tables are: `CREATION_OBJECT_KINDS` concatenates both lists, so the
  // registry indexed one kind twice and whichever spec loaded last silently won. A
  // lecture check-for-understanding is the shared `poll` with `pollFormat: 'quiz'`,
  // which is exactly the argument `SHARED_OBJECT_KINDS` makes for it.
  "lecture",
  "officeHours",
  // Programme outcomes mapped to what actually evidences them. This is the
  // accreditation artifact every department rebuilds in a spreadsheet every cycle.
  "curriculumMap",
  // ── Research: the scholarly lifecycle, in gate order ──────────────────────────
  "grantProposal",
  "ethicsApproval",
  "preRegistration",
  "protocol",
  "consentForm",
  "participantPool",
  "dataManagementPlan",
  "literatureReview",
  "hypothesis",
  "manuscript",
  "peerReview",
  // ── Scholarly primitives ──────────────────────────────────────────────────────
  // One reference, the formatted list of them, and mathematics.
  "citation",
  "bibliography",
  "equation"
];
var ACADEMIC_KIND_SET = new Set(ACADEMIC_OBJECT_KINDS);

// ../packages/creation-canvas-contract/src/people.ts
var PEOPLE_OBJECT_KINDS = [
  // ── THE PERSON, AND THE SHAPE OF THE ORGANISATION ─────────────────────────────
  // `staff` stays what it always was — a card for somebody on this board. `employee` is
  // the employment RELATIONSHIP: department, manager, employment basis, status, dates.
  // `people_employees.managerRef` has always carried the edge an org chart is drawn from
  // and nothing on the canvas could hold it, so the board could not draw an org even from
  // data it could already read.
  "employee",
  // Derived from those manager references and editable as a SCENARIO — which is the half
  // a read-only directory cannot do and the half a reorg is entirely made of. Span of
  // control and the layers under a manager are computed, never typed, because a typed
  // span is wrong the first time somebody moves.
  "orgChart",
  // Approved vs actual vs budget, per team. The object a requisition is approved against
  // and the one that makes "can we afford this hire" answerable on the board rather than
  // in a thread nobody can find in March.
  "headcountPlan",
  // Range, midpoint, comparatio. The object that makes an offer checkable and pay equity
  // answerable — the highest-value question in the whole set, and the one the data model
  // could already answer while the canvas could not ask it.
  "compBand",
  // ── THE PAPER AND THE PROCESS ─────────────────────────────────────────────────
  // A policy with a LIFECYCLE: effective date, jurisdiction, owner, review cadence and an
  // acknowledgement roster. Drafting one was always possible with `document`; publishing
  // it, collecting acknowledgements and chasing the people who have not signed were the
  // three steps with no home — which is four-fifths of the actual job.
  "policy",
  // Onboarding and offboarding as ONE kind with a `direction`, because they are the same
  // shape — dated steps against an anchor date, an owner per step, evidence per step —
  // and their compliance-critical halves (right-to-work checked; access revoked) are
  // mirror images. Two kinds would be one shape maintained twice, and the leaver half is
  // the one that carries real risk.
  "employeeLifecycle",
  // Who is away, and whether the rota survives it. Every delivery forecast on this board
  // models capacity as though headcount were always available; this is the subtrahend.
  "absencePlan",
  // ── PERFORMANCE, CAPABILITY AND RELATIONS ─────────────────────────────────────
  // One review cycle for one person, at whatever cadence `reviewType` names.
  "performanceReview",
  // competencies × people, with the gap named. The one HR artifact the rest of the
  // company acts on, because it is what answers build-vs-buy for a capability — which is
  // the sentence that turns a skills gap into either a `course` or a `jobPosting`.
  "skillsMatrix",
  // Employee-relations casework: grievance, investigation, accommodation, disciplinary,
  // performance plan. RESTRICTED by construction — see `RESTRICTED_BY_DEFAULT_KINDS`.
  // This kind is why confidentiality is a declared part of the contract rather than
  // something the export seam remembers to check.
  "case",
  // A STATUTORY commitment, as against `contract.obligations`, which are commitments to a
  // counterparty. "We just hired in California and Ontario — what changes?" had no object
  // at all.
  //
  // NOT YET WATCHABLE. This comment used to claim `trigger` binds to this object's `dueAt`
  // and warns before the deadline. It does not: `canvasTriggers.ts` parses a NUMBER out of
  // a `liveMetric` on the same board and compares it with below/above/equals/changes-by,
  // so there is no date comparator and no binding to a non-metric object — and
  // `canvas_evaluate_triggers` is a frontend tool with no server sweep, so nothing
  // evaluates while the board is closed. A statutory deadline is therefore recorded here
  // and noticed by a person. See the Gap Register entry "date-bearing triggers".
  "obligation",
  // ── THE COLLECTION PRIMITIVE ──────────────────────────────────────────────────
  // A structured question set that a REAL HUMAN answers, and the responses that come back.
  //
  // It is declared in this vocabulary because HR is the domain that exposed its absence —
  // applications, acknowledgements, 360s, exit interviews, pulses and accommodation
  // requests are all one shape — but every field it declares is deliberately domain
  // NEUTRAL. Support intake, a research screener and a satisfaction round are the same
  // object, and handing the domain that asked first a private copy is how a product ends
  // up with three response stores. `pulse_surveys` becomes its first binding rather than
  // its competitor.
  //
  // This is the single largest "idea to REAL" break the canvas had: it could author
  // anything and collect nothing, so every flow that needed an answer from a person
  // terminated in a document and finished its real work somewhere else.
  "form"
];
var CONFIDENTIALITY_LEVELS = ["public", "internal", "restricted"];
function isConfidentialityLevel(value) {
  return typeof value === "string" && CONFIDENTIALITY_LEVELS.includes(value);
}
function confidentialityAtMost(level, ceiling) {
  return CONFIDENTIALITY_LEVELS.indexOf(level) <= CONFIDENTIALITY_LEVELS.indexOf(ceiling);
}
var BOUNDARY_CEILING = {
  export: "internal",
  share: "internal",
  guest: "public",
  publicMedia: "internal",
  aiContext: "internal"
};
function boundaryAdmits(level, boundary) {
  return confidentialityAtMost(level, BOUNDARY_CEILING[boundary]);
}

// ../packages/creation-canvas-contract/src/advisoryThread.ts
var ADVISORY_THREAD_MARKER = "advisory-thread";
var ADVISORY_THREAD_CONFIDENTIALITY = "restricted";
function advisoryThreadConfidentiality(declared) {
  if (isConfidentialityLevel(declared) && declared === ADVISORY_THREAD_CONFIDENTIALITY) return declared;
  return ADVISORY_THREAD_CONFIDENTIALITY;
}
function advisoryThreadAdmitted(state, boundary) {
  const level = advisoryThreadConfidentiality(state.confidentiality);
  if (boundary === "aiContext" && state.founderInvitedAdvisor) {
    return boundaryAdmits("internal", "aiContext");
  }
  return boundaryAdmits(level, boundary);
}
function readAdvisoryThreadState(metadata) {
  if (metadata == null || metadata === "") return null;
  let raw = metadata;
  if (typeof metadata === "string") {
    try {
      raw = JSON.parse(metadata);
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw;
  if (record.marker !== ADVISORY_THREAD_MARKER) return null;
  return {
    confidentiality: advisoryThreadConfidentiality(record.confidentiality),
    founderInvitedAdvisor: record.founderInvitedAdvisor === true,
    hostRef: typeof record.hostRef === "string" && record.hostRef ? record.hostRef : void 0
  };
}
function advisoryThreadHistoryAdmitted(messages, boundary = "aiContext") {
  for (const message of messages) {
    const state = readAdvisoryThreadState(message.metadata);
    if (!state) continue;
    return advisoryThreadAdmitted(state, boundary);
  }
  return true;
}

// ../packages/creation-canvas-contract/src/facilitation.ts
var GRID_QUADRANTS = [
  { key: "lowLow", x: 0, y: 0 },
  { key: "highLow", x: 1, y: 0 },
  { key: "lowHigh", x: 0, y: 1 },
  { key: "highHigh", x: 1, y: 1 }
];
var POLL_GRID_QUADRANTS = GRID_QUADRANTS.map((q) => q.key);

// ../packages/creation-canvas-contract/src/dataScience.ts
var DATA_SCIENCE_OBJECT_KINDS = [
  // ── ANALYSIS ────────────────────────────────────────────────────────────────
  // The cell. Its outputs are first-class canvas artifacts rather than a scrollback
  // buffer, which is what makes an analysis something the next turn can reason over
  // instead of something a person has to re-read.
  "notebook",
  // ── MODEL ───────────────────────────────────────────────────────────────────
  // What was trained, and one run that trained it. Two kinds rather than one, and it
  // is the same split `metric`/`liveMetric` and `inbox`/`email` already draw: a
  // `model` is the ARTIFACT that persists and gets promoted, a `trainingRun` is one
  // EXECUTION that produced a loss curve and a scorecard and then stopped changing.
  // Collapsing them would mean a model could only ever remember its most recent run.
  "model",
  "trainingRun",
  // N runs side by side with their hyperparameters and their metrics. Its own kind
  // rather than a view because the CHOICE is an artifact: "we picked this config, at
  // this cost, over that one" is exactly the reasoning a `decision` object cites.
  "runComparison",
  // ── EVALUATION ──────────────────────────────────────────────────────────────
  // Where an eval set legitimately comes from: sampled rows, a question, the humans
  // who answered it, and their agreement. `labels` is derived for the same reason
  // `practice.attempts` and an academic `marks` field are — it is the record of what a
  // person actually chose, and a model that could write it could manufacture consensus.
  "labelSet",
  // ── SHIP ────────────────────────────────────────────────────────────────────
  // The prompt as a VERSIONED artifact with an evaluation attached, backed by the
  // prompt library the platform already stores. `llm.instructions` was a bare string
  // with no history and nothing to diff against.
  "prompt"
];

// ../packages/creation-canvas-contract/src/operations.ts
var OPERATIONS_OBJECT_KINDS = [
  // ── THE THING BEING SERVED ────────────────────────────────────────────────────
  // The physical or managed item work is done TO: a boiler, a rental unit, a vehicle, a
  // production line, a treatment room. It is first because it is the only object here
  // with a life longer than any single job, and it is what makes the operation's most
  // valuable question answerable at all — "what does this asset cost us a year, and is it
  // cheaper to replace it" — which no amount of per-job record keeping answers.
  "serviceAsset",
  // ── THE WORK ──────────────────────────────────────────────────────────────────
  // One unit of committed work: reactive repair, planned maintenance, installation,
  // warranty, callback. `orderType` carries which, because they are the same object with
  // the same lifecycle and the same costing, and splitting them would split the backlog.
  "workOrder",
  // WHEN AND BY WHOM, on the ground. A work order can need none, one or six visits — a
  // return trip for a part is the commonest event in field service and the one a
  // single-appointment model cannot represent without lying about first-time fix.
  "visit",
  // THE DAY, ACROSS EVERYBODY. Capacity, assignment and the unassigned pile: the view a
  // service business runs its morning from, and the one that makes "we are full" a fact
  // rather than a feeling.
  "dispatchBoard",
  // ── THE COMMERCIAL FRAME ──────────────────────────────────────────────────────
  // The recurring commitment: a maintenance plan, a retainer, an SLA, a managed-service
  // agreement. It is what turns a service business from a queue of jobs into a book of
  // revenue, and it is what a planned `workOrder` is generated FROM rather than
  // remembered into existence.
  "serviceAgreement",
  // The priced quote that precedes the work — the missing predecessor of `invoice`.
  "estimate",
  // ── THE EVIDENCE AND THE PERMISSION ───────────────────────────────────────────
  // A completed procedure against an asset: lines, results, evidence, an outcome and a
  // next-due date. Safety checks, statutory certificates, condition surveys, QA passes on
  // a line, a vehicle walkaround — one shape, `inspectionType` says which.
  "inspection",
  // The credential the work is only lawful WITH: a trade registration, a practising
  // certificate, an insurance policy, a calibration, a licence to operate. It carries an
  // expiry, which is the whole point: an expired certificate does not announce itself,
  // and dispatching against one is how a company loses its own licence.
  "certification",
  // ── WHAT THE WORK CONSUMES ────────────────────────────────────────────────────
  // Stock with a reorder point and a lead time: the parts on the van and in the store.
  "inventoryItem",
  // Who it is bought from, and how long they take. Lead time is the field that makes a
  // reorder point calculable rather than guessed.
  "supplier",
  // The replenishment itself, from raised to received.
  "purchaseOrder",
  // The movement, with tracking and proof of delivery. Distinct from the purchase order
  // for the same reason `testRun` is distinct from `testPlan`: one order can ship three
  // times, and a part that is late is a job that cannot be booked.
  "shipment",
  // ── WHEN IT GOES WRONG ────────────────────────────────────────────────────────
  // A safety, environmental or service-failure event: injury, near miss, spill, outage,
  // damage, complaint. Its own kind rather than a `defect` because a defect is
  // REPRODUCED and VERIFIED against a build, and an incident is REPORTED, investigated
  // and — in most of these verticals — reportable to a regulator on a clock. It is
  // `restricted` by default: an injury record carries health data about a named person.
  "incident"
];
var OPERATIONS_KIND_SET = new Set(OPERATIONS_OBJECT_KINDS);

// ../packages/creation-canvas-contract/src/resumeLexicon.ts
var SKILL_GROUPS = {
  Languages: ["javascript", "typescript", "python", "java", "csharp", "cpp", "go", "rust", "ruby", "php", "swift", "kotlin", "scala", "r", "sql", "objectivec", "dart", "elixir", "perl", "bash"],
  "Frameworks & libraries": ["react", "nextjs", "vue", "angular", "svelte", "nodejs", "django", "flask", "fastapi", "rails", "spring", "laravel", "express", "dotnet", "pytorch", "tensorflow", "pandas", "numpy", "tailwind"],
  "Cloud & infrastructure": ["aws", "azure", "googlecloud", "cloudflare", "kubernetes", "docker", "terraform", "ansible", "serverless", "linux", "nginx", "cicd", "jenkins", "githubactions"],
  "Data & storage": ["postgresql", "mysql", "mongodb", "redis", "elasticsearch", "snowflake", "bigquery", "databricks", "kafka", "spark", "airflow", "dbt", "nosql", "etl"],
  "Practices & methods": ["agile", "scrum", "kanban", "devops", "tdd", "qualityassurance", "microservices", "rest", "graphql", "api", "accessibility", "observability", "sre", "incidentresponse"],
  // `machinelearning`, `nlp` and `computervision` are canonical PHRASE tokens — the
  // tokenizer collapses "machine learning" into one of them. They must also be listed
  // here or `isSkillToken` returns false for every one, which silently made machine
  // learning invisible to the scorer, the matcher and the role catalogue alike.
  // Both spellings of the two phrases that do not collapse to their acronym: the
  // tokenizer produces the run-together PHRASE form ("naturallanguageprocessing") while
  // a résumé that writes the acronym produces "nlp". Listing one and not the other is
  // how the same skill counts on one document and not on another.
  "AI & data science": ["machinelearning", "deeplearning", "nlp", "naturallanguageprocessing", "computervision", "datascience", "dataengineering"],
  "Product & design": ["productmanagement", "userexperience", "userinterface", "figma", "wireframing", "prototyping", "userresearch", "roadmapping", "analytics", "experimentation"],
  "Business & commercial": ["saas", "b2b", "b2c", "crm", "erp", "salesforce", "hubspot", "forecasting", "budgeting", "pricing", "negotiation", "procurement", "compliance"],
  "Marketing & growth": ["seo", "searchengineoptimization", "contentmarketing", "socialmedia", "customersuccess", "businessdevelopment", "accountmanagement"],
  "Leadership & communication": ["mentoring", "coaching", "hiring", "stakeholdermanagement", "facilitation", "publicspeaking", "technicalwriting", "peoplemanagement", "changemanagement"]
};
var SKILL_INDEX = new Map(
  Object.entries(SKILL_GROUPS).flatMap(([group, tokens]) => tokens.map((t) => [t, group]))
);
var STRONG_VERBS = [
  "led",
  "built",
  "shipped",
  "launched",
  "designed",
  "architected",
  "delivered",
  "owned",
  "drove",
  "grew",
  "reduced",
  "increased",
  "cut",
  "saved",
  "scaled",
  "automated",
  "migrated",
  "rebuilt",
  "negotiated",
  "closed",
  "hired",
  "mentored",
  "founded",
  "created",
  "introduced",
  "streamlined",
  "recovered",
  "won"
];
var POSITIVE_TONE = [
  ...STRONG_VERBS,
  "improved",
  "exceeded",
  "achieved",
  "award",
  "awarded",
  "promoted",
  "recognised",
  "recognized",
  "successful",
  "record",
  "best",
  "first",
  "expert",
  "certified",
  "accelerated"
];

// ../packages/creation-canvas-contract/src/viewport.ts
var CANVAS_VIEWPORTS = ["desktop", "tablet", "mobile"];

// ../packages/creation-canvas-contract/src/website.ts
var WEBSITE_SECTION_KINDS = ["hero", "features", "content", "stats", "testimonial", "cta"];
var WEBSITE_ADDABLE_SECTION_KINDS = WEBSITE_SECTION_KINDS.filter((kind) => kind !== "hero");
var WEBSITE_THEME_STYLES = ["editorial", "bold", "minimal", "soft", "technical"];
var SECTION_KINDS = new Set(WEBSITE_SECTION_KINDS);
var THEME_STYLES = new Set(WEBSITE_THEME_STYLES);

// ../packages/creation-canvas-contract/src/sellMotion.ts
var SELL_MOTION_OBJECT_KINDS = [
  // WHAT IT COSTS THEM. Seats × plan × term × discount × expiry, that a buyer can accept
  // without an account. The object where a negotiated price stops dying on the way to
  // checkout.
  "quote",
  // WHAT THEY ACTUALLY SAID. Recording, transcript, objections, commitment, next step —
  // the highest-signal artifact in selling, and the one the board could not hold.
  "call",
  // LET THEM TRY IT. A time-boxed prospect workspace provisioned FROM the board built
  // with them, so the demo artifact becomes the trial and the trial becomes onboarding.
  "trial",
  // THE PROCUREMENT DELIVERABLE. Controls, subprocessors, the DPA, the diagnostics, and
  // the questionnaire answered row by row with the evidence each answer rests on.
  "trustPacket",
  // THE PLAN BOTH SIDES OWN. Dated milestones with a named owner on EACH side, and the
  // handoff that carries what was built during the sale into the customer's workspace.
  "mutualActionPlan"
];

// ../packages/creation-canvas-contract/src/career.ts
var CAREER_OBJECT_KINDS = [
  // A POSTING SOMEONE ELSE OPENED. The research object: what the role is, what it pays
  // as ADVERTISED (never as guessed), the requirements as stated, and the honest read
  // on fit. Bound to `recruiter.match_job` and `jobs.get`.
  "job",
  // ONE APPLICATION, WITH ITS LIFECYCLE. A projection of a `job_proposals` row, not a
  // second copy of it — see the header. This is the object that makes a follow-up date
  // a thing the board can warn about rather than a thing somebody remembers.
  "jobApplication",
  // ALL OF THEM AT ONCE. The transpose of a `shortlist`: one person's applications with
  // their stages, their ages and the one that has gone quiet longest. Bound to
  // `proposals.mine`.
  "applicationPipeline",
  // THE LETTER. Its own kind rather than a `document` because it is written AGAINST a
  // posting and re-written per application, and because the openings a person reuses are
  // the part worth keeping — a `document` cannot say which posting it answered.
  "coverLetter",
  // THE REHEARSAL, PERSISTED. Questions with the rubric each is scored against, the
  // gaps the posting exposes, and the answers the person has actually drafted. Bound to
  // `recruiter.interview_questions` and `hr.interview_coaching`.
  "interviewPrep",
  // THE CLOCK EVERY OTHER DECISION IS PACED AGAINST. Bound to `hr.runway` and
  // `hr.compare_work_options`.
  "runway",
  // THE HOURS, AND WHAT THEY ARE WORTH. A projection of a `timecards` row, which has had
  // routes, a lifecycle (draft → submitted → approved → rejected → paid) and a
  // freelancer dashboard the whole time and no canvas surface at all — so the one seat
  // where "idea → REAL" ends in money arriving could draft the agreement on the board
  // and had to leave it to bill for the work.
  //
  // IN THIS VOCABULARY AND NOT THE FOUNDER ONE, though it is unambiguously money: an
  // `invoice` is what a COMPANY sends and it already exists over `freelancer_invoices`.
  // A timecard is the hours ONE PERSON worked, submitted for somebody else's approval —
  // the same side of the transaction as `jobApplication`, and the same relationship to
  // its row: the lifecycle lives in the table, and the card projects it.
  "timecard"
];
var CAREER_KIND_SET = new Set(CAREER_OBJECT_KINDS);

// ../packages/creation-canvas-contract/src/marketing.ts
var MARKETING_OBJECT_KINDS = [
  // THE BRAND, AS A BINDABLE THING. Palette, typography, logo, voice, and the claims
  // that may never be made. Projects `brand_kits`; the claim list is the board's own,
  // because `battlecard.doNotSay` is where the product already records a forbidden
  // claim and a second store for the same sentence is how the two come to disagree.
  "brandKit",
  // WHO A SEND REACHES, AND WHO IT MUST NOT. Rules, size, and the suppression count —
  // the last of which is the whole reason the kind exists: an audience card that showed
  // a size and not a suppression count would make the surface's own legal exposure
  // invisible in exactly the place a person decides to press send.
  "audience"
];
var BRAND_BOUND_KINDS = [
  // The `creative.*` capabilities — every one of them reaches `builtin_creative_compose`.
  "image",
  "video",
  "animation",
  "comic",
  "podcast",
  "drawing",
  "model3d",
  "cad",
  // The authored surfaces, which do not go through the creative route but carry the same
  // identity: a site and an email that ignore the palette are as off-brand as a poster.
  "website",
  "prototype",
  "emailTemplate",
  "emailCampaign",
  "socialCampaign",
  "socialPost",
  // Slides and mockups are shown to customers more often than any image on this list.
  "slides",
  "mockup",
  "mockupSet"
];
var BRAND_BOUND_SET = new Set(BRAND_BOUND_KINDS);

// ../packages/creation-canvas-contract/src/runtimeTools.ts
var WORKFORCE_TASK_MAX_LENGTH = 8e3;
var WORKFORCE_AGENT_ID_MAX_LENGTH = 64;
var RUNTIME_LOG_LINES = { default: 80, max: 400 };
var S = { type: "string" };
var N = { type: "number" };
var target = {
  projectId: { ...N, description: "The project whose app is running." },
  executionId: { ...N, description: "The run holding a container preview, when there is one." }
};
var service = { ...S, description: 'The service to act on (e.g. "web", "api"). Default: the first one that serves pages.' };
var obj = (properties, required) => ({ type: "object", properties, required });
var projectOnly = { projectId: target.projectId };
var RUNTIME_TOOLS = [
  {
    tool: "runtime.preview_status",
    mutates: false,
    description: "Where the app is running (the user's browser or a cloud container), why the other target did not run it, and each service's state (starting, live, failed, stopped) with its last error.",
    parameters: obj(target, ["projectId"])
  },
  {
    tool: "runtime.preview_url",
    mutates: false,
    description: "The URL a browser loads to see one service of the running app.",
    parameters: obj({ ...target, serviceId: service }, ["projectId"])
  },
  {
    tool: "runtime.preview_logs",
    mutates: false,
    description: "The tail of a service's dev-server output \u2014 read it after an edit to see a compile error or a crash.",
    parameters: obj({ ...target, serviceId: service, lines: { ...N, description: `Lines to return (default ${RUNTIME_LOG_LINES.default}, at most ${RUNTIME_LOG_LINES.max}).` } }, ["projectId"])
  },
  {
    tool: "runtime.preview_restart",
    mutates: true,
    description: "Restart one service of the running app (the others keep running) \u2014 after a change a hot reload cannot apply.",
    parameters: obj({ ...target, serviceId: service }, ["projectId"])
  },
  {
    tool: "runtime.preview_screenshot",
    mutates: false,
    description: "Capture what a service of the running app shows right now, as an image \u2014 confirm an edit landed as intended.",
    parameters: obj({ ...target, serviceId: service, viewport: { ...S, enum: [...CANVAS_VIEWPORTS], description: "Default desktop." } }, ["projectId"])
  },
  {
    tool: "runtime.run_verify",
    // It runs commands in the app's environment: gated, confirmed and audited like a write.
    mutates: true,
    description: "Run the app's declared verify commands (type-check, tests) where the app runs, and report each command's exit code and output tail. `command` runs one command instead of the declared ones.",
    parameters: obj({ ...target, command: { ...S, description: "One command to run instead of the declared verify commands." } }, ["projectId"])
  },
  {
    tool: "runtime.workforce_launch",
    // It provisions agents that spend the app's model budget once given work: gated like a write.
    mutates: true,
    description: `Launch the agents the running app's manifest declares (builderforce.json \`agents\`, \`capabilities.workforce\`) as a workforce in the user's browser run, and open the Agent World there. Idempotent: a launched workforce is reported, not launched twice. \`start: true\` also hands the executive the objectives. Autonomy is the manifest's (supervised by default): every external action waits for a person in the Agent World. A person must first review and accept the grants (Accept and activate in the Agent World, or on an agent's desk in the 3D room): nothing runs until then, so tell the user. When the app declares no agents, add the team with this surface's agent-team tool (${AGENT_TEAM_TOOL_BY_SURFACE}), restart the app's run, then launch.`,
    parameters: obj({ ...projectOnly, start: { type: "boolean", description: "Kick the workforce off on its objectives. Default false: it waits for work." } }, ["projectId"])
  },
  {
    tool: "runtime.workforce_status",
    mutates: false,
    description: "The launched workforce's state: each agent's status and task, the approvals waiting for a person, recent assignments and messages between agents, knowledge and simulated-action counts, and the spend against its daily cap. `grants` is the grant review's decision: while it is pending a person must accept the grants before anything runs.",
    parameters: obj(projectOnly, ["projectId"])
  },
  {
    tool: "runtime.workforce_assign",
    mutates: true,
    description: "Give one agent of the launched workforce a task (it runs under its declared tools, budget and autonomy).",
    parameters: obj({
      ...projectOnly,
      agentId: { ...S, maxLength: WORKFORCE_AGENT_ID_MAX_LENGTH, description: "The agent id: its key under `agents` in builderforce.json." },
      task: { ...S, maxLength: WORKFORCE_TASK_MAX_LENGTH, description: "What the agent should do." }
    }, ["projectId", "agentId", "task"])
  },
  {
    tool: "runtime.workforce_stop",
    mutates: true,
    description: "Stop the launched workforce: cancel its running and queued work and decline what waits for approval.",
    parameters: obj(projectOnly, ["projectId"])
  }
];

// ../packages/creation-canvas-contract/src/objectKinds.ts
var FOUNDER_OBJECT_KINDS = [
  // WHO WE ARE. The anchor every other founder object is authored against, and the
  // reason "use my existing business details" can be a real instruction rather than a
  // request for the user to paste their own company into the prompt. Hydrates from the
  // investor seat's `companies` entity when there is a tenant, and is authored directly
  // when there is not — a guest evaluating the product still has a company.
  "company",
  // WHO WE ARE AGAINST. One rival, with the geography that makes a market analysis
  // spatial rather than a list: `locations` carry lat/lng, so the same competitors that
  // answer "who is in Florida" also answer "where are they NOT".
  "competitor",
  // WHO WE SELL TO, and the plan that reaches them. A segment is sized and sourced;
  // a GTM plan names the motion, the channels and the economics that make the segment
  // reachable — which is what turns "potential customers" into a list with a route.
  "customerSegment",
  "gtmPlan",
  // HOW BIG THE MARKET IS, BOTH WAYS. Bottom-up (customers × ARPA) beside top-down (a cited
  // market figure × a share), with TAM/SAM/SOM and the triangulation gap DERIVED, never
  // stored — see `marketSize` in `founderObjects.ts` (PRD 25 §5.5).
  "marketSize",
  // WHO TAKES WHAT AT AN EXIT. Inputs only (`exitValue`, `debt`, `vesting`); the payouts are
  // derived from the board's cap table through the waterfall and never stored (PRD 25 §6.3).
  "exitScenario",
  // HOW WE WIN A NAMED RIVAL'S CUSTOMER. Deliberately its own kind rather than a field
  // on `competitor`: the analysis of a rival and the plan to take their customers have
  // different authors, different review cycles, and different lifetimes.
  "battlecard",
  // THE IDEA, BEFORE ANY OF IT. The thing a founder has in the shower, jots on a
  // scratchpad, and — on every other tool — loses. The board could hold a researched
  // segment, a battlecard and a run experiment, and not the half-formed thought that
  // started them. An `idea` is written in seconds (a line is enough), carries a `stage`
  // from `IDEA_STAGES` so a pile of them can be TRACKED rather than merely kept, and
  // names the `customerInterview` / `experiment` objects that tested it, so "have we
  // talked to anybody about this?" is a fact on the card rather than a feeling. Ported
  // from BurnRateOS's Ideas Scratch Pad as a KIND, not a second document editor: the
  // canvas already has pages, and what it lacked was the idea as a thing you can count.
  "idea",
  // THE EVIDENCE UNDER ALL OF IT. A customer conversation and a run experiment are the
  // two things that turn an assumption into a fact, and the canvas had neither.
  //
  // Named `customerInterview` and not `interview` because the hiring domain registers a
  // JOB interview under `kind: 'interview'` in the kernel `objects` table
  // (`api/src/application/domains/hiring/entities.ts`). Two different things under one
  // word in the ubiquitous language is how `canvas_read_domain('hiring')` comes to hand
  // the model rows it maps onto a discovery card with `painsHeard` and `segment` — the
  // same collision class the FinOps `soc_controls` rename exists to record. The founder
  // kind carries the qualifier because it is the one with an adjective available; the
  // hiring kind keeps the bare noun a recruiter actually says.
  "customerInterview",
  "experiment",
  // WHAT WE CHOSE AND WHY. The canvas recorded what HAPPENED in five places (timeline,
  // activity, checkpoints, branches, the action journal) and why we CHOSE in none.
  "decision",
  // WHAT COULD GO WRONG, TRACKED RATHER THAN BURIED IN A NOTE. `decision`'s sibling
  // durable artifact: a decision is chosen and reasoned about once, a risk is watched
  // and re-scored over the life of a project. Before this it degraded to a free-text
  // `note`, which meant it could not roll up (how many open risks, what is the highest
  // exposure) or be reported on — the same gap `decision` closed for the choices.
  "risk",
  // WHAT WE ARE AIMING AT, on the board rather than only in the PMO spine.
  "objective",
  // THE LIVE HALF. See the block comment above.
  "liveMetric",
  "trigger",
  // THE MONEY. A canvas that can design and market a product but cannot price it,
  // raise against it, or say who owns it is a canvas for a project, not a company.
  "pricing",
  "capTable",
  "fundingRound",
  "investorUpdate",
  "dataRoom",
  // ── OWNERSHIP, AS EVENTS RATHER THAN A TYPED TABLE ──────────────────────────────
  // `capTable` above is now a PROJECTION — it computes its own totals from the real
  // ledger and nothing writes a percentage onto it. These two are what the ledger is
  // made of, and each is its own kind for a reason the other cannot carry:
  //
  //  • `equityGrant` is an award with a VESTING SCHEDULE, which is a set of terms with
  //    a date attached — so it is the only ownership object a `trigger` can watch, and
  //    `cliffAt` is a declared deadline for exactly that. Folding it into `capTable`
  //    would mean one card per company holding N schedules with N cliff dates, of which
  //    a deadline binding could watch precisely one.
  //  • `convertible` is a SAFE or a note: money that is NOT yet equity and converts on
  //    terms (cap, discount, pre/post-money) that decide what everybody else ends up
  //    owning. `fundingRound.roundType: 'safe'` was a label over nothing, and a priced
  //    round modelled without the stack in front of it is modelled against a fiction.
  "equityGrant",
  "convertible",
  // ── THE MONEY, OPERATED ─────────────────────────────────────────────────────────
  // The five kinds above hold the money a company RAISES and CHARGES. These five hold
  // the money it PLANS, COLLECTS, OWES and SPENDS ON PEOPLE — the difference between a
  // board that can run a fundraise and one that can run a month.
  //
  // WHY EACH IS ITS OWN KIND, and not a status on one `finance` object:
  //  • `budget` is the PLAN. It is authored once a year, approved, and then compared
  //    against — so it must stop changing while actuals move. Budget-vs-actual is the
  //    single most-performed operation in the role and had nowhere to live.
  //  • `forecast` is the MODEL. It re-computes from drivers and scenarios and is
  //    expected to change weekly, which is the exact opposite lifetime to a budget's.
  //    Collapsing the two would make "what we committed to" and "what we now expect"
  //    the same object, and the variance between them is the entire report.
  //  • `invoice` / `bill` are RECEIVABLE and PAYABLE. Two kinds rather than one signed
  //    number because they have different counterparties, different owners, different
  //    ageing rules, and because "who owes us" and "who we owe" are asked separately.
  //
  // All four carry structured money (`canvasMoney.ts`) rather than the prose the five
  // above were designed around, which is what makes them summable.
  //
  // NOT HERE, DELIBERATELY: `headcountPlan`. The largest line in any budget is people,
  // and the canvas could draw them as an org (`team`/`role`/`staff`) and never as a
  // cost — so the CFO review asked for a cost-bearing headcount object. `PEOPLE_OBJECT_
  // KINDS` already declares one, from the HR seat, holding approved-vs-actual headcount
  // per team. Declaring a second would be two specs for one noun and two answers to
  // "how many people are we planning", which is the collision `customerInterview` is
  // renamed to avoid. The single spec in `peopleObjects.ts` carries BOTH halves instead:
  // HR owns the establishment, finance owns what it costs, and a role's loaded cost is
  // one fact in one place.
  "budget",
  "forecast",
  "invoice",
  "bill",
  // ── WHAT PAYROLL ACTUALLY COST ──────────────────────────────────────────────────
  // The fifth of the operated-money kinds, and the one that makes the largest line on
  // a forecast a FACT rather than a figure somebody typed.
  //
  // WHY IT IS ITS OWN KIND AND NOT A `bill`. A pay run has no counterparty to approve,
  // dispute or schedule: the money has already left, through a provider that calculated
  // it. Modelling it as a payable would put a vendor's demand and a completed
  // disbursement under one lifecycle, and `bill.approve` — the one act on this platform
  // that can cause real financial harm — would become available on a row nobody can
  // authorise because it is already done.
  //
  // WHY IT IS READ-ONLY IN PRACTICE. Every figure on it is one a payroll provider
  // returned, hydrated by `canvas_sync_pay_run`. The platform must never CALCULATE a
  // salary or a tax — see `connectors/defaults/payroll.ts` for the full argument — so
  // this card reports and never computes.
  "payRun",
  // THE PAPER. Formation, customer and vendor agreements — the first ninety days of a
  // company, which the governance vocabulary (SOC 2 controls, vendor registers) covers
  // for an enterprise and not at all for a new one.
  "contract",
  // ── THE COUNTERPARTY ────────────────────────────────────────────────────────────
  // An account you have WON, or a vendor you buy from — the ONE object every
  // commercial reference on this board points at.
  //
  // WHY IT WAS MISSING, AND WHY THAT COST SOMETHING. `company` is US. `competitor` is
  // THEM. `salesContact` is a person and `customerSegment` is a cohort; none of the
  // four is an account. So `invoice.customer`, `bill.vendor`, `contract.counterparty`
  // and `placement.client` were each told to "match it to a company, salesContact or
  // contract on the board where one exists" — four fields matching four different
  // typed strings, which means joining a contract to its invoices, its tickets and its
  // renewal was a string comparison that a trailing "Ltd" broke.
  //
  // WHY IT IS NOT A NEW TABLE. `party_roles` in the kernel already holds exactly one
  // row per (tenant, party kind, party ref, role) with a unique index proving it — the
  // counterparty EXISTS and the canvas simply could not see it. A second customer store
  // is the collision `finance_soc_controls` exists to record. So the kind carries a
  // `partyRef`, and `parties.ts` declares the ref format and the role vocabulary that
  // both sides resolve through.
  "account"
];
var FOUNDER_KIND_SET = new Set(FOUNDER_OBJECT_KINDS);
var IDEA_STAGES = ["captured", "exploring", "validating", "validated", "parked", "dropped", "promoted"];
var IDEA_STAGE_SET = new Set(IDEA_STAGES);
var HIRING_OBJECT_KINDS = [
  // WHO WE ARE HIRING. One person in one search, with the stage they are at and the
  // consent under which we hold them. The `salesContact` of this funnel.
  "candidate",
  // WHERE THEY CAME FROM. A reproducible sourcing search plus the people it found —
  // the object that makes silver-medallist re-engagement possible at all, because the
  // list survives the search that produced it.
  "talentPool",
  // WHAT WE ARE HIRING FOR, and WHERE IT WAS ADVERTISED. Requisition and distribution
  // are one object because a posting nobody can see is not a posting: the board list is
  // the field that makes "post this role" end in something real.
  "jobPosting",
  // WHO MADE THE CUT. N résumés ranked against ONE posting, with the reason each rank
  // was given. The screening half the ATS scorer could not express when it took one
  // résumé and one job description.
  "shortlist",
  // WHAT THEY WILL BE PUT THROUGH, and the link that lets them book it themselves.
  "interviewLoop",
  // WHAT ONE INTERVIEWER THOUGHT, per attribute, submitted independently. Its own kind
  // rather than a field on the loop because independence is the whole point: a
  // scorecard that can be read before it is submitted is a scorecard that anchors.
  "scorecard",
  // WHAT WE OFFERED, what it is worth, who approved it, and whether it is signed.
  "offer",
  // THE FEE. For an agency or embedded recruiter this is the revenue event, and the
  // split is the business — `placement_splits` is registered read-only in the domain
  // precisely because it is money.
  "placement"
];
var HIRING_KIND_SET = new Set(HIRING_OBJECT_KINDS);
var LEGAL_OBJECT_KINDS = [
  "legalDocument",
  // THE COMPANY ITSELF, and every subsidiary. `renewsAt` is the agent appointment or the
  // entity's own standing lapsing — the first date on this board a founder is penalised
  // for missing rather than merely embarrassed by.
  "legalEntity",
  // WHAT WE OWN THAT IS NOT A THING. A mark, a patent, a design, a domain — one shape,
  // because each is "a right, in a jurisdiction, in a class, with a filing date and a
  // renewal date", and `assignedFrom` is the founder-IP question a raise discovers.
  "ipAsset",
  // WHAT IS BEING ARGUED, with a cost and an adverse party. `nextActionAt` is a filing
  // deadline or a hearing — a date somebody is judged against, not a date noted.
  "legalMatter"
];
var LEGAL_KIND_SET = new Set(LEGAL_OBJECT_KINDS);
var SHARED_OBJECT_KINDS = [
  "funnel",
  "book",
  "sequence",
  /**
   * A question put to a ROOM — the facilitation primitive.
   *
   * Cross-domain in the strongest sense on this list: a retro, a planning estimate, a
   * class check-for-understanding, a customer workshop and an all-hands Q&A are one
   * object put to five different rooms. Which INSTRUMENT it is — a ballot, a word
   * cloud, a ranking, a 1-to-5, a 2×2, a quiz — is a value (`pollFormat`), for the
   * same reason `funnelDomain` and `direction` are values one entry up.
   *
   * Its answers live in `question_sets` + `responses` with `kind = 'poll'`, which is
   * the store the collection primitive already collapsed twelve survey tables into.
   * A poll is NOT a `form`: a form is answered on somebody's own time and read later,
   * a poll is answered by a room at once and read WHILE it is being answered. Same
   * store, different object, and the difference is the whole feature — see
   * `facilitation.ts`.
   */
  "poll",
  /**
   * A DATE WITH A SUBJECT, and any number of them — the calendar primitive.
   *
   * Cross-domain by construction, and it is the kind that ended a MODALITY. The month
   * used to be a board-scoped surface in the canvas rail: one grid, one hardcoded
   * reading (this board's dated cards), no way to have two, and no way to point it at
   * the deployments, meetings, holidays or connected accounts whose dates already
   * existed elsewhere. A release calendar, a send calendar, a leave calendar and an
   * on-call rotation are one object bound to four SOURCES — which is a value on the
   * card, exactly as `funnelDomain` and `pollFormat` are values one entry up.
   *
   * It owns no dates it did not author. A bound calendar PROJECTS its source and writes
   * an edit back through it, because a second copy of a send's date is how a card and a
   * calendar come to disagree about when something ships. See `calendar.ts`.
   */
  "calendar"
];
var CREATION_OBJECT_KINDS = [
  /**
   * ONE EXECUTABLE STEP, ON THE BOARD.
   *
   * `workflow` is the old shape: a card standing in for a graph that lived somewhere
   * else, edited in a modal that opened a second canvas on top of the first. A
   * `flowStep` is that graph said once — one step is one object, connected with the
   * board's own connections, grouped with the board's own frames, and compiled from
   * what is actually drawn (`compileBoardFlow.ts`). The canvas IS the workflow.
   *
   * There is exactly ONE kind for ~60 step kinds: which step it is, is a VALUE
   * (`stepKind`, from the step catalog), not a kind — the same rule that makes a new
   * industry a `discipline` value rather than a new vocabulary. `workflow` remains for
   * boards authored before this and for a card that points at a saved definition.
   */
  "flowStep",
  "workflow",
  "project",
  "website",
  "build",
  "dashboard",
  "chat",
  "agent",
  "staff",
  "evaluation",
  "dataset",
  "table",
  "spreadsheet",
  "chart",
  "map",
  "report",
  "kpi",
  "prototype",
  "code",
  "browser",
  "llm",
  "voice",
  "video",
  "image",
  "animation",
  "podcast",
  "comic",
  "game",
  "cad",
  "model3d",
  "resume",
  "template",
  // A place, not a picture: a walkable 3D scene with placed props and a real camera.
  // Distinct from `model3d` (one generated mesh, previewed on a card) and from the
  // room's session (a temporary reading of the flat board) — `world` is authored
  // object state of its own, opened full-size the same way `game`/`website` are.
  "world",
  // THE ROOM'S DESIGN. A place the SESSION meets in — its floor, walls and furniture —
  // rather than a place a walker explores (`world`). The room surface reads the
  // board's active `room` object to know what to draw; a session with none meets in
  // the standup room. See `roomDesign.ts`.
  "room",
  // AI VIDEO/3D GENERATION, as a canvas object. Opens into the `scene3d` SURFACE
  // (`creationObjectSurfaces.ts`) bound to itself — the product decision that AI
  // video/3D generation lives under the 3D surface rather than under `timeline`
  // (which stays the real multi-track editor for imported/screen/camera clips,
  // untouched by this kind) or under a bolted-on legacy project modality (retired).
  // Distinct from `world`: a `world` is hand-authored prop-by-prop; a `scene` is one
  // prompt handed to the studio engine. See `scene.ts`.
  "scene",
  "document",
  "slides",
  "diagram",
  "knowledge",
  "file",
  "url",
  "note",
  "drawing",
  "frame",
  "comment",
  "timer",
  /**
   * COUNTING UP, which a countdown cannot do.
   *
   * `timer` runs a clock DOWN from a length somebody chose — a timebox. A stopwatch has
   * no length: it answers "how long did that actually take", which is the question a
   * facilitator asks about a demo, a discussion or a round nobody boxed. The two share
   * a shape (`startedAt` + `baseElapsedMs`, so every viewer derives the same elapsed
   * value from the shared model rather than a private local clock) and answer opposite
   * questions, which is why one kind with a `countsDown` flag would need a branch at
   * every place either is read.
   *
   * It came from the knowledge board, which had it while the canvas that is actually
   * the front door did not — the seam that entry was logged against.
   */
  "stopwatch",
  /**
   * ANOTHER OBJECT, SHOWN HERE — the transclusion.
   *
   * Not a copy and not a link: the card renders the referenced object's own current
   * content, so a board can put the same document in two contexts without either of
   * them going stale. `url` points AWAY from the workspace and `knowledge` IS a
   * knowledge item; neither says "show me that one, live, over there".
   *
   * The other half of the knowledge board's fold: its `embed` block transcluded a
   * knowledge document by id, and the Creation Canvas had no equivalent.
   */
  "transclusion",
  /**
   * A PLATFORM COMPONENT, MOUNTED ON THE BOARD.
   *
   * Not a picture of one and not a link to one: the card renders the same live,
   * tenant-scoped surface the app renders — the kanban, the roadmap, the vendor
   * register, the workforce directory — from the one component registry
   * (`lib/components/registry.ts`), addressed by `componentId`.
   *
   * This is the kind that makes the board a place a business is RUN rather than
   * only described. A CRM or a marketing pipeline is not a new object type here;
   * it is a board somebody composed out of these, which is why there is one kind
   * and not one per surface. `transclusion` shows another CANVAS object; this
   * shows a domain the platform owns.
   *
   * The same id addresses the same component at `/embed/<id>` inside the app a
   * customer publishes, so a card on the board and the surface in their product
   * are one declaration rather than two implementations.
   */
  "component",
  // The UNTYPED escape hatch, and the only one on this list.
  //
  // Every other kind here is a claim about what a thing IS, which is the whole
  // argument for a typed canvas: a `task` has an assignee, a `testRun` has a verdict,
  // and the board can compute over both. A sticky claims nothing. It is a coloured
  // rectangle with words on it.
  //
  // It exists for two reasons that are really one reason. First, a workshop starts
  // before anyone knows what the objects are — forcing a person to pick from 180 kinds
  // to write down "customers hate the onboarding" is asking them to model a problem
  // they are still discovering. Second, it is what a Miro board is MADE of, and an
  // import that has nowhere to put a sticky note cannot claim to have imported the
  // board. `miroImport` maps `sticky_note`, `text` and `shape` here.
  //
  // The knowledge board (`components/canvas/canvasModel.ts`) has had stickies since it
  // shipped; this is the same object arriving on the canvas that is actually the front
  // door, and it deliberately shares that board's pigment palette rather than choosing
  // a second one.
  "sticky",
  "roadmap",
  "prd",
  "release",
  "task",
  "mockup",
  "mockupSet",
  "featureSummary",
  "team",
  "role",
  "mcp",
  "evermind",
  "projectComparison",
  "standup",
  "pitch",
  "pitchScorecard",
  "pitchQa",
  "pitchApplication",
  "repository",
  "selection",
  "diagnostics",
  "terminal",
  "service",
  // THE DELIVERY LIFECYCLE. `repository`/`terminal`/`diagnostics`/`service`/`release`
  // covered the workspace and the plan; nothing covered what actually SHIPS — a pull
  // request, the CI run that gated it, the deployment it produced, an incident against
  // that deployment, or the environment it landed in. `deployment_events` already feeds
  // DORA without a canvas object to show for it, and the PR loop is a core runtime with
  // no board presence at all.
  //
  // Named `productionIncident`, not `incident`: the Operations vocabulary already owns
  // `incident` for a field-service/safety report (injury, near-miss, property damage —
  // `operationsObjects.ts`), a different noun that happens to share the English word,
  // exactly the collision `customerInterview` above was renamed to avoid. A botched
  // deployment rollback and a warehouse near-miss are not the same shape of thing.
  "pullRequest",
  "ciRun",
  "deployment",
  "productionIncident",
  "environment",
  // THE PMO ROLLUP, AS A BOARD OBJECT. `pmoApi.rollup()`/`pmoApi.valueStream()` already
  // compute delivery/DORA/spend/OKR for a portfolio, initiative, project or the whole
  // workspace — nothing on the canvas read them, so a board could plan work and never
  // see its own measurement. Named `deliveryRollup`, not `delivery`: a connection already
  // uses `delivery` as an EDGE kind (`CREATION_CONNECTION_KINDS` above) and an object
  // named identically to an edge in the same vocabulary reads as one thing having two
  // meanings at a glance, the exact ambiguity `productionIncident` was renamed to avoid.
  "deliveryRollup",
  "salesPipeline",
  "salesContact",
  "salesCampaign",
  "targetMarket",
  "salesGoal",
  "salesMeeting",
  // A connected mailbox and one message out of it. Two kinds rather than one
  // because they answer different questions: an `inbox` is a LIVE, filtered view
  // that re-reads, while an `email` is a single message pinned to the board so it
  // can be annotated, connected to a task, and still be there tomorrow after it
  // has scrolled out of the live view.
  "inbox",
  "email",
  // A marketing campaign and the template it renders — the canvas half of
  // "draft this, then send it to that list".
  "emailCampaign",
  "emailTemplate",
  // The social half of the same story, and the same two-kind split as inbox/email
  // for the same reason: a `socialFeed` is a LIVE merged view across every connected
  // network that re-reads, while a `socialPost` is one post pinned to the board so it
  // can be annotated and connected to work and is still there tomorrow. A
  // `socialCampaign` is one announcement published to every connected account.
  "socialFeed",
  "socialPost",
  "socialCampaign",
  // ── The data-architecture objects ────────────────────────────────────────
  // A `dataset` is a SNAPSHOT (rows uploaded once); a `datasource` is a LIVE
  // connection to a warehouse the workspace has connected — the same two-kind
  // split as inbox/email, for the same reason: one re-reads, one does not.
  "datasource",
  // The model itself: entities, attributes, keys, relationships. Not a picture —
  // it validates, generates DDL, and diffs against a live schema, which is what
  // makes "create me an ERD" end in something real.
  "erd",
  // What a dataset is ALLOWED to be (declared schema + governance tags), what it
  // is CHECKED against (a quality suite), how a number is DEFINED (the semantic
  // layer), and where a value CAME FROM (lineage + impact).
  //
  // `metric` here is the DEFINITION — formula, grain, dimensions, unit, target:
  // the answer to "how is ARR calculated here". `liveMetric` below is one bound
  // READING of such a definition. See the split argued in the founder block.
  "dataContract",
  "dataQuality",
  "metric",
  "lineage",
  // A standards-based learning experience authored and completed on the canvas,
  // and the practice set that makes studying it a loop rather than a read: a
  // `practice` object holds the questions AND the record of every attempt, so
  // the board can say what is still weak instead of only what was opened.
  "course",
  "practice",
  // A reusable, target-aware product onboarding design. It stays provider-neutral:
  // the Canvas authors the contract and each delivery surface supplies its anchors.
  "guidedTour",
  // ── The QA objects ───────────────────────────────────────────────────────
  // The canvas could MAKE a website, a game, a campaign and a data model, and had
  // no object for the one question asked of every one of them: does it work?
  //
  // Four kinds rather than one, and the split is the same one `inbox`/`email` and
  // `metric`/`liveMetric` already draw — an INTENT that persists, an ARTIFACT that
  // runs, an EVENT that happened, and a DEFECT that outlives all three:
  //
  //  • `testPlan`  — what we intend to prove, against which target, with which exit
  //    criteria. It is the object a release gate is read off, which is why the
  //    criteria live here and not in a hand-edited evidence file.
  //  • `testCase`  — one runnable scenario: ordered `QaStep`s AND the generated
  //    Playwright source. Both, deliberately: the steps are what a person edits and
  //    what the heatmap planner speaks, the spec is what CI executes. `qa.ts` lowers
  //    one to the other so they cannot drift.
  //  • `testRun`   — one execution, with per-case outcomes. Pinned, not live: it is
  //    evidence, and evidence that re-reads is not evidence.
  //  • `defect`    — what broke, with the repro, the expected/actual, the severity
  //    and the journal of what the person was doing. Its own kind rather than a
  //    `task` because a defect is REPRODUCED and VERIFIED, and a task is only done.
  //
  // A `testPlan` is also the suite: a "test suite" is a plan whose cases are the
  // suite's members, so it is a connection, not a fifth kind.
  "testPlan",
  "testCase",
  "testRun",
  "defect",
  // Cross-domain kinds — `funnel` today. See SHARED_OBJECT_KINDS for why conversion
  // through stages is one object with a domain VALUE rather than one kind per funnel.
  ...SHARED_OBJECT_KINDS,
  ...HIRING_OBJECT_KINDS,
  // HR operations, plus `form` — the collection primitive declared alongside the domain
  // that exposed its absence. See `people.ts` for why hiring and people operations are
  // two vocabularies with two owning agents rather than one set called "HR".
  ...PEOPLE_OBJECT_KINDS,
  ...FOUNDER_OBJECT_KINDS,
  // The teaching and research vocabulary: the assessment loop (a cohort, an assignment,
  // a rubric, ONE SUBMISSION PER LEARNER, a gradebook), the research lifecycle in the
  // order it is gated (grant → ethics → pre-registration → protocol → consent →
  // participants → manuscript → peer review), and the three scholarly primitives no
  // business object covers — a citation, a bibliography and an equation. `academic.ts`
  // argues each one, including why a submission is a kind and not an array.
  ...ACADEMIC_OBJECT_KINDS,
  // The stages after the data: analysis that computes, a model, the run that trained
  // it, the comparison that chose between runs, the labelled set an evaluation is
  // legitimately built from, and the versioned prompt. See `dataScience.ts`.
  ...DATA_SCIENCE_OBJECT_KINDS,
  // The work a vertical company SELLS: an asset, the order against it, the visit that
  // executes it, the evidence, the certificate that permits it, the parts it consumes,
  // and the incident when it goes wrong. Every other vocabulary on this list models how
  // a company runs ITSELF; this is the first that models what it does for a customer.
  // See `operations.ts` for why it is one vocabulary and not one pack per industry.
  ...OPERATIONS_OBJECT_KINDS,
  // The secure legal FILE — an uploaded, encrypted document with a checksum, a
  // signature history and a share history, distinct from the AUTHORED `contract` in
  // `FOUNDER_OBJECT_KINDS` — and the three RECORD kinds it is held against: the entity,
  // the IP asset and the matter. See the kind's own comment above for why they are two
  // shapes in one vocabulary, and why the matter carries a qualifier.
  ...LEGAL_OBJECT_KINDS,
  // The commercial half of the motion: a priced `quote` a buyer accepts, the `sequence`
  // that follows up across channels and stops on reply, the `call` that carries what they
  // actually said, the `trial` the demo board becomes, the `trustPacket` procurement asks
  // for, and the `mutualActionPlan` both sides own. Every other vocabulary on this list
  // models how the company BUILDS; this is the first that models how it SELLS. See
  // `sellMotion.ts` for why each of the six is not one of the six sales kinds above.
  ...SELL_MOTION_OBJECT_KINDS,
  // The job search, as objects. Every other vocabulary on this list is authored by a
  // company; this is the first authored by ONE PERSON about their own working life —
  // which is why `job` is research rather than a requisition, `applicationPipeline` is a
  // `shortlist` transposed, and `runway` is a personal clock rather than a budget. See
  // `career.ts` for why none of the six folds into `HIRING_OBJECT_KINDS`.
  ...CAREER_OBJECT_KINDS,
  // The brand a generative board composes against, and the audience a send is allowed
  // to reach. Two kinds over tables (`brand_kits`, `marketing_audiences`,
  // `marketing_suppressions`) that had existed since the growth domain landed with
  // nothing on the board able to read them — which is why every creative object composed
  // unbranded and a campaign could be fired with no visible consent state. See
  // `marketing.ts` for why the brand is a bindable OBJECT rather than a canvas setting,
  // and why there is no `campaignCalendar` kind to go with the calendar surface.
  ...MARKETING_OBJECT_KINDS
];
var CREATION_CONNECTION_KINDS = [
  "data",
  "control",
  "reference",
  "presentation",
  "delivery",
  "membership",
  /**
   * `fromId` BLOCKS `toId` — the arrow points the way work flows, same convention
   * `dependencyGraph.ts#DependencyEdge` documents. It is what lets a board of tasks
   * answer "what is in the way" the same way the PMO initiative layer already does
   * (`portfolioRollup.ts#computeDependencyAnalysis`, which the shared primitive in
   * `dependencyGraph.ts` was extracted FROM): `analyzeDependencies` takes this edge
   * kind and a board's own task nodes and returns blocked-by, blocks, is-blocked and
   * the weighted critical path — see `CreationCanvas.tsx`'s `taskDependencyAnalysis`.
   */
  "blocks",
  /**
   * WHAT PROVES WHAT.
   *
   * The six kinds above all say how work FLOWS — a value moves, a step triggers, a
   * thing is mentioned, shown, delivered, or belongs to a group. None of them says
   * that one object VERIFIES another, so a board holding a requirement, the work
   * that implements it and the test that covers it could not answer either question
   * a tester is paid to answer: what is untested, and what breaks when this goes red.
   *
   * `reference` was the closest and is wrong for it — everything references
   * everything, so a coverage rollup computed over `reference` would report a board
   * as fully covered because its objects are merely connected. Coverage has to be
   * an ASSERTED edge or it means nothing.
   */
  "verifies"
];

// ../packages/creation-canvas-contract/src/canvasBoardTools.ts
var STR = { type: "string" };
var NUM = { type: "number" };
var objectSchema = (properties, required = []) => ({
  type: "object",
  additionalProperties: false,
  properties,
  ...required.length ? { required } : {}
});
var CANVAS_BOARD_TOOL_SCHEMAS = {
  "canvas.board.read": objectSchema({}),
  "canvas.objects.read": objectSchema({ objectId: STR, name: { ...STR, description: "Title the person used for the object." } }),
  "canvas.objects.add": objectSchema({
    kind: { type: "string", enum: [...CREATION_OBJECT_KINDS] },
    title: STR,
    subtitle: STR,
    status: STR,
    fields: { type: "object", additionalProperties: true, description: "Type-specific authored content." },
    allowDuplicateTitle: { type: "boolean" },
    x: NUM,
    y: NUM,
    width: NUM,
    height: NUM
  }, ["kind"]),
  "canvas.objects.update": objectSchema({ objectId: STR, fields: { type: "object", additionalProperties: true } }, ["objectId", "fields"]),
  "canvas.objects.delete": objectSchema({ objectId: STR }, ["objectId"]),
  "canvas.objects.arrange": objectSchema({
    objectIds: { type: "array", items: STR },
    arrangement: { type: "string", enum: ["grid", "row", "column"] },
    gap: NUM,
    columns: NUM
  }),
  "canvas.objects.connect": objectSchema({
    sourceId: STR,
    targetId: STR,
    kind: { type: "string", enum: [...CREATION_CONNECTION_KINDS] },
    label: STR
  }, ["sourceId", "targetId"]),
  "canvas.objects.disconnect": objectSchema({ connectionId: STR }, ["connectionId"]),
  "canvas.room.create": objectSchema({ seats: NUM, title: STR, x: NUM, y: NUM, width: NUM, height: NUM })
};

// ../packages/creation-canvas-contract/src/startupListing.ts
var FUNDING_STAGES = [
  "bootstrapped",
  "pre_seed",
  "seed",
  "series_a",
  "series_b",
  "series_c",
  "series_d_plus",
  "ipo_ready"
];
var BUSINESS_STAGES = ["idea", "mvp", "early_revenue", "growth", "scale"];
var STARTUP_SECTORS = [
  "ai_ml",
  "saas",
  "fintech",
  "healthtech",
  "medtech",
  "biotech",
  "climate_energy",
  "hardware_robotics",
  "cybersecurity",
  "marketplace",
  "ecommerce",
  "consumer_apps",
  "enterprise_software",
  "edtech",
  "blockchain",
  "gaming",
  "media_entertainment",
  "real_estate",
  "logistics",
  "other"
];
var SEEKING_TYPES = ["funding", "cofounders", "advisors", "customers", "partners", "hiring", "mentorship"];
var INVESTMENT_TYPES = ["equity", "convertible_note", "safe", "revenue_share", "debt"];
var INQUIRY_TIMEFRAMES = ["immediate", "short_term", "medium_term", "long_term"];
var EXPERTISE_AREAS = [
  "product",
  "marketing",
  "operations",
  "finance",
  "legal",
  "people",
  "technology",
  "business_development",
  "fundraising",
  "international"
];
var DIRECTORY_SORTS = ["newest", "funding", "alphabetical", "runway"];
var INQUIRY_STATUSES = ["new", "qualifying", "converted", "rejected"];
var inList = (list) => (v) => typeof v === "string" && list.includes(v);
var isFundingStage = inList(FUNDING_STAGES);
var isBusinessStage = inList(BUSINESS_STAGES);
var isStartupSector = inList(STARTUP_SECTORS);
var isSeekingType = inList(SEEKING_TYPES);
var isInvestmentType = inList(INVESTMENT_TYPES);
var isInquiryTimeframe = inList(INQUIRY_TIMEFRAMES);
var isExpertiseArea = inList(EXPERTISE_AREAS);
var isDirectorySort = inList(DIRECTORY_SORTS);
var isInquiryStatus = inList(INQUIRY_STATUSES);

// src/transcriptSeed.ts
import { scopeToConsolidation } from "@seanhogg/builderforce-memory/working";

// src/imagePrep.ts
var DEFAULT_IMAGE_MAX_EDGE = 1568;
var DEFAULT_IMAGE_QUALITY = 0.85;
var MAX_DATA_URL_BYTES = 35e5;
var LOWER_QUALITY_STEPS = [0.7, 0.55, 0.4];
function isRasterImage(type) {
  return /^image\/(png|jpeg|jpg|gif|webp|bmp)$/i.test(type);
}
function isKeepableType(type) {
  return /^image\/(png|jpeg|jpg|webp|gif)$/i.test(type);
}
function mayHaveAlpha(type) {
  return /^image\/(png|webp)$/i.test(type);
}
function isGif(type) {
  return /^image\/gif$/i.test(type);
}
function base64Bytes(raw) {
  return Math.ceil(raw / 3) * 4;
}
function qualityLadder(first) {
  const q = typeof first === "number" && Number.isFinite(first) ? Math.min(1, Math.max(0.3, first)) : DEFAULT_IMAGE_QUALITY;
  return [q, ...LOWER_QUALITY_STEPS.filter((s) => s < q - 0.01)];
}
function maxEdgeOf(opts = {}) {
  const edge = opts.maxEdge;
  return typeof edge === "number" && Number.isFinite(edge) && edge >= 64 ? Math.round(edge) : DEFAULT_IMAGE_MAX_EDGE;
}
function decideImageEncoding(input, opts = {}) {
  if (isGif(input.type)) return { kind: "keep" };
  const withinEdge = Math.max(input.width, input.height) <= maxEdgeOf(opts);
  if (withinEdge && isKeepableType(input.type) && base64Bytes(input.size) <= MAX_DATA_URL_BYTES) return { kind: "keep" };
  const qualities = qualityLadder(opts.jpegQuality);
  return input.hasAlpha ? { kind: "encode", mime: "image/webp", qualities, matte: false } : { kind: "encode", mime: "image/jpeg", qualities, matte: true };
}
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image"));
    };
    img.src = url;
  });
}
function fileDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read image"));
    reader.readAsDataURL(file);
  });
}
function dataUrlBytes(dataUrl) {
  const comma = dataUrl.indexOf(",");
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  return Math.floor(b64.length * 3 / 4);
}
var EXT_BY_MIME = { "image/jpeg": "jpg", "image/webp": "webp", "image/png": "png" };
function dataUrlFile(dataUrl, original) {
  const comma = dataUrl.indexOf(",");
  const mime = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? "image/jpeg";
  const bin = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const base = original.replace(/\.[^./\\]+$/, "") || "image";
  return new File([bytes], `${base}.${EXT_BY_MIME[mime] ?? "img"}`, { type: mime });
}
function canvasHasAlpha(ctx, w, h) {
  try {
    const data = ctx.getImageData(0, 0, w, h).data;
    for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  } catch {
    return false;
  }
  return false;
}
async function keepOriginal(file) {
  if (base64Bytes(file.size) > MAX_DATA_URL_BYTES) return { tooLarge: true };
  return { dataUrl: await fileDataUrl(file) };
}
async function prepareImageDataUrl(file, opts = {}) {
  if (typeof document === "undefined" || !isRasterImage(file.type)) return null;
  if (isGif(file.type)) return keepOriginal(file);
  const img = await loadImage(file);
  const scale = Math.min(1, maxEdgeOf(opts) / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const hasAlpha = mayHaveAlpha(file.type) && canvasHasAlpha(ctx, w, h);
  const decision = decideImageEncoding({ type: file.type, size: file.size, width: img.width, height: img.height, hasAlpha }, opts);
  if (decision.kind === "keep") return keepOriginal(file);
  if (decision.matte) {
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
  }
  let last = "";
  for (const q of decision.qualities) {
    last = canvas.toDataURL(decision.mime, q);
    if (dataUrlBytes(last) <= MAX_DATA_URL_BYTES) return { dataUrl: last, file: dataUrlFile(last, file.name) };
  }
  return last ? { tooLarge: true, file: dataUrlFile(last, file.name) } : { tooLarge: true };
}

// src/attachmentContent.ts
var MAX_INLINE_TEXT_BYTES = 2e6;
var AttachmentRefusedError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "AttachmentRefusedError";
  }
};
function attachmentLink(a, uploadUrl) {
  return `[Attached: ${a.name}](${uploadUrl(a.key)})`;
}
async function prepareAttachment(file, persistence, imagePrep) {
  let prepared = null;
  try {
    prepared = await prepareImageDataUrl(file, imagePrep);
  } catch {
    prepared = null;
  }
  const kept = prepared?.file ?? file;
  const result = prepared?.dataUrl && persistence.keepLocal ? await persistence.keepLocal(kept) : await persistence.upload(kept);
  const attachment = { key: result.key, name: prepared?.file ? file.name : result.name, type: result.type };
  if (prepared?.dataUrl) {
    attachment.imageUrl = prepared.dataUrl;
  } else if (prepared?.tooLarge && persistence.signedUploadUrl) {
    try {
      attachment.imageUrl = await persistence.signedUploadUrl(result.key);
    } catch (e) {
      if (e instanceof AttachmentRefusedError) throw e;
    }
  }
  return attachment;
}
async function attachmentTurnContent(trimmed, attachments, persistence) {
  const images = attachments.filter((a) => a.imageUrl);
  const readable = attachments.filter((a) => !a.imageUrl);
  let inlined = { text: "", keys: /* @__PURE__ */ new Set() };
  if (readable.length > 0 && persistence.inlineAttachments) {
    try {
      const r = await persistence.inlineAttachments(readable);
      if (r && r.text) inlined = { text: r.text, keys: new Set(r.keys) };
    } catch {
      inlined = { text: "", keys: /* @__PURE__ */ new Set() };
    }
  }
  const links = readable.filter((a) => !inlined.keys.has(a.key)).map((a) => attachmentLink(a, persistence.uploadUrl)).join("\n");
  if (images.length === 0) {
    if (attachments.length === 0) return trimmed;
    if (!inlined.text) return `${trimmed}

${links}`;
    return [trimmed, links, inlined.text].filter(Boolean).join("\n\n");
  }
  return [
    { type: "text", text: [trimmed, links, inlined.text].filter(Boolean).join("\n\n") },
    ...images.map((a) => ({ type: "image_url", image_url: { url: a.imageUrl } }))
  ];
}

// src/attachmentTranscript.ts
var MODEL_TEXT_META_KEY = "modelText";
var BLOB_LINK = /\[([^\]\n]*)\]\(blob:[^)\s]*\)/g;
function withoutBlobLinks(text2) {
  return text2.replace(BLOB_LINK, "[$1]");
}
function recordedModelText(content) {
  const text2 = typeof content === "string" ? content : content.filter((p) => p.type === "text").map((p) => p.text).join("\n\n");
  return withoutBlobLinks(text2);
}
async function attachmentTurn(trimmed, displayContent, attachments, persistence) {
  if (attachments.length === 0) return { content: trimmed, meta: void 0 };
  const content = await attachmentTurnContent(trimmed, attachments, persistence);
  const modelText = recordedModelText(content);
  return {
    content,
    meta: { attachments: [...attachments], ...modelText !== displayContent ? { [MODEL_TEXT_META_KEY]: modelText } : {} }
  };
}
async function composeUserTurn(trimmed, attachments, persistence) {
  let displayContent = trimmed;
  if (attachments.length > 0) {
    const refs = attachments.map((a) => attachmentLink(a, persistence.uploadUrl)).join("\n");
    displayContent = `${trimmed}

${refs}`;
  }
  return { displayContent, turn: await attachmentTurn(trimmed, displayContent, attachments, persistence) };
}
function metaOf(m) {
  if (!m.metadata) return null;
  try {
    const parsed = JSON.parse(m.metadata);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}
function userTurnTextOf(m) {
  const recorded = metaOf(m)?.[MODEL_TEXT_META_KEY];
  return withoutBlobLinks(typeof recorded === "string" ? recorded : m.content);
}
function userTurnContentOf(m) {
  const text2 = userTurnTextOf(m);
  const attachments = metaOf(m)?.attachments;
  const images = Array.isArray(attachments) ? attachments.map((a) => a && typeof a === "object" ? a.imageUrl : void 0).filter((url) => typeof url === "string" && url.startsWith("data:")) : [];
  if (images.length === 0) return text2;
  return [{ type: "text", text: text2 }, ...images.map((url) => ({ type: "image_url", image_url: { url } }))];
}

// src/transcriptSeed.ts
function transcriptSeedOf(history) {
  const messages = [];
  const ids = [];
  if (!advisoryThreadHistoryAdmitted(history)) return { messages, ids };
  for (const m of scopeToConsolidation(history)) {
    if (isStepMessage(m) || isStoppedTurn(m) || isComposerCommandMessage(m)) continue;
    if (m.role === "assistant") {
      const content = replayTextOf(m.content);
      if (!content) continue;
      messages.push({ role: "assistant", content });
    } else if (m.role === "user") {
      messages.push({ role: "user", content: userTurnTextOf(m) });
    } else {
      messages.push({ role: m.role, content: m.content });
    }
    ids.push(m.id);
  }
  return { messages, ids };
}

// src/localChat/records.ts
var isLiveOwn = (row, deviceId) => !row.deletedAt && isOwnRecord(row, deviceId);
function scanLive(tx, type, deviceId, visit) {
  return tx.scan(type, (row) => {
    if (isLiveOwn(row, deviceId)) visit(row);
  });
}
function liveRecords(tx, type, deviceId, where) {
  return selectRecords(tx, type, (row) => isLiveOwn(row, deviceId) && (!where || where(row)));
}
var MESSAGES_BY_CHAT = defineRecordIndex("message", "brain.message.chatId", (row) => row.payload.chatId);
var MESSAGE_PARTITION = defineRecordPartition({
  index: MESSAGES_BY_CHAT,
  homeOf: (row) => row.payload.chatId,
  ordinalOf: (row) => row.payload.message.id
});
async function scanLiveMessageStubs(tx, deviceId, visit) {
  if (!tx.scanStubs) return false;
  let any = false;
  await tx.scanStubs("message", (stub) => {
    any = true;
    if (isLiveOwnStub(stub, deviceId)) return visit(stub);
    return void 0;
  });
  return any;
}
async function highestMessageId(tx, deviceId) {
  let highest = 0;
  const fromStubs = await scanLiveMessageStubs(tx, deviceId, (stub) => {
    highest = Math.max(highest, stub.ordinal ?? 0);
  });
  if (!fromStubs) await scanLive(tx, "message", deviceId, (row) => {
    highest = Math.max(highest, row.payload.message.id);
  });
  return highest;
}
function scanChatMessages(tx, deviceId, chatId, visit) {
  return scanByIndex(tx, MESSAGES_BY_CHAT, chatId, (row) => {
    if (isLiveOwn(row, deviceId)) visit(row);
  });
}
var USAGE_BY_CHAT = defineRecordIndex("usage", "brain.usage.clientChatId", (row) => row.payload.clientChatId);
var USAGE_PARTITION = defineRecordPartition({
  index: USAGE_BY_CHAT,
  homeOf: (row) => row.payload.clientChatId,
  // The row's time in ms: a reader that only needs the chats with rows before or after an instant (the fold, the
  // route report) chooses them from the stubs, loading no partition.
  ordinalOf: (row) => {
    const at = Date.parse(row.payload.at);
    return Number.isFinite(at) ? at : void 0;
  }
});
var USAGE_FOLD_ID_PREFIX = "usage-fold:";
async function scanStubsOrRows(tx, type, visitStub, visitRow) {
  let sawStubs = false;
  await tx.scanStubs?.(type, (stub) => {
    sawStubs = true;
    return visitStub(stub);
  });
  if (sawStubs) return "stubs";
  await tx.scan(type, visitRow);
  return "rows";
}
var releasePartitionsOf = (store, entityType) => {
  store.releasePartitions?.(entityType);
};
function scanChatUsage(tx, deviceId, clientChatId, visit) {
  return scanByIndex(tx, USAGE_BY_CHAT, clientChatId, (row) => {
    if (isLiveOwn(row, deviceId)) visit(row);
  });
}
async function chatMessageRecords(tx, deviceId, chatId) {
  const rows = [];
  await scanChatMessages(tx, deviceId, chatId, (row) => {
    rows.push(row);
  });
  return structuredClone(rows);
}
async function chatMessagesInOrder(tx, deviceId, chatId, limit) {
  const messages = [];
  await scanChatMessages(tx, deviceId, chatId, (row) => {
    messages.push(row.payload.message);
  });
  messages.sort((a, b) => a.seq - b.seq);
  return structuredClone(limit != null ? messages.slice(-limit) : messages);
}
async function chatsMessagesInOrder(tx, deviceId, chatIds) {
  const out = /* @__PURE__ */ new Map();
  const scans = [];
  for (const chatId of chatIds) {
    if (out.has(chatId)) continue;
    const messages = [];
    out.set(chatId, messages);
    scans.push(scanChatMessages(tx, deviceId, chatId, (row) => {
      messages.push(row.payload.message);
    }));
  }
  await Promise.all(scans);
  for (const [chatId, messages] of out) out.set(chatId, structuredClone(messages.sort((a, b) => a.seq - b.seq)));
  return out;
}
async function messageRecordById(tx, deviceId, messageId, chatId) {
  let found;
  if (chatId !== void 0) {
    await scanChatMessages(tx, deviceId, chatId, (row) => {
      if (row.payload.message.id === messageId) found = row;
    });
  }
  if (!found) {
    let stubId;
    const fromStubs = await scanLiveMessageStubs(tx, deviceId, (stub) => {
      if (stub.ordinal !== messageId) return void 0;
      stubId = stub.id;
      return SCAN_STOP;
    });
    if (fromStubs) {
      const row = stubId !== void 0 ? await tx.get("message", stubId) : void 0;
      return row && isLiveOwn(row, deviceId) ? row : void 0;
    }
    await tx.scan("message", (row) => {
      if (row.payload.message.id !== messageId || !isLiveOwn(row, deviceId)) return void 0;
      found = row;
      return SCAN_STOP;
    });
  }
  return found ? structuredClone(found) : void 0;
}
async function chatRecordById(tx, deviceId, id) {
  return (await liveRecords(tx, "chat", deviceId, (row) => row.payload.chat.id === id))[0];
}

// src/localChat/chatIdentity.ts
var IMPORT_BIND_WAIT_MS = 5e3;
async function boundServerId(tx, clientId, destination) {
  if (!destination || destination.kind !== "bound") return void 0;
  const mapping = await tx.mapping("chat", clientId, destination);
  return (mapping ? parseSyncId(mapping.syncId ?? mapping.serverId) : null) ?? void 0;
}
function createLocalChatIdentity(options) {
  const { store, deviceId, port } = options;
  const now = options.now ?? (() => /* @__PURE__ */ new Date());
  const windowHolder = `window:${crypto.randomUUID()}`;
  const inFlight = /* @__PURE__ */ new Map();
  const read = (localId) => store.read(async (tx) => {
    const chat = await chatRecordById(tx, deviceId, localId);
    return chat ? { chat, serverId: await boundServerId(tx, chat.id, port.destination()) } : void 0;
  });
  const mapIn = async (tx, clientId, destination, serverId) => {
    const syncId = parseSyncId(serverId);
    if (syncId == null) return;
    if (await tx.mapping("chat", clientId, destination)) return;
    await tx.putMapping({ destination, entityType: "chat", clientEntityId: clientId, syncId, serverId: syncIdText(syncId), serverVersion: BOUND_ONLY_VERSION });
    let queued = false;
    await tx.scanPending((event) => {
      if (event.entityType === "chat" && event.clientEntityId === clientId && event.operation === "import") {
        queued = true;
        return SCAN_STOP;
      }
    });
    const record = queued ? (await liveRecords(tx, "chat", deviceId, (row) => row.id === clientId))[0] : void 0;
    if (record) await queueImport(tx, record);
  };
  const awaitImportBinding = (localId) => new Promise((resolve, reject) => {
    let settled2 = false;
    const settle = (done) => {
      if (settled2) return;
      settled2 = true;
      clearTimeout(timer);
      unsubscribe();
      done();
    };
    const check = () => {
      read(localId).then((found) => {
        if (!found) settle(() => resolve(void 0));
        else if (found.serverId !== void 0) settle(() => resolve(found.serverId));
      }, (error) => settle(() => reject(error)));
    };
    const timer = setTimeout(() => settle(() => resolve(void 0)), IMPORT_BIND_WAIT_MS);
    const unsubscribe = store.subscribe(check);
    check();
  });
  const bindThroughLease = async (localId, clientId, destination, serverChat, adopting = false) => {
    const claim = await store.transact(async (tx) => {
      const bound = await boundServerId(tx, clientId, destination);
      if (bound !== void 0) return { bound };
      const at = now();
      const holder = adopting && await liveChatBindHolder(tx, clientId, at) === BIND_PENDING_HOLDER ? BIND_PENDING_HOLDER : windowHolder;
      return { holder, claimed: await claimChatBind(tx, clientId, at, holder) };
    });
    if ("bound" in claim) return claim.bound;
    if (!claim.claimed) return awaitImportBinding(localId);
    let serverId = null;
    try {
      serverId = await serverChat();
    } finally {
      await store.transact(async (tx) => {
        if (serverId != null) await mapIn(tx, clientId, destination, serverId);
        await releaseChatBind(tx, clientId, claim.holder);
      });
    }
    if (serverId == null) return void 0;
    return (await read(localId))?.serverId;
  };
  const bindOnce = async (localId) => {
    const found = await read(localId);
    if (!found) return void 0;
    if (found.serverId !== void 0) return found.serverId;
    const destination = port.destination();
    if (!destination || destination.kind !== "bound" || !port.allowed()) return void 0;
    const { chat } = found.chat.payload;
    return bindThroughLease(
      localId,
      found.chat.id,
      destination,
      () => port.createServerChat({ title: chat.title, projectId: chat.projectId ?? null })
    );
  };
  return {
    serverIdFor: async (localId) => (await read(localId))?.serverId,
    clientIdFor: async (localId) => (await read(localId))?.chat.id,
    localIdFor: (serverId, scope) => store.read(async (tx) => {
      if (scope !== void 0) {
        const syncId = parseSyncId(serverId);
        if (syncId === null) return void 0;
        const mapping = await tx.mappingByServerId("chat", syncId, scope);
        if (!mapping || parseSyncId(mapping.syncId) !== syncId) return void 0;
        const chat = (await liveRecords(tx, "chat", deviceId, (row) => row.id === mapping.clientEntityId))[0];
        return chat?.payload.chat.id;
      }
      const destination = port.destination();
      const chats = [];
      await scanLive(tx, "chat", deviceId, (row) => {
        chats.push({ clientId: row.id, localId: row.payload.chat.id });
      });
      for (const chat of chats) {
        if (await boundServerId(tx, chat.clientId, destination) === serverId) return chat.localId;
      }
      return void 0;
    }),
    bind(localId) {
      const running = inFlight.get(localId);
      if (running) return running;
      const next = bindOnce(localId).finally(() => inFlight.delete(localId));
      inFlight.set(localId, next);
      return next;
    },
    async adopt(localId, serverId) {
      const destination = port.destination();
      const found = await read(localId);
      const releaseHeld = async () => {
        if (found) await store.transact((tx) => releaseChatBind(tx, found.chat.id, [BIND_PENDING_HOLDER, windowHolder]));
      };
      if (!found || !destination || destination.kind !== "bound") {
        await releaseHeld();
        return false;
      }
      const adopted = await bindThroughLease(localId, found.chat.id, destination, async () => serverId, true) === serverId;
      if (!adopted) await releaseHeld();
      return adopted;
    }
  };
}

// src/localChat/callCost.ts
var n = (v) => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
function offDeviceRouteOf(model) {
  if (hostedDirectRef(model) !== void 0) return "byo-direct";
  return directCatalogId(model) !== void 0 ? "byo-direct" : "gateway";
}
function routeOfModel(model) {
  return runsOnDevice(model) ? "local" : offDeviceRouteOf(model);
}
function isOwnKeySpend(route) {
  return route === "byo-direct";
}
function callCostOrUnknown(model, tokens, book = snapshotPriceBook(), route) {
  if (!model) return void 0;
  const via = route ?? routeOfModel(model);
  if (via === "local") return 0;
  const prompt = n(tokens.prompt);
  const completion = n(tokens.completion);
  const price = priceForUsage(book, pricedId(model), { promptTokens: prompt });
  if (!price) return void 0;
  return computeCostMillicents({ prompt: price.input, completion: price.output }, {
    promptTokens: prompt,
    completionTokens: completion,
    totalTokens: prompt + completion,
    cacheReadTokens: Math.min(n(tokens.cacheRead), prompt),
    cacheCreationTokens: Math.min(n(tokens.cacheCreation), prompt)
  });
}

// src/localChat/paidRoute.ts
var DEFAULT_PAID_ROUTE = `anthropic/claude-sonnet-${ANTHROPIC_RELEASES.sonnet[0]}`;
var ledgerCount = (n2) => typeof n2 === "number" && Number.isFinite(n2) && n2 > 0 ? Math.round(n2) : 0;
function paidRouteOf(rows, book, promptTokens) {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i];
    if (row.route === "local") continue;
    const price = priceForUsage(book, row.model, { promptTokens });
    if (price) return { prompt: price.input, completion: price.output };
  }
  const fallback = priceForUsage(book, DEFAULT_PAID_ROUTE, { promptTokens });
  return fallback ? { prompt: fallback.input, completion: fallback.output } : void 0;
}
async function usageRowsOf(tx, deviceId, clientChatId) {
  const rows = [];
  await scanChatUsage(tx, deviceId, clientChatId, (row) => {
    rows.push(row.payload);
  });
  return structuredClone(rows).sort((a, b) => a.at.localeCompare(b.at));
}

// src/localChat/gateLedger.ts
function syncsToPlatform(row) {
  return row.route !== "gateway" && row.savingsSource !== "deterministic";
}
async function recordAvoidedCall(ctx, input) {
  const savedPrompt = ledgerCount(input.promptTokens);
  const savedCompletion = ledgerCount(input.completionTokens);
  if (savedPrompt + savedCompletion === 0) return;
  await ctx.store.transact(async (tx) => {
    const chat = await chatRecordById(tx, ctx.deviceId, input.chatId);
    if (!chat) return;
    const id = ctx.newId();
    const at = ctx.now().toISOString();
    const named = input.model ? priceForUsage(ctx.book(), input.model, { promptTokens: savedPrompt }) : void 0;
    const pricing = named ? { prompt: named.input, completion: named.output } : paidRouteOf(await usageRowsOf(tx, ctx.deviceId, chat.id), ctx.book(), savedPrompt);
    await tx.put(newLocalRecord({
      id,
      entityType: "usage",
      payload: {
        clientEventId: id,
        clientChatId: chat.id,
        runKey: input.runKey,
        model: input.model ?? "auto",
        route: "local",
        ...input.runId ? { runId: input.runId } : {},
        promptTokens: 0,
        completionTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        savingsSource: "deterministic",
        answeredBy: input.actionId,
        savedPrompt,
        savedCompletion,
        savedCostMc: computeCostMillicents(pricing, { promptTokens: savedPrompt, completionTokens: savedCompletion, totalTokens: savedPrompt + savedCompletion }),
        at
      },
      deviceId: ctx.deviceId,
      destination: chat.destination,
      occurredAt: at
    }));
  });
}
async function recordRunOutcome(ctx, input) {
  if (!input.runId) return;
  await ctx.store.transact(async (tx) => {
    const chat = await chatRecordById(tx, ctx.deviceId, input.chatId);
    if (!chat) return;
    const at = ctx.now().toISOString();
    const prior = (await tx.get("run-outcome", input.runId))?.payload;
    const outcome = input.outcome ?? prior?.outcome;
    const gateAccepted = input.gateAccepted ?? prior?.gateAccepted;
    await tx.put(newLocalRecord({
      id: input.runId,
      entityType: "run-outcome",
      payload: { runId: input.runId, clientChatId: chat.id, ...outcome ? { outcome } : {}, ...gateAccepted !== void 0 ? { gateAccepted } : {}, at },
      deviceId: ctx.deviceId,
      destination: chat.destination,
      occurredAt: at
    }));
  });
}

// src/localChat/usageLedger.ts
function usageCountsOf(row) {
  if (row.fold) return { calls: row.fold.calls, cacheCalls: row.fold.cacheCalls, rows: row.fold.rows };
  return { calls: row.savingsSource === "deterministic" ? 0 : 1, cacheCalls: row.cacheReadTokens > 0 ? 1 : 0, rows: 1 };
}
function servedModel(result, requested) {
  return servedIdentity(result, requested).name;
}
function usageRouteOf(result, requested) {
  if (servedIdentity(result).onDevice) return "local";
  return offDeviceRouteOf(servedModel(result, requested) ?? "");
}
function runAttribution(input) {
  return {
    ...input.role ? { role: input.role } : {},
    ...input.pipelineRoute === "full" || input.pipelineRoute === "quick" ? { pipelineRoute: input.pipelineRoute } : {},
    ...input.policy === "role" || input.policy === "tip" ? { policy: input.policy } : {},
    ...input.gateRoute === "prefetch" || input.gateRoute === "llm" ? { gateRoute: input.gateRoute } : {},
    ...typeof input.routeScore === "number" && Number.isFinite(input.routeScore) ? { routeScore: input.routeScore } : {},
    ...input.runId ? { runId: input.runId } : {}
  };
}
function createRunUsageLedger(options) {
  const ctx = {
    store: options.store,
    deviceId: options.deviceId,
    book: options.book ?? snapshotPriceBook,
    now: options.now ?? (() => /* @__PURE__ */ new Date()),
    newId: options.newId ?? (() => crypto.randomUUID())
  };
  return {
    async record(input) {
      const promptTokens = ledgerCount(input.usage?.prompt);
      const completionTokens = ledgerCount(input.usage?.completion);
      if (promptTokens + completionTokens === 0) return;
      await ctx.store.transact(async (tx) => {
        const chat = await chatRecordById(tx, ctx.deviceId, input.chatId);
        if (!chat) return;
        const id = ctx.newId();
        const at = ctx.now().toISOString();
        let value = {
          clientEventId: id,
          clientChatId: chat.id,
          runKey: input.runKey,
          model: input.model,
          route: input.route,
          ...input.mode ? { mode: input.mode } : {},
          ...runAttribution(input),
          promptTokens,
          completionTokens,
          cacheReadTokens: Math.min(ledgerCount(input.usage?.cacheRead), promptTokens),
          cacheCreationTokens: Math.min(ledgerCount(input.usage?.cacheCreation), promptTokens),
          at
        };
        if (input.route === "local") {
          const pricing = paidRouteOf(await usageRowsOf(tx, ctx.deviceId, chat.id), ctx.book(), promptTokens);
          value = {
            ...value,
            savingsSource: "local_model",
            savedPrompt: promptTokens,
            savedCompletion: completionTokens,
            savedCostMc: computeCostMillicents(pricing, { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens })
          };
        }
        const record = newLocalRecord({
          id,
          entityType: "usage",
          payload: value,
          deviceId: ctx.deviceId,
          destination: chat.destination,
          occurredAt: at
        });
        await tx.put(record);
        if (syncsToPlatform(value)) {
          await journalWrite(tx, record, "create", { key: `usage:${id}`, dependsOn: [`chat:${chat.id}`], chatClientId: chat.id });
        }
      });
    },
    recordAvoided: (input) => recordAvoidedCall(ctx, input),
    recordOutcome: (input) => recordRunOutcome(ctx, input)
  };
}
function withRunUsage(stream, ledger, context, onError = () => void 0) {
  return async (opts, handlers) => {
    const result = await stream(opts, handlers);
    const runId = opts.metadata?.runId ?? opts.metadata?.guestTurnId;
    void ledger.record({
      chatId: context.chatId,
      runKey: context.runKey,
      model: servedModel(result, opts.model) ?? "auto",
      route: usageRouteOf(result, opts.model),
      usage: result.usage,
      ...context.mode ? { mode: context.mode } : {},
      ...opts.role ? { role: opts.role } : {},
      ...opts.metadata?.pipelineRoute ? { pipelineRoute: opts.metadata.pipelineRoute } : {},
      ...opts.metadata?.routeScore !== void 0 ? { routeScore: opts.metadata.routeScore } : {},
      ...opts.metadata?.gateRoute ? { gateRoute: opts.metadata.gateRoute } : {},
      ...runId ? { runId } : {}
    }).catch(onError);
    return result;
  };
}

// src/localChat/ledgerSpend.ts
function sliceOf(row, book) {
  const total = row.promptTokens + row.completionTokens;
  const local = row.savingsSource === "local_model";
  const avoided = row.savingsSource === "deterministic";
  const ownKey = isOwnKeySpend(row.route);
  const counts2 = usageCountsOf(row);
  const cost = callCostOrUnknown(row.model, {
    prompt: row.promptTokens,
    completion: row.completionTokens,
    cacheRead: row.cacheReadTokens,
    cacheCreation: row.cacheCreationTokens
  }, book, row.route);
  const unpriced = !(local || avoided) && cost === void 0;
  const costMc = row.foldFigures ? row.foldFigures.costMc : local || avoided || ownKey ? 0 : cost ?? 0;
  return {
    // The model is the id the call is PRICED under (a hosted runtime's registry alias), for the fold's valuation.
    model: pricedId(row.model),
    unpriced,
    byo: ownKey,
    savingsSource: row.savingsSource ?? null,
    // Both are estimates: a local call's counterfactual, an avoided call's median turn.
    savingsEstimated: local || avoided,
    prompt: row.promptTokens,
    completion: row.completionTokens,
    cacheRead: row.cacheReadTokens,
    cacheCreation: row.cacheCreationTokens,
    total,
    costMc,
    // A daily aggregate (`usageFold.ts`) stands for several calls: its counts are carried, never re-derived.
    calls: counts2.calls,
    cacheCalls: counts2.cacheCalls,
    savedPrompt: row.savedPrompt ?? 0,
    savedCompletion: row.savedCompletion ?? 0,
    recallPrompt: row.recallPrompt ?? 0,
    savedCostMc: row.savedCostMc ?? 0,
    trimCalls: 0,
    recallCalls: 0,
    rows: counts2.rows,
    ...row.foldFigures ? { value: row.foldFigures.value } : {}
  };
}
function rowFigures(row, book) {
  const slice = sliceOf(row, book);
  return { costMc: slice.costMc, value: valueOfSlice(slice, book) };
}
function ledgerSpend(rows, opts) {
  const book = opts.book ?? snapshotPriceBook();
  const kept = opts.excludeGateway ? rows.filter((row) => row.route !== "gateway" && !opts.imported?.has(row.clientEventId)) : rows;
  if (kept.length === 0) return null;
  const summary = foldSpendSavings(kept.map((row) => sliceOf(row, book)), book);
  return kept.some((row) => row.route === "gateway") ? { ...summary, spend: { ...summary.spend, estimated: true } } : summary;
}
async function importedUsageIds(tx, rows, destination) {
  const ids = /* @__PURE__ */ new Set();
  for (const row of rows) {
    if (row.route === "gateway") continue;
    if (row.fold ? row.fold.imported && row.foldFigures?.destinationKey === destinationKey(destination) : isImported(await tx.mapping("usage", row.clientEventId, destination))) ids.add(row.clientEventId);
  }
  return ids;
}
async function usageRowsByChat(tx, deviceId, clientIds) {
  const byChat2 = /* @__PURE__ */ new Map();
  const keep2 = (row) => {
    const list = byChat2.get(row.payload.clientChatId) ?? [];
    list.push(structuredClone(row.payload));
    byChat2.set(row.payload.clientChatId, list);
  };
  if (clientIds) {
    for (const clientId of clientIds) await scanChatUsage(tx, deviceId, clientId, keep2);
  } else {
    await scanLive(tx, "usage", deviceId, keep2);
  }
  for (const list of byChat2.values()) list.sort((a, b) => a.at.localeCompare(b.at));
  return byChat2;
}

// src/localFirstPersistence.ts
function reportServerSpendFailure(error) {
  console.warn(`BuilderForce chat spend: server spend read failed (${errorMessage(error)})`);
}
var chatValue = (record) => record.payload.chat;
var MESSAGE_ID_CHECK_LIMIT = 64;
function createLocalBrainPersistence(options) {
  const destination = options.destination ?? UNBOUND_DESTINATION;
  const now = options.now ?? (() => /* @__PURE__ */ new Date());
  const newId = options.newId ?? (() => crypto.randomUUID());
  const blobs = /* @__PURE__ */ new Map();
  const chatMessages = (chatId) => options.store.read((tx) => chatMessagesInOrder(tx, options.deviceId, chatId));
  const chatFor = async (tx, id) => {
    const chat = await chatRecordById(tx, options.deviceId, id);
    if (!chat) throw new Error(`No such local chat: ${id}`);
    return chat;
  };
  const nextId = async (tx) => {
    let highest = 0;
    await scanLive(tx, "chat", options.deviceId, (row) => {
      highest = Math.max(highest, row.payload.chat.id);
    });
    return Math.max(highest, await highestMessageId(tx, options.deviceId)) + 1;
  };
  const touchesChatMessages = (chatId, change) => {
    const ids = change.records.get("message");
    if (!ids || ids.size === 0) return Promise.resolve(false);
    if (ids.size > MESSAGE_ID_CHECK_LIMIT) return Promise.resolve(true);
    return options.store.read(async (tx) => {
      for (const id of ids) {
        const stub = await tx.stub?.("message", id);
        if (stub) {
          if (stub.home === chatId) return true;
          continue;
        }
        const row = await tx.get("message", id);
        if (!row || row.payload.chatId === chatId) return true;
      }
      return false;
    });
  };
  const projectionInputs = async (tx, rows) => {
    const account = options.accountDestination?.();
    const usage = await usageRowsByChat(tx, options.deviceId, new Set(rows.map((record) => record.id)));
    return Promise.all(rows.map(async (record) => {
      const serverId = await boundServerId(tx, record.id, account);
      const chatUsage = usage.get(record.id) ?? [];
      return {
        record,
        serverId,
        usage: chatUsage,
        imported: serverId !== void 0 && account ? await importedUsageIds(tx, chatUsage, account) : /* @__PURE__ */ new Set()
      };
    }));
  };
  const project = async (inputs) => {
    const bound = inputs.flatMap((input) => input.serverId !== void 0 ? [input.serverId] : []);
    let server = null;
    if (bound.length > 0 && options.serverSpend) {
      server = options.serverSpendSync?.() ?? null;
      if (!server) void options.serverSpend(bound).catch(reportServerSpendFailure);
    }
    return inputs.map(({ record, serverId, usage, imported }) => {
      const chat = chatValue(record);
      const fromServer = serverId !== void 0 ? server?.get(serverId) ?? null : null;
      const local = ledgerSpend(usage, {
        excludeGateway: fromServer !== null,
        imported,
        ...options.priceBook ? { book: options.priceBook() } : {}
      });
      const spend = fromServer && local ? combineSpendSavings(fromServer, local) : fromServer ?? local;
      return {
        ...chat,
        clientId: record.id,
        ...serverId !== void 0 ? { serverId } : {},
        ...spend ? { spend } : {}
      };
    });
  };
  const listPage = async (archived, params) => {
    const inputs = await options.store.read(async (tx) => {
      const all = [];
      await scanLive(tx, "chat", options.deviceId, (row) => {
        if (archived ? row.payload.chat.isArchived !== true : row.payload.chat.isArchived) return;
        if (params?.projectId != null && String(row.payload.chat.projectId) !== params.projectId) return;
        all.push(row);
      });
      all.sort((a, b) => b.payload.chat.updatedAt.localeCompare(a.payload.chat.updatedAt) || b.payload.chat.id - a.payload.chat.id);
      const offset = params?.offset ?? 0;
      const page = params?.limit != null ? all.slice(offset, offset + params.limit) : all.slice(offset);
      return projectionInputs(tx, structuredClone(page));
    });
    return project(inputs);
  };
  return {
    listChats: (params) => listPage(false, params),
    /**
     * The archived chats `listChats` hides — same projection, the rows where
     * `isArchived` is set, most recently updated first. The archive surface reads
     * through this; the live list never widens to include them.
     */
    listArchivedChats: (params) => listPage(true, params),
    async getChat(id) {
      const inputs = await options.store.read(async (tx) => projectionInputs(tx, [await chatFor(tx, id)]));
      return (await project(inputs))[0];
    },
    async createChat(body) {
      return options.store.transact(async (tx) => {
        const [id, clientId] = [await nextId(tx), newId()];
        const stamp = now().toISOString();
        const chat = {
          id,
          title: body.title ?? "New chat",
          projectId: body.projectId ?? null,
          origin: "local",
          capability: body.capability ?? null,
          mode: body.mode ?? null,
          originalRequest: body.originalRequest ?? null,
          createdAt: stamp,
          updatedAt: stamp
        };
        const record = newLocalRecord({
          id: clientId,
          entityType: "chat",
          payload: { clientId, chat },
          deviceId: options.deviceId,
          destination,
          occurredAt: stamp
        });
        await tx.put(record);
        await journalWrite(tx, record, "create", { key: `chat:${clientId}` });
        if (body.bindPending) await claimChatBind(tx, clientId, now(), BIND_PENDING_HOLDER);
        return chat;
      });
    },
    async updateChat(id, body) {
      return options.store.transact(async (tx) => {
        const current = await chatFor(tx, id);
        const chat = { ...current.payload.chat, ...body, updatedAt: now().toISOString() };
        const next = {
          ...current,
          version: current.version + 1,
          baseVersion: current.version,
          updatedAt: chat.updatedAt,
          payload: { ...current.payload, chat }
        };
        await tx.put(next, current.version);
        await journalWrite(tx, next, "update", { key: `chat:${current.id}:v${next.version}` });
        return chat;
      });
    },
    async deleteChat(id) {
      return options.store.transact(async (tx) => {
        const chat = await chatFor(tx, id);
        const stamp = now().toISOString();
        const deleted = { ...chat, version: chat.version + 1, baseVersion: chat.version, deletedAt: stamp, updatedAt: stamp };
        const chatDeleteKey = `chat:${chat.id}:delete:v${deleted.version}`;
        await tx.put(deleted, chat.version);
        await journalWrite(tx, deleted, "delete", { key: chatDeleteKey });
        await releaseChatBind(tx, chat.id, BIND_PENDING_HOLDER);
        const rows = await chatMessageRecords(tx, options.deviceId, id);
        for (const row of rows) {
          const tombstone = { ...row, version: row.version + 1, baseVersion: row.version, deletedAt: stamp, updatedAt: stamp };
          await tx.put(tombstone, row.version);
          await journalWrite(tx, tombstone, "delete", {
            key: `message:${row.id}:delete:v${tombstone.version}`,
            dependsOn: [chatDeleteKey],
            chatClientId: chat.id
          });
        }
        return {};
      });
    },
    /**
     * Archive, not destroy. Unlike `deleteChat` this does NOT tombstone the row
     * (which would lose the conversation's summary): it marks the chat archived
     * and keeps it, mirroring the server's `isArchived` flag. `listChats` hides
     * archived rows, so the chat leaves the list without being deleted.
     */
    async archiveChat(id) {
      return options.store.transact(async (tx) => {
        const current = await chatFor(tx, id);
        const stamp = now().toISOString();
        const chat = { ...current.payload.chat, isArchived: true, updatedAt: stamp };
        const next = {
          ...current,
          version: current.version + 1,
          baseVersion: current.version,
          updatedAt: stamp,
          payload: { ...current.payload, chat }
        };
        await tx.put(next, current.version);
        await journalWrite(tx, next, "update", { key: `chat:${current.id}:archive:v${next.version}` });
        return { archived: true };
      });
    },
    async summarizeChat(chatId) {
      if (!options.summarize) return { error: options.summarizeUnavailable };
      const seed = transcriptSeedOf(await chatMessages(chatId)).messages;
      if (seed.length < 2) return { summary: "" };
      const summary = await summarizeTranscript(options.summarize, seed);
      return summary ? { summary } : { error: options.summarizeFailed ?? options.summarizeUnavailable };
    },
    ...options.bindChat ? { bindChat: options.bindChat } : {},
    // A string run key (a canvas session) names no local chat: it has no rows here.
    getMessages: (key, limit) => {
      const chatId = numericChatId(key);
      return chatId === void 0 ? Promise.resolve([]) : options.store.read((tx) => chatMessagesInOrder(tx, options.deviceId, chatId, limit));
    },
    /** Several chats' messages in ONE store read (one journal refresh), each through the chat index. */
    getMessagesForChats: (chatIds) => options.store.read((tx) => chatsMessagesInOrder(tx, options.deviceId, chatIds)),
    // Only a commit that touched THIS chat's message rows (or whose change is unknown) is
    // worth a reload: a step row in another chat, a usage row, a sync receipt is not.
    subscribeMessages: (key, onChanged) => {
      const chatId = numericChatId(key);
      if (chatId === void 0) return () => {
      };
      return options.store.subscribe((change) => {
        if (!change) {
          onChanged();
          return;
        }
        void touchesChatMessages(chatId, change).then((touched) => {
          if (touched) onChanged();
        }).catch(() => onChanged());
      });
    },
    async sendMessages(key, input) {
      const chatId = numericChatId(key);
      if (chatId === void 0) throw new Error(`No such local chat: ${key}`);
      return options.store.transact(async (tx) => {
        const chat = await chatFor(tx, chatId);
        const firstId = await nextId(tx);
        const stamp = now().toISOString();
        const known = /* @__PURE__ */ new Map();
        let existing = 0;
        await scanChatMessages(tx, options.deviceId, chatId, (row) => {
          existing += 1;
          const prior = known.get(row.payload.eventKey);
          if (!prior || row.payload.message.seq >= prior.seq) known.set(row.payload.eventKey, row.payload.message);
        });
        const results = [];
        const added = [];
        const keys = [];
        for (const slot of slotKeyedRows(input, (key2) => known.get(key2))) {
          if (slot.kind === "known") {
            results.push(structuredClone(slot.prior));
            continue;
          }
          if (slot.kind === "repeat") {
            results.push(results[slot.of]);
            continue;
          }
          const message = slot.row;
          const row = {
            id: firstId + added.length,
            role: message.role,
            content: message.content,
            metadata: message.metadata ?? null,
            seq: existing + added.length + 1,
            createdAt: stamp
          };
          results.push(row);
          added.push(row);
          keys.push(slot.key ?? `message:${newId()}`);
        }
        for (const [index, message] of added.entries()) {
          const eventKey = keys[index];
          const clientId = newId();
          const record = newLocalRecord({
            id: clientId,
            entityType: "message",
            payload: { clientId, chatId, chatClientId: chat.id, eventKey, message },
            deviceId: options.deviceId,
            destination: chat.destination,
            occurredAt: stamp
          });
          await tx.put(record);
          await journalWrite(tx, record, "create", { key: eventKey, dependsOn: [`chat:${chat.id}`], chatClientId: chat.id });
        }
        if (added.length > 0) {
          const nextChat = { ...chat, version: chat.version + 1, updatedAt: stamp, payload: { ...chat.payload, chat: { ...chat.payload.chat, updatedAt: stamp } } };
          await tx.put(nextChat, chat.version);
        }
        return results;
      });
    },
    async setMessageFeedback(messageId, feedback, context) {
      return options.store.transact(async (tx) => {
        const row = await messageRecordById(tx, options.deviceId, messageId, typeof context?.chatId === "number" ? context.chatId : void 0);
        if (!row) return {};
        const metadata = JSON.parse(row.payload.message.metadata ?? "{}");
        metadata.feedback = feedback;
        if (context?.toolName) metadata.feedbackTool = context.toolName;
        const next = {
          ...row,
          version: row.version + 1,
          baseVersion: row.version,
          updatedAt: now().toISOString(),
          payload: { ...row.payload, message: { ...row.payload.message, metadata: JSON.stringify(metadata) } }
        };
        await tx.put(next, row.version);
        await journalWrite(tx, next, "update", { key: `message:${row.id}:feedback:v${next.version}`, chatClientId: row.payload.chatClientId });
        return {};
      });
    },
    async upload(file) {
      const key = newId();
      const url = options.createObjectURL?.(file);
      if (url) blobs.set(key, url);
      await options.store.transact(async (tx) => {
        const record = newLocalRecord({
          id: key,
          entityType: "attachment-manifest",
          payload: { key, name: file.name, type: file.type, size: file.size },
          deviceId: options.deviceId,
          destination
        });
        await tx.put(record);
        await journalWrite(tx, record, "create", { key: `attachment:${key}` });
      });
      return { key, name: file.name, type: file.type };
    },
    uploadUrl: (key) => blobs.get(key) ?? ""
  };
}

// src/localChat/routeLedger.ts
async function usageRowsSince(store, deviceId, since) {
  const from = since.toISOString();
  const sinceMs = since.getTime();
  try {
    return await store.read(async (tx) => {
      const chats = /* @__PURE__ */ new Set();
      const rows = [];
      const path = await scanStubsOrRows(
        tx,
        "usage",
        (stub) => {
          if (isLiveOwnStub(stub, deviceId) && (stub.ordinal === void 0 || stub.ordinal >= sinceMs)) chats.add(String(stub.home));
        },
        (row) => {
          if (isOwnRecord(row, deviceId) && !row.deletedAt && row.payload.at >= from) rows.push(structuredClone(row.payload));
        }
      );
      if (path === "stubs") {
        for (const chatId of chats) {
          await scanChatUsage(tx, deviceId, chatId, (row) => {
            if (row.payload.at >= from) rows.push(structuredClone(row.payload));
          });
        }
      }
      return rows.sort((a, b) => a.at.localeCompare(b.at));
    });
  } finally {
    releasePartitionsOf(store, "usage");
  }
}
async function runOutcomesSince(store, deviceId, since) {
  const from = since.toISOString();
  return store.transact(async (tx) => {
    const out = /* @__PURE__ */ new Map();
    await scanLive(tx, "run-outcome", deviceId, (row) => {
      if (row.payload.at >= from && row.payload.outcome) out.set(row.payload.runId, row.payload.outcome);
    });
    return out;
  });
}
function routeRunRecords(rows, book, outcomes) {
  const runs = /* @__PURE__ */ new Map();
  for (const row of rows) {
    if (row.pipelineRoute !== "full" && row.pipelineRoute !== "quick") continue;
    const key = row.runId ?? `${row.clientChatId}:${row.runKey}`;
    const costMc = callCostOrUnknown(row.model, {
      prompt: row.promptTokens,
      completion: row.completionTokens,
      cacheRead: row.cacheReadTokens,
      cacheCreation: row.cacheCreationTokens
    }, book, row.route) ?? null;
    const seen = runs.get(key);
    if (seen) {
      seen.costMc = seen.costMc === null || costMc === null ? null : seen.costMc + costMc;
      if (row.at < seen.startedAt) seen.startedAt = row.at;
      continue;
    }
    const outcome = row.runId ? outcomes?.get(row.runId) : void 0;
    runs.set(key, {
      route: row.pipelineRoute,
      score: typeof row.routeScore === "number" ? row.routeScore : null,
      costMc,
      conversation: row.clientChatId,
      startedAt: row.at,
      ...outcome ? { failed: outcome === "failed" } : {}
    });
  }
  return [...runs.values()].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}
async function gateAcceptedSince(store, deviceId, since) {
  const from = since.toISOString();
  return store.transact(async (tx) => {
    const out = /* @__PURE__ */ new Map();
    await scanLive(tx, "run-outcome", deviceId, (row) => {
      if (row.payload.at >= from && typeof row.payload.gateAccepted === "boolean") out.set(row.payload.runId, row.payload.gateAccepted);
    });
    return out;
  });
}
var RANK = { answer: 2, prefetch: 1, llm: 0 };
function summarizeGateRuns(rows, accepted = /* @__PURE__ */ new Map()) {
  const runs = /* @__PURE__ */ new Map();
  let savedCostMc = 0;
  for (const row of rows) {
    const answered2 = row.savingsSource === "deterministic";
    const route = answered2 ? "answer" : row.gateRoute;
    if (!route) continue;
    if (answered2) savedCostMc += row.savedCostMc ?? 0;
    const key = row.runId ?? `${row.clientChatId}:${row.runKey}`;
    const seen = runs.get(key);
    if (seen && RANK[seen.route] >= RANK[route]) continue;
    runs.set(key, { route, ...row.runId ? { runId: row.runId } : {}, ...answered2 && row.answeredBy ? { actionId: row.answeredBy } : {} });
  }
  const stats = () => ({ runs: 0, judged: 0, accepted: 0 });
  const report = { runs: runs.size, answer: stats(), prefetch: stats(), llm: { runs: 0 }, answeredBy: [], savedCostMc };
  const byAction = /* @__PURE__ */ new Map();
  for (const run of runs.values()) {
    if (run.route === "llm") {
      report.llm.runs += 1;
      continue;
    }
    const s = report[run.route];
    s.runs += 1;
    const verdict = run.runId ? accepted.get(run.runId) : void 0;
    if (verdict !== void 0) {
      s.judged += 1;
      if (verdict) s.accepted += 1;
    }
    if (run.actionId) byAction.set(run.actionId, (byAction.get(run.actionId) ?? 0) + 1);
  }
  report.answeredBy = [...byAction].map(([actionId, n2]) => ({ actionId, runs: n2 })).sort((a, b) => b.runs - a.runs || a.actionId.localeCompare(b.actionId));
  return report;
}

// ../packages/prefetch/src/registry.ts
var NEEDS_LLM = "needs-llm";
function offeredActions(registry2, ports) {
  return registry2.filter((a) => a.surfaces.includes(ports.surface) && (!a.requires || !!ports.tools?.has(a.requires.tool)));
}

// ../packages/prefetch/src/calibrate.ts
import { logisticProbability, onlineLogisticStep } from "@seanhogg/builderforce-memory/stats";

// ../packages/prefetch/src/lexical.ts
var STOP = /* @__PURE__ */ new Set([
  "a",
  "an",
  "the",
  "is",
  "are",
  "was",
  "be",
  "to",
  "of",
  "in",
  "on",
  "for",
  "and",
  "or",
  "it",
  "its",
  "this",
  "that",
  "these",
  "those",
  "me",
  "my",
  "we",
  "our",
  "you",
  "your",
  "i",
  "can",
  "could",
  "would",
  "should",
  "please",
  "do",
  "does",
  "with",
  "at",
  "by",
  "from",
  "as",
  "so",
  "just",
  "some",
  "any",
  "there",
  "here",
  "what",
  "how",
  "hey",
  "ok"
]);
var LEXICAL_FEATURES = 3;
function tokenize(text2) {
  const words2 = (text2 ?? "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/);
  const out = [];
  for (const raw of words2) {
    if (raw.length < 2 || STOP.has(raw)) continue;
    const word = raw.length > 3 && raw.endsWith("s") && !raw.endsWith("ss") ? raw.slice(0, -1) : raw;
    if (!out.includes(word)) out.push(word);
  }
  return out;
}
function similarity(a, b) {
  if (a.length === 0 || b.length === 0) return 0;
  const set = new Set(b);
  let shared = 0;
  for (const t of a) if (set.has(t)) shared += 1;
  return shared / Math.sqrt(a.length * b.length);
}
function lexicalFeatures(request, examples) {
  if (request.length === 0 || examples.length === 0) return [0, 0, 0];
  const sims = examples.map((ex) => similarity(request, ex)).sort((x, y) => y - x);
  const best = sims[0] ?? 0;
  const top2 = sims.length > 1 ? (best + sims[1]) / 2 : best;
  const vocab = new Set(examples.flat());
  const covered = request.filter((t) => vocab.has(t)).length / request.length;
  return [best, top2, covered];
}
var REASK_SIMILARITY = 0.6;
function isReask(previous, next) {
  return similarity(tokenize(previous), tokenize(next)) >= REASK_SIMILARITY;
}

// ../packages/prefetch/src/calibrate.ts
var COLD_START = Object.freeze({ answer: 0.9, prefetch: 0.6 });
var TARGET_PRECISION = Object.freeze({ answer: 0.95, prefetch: 0.8 });
var BOUNDS = Object.freeze({ answer: { min: 0.5, cap: 0.99 }, prefetch: { min: 0.3, cap: 0.95 } });
var COLD_HEAD = Object.freeze({ weights: [6, 2, 2], bias: -5, n: 0 });
function headOf(state, id) {
  const head = state?.heads[id];
  return head && head.weights.length === LEXICAL_FEATURES ? head : COLD_HEAD;
}
function thresholdOf(state, id) {
  return state?.thresholds[id] ?? { answer: COLD_START.answer, prefetch: COLD_START.prefetch, n: 0 };
}
function predict(head, features) {
  if (features.length !== head.weights.length) return 0;
  return logisticProbability(head.weights, head.bias, features);
}

// ../packages/prefetch/src/deadline.ts
async function withinMs(work, ms, fallback) {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  try {
    return await Promise.race([work.catch(() => fallback), late]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
function deadlineSignal(ms, parent) {
  const ctl = new AbortController();
  const onParent = () => ctl.abort(parent?.reason);
  if (parent?.aborted) ctl.abort(parent.reason);
  else parent?.addEventListener("abort", onParent, { once: true });
  const timer = setTimeout(() => ctl.abort(new Error("deadline")), Math.max(0, ms));
  return {
    signal: ctl.signal,
    dispose: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", onParent);
    }
  };
}

// ../packages/prefetch/src/logprob.ts
var TIER3_MIN_MS = 40;
var TIER3_CANDIDATES = 6;
var AMBIGUOUS_FLOOR = 0.25;
var EXAMPLES_SHOWN = 3;
function logprobPrompt(request, actions) {
  const rows = actions.map((a) => `- ${a.id}: ${a.examples.slice(0, EXAMPLES_SHOWN).map((e) => `"${e}"`).join(", ")}`);
  return [
    "Classify the developer request into exactly one label.",
    "Pick an action label only when that action alone settles the request; otherwise pick needs-llm.",
    "Labels:",
    ...rows,
    `- ${NEEDS_LLM}: anything else \u2014 the request needs a model to reason, write or decide`,
    "",
    `Request: ${request.trim()}`
  ].join("\n");
}
function labelProbabilities(logprobs, labels) {
  const scored = labels.filter((l) => typeof logprobs[l] === "number" && Number.isFinite(logprobs[l]));
  if (scored.length === 0) return {};
  const max = Math.max(...scored.map((l) => logprobs[l]));
  const exp = new Map(scored.map((l) => [l, Math.exp(logprobs[l] - max)]));
  const total = [...exp.values()].reduce((s, v) => s + v, 0);
  const out = {};
  for (const l of labels) out[l] = (exp.get(l) ?? 0) / total;
  return out;
}

// ../packages/prefetch/src/classify.ts
var DEFAULT_GATE_BUDGET_MS = 300;
var LLM_ROUTE_SHOWN = 3;
var clock = () => typeof performance !== "undefined" ? performance.now() : Date.now();
function slashHit(request, slash) {
  if (!slash) return false;
  const head = request.trimStart().split(/\s/, 1)[0] ?? "";
  return head.toLowerCase() === slash.toLowerCase();
}
function exactHit(request, action) {
  return slashHit(request, action.slash) || (action.patterns ?? []).some((re) => {
    re.lastIndex = 0;
    return re.test(request);
  });
}
function byP(a, b) {
  return b.p - a.p || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
function thresholdFor(a, ports) {
  const t = thresholdOf(ports.calibration, a.id);
  return a.kind === "answer" ? t.answer : t.prefetch;
}
async function tier3(request, scored, ports, remainingMs) {
  const port = ports.logprob;
  const shortlist = scored.slice(0, TIER3_CANDIDATES);
  const labels = [...shortlist.map((s) => s.id), NEEDS_LLM];
  const { signal, dispose } = deadlineSignal(remainingMs, ports.signal);
  try {
    const logprobs = await withinMs(port.logprobs(logprobPrompt(request, shortlist.map((s) => s.action)), labels, signal), remainingMs, {});
    const probs = labelProbabilities(logprobs, labels);
    if (Object.keys(probs).length === 0) return void 0;
    for (const s of shortlist) {
      s.p = probs[s.id] ?? 0;
      s.tier = 3;
    }
    return probs[NEEDS_LLM] ?? 0;
  } finally {
    dispose();
  }
}
async function classify(request, registry2, ports) {
  const started = clock();
  const tiersRun = [];
  const done = (route, actions, pNeedsLlm2) => ({
    route,
    actions: actions.map(({ id, p, tier, features }) => ({ id, p, tier, features })),
    pNeedsLlm: pNeedsLlm2,
    tiersRun,
    elapsedMs: Math.max(0, clock() - started)
  });
  const offered = offeredActions(registry2, ports);
  if (!request.trim() || offered.length === 0 || ports.signal?.aborted) return done("llm", [], 1);
  const words2 = tokenize(request);
  let exact = false;
  const scored = offered.map((action) => {
    const features = lexicalFeatures(words2, action.examples.map(tokenize));
    if (exactHit(request, action)) {
      exact = true;
      return { id: action.id, action, p: 1, tier: 1, features };
    }
    return { id: action.id, action, p: predict(headOf(ports.calibration, action.id), features), tier: 2, features };
  });
  tiersRun.push(1);
  if (!exact) tiersRun.push(2);
  scored.sort(byP);
  const top = scored[0];
  let pNeedsLlm = 1 - top.p;
  const budget2 = ports.budgetMs ?? DEFAULT_GATE_BUDGET_MS;
  const remaining = budget2 - (clock() - started);
  const ambiguous = !exact && top.p >= AMBIGUOUS_FLOOR && top.p < thresholdFor(top.action, ports);
  if (ambiguous && ports.logprob?.warm() && remaining >= TIER3_MIN_MS && !ports.signal?.aborted) {
    tiersRun.push(3);
    const needs = await tier3(request, scored, ports, remaining).catch(() => void 0);
    if (needs !== void 0) {
      pNeedsLlm = needs;
      scored.sort(byP);
    }
  }
  const clears = (s) => s.p >= thresholdFor(s.action, ports) && s.p > (s.tier === 3 ? pNeedsLlm : 0);
  const answers = scored.filter((s) => s.action.kind === "answer" && clears(s));
  const prefetches = scored.filter((s) => s.action.kind === "prefetch" && clears(s));
  if (answers.length > 0) return done("answer", [...answers, ...prefetches], pNeedsLlm);
  if (prefetches.length > 0) return done("prefetch", prefetches, pNeedsLlm);
  return done("llm", scored.slice(0, LLM_ROUTE_SHOWN), pNeedsLlm);
}

// ../packages/prefetch/src/runGate.ts
var PREPARE_BUDGET_MS = 1500;
var PREVIEW_BUDGET_MS = 3e4;
async function previewPrefetchAction(port, action, request, stop) {
  const preview = port.executors[action.id]?.preview;
  if (!preview) return void 0;
  const ms = Math.min(action.budgetMs, PREVIEW_BUDGET_MS);
  const { signal, dispose } = deadlineSignal(ms, stop);
  try {
    const detail = await withinMs(preview.call(port.executors[action.id], request, signal), ms, void 0);
    return detail?.trim() || void 0;
  } finally {
    dispose();
  }
}
async function runPrefetchAction(port, action, request, stop) {
  const executor = port.executors[action.id];
  if (!executor) return void 0;
  const { signal, dispose } = deadlineSignal(action.budgetMs, stop);
  try {
    const result = await withinMs(executor.run(request, signal), action.budgetMs, void 0);
    return result?.text?.trim() ? result : void 0;
  } finally {
    dispose();
  }
}
function belowAnswerThreshold(port, action, result) {
  if (result.confidence === void 0) return false;
  return !(result.confidence >= thresholdOf(port.ports.calibration, action.id).answer);
}
async function runGate(request, port, hooks) {
  const started = Date.now();
  const stop = hooks.signal;
  if (port.prepare) await withinMs(port.prepare(stop).catch(() => void 0), PREPARE_BUDGET_MS, void 0);
  let decision;
  try {
    decision = await classify(request, port.registry, { ...port.ports, ...stop ? { signal: stop } : {} });
  } catch {
    return null;
  }
  const byId = new Map(port.registry.map((a) => [a.id, a]));
  const chosen = decision.route === "llm" ? [] : decision.actions.flatMap((candidate) => {
    const action = byId.get(candidate.id);
    return action ? [{ candidate, action }] : [];
  });
  const ran = [];
  const demoted = [];
  const done = (settled2, extra = {}) => ({ decision, settled: settled2, ran, tail: [], elapsedMs: Date.now() - started, ...extra });
  for (const { candidate, action } of chosen.filter((x) => x.action.kind === "answer")) {
    if (stop?.aborted || !port.executors[action.id]) continue;
    let confirmed;
    if (action.sideEffect === "write") {
      const detail = hooks.confirm ? await previewPrefetchAction(port, action, request, stop) : void 0;
      confirmed = hooks.confirm ? await hooks.confirm(action, request, detail).catch(() => false) : false;
      if (!confirmed || stop?.aborted) {
        ran.push({ candidate, action, result: void 0, confirmed: false });
        continue;
      }
    }
    const result = await runPrefetchAction(port, action, request, stop);
    const entry = { candidate, action, result, ...confirmed !== void 0 ? { confirmed } : {} };
    ran.push(entry);
    if (!result) continue;
    if (belowAnswerThreshold(port, action, result)) {
      demoted.push({ entry, text: (result.context ?? result.text).trim() });
      continue;
    }
    const answer2 = { ...entry, result };
    if (await hooks.adopt(answer2)) return done("answer", { answer: answer2, lead: answer2 });
  }
  const prefetches = chosen.filter((x) => x.action.kind === "prefetch" && port.executors[x.action.id]);
  const results = await Promise.all(prefetches.map(({ action }) => runPrefetchAction(port, action, request, stop)));
  const tail = [];
  let lead;
  for (const { entry, text: text2 } of demoted) {
    if (!text2) continue;
    tail.push(text2);
    lead ??= entry;
  }
  prefetches.forEach(({ candidate, action }, i) => {
    const entry = { candidate, action, result: results[i] };
    ran.push(entry);
    if (!results[i]) return;
    tail.push(results[i].text);
    lead ??= entry;
  });
  return done(tail.length > 0 ? "prefetch" : "llm", { tail, ...lead ? { lead } : {} });
}

// ../packages/prefetch/src/confirmRequest.ts
var REQUEST_ECHO_MAX = 240;
function prefetchConfirmRequest(action, request, detail) {
  const echo = request.trim();
  const said = detail?.trim();
  return {
    name: action.id,
    args: {
      prefetch: true,
      labelKey: action.labelKey,
      request: echo.length > REQUEST_ECHO_MAX ? `${echo.slice(0, REQUEST_ECHO_MAX)}\u2026` : echo,
      ...said ? { detail: said.length > REQUEST_ECHO_MAX ? `${said.slice(0, REQUEST_ECHO_MAX)}\u2026` : said } : {}
    }
  };
}
function prefetchConfirmOf(pending) {
  if (!pending) return null;
  const args = pending.args;
  if (!args || args.prefetch !== true || typeof args.labelKey !== "string") return null;
  return {
    actionId: pending.name,
    labelKey: args.labelKey,
    request: typeof args.request === "string" ? args.request : "",
    ...typeof args.detail === "string" && args.detail ? { detail: args.detail } : {}
  };
}

// src/localChat/chatSync.ts
async function bindChatHistoryForSync(store, deviceId, destination) {
  if (destination.kind !== "bound") return 0;
  const anything = await store.read(async (tx) => {
    for (const type of BIND_TYPES) {
      if ((await unboundRows(tx, type, deviceId, 1)).length > 0) return true;
    }
    return false;
  });
  if (!anything) return 0;
  const rebind = async (tx, row) => {
    const moved = { ...row, destination };
    await tx.put(moved);
    return moved;
  };
  const chats = await bindInSlices(store, "chat", deviceId, async (tx, chat) => {
    await queueImport(tx, await rebind(tx, chat));
  });
  await bindInSlices(store, "message", deviceId, async (tx, message) => {
    await queueImport(tx, await rebind(tx, message), message.payload.chatClientId);
  });
  await bindInSlices(store, "usage", deviceId, async (tx, usage) => {
    const moved = await rebind(tx, usage);
    if (syncsToPlatform(usage.payload)) await queueImport(tx, moved, usage.payload.clientChatId);
    else await dropPending(tx, moved);
  });
  return chats.filter((chat) => !chat.deletedAt).length;
}
var BIND_SLICE = 1e3;
var BIND_TYPES = ["chat", "message", "usage"];
async function unboundRows(tx, type, deviceId, limit) {
  const ids = [];
  const scanned = [];
  const path = await scanStubsOrRows(
    tx,
    type,
    (stub) => {
      if (!stub.unbound || !isOwnStub(stub, deviceId)) return void 0;
      ids.push(stub.id);
      return ids.length >= limit ? SCAN_STOP : void 0;
    },
    (row) => {
      if (row.destination.kind !== "unbound" || !isOwnRecord(row, deviceId)) return void 0;
      scanned.push(row);
      return scanned.length >= limit ? SCAN_STOP : void 0;
    }
  );
  if (path === "stubs") {
    const rows = [];
    for (const id of ids) {
      const row = await tx.get(type, id);
      if (row) rows.push(row);
    }
    return rows;
  }
  return structuredClone(scanned);
}
async function bindInSlices(store, type, deviceId, bind) {
  const bound = [];
  for (; ; ) {
    const slice = await store.transact(async (tx) => {
      const copies = await unboundRows(tx, type, deviceId, BIND_SLICE);
      for (const row of copies) await bind(tx, row);
      return copies;
    });
    bound.push(...slice);
    if (slice.length < BIND_SLICE) return bound;
  }
}

// src/localChat/usageFold.ts
var dayOf = (at) => at.slice(0, 10);
var usageFoldId = (parts) => `${USAGE_FOLD_ID_PREFIX}${[parts.chatId, parts.day, parts.model, parts.route, parts.savings, parts.destination, parts.imported ? "imported" : "local"].join("|")}`;
var sumOptional = (a, b) => a === void 0 && b === void 0 ? void 0 : (a ?? 0) + (b ?? 0);
var NO_VALUE = { yourKeyMc: 0, trimMc: 0, recallMc: 0, cacheNetMc: 0 };
var addValues = (a, b) => ({
  yourKeyMc: a.yourKeyMc + b.yourKeyMc,
  trimMc: a.trimMc + b.trimMc,
  recallMc: a.recallMc + b.recallMc,
  cacheNetMc: a.cacheNetMc + b.cacheNetMc
});
var figuresOf = (row, book) => row.foldFigures ?? rowFigures(row, book);
function addToAggregate(base, next, id, options = {}) {
  const counts2 = usageCountsOf(next);
  const figures = figuresOf(next, options.book ?? snapshotPriceBook());
  const savedPrompt = sumOptional(base?.savedPrompt, next.savedPrompt);
  const savedCompletion = sumOptional(base?.savedCompletion, next.savedCompletion);
  const savedCostMc = sumOptional(base?.savedCostMc, next.savedCostMc);
  const recallPrompt = sumOptional(base?.recallPrompt, next.recallPrompt);
  const foldFigures = {
    costMc: (base?.foldFigures?.costMc ?? 0) + figures.costMc,
    value: addValues(base?.foldFigures?.value ?? NO_VALUE, figures.value),
    destinationKey: options.destinationKey ?? base?.foldFigures?.destinationKey ?? next.foldFigures?.destinationKey ?? destinationKey({ kind: "unbound" })
  };
  return {
    clientEventId: id,
    clientChatId: next.clientChatId,
    runKey: 0,
    model: next.model,
    route: next.route,
    ...next.savingsSource ? { savingsSource: next.savingsSource } : {},
    promptTokens: (base?.promptTokens ?? 0) + next.promptTokens,
    completionTokens: (base?.completionTokens ?? 0) + next.completionTokens,
    cacheReadTokens: (base?.cacheReadTokens ?? 0) + next.cacheReadTokens,
    cacheCreationTokens: (base?.cacheCreationTokens ?? 0) + next.cacheCreationTokens,
    ...savedPrompt !== void 0 ? { savedPrompt } : {},
    ...savedCompletion !== void 0 ? { savedCompletion } : {},
    ...savedCostMc !== void 0 ? { savedCostMc } : {},
    ...recallPrompt !== void 0 ? { recallPrompt } : {},
    // The latest call's time: the paid route of a chat is read from its latest priced call.
    at: base && base.at > next.at ? base.at : next.at,
    fold: {
      day: dayOf(next.at),
      calls: (base?.fold?.calls ?? 0) + counts2.calls,
      cacheCalls: (base?.fold?.cacheCalls ?? 0) + counts2.cacheCalls,
      rows: (base?.fold?.rows ?? 0) + counts2.rows,
      // Every row of a group shares it (it is part of the group's id); `foldChatUsage` states it from the mapping.
      imported: base?.fold?.imported ?? next.fold?.imported ?? false
    },
    foldFigures
  };
}
async function isSettled(tx, row) {
  const value = row.payload;
  if (value.route === "gateway" || value.savingsSource === "deterministic") return { settled: true, imported: false };
  if (row.destination.kind !== "bound") return { settled: false, imported: false };
  const imported = isImported(await tx.mapping("usage", value.clientEventId, row.destination));
  return { settled: imported, imported };
}
async function foldChatUsage(tx, deviceId, clientChatId, cut, book = snapshotPriceBook()) {
  const candidates = [];
  await scanChatUsage(tx, deviceId, clientChatId, (row) => {
    if (!row.payload.fold && row.payload.at < cut) candidates.push(row);
  });
  const groups = /* @__PURE__ */ new Map();
  for (const row of candidates) {
    const state = await isSettled(tx, row);
    if (!state.settled) continue;
    const destination = destinationKey(row.destination);
    const id = usageFoldId({
      chatId: clientChatId,
      day: dayOf(row.payload.at),
      model: row.payload.model,
      route: row.payload.route,
      savings: row.payload.savingsSource ?? "",
      destination,
      imported: state.imported
    });
    const group = groups.get(id);
    if (group) group.rows.push(row);
    else groups.set(id, { id, rows: [row], imported: state.imported, destination });
  }
  let folded = 0;
  for (const { id, rows, imported, destination } of groups.values()) {
    const existing = await tx.get("usage", id);
    let aggregate = existing?.payload;
    for (const row of rows) aggregate = addToAggregate(aggregate, row.payload, id, { book, destinationKey: destination });
    const payload = { ...aggregate, fold: { ...aggregate.fold, imported } };
    const first = rows[0];
    const record = newLocalRecord({
      id,
      entityType: "usage",
      payload,
      deviceId,
      destination: first.destination,
      occurredAt: existing?.occurredAt ?? payload.at
    });
    const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    await tx.put(existing ? { ...record, version: existing.version + 1, updatedAt } : record, existing?.version);
    for (const row of rows) await tx.delete("usage", row.id);
    folded += rows.length;
  }
  return folded;
}
async function chatsWithOldUsage(store, deviceId, cutoff) {
  const cut = cutoff.toISOString();
  const cutMs = cutoff.getTime();
  return store.read(async (tx) => {
    const chats = /* @__PURE__ */ new Set();
    await scanStubsOrRows(
      tx,
      "usage",
      (stub) => {
        if (stub.id.startsWith(USAGE_FOLD_ID_PREFIX) || !isLiveOwnStub(stub, deviceId)) return;
        if (stub.ordinal === void 0 || stub.ordinal < cutMs) chats.add(String(stub.home));
      },
      (row) => {
        if (isOwnRecord(row, deviceId) && !row.payload.fold && row.payload.at < cut) chats.add(row.payload.clientChatId);
      }
    );
    return [...chats];
  });
}
async function foldUsageBefore(store, deviceId, cutoff, book = snapshotPriceBook()) {
  const cut = cutoff.toISOString();
  let folded = 0;
  for (const chatId of await chatsWithOldUsage(store, deviceId, cutoff)) {
    try {
      folded += await store.transact((tx) => foldChatUsage(tx, deviceId, chatId, cut, book));
    } finally {
      releasePartitionsOf(store, "usage");
    }
  }
  return folded;
}

// src/providerFailure.ts
function providerFailureEvent(error) {
  if (error instanceof StreamInterruptedError) {
    return { type: "transport_failed", kind: "interrupted", ...error.model ? { model: error.model } : {} };
  }
  if (error instanceof TransportError) {
    return { type: "transport_failed", kind: error.unreachable ? "unreachable" : "transport" };
  }
  if (error instanceof BrainRequestError) {
    if (error.code === TOOLS_UNSUPPORTED) return null;
    if (isRequestRefusalStatus(error.status) && error.status !== DECLINE_STATUS) return null;
    return { type: "transport_failed", kind: "transport", status: error.status };
  }
  return null;
}

// src/runPolicyTraces.ts
function coderReaskTrace(ts, step, plannerModel) {
  return {
    ts,
    category: "message",
    label: "llm.role_handoff",
    args: { from: plannerModel ?? "default", step },
    result: `Analysis on ${plannerModel ?? "the planning model"} reached its first code change \u2014 handing the edit to the strongest connected coding model.`
  };
}
function handOffTrace(ts, step, tasks, via) {
  return {
    ts,
    category: "message",
    label: "llm.role_handoff",
    args: { step, tasks, via },
    result: `Planning handed off ${tasks} task${tasks === 1 ? "" : "s"} to the coding model.`
  };
}
function transportRetryTrace(ts, step, outcome, message) {
  if (outcome.broken) {
    return {
      ts,
      category: "message",
      label: "llm.stream_interrupted",
      args: { model: outcome.broken, step },
      result: `${message} \u2014 retrying this turn on another connected model. ${outcome.broken} is left out for the rest of this run.`
    };
  }
  return {
    ts,
    category: "message",
    label: "llm.transport_error",
    args: { step },
    result: `${message} \u2014 retrying this turn on another connected model.`
  };
}
function providerFailureTrace(ts, step, model, error, durationMs) {
  const failure = error instanceof StreamInterruptedError ? error.detail : void 0;
  return {
    ts,
    category: "error",
    label: "llm.complete",
    ...durationMs !== void 0 ? { durationMs } : {},
    args: { model: model || "default", step, ...failure ? { failure } : {} },
    result: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    isError: true
  };
}

// src/localFirstTransport.ts
import { isVolatileTail } from "@seanhogg/builderforce-memory/handoff";

// src/localFirstTraces.ts
function summarizeLocalFirstAttempt(record) {
  const { attempt } = record;
  return {
    target: attempt.kind === "local" ? attempt.ref : attempt.model ?? GATEWAY_ATTEMPT_TARGET,
    outcome: record.outcome,
    ...record.detail ? { detail: record.detail } : {}
  };
}
function localFallbackTrace(ts, step, attempts) {
  if (!attempts || attempts.length < 2) return null;
  const served = attempts.find((a) => a.outcome === "served");
  const skipped = attempts.filter((a) => a.outcome !== "served");
  if (!served || skipped.length === 0) return null;
  const why = skipped.map((a) => `${a.target} ${a.outcome}${a.detail ? ` (${a.detail})` : ""}`).join("; ");
  return {
    ts,
    category: "message",
    label: "llm.local_fallback",
    args: { step, from: skipped[0].target, to: served.target, attempts: attempts.map((a) => ({ ...a })) },
    result: `Local-first: ${why} \u2014 this turn was answered by ${served.target}.`
  };
}

// src/localFirstErrors.ts
var AUTH_CODE = /^(?:invalid_api_key|invalid_key|invalid_token|token_expired|expired_token|invalid_grant|invalid_credentials?|authentication_error|authentication_failed|unauthori[sz]ed|unauthenticated|not_authenticated|key_revoked|revoked_key)$/i;
var AUTH_PHRASE = new RegExp(
  [
    String.raw`\bunauthori[sz]ed\b`,
    String.raw`\bunauthenticated\b`,
    String.raw`\bnot\s+authenticated\b`,
    String.raw`\bauthentication\s+(?:failed|required|error)\b`,
    String.raw`\b(?:invalid|bad|wrong|incorrect|revoked|expired|missing|unknown|malformed)\s+(?:api[_ -]?key|key|access\s+token|token|credentials?|bearer)\b`,
    String.raw`\b(?:api[_ -]?key|access\s+token|token|credentials?|session)\s+(?:is\s+|has\s+|was\s+)?(?:invalid|expired|revoked|not\s+valid|been\s+revoked)\b`,
    String.raw`\bsign\s*in\s+again\b`
  ].join("|"),
  "i"
);
function codesOf(body) {
  const err = typeof body.error === "object" && body.error !== null ? body.error : void 0;
  return [body.code, err?.code, err?.type].filter((v) => typeof v === "string" && v.length > 0);
}
function refusesCredential(body) {
  const b = body ?? {};
  const codes = codesOf(b);
  if (codes.some((c) => AUTH_CODE.test(c))) return true;
  const text2 = [typeof b.error === "string" ? b.error : b.error?.message, b.message].filter((v) => typeof v === "string").join(" ");
  return AUTH_PHRASE.test(text2);
}
function providerErrorMapper(provider, label) {
  return async (res) => {
    const body = await readErrorBody(res);
    const mapped = brainRequestError(res.status, body, res.statusText);
    if (res.status !== 401 && !(res.status === 403 && refusesCredential(body))) return mapped;
    return new BrainRequestError(`${label} rejected the sign-in (${res.status}). ${mapped.message}`, {
      status: res.status,
      code: PROVIDER_AUTH_REQUIRED,
      provider,
      providerLabel: label
    });
  };
}
function withModelRef(e, ref) {
  if (e instanceof RepetitionLoopError || !(e instanceof StreamInterruptedError || e instanceof TransportError)) return e;
  if (e.model === ref) return e;
  const out = e instanceof StreamInterruptedError ? new StreamInterruptedError(e.message, ref, e.detail, { pinned: e.pinned }) : new TransportError(e.message, ref, { cause: e.cause, unreachable: e.unreachable, pinned: e.pinned });
  out.name = e.name;
  if (e.stack) out.stack = e.stack;
  if (e instanceof StreamInterruptedError && e.cause !== void 0) out.cause = e.cause;
  return out;
}
function withFailedAccounts(e, failed2, trailed = []) {
  if (!(e instanceof BrainRequestError) || failed2.length + trailed.length === 0) return e;
  const refOf = (r) => r.attempt.kind === "local" ? r.attempt.ref : "account";
  const prefix = failed2.map((r) => `${refOf(r)} could not take this turn (${r.detail ?? r.outcome}). `).join("");
  const trailing = trailed.map((r) => ` Then ${refOf(r)} was tried and also failed (${r.detail ?? r.outcome}).`).join("");
  const suffix = trailing && !/[.!?]$/.test(e.message) ? `.${trailing}` : trailing;
  const out = Object.create(Object.getPrototypeOf(e));
  Object.defineProperties(out, Object.getOwnPropertyDescriptors(e));
  Object.defineProperty(out, "message", { value: prefix + e.message + suffix, writable: true, configurable: true, enumerable: false });
  if (typeof e.stack === "string") {
    const nl = e.stack.indexOf("\n");
    const first = nl < 0 ? e.stack : e.stack.slice(0, nl);
    const frames = nl < 0 ? "" : e.stack.slice(nl);
    const stack = first.endsWith(e.message) ? `${e.name}: ${out.message}${frames}` : `${e.name}: ${out.message}
${e.stack}`;
    Object.defineProperty(out, "stack", { value: stack, writable: true, configurable: true, enumerable: false });
  }
  if (!Object.prototype.hasOwnProperty.call(e, "cause")) {
    Object.defineProperty(out, "cause", { value: e, writable: true, configurable: true, enumerable: false });
  }
  return out;
}

// src/localCredentialState.ts
function createCredentialTracker() {
  const states = /* @__PURE__ */ new WeakMap();
  return {
    stateOf: (signal) => (signal ? states.get(signal) : void 0) ?? "none",
    track: (endpoint, signal) => {
      const mark = (state) => {
        if (signal) states.set(signal, state);
      };
      mark(endpoint.credential ? "pending" : "none");
      if (!endpoint.credential) return endpoint;
      const lookup = endpoint.credential;
      return {
        ...endpoint,
        credential: async (stale) => {
          mark("pending");
          try {
            return await lookup(stale);
          } finally {
            mark("resolved");
          }
        }
      };
    }
  };
}

// src/localTransport.ts
var globalFetch = (input, init) => fetch(input, init);
function localTransport(endpoint, fetchImpl = globalFetch, options = {}) {
  const baseUrl = normalizeLocalBaseUrl(endpoint.baseUrl);
  const runtime = options.runtime ? localRuntime(options.runtime) : void 0;
  const credentials = createCredentialTracker();
  return {
    baseUrl,
    getToken: () => endpoint.token ?? null,
    wire: "openai",
    ...runtime?.providerSampling ? { providerSampling: true } : {},
    // A hosted runtime reached directly (Kimi Code) is named in a silence error; an on-device engine keeps the neutral default.
    ...runtime && !runtime.onDevice ? { destination: { label: runtime.label, host: hostOf(baseUrl) } } : {},
    credentialState: (signal) => credentials.stateOf(signal),
    // A hosted runtime backed by the person's OWN account (registry `accountProvider`) that refuses the credential is a
    // PROVIDER sign-in problem; mapped to the generic 401 it would be read as a BuilderForce session error.
    ...runtime?.accountProvider ? { mapError: providerErrorMapper(runtime.accountProvider, runtime.label) } : {},
    fetch: async (input, init) => {
      const tracked = credentials.track(endpoint, init.signal ?? void 0);
      try {
        return await fetchLocal(tracked, fetchImpl, rewriteToLocalUrl(input), init);
      } catch (e) {
        if (!options.failFast || init.signal?.aborted) throw e;
        throw new Error(`local_runtime_unreachable: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  };
}
async function completeLocal(endpoint, model, messages, signal, fetchImpl = globalFetch) {
  const res = await fetchLocal(endpoint, fetchImpl, localChatCompletionsUrl(endpoint.baseUrl), {
    method: "POST",
    headers: { "content-type": "application/json", ...localAuthHeaders(endpoint) },
    body: JSON.stringify({ model, messages, stream: false }),
    ...signal ? { signal } : {}
  });
  if (!res.ok) {
    const txt = await res.text().catch((e) => `(body unreadable: ${e instanceof Error ? e.message : String(e)})`);
    throw new Error(`local_complete_failed_${res.status}: ${txt.slice(0, 200)}`);
  }
  const json = await res.json();
  return json.choices?.[0]?.message?.content ?? "";
}

// src/windowFit/modelWindow.ts
var positive = (n2) => typeof n2 === "number" && Number.isFinite(n2) && n2 > 0 ? Math.floor(n2) : void 0;
function contextWindowOf(modelRef, sources = {}) {
  if (!modelRef) return void 0;
  if (isLocalModelRef(modelRef)) {
    modelRef = canonicalLocalModelRef(modelRef);
    const live = [...sources.models ?? [], ...(sources.probes ?? []).flatMap((p) => p.models)].find((m) => m.ref === modelRef && isServableLocalModel(m))?.contextTokens;
    return positive(live) ?? positive(localCatalogModel(modelRef)?.contextTokens);
  }
  return positive(sources.cloud?.(modelRef));
}
function heldContextWindow(modelRef, sources = {}) {
  return contextWindowOf(modelRef, heldSources(modelRef, sources));
}
function heldSources(modelRef, sources) {
  const models = sources.models && modelRef && isLocalModelRef(modelRef) ? sources.models() : void 0;
  return { ...sources.cloud ? { cloud: sources.cloud } : {}, ...models ? { models } : {} };
}
async function resolveContextWindow(modelRef, sources = {}) {
  if (!modelRef) return void 0;
  let probes;
  if (sources.probes && isLocalModelRef(modelRef)) {
    try {
      probes = await sources.probes();
    } catch {
      probes = void 0;
    }
  }
  return contextWindowOf(modelRef, { ...heldSources(modelRef, sources), ...probes ? { probes } : {} });
}

// src/localTargetStream.ts
function probedTarget(stored, probes) {
  const ref = canonicalLocalModelRef(stored);
  for (const p of probes) {
    if (!p.reachable) continue;
    const m = p.models.find((x) => x.ref === ref && isServableLocalModel(x));
    if (m) return { ref, provider: p.provider, model: m.model, endpoint: p.endpoint };
  }
  return null;
}
async function fittedFor(target2, opts, fit, probes) {
  if (!fit) return opts.messages;
  const contextTokens = contextWindowOf(target2.ref, { probes });
  return fit(opts.messages, {
    ref: target2.ref,
    ...contextTokens ? { contextTokens } : {},
    ...opts.tools ? { tools: opts.tools } : {},
    ...opts.maxTokens ? { maxTokens: opts.maxTokens } : {},
    ...opts.conversationKey !== void 0 ? { conversation: opts.conversationKey } : {}
  });
}
async function streamOnLocal(target2, opts, handlers, transport, messages, picked) {
  const account = localRuntime(target2.provider).onDevice ? void 0 : "own";
  const named = handlers.onModel ? { ...handlers, onModel: () => handlers.onModel?.(target2.ref, account) } : handlers;
  let served;
  try {
    served = await streamChatCompletion({ ...opts, messages, model: target2.model, modelStrict: opts.modelStrict || picked, transport }, named);
  } catch (e) {
    throw withModelRef(e, target2.ref);
  }
  return { ...served, resolvedModel: target2.ref, resolvedVendor: `local/${target2.provider}`, ...account ? { account } : {} };
}
function committingHandlers(handlers, commit, servedAs) {
  if (servedAs) handlers.onModel?.(servedAs, void 0);
  return {
    ...handlers,
    onTextDelta: (delta) => {
      commit();
      handlers.onTextDelta?.(delta);
    },
    onToolCallDelta: (index, partial) => {
      commit();
      handlers.onToolCallDelta?.(index, partial);
    },
    ...servedAs ? { onModel: () => void 0 } : {}
  };
}
function createLocalStream(endpoint, model, fetchImpl, route = {}) {
  const pin = parseLocalModelRef(route.ref);
  const transport = localTransport(endpoint, fetchImpl, pin ? { runtime: pin.provider } : {});
  const probes = route.probes ?? [];
  const pinned = route.ref && pin ? { ref: route.ref, provider: pin.provider, model, endpoint } : null;
  return async (opts, handlers = {}) => {
    const asked = opts.model;
    const parsed = clientPinOf(asked);
    const isPin = !!pin && !!parsed && parsed.provider === pin.provider && parsed.model === model;
    if (asked && asked !== route.ref && asked !== model && !isPin) {
      if (parsed) {
        const ref = formatLocalModelRef(parsed.provider, parsed.model);
        const sameRuntime = pin && parsed.provider === pin.provider ? { ref, provider: parsed.provider, model: parsed.model, endpoint } : null;
        const target2 = probedTarget(ref, probes) ?? sameRuntime;
        if (target2) {
          const t = target2.endpoint === endpoint ? transport : localTransport(target2.endpoint, fetchImpl, { runtime: target2.provider });
          const messages2 = await fittedFor(target2, opts, route.fit, probes);
          return streamOnLocal(target2, opts, committingHandlers(handlers, () => void 0, target2.ref), t, messages2, true);
        }
      } else if (route.cloud) {
        return route.cloud(opts, handlers);
      }
    }
    if (!pinned) return streamChatCompletion({ ...opts, model, transport }, handlers);
    const messages = await fittedFor(pinned, opts, route.fit, probes);
    return streamOnLocal(pinned, opts, committingHandlers(handlers, () => void 0, pinned.ref), transport, messages, true);
  };
}

// src/localFirstTransport.ts
function localFirstWorkload(call2) {
  const chars = JSON.stringify(call2.messages).length + (call2.tools ? JSON.stringify(call2.tools).length : 0);
  return profileWorkload({
    role: call2.role,
    hasTools: (call2.tools?.length ?? 0) > 0,
    inputTokens: estimateTokensFromChars(chars),
    ...call2.maxTokens ? { maxOutputTokens: call2.maxTokens } : {}
  });
}
function localFirstApplies(call2) {
  return call2.role === UTILITY_ROLE || !call2.model && (call2.routingMode ?? "auto") === "auto";
}
var UTILITY_ROLE = "utility";
function isAccountPoolCall(call2) {
  return !call2.model && call2.routingMode === "byo_pool";
}
function coreMessages(messages) {
  const system = messages.filter((m) => m.role === "system");
  const lastUser = [...messages].reverse().find((m) => m.role === "user" && !isVolatileTail(m));
  return lastUser ? [...system, lastUser] : system;
}
var answered = (r) => r.text.trim().length > 0 || r.toolCalls.length > 0;
function createLocalFirstStream(input) {
  return async (opts, handlers = {}) => {
    const accountPool = isAccountPoolCall(opts) && !!input.accounts?.length;
    if (!localFirstApplies(opts) && !accountPool) {
      if (!opts.model || !isLocalModelRef(opts.model)) {
        if (!input.cloud) throw new Error(input.noModel ?? NOT_SIGNED_IN);
        return input.cloud(opts, handlers);
      }
      const local = probedTarget(opts.model, input.probes);
      if (local) {
        const transport = localTransport(local.endpoint, input.fetch, { runtime: local.provider });
        const messages = await fittedFor(local, opts, input.fit, input.probes);
        return streamOnLocal(local, opts, committingHandlers(handlers, () => void 0, local.ref), transport, messages, true);
      }
    }
    const routed = opts.model ? { ...opts, model: void 0 } : opts;
    const cloudOpts = opts.model && !isLocalModelRef(opts.model) ? opts : routed;
    const probes = accountPool ? [] : input.probes;
    const planned = localFirstPlan({
      probes,
      ...input.accounts?.length ? { accounts: input.accounts } : {},
      workload: localFirstWorkload(input.fit ? { ...routed, messages: coreMessages(routed.messages) } : routed),
      cloud: input.cloud ? {} : null,
      // The account pool IS the strict BYO leg already; only an Auto cloud leg is split.
      ...!accountPool && input.freeFirst === false ? { accountFirst: true } : {}
    });
    const plan = input.gate ? await input.gate(planned, routed) : planned;
    if (plan.length === 0) throw new Error(input.noModel ?? NOT_SIGNED_IN);
    const state = { cloudError: void 0, trailCommitted: false, servingCloud: false };
    const failedAccounts = { lead: [], trail: [] };
    const onAttempt = (record) => {
      if (accountPool && record.outcome !== "served" && record.attempt.kind === "local") {
        (state.cloudError ? failedAccounts.trail : failedAccounts.lead).push(record);
      }
      input.onAttempt?.(record);
    };
    let ran;
    try {
      ran = await runLocalFirst(
        plan,
        async (attempt, commit) => {
          state.servingCloud = attempt.kind === "cloud";
          if (attempt.kind === "cloud") {
            const leg = attempt.routingMode ? { ...routed, routingMode: attempt.routingMode } : cloudOpts;
            try {
              return await input.cloud(leg, committingHandlers(handlers, commit));
            } catch (e) {
              state.cloudError = { error: e };
              throw e;
            }
          }
          const commitOwn = state.cloudError ? () => {
            state.trailCommitted = true;
            commit();
          } : commit;
          const transport = localTransport(attempt.endpoint, input.fetch, { failFast: true, runtime: attempt.provider });
          const messages = await fittedFor(attempt, routed, input.fit, probes);
          return streamOnLocal(attempt, routed, committingHandlers(handlers, commitOwn, attempt.ref), transport, messages, false);
        },
        // A cloud answer is final, as when it was always last: an empty one is not failed over.
        { signal: opts.signal, accept: (r) => state.servingCloud || answered(r), onAttempt }
      );
    } catch (e) {
      const cloudError = state.cloudError?.error;
      const surfaced = state.cloudError && !state.trailCommitted && !opts.signal?.aborted ? cloudError : e;
      throw accountPool && state.cloudError && surfaced === cloudError ? withFailedAccounts(surfaced, failedAccounts.lead, failedAccounts.trail) : surfaced;
    }
    const { result, attempts } = ran;
    const summaries = attempts.map(summarizeLocalFirstAttempt);
    return { ...result, localFirst: summaries };
  };
}
async function completeLocalFirst(input) {
  const plan = localFirstPlan({
    probes: input.probes,
    workload: localFirstWorkload({ messages: input.messages }),
    cloud: input.cloud ? {} : null
  });
  if (plan.length === 0) throw new Error(input.noModel ?? NOT_SIGNED_IN);
  const { result } = await runLocalFirst(
    plan,
    (attempt) => attempt.kind === "cloud" ? input.cloud() : completeLocal(attempt.endpoint, attempt.model, input.messages, input.signal, input.fetch),
    {
      ...input.signal ? { signal: input.signal } : {},
      accept: (text2) => text2.trim().length > 0,
      ...input.onAttempt ? { onAttempt: input.onAttempt } : {}
    }
  );
  return result;
}

// src/hostPickFallback.ts
function isFallbackFailure(err, local) {
  if (local) return true;
  if (err instanceof BrainRequestError) return err.status >= 500;
  return err instanceof TransportError || err instanceof StreamInterruptedError;
}
async function pickThenAuto(pinned, fallback, handlers, signal, pick) {
  let committed = false;
  const watched = {
    ...handlers,
    onTextDelta: (delta) => {
      committed = true;
      handlers.onTextDelta?.(delta);
    },
    onToolCallDelta: (index, partial) => {
      committed = true;
      handlers.onToolCallDelta?.(index, partial);
    }
  };
  try {
    return await pinned(watched);
  } catch (err) {
    if (committed || signal?.aborted || !isFallbackFailure(err, pick.local)) throw err;
    const reason = err instanceof Error ? err.message : String(err);
    const key = pick.conversationKey !== void 0 ? { conversationKey: pick.conversationKey } : {};
    const policy = pick.local ? void 0 : pick.policy;
    if (policy?.mode === "none") throw policy.unverified ? err : markFailoverDisabled(err);
    if (policy?.mode === "auto-select") {
      const via = pick.viaModel;
      let last = err;
      for (const to of via ? policy.candidates : []) {
        if (to === pick.from) continue;
        try {
          const result = await via(to, watched);
          pick.onFallback?.({ from: pick.from, to, reason, code: "FAILED_OVER", notify: policy.notify, ...key });
          return result;
        } catch (next) {
          if (committed || signal?.aborted || !isFallbackFailure(next, false)) throw next;
          last = next;
        }
      }
      throw last;
    }
    pick.onFallback?.({ from: pick.from, reason, ...policy ? { notify: policy.notify } : {}, ...key });
    return fallback();
  }
}

// src/windowFit/packForModel.ts
import { defaultEstimateTokens as defaultEstimateTokens2, handoffBudget, packHandoff } from "@seanhogg/builderforce-memory/handoff";
import { formatEvermindMemoryBlock } from "@seanhogg/builderforce-memory/evermind";

// src/transcriptSummarizer.ts
import { summarizeTranscript as summarizeTranscript2 } from "@seanhogg/builderforce-memory/working";

// src/onDevice/utilitySummary.ts
var CONTEXT_CHARS = 800;
function transcriptSummaryOptions(request, extra = {}) {
  return {
    kind: "transcript",
    context: request.system.slice(0, CONTEXT_CHARS),
    ...extra,
    ...request.signal ? { signal: request.signal } : {}
  };
}
function onDeviceFirst(completion, tasks) {
  if (!tasks) return completion;
  return async (request) => {
    const summary = await tasks.summarize(request.user, transcriptSummaryOptions(request));
    return summary?.trim() ? summary : completion(request);
  };
}

// src/transcriptSummarizer.ts
function streamSummaryCompletion(stream, model, onDeviceTasks) {
  return onDeviceFirst(async ({ system, user, maxTokens, signal }) => {
    const res = await stream({
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      model,
      maxTokens,
      reasoning: { level: "off" },
      // A utility completion: the device may serve it before the pin (`localFirstApplies`).
      role: UTILITY_ROLE,
      signal
    });
    const text2 = res.text ?? "";
    return stripReasoningTagsFromText(answerTextOf(text2) || thoughtTextOf(text2));
  }, onDeviceTasks);
}
function summarizeMiddle(stream, model, msgs, signal, onDeviceTasks) {
  return summarizeTranscript2(streamSummaryCompletion(stream, model, onDeviceTasks), msgs, signal);
}

// src/windowFit/packMemo.ts
import { defaultEstimateTokens, isVolatileTail as isVolatileTail2, tokensOf } from "@seanhogg/builderforce-memory/handoff";
function splitVolatileTail(messages) {
  let cut = messages.length;
  while (cut > 0 && isVolatileTail2(messages[cut - 1])) cut -= 1;
  return { history: messages.slice(0, cut), tail: messages.slice(cut) };
}
function sameMessage(a, b) {
  return a === b || a.role === b.role && a.content === b.content && a.tool_calls === b.tool_calls && a.tool_call_id === b.tool_call_id;
}
function packMemoOf(input, output) {
  return { history: splitVolatileTail(input).history, packed: splitVolatileTail(output).history };
}
function reusePack(memo, messages, budgetTokens) {
  const { history, tail } = splitVolatileTail(messages);
  if (history.length < memo.history.length) return null;
  for (let i = 0; i < memo.history.length; i++) if (!sameMessage(history[i], memo.history[i])) return null;
  const out = [...memo.packed, ...history.slice(memo.history.length), ...tail];
  return tokensOf(out, defaultEstimateTokens) <= budgetTokens ? out : null;
}

// src/windowFit/packForModel.ts
var DEFAULT_HANDOFF_TIMEOUT_MS = 2e4;
function toolSchemaTokens2(tools) {
  return toolSchemaTokens(tools, defaultEstimateTokens2);
}
function packTargetTokens(to, contextTokens, reserve) {
  const boundary = isCostLeverOn(void 0, "c9_price_tier_budget", null) ? priceTierBoundary(to) : void 0;
  const budget2 = handoffTokenBudget({ contextWindow: contextTokens, reserveOutputTokens: reserve, priceTierBoundary: boundary });
  return budget2 === void 0 ? contextTokens : Math.min(contextTokens, budget2 + reserve);
}
function packBudgetTokens(input) {
  const reserve = handoffReserveTokens(input.maxTokens);
  return handoffBudget({
    targetContextTokens: packTargetTokens(input.to, input.contextTokens, reserve),
    reserveOutputTokens: reserve,
    toolsTokens: toolSchemaTokens2(input.tools)
  });
}
function recallBlock(recall) {
  return async (query, budgetChars) => {
    const result = await recall(query);
    if (!result?.seeded || result.items.length === 0) return "";
    return formatEvermindMemoryBlock(result.items).slice(0, budgetChars);
  };
}
async function packForModel(input) {
  const summarizer = input.summarizer;
  const reserve = handoffReserveTokens(input.maxTokens);
  const pack = await packHandoff({
    messages: input.messages,
    targetContextTokens: packTargetTokens(input.to, input.contextTokens, reserve),
    reserveOutputTokens: reserve,
    toolsTokens: toolSchemaTokens2(input.tools),
    ...input.from ? { from: input.from } : {},
    to: input.to,
    ...summarizer ? {
      summarize: async (dropped) => await summarizeMiddle(summarizer.stream, summarizer.model, dropped, summarizer.signal, summarizer.onDeviceTasks) ?? ""
    } : {},
    ...input.recall ? { recall: recallBlock(input.recall) } : {},
    timeoutMs: input.timeoutMs ?? DEFAULT_HANDOFF_TIMEOUT_MS
  });
  input.onTrace?.({
    ...input.from ? { from: input.from } : {},
    to: input.to,
    dropped: pack.dropped,
    summarized: pack.summarized,
    recalled: pack.recalled,
    estimatedTokens: pack.estimatedTokens,
    fits: pack.fits
  });
  return { messages: pack.messages, pack };
}
var HANDOFF_FIT_MEMOS = 16;
function createHandoffFit(options = {}) {
  const packs = /* @__PURE__ */ new Map();
  const remember = (key, memo) => {
    packs.delete(key);
    packs.set(key, memo);
    while (packs.size > HANDOFF_FIT_MEMOS) packs.delete(packs.keys().next().value);
  };
  return async (messages, target2) => {
    if (!target2.contextTokens) return messages;
    const fitInput = {
      to: target2.ref,
      contextTokens: target2.contextTokens,
      ...target2.tools ? { tools: target2.tools } : {},
      ...target2.maxTokens ? { maxTokens: target2.maxTokens } : {}
    };
    const key = `${target2.conversation ?? "-"}|${target2.ref}|${target2.contextTokens}`;
    const memo = packs.get(key);
    const reused = memo ? reusePack(memo, messages, packBudgetTokens(fitInput)) : null;
    if (reused) {
      remember(key, memo);
      return reused;
    }
    const { messages: packed, pack } = await packForModel({ messages, ...fitInput, ...options });
    if (pack.fits) remember(key, packMemoOf(messages, packed));
    else packs.delete(key);
    return packed;
  };
}

// src/builtInAi/identity.ts
var FALLBACK_CONTEXT_TOKENS = 4096;
var BUILT_IN_MODELS = {
  chrome: {
    vendor: "chrome",
    model: "gemini-nano",
    label: "Gemini Nano (Chrome)",
    fallbackContextTokens: FALLBACK_CONTEXT_TOKENS
  },
  edge: {
    vendor: "edge",
    model: "phi-4-mini",
    label: "Phi-4-mini (Edge)",
    fallbackContextTokens: FALLBACK_CONTEXT_TOKENS
  },
  unknown: {
    vendor: "unknown",
    model: "built-in",
    label: "Built-in model",
    fallbackContextTokens: FALLBACK_CONTEXT_TOKENS
  }
};
function defaultNavigator() {
  return typeof navigator === "undefined" ? void 0 : navigator;
}
function vendorFromUserAgentData(brands) {
  const names = brands.map((b) => b.brand);
  if (names.includes("Microsoft Edge")) return "edge";
  if (names.includes("Google Chrome")) return "chrome";
  return "unknown";
}
function vendorFromUserAgent(nav) {
  const ua = nav.userAgent;
  if (!ua) return void 0;
  if (/Edg(?:e|A|iOS)?\//.test(ua) || /Microsoft Edge/.test(ua)) return "edge";
  if (/Chrome\//.test(ua) && !/Chromium/.test(ua)) return "chrome";
  return void 0;
}
function builtInModelIdentity(nav = defaultNavigator()) {
  const brands = nav?.userAgentData?.brands;
  const vendor = brands ? vendorFromUserAgentData(brands) : (nav && vendorFromUserAgent(nav)) ?? "unknown";
  return BUILT_IN_MODELS[vendor];
}

// src/pageEngines/pageRuntimePin.ts
function remapBuiltInPin(ref, pin, identity = typeof navigator === "undefined" ? void 0 : builtInModelIdentity()) {
  if (!identity || identity.vendor === "unknown") return null;
  const current = identity.model;
  const parsed = parseLocalModelRef(ref);
  if (!parsed || !localRuntime(parsed.provider).labelFromProbe || parsed.model === current) return null;
  return { ref: formatLocalModelRef(parsed.provider, current), pin: { ...pin, model: current } };
}
function pageRuntimePin(ref) {
  const pin = parseLocalModelRef(ref);
  if (!pin) return null;
  const runtime = localRuntime(pin.provider);
  if (runtime.reach !== "page" || !runtime.defaultBaseUrl) return null;
  return { ...pin, endpoint: { baseUrl: runtime.defaultBaseUrl } };
}

// src/localSuccess/turnFeatures.ts
import { isVolatileTail as isVolatileTail3 } from "@seanhogg/builderforce-memory/handoff";
var CODE_HEAVY = /```|^diff --git |^@@ [-+]\d|^\s+at \S+ \(?\S+:\d+:\d+\)?$|Traceback \(most recent call last\)/m;
function contentText(content) {
  if (typeof content === "string") return content;
  return content.map((p) => p.type === "text" ? p.text : "").join("\n");
}
function contentChars(content) {
  return typeof content === "string" ? content.length : JSON.stringify(content).length;
}
function localTurnFeatures(call2, servedContextTokens) {
  const users = call2.messages.filter((m) => m.role === "user" && !isVolatileTail3(m));
  const last = users[users.length - 1];
  const promptChars = last ? contentChars(last.content) : 0;
  const totalChars = call2.messages.reduce((n2, m) => n2 + contentChars(m.content), 0) + (call2.tools?.length ? JSON.stringify(call2.tools).length : 0);
  const promptTokens = estimateTokensFromChars(promptChars);
  const attachments = last && typeof last.content !== "string" ? last.content.filter((p) => p.type !== "text").length : 0;
  return {
    promptTokens,
    contextTokens: Math.max(0, estimateTokensFromChars(totalChars) - promptTokens),
    servedContextTokens: Math.max(0, servedContextTokens ?? 0),
    tools: call2.tools?.length ?? 0,
    turnIndex: Math.max(0, users.length - 1),
    attachments,
    codeHeavy: last ? CODE_HEAVY.test(contentText(last.content)) : false
  };
}

// src/localSuccess/verifiedLocalLabel.ts
import { isVolatileTail as isVolatileTail4 } from "@seanhogg/builderforce-memory/handoff";

// src/localSuccess/localSuccessFailure.ts
function reportLocalSuccessFailure(stage, error) {
  console.warn(`BuilderForce local-success predictor: ${stage} failed (${errorMessage(error)})`);
}

// src/localSuccess/verifiedLocalLabel.ts
var LOCAL_VERDICT_TIMEOUT_MS = 5 * 6e4;
function verifiedLocalLabelOn() {
  return isCostLeverOn(void 0, "e5_verified_local_label", null);
}
function labelWithVerdict(outcome, leverOn = verifiedLocalLabelOn()) {
  const { verifier, ...engine } = outcome;
  if (leverOn && verifier && !verifier.passed && engine.local === "succeeded") return { ...engine, local: "failed" };
  return engine;
}
function requestOf(call2) {
  return call2.messages.filter((m) => !isVolatileTail4(m));
}
function lastUserIndex(messages) {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === "user") return i;
  return -1;
}
function submitPrompt(call2) {
  const messages = requestOf(call2);
  const i = lastUserIndex(messages);
  return i < 0 ? "" : contentText(messages[i].content);
}
var REFUSALS = [MALFORMED_CALL_RESULT, TRUNCATED_CALL_RESULT];
function inferVerdict(pendingPrompt, next) {
  const messages = requestOf(next);
  const i = lastUserIndex(messages);
  const prompt = i < 0 ? "" : contentText(messages[i].content);
  if (prompt !== pendingPrompt) return { passed: true, source: "continued" };
  const tail = messages.slice(i + 1);
  if (tail.length === 0) return { passed: false, source: "retry" };
  let lastAssistant = -1;
  for (let j = tail.length - 1; j >= 0; j--) if (tail[j].role === "assistant") {
    lastAssistant = j;
    break;
  }
  const results = tail.slice(lastAssistant + 1).filter((m) => m.role === "tool");
  const refused = results.some((m) => {
    const text2 = contentText(m.content);
    return REFUSALS.some((r) => text2.includes(r));
  });
  return refused ? { passed: false, source: "tool_schema" } : { passed: true, source: "tool_ok" };
}
function createDeferredLocalRecords(opts = {}) {
  const timeoutMs = opts.timeoutMs ?? LOCAL_VERDICT_TIMEOUT_MS;
  const leverOn = opts.leverOn ?? verifiedLocalLabelOn;
  const byTurn = /* @__PURE__ */ new Map();
  const byConversation = /* @__PURE__ */ new Map();
  let seq = 0;
  function finish(p, verdict) {
    clearTimeout(p.timer);
    byTurn.delete(p.turnId);
    if (byConversation.get(p.conversation) === p.turnId) byConversation.delete(p.conversation);
    const outcome = labelWithVerdict(verdict ? { ...p.outcome, verifier: verdict } : p.outcome, leverOn());
    p.record(p.ref, outcome).catch((e) => reportLocalSuccessFailure("record", e));
  }
  function resolveTurn(turnId, verdict) {
    const p = turnId ? byTurn.get(turnId) : void 0;
    if (!p) return false;
    finish(p, verdict);
    return true;
  }
  return {
    defer(turn) {
      resolveTurn(byConversation.get(turn.conversation), void 0);
      const turnId = `${turn.conversation}#${++seq}`;
      const timer = setTimeout(() => resolveTurn(turnId, void 0), timeoutMs);
      byTurn.set(turnId, { ...turn, turnId, timer });
      byConversation.set(turn.conversation, turnId);
      return turnId;
    },
    verdict: (turnId, verdict) => resolveTurn(turnId, verdict),
    observe(conversation, next) {
      const turnId = byConversation.get(conversation);
      const p = turnId ? byTurn.get(turnId) : void 0;
      if (p) finish(p, inferVerdict(p.prompt, next));
    },
    verdictForConversation: (conversation, verdict) => resolveTurn(byConversation.get(conversation), verdict),
    pending: () => byTurn.size
  };
}
var deferredLocalRecords = createDeferredLocalRecords();
function conversationKeyOf(call2) {
  const chatId = call2.conversationKey ?? call2.metadata?.chatId;
  return typeof chatId === "number" && Number.isFinite(chatId) ? `chat:${chatId}` : null;
}
function submitLocalTurnVerdict(chatId, passed) {
  return deferredLocalRecords.verdictForConversation(`chat:${chatId}`, { passed, source: "rating" });
}

// src/localSuccess/hybridLocalSuccess.ts
function onDevice(attempt) {
  return attempt.kind === "local" && runsOnDevice(attempt.ref);
}
function cloudResult(records, error) {
  const cloud = records.find((r) => r.attempt.kind === "cloud");
  if (!cloud) return void 0;
  if (cloud.outcome === "served") return "succeeded";
  if (error instanceof BrainRequestError && error.status >= 400 && error.status < 500) return void 0;
  return "failed";
}
function hybridLocalSuccessTurn(router, probes, signal, deferred = deferredLocalRecords) {
  let assessed = null;
  let submit = null;
  const records = [];
  return {
    async gate(plan, call2) {
      const conversation = conversationKeyOf(call2);
      if (conversation && verifiedLocalLabelOn()) {
        deferred.observe(conversation, call2);
        submit = { conversation, prompt: submitPrompt(call2) };
      }
      const local = plan.find(onDevice);
      if (!local || !plan.some((a) => !onDevice(a))) return plan;
      try {
        const verdict = await router.assess(local.ref, localTurnFeatures(call2, contextWindowOf(local.ref, { probes })));
        assessed = { ref: local.ref, outcome: { turn: verdict.turn } };
        return verdict.skip ? plan.filter((a) => !onDevice(a)) : plan;
      } catch {
        return plan;
      }
    },
    onAttempt(record) {
      records.push(record);
    },
    settle(error) {
      if (!assessed || signal?.aborted) return;
      const local = records.find((r) => r.attempt.kind === "local" && r.attempt.ref === assessed.ref);
      const cloud = cloudResult(records, error);
      const outcome = {
        ...assessed.outcome,
        ...local ? { local: local.outcome === "served" ? "succeeded" : "failed" } : {},
        ...local && local.outcome !== "served" && records.some((r) => r.attempt.kind === "cloud") ? { fellBack: true } : {},
        ...cloud ? { cloud } : {}
      };
      if (submit && local?.outcome === "served" && verifiedLocalLabelOn()) {
        deferred.defer({ ...submit, ref: assessed.ref, outcome, record: (ref, o) => router.record(ref, o) });
        return;
      }
      void router.record(assessed.ref, outcome);
    }
  };
}

// src/localSuccess/localSuccessRouter.ts
import {
  InMemoryMlModels,
  LOCAL_SUCCESS_FEATURES as LOCAL_SUCCESS_FEATURES2,
  LOCAL_SUCCESS_TASK as LOCAL_SUCCESS_TASK2,
  LogisticModel,
  createMlRegistry,
  engineKey as engineKey2,
  fitLogistic,
  localSuccessExamples,
  runMlTask,
  trainMlTask
} from "@seanhogg/builderforce-memory-engine";

// src/localSuccess/localSuccessFederation.ts
import {
  LOCAL_SUCCESS_FEATURES,
  LOCAL_SUCCESS_TASK,
  buildMlHeadDelta,
  engineKey,
  localSuccessFeatures,
  mlHeadEntry,
  mlHeadTarget
} from "@seanhogg/builderforce-memory-engine";
var LOCAL_SUCCESS_TARGET = mlHeadTarget(LOCAL_SUCCESS_TASK.id);
var FEDERATE_MIN_NEW_OUTCOMES = 20;
var FEDERATE_MIN_INTERVAL_MS = 60 * 60 * 1e3;
var FLEET_REFRESH_MS = 60 * 60 * 1e3;
var FEDERATE_HOLDOUT_MAX = 32;
var DIM = LOCAL_SUCCESS_FEATURES.length;
var CLASSES = LOCAL_SUCCESS_TASK.output.labels.length;
var LOCAL_SUCCESS_PARAMS = DIM * CLASSES + CLASSES;
var ENGINE_KEY = engineKey(LOCAL_SUCCESS_TASK.engines[0]);
function zeroHead() {
  return { version: 0, params: new Array(LOCAL_SUCCESS_PARAMS).fill(0), evalLoss: null };
}
async function localSuccessScope(federation, callProjectId) {
  if (!federation) return void 0;
  let projectId = callProjectId;
  if (projectId == null) {
    try {
      projectId = await federation.project?.();
    } catch (error) {
      reportLocalSuccessFailure("pull", error);
      return void 0;
    }
  }
  return typeof projectId === "number" && Number.isInteger(projectId) && projectId > 0 ? { federation, projectId } : void 0;
}
function fleetRefreshDue(fleet, projectId, now) {
  return !fleet || fleet.projectId !== projectId || now - fleet.pulledAt >= FLEET_REFRESH_MS;
}
function headTrusted(head) {
  return !!head && head.holdoutLoss != null && head.holdoutLoss < Math.LN2;
}
function fleetHeadWins(local, fleet) {
  if (fleet.version <= 0 || fleet.evalLoss == null || fleet.evalLoss >= Math.LN2) return false;
  return !headTrusted(local) || fleet.evalLoss < local.holdoutLoss;
}
function pushDue(prev, next, ats, pushedAt, now) {
  if (!headTrusted(next)) return false;
  if (prev?.holdoutLoss != null && !(next.holdoutLoss < prev.holdoutLoss)) return false;
  if (pushedAt != null && now - pushedAt < FEDERATE_MIN_INTERVAL_MS) return false;
  const fresh = pushedAt == null ? ats.length : ats.filter((at) => at > pushedAt).length;
  return fresh >= FEDERATE_MIN_NEW_OUTCOMES;
}
function localSuccessContribution(base, trained, examples, samples) {
  const entry = mlHeadEntry(LOCAL_SUCCESS_TASK.id, ENGINE_KEY, base.version, base.params, { dim: DIM, classes: CLASSES });
  const tail = Math.min(FEDERATE_HOLDOUT_MAX, Math.floor(examples.length * (LOCAL_SUCCESS_TASK.train?.holdoutFraction ?? 0.2)));
  const holdout = examples.slice(examples.length - tail).map((e) => ({
    x: localSuccessFeatures(e.input),
    y: e.label,
    ...e.weight != null && e.weight !== 1 ? { w: e.weight } : {}
  }));
  return { ...buildMlHeadDelta(entry, trained, samples, `ml head ${LOCAL_SUCCESS_TASK.id}`), holdout };
}
function parseFleetHead(raw) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw;
  if (typeof r.version !== "number" || !Number.isInteger(r.version) || r.version <= 0) return null;
  if (!Array.isArray(r.params) || r.params.length !== LOCAL_SUCCESS_PARAMS || !r.params.every((p) => typeof p === "number" && Number.isFinite(p))) return null;
  const evalLoss = typeof r.evalLoss === "number" && Number.isFinite(r.evalLoss) ? r.evalLoss : null;
  return { version: r.version, params: r.params, evalLoss };
}
function parseFleetBase(raw) {
  if (!raw || typeof raw !== "object") return void 0;
  const f = raw;
  if (typeof f.projectId !== "number" || typeof f.pulledAt !== "number" || typeof f.version !== "number" || !Number.isInteger(f.version) || f.version < 0) return void 0;
  if (!Array.isArray(f.params) || f.params.length !== LOCAL_SUCCESS_PARAMS || !f.params.every((p) => typeof p === "number" && Number.isFinite(p))) return void 0;
  return { projectId: f.projectId, version: f.version, params: f.params, evalLoss: typeof f.evalLoss === "number" ? f.evalLoss : null, pulledAt: f.pulledAt };
}
function createLocalSuccessFederation(request, opts = {}) {
  return {
    async push(projectId, contribution) {
      await request(`/api/projects/${projectId}/evermind/learn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(contribution)
      });
    },
    async pull(projectId) {
      return parseFleetHead(await request(`/api/projects/${projectId}/evermind/ml-head?target=${encodeURIComponent(LOCAL_SUCCESS_TARGET)}`));
    },
    ...opts.project ? { project: opts.project } : {}
  };
}

// src/localSuccess/localSuccessRouter.ts
var LOCAL_SKIP_CONFIDENCE = 0.8;
var LOCAL_SKIP_EXPLORE = 0.1;
var LOCAL_SUCCESS_HISTORY = 300;
function scopedLocalSuccessRouter(router, scope) {
  if (!scope) return router;
  return {
    assess: (ref, base) => router.assess(ref, base, scope),
    record: (ref, outcome) => router.record(ref, outcome, scope)
  };
}
function shareOf(value, fallback) {
  const v = typeof value === "function" ? value() : value;
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1 ? v : fallback;
}
var registry = createMlRegistry();
var ENGINE_KEY2 = engineKey2(LOCAL_SUCCESS_TASK2.engines[0]);
var DIM2 = LOCAL_SUCCESS_FEATURES2.length;
var CLASSES2 = LOCAL_SUCCESS_TASK2.output.labels.length;
function parseSnapshot(raw) {
  const empty = { v: 1, outcomes: [] };
  if (!raw || typeof raw !== "object" || raw.v !== 1) return empty;
  const s = raw;
  const outcomes = Array.isArray(s.outcomes) ? s.outcomes.filter((o) => !!o && typeof o.ref === "string" && !!o.turn && typeof o.turn === "object") : [];
  const head = s.head && Array.isArray(s.head.params) && s.head.params.length === DIM2 * CLASSES2 + CLASSES2 ? s.head : void 0;
  const fleet = parseFleetBase(s.fleet);
  return {
    v: 1,
    outcomes: outcomes.slice(-LOCAL_SUCCESS_HISTORY),
    ...head ? { head } : {},
    ...fleet ? { fleet } : {},
    ...typeof s.pushedAt === "number" ? { pushedAt: s.pushedAt } : {}
  };
}
function logisticFrom(params) {
  const model = new LogisticModel(DIM2, CLASSES2);
  model.importParams(params);
  return model;
}
function modelsFor(params) {
  const models = new InMemoryMlModels();
  models.set(LOCAL_SUCCESS_TASK2.id, ENGINE_KEY2, logisticFrom(params));
  return models;
}
function warmStartTask(params) {
  return {
    ...LOCAL_SUCCESS_TASK2,
    train: { ...LOCAL_SUCCESS_TASK2.train, fit: (samples) => fitLogistic(samples, { classes: CLASSES2 }, logisticFrom(params)) }
  };
}
var trusted = headTrusted;
function priorRate(outcomes, ref) {
  let ran = 0;
  let ok = 0;
  for (const o of outcomes) {
    if (o.ref !== ref || !o.local) continue;
    ran++;
    if (o.local === "succeeded") ok++;
  }
  return ran > 0 ? ok / ran : void 0;
}
function createLocalSuccessRouter(store, opts = {}) {
  const random = opts.random ?? Math.random;
  const now = opts.now ?? Date.now;
  let snapshot = { v: 1, outcomes: [] };
  let models = null;
  const loaded = (async () => {
    try {
      snapshot = parseSnapshot(await store.load());
      models = snapshot.head ? modelsFor(snapshot.head.params) : null;
    } catch (e) {
      reportLocalSuccessFailure("load", e);
    }
  })();
  let writes = loaded;
  let pulling = false;
  let pullRetryAt = 0;
  return {
    async assess(ref, base, scope) {
      await loaded;
      if (scope) refreshFleet(scope);
      const prior = priorRate(snapshot.outcomes, ref);
      const turn = { ...base, ...prior != null ? { priorLocalSuccessRate: prior } : {} };
      if (!models || !trusted(snapshot.head)) return { turn, skip: false, probability: null };
      try {
        const { output } = await runMlTask(LOCAL_SUCCESS_TASK2.id, turn, { registry, mode: "local-only", models });
        const skipConfidence = shareOf(opts.skipConfidence, LOCAL_SKIP_CONFIDENCE);
        const explore = shareOf(opts.explore, LOCAL_SKIP_EXPLORE);
        const skip = 1 - output.probability > skipConfidence && random() >= explore;
        return { turn, skip, probability: output.probability };
      } catch {
        return { turn, skip: false, probability: null };
      }
    },
    record(ref, outcome, scope) {
      const done = writes.then(() => append(ref, outcome, scope)).catch((e) => reportLocalSuccessFailure("record", e));
      writes = done;
      return done;
    }
  };
  function refreshFleet(scope) {
    if (pulling || now() < pullRetryAt || !fleetRefreshDue(snapshot.fleet, scope.projectId, now())) return;
    pulling = true;
    writes = writes.then(async () => adopt(scope.projectId, await scope.federation.pull(scope.projectId) ?? zeroHead())).catch(pullFailed).finally(() => {
      pulling = false;
    });
  }
  function pullFailed(reason) {
    pullRetryAt = now() + FLEET_REFRESH_MS;
    reportLocalSuccessFailure("pull", reason);
  }
  async function adopt(projectId, pulled) {
    const wins = fleetHeadWins(snapshot.head, pulled);
    snapshot = {
      ...snapshot,
      fleet: { ...pulled, projectId, pulledAt: now() },
      ...wins ? { head: { params: pulled.params, holdoutLoss: pulled.evalLoss, samples: 0 } } : {}
    };
    if (wins) models = modelsFor(pulled.params);
    await persist();
  }
  async function persist() {
    try {
      await store.save(snapshot);
    } catch (e) {
      reportLocalSuccessFailure("save", e);
    }
  }
  function pushRefused(reason) {
    if (snapshot.fleet) snapshot = { ...snapshot, fleet: { ...snapshot.fleet, pulledAt: 0 } };
    reportLocalSuccessFailure("push", reason);
  }
  async function append(ref, outcome, scope) {
    const outcomes = [...snapshot.outcomes, { ...outcome, ref, at: now() }].slice(-LOCAL_SUCCESS_HISTORY);
    const examples = localSuccessExamples(outcomes);
    const fleet = snapshot.fleet;
    const prev = snapshot.head;
    const fresh = new InMemoryMlModels();
    let head;
    let nextModels = null;
    try {
      const fit = await trainMlTask(fleet ? warmStartTask(fleet.params) : LOCAL_SUCCESS_TASK2, examples, {
        models: fresh,
        classical: { logistic: { classes: CLASSES2 } }
      });
      const params = fit?.predictor.exportParams?.();
      if (fit && params) {
        head = { params: Array.from(params), holdoutLoss: fit.holdoutLoss, samples: fit.samples };
        nextModels = fresh;
      }
    } catch {
      head = snapshot.head;
      nextModels = models;
    }
    snapshot = {
      v: 1,
      outcomes,
      ...head ? { head } : {},
      ...snapshot.fleet ? { fleet: snapshot.fleet } : {},
      ...snapshot.pushedAt != null ? { pushedAt: snapshot.pushedAt } : {}
    };
    models = nextModels;
    if (scope && head && head !== prev && fleet && fleet.projectId === scope.projectId && pushDue(prev, head, outcomes.map((o) => o.at), snapshot.pushedAt, now())) {
      snapshot = { ...snapshot, pushedAt: now() };
      void scope.federation.push(scope.projectId, localSuccessContribution(fleet, head.params, examples, head.samples)).catch(pushRefused);
    }
    await persist();
  }
}
function webStorageLocalSuccessStore(key = "bf.ml.run.local-success") {
  return {
    load() {
      try {
        const raw = globalThis.localStorage?.getItem(key);
        return raw ? JSON.parse(raw) : void 0;
      } catch {
        return void 0;
      }
    },
    save(snapshot) {
      try {
        globalThis.localStorage?.setItem(key, JSON.stringify(snapshot));
      } catch (e) {
        reportLocalSuccessFailure("save", e);
      }
    }
  };
}
var routers = /* @__PURE__ */ new WeakMap();
function localSuccessRouterFor(store, tuning = {}) {
  let r = routers.get(store);
  if (!r) {
    r = createLocalSuccessRouter(store, tuning);
    routers.set(store, r);
  }
  return r;
}

// src/hostModelStream.ts
var NO_ACCOUNTS = { accounts: [] };
function accountsUnavailable(error) {
  console.warn(`Hybrid: connected accounts unavailable for this call (${error instanceof Error ? error.message : String(error)})`);
  return NO_ACCOUNTS;
}
function byoOrderQuery(call2) {
  const projectId = call2.metadata?.projectId;
  return {
    ...call2.role ? { role: call2.role } : {},
    ...typeof projectId === "number" ? { projectId } : {},
    ...call2.arcStage ? { arcStage: call2.arcStage } : {},
    agentic: (call2.tools?.length ?? 0) > 0
  };
}
var handoffFit = createHandoffFit();
function createHostModelStream(input) {
  const resolvePin = input.localPin ?? pageRuntimePin;
  const resolveLocal = (ref) => {
    const found = resolvePin(ref);
    if (!found) return null;
    const remap = remapBuiltInPin(ref, found);
    if (remap) input.onFallback?.({ from: ref, to: remap.ref, code: "PIN_REMAPPED", reason: "PIN_REMAPPED" });
    return { pin: remap?.pin ?? found, ref: remap?.ref ?? ref, remapped: remap !== null };
  };
  const fit = input.fit ?? handoffFit;
  return async (callOpts, handlers = {}) => {
    const mode = await input.mode?.() ?? "hybrid";
    const localOnly = mode === "local-only";
    const hostPin = await input.pinned?.() ?? null;
    const opts = localOnly ? onDeviceOnly(callOpts) : callOpts;
    const pick = localOnly ? hostPin && runsOnDevice(hostPin) ? hostPin : null : hostPin ?? (opts.modelStrict && opts.model ? opts.model : null);
    const byoPool = !localOnly && opts.routingMode === "byo_pool";
    if (mode === "specific" && !pick && !byoPool) throw new Error(NO_SPECIFIC_MODEL);
    const cloud = localOnly ? null : await input.cloud();
    const signedIn = !localOnly && (input.signedIn ? await input.signedIn() : cloud !== null);
    const noModel = localOnly || signedIn ? NO_LOCAL_MODEL : NOT_SIGNED_IN;
    const readAccounts = async (call2) => input.accounts ? input.accounts(byoOrderQuery(call2)).catch(accountsUnavailable) : NO_ACCOUNTS;
    const localFirst = (probes, { accounts, freeFirst }, onAttempt = input.onAttempt, gate) => createLocalFirstStream({
      probes,
      ...accounts.length > 0 ? { accounts } : {},
      ...freeFirst !== void 0 ? { freeFirst } : {},
      cloud,
      fit,
      noModel,
      ...input.fetch ? { fetch: input.fetch } : {},
      ...onAttempt ? { onAttempt } : {},
      ...gate ? { gate } : {}
    });
    const auto = async (call2, h) => {
      const localRef = call2.model;
      const local2 = localRef ? resolveLocal(localRef) : null;
      if (local2 && localRef) {
        return createLocalStream(local2.pin.endpoint, local2.pin.model, input.fetch, { ref: local2.ref, cloud, fit })(
          local2.remapped ? { ...call2, model: local2.ref } : call2,
          h
        );
      }
      const probes = input.probes ? await input.probes() : [];
      const accounts = mode === "hybrid" ? await readAccounts(call2) : NO_ACCOUNTS;
      if (probes.length === 0 && accounts.accounts.length === 0) {
        if (!cloud) throw new Error(noModel);
        return cloud(call2, h);
      }
      const learned = mode === "hybrid" && cloud && input.localSuccess ? hybridLocalSuccessTurn(
        scopedLocalSuccessRouter(
          localSuccessRouterFor(input.localSuccess, input.localSuccessTuning),
          signedIn ? await localSuccessScope(input.localSuccessFederation, call2.metadata?.projectId) : void 0
        ),
        probes,
        call2.signal
      ) : null;
      const onAttempt = learned || input.onAttempt ? (record) => {
        learned?.onAttempt(record);
        input.onAttempt?.(record);
      } : void 0;
      const stream = localFirst(probes, accounts, onAttempt, learned?.gate);
      if (!learned) return stream(call2, h);
      try {
        const result = await stream(call2, h);
        learned.settle();
        return result;
      } catch (err) {
        learned.settle(err);
        throw err;
      }
    };
    const strict = mode === "specific";
    if (!pick) {
      if (isAccountPoolCall(opts)) {
        const accounts = await readAccounts(opts);
        if (accounts.accounts.length > 0) return localFirst([], accounts)(opts, handlers);
      }
      if (strict) {
        if (!cloud) throw new Error(noModel);
        return cloud(opts, handlers);
      }
      return auto(opts, handlers);
    }
    const local = resolveLocal(pick);
    const pickRef = local?.ref ?? pick;
    const pinOpts = local?.remapped && opts.model === pick ? { ...opts, model: pickRef } : opts;
    const pinned = (h) => {
      if (local) {
        return createLocalStream(local.pin.endpoint, local.pin.model, input.fetch, { ref: pickRef, cloud: strict ? null : cloud, fit })(pinOpts, h);
      }
      if (isLocalModelRef(pick) || !cloud) throw new Error(isLocalModelRef(pick) ? NO_LOCAL_MODEL : noModel);
      return cloud({ ...opts, model: pick, modelStrict: strict }, h);
    };
    if (strict) return pinned(handlers);
    if (!local && (isLocalModelRef(pick) || !cloud)) return auto(unpicked(opts), handlers);
    const policy = local ? void 0 : await input.failoverPolicy?.({ model: pickRef, ...opts.routingMode ? { routingMode: opts.routingMode } : {} });
    return pickThenAuto(pinned, () => auto(unpicked(opts), handlers), handlers, opts.signal, {
      from: pickRef,
      local: !!local,
      ...input.onFallback ? { onFallback: input.onFallback } : {},
      ...policy ? { policy } : {},
      ...policy && cloud ? { viaModel: (model, h) => cloud({ ...opts, model, modelStrict: true }, h) } : {},
      ...opts.conversationKey !== void 0 ? { conversationKey: opts.conversationKey } : {}
    });
  };
}
function unpicked(opts) {
  const { modelStrict: _strict, model: _model, routingMode: _routing, ...rest } = opts;
  return rest;
}
function onDeviceOnly(opts) {
  const offDevice = !!opts.model && !runsOnDevice(opts.model);
  if (!offDevice && (opts.routingMode ?? "auto") === "auto") return opts;
  const { modelStrict: _strict, model, ...rest } = opts;
  return { ...rest, ...offDevice || !model ? {} : { model }, routingMode: "auto" };
}

// src/inferenceModeForModelPick.ts
function inferenceModeForModelPick(current, selection, options = {}) {
  if (selection.mode === "model" && runsOnDevice(selection.model)) return current === "local-only" ? null : "local-only";
  if (current === "local-only" && options.undecided) return null;
  if (selection.mode === "auto") return current === "hybrid" ? null : "hybrid";
  return current === "specific" ? null : "specific";
}

// src/workspaceParkDiagnostics.ts
function isWorkspaceParkedRun(diagnostics, conversationError) {
  return !!diagnostics?.workspacePark && !!conversationError?.trim();
}
var isoOf = (since) => {
  const date = new Date(since);
  return Number.isNaN(date.getTime()) ? String(since) : date.toISOString();
};
var httpSuffix = (park) => park.status !== void 0 ? ` (HTTP ${park.status})` : "";
function workspaceParkLine(park) {
  return `- Workspace tenant (selected): #${park.tenantId} \u2014 PARKED since ${isoOf(park.since)}: ${park.reason}${httpSuffix(park)}; key acts as #${park.keyTenantId}, so requests for #${park.tenantId} are not sent`;
}
function workspaceParkSignal(park) {
  const effect = `every platform request for workspace #${park.tenantId} (identity, tool catalog, policy gates, chat turns) is refused before it is sent, so the panel shows no tools and runs fail`;
  if (park.reason === "editor_key_required") {
    return `\u26A0\uFE0F Workspace #${park.tenantId} is PARKED: the editor key only acts in its own workspace (#${park.keyTenantId})${httpSuffix(park)}, so ${effect}. REMEDY: sign in again to work in #${park.tenantId}, or switch to workspace #${park.keyTenantId}.`;
  }
  if (park.reason === "sign_in_required") {
    return `\u26A0\uFE0F Workspace #${park.tenantId} is PARKED: the session was refused and could not be refreshed${httpSuffix(park)}, so ${effect}. It will NOT recover by itself. REMEDY: sign in again.`;
  }
  const why = park.reason === "unreachable" ? "the server did not answer" : "the server answered with something that is not a workspace token";
  return `\u26A0\uFE0F Workspace #${park.tenantId} is PARKED: re-scoping the token to it failed (${why}${httpSuffix(park)}), so ${effect}. The host retries automatically; the base connection itself is not what failed. REMEDY: switch to workspace #${park.keyTenantId} until it answers.`;
}

// src/modelIdentity.ts
var BUILDERFORCE_PRODUCT_NAME = {
  free: "Builderforce Free",
  pro: "Builderforce PRO"
};
var DEFAULT_MODEL_IDENTITY = { product: "free", canChoose: false };
function productModelName(identity) {
  return BUILDERFORCE_PRODUCT_NAME[(identity ?? DEFAULT_MODEL_IDENTITY).product];
}
function productForPlan(isPaid) {
  return isPaid ? "pro" : "free";
}
var USER_CONFIGURED_PREFIXES = ["project_evermind:", "tenant_model:", "local/"];
function isUserConfiguredModelRef(model) {
  return typeof model === "string" && USER_CONFIGURED_PREFIXES.some((p) => model.startsWith(p));
}
function revealsModelId(identity, account) {
  if (account === "own") return true;
  return (identity ?? DEFAULT_MODEL_IDENTITY).canChoose;
}
function displayModelName(model, identity, opts) {
  const id = typeof model === "string" ? model.trim() : "";
  if (!id) return productModelName(identity);
  if (isUserConfiguredModelRef(id)) return id;
  return revealsModelId(identity, opts?.account) ? id : productModelName(identity);
}
function viewerTier(signedIn, isPaid) {
  if (!signedIn) return "signedOut";
  return isPaid ? "paid" : "free";
}
function viewerTierFromIdentity(signedIn, identity) {
  return viewerTier(signedIn, (identity ?? DEFAULT_MODEL_IDENTITY).product === "pro");
}
function tierAllowsSelection(tier, selection, byoIds) {
  if (tier === "paid") return true;
  if (selection.mode === "auto") return tier === "free";
  if (selection.mode === "byo_pool") return tier === "free";
  if (selection.model.startsWith("local/")) return true;
  return tier === "free" && !!byoIds?.has(selection.model);
}

// src/modelChoice.ts
var PROJECT_EVERMIND_MODEL_PREFIX = "project_evermind:";
function routingModeForSelection(selection) {
  return selection.mode === "byo_pool" ? "byo_pool" : void 0;
}
var DEFAULT_MODEL_CHOICE_LABELS = {
  categoryAuto: "Auto",
  categoryByo: "BYO",
  categoryFree: "Free",
  categoryPlan: "Plan",
  categoryPaid: "Paid",
  categoryConfigured: "Configured",
  autoDetail: "Routed per turn \u2014 your connected accounts first, then your plan.",
  poolLabel: "BYO pool",
  poolDetail: "Tries your connected accounts in the order configured in Account settings.",
  freeDetail: "Free \xB7 included with BuilderForce",
  planDetail: "Included with your BuilderForce plan",
  paidDetail: "Premium \u2014 metered at cost + 1\xA2 per request",
  paidCostDetail: "{input} input / {output} output per 1M tokens + $0.01 per request",
  byoDetail: "Billed to your own {vendor} account \u2014 no plan credit used.",
  configuredDetail: "Saved workspace LLM configuration",
  categoryLocal: "On this device",
  localDetail: "Runs on this machine via {runtime} \u2014 no plan usage, works offline.",
  hostedTip: "Sent to {vendor} with your own account from this machine. The model does not run here.",
  evermindLabel: "Project Evermind",
  evermindDetail: "Your project's own learned Evermind model."
};
var BYO_VENDOR_LABELS = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  "kimi-code": "Kimi Code",
  moonshot: "Moonshot AI",
  google: "Google",
  meta: "Meta",
  xai: "xAI",
  mistral: "Mistral",
  deepseek: "DeepSeek"
};
function byoVendorLabel(vendor) {
  return BYO_VENDOR_LABELS[vendor] ?? vendor.replace(/^./, (ch) => ch.toUpperCase());
}
function perMillionUsd(rate) {
  return `$${(rate * 1e6).toFixed(2)}`;
}
function premiumCostLabel(pricing, template) {
  return template.replace("{input}", perMillionUsd(pricing.prompt)).replace("{output}", perMillionUsd(pricing.completion));
}
var MODEL_CATEGORIES = ["auto", "local", "byo", "free", "plan", "paid", "configured"];
function modelCategoryLabel(category, labels) {
  switch (category) {
    case "auto":
      return labels.categoryAuto;
    case "byo":
      return labels.categoryByo;
    case "free":
      return labels.categoryFree;
    case "plan":
      return labels.categoryPlan;
    case "paid":
      return labels.categoryPaid;
    case "configured":
      return labels.categoryConfigured;
    case "local":
      return labels.categoryLocal;
  }
}
function buildModelItems(options, labels, identity = DEFAULT_MODEL_IDENTITY) {
  const items = [
    { key: "auto", label: productModelName(identity), detail: labels.autoDetail, category: "auto", selection: { mode: "auto" } }
  ];
  const normalized = (value) => typeof value === "string" ? { id: value } : value;
  const seen = /* @__PURE__ */ new Set();
  const add = (id, label, detail, category, title) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    items.push({ key: `model:${id}`, label, detail, category, selection: { mode: "model", model: id }, ...title ? { title } : {} });
  };
  const hosted = [];
  for (const model of options.local ?? []) {
    if (runsOnDevice(model.id)) add(model.id, model.label, labels.localDetail.replace("{runtime}", model.runtime), "local");
    else hosted.push(model);
  }
  for (const value of options.free) {
    const model = normalized(value);
    add(model.id, model.id, model.cost ?? labels.freeDetail, "free");
  }
  const free = new Set(options.free.map((value) => normalized(value).id));
  for (const value of options.plan) {
    const model = normalized(value);
    if (!free.has(model.id)) add(model.id, model.id, model.cost ?? labels.planDetail, "plan");
  }
  for (const value of options.paid) {
    const model = normalized(value);
    add(model.id, model.id, model.cost ?? labels.paidDetail, "paid");
  }
  if (options.byo.length && options.byoPool !== false) {
    items.push({ key: "byo_pool", label: labels.poolLabel, detail: labels.poolDetail, category: "byo", selection: { mode: "byo_pool" } });
  }
  for (const model of hosted) {
    add(model.id, model.label, labels.byoDetail.replace("{vendor}", model.runtime), "byo", labels.hostedTip.replace("{vendor}", model.runtime));
  }
  for (const model of options.byo) {
    add(model.id, model.id, model.cost ?? labels.byoDetail.replace("{vendor}", byoVendorLabel(model.vendor)), "byo");
  }
  for (const model of options.configured ?? []) add(model.id, model.label, model.id, "configured");
  return items;
}
function withReadyPageModels(options, rows) {
  const ready = (rows ?? []).filter((row) => row.state === "ready");
  if (ready.length === 0) return options;
  return {
    ...options,
    local: [
      ...options.local ?? [],
      ...ready.map((row) => {
        const named = localModelLabel(row, row.runtime);
        return { id: row.ref, label: row.label, runtime: named === row.label ? localRuntime(row.runtime).label : named };
      })
    ]
  };
}
function activeModelKey(selection) {
  return selection.mode === "model" ? `model:${selection.model}` : selection.mode;
}
function filterModelItems(items, labels, query, category) {
  const needle = query.trim().toLowerCase();
  return items.filter((item) => (category === "all" || item.category === category) && (!needle || `${item.label} ${item.detail} ${modelCategoryLabel(item.category, labels)}`.toLowerCase().includes(needle)));
}
function modelInUse(selection, items, labels, effective, identity = DEFAULT_MODEL_IDENTITY) {
  const routed = { name: productModelName(identity), detail: labels.autoDetail };
  const resolve = (model) => {
    const item = items.find((entry) => entry.key === `model:${model}`);
    if (model.startsWith(PROJECT_EVERMIND_MODEL_PREFIX)) {
      return { name: labels.evermindLabel, detail: labels.evermindDetail };
    }
    const local = parseLocalModelRef(model);
    if (local) {
      const runtime = localRuntime(local.provider);
      return item ? { name: item.label, detail: item.detail } : {
        name: localCatalogModel(model)?.label ?? local.model,
        detail: runtime.onDevice ? labels.localDetail.replace("{runtime}", runtime.label) : labels.byoDetail.replace("{vendor}", runtime.label)
      };
    }
    if (!revealsModelId(identity)) return routed;
    return item ? { name: item.label, detail: item.detail } : { name: model, detail: labels.autoDetail };
  };
  if (selection.mode === "model") return resolve(selection.model);
  if (selection.mode === "byo_pool") return { name: labels.poolLabel, detail: labels.poolDetail };
  if (effective) return resolve(effective);
  return routed;
}

// src/chatDiagnosticsAccount.ts
function classifyModelFunding(model, surface2) {
  if (!model) return "auto";
  if (model.startsWith(PROJECT_EVERMIND_MODEL_PREFIX)) return "evermind";
  const byo = (surface2?.byo?.models ?? []).find((m) => m.id === model);
  if (byo?.vendor) return `byo:${byo.vendor}`;
  if ((surface2?.data ?? []).some((m) => m.id === model)) return "plan";
  return "premium";
}
var METER_LABEL = {
  ai_credits: "AI credits",
  ingestion: "Data ingested",
  error_events: "Error events",
  outbound_fetches: "Web fetches",
  cloud_runs: "Cloud runs"
};
function fmtMeterValue(value, unit) {
  if (value < 0) return "\u221E";
  if (unit !== "bytes") return value.toLocaleString("en-US");
  if (value < 1024) return `${value} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = value / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} ${units[i]}`;
}
function fmtMeter(m) {
  const label = METER_LABEL[m.key] ?? m.key;
  if (m.unlimited) return `${label}: ${fmtMeterValue(m.used, m.unit)} used (unlimited)`;
  return `${label}: ${fmtMeterValue(m.used, m.unit)} / ${fmtMeterValue(m.limit, m.unit)} (${m.percentUsed}%) \xB7 ${fmtMeterValue(m.remaining, m.unit)} left`;
}
function tokenMeter(a) {
  return (a?.meters ?? []).find((m) => m.key === "ai_credits");
}
function allowanceState(meter) {
  if (!meter || meter.unlimited) return "ok";
  if (meter.remaining <= 0) return "exhausted";
  return meter.percentUsed >= 80 ? "warn" : "ok";
}
function usd(n2) {
  return String.fromCharCode(36) + n2.toFixed(n2 >= 1 ? 2 : 4);
}
function formatChatSpend(spend) {
  if (!spend?.spend) return null;
  const s = spend.spend;
  const saved = spend.saved;
  const savedBit = saved && (saved.measuredUsd > 0 || saved.estimatedUsd > 0) ? ` \xB7 saved ${usd(saved.measuredUsd)} measured / ${usd(saved.estimatedUsd)} estimated (${saved.tokensSaved.toLocaleString("en-US")} tok)` : "";
  const unpriced = s.unpricedTokens > 0 ? ` \xB7 ${s.unpricedTokens.toLocaleString("en-US")} tok unpriced` : "";
  return `- This chat's cost: platform ${usd(s.platformUsd)} \xB7 your key ${usd(s.yourKeyUsd)} \xB7 total ${usd(s.totalUsd)} \xB7 ${s.promptTokens.toLocaleString("en-US")} prompt + ${s.completionTokens.toLocaleString("en-US")} completion tok \xB7 ${s.requests} request(s)${unpriced}${savedBit}`;
}

// src/chatDiagnosticsRuns.ts
var MAX_RUNS_LISTED = 10;
function dispatcherGloss(submittedBy) {
  if (submittedBy.startsWith("user:")) return "a human pressed Run";
  if (submittedBy.startsWith("system:lane-auto")) return "board autonomy, not this conversation";
  if (submittedBy.startsWith("system:coordinator")) return "the manager's coordination pass";
  if (submittedBy.startsWith("manager:")) return "the manager";
  if (submittedBy.includes("lane-approver")) return "a lane approver";
  if (submittedBy.startsWith("system:auto-exec")) return autoExecGloss(submittedBy);
  return "unrecognised dispatcher";
}
function autoExecGloss(submittedBy) {
  const rest = submittedBy.slice("system:auto-exec".length).replace(/^:/, "");
  const [kind, ...roleParts] = rest.split(":").filter(Boolean);
  const role = roleParts.join(":");
  if (kind === "producer") return role ? `board autonomy, producing as ${role}` : "board autonomy (auto-exec producer)";
  if (kind === "reviewer") return role ? `board autonomy, reviewing as ${role}` : "board autonomy (auto-exec reviewer)";
  return "board autonomy (auto-exec)";
}
function executorGloss(executor, sandbox) {
  if (executor === "on-prem") return "on-prem machine (real shell, the machine's own clone)";
  if (sandbox === "container") return "cloud, container sandbox (real shell + clone \u2014 can build, type-check and test)";
  if (sandbox === "actions" || executor === "github_actions") return "cloud, GitHub Actions sandbox (the repo's own runner)";
  if (sandbox === "none") return "cloud, NO sandbox (edits over the git API; cannot build or test)";
  if (executor === "container") return "container (real shell + local clone \u2014 can build, type-check and test)";
  if (executor === "durable") return "durable (serverless, NO shell \u2014 edits over the git API; cannot build or test)";
  return "executor not recorded";
}
function runHasShell(run) {
  if (run.sandbox) return run.sandbox !== "none";
  if (run.executor === "durable") return false;
  if (run.executor === "container" || run.executor === "on-prem" || run.executor === "github_actions") return true;
  return null;
}
function shortTime(iso) {
  if (!iso) return "\u2014";
  return iso.length >= 16 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso;
}
function runHistoryLines(runs, sessionWork) {
  if (!runs) {
    return [`- Execution history: not gathered (this surface did not read the chat's runs \u2014 absent is NOT the same as "nothing ran")`];
  }
  if (runs.linkedRunnableTickets === 0 && runs.runs.length === 0) {
    return ["- Execution history: this snapshot shows zero linked runnable tickets and zero runs. Recent local work and ticket links may appear separately in the trace."];
  }
  if (runs.runs.length === 0 && sessionWork > 0) {
    return [
      `- Execution history: self-served. The snapshot shows zero runs for ${runs.linkedRunnableTickets} linked runnable ticket(s). The trace records ${sessionWork} successful local work calls.`
    ];
  }
  if (runs.runs.length === 0) {
    return [
      `- Execution history: ZERO runs against ${runs.linkedRunnableTickets} linked runnable ticket(s). No cloud agent has ever been dispatched for this chat \u2014 any code that changed was changed by the session itself.`
    ];
  }
  const out = [];
  out.push(
    `- Execution history (${runs.runs.length} run(s) over ${runs.linkedRunnableTickets} linked runnable ticket(s), newest first) \xB7 started by: ${runs.dispatchers.map((dsp) => `${dsp} (${dispatcherGloss(dsp)})`).join(", ")}`
  );
  const executors = runs.executors ?? [];
  if (executors.length > 0) {
    out.push(`  - ran on: ${executors.map((e) => executorGloss(e)).join("; ")}`);
  }
  for (const run of runs.runs.slice(0, MAX_RUNS_LISTED)) {
    const who = run.agentName?.trim() || run.agentRef || "no agent recorded";
    const ticket = `#${run.taskId}${run.taskTitle ? ` "${run.taskTitle}"` : ""}`;
    const produced = run.produced === true ? " \xB7 produced output" : run.produced === false ? " \xB7 produced NOTHING" : "";
    const failed2 = run.errorMessage ? ` \xB7 ${run.errorMessage}` : "";
    const where = run.hostName ? ` \xB7 on on-prem "${run.hostName}"` : run.executor ? ` \xB7 on ${run.executor}${run.sandbox ? ` (sandbox: ${run.sandbox})` : ""}` : " \xB7 on ? (executor not recorded)";
    out.push(
      `  - run #${run.executionId} \xB7 ${who} \xB7 ${ticket} \xB7 ${run.status}${produced}${where} \xB7 by ${run.submittedBy}${run.source ? ` via ${run.source}` : ""} \xB7 ${shortTime(run.createdAt)}${run.completedAt ? ` \u2192 ${shortTime(run.completedAt)}` : ""}${failed2}`
    );
  }
  if (runs.runs.length > MAX_RUNS_LISTED) {
    out.push(`  - \u2026and ${runs.runs.length - MAX_RUNS_LISTED} earlier run(s) not listed.`);
  }
  return out;
}

// src/chatDiagnosticsSignals.ts
function fmtProject(id, name) {
  if (id == null) return "none";
  return name ? `${name} (#${id})` : `#${id}`;
}
var TASK_TERMINAL = /* @__PURE__ */ new Set(["done", "completed", "archived", "cancelled", "canceled"]);
var CEREMONY_TERMINAL = /* @__PURE__ */ new Set(["completed", "done", "closed", "cancelled", "canceled", "archived"]);
function linkedTicketIsOpen(ticket) {
  const status2 = ticket.status?.trim().toLowerCase();
  if (!status2) return false;
  switch (ticket.kind) {
    case "spec":
      return status2 !== "complete";
    case "roadmap":
      return status2 !== "shipped";
    case "task":
    case "gap":
    case "epic":
      return !TASK_TERMINAL.has(status2);
    case "retro":
    case "poker":
      return !CEREMONY_TERMINAL.has(status2);
    default:
      return false;
  }
}
function diagnosticsSignals(d) {
  const out = [];
  const ev = d.evermind;
  if (d.workspacePark) out.push(workspaceParkSignal(d.workspacePark));
  if (d.projectId == null || d.lastLearn?.reason === "not-attached") {
    const unattached = "\u26A0\uFE0F Chat is NOT attached to a project (chat.projectId is null). The learn gate keys on the CHAT's project, so this chat contributes NOTHING to any Evermind \u2014 even though the panel shows the selected project as connected.";
    if (d.selectedProjectId == null) {
      out.push(
        `${unattached} No project is selected in the sidebar either, so there was nothing for the chat to adopt \u2014 SELECT a project, then re-open the chat. (Not an adopt bug.)`
      );
    } else {
      out.push(
        `${unattached} A project IS selected (${fmtProject(d.selectedProjectId, d.selectedProjectName)}) and the chat still came up unattached, so the ADOPT path is the fault, not the selection \u2014 investigate the self-heal that binds an open chat to the active project.`
      );
    }
  } else if (d.selectedProjectId != null && d.selectedProjectId !== d.projectId) {
    out.push(
      `\u26A0\uFE0F Chat's project (#${d.projectId}) differs from the panel's selected project (#${d.selectedProjectId}). The Evermind panel reflects the SELECTED project; this chat feeds project #${d.projectId}. They are different models \u2014 compare the versions below.`
    );
  }
  if (ev && ev.version < 1) {
    out.push(
      `\u26A0\uFE0F The chat's project Evermind is UNSEEDED (v0). Until a base model is seeded (version \u2265 1) the gate returns "not-seeded" and no turn contributes. This is why a learn step can report v0.`
    );
  }
  if (ev && ev.version >= 1 && ev.mode !== "connected") {
    out.push(`\u26A0\uFE0F The chat's project Evermind is "${ev.mode}" (not connected) \u2014 read-only, so turns don't contribute.`);
  }
  if (d.lastLearn && d.lastLearn.learned && ev && ev.version >= 1 && ev.version < d.lastLearn.version) {
    out.push(
      `\u26A0\uFE0F Last turn's learn step evaluated v${d.lastLearn.version} but the chat's project head is v${ev.version} \u2014 BEHIND it. A queued learn only moves a head forward, so the learn step and the panel are resolving DIFFERENT projects/heads.`
    );
  }
  const pending = d.pendingQuestions ?? [];
  if (pending.length > 0) {
    out.push(
      `\u26A0\uFE0F ${pending.length} question(s) are PENDING a human answer \u2014 the run ended on an ask_user and the chat is blocked until they are answered: ${pending.slice(0, 3).map((q) => `"${q.text.slice(0, 120)}"`).join("; ")}${pending.length > 3 ? `; \u2026and ${pending.length - 3} more` : ""}`
    );
  }
  const agentCount = d.agents?.length ?? 0;
  if (agentCount === 0) {
    out.push("\u2139\uFE0F No agents are invited into this chat (chats.list_agents is empty), so dispatched agents post nothing back here.");
  }
  const runs = d.runs;
  const selfServed = (d.sessionWork ?? 0) > 0;
  if (runs && agentCount > 0 && runs.linkedRunnableTickets > 0 && runs.runs.length === 0 && selfServed) {
    out.push(
      `\u2139\uFE0F Self-served: the session recorded ${d.sessionWork} successful local work calls. The execution snapshot shows no dispatch for its ${runs.linkedRunnableTickets} runnable ticket(s).`
    );
  } else if (runs && agentCount > 0 && runs.linkedRunnableTickets > 0 && runs.runs.length === 0) {
    const names = (d.agents ?? []).map((a) => a.name?.trim() || a.agentRef).join(", ");
    out.push(
      `\u26A0\uFE0F ${agentCount} agent(s) are in this chat (${names}) and ZERO runs have ever been started against its ${runs.linkedRunnableTickets} runnable ticket(s). The work was filed and staffed on paper; nobody was dispatched. Anything that got done was done by this session itself. Start one with the \u25B6 control on a linked ticket, or ask in-chat for the agent to be dispatched.`
    );
  }
  if (runs && runs.runs.length > 0 && !runs.dispatchers.some((dsp) => dsp.startsWith("user:"))) {
    out.push(
      `\u2139\uFE0F Every run on this chat's tickets was started by ${runs.dispatchers.join(", ")} \u2014 none by a person pressing Run. This conversation has not dispatched anything itself.`
    );
  }
  const ran = runs?.runs ?? [];
  if (ran.length > 0) {
    const shellless = ran.filter((r) => runHasShell(r) === false);
    if (shellless.length === ran.length) {
      out.push(
        `\u26A0\uFE0F All ${ran.length} run(s) on this chat ran WITHOUT a sandbox shell: none of them could build, type-check or test the code they wrote. The run timeline's runtime.sandbox event says why (no container bound, the ticket's repository could not be cloned, or the sandbox failed to open).`
      );
    } else if (shellless.length > 0) {
      out.push(
        `\u2139\uFE0F ${shellless.length} of ${ran.length} run(s) ran without a sandbox shell and could not build or test their own output (runs ${shellless.slice(0, 5).map((r) => `#${r.executionId}`).join(", ")}).`
      );
    }
    const unknown = ran.filter((r) => r.executor == null && r.hostId == null);
    if (unknown.length === ran.length) {
      out.push(
        `\u2139\uFE0F No run on this chat recorded WHERE it executed. These predate the executor stamp, so "did it have a shell?" is unanswerable from here \u2014 read the runs' own tool audit.`
      );
    }
  }
  const hollow = (runs?.runs ?? []).filter((r) => r.produced === false && r.status === "completed");
  if (hollow.length > 0) {
    out.push(
      `\u26A0\uFE0F ${hollow.length} run(s) on this chat COMPLETED without producing anything \u2014 no commit, PR, merge or lane move (runs ${hollow.slice(0, 5).map((r) => `#${r.executionId}`).join(", ")}). A green run that shipped nothing is not progress; read those runs' output before dispatching the same work again.`
    );
  }
  const open2 = (d.tickets ?? []).filter(linkedTicketIsOpen);
  if (open2.length > 0) {
    const shown = open2.slice(0, 8);
    out.push(
      `\u26A0\uFE0F ${open2.length} linked ticket(s) are still open. The session percent is the weighted mean of every linked ticket \u2014 a completed run does not close a spec, roadmap, epic or gap, and a ticket whose acceptance is unmet must not be flipped to done to make that percent read 100.`
    );
    for (const tk of shown) {
      const title = tk.label ? ` "${tk.label}"` : "";
      out.push(`\u2139\uFE0F Still open: ${tk.kind} #${tk.ref}${title} (${tk.status}).`);
    }
    if (open2.length > shown.length) {
      out.push(`\u2139\uFE0F \u2026and ${open2.length - shown.length} more open linked ticket(s).`);
    }
  }
  const tools = d.tools;
  if (tools && !tools.loading) {
    if (tools.error) {
      out.push(
        `\u26A0\uFE0F The MCP tool catalog FAILED to load (${tools.error}), so the Brain has ${tools.count} tools and cannot fetch project data. Turns will say "I don't have that data" or announce a tool call and stop \u2014 with 0 tool calls in the trace. This is a wiring fault, not a model fault.`
      );
    } else if (tools.count === 0) {
      out.push(
        '\u26A0\uFE0F The model has ZERO tools registered, so it cannot read tasks, projects, or any platform data \u2014 every data question can only be answered from the prompt. Expect "I don\'t have that data" and 0 tool calls. Check that McpExtensionsBridge is mounted and `/llm/v1/mcp/tools` returns a catalog.'
      );
    } else if (tools.advertisedMin === 0) {
      out.push(
        `\u26A0\uFE0F A turn in this run was advertised ZERO tools even though ${tools.count} are registered \u2014 the per-turn relevance selection, not the catalog, is what left the model empty-handed. Any "I don't have that data" answer on that turn is a selection fault, not a model fault.`
      );
    }
  }
  const acct = d.account;
  const tokens = tokenMeter(acct);
  if (acct) {
    const free = acct.plan === "free";
    const noCard = acct.billingStatus === "none" || acct.billingStatus == null;
    const premium = acct.canUsePremiumModels === true;
    const mixed = acct.servedBy === "mixed";
    const ownFunded = acct.servedBy === "own" || !mixed && (acct.modelFunding ?? "").startsWith("byo:");
    if (free && noCard) {
      const expect = ["the smaller monthly credit allowance"];
      if (!premium) expect.push("no premium/frontier models");
      if (!ownFunded && !mixed) expect.push("turns funded by the shared free pool");
      const facts = [
        ...premium ? ["premium/frontier models ARE entitled on this tenant"] : [],
        ...ownFunded ? ["this chat's turns were paid by your own connected provider account, not the shared pool"] : [],
        ...mixed ? ["this chat's turns were served by more than one account (some by your own key, some by the shared pool)"] : []
      ];
      out.push(
        `\u2139\uFE0F Free plan with NO payment method on file. Expect ${expect.length > 1 ? `${expect.slice(0, -1).join(", ")}, and ${expect[expect.length - 1]}` : expect[0]} \u2014 none of this is a fault.` + (facts.length ? ` (${facts.join("; ")}.)` : "") + ` Adding a card (or connecting your own provider account) lifts ${expect.length === 3 ? "all three" : "these limits"}.`
      );
    } else if (free) {
      out.push(`\u2139\uFE0F Free plan \u2014 ${premium ? "premium/frontier models ARE entitled on this tenant" : "premium/frontier models are not entitled"} and the monthly credit allowance is the free tier's.`);
    }
    if (acct.billingStatus === "past_due") {
      out.push("\u26A0\uFE0F Billing status is past_due \u2014 plan entitlements may be suspended until payment succeeds, which reads as sudden model/quota downgrade.");
    }
    const tokenState = allowanceState(tokens);
    if (tokens && tokenState === "exhausted") {
      out.push(
        `\u26A0\uFE0F AI credit allowance is EXHAUSTED (${tokens.used.toLocaleString("en-US")} / ${tokens.limit.toLocaleString("en-US")} this period). The gateway returns 402 \`ai_credits_exhausted\` for paid models (Auto keeps working), so those turns fail or stop mid-answer until ${acct.resetsAt ?? "the period resets"}.`
      );
    } else if (tokens && tokenState === "warn") {
      out.push(
        `\u26A0\uFE0F AI credit allowance is ${tokens.percentUsed}% used (${tokens.remaining.toLocaleString("en-US")} left, resets ${acct.resetsAt ?? "at period end"}). Long turns may be cut off by the cap before the model finishes.`
      );
    }
    if (acct.modelFunding === "premium" && acct.canUsePremiumModels === false && !ownFunded) {
      out.push(
        `\u2139\uFE0F The shared plan does not cover the configured premium model "${acct.model}". See the run trace for the model served and any provider failure or fallback.`
      );
    }
    if ((acct.byoProviders?.length ?? 0) === 0 && free && !ownFunded) {
      out.push("\u2139\uFE0F No bring-your-own provider accounts connected, so every turn spends the plan allowance above. Connecting your own Claude/OpenAI account makes turns $0 against the plan.");
    }
  }
  return out;
}

// src/chatDiagnostics.ts
var MAX_LISTED_LINKED_TICKETS = 10;
function chatDiagnosticsSection(d) {
  return { id: "chat-diagnostics", lines: formatChatDiagnostics(d) };
}
function formatChatDiagnostics(d) {
  const lines = ["## Chat diagnostics"];
  if (d.surface) lines.push(`- Surface: ${d.surface} (where this CONVERSATION runs; where each dispatched RUN ran is under Execution history)`);
  if (d.versions && (d.versions.ui || d.versions.api || d.versions.uiBuildId)) {
    const buildId = d.versions.uiBuildId;
    const client = `${d.versions.ui ?? "unknown"}${buildId ? `+${buildId}` : ""}` + (d.versions.uiBuiltAt && d.versions.uiBuiltAt !== "dev" ? ` (built ${d.versions.uiBuiltAt})` : "");
    lines.push(`- Versions: client ${client} \xB7 API ${d.versions.api ?? "unknown"}`);
    if (buildId === "dev") {
      lines.push(
        '  - \u26A0\uFE0F Client build id is "dev" \u2014 this capture did NOT come from a packaged build, so its behaviour may not match any released artifact.'
      );
    } else if (d.versions.ui && !buildId) {
      lines.push(
        '  - \u26A0\uFE0F No client build id \u2014 this client does not stamp one, so a rebuild carrying the SAME version is indistinguishable from the build it replaced. "Is the fix in?" cannot be answered from this report.'
      );
    }
    const webviewId = d.versions.webviewBuildId;
    if (webviewId) {
      const built = d.versions.webviewBuiltAt && d.versions.webviewBuiltAt !== "dev" ? ` (built ${d.versions.webviewBuiltAt})` : "";
      lines.push(`  - Webview bundle: ${webviewId}${built}`);
      if (buildId && buildId !== "dev" && webviewId !== buildId) {
        lines.push(
          "  - \u26A0\uFE0F The extension host and the webview were built from DIFFERENT source \u2014 this install is not one artifact, so a fix present in one half may be absent from the other. Reinstall the packaged extension before trusting either version above."
        );
      }
    }
    if (d.versions.posixShell) lines.push(`  - ${d.versions.posixShell}`);
  }
  lines.push(`- Chat: ${d.chatTitle?.trim() ? `"${d.chatTitle.trim()}"` : "Untitled"}${d.chatId != null ? ` (#${d.chatId})` : ""}${d.chatVisibility ? ` \xB7 ${d.chatVisibility}` : ""}`);
  if (d.mode) lines.push(`- Mode: ${d.mode}`);
  if (d.shipPolicy) {
    const sp = d.shipPolicy;
    lines.push(`- Ship policy: ${sp.mode} (source: ${sp.source})${sp.mode === "leave_uncommitted" ? " \u2014 commit/push/PR calls are refused by policy, so uncommitted changes are expected" : ""}`);
    if (sp.hold) {
      lines.push(`  - Publish hold: ON (set by user message #${sp.hold.messageNumber}: "${sp.hold.text.slice(0, 120)}") \u2014 lifted only when the user explicitly asks to ship`);
    }
  }
  if (d.pendingQuestions != null) {
    if (d.pendingQuestions.length === 0) {
      lines.push("- Questions pending: none");
    } else {
      lines.push(`- Questions pending (${d.pendingQuestions.length}):`);
      for (const q of d.pendingQuestions) {
        lines.push(`  - ${q.text.slice(0, 240)}`);
      }
    }
  }
  if (d.history) {
    lines.push(
      `- History (loaded): ${d.history.messages} message(s) \xB7 ${d.history.steps} run step(s) \xB7 full dialogue: ${d.history.location ?? "not reported by this surface"}`
    );
    if (d.history.steps === 0 && d.history.traceSteps) {
      lines.push(`- Run trace: ${d.history.traceSteps} event(s) available outside the loaded history rows.`);
    }
  }
  lines.push(`- Chat's project: ${fmtProject(d.projectId, d.projectName)}`);
  lines.push(
    `- Panel's selected project: ${fmtProject(d.selectedProjectId, d.selectedProjectName)}` + (d.selectedProjectId != null && d.selectedProjectId === d.projectId ? " (same as the chat's)" : "")
  );
  lines.push(`- Tenant: ${d.tenantId != null ? `#${d.tenantId}` : "unknown"} \xB7 User: ${d.userId ?? "unknown"}`);
  if (d.workspacePark) {
    lines.push(workspaceParkLine(d.workspacePark));
  } else if (d.workspaceTenantId != null) {
    const same = `${d.workspaceTenantId}` === `${d.tenantId}`;
    lines.push(`- Workspace tenant (selected): #${d.workspaceTenantId}${same ? " (same as the token tenant)" : " \u2014 MISMATCH: platform writes will 403 against this workspace"}`);
  }
  if (d.role != null && d.role.trim() !== "") {
    lines.push(`- Workspace role: ${d.role}`);
  }
  const acct = d.account;
  if (acct) {
    lines.push(
      `- Plan: ${acct.plan ?? "unknown"} \xB7 billing ${acct.billingStatus ?? "none"}${acct.billingStatus === "none" || acct.billingStatus == null ? " (no payment method on file)" : ""}${acct.canUsePremiumModels != null ? ` \xB7 premium models ${acct.canUsePremiumModels ? "entitled" : "NOT entitled"}` : ""}`
    );
    lines.push(
      `- Model: ${acct.model ?? "auto (gateway routes per turn)"}${acct.modelFunding ? ` \xB7 funded by ${acct.modelFunding}` : ""}${acct.planModelCount != null ? ` \xB7 ${acct.planModelCount} models in plan pool` : ""} \xB7 BYO accounts: ${acct.byoProviders?.length ? acct.byoProviders.join(", ") : "none"}`
    );
    if (acct.failoverPolicy) lines.push(`- Model failover: ${acct.failoverPolicy}`);
    const meters = acct.meters ?? [];
    if (meters.length) {
      lines.push(`- Usage this period${acct.periodStart ? ` (since ${acct.periodStart}` : ""}${acct.resetsAt ? `${acct.periodStart ? ", " : " ("}resets ${acct.resetsAt})` : acct.periodStart ? ")" : ""}:`);
      for (const m of meters) lines.push(`  - ${fmtMeter(m)}`);
    } else {
      lines.push("- Usage this period: not available (consumption snapshot unavailable)");
    }
    if (acct.extensionVersion || acct.baseUrl) {
      lines.push(`- Client: ${acct.extensionVersion ? `v${acct.extensionVersion}` : "unknown version"}${acct.baseUrl ? ` \u2192 ${acct.baseUrl}` : ""}`);
    }
  } else {
    lines.push("- Plan / usage: not gathered (account snapshot unavailable \u2014 signed out, or the consumption endpoint failed)");
  }
  const spendLine = formatChatSpend(d.spend);
  lines.push(spendLine ?? "- This chat's cost: not on this chat row (no spend rollup \u2014 dollars are not the plan meters above)");
  const tools = d.tools;
  if (tools) {
    lines.push(
      `- Tools available to the model: ${tools.count} registered` + formatAdvertised(tools, DEFAULT_TOOL_LIMIT) + `${tools.loading ? " (catalog still loading)" : ""}${tools.error ? ` \xB7 catalog error: ${tools.error}` : ""}`
    );
  } else {
    lines.push('- Tools available to the model: not gathered (this surface did not report its tool registry \u2014 a zero here is invisible, so treat any "announced a tool call and stopped" turn as unexplained)');
  }
  const ev = d.evermind;
  if (ev) {
    lines.push(
      `- Evermind (chat's project): v${ev.version} \xB7 ${ev.mode}${ev.inferenceEnabled != null ? ` \xB7 inference ${ev.inferenceEnabled ? "on" : "off"}` : ""} \xB7 teacher ${ev.teacherModel ? ev.teacherModel : "none"}${ev.contributions != null ? ` \xB7 Learned ${ev.contributions}` : ""}${ev.pending != null ? ` \xB7 Queued ${ev.pending}` : ""} \xB7 Last learned ${ev.lastLearnedAt ? ev.lastLearnedAt : "never"}`
    );
  } else {
    lines.push(`- Evermind (chat's project): not resolved (no project, or head unavailable)`);
  }
  if (d.lastLearn) {
    lines.push(
      `- Last turn learn gate: learned=${d.lastLearn.learned} \xB7 reported v${d.lastLearn.version}${d.lastLearn.reason ? ` \xB7 reason=${d.lastLearn.reason}` : ""}`
    );
  } else {
    lines.push("- Last turn learn gate: unknown (no assistant turn carried a learn outcome)");
  }
  const agents = d.agents ?? [];
  lines.push(
    `- Agents in chat (${agents.length})` + (agents.length ? ": " + agents.map((a) => {
      const name = a.name?.trim();
      const kind = a.builtinKind ? `, built-in ${a.builtinKind}` : "";
      return name && name !== a.agentRef ? `${name} [${a.agentRef}] (${a.role}${kind})` : `${a.agentRef} (${a.role}${kind})`;
    }).join(", ") : "")
  );
  const tickets = d.tickets ?? [];
  if (tickets.length) {
    lines.push(`- Linked tickets (${tickets.length}):`);
    for (const tk of tickets.slice(0, MAX_LISTED_LINKED_TICKETS)) {
      lines.push(`  - ${tk.kind} #${tk.ref}${tk.label ? ` "${tk.label}"` : ""}${tk.linkType || tk.status ? ` [${[tk.linkType, tk.status].filter(Boolean).join(", ")}]` : ""}`);
    }
    if (tickets.length > MAX_LISTED_LINKED_TICKETS) {
      lines.push(`  - \u2026and ${tickets.length - MAX_LISTED_LINKED_TICKETS} more linked ticket(s)`);
    }
  } else {
    lines.push(d.ticketSnapshotAvailable === false ? "- Linked tickets: snapshot unavailable." : "- Linked tickets (0 in this snapshot)");
  }
  for (const receipt of d.ticketLinksOutsideSnapshot ?? []) {
    lines.push(`- Run trace: link recorded for ticket #${receipt.ticketId} on chat #${receipt.chatId}. The ticket is absent from the linked-ticket snapshot.`);
  }
  lines.push(...runHistoryLines(d.runs, d.sessionWork ?? 0));
  if ((d.sessionWork ?? 0) > 0) {
    lines.push(d.sessionShipped ? "- Delivery evidence: the trace confirms a push to the base branch." : "- Delivery evidence: local work recorded. A push to the base branch is unverified.");
  }
  const signals = diagnosticsSignals(d);
  if (signals.length) {
    lines.push("", "### Signals");
    for (const s of signals) lines.push(`- ${s}`);
  }
  return lines;
}

// src/failoverPolicy.ts
var DEFAULT_FAILOVER_SETTINGS = { autoSelectOnFailover: false, failoverModels: [] };
var INTERNAL = { mode: "internal", candidates: [], notify: false };
var NONE = { mode: "none", candidates: [], notify: false };
var cleanIds = cleanFailoverModelIds;
function parseFailoverSettings(input) {
  const body = input && typeof input === "object" ? input : {};
  return {
    autoSelectOnFailover: body.autoSelectOnFailover === true,
    failoverModels: cleanIds(body.failoverModels).slice(0, MAX_FAILOVER_MODELS)
  };
}
function resolveFailoverPolicy(input) {
  const { settings } = input;
  const pool = cleanIds(input.byoAccounts ?? [], null, Number.POSITIVE_INFINITY);
  if (input.routingMode === "byo_pool") {
    return pool.length > 1 && settings.autoSelectOnFailover ? { mode: "auto-select", candidates: pool, notify: true } : NONE;
  }
  if (!input.pickedModel || !input.funding.startsWith("byo:")) return INTERNAL;
  const list = cleanIds(settings.failoverModels, input.pickedModel);
  return settings.autoSelectOnFailover && list.length > 0 ? { mode: "auto-select", candidates: list, notify: true } : NONE;
}
function failoverPolicyFor(input) {
  return resolveFailoverPolicy({
    funding: classifyModelFunding(input.model, input.surface),
    routingMode: input.routingMode ?? null,
    pickedModel: input.model ?? null,
    byoAccounts: (input.surface?.byo?.models ?? []).map((m) => m.id).filter((id) => typeof id === "string"),
    settings: input.settings
  });
}
function failoverPickFallback(policy, opts) {
  if (policy.mode === "none") return void 0;
  if (policy.mode === "internal") return opts.strict ? void 0 : opts.internalNext;
  return (tried) => policy.candidates.find((candidate) => !tried.includes(candidate));
}
function modelFailoverStep(event) {
  const to = event.to ?? "the gateway pool";
  return {
    label: "loop.model_failover",
    args: { from: event.from, to, internal: true },
    result: `Model failover: ${event.from} failed (${event.reason}) - answered by ${to}.`
  };
}
function describeFailoverPolicy(policy, taken) {
  if (!policy) return null;
  const detail = policy.mode === "auto-select" ? `auto-select over ${policy.candidates.length} model(s): ${policy.candidates.join(", ")}; the person is told` : policy.mode === "internal" ? "internal (gateway pool); not shown to the person" : "none - a failed turn stops with the remedy banner";
  return `${detail} \xB7 failovers taken: ${taken}`;
}

// src/memorySavings.ts
function callMemoryEffect(trimmedTokens, recallTokens) {
  const t = Math.max(0, Math.round(trimmedTokens));
  const r = Math.max(0, Math.round(recallTokens));
  return t > 0 || r > 0 ? { trimmedTokens: t, recallTokens: r } : void 0;
}
function emptyRunUsage() {
  return { promptTokens: 0, completionTokens: 0, model: null };
}

// src/runStore/runCell.ts
var EMPTY_SNAPSHOT = {
  running: false,
  streamingText: "",
  error: "",
  errorAction: null,
  pendingConfirm: null,
  messagesEpoch: 0,
  appended: [],
  hasTrace: false,
  trace: [],
  activity: null,
  byoUnresolved: [],
  providerCap: [],
  turn: null
};
function makeCell() {
  return {
    transcript: [],
    priorResearch: null,
    trace: [],
    workflow: [],
    running: false,
    streamingText: "",
    error: "",
    errorAction: null,
    pendingConfirm: null,
    confirmResolver: null,
    pendingQuestion: null,
    appended: [],
    messagesEpoch: 0,
    listeners: /* @__PURE__ */ new Set(),
    emitTimer: null,
    abort: null,
    activity: null,
    byoUnresolved: [],
    providerCap: [],
    turn: null,
    codeChanged: false,
    codeModel: null,
    runId: "",
    ticketRecorded: false,
    touchedFiles: [],
    deltaTicketId: null,
    deltaRecordedFiles: [],
    deltaCaptureRefused: false,
    deltaTitleCount: null,
    runTraceFrom: 0,
    persistStep: null,
    compactMemo: null,
    transcriptAnchors: [],
    unseenFromId: void 0,
    runUsage: emptyRunUsage(),
    lastServedModel: null,
    pendingGate: null,
    liveTurn: null,
    servedBy: null,
    pendingTurn: null,
    lastRequest: null,
    configLog: [],
    stopEpoch: 0,
    claim: null,
    stoppedTurn: null,
    publishHold: null,
    shipPolicy: DEFAULT_SHIP_POLICY,
    authorModels: /* @__PURE__ */ new Set(),
    shipReviews: [],
    shipReviewRounds: [],
    gatedPublishDiffHash: null,
    shippedDiffHashes: [],
    closeOutFinished: false,
    snapshot: EMPTY_SNAPSHOT
  };
}

// src/runStore/runCells.ts
var cells = /* @__PURE__ */ new Map();
var resetHooks = /* @__PURE__ */ new Set();
function onStoreReset(hook) {
  resetHooks.add(hook);
}
function runStoreResetHooks() {
  for (const hook of resetHooks) hook();
}
var storeListeners = /* @__PURE__ */ new Set();
var MAX_CELLS = 50;
var MAX_TRACE_EVENTS = 500;
var MAX_APPENDED = 50;
function getCell(key) {
  const existing = cells.get(key);
  if (existing) {
    cells.delete(key);
    cells.set(key, existing);
    return existing;
  }
  const c = makeCell();
  cells.set(key, c);
  evictIdleCells(key);
  return c;
}
function evictIdleCells(protectId) {
  if (cells.size <= MAX_CELLS) return;
  for (const [id, cell] of cells) {
    if (cells.size <= MAX_CELLS) break;
    if (id === protectId || cell.running || cell.listeners.size > 0) continue;
    cells.delete(id);
  }
}
var STREAM_EMIT_MS = 32;
function emitStreaming(c) {
  if (c.emitTimer) return;
  c.emitTimer = setTimeout(() => {
    c.emitTimer = null;
    emit(c);
  }, STREAM_EMIT_MS);
}
function emit(c) {
  if (c.emitTimer) {
    clearTimeout(c.emitTimer);
    c.emitTimer = null;
  }
  c.snapshot = {
    running: c.running,
    streamingText: c.streamingText,
    error: c.error,
    errorAction: c.errorAction,
    pendingConfirm: c.pendingConfirm,
    messagesEpoch: c.messagesEpoch,
    appended: c.appended,
    hasTrace: c.trace.length > 0,
    trace: c.trace,
    activity: c.activity,
    byoUnresolved: c.byoUnresolved,
    providerCap: c.providerCap,
    turn: c.turn,
    // Only when a turn's route is known: a snapshot of a run that has not named a model has no such key.
    ...c.servedBy ? { servedBy: c.servedBy } : {},
    // Only while a sent turn's row has not landed yet (a run's start closes it).
    ...c.pendingTurn ? { pendingTurn: c.pendingTurn } : {}
  };
  for (const l of c.listeners) l();
  for (const l of storeListeners) l();
}
function setActivity(c, activity) {
  c.activity = activity;
  emit(c);
}
function pushTrace(c, ev) {
  const dropped = Math.max(0, c.trace.length + 1 - MAX_TRACE_EVENTS);
  c.trace = [...dropped ? c.trace.slice(dropped) : c.trace, ev];
  if (dropped) c.runTraceFrom = Math.max(0, c.runTraceFrom - dropped);
  c.persistStep?.(ev);
  emit(c);
}
function pushWorkflowSpan(c, ev) {
  c.workflow = [...c.workflow.slice(1 - MAX_TRACE_EVENTS), ev];
  emit(c);
}
function runTrace(c) {
  return c.trace.slice(c.runTraceFrom);
}
function recordRunFailure(c, label, message) {
  const last = runTrace(c).at(-1);
  if (last?.isError && typeof last.result === "string" && last.result.endsWith(message)) return;
  pushTrace(c, {
    ts: nowIso(),
    category: "error",
    label,
    result: message,
    isError: true
  });
}
function recordAppended(c, msg) {
  const next = [...c.appended, msg];
  c.appended = next.length > MAX_APPENDED ? next.slice(next.length - MAX_APPENDED) : next;
  c.messagesEpoch += 1;
}
function nowMs() {
  return typeof Date !== "undefined" ? Date.now() : 0;
}
function nowIso() {
  return typeof Date !== "undefined" ? (/* @__PURE__ */ new Date()).toISOString() : "";
}
function accrueProviders(c, field, raw) {
  if (!raw) return;
  const before = c[field].length;
  const next = new Set(c[field]);
  for (const p of raw.split(",").map((s) => s.trim()).filter(Boolean)) next.add(p);
  if (next.size !== before) c[field] = [...next];
}
function accrueByoUnresolved(c, raw) {
  accrueProviders(c, "byoUnresolved", raw);
}
function accrueProviderCap(c, raw) {
  accrueProviders(c, "providerCap", raw);
}

// src/runStore/runNote.ts
function noteRunStep(key, step) {
  const c = cells.get(key);
  if (!c) return;
  pushTrace(c, { ts: nowIso(), category: "message", label: step.label, ...step.args ? { args: step.args } : {}, result: step.result });
  emit(c);
}

// src/modelFallback.ts
function recordSilentFailover(event, report = console.warn) {
  if (event.conversationKey === void 0) {
    report(`Model failover not recorded on a run (no conversation key): ${modelFailoverStep(event).result}`);
    return;
  }
  noteRunStep(event.conversationKey, modelFailoverStep(event));
}
function createModelFallbackChannel(opts = {}) {
  let current = null;
  const listeners = /* @__PURE__ */ new Set();
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  const recordSilent = opts.recordSilent ?? recordSilentFailover;
  return {
    report: (event) => {
      if (event.notify === false) {
        recordSilent(event);
        return;
      }
      current = event;
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    latest: () => current,
    clear: () => {
      if (current === null) return;
      current = null;
      notify();
    }
  };
}
function modelFallbackText(template, event) {
  return template.replace("{model}", event.from).replace("{to}", event.to ?? "");
}
var DEFAULT_MODEL_FALLBACK_TEMPLATE = "Your pick {model} failed; answered with Auto.";
var DEFAULT_MODEL_FAILOVER_TEMPLATE = "Your pick {model} failed; answered with {to}.";
var DEFAULT_MODEL_REMAPPED_TEMPLATE = "Your pick {model} is not available in this browser; used {to} instead.";

// src/changedPreferences.ts
function changedPreferences(saved, next) {
  const patch = {};
  for (const key of Object.keys(next)) {
    if (JSON.stringify(saved[key]) !== JSON.stringify(next[key])) patch[key] = next[key];
  }
  return patch;
}

// src/limbicAffect.ts
import { appraiseTask, buildLimbicBlock, limbicSetpoints, neutralLimbicState } from "@seanhogg/builderforce-memory-engine/limbic";
function personalitySetpoints(profile) {
  return profile ? limbicSetpoints(limbicTraits(profile)) : neutralLimbicState();
}
function turnAffectBlock(text2, setpoints) {
  if (!text2.trim()) return "";
  return buildLimbicBlock(appraiseTask(text2, setpoints ?? neutralLimbicState()));
}

// src/pageEngines/messages.ts
function messageText(content) {
  if (content === null || content === void 0) return "";
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return null;
  const parts = [];
  for (const part of content) {
    const { type, text: text2 } = part ?? {};
    if (type !== "text" || typeof text2 !== "string") return null;
    parts.push(text2);
  }
  return parts.join("\n");
}

// src/builtInAi/promptApi.ts
function promptApiFactory() {
  if (typeof globalThis === "undefined") return null;
  const g = globalThis;
  return g.LanguageModel ?? g.ai?.languageModel ?? null;
}
function hasPromptApi() {
  return promptApiFactory() !== null;
}
async function promptApiAvailability(factory = promptApiFactory()) {
  if (!factory) return "unavailable";
  try {
    if (factory.availability) {
      const status2 = await factory.availability();
      return status2 === "readily" ? "available" : status2;
    }
    if (factory.capabilities) {
      const { available } = await factory.capabilities();
      return available === "readily" ? "available" : available === "after-download" ? "downloadable" : "unavailable";
    }
  } catch {
  }
  return "unavailable";
}
function promptApiInputQuota(session) {
  const quota = session.inputQuota ?? session.maxTokens;
  return typeof quota === "number" && Number.isFinite(quota) && quota > 0 ? quota : void 0;
}
async function promptApiMeasure(session, input, signal) {
  if (session.measureInputUsage) return session.measureInputUsage(input, signal ? { signal } : void 0);
  if (session.countPromptTokens) return session.countPromptTokens(input);
  return void 0;
}
async function* promptStreamDeltas(stream) {
  const reader = stream.getReader();
  let full = "";
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) return;
      if (typeof value !== "string") continue;
      const cumulative = value.startsWith(full);
      const delta = cumulative ? value.slice(full.length) : value;
      full = cumulative ? value : full + value;
      if (delta) yield delta;
    }
  } finally {
    reader.releaseLock();
  }
}

// src/browserEngine.ts
function probeState(availability) {
  return availability === "available" ? "ready" : availability;
}
async function readInputQuota() {
  const factory = promptApiFactory();
  if (!factory) return void 0;
  try {
    const session = await factory.create();
    try {
      return promptApiInputQuota(session);
    } finally {
      session.destroy();
    }
  } catch {
    return void 0;
  }
}
async function probeOnce(knownQuota, learnQuota) {
  const identity = builtInModelIdentity();
  const availability = await promptApiAvailability();
  if (availability === "unavailable") return null;
  if (availability !== "available") {
    return {
      provider: "browser",
      endpoint: { baseUrl: BROWSER_ENGINE_BASE_URL },
      reachable: true,
      models: [
        {
          ref: formatLocalModelRef("browser", identity.model),
          provider: "browser",
          model: identity.model,
          label: identity.label,
          tools: false,
          contextTokens: identity.fallbackContextTokens,
          state: probeState(availability)
        }
      ]
    };
  }
  let contextTokens = knownQuota();
  if (contextTokens === void 0) {
    contextTokens = await readInputQuota();
    if (contextTokens !== void 0) learnQuota(contextTokens);
  }
  const probe = {
    provider: "browser",
    endpoint: { baseUrl: BROWSER_ENGINE_BASE_URL },
    reachable: true,
    models: [
      {
        ref: formatLocalModelRef("browser", identity.model),
        provider: "browser",
        model: identity.model,
        label: identity.label,
        tools: false,
        contextTokens: contextTokens ?? identity.fallbackContextTokens,
        state: "ready"
      }
    ]
  };
  return probe;
}
function createBrowserEngineProber(config = {}) {
  let quota;
  return memoizedProbe(
    "browser",
    () => probeOnce(
      () => quota,
      (q) => {
        quota = q;
      }
    ),
    config
  );
}
function toPromptApiTurn(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return { error: "no_messages" };
  const system = [];
  const turns = [];
  for (const raw of messages) {
    const { role, content, tool_calls } = raw ?? {};
    if (Array.isArray(tool_calls) && tool_calls.length > 0) return { error: "tool_messages_unsupported" };
    const text2 = messageText(content);
    if (text2 === null) return { error: "non_text_content_unsupported" };
    if (role === "system") system.push(text2);
    else if (role === "user" || role === "assistant") turns.push({ role, content: text2 });
    else return { error: "tool_messages_unsupported" };
  }
  const last = turns.pop();
  if (!last || last.role !== "user") return { error: "last_message_not_user" };
  const joined = system.filter((s) => s.trim().length > 0).join("\n\n");
  return {
    initialPrompts: [...joined ? [{ role: "system", content: joined }] : [], ...turns],
    prompt: last.content
  };
}
var isQuotaError = (e) => e?.name === "QuotaExceededError";
var engineModelId = () => builtInModelIdentity().model;
var chunk = (delta, finish) => ({
  model: engineModelId(),
  choices: [{ index: 0, delta, finish_reason: finish }]
});
async function* sessionChunks(session, prompt, signal) {
  try {
    for await (const delta of promptStreamDeltas(session.promptStreaming(prompt, signal ? { signal } : void 0))) {
      yield chunk({ content: delta }, null);
    }
    yield chunk({}, "stop");
  } catch (e) {
    if (isQuotaError(e) && !signal?.aborted) throw new PageEngineError(413, "context_exceeded", errorMessage(e));
    throw e;
  } finally {
    session.destroy();
  }
}
async function promptApiCompletions(body, signal) {
  if (hasTools(body)) throw new PageEngineError(400, TOOLS_UNSUPPORTED);
  const turn = toPromptApiTurn(body.messages);
  if ("error" in turn) throw new PageEngineError(400, turn.error);
  const factory = promptApiFactory();
  if (!factory || await promptApiAvailability(factory) !== "available") {
    throw new PageEngineError(503, "browser_engine_unavailable");
  }
  let session;
  try {
    session = await factory.create({
      ...turn.initialPrompts.length > 0 ? { initialPrompts: turn.initialPrompts } : {},
      ...signal ? { signal } : {}
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw isQuotaError(e) ? new PageEngineError(413, "context_exceeded", errorMessage(e)) : new PageEngineError(503, "browser_engine_unavailable", errorMessage(e));
  }
  const quota = promptApiInputQuota(session);
  const needed = await promptApiMeasure(session, turn.prompt, signal).catch((e) => {
    if (!signal?.aborted) reportPageEngineFailure("browser", "measure", e);
    return void 0;
  });
  if (quota !== void 0 && needed !== void 0 && (session.inputUsage ?? 0) + needed > quota) {
    session.destroy();
    throw new PageEngineError(413, "context_exceeded");
  }
  return sessionChunks(session, turn.prompt, signal);
}
var promptApiEngine = {
  runtime: "browser",
  baseUrl: BROWSER_ENGINE_BASE_URL,
  ...createBrowserEngineProber(),
  chatCompletions: promptApiCompletions
};

// src/builtInAi/taskSession.ts
import { estimateTokens } from "@seanhogg/builderforce-memory/tokens";

// src/onDevice/onDeviceFailure.ts
function reportOnDeviceFailure(stage, error) {
  const reason = error instanceof Error ? error.message : String(error);
  console.warn(`BuilderForce on-device: ${stage} failed (${reason})`);
}
function fallbackAfterFailure(stage, value) {
  return (error) => {
    reportOnDeviceFailure(stage, error);
    return value;
  };
}

// src/builtInAi/taskSession.ts
function progressFraction(event) {
  const { loaded, total } = event ?? {};
  if (typeof loaded !== "number" || !Number.isFinite(loaded)) return void 0;
  const fraction = typeof total === "number" && Number.isFinite(total) && total > 1 ? loaded / total : loaded;
  return Math.max(0, Math.min(1, fraction));
}
function abortError() {
  const e = new Error("Aborted");
  e.name = "AbortError";
  return e;
}
function isAbortError(e) {
  return typeof e === "object" && e !== null && e.name === "AbortError";
}
function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError();
}
async function nullOnFailure(fn, signal) {
  throwIfAborted(signal);
  try {
    return await fn();
  } catch (e) {
    if (isAbortError(e) || signal?.aborted) throw abortError();
    return null;
  }
}
async function taskApiReady(factory, options) {
  if (!factory) return false;
  try {
    return await factory.availability(options) === "available";
  } catch {
    return false;
  }
}
function withTaskSession(factory, options, signal, use) {
  return nullOnFailure(async () => {
    if (!await taskApiReady(factory, options)) return null;
    const session = await factory.create({ ...options, ...signal ? { signal } : {} });
    try {
      return await use(session);
    } finally {
      session.destroy?.();
    }
  }, signal);
}
async function downloadTaskModel(factory, options, o) {
  if (!factory) return;
  throwIfAborted(o.signal);
  try {
    const session = await factory.create({
      ...options,
      monitor(monitor) {
        monitor.addEventListener("downloadprogress", (event) => {
          const fraction = progressFraction(event);
          if (fraction !== void 0) o.onProgress(fraction);
        });
      },
      ...o.signal ? { signal: o.signal } : {}
    });
    session.destroy?.();
  } catch (e) {
    if (isAbortError(e) || o.signal?.aborted) throw abortError();
  }
}
function sessionBudget(session) {
  const limit = session.inputQuota;
  if (typeof limit !== "number" || !Number.isFinite(limit) || limit <= 0) return null;
  return {
    limit,
    measure: async (text2, signal) => {
      try {
        if (session.measureInputUsage) return await session.measureInputUsage(text2, signal ? { signal } : void 0);
      } catch (e) {
        reportOnDeviceFailure("measure", e);
      }
      return estimateTokens(text2);
    },
    release: () => session.destroy?.()
  };
}

// src/builtInAi/languageDetectorApi.ts
function languageDetectorFactory() {
  if (typeof globalThis === "undefined") return null;
  return globalThis.LanguageDetector ?? null;
}
var languageDetectorAdapter = {
  id: "languageDetector",
  kinds: ["detectLanguage"],
  ready: () => taskApiReady(languageDetectorFactory(), {}),
  download: (o) => downloadTaskModel(languageDetectorFactory(), {}, o),
  detectLanguage: (text2) => withTaskSession(languageDetectorFactory(), {}, void 0, async (session) => {
    const best = (await session.detect(text2))[0];
    return best && typeof best.detectedLanguage === "string" && best.detectedLanguage !== "und" && typeof best.confidence === "number" ? { lang: best.detectedLanguage, confidence: best.confidence } : null;
  })
};

// src/builtInAi/summarizerApi.ts
function summarizerFactory() {
  if (typeof globalThis === "undefined") return null;
  return globalThis.Summarizer ?? null;
}
var lengthFor = (o) => o.maxWords === void 0 ? o.kind === "transcript" ? "long" : "medium" : o.maxWords <= 40 ? "short" : o.maxWords <= 120 ? "medium" : "long";
var createOptions = (o) => ({
  type: o.kind === "key-points" ? "key-points" : "tldr",
  format: "plain-text",
  length: lengthFor(o),
  ...o.context ? { sharedContext: o.context } : {}
});
var summarizerAdapter = {
  id: "summarizer",
  kinds: ["summarize"],
  ready: () => taskApiReady(summarizerFactory(), createOptions({ kind: "tldr" })),
  download: (o) => downloadTaskModel(summarizerFactory(), createOptions({ kind: "tldr" }), o),
  budget: (signal) => nullOnFailure(async () => {
    const options = createOptions({ kind: "transcript" });
    const factory = summarizerFactory();
    if (!await taskApiReady(factory, options)) return null;
    const session = await factory.create({ ...options, ...signal ? { signal } : {} });
    const budget2 = sessionBudget(session);
    if (!budget2) session.destroy?.();
    return budget2;
  }, signal),
  summarize: (text2, o) => withTaskSession(summarizerFactory(), createOptions(o), o.signal, async (session) => {
    const out = await session.summarize(text2, { ...o.context ? { context: o.context } : {}, ...o.signal ? { signal: o.signal } : {} });
    return out.trim() ? out.trim() : null;
  })
};

// src/builtInAi/translatorApi.ts
function translatorFactory() {
  if (typeof globalThis === "undefined") return null;
  return globalThis.Translator ?? null;
}
var MAX_NEEDED_PAIRS = 8;
var neededPairs = /* @__PURE__ */ new Map();
var pairKey = (p) => `${p.from.toLowerCase()}>${p.to.toLowerCase()}`;
function noteTranslatorPairNeeded(pair) {
  const key = pairKey(pair);
  neededPairs.delete(key);
  neededPairs.set(key, pair);
  while (neededPairs.size > MAX_NEEDED_PAIRS) neededPairs.delete(neededPairs.keys().next().value);
}
function neededTranslatorPairs() {
  return [...neededPairs.values()];
}
function translatorPairsToDownload(o) {
  const viewer = o.locale?.split("-")[0]?.toLowerCase();
  const candidates = [
    ...neededTranslatorPairs(),
    ...o.translatorPairs ?? [],
    ...viewer ? [{ from: "en", to: viewer }] : []
  ];
  const out = /* @__PURE__ */ new Map();
  for (const p of candidates) {
    if (!p.from || !p.to || p.from.toLowerCase() === p.to.toLowerCase()) continue;
    if (!out.has(pairKey(p))) out.set(pairKey(p), p);
  }
  return [...out.values()];
}
function recordingFactory(factory, pair) {
  if (!factory) return null;
  return {
    availability: async (options) => {
      const state = await factory.availability(options);
      if (state === "downloadable" || state === "downloading") noteTranslatorPairNeeded(pair);
      else neededPairs.delete(pairKey(pair));
      return state;
    },
    create: (options) => factory.create(options)
  };
}
var translatorAdapter = {
  id: "translator",
  kinds: ["translate"],
  // The API's presence; whether a pair's pack is ready is asked per translate.
  ready: async () => translatorFactory() !== null,
  // One pack per pair a translation needs; every `create()` starts in this synchronous run
  // (inside the click's activation). Combined progress is the mean over the pairs.
  download: (o) => {
    const factory = translatorFactory();
    const pairs = translatorPairsToDownload(o);
    if (!factory || pairs.length === 0) return Promise.resolve();
    const fractions = new Array(pairs.length).fill(0);
    const report = (i, f) => {
      fractions[i] = Math.max(fractions[i] ?? 0, f);
      o.onProgress(fractions.reduce((a, b) => a + b, 0) / fractions.length);
    };
    const downloads = pairs.map(
      (p, i) => downloadTaskModel(factory, { sourceLanguage: p.from, targetLanguage: p.to }, { ...o, onProgress: (f) => report(i, f) })
    );
    return Promise.all(downloads).then(() => void 0);
  },
  translate: (text2, o) => {
    if (!o.from) return Promise.resolve(null);
    return withTaskSession(
      recordingFactory(translatorFactory(), { from: o.from, to: o.to }),
      { sourceLanguage: o.from, targetLanguage: o.to },
      o.signal,
      async (session) => {
        const out = await session.translate(text2, o.signal ? { signal: o.signal } : void 0);
        return out.trim() ? out : null;
      }
    );
  }
};

// src/builtInAi/download.ts
var BUILT_IN_REQUIREMENT_KEY = "localBuiltInRequirement";
var TASK_DOWNLOADERS = [summarizerAdapter, translatorAdapter, languageDetectorAdapter];
var defaultLocale = () => typeof navigator !== "undefined" && typeof navigator.language === "string" ? navigator.language : void 0;
async function downloadBuiltInModel(options = {}) {
  const { onProgress, signal } = options;
  const factory = promptApiFactory();
  if (!factory) return "unavailable";
  if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
  const locale = options.locale ?? defaultLocale();
  const downloaders = TASK_DOWNLOADERS.filter((a) => a.download);
  const fractions = new Array(1 + downloaders.length).fill(0);
  let lastReported = -1;
  const report = (slot, fraction) => {
    fractions[slot] = Math.max(fractions[slot] ?? 0, fraction);
    const combined = fractions.reduce((a, b) => a + b, 0) / fractions.length;
    if (combined === lastReported) return;
    lastReported = combined;
    onProgress?.(combined);
  };
  const main = factory.create({
    monitor(monitor) {
      monitor.addEventListener("downloadprogress", (event) => {
        const fraction = progressFraction(event);
        if (fraction !== void 0) report(0, fraction);
      });
    },
    ...signal ? { signal } : {}
  });
  const tasks = downloaders.map(
    (adapter, i) => adapter.download({
      onProgress: (f) => report(i + 1, f),
      ...signal ? { signal } : {},
      ...locale ? { locale } : {},
      ...options.translatorPairs ? { translatorPairs: options.translatorPairs } : {}
    }).then(() => report(i + 1, 1))
  );
  const [mainResult, ...taskResults] = await Promise.allSettled([main, ...tasks]);
  if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
  for (const r of taskResults) if (r.status === "rejected") throw r.reason;
  if (mainResult?.status !== "fulfilled") return "unavailable";
  mainResult.value.destroy();
  report(0, 1);
  return "available";
}

// src/localChat/utilityUsage.ts
function utilityUsageObserver(ledger, run, onError = () => void 0) {
  return (event) => {
    if (event.outcome !== "served" || !event.engine || !event.model) return;
    const runtime = normalizeLocalRuntimeId(event.engine);
    if (!runtime) return;
    void ledger.record({
      chatId: run.chatId,
      runKey: run.runKey,
      model: formatLocalModelRef(runtime, event.model),
      route: "local",
      role: "utility",
      usage: { prompt: event.promptTokens ?? 0, completion: event.completionTokens ?? 0 },
      ...run.mode ? { mode: run.mode } : {}
    }).catch(onError);
  };
}

// src/onDevice/observedTask.ts
import { estimateTokens as estimateTokens2 } from "@seanhogg/builderforce-memory/tokens";
function outputTokens(result) {
  return estimateTokens2(typeof result === "string" ? result : JSON.stringify(result) ?? "");
}
async function observedTask(ctx, run) {
  const started = Date.now();
  let by;
  const served = (next) => {
    by = next;
    ctx.onServed?.(next);
  };
  const result = await run(served);
  if (ctx.observe) {
    const ms = Date.now() - started;
    try {
      if (result === null) {
        ctx.observe({ kind: ctx.kind, engine: null, model: null, outcome: "declined", ms });
      } else if (by) {
        ctx.observe({
          kind: ctx.kind,
          engine: by.engine,
          model: by.model,
          outcome: "served",
          ms,
          promptTokens: estimateTokens2(ctx.input),
          completionTokens: outputTokens(result)
        });
      }
    } catch (e) {
      reportOnDeviceFailure("observe", e);
    }
  }
  return result;
}

// src/onDevice/taskRoutes.ts
var ON_DEVICE_TASK_ROUTES = {
  summarize: ["summarizer", "prompt", "pageEngine"],
  rewrite: ["rewriter", "prompt", "pageEngine"],
  write: ["writer", "prompt", "pageEngine"],
  proofread: ["proofreader", "prompt", "pageEngine"],
  detectLanguage: ["languageDetector", "pageEngine"],
  // the tail is the deterministic heuristic, not a model
  translate: ["translator"],
  json: ["prompt", "pageEngine"]
};
var MAX_SUMMARY_CHUNKS = 8;
var CHUNK_BUDGET_SHARE = 0.8;

// src/onDevice/chunkedSummary.ts
import { chunkedTextSummary } from "@seanhogg/builderforce-memory/working";
import { estimateTokens as estimateTokens3 } from "@seanhogg/builderforce-memory/tokens";

// src/onDevice/taskPrompts.ts
var WORDS = { short: "a few sentences", medium: "a short paragraph", long: "several paragraphs" };
function summarizePrompt(text2, o) {
  const shape = o.kind === "key-points" ? "as a short bulleted list of the key points" : o.kind === "transcript" ? "as a faithful summary of this conversation: decisions made, facts established, open questions" : "as a brief plain-text summary";
  const limit = o.maxWords ? ` in at most ${o.maxWords} words` : "";
  return {
    system: `You summarize text. Reply with the summary only, ${shape}${limit}. Do not add anything that is not in the text.${o.context ? ` Context: ${o.context}` : ""}`,
    user: text2
  };
}
function rewritePrompt(text2, o) {
  const asks = [
    o.tone && o.tone !== "as-is" ? `make the tone ${o.tone === "more-formal" ? "more formal" : "more casual"}` : "",
    o.length && o.length !== "as-is" ? `make it ${o.length}` : "",
    o.instruction ?? ""
  ].filter(Boolean);
  return {
    system: `You rewrite text. ${asks.length ? `${asks.join("; ")}. ` : ""}Keep the meaning and the language. Reply with the rewritten text only.`,
    user: text2
  };
}
function writePrompt(task, o) {
  return {
    system: `You write text on request, in ${WORDS[o?.length ?? "medium"]}. Reply with the text only.${o?.context ? ` Context: ${o.context}` : ""}`,
    user: task
  };
}
function proofreadPrompt(text2) {
  return {
    system: "You proofread text. Fix spelling, grammar and punctuation only; change nothing else. Reply with the corrected text only.",
    user: text2
  };
}
function jsonPrompt(o, embedSchema) {
  return {
    system: embedSchema ? `${o.system}

Reply with ONLY a JSON value that satisfies this JSON Schema, no prose, no code fence:
${JSON.stringify(o.schema)}` : o.system,
    user: o.user
  };
}
function parseJsonReply(reply) {
  const text2 = reply.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const attempt = (s) => {
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  };
  const whole = attempt(text2);
  if (whole !== null) return whole;
  const start = text2.search(/[{[]/);
  const end = Math.max(text2.lastIndexOf("}"), text2.lastIndexOf("]"));
  return start >= 0 && end > start ? attempt(text2.slice(start, end + 1)) : null;
}

// src/onDevice/chunkedSummary.ts
var DEFAULT_OUTPUT_TOKENS = 512;
function summaryReserveTokens(o) {
  const expectedOutput = o.maxWords ? Math.ceil(o.maxWords * 1.5) : DEFAULT_OUTPUT_TOKENS;
  return estimateTokens3(summarizePrompt("", o).system) + expectedOutput;
}
function chunkedSummary(input) {
  const { text: text2, budget: budget2, summarizeChunk, reserveTokens, signal } = input;
  return chunkedTextSummary({
    text: text2,
    limit: budget2.limit,
    measure: (t, s) => budget2.measure(t, s),
    summarizeChunk: (chunk2) => summarizeChunk(chunk2),
    maxChunks: MAX_SUMMARY_CHUNKS,
    budgetShare: CHUNK_BUDGET_SHARE,
    reserveTokens,
    signal
  });
}

// ../packages/json-schema/src/index.ts
function conformsToJsonSchema(value, schema) {
  return validateJsonSchema(value, schema, { maxErrors: 1 }).length === 0;
}
function validateJsonSchema(value, schema, opts = {}) {
  const errors = [];
  const max = opts.maxErrors ?? 12;
  walk(value, schema ?? {}, "", errors, max);
  return errors;
}
function walk(value, schema, path, errs, max) {
  if (errs.length >= max) return;
  if (schema.type !== void 0) {
    const expected = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!expected.some((t) => matchesType(value, t))) {
      errs.push({ path, message: `expected ${expected.join(" | ")}, got ${describeType(value)}` });
      return;
    }
  }
  if (Array.isArray(schema.enum)) {
    if (!schema.enum.some((e) => deepEq(e, value))) {
      errs.push({ path, message: `value not in enum [${schema.enum.map((v) => JSON.stringify(v)).join(", ")}]` });
    }
  }
  if ("const" in schema && !deepEq(schema.const, value)) {
    errs.push({ path, message: `value is not the required const ${JSON.stringify(schema.const)}` });
  }
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) {
      errs.push({ path, message: `string shorter than minLength=${schema.minLength}` });
    }
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) {
      errs.push({ path, message: `string longer than maxLength=${schema.maxLength}` });
    }
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) {
      errs.push({ path, message: `number below minimum=${schema.minimum}` });
    }
    if (typeof schema.maximum === "number" && value > schema.maximum) {
      errs.push({ path, message: `number above maximum=${schema.maximum}` });
    }
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) {
      errs.push({ path, message: `array shorter than minItems=${schema.minItems}` });
    }
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) {
      errs.push({ path, message: `array longer than maxItems=${schema.maxItems}` });
    }
    if (schema.items) {
      for (let i = 0; i < value.length && errs.length < max; i++) {
        walk(value[i], schema.items, `${path}[${i}]`, errs, max);
      }
    }
  }
  if (isPlainObject(value)) {
    const obj2 = value;
    if (Array.isArray(schema.required)) {
      for (const field of schema.required) {
        if (typeof field === "string" && !(field in obj2)) {
          errs.push({ path: joinPath(path, field), message: "required field missing" });
          if (errs.length >= max) return;
        }
      }
    }
    if (schema.properties) {
      for (const [k, sub] of Object.entries(schema.properties)) {
        if (k in obj2 && errs.length < max) walk(obj2[k], sub, joinPath(path, k), errs, max);
      }
    }
    if (schema.additionalProperties === false && schema.properties) {
      const known = new Set(Object.keys(schema.properties));
      for (const k of Object.keys(obj2)) {
        if (!known.has(k)) {
          errs.push({ path: joinPath(path, k), message: "additional property not allowed" });
          if (errs.length >= max) return;
        }
      }
    } else if (typeof schema.additionalProperties === "object" && schema.additionalProperties !== null) {
      const known = new Set(schema.properties ? Object.keys(schema.properties) : []);
      for (const k of Object.keys(obj2)) {
        if (!known.has(k) && errs.length < max) {
          walk(obj2[k], schema.additionalProperties, joinPath(path, k), errs, max);
        }
      }
    }
  }
  if (Array.isArray(schema.oneOf)) {
    const matchCount = schema.oneOf.reduce((n2, s) => n2 + (validateJsonSchema(value, s, { maxErrors: 1 }).length === 0 ? 1 : 0), 0);
    if (matchCount !== 1) {
      errs.push({ path, message: `value matched ${matchCount} of ${schema.oneOf.length} oneOf branches (need exactly 1)` });
    }
  }
  if (Array.isArray(schema.anyOf)) {
    const anyMatch = schema.anyOf.some((s) => validateJsonSchema(value, s, { maxErrors: 1 }).length === 0);
    if (!anyMatch) {
      errs.push({ path, message: `value matched none of ${schema.anyOf.length} anyOf branches` });
    }
  }
}
function matchesType(value, t) {
  switch (t) {
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "boolean":
      return typeof value === "boolean";
    case "null":
      return value === null;
    case "array":
      return Array.isArray(value);
    case "object":
      return isPlainObject(value);
    default:
      return false;
  }
}
function describeType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function joinPath(base, key) {
  if (base.length === 0) return key;
  return `${base}.${key}`;
}
function deepEq(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a && b && typeof a === "object") {
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => deepEq(a[k], b[k]));
  }
  return false;
}

// src/onDevice/completionOnDeviceTasks.ts
import { estimateTokens as estimateTokens4 } from "@seanhogg/builderforce-memory/tokens";

// src/onDevice/heuristicLanguage.ts
var MIN_DETECT_CHARS = 20;
var MIN_HITS = 2;
var MIN_MARGIN = 0.4;
var STOP_WORDS = {
  en: ["the", "and", "is", "are", "was", "of", "to", "in", "that", "it", "for", "with", "this", "you", "not", "have", "on", "be"],
  de: ["der", "die", "das", "und", "ist", "nicht", "ein", "eine", "zu", "den", "mit", "von", "auf", "f\xFCr", "sich", "auch", "ich", "es"],
  es: ["el", "la", "los", "las", "de", "que", "y", "en", "un", "una", "es", "por", "con", "para", "no", "se", "del", "como"],
  fr: ["le", "la", "les", "des", "et", "est", "un", "une", "de", "du", "que", "pour", "dans", "pas", "ce", "qui", "sur", "au"]
};
var CJK = /[一-鿿㐀-䶿]/gu;
var NOT_CHINESE = /[぀-ヿ가-힯]/u;
var OTHER_SCRIPT = /[Ͱ-ϿЀ-ԯ֐-ۿऀ-෿฀-๿]/u;
var WORD = /[\p{L}]+/gu;
function scriptShare(text2, pattern) {
  const letters = text2.match(/\p{L}/gu)?.length ?? 0;
  return letters === 0 ? 0 : (text2.match(pattern)?.length ?? 0) / letters;
}
function heuristicLanguage(text2) {
  const trimmed = text2.trim();
  const cjk = scriptShare(trimmed, CJK);
  if (cjk >= 0.3 && !NOT_CHINESE.test(trimmed) && (trimmed.match(CJK)?.length ?? 0) >= 4) return { lang: "zh", confidence: 0.9 };
  if (trimmed.length < MIN_DETECT_CHARS) return null;
  if (cjk > 0 || OTHER_SCRIPT.test(trimmed) || NOT_CHINESE.test(trimmed)) return null;
  const words2 = trimmed.toLowerCase().match(WORD) ?? [];
  if (words2.length < 4) return null;
  const hits = Object.keys(STOP_WORDS).map((lang) => ({ lang, hits: words2.filter((w) => STOP_WORDS[lang].includes(w)).length })).sort((a, b) => b.hits - a.hits);
  const [best, second] = hits;
  if (best.hits < MIN_HITS) return null;
  const margin = (best.hits - second.hits) / best.hits;
  if (margin < MIN_MARGIN) return null;
  const density = Math.min(1, best.hits / Math.max(1, words2.length) / 0.3);
  return { lang: best.lang, confidence: Math.round((0.6 + 0.3 * Math.min(1, (margin + density) / 2)) * 100) / 100 };
}

// src/onDevice/completionOnDeviceTasks.ts
var DEFAULT_CONTEXT_TOKENS = 4096;
var COMPLETION_KINDS = ["summarize", "rewrite", "write", "proofread", "json"];
function servedByRef(kind, ref) {
  const parsed = parseLocalModelRef(ref);
  return parsed && isOnDeviceRuntimeId(parsed.provider) ? { kind, engine: parsed.provider, model: parsed.model } : null;
}
function completionOnDeviceTasks(options) {
  const budgetFor = async () => {
    const window2 = typeof options.contextTokens === "function" ? await options.contextTokens().catch(fallbackAfterFailure("contextTokens", void 0)) : options.contextTokens;
    return { limit: window2 && window2 > 0 ? window2 : DEFAULT_CONTEXT_TOKENS, measure: async (text2) => estimateTokens4(text2) };
  };
  const ask2 = (kind, pair, signal, served) => nullOnFailure(async () => {
    const reply = await options.complete(
      [{ role: "system", content: pair.system }, { role: "user", content: pair.user }],
      signal,
      (ref) => {
        const by = servedByRef(kind, ref);
        if (by) served(by);
      }
    );
    return reply && reply.trim() ? reply.trim() : null;
  }, signal);
  const observed = (kind, o, input, run) => observedTask({ kind, observe: options.observe, onServed: o?.onServed, input }, run);
  return {
    complete: options.complete,
    available: async () => /* @__PURE__ */ new Set([
      ...await options.available().catch(fallbackAfterFailure("available", false)) ? COMPLETION_KINDS : [],
      "detectLanguage"
      // deterministic: needs no model
    ]),
    summarize: (text2, o) => observed("summarize", o, text2, (served) => nullOnFailure(async () => chunkedSummary({
      text: text2,
      budget: await budgetFor(),
      reserveTokens: summaryReserveTokens(o),
      summarizeChunk: (chunk2) => ask2("summarize", summarizePrompt(chunk2, o), o.signal, served),
      ...o.signal ? { signal: o.signal } : {}
    }), o.signal)),
    rewrite: (text2, o) => observed("rewrite", o, text2, (served) => ask2("rewrite", rewritePrompt(text2, o), o.signal, served)),
    write: (task, o) => observed("write", o, task, (served) => ask2("write", writePrompt(task, o), o?.signal, served)),
    proofread: (text2, o) => observed("proofread", o, text2, (served) => ask2("proofread", proofreadPrompt(text2), o?.signal, served)),
    detectLanguage: (text2, o) => observed("detectLanguage", o, text2, async () => heuristicLanguage(text2)),
    translate: async () => null,
    json: (o) => observed("json", o, `${o.system}
${o.user}`, async (served) => {
      const reply = await ask2("json", jsonPrompt(o, true), o.signal, served);
      const value = reply === null ? null : parseJsonReply(reply);
      return value !== null && conformsToJsonSchema(value, o.schema) ? value : null;
    })
  };
}

// src/builtInAi/proofreaderApi.ts
function proofreaderFactory() {
  if (typeof globalThis === "undefined") return null;
  return globalThis.Proofreader ?? null;
}
var OPTIONS = { expectedInputLanguages: ["en"] };
var proofreaderAdapter = {
  id: "proofreader",
  kinds: ["proofread"],
  ready: () => taskApiReady(proofreaderFactory(), OPTIONS),
  proofread: (text2, o) => withTaskSession(proofreaderFactory(), OPTIONS, o?.signal, async (session) => {
    const out = await session.proofread(text2, o?.signal ? { signal: o.signal } : void 0);
    const corrected = out.correctedInput ?? out.correction;
    return typeof corrected === "string" && corrected.trim() ? corrected : null;
  })
};

// src/builtInAi/rewriterApi.ts
function rewriterFactory() {
  if (typeof globalThis === "undefined") return null;
  return globalThis.Rewriter ?? null;
}
var rewriterAdapter = {
  id: "rewriter",
  kinds: ["rewrite"],
  ready: () => taskApiReady(rewriterFactory(), { tone: "as-is", length: "as-is", format: "plain-text" }),
  rewrite: (text2, o) => {
    if (o.instruction) return Promise.resolve(null);
    return withTaskSession(
      rewriterFactory(),
      { tone: o.tone ?? "as-is", length: o.length ?? "as-is", format: "plain-text" },
      o.signal,
      async (session) => {
        const out = await session.rewrite(text2, o.signal ? { signal: o.signal } : void 0);
        return out.trim() ? out.trim() : null;
      }
    );
  }
};

// src/builtInAi/structuredPrompt.ts
import { estimateTokens as estimateTokens5 } from "@seanhogg/builderforce-memory/tokens";
var SAMPLING = { temperature: 0.2, topK: 3 };
async function open(system, signal) {
  const factory = promptApiFactory();
  if (!factory || await promptApiAvailability(factory) !== "available") return null;
  return factory.create({ ...SAMPLING, initialPrompts: [{ role: "system", content: system }], ...signal ? { signal } : {} });
}
function ask(pair, signal, schema) {
  return nullOnFailure(async () => {
    const session = await open(pair.system, signal);
    if (!session) return null;
    try {
      const quota = promptApiInputQuota(session);
      const used = await promptApiMeasure(session, pair.user, signal);
      if (quota !== void 0 && used !== void 0 && used + (session.inputUsage ?? 0) > quota) return null;
      const reply = await session.prompt(pair.user, {
        ...signal ? { signal } : {},
        ...schema ? { responseConstraint: schema } : {}
      });
      return reply.trim() ? reply.trim() : null;
    } finally {
      session.destroy();
    }
  }, signal);
}
var structuredPromptAdapter = {
  id: "prompt",
  kinds: ["summarize", "rewrite", "write", "proofread", "json"],
  ready: async () => await promptApiAvailability() === "available",
  budget: (signal) => nullOnFailure(async () => {
    const session = await open("Summarize.", signal);
    const quota = session ? promptApiInputQuota(session) : void 0;
    const budget2 = session ? sessionBudget({
      ...quota !== void 0 ? { inputQuota: quota } : {},
      measureInputUsage: (text2, o) => promptApiMeasure(session, text2, o?.signal).then((n2) => n2 ?? estimateTokens5(text2)),
      destroy: () => session.destroy()
    }) : null;
    if (session && !budget2) session.destroy();
    return budget2;
  }, signal),
  summarize: (text2, o) => ask(summarizePrompt(text2, o), o.signal),
  rewrite: (text2, o) => ask(rewritePrompt(text2, o), o.signal),
  write: (task, o) => ask(writePrompt(task, o), o?.signal),
  proofread: (text2, o) => ask(proofreadPrompt(text2), o?.signal),
  json: async (o) => {
    const reply = await ask(jsonPrompt(o, false), o.signal, o.schema);
    return reply === null ? null : parseJsonReply(reply);
  }
};

// src/builtInAi/writerApi.ts
function writerFactory() {
  if (typeof globalThis === "undefined") return null;
  return globalThis.Writer ?? null;
}
var writerAdapter = {
  id: "writer",
  kinds: ["write"],
  ready: () => taskApiReady(writerFactory(), { format: "plain-text", length: "medium" }),
  write: (task, o) => withTaskSession(writerFactory(), { format: "plain-text", length: o?.length ?? "medium" }, o?.signal, async (session) => {
    const out = await session.write(task, { ...o?.context ? { context: o.context } : {}, ...o?.signal ? { signal: o.signal } : {} });
    return out.trim() ? out.trim() : null;
  })
};

// src/onDevice/pageOnDeviceTasks.ts
var BUILT_IN_ADAPTERS = [
  summarizerAdapter,
  rewriterAdapter,
  writerAdapter,
  proofreaderAdapter,
  languageDetectorAdapter,
  translatorAdapter,
  structuredPromptAdapter
];
async function pageEnginesReady(probe) {
  return (await probe()).some((p) => p.models.some(isServableLocalModel));
}
function pageEngineCompletion(page) {
  return async (messages, signal, onServed) => {
    try {
      const reply = await completeLocalFirst({
        probes: await page.probe(),
        messages,
        cloud: null,
        fetch: page.fetch,
        ...signal ? { signal } : {},
        ...onServed ? { onAttempt: (r) => {
          if (r.outcome === "served" && r.attempt.kind === "local") onServed(r.attempt.ref);
        } } : {}
      });
      return reply.trim() ? reply : null;
    } catch (e) {
      if (isAbortError(e) || signal?.aborted) throw e;
      return null;
    }
  };
}
function pageOnDeviceTasks(options) {
  const adapters = new Map((options.adapters ?? BUILT_IN_ADAPTERS).map((a) => [a.id, a]));
  const routes = options.routes ?? ON_DEVICE_TASK_ROUTES;
  const pageAvailable = options.pageAvailable ?? (async () => options.pageCompletion !== null);
  const page = options.pageCompletion ? completionOnDeviceTasks({ complete: options.pageCompletion, available: pageAvailable }) : null;
  async function walk2(kind, served, adapterRun, tail) {
    for (const id of routes[kind]) {
      if (id === "pageEngine") {
        const r2 = tail ? await tail(served) : null;
        if (r2 !== null) return r2;
        continue;
      }
      const adapter = adapters.get(id);
      const run = adapter ? adapterRun(adapter) : null;
      const r = run ? await run : null;
      if (r !== null) {
        served({ kind, engine: "browser", model: builtInModelIdentity().model });
        return r;
      }
    }
    return null;
  }
  const call2 = (kind, o, input, adapterRun, tail) => observedTask({ kind, observe: options.observe, onServed: o?.onServed, input }, (served) => walk2(kind, served, adapterRun, tail));
  async function summarizeVia(adapter, text2, o) {
    if (!adapter.summarize) return null;
    const budget2 = adapter.budget ? await adapter.budget(o.signal) : null;
    if (!budget2) return adapter.summarize(text2, o);
    try {
      return await nullOnFailure(() => chunkedSummary({
        text: text2,
        budget: budget2,
        reserveTokens: summaryReserveTokens(o),
        summarizeChunk: (chunk2) => adapter.summarize(chunk2, o),
        ...o.signal ? { signal: o.signal } : {}
      }), o.signal);
    } finally {
      budget2.release();
    }
  }
  let cached2 = null;
  const ttl = options.availableTtlMs ?? 5e3;
  return {
    available: async () => {
      if (cached2 && Date.now() - cached2.at < ttl) return cached2.kinds;
      const pageReady = page ? await pageAvailable().catch(fallbackAfterFailure("available", false)) : false;
      const kinds = /* @__PURE__ */ new Set();
      for (const [kind, route] of Object.entries(routes)) {
        for (const id of route) {
          const ready = id === "pageEngine" ? kind === "detectLanguage" || pageReady && kind !== "translate" : await adapters.get(id)?.ready().catch(fallbackAfterFailure("ready", false));
          if (ready) {
            kinds.add(kind);
            break;
          }
        }
      }
      cached2 = { at: Date.now(), kinds };
      return kinds;
    },
    summarize: (text2, o) => call2("summarize", o, text2, (a) => summarizeVia(a, text2, o), page && ((served) => page.summarize(text2, { ...o, onServed: served }))),
    rewrite: (text2, o) => call2("rewrite", o, text2, (a) => a.rewrite?.(text2, o) ?? null, page && ((served) => page.rewrite(text2, { ...o, onServed: served }))),
    write: (task, o) => call2("write", o, task, (a) => a.write?.(task, o) ?? null, page && ((served) => page.write(task, { ...o, onServed: served }))),
    proofread: (text2, o) => call2("proofread", o, text2, (a) => a.proofread?.(text2, o) ?? null, page && ((served) => page.proofread(text2, { ...o, onServed: served }))),
    detectLanguage: (text2, o) => call2("detectLanguage", o, text2, (a) => a.detectLanguage?.(text2) ?? null, async () => heuristicLanguage(text2)),
    translate: (text2, o) => call2("translate", o, text2, (a) => a.translate?.(text2, o) ?? null, null),
    json: (o) => call2(
      "json",
      o,
      `${o.system}
${o.user}`,
      (a) => a.json ? a.json(o).then((v) => v !== null && conformsToJsonSchema(v, o.schema) ? v : null) : null,
      page && ((served) => page.json({ ...o, onServed: served }))
    )
  };
}

// src/onDevice/clientFirst.ts
var TRACE = /* @__PURE__ */ Symbol("clientResultTrace");
function stamped(host, served, payload) {
  const engine = served ? normalizeLocalRuntimeId(served.engine) ?? served.engine : void 0;
  const provenance = served && isServerStampedRuntimeId(engine) ? { engine, model: served.model } : host.provenance();
  const result = { ...payload, provenance };
  if (served) Object.defineProperty(result, TRACE, { value: { by: served, observe: host.observe }, enumerable: false });
  return result;
}
function capturingServed() {
  let last;
  return { onServed: (by) => {
    last = by;
  }, served: () => last };
}
function textClientResult(text2, host, served) {
  return text2 !== null && text2.trim() ? stamped(host, served, { text: text2 }) : null;
}
function jsonClientResult(json, host, served) {
  return json === null || json === void 0 ? null : stamped(host, served, { json });
}
function isInvalidClientResult(error) {
  if (typeof error !== "object" || error === null) return false;
  const e = error;
  const status2 = e.status ?? e.statusCode;
  if (status2 !== void 0 && status2 !== 400) return false;
  const body = typeof e.body === "object" && e.body !== null ? e.body.error : void 0;
  const marks = [e.code, e.error, body, e.message];
  return marks.some((m) => typeof m === "string" && m.includes("invalid_client_result"));
}
function reportReplaced(payload) {
  const trace2 = payload[TRACE];
  if (!trace2?.observe) return;
  try {
    trace2.observe({ kind: trace2.by.kind, engine: trace2.by.engine, model: trace2.by.model, outcome: "replaced", ms: 0 });
  } catch (e) {
    reportOnDeviceFailure("observe", e);
  }
}
async function withClientResult(produce, send) {
  let clientResult = null;
  try {
    clientResult = await produce();
  } catch (error) {
    if (error?.name === "AbortError") throw error;
  }
  if (!clientResult) return send();
  try {
    return await send(clientResult);
  } catch (error) {
    if (isInvalidClientResult(error)) {
      reportReplaced(clientResult);
      return send();
    }
    throw error;
  }
}
function pageClientFirst(tasks, observe) {
  return { tasks, provenance: () => ({ engine: "browser", model: builtInModelIdentity().model }), ...observe ? { observe } : {} };
}

// src/onDevice/clientFirstJudgement.ts
var JUDGEMENT_SCHEMAS = {
  extract: { type: "object", required: ["extract"], properties: { extract: { type: "array" } } },
  compare: { type: "object", required: ["compare"], properties: { compare: { type: "array" } } }
};
async function onDeviceJudgement(host, req) {
  if (!(await host.tasks.available()).has("json")) return null;
  const schema = JUDGEMENT_SCHEMAS[req.kind === "compare" ? "compare" : "extract"];
  let declined = false;
  const capture = capturingServed();
  const result = await judgeWith(async (system, payload) => {
    if (declined) return void 0;
    const out = await host.tasks.json({
      system,
      user: JSON.stringify(payload),
      schema,
      onServed: capture.onServed,
      ...req.signal ? { signal: req.signal } : {}
    });
    if (out === null) declined = true;
    return out ?? void 0;
  }, req);
  return declined ? null : jsonClientResult(result, host, capture.served());
}
function judgeClientFirstFor(host) {
  return (req, send) => withClientResult(() => onDeviceJudgement(host, req), send);
}

// src/onDevice/clientFirstSummary.ts
import { summarizeTranscript as summarizeTranscript3 } from "@seanhogg/builderforce-memory/working";
async function onDeviceTranscriptSummary(host, seed, signal) {
  if (seed.length < 2 || !(await host.tasks.available()).has("summarize")) return null;
  const capture = capturingServed();
  const completion = async (req) => await host.tasks.summarize(req.user, transcriptSummaryOptions(
    req.signal || !signal ? req : { ...req, signal },
    { onServed: capture.onServed }
  )) ?? "";
  return textClientResult(await summarizeTranscript3(completion, seed, signal), host, capture.served());
}

// src/pageEngines/fetchShim.ts
var globalFetch2 = (input, init) => fetch(input, init);
function refusal(status2, code, message = code) {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status: status2,
    headers: { "content-type": "application/json" }
  });
}
function refusalFor(engine, e) {
  if (e instanceof PageEngineError) return refusal(e.status, e.code, e.message);
  return refusal(500, `${engine.runtime}_engine_failed`, errorMessage(e));
}
function inBandError(e) {
  if (!(e instanceof PageEngineError)) return { message: errorMessage(e) };
  return { code: e.code, message: e.message.includes(e.code) ? e.message : `${e.code}: ${e.message}` };
}
var encoder = new TextEncoder();
var sseFrame = (data) => encoder.encode(`data: ${JSON.stringify(data)}

`);
var DONE_FRAME = encoder.encode("data: [DONE]\n\n");
function sseBody(first, chunks, signal) {
  let pending = first;
  return new ReadableStream({
    async pull(controller) {
      try {
        const next = pending ?? await chunks.next();
        pending = null;
        if (next.done) {
          controller.enqueue(DONE_FRAME);
          controller.close();
          return;
        }
        controller.enqueue(sseFrame(next.value));
      } catch (e) {
        if (signal?.aborted) {
          controller.error(e);
          return;
        }
        controller.enqueue(sseFrame({ error: inBandError(e) }));
        controller.close();
      }
    },
    cancel() {
      void chunks.return?.(void 0);
    }
  });
}
async function foldChunks(chunks) {
  let content = "";
  let model;
  let finish = null;
  let usage;
  const calls = /* @__PURE__ */ new Map();
  for (; ; ) {
    const next = await chunks.next();
    if (next.done) break;
    const chunk2 = next.value;
    model = chunk2.model ?? model;
    if (chunk2.usage) usage = chunk2.usage;
    for (const choice of chunk2.choices ?? []) {
      if (typeof choice.delta?.content === "string") content += choice.delta.content;
      for (const call2 of choice.delta?.tool_calls ?? []) {
        const slot = calls.get(call2.index) ?? { type: "function", function: { name: "", arguments: "" } };
        if (call2.id) slot.id = call2.id;
        if (call2.function?.name) slot.function.name += call2.function.name;
        if (call2.function?.arguments) slot.function.arguments += call2.function.arguments;
        calls.set(call2.index, slot);
      }
      if (choice.finish_reason) finish = choice.finish_reason;
    }
  }
  const toolCalls = [...calls.entries()].sort(([a], [b]) => a - b).map(([, call2]) => call2);
  const message = { role: "assistant", content, ...toolCalls.length > 0 ? { tool_calls: toolCalls } : {} };
  return {
    object: "chat.completion",
    ...model ? { model } : {},
    choices: [{ index: 0, message, finish_reason: finish ?? (toolCalls.length > 0 ? "tool_calls" : "stop") }],
    ...usage ? { usage } : {}
  };
}
async function answer(engine, init) {
  const signal = init.signal ?? void 0;
  if (signal?.aborted) throw abortReason(signal);
  let body;
  try {
    body = JSON.parse(typeof init.body === "string" ? init.body : "");
    if (!body || typeof body !== "object") throw new Error("not an object");
  } catch {
    return refusal(400, "invalid_request");
  }
  let chunks;
  try {
    chunks = (await engine.chatCompletions(body, signal))[Symbol.asyncIterator]();
    if (body.stream !== true) {
      return new Response(JSON.stringify(await foldChunks(chunks)), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }
    const first = await chunks.next();
    return new Response(sseBody(first, chunks, signal), {
      status: 200,
      headers: { "content-type": "text/event-stream" }
    });
  } catch (e) {
    void chunks?.return?.(void 0);
    if (signal?.aborted) throw e;
    return refusalFor(engine, e);
  }
}
function pageEnginesFetch(engines, base = globalFetch2) {
  const routes = new Map(engines.map((engine) => [localChatCompletionsUrl(engine.baseUrl), engine]));
  return (input, init) => {
    const engine = (init.method ?? "GET").toUpperCase() === "POST" ? routes.get(input) : void 0;
    return engine ? answer(engine, init) : base(input, init);
  };
}
async function probePageEngines(engines, options) {
  const probes = await Promise.all(engines.map((engine) => engine.probe(options)));
  return probes.filter((p) => p !== null);
}

// src/pageEngines/modelStore.ts
var builtInPort = (builtIn) => ({
  entry: () => builtIn.entry(),
  download: (onProgress, signal) => builtIn.download(onProgress, signal)
});
function createLocalModelStore2({ builtIn, ...options }) {
  return createLocalModelStore({
    ...options,
    ...builtIn ? { builtIn: builtInPort(builtIn) } : {},
    onFailure: (runtime, stage, error) => reportPageEngineFailure(runtime, stage, error)
  });
}

// src/builtInAi/builtInModels.ts
function rowOf(model) {
  return {
    ref: model.ref,
    runtime: "browser",
    model: model.model,
    label: model.label ?? model.model,
    family: "built-in",
    params: 0,
    bytes: 0,
    contextTokens: model.contextTokens ?? 0,
    tools: false,
    uses: ["chat"],
    recommended: true,
    source: { kind: "browser" },
    requires: { minBufferBytes: 0 }
  };
}
function createBuiltInModels(prober) {
  return {
    async entry() {
      const probe = await prober.probe();
      const model = probe?.models[0];
      if (!model) return null;
      return { row: rowOf(model), state: model.state ?? "ready" };
    },
    async download(onProgress, signal) {
      const result = await downloadBuiltInModel({ onProgress, ...signal ? { signal } : {} });
      if (result === "unavailable") throw new Error("engine_unavailable: browser");
    }
  };
}

// src/pageEngines/residentModel.ts
var settled = () => void 0;
function createResidentModel(create) {
  let engine;
  let resident;
  let tail = Promise.resolve();
  return {
    acquire(id, load) {
      const run = tail.then(async () => {
        engine ??= await create();
        if (resident !== id) {
          const previous = resident;
          resident = void 0;
          await load(engine, previous);
          resident = id;
        }
        return engine;
      });
      tail = run.then(settled, settled);
      return run;
    },
    get engine() {
      return engine;
    },
    get resident() {
      return resident;
    },
    evict(id) {
      if (resident !== id || !engine) return void 0;
      resident = void 0;
      return engine;
    }
  };
}

// src/pageEngines/webllmEngine.ts
var WEBLLM_MODEL_CACHE = "webllm/model";
var FORWARDED_FIELDS = [
  "tools",
  "tool_choice",
  "temperature",
  "top_p",
  "max_tokens",
  "stop",
  "seed",
  "frequency_penalty",
  "presence_penalty",
  "response_format"
];
var defaultLoader = () => import("@mlc-ai/web-llm");
function toWebLlmMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) throw new PageEngineError(400, "no_messages");
  const system = [];
  const rest = [];
  for (const raw of messages) {
    const message = raw ?? {};
    const text2 = messageText(message.content);
    if (text2 === null) throw new PageEngineError(400, "non_text_content_unsupported");
    if (message.role === "system") system.push(text2);
    else rest.push({ ...message, content: text2 });
  }
  const joined = system.filter((s) => s.trim().length > 0).join("\n\n");
  return [...joined ? [{ role: "system", content: joined }] : [], ...rest];
}
function createWebLlmEngine(options = {}) {
  const load = options.loadWebLlm ?? defaultLoader;
  const support = options.support ?? (() => webGpuSupport());
  let module;
  const webllm = () => module ??= load();
  const resident = createResidentModel(async () => {
    const lib = await webllm();
    return options.workerUrl ? new lib.WebWorkerMLCEngine(new Worker(options.workerUrl, { type: "module" })) : new lib.MLCEngine();
  });
  const residentEngine = (modelId, onProgress) => resident.acquire(modelId, async (engine) => {
    engine.setInitProgressCallback((r) => onProgress?.(r.progress));
    await engine.reload(modelId);
  });
  const cached2 = async (modelId) => {
    const storage = options.caches ?? globalThis.caches;
    if (storage && !await storage.has(WEBLLM_MODEL_CACHE)) return false;
    return (await webllm()).hasModelInCache(modelId);
  };
  const prober = memoizedProbe(
    "webllm",
    async () => catalogProbe("webllm", WEBLLM_ENGINE_BASE_URL, await support(), (row) => cached2(row.model)),
    options
  );
  async function chatCompletions(body, signal) {
    const modelId = typeof body.model === "string" ? body.model : "";
    const row = localCatalogModel(formatLocalModelRef("webllm", modelId));
    if (!row) throw new PageEngineError(404, "model_not_found");
    if (hasTools(body) && !row.tools) throw new PageEngineError(400, TOOLS_UNSUPPORTED);
    const messages = toWebLlmMessages(body.messages);
    const ready = await cached2(modelId).catch((e) => {
      throw new PageEngineError(503, "webllm_cache_unreadable", errorMessage(e));
    });
    if (!ready) throw new PageEngineError(503, "model_not_downloaded");
    if (signal?.aborted) throw abortReason(signal);
    let live;
    try {
      live = await residentEngine(modelId);
    } catch (e) {
      throw new PageEngineError(503, "webllm_engine_unavailable", errorMessage(e));
    }
    const request = { messages, stream: true, stream_options: { include_usage: true } };
    for (const field of FORWARDED_FIELDS) if (body[field] !== void 0) request[field] = body[field];
    if (!hasTools(body)) {
      delete request.tools;
      delete request.tool_choice;
    }
    return interruptible(await live.chat.completions.create(request), live, signal);
  }
  const models = {
    // A failed lookup rejects: the model store reads it (and reports why) per row.
    has: (modelId) => cached2(modelId),
    async download(modelId, onProgress, signal) {
      if (signal?.aborted) throw abortReason(signal);
      const onAbort = () => void resident.engine?.unload().catch((e) => reportPageEngineFailure("webllm", "unload", e));
      signal?.addEventListener("abort", onAbort, { once: true });
      try {
        await residentEngine(modelId, onProgress);
      } finally {
        signal?.removeEventListener("abort", onAbort);
      }
      if (signal?.aborted) throw abortReason(signal);
      onProgress?.(1);
      prober.invalidate();
    },
    async remove(modelId) {
      await resident.evict(modelId)?.unload();
      await (await webllm()).deleteModelAllInfoInCache(modelId);
      prober.invalidate();
    }
  };
  const logprobEngine = {
    runtime: "webllm",
    warm: () => resident.resident !== void 0 && resident.engine !== void 0,
    maxTopLogprobs: 5,
    async complete(body) {
      const engine = resident.engine;
      if (resident.resident === void 0 || !engine) return void 0;
      return await engine.chat.completions.create({ ...body, stream: false });
    }
  };
  return { runtime: "webllm", baseUrl: WEBLLM_ENGINE_BASE_URL, ...prober, chatCompletions, models, logprobEngine };
}
async function* interruptible(stream, engine, signal) {
  const onAbort = () => void engine.interruptGenerate();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    for await (const chunk2 of stream) {
      if (signal?.aborted) throw abortReason(signal);
      yield chunk2;
    }
    if (signal?.aborted) throw abortReason(signal);
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}

// src/pageEngines/pageEngineSet.ts
function createPageEngineSet(options = {}) {
  const hf = options.hf ?? createHfModelStore();
  const bfi = options.bfiWorker ? createBfiWorkerEngine({ ...options.bfiWorker, store: hf }) : void 0;
  const webllm = createWebLlmEngine(options.webllmWorkerUrl ? { workerUrl: options.webllmWorkerUrl } : {});
  const engines = [...bfi ? [bfi] : [], webllm, promptApiEngine];
  const store = createLocalModelStore2({
    ...bfi ? { hf } : {},
    webllm: webllm.models,
    support: { webllm: () => webGpuSupport(), ...bfi ? { bfi: bfi.support } : {} },
    engines,
    // The browser's own model: listed from the prober's `state`, downloaded through this
    // same store (a successful download invalidates the prober via `engines` above).
    builtIn: createBuiltInModels(promptApiEngine)
  });
  return {
    engines,
    store,
    probe: (probeOptions) => probePageEngines(engines, probeOptions),
    fetch: (base) => pageEnginesFetch(engines, base)
  };
}

// src/execution/kvcache/advanced.ts
var DECODER_FAMILIES = /* @__PURE__ */ new Set(["decoder-transformer", "llama", "gpt", "mistral", "qwen"]);
function isEnabled(flags, flag) {
  return flags?.[flag] === true;
}
function canSpeculative(caps) {
  return caps.speculativeDecoding && caps.hasDraftModel && DECODER_FAMILIES.has(caps.architecture);
}
function canContinuousBatch(caps) {
  return caps.continuousBatching && DECODER_FAMILIES.has(caps.architecture);
}
function canActivationSparsity(caps) {
  return caps.activationSparsity && caps.sparsityFraction > 0 && DECODER_FAMILIES.has(caps.architecture);
}
function decodeCost(input) {
  const applied = [];
  let per = input.computePerToken;
  if (input.sparsity) {
    per *= Math.max(0, 1 - input.sparsityFraction);
    applied.push("activationSparsity");
  }
  if (!input.speculative || input.tokens <= 0) {
    return { cost: input.tokens * per, applied };
  }
  applied.push("speculativeDecoding");
  const block = Math.max(1, input.draftLen);
  const blocks = Math.ceil(input.tokens / block);
  const accepted = Math.min(1, Math.max(0, input.draftAccuracy));
  const draftCost = blocks * block * input.draftPerToken;
  const verifyCost = blocks * input.verifyPerToken;
  const rejectCost = (1 - accepted) * input.tokens * per;
  const acceptCost = accepted * input.tokens * input.verifyPerToken;
  return { cost: draftCost + verifyCost + rejectCost + acceptCost, applied };
}

// src/execution/kvcache/runtime.ts
var DEFAULT_COSTS = {
  cacheHitPerToken: 0.05,
  computePerToken: 1,
  conversionPerToken: 0.2,
  draftPerToken: 0.15,
  verifyPerToken: 0.25
};
var DEFAULT_MAX_SESSIONS = 1024;
var DEFAULT_CAPS = {
  speculativeDecoding: false,
  continuousBatching: false,
  activationSparsity: false,
  hasDraftModel: false,
  sparsityFraction: 0,
  architecture: "decoder-transformer"
};
function partsOf(req) {
  return {
    modelId: req.model.id,
    weightsHash: req.model.weightsHash ?? req.model.id,
    tokenizerId: req.tokenizerId,
    positionalConfig: req.positionalConfig,
    attentionConfig: req.attentionConfig
  };
}
function mockOutput(tokens) {
  return tokens.map((t) => String.fromCharCode(97 + Math.abs(t) % 26)).join("");
}
function createKvCacheRuntime(options = {}) {
  const pageTokens = options.pageTokens ?? 16;
  const layers = options.layers ?? 12;
  const kvDim = options.kvDim ?? 64;
  const bytesPerToken = kvBytesPerToken(layers, kvDim);
  const maxBytes = options.maxBytes ?? 1 * 1024 * 1024;
  const cache2 = new PagedKvCache(maxBytes, pageTokens, bytesPerToken);
  const flags = {
    prefixCache: options.flags?.prefixCache !== false,
    preconvertQuant: options.flags?.preconvertQuant === true,
    speculativeDecoding: options.flags?.speculativeDecoding === true,
    continuousBatching: options.flags?.continuousBatching === true,
    activationSparsity: options.flags?.activationSparsity === true
  };
  const caps = { ...DEFAULT_CAPS, ...options.capabilities };
  const costs = { ...DEFAULT_COSTS, ...options.costs };
  const scorer = options.qualityScorer ?? defaultQualityScorer;
  const qualityBaseline = options.qualityBaseline ?? "fp16";
  const qualityTolerance = options.qualityTolerance ?? DEFAULT_QUALITY_TOLERANCE;
  const draftLen = options.draftLen ?? 4;
  const draftAccuracy = options.draftAccuracy ?? 0.8;
  const preconvertTo = options.preconvertTo ?? "q4";
  const maxSessions = Math.max(1, options.maxSessions ?? DEFAULT_MAX_SESSIONS);
  const sessions = /* @__PURE__ */ new Map();
  function noteSession(sessionId) {
    sessions.delete(sessionId);
    sessions.set(sessionId, true);
    for (const oldest of sessions.keys()) {
      if (sessions.size <= maxSessions) break;
      sessions.delete(oldest);
    }
  }
  function generateOne(request, batchShare = 1) {
    const compat = partsOf(request);
    const encoded = encodeCompatibilityKey(compat);
    if (request.sessionId) noteSession(request.sessionId);
    const quantPlan = planQuantization({
      native: request.model.quantization,
      backend: "mock",
      preconvert: flags.preconvertQuant,
      preconvertTo
    });
    const applied = [];
    let cachedTokens = 0;
    let servedFromCache = false;
    let evictedPages = 0;
    if (flags.prefixCache) {
      applied.push("prefixCache");
      const hit = cache2.lookup(compat, request.tokens);
      if (hit.compatKey === encoded.key && hit.matched > 0) {
        cachedTokens = hit.matched;
        servedFromCache = true;
      }
    }
    const computeTokens = Math.max(0, request.tokens.length - cachedTokens) + (request.maxNewTokens ?? 0);
    const speculative = flags.speculativeDecoding && canSpeculative(caps);
    const sparsity = flags.activationSparsity && canActivationSparsity(caps);
    const decode = decodeCost({
      tokens: computeTokens,
      computePerToken: costs.computePerToken,
      speculative,
      sparsity,
      draftLen,
      draftAccuracy,
      draftPerToken: costs.draftPerToken,
      verifyPerToken: costs.verifyPerToken,
      sparsityFraction: caps.sparsityFraction
    });
    for (const f of decode.applied) if (!applied.includes(f)) applied.push(f);
    const hitCost = cachedTokens * costs.cacheHitPerToken;
    const convertCost = quantPlan.converted ? request.tokens.length * costs.conversionPerToken : 0;
    if (quantPlan.converted) applied.push("preconvertQuant");
    const simulatedMs = (hitCost + decode.cost + convertCost) * batchShare;
    const params = (request.model.paramsB ?? 1.1) * 1e9;
    const bw = bandwidthBytes(params, quantPlan, request.tokens.length, kvDim);
    const output = request.output ?? mockOutput(request.tokens);
    const baselineOutput = request.baselineOutput ?? output;
    const qualityScore = scorer({
      output,
      baselineOutput,
      quantization: quantPlan.runtime,
      baselineQuantization: qualityBaseline
    });
    const withinTolerance = qualityScore >= 1 - qualityTolerance;
    if (flags.prefixCache) {
      const put = cache2.put(compat, request.tokens);
      evictedPages = put.evicted;
    }
    return {
      output,
      compatibilityKey: encoded.key,
      cachedTokens,
      computeTokens,
      simulatedMs,
      bandwidthBytes: bw,
      qualityScore,
      withinTolerance,
      servedFromCache,
      optimizationsApplied: applied,
      evictedPages,
      quantPlan
    };
  }
  return {
    async generate(request) {
      return generateOne(request, 1);
    },
    async generateBatch(requests) {
      if (requests.length === 0) return [];
      const continuous = flags.continuousBatching && canContinuousBatch(caps) && requests.length > 1;
      if (!continuous) {
        const out = [];
        for (const r of requests) out.push(generateOne(r, 1));
        return out;
      }
      const maxTokens = requests.reduce((m, r) => Math.max(m, r.tokens.length + (r.maxNewTokens ?? 0)), 0);
      const sequential = requests.reduce((s, r) => s + (r.tokens.length + (r.maxNewTokens ?? 0)), 0);
      const share = sequential === 0 ? 1 : maxTokens / sequential;
      return requests.map((r) => {
        const result = generateOne(r, share);
        if (!result.optimizationsApplied.includes("continuousBatching")) {
          result.optimizationsApplied.push("continuousBatching");
        }
        return result;
      });
    },
    lookup(request) {
      const compat = partsOf(request);
      const hit = cache2.lookup(compat, request.tokens);
      return { matched: hit.matched, key: hit.compatKey };
    },
    setEnabled(flag, enabled) {
      flags[flag] = enabled;
    },
    isEnabled(flag) {
      return isEnabled(flags, flag);
    },
    stats() {
      return {
        hits: cache2.hits,
        misses: cache2.misses,
        pages: cache2.pages,
        bytes: cache2.bytes,
        evictions: cache2.evictions,
        sessions: sessions.size
      };
    },
    clear() {
      cache2.clear();
      sessions.clear();
    }
  };
}

// src/run/canvasRequestConformance.ts
var SURFACE_OWNED_KEYS = ["modelPort", "transport", "maxTurns", "maxIterations", "turnBudget", "budget", "maxRunBudgetUsd"];
function canvasRequestViolations(request, shaping, failover) {
  const bad = [];
  if (request.entryPoint !== "canvas") bad.push(`entryPoint is ${String(request.entryPoint)}, expected 'canvas'`);
  if (typeof request.resolvedSystemPrompt !== "string" || request.resolvedSystemPrompt.trim() === "") bad.push("resolvedSystemPrompt is empty");
  if (typeof request.stream !== "function") bad.push("stream (the shared model transport) is not set");
  if (!request.persistence || typeof request.persistence.sendMessages !== "function") bad.push("persistence port is not set");
  if (typeof request.userTurn !== "string") bad.push("userTurn is not set");
  if (!Array.isArray(request.tools)) bad.push("tools is not set");
  if (typeof request.runTool !== "function") bad.push("runTool is not set");
  if (typeof request.reportRunRecord !== "function") bad.push("reportRunRecord (the uniform outcome row) is not set");
  if (typeof request.afterSettle !== "function") bad.push("afterSettle (the surface tail) is not set");
  if (!request.deliveryRungs) bad.push("deliveryRungs (surface data for the shared ladder) is not set");
  if (failover) {
    const expected = failoverPickFallback(failover.policy, { ...failover.strict ? { strict: true } : {}, internalNext: () => void 0 });
    if (expected && typeof request.pickFallbackModel !== "function") bad.push("pickFallbackModel (the shared failover selector) is not set");
    if (!expected && typeof request.pickFallbackModel === "function") bad.push("pickFallbackModel is set but the failover policy forbids it (a silent failover)");
  }
  if (request.serverChatId !== null) bad.push("serverChatId must be null on a string-keyed canvas run");
  for (const key of SURFACE_OWNED_KEYS) {
    if (request[key] !== void 0) bad.push(`surface-owned field ${key} is set (the shared run owns it)`);
  }
  if (shaping) {
    if (request.maxTokens !== effortProfile(shaping.effort).maxTokens) bad.push("maxTokens is not the shared effort profile's");
    if (JSON.stringify(request.reasoning ?? null) !== JSON.stringify(reasoningForRun(shaping) ?? null)) bad.push("reasoning is not the shared run shaping's");
  }
  return bad;
}

// src/composerDirectives.ts
var WEB_FETCH_TOOL_NAME = "builtin_web_fetch";
function buildComposerDirectives(o) {
  const parts = [];
  const { directive } = effortProfile(o.effort);
  if (directive) parts.push(directive);
  if (o.web) {
    parts.push(
      `You may browse the web: when a question needs current or external information, call the \`${WEB_FETCH_TOOL_NAME}\` tool to read the relevant URL(s) rather than relying on memory, and cite the sources you use.`
    );
  }
  return parts.join("\n\n");
}

// src/composerCommands/contributions.tsx
import { createContext as createContext2, useCallback, useContext as useContext2, useEffect as useEffect2, useMemo as useMemo2, useRef, useState } from "react";
import { jsx as jsx2 } from "react/jsx-runtime";
var EMPTY = { executors: {}, environments: [], unavailable: {} };
var ContributionsContext = createContext2(EMPTY);
var RegistrarContext = createContext2(null);
function ComposerCommandsProvider({ children }) {
  const entries = useRef([]);
  const [version2, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const register = useCallback((contribution) => {
    const token = /* @__PURE__ */ Symbol("composer-command-registration");
    entries.current = [...entries.current, { contribution, token }];
    bump();
    return () => {
      entries.current = entries.current.filter((entry) => entry.token !== token);
      bump();
    };
  }, [bump]);
  const value = useMemo2(() => {
    const executors = {};
    const environments = /* @__PURE__ */ new Map();
    const unavailable = {};
    for (const { contribution } of entries.current) {
      Object.assign(executors, contribution.executors);
      Object.assign(unavailable, contribution.unavailable);
      for (const choice of contribution.environments ?? []) environments.set(choice.value, choice);
    }
    return { executors, environments: [...environments.values()], unavailable };
  }, [version2]);
  return /* @__PURE__ */ jsx2(RegistrarContext.Provider, { value: register, children: /* @__PURE__ */ jsx2(ContributionsContext.Provider, { value, children }) });
}
function useComposerCommandContributions() {
  return useContext2(ContributionsContext);
}
var signatureOf = (contribution) => JSON.stringify([
  Object.keys(contribution.executors).sort(),
  (contribution.environments ?? []).map((choice) => [choice.value, choice.label ?? null]),
  Object.entries(contribution.unavailable ?? {}).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
]);
function useRegisterComposerCommands(contribution) {
  const register = useContext2(RegistrarContext);
  const latest = useRef(contribution);
  useEffect2(() => {
    latest.current = contribution;
  }, [contribution]);
  const signature = contribution ? signatureOf(contribution) : null;
  useEffect2(() => {
    if (!register || signature === null) return;
    const first = latest.current;
    if (!first) return;
    const executors = {};
    for (const id of Object.keys(first.executors)) {
      executors[id] = (args, context) => {
        const run = latest.current?.executors[id];
        if (!run) return Promise.reject(new ComposerCommandGoneError(id));
        return context ? run(args, context) : run(args);
      };
    }
    return register({
      executors,
      ...first.environments ? { environments: first.environments } : {},
      ...first.unavailable ? { unavailable: first.unavailable } : {}
    });
  }, [register, signature]);
}

// src/useToolConfirmationGate.ts
import { useCallback as useCallback2, useEffect as useEffect3, useRef as useRef2, useState as useState2 } from "react";
function useToolConfirmationGate(options) {
  const { isMutating, persistence, defaultOn = false } = options;
  const [autoApprove, setAutoApproveState] = useState2(defaultOn);
  const autoApproveRef = useRef2(defaultOn);
  const persistenceRef = useRef2(persistence);
  persistenceRef.current = persistence;
  useEffect3(() => {
    const stored = persistenceRef.current?.read();
    const initial = stored ?? defaultOn;
    autoApproveRef.current = initial;
    setAutoApproveState(initial);
  }, [defaultOn]);
  const setAutoApprove = useCallback2((on) => {
    autoApproveRef.current = on;
    setAutoApproveState(on);
    persistenceRef.current?.write(on);
  }, []);
  const needsConfirm = useCallback2(
    (req) => isMutating(req.name, req.args) && !autoApproveRef.current,
    [isMutating]
  );
  const answerQuestion = useCallback2(
    (question) => {
      if (!autoApproveRef.current) return null;
      const options2 = question.options ?? [];
      const pick = options2.find((o) => o.recommended) ?? options2[0];
      return pick ? pick.label : null;
    },
    []
  );
  return { autoApprove, setAutoApprove, needsConfirm, answerQuestion };
}
function localStorageConfirmationPersistence(key) {
  return {
    read() {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? void 0 : raw !== "0";
      } catch {
        return void 0;
      }
    },
    write(on) {
      try {
        localStorage.setItem(key, on ? "1" : "0");
      } catch {
      }
    }
  };
}

// ../packages/asset-limits/src/index.ts
var ASSET_MAX_BYTES = 10 * 1024 * 1024;
var ASSET_MAX_VIDEO_BYTES = 100 * 1024 * 1024;

// src/uploadUrls.ts
function brainUploadUrl(baseUrl, key) {
  return `${baseUrl}/api/brain/uploads/${key}`;
}
function signedBrainFileUrl(baseUrl, key, signed) {
  return `${baseUrl}/api/brain-files/${key}?exp=${signed.exp}&sig=${encodeURIComponent(signed.sig)}`;
}
var BRAIN_UPLOAD_SIGN_PATH = "/api/brain/uploads/sign";
var BRAIN_UPLOAD_PATH = "/api/brain/upload";

// src/evermindMemory.ts
var MAX_CITED_ANCHORS = 16;
function citedPathAnchors(answer2) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const re = /(?:^|[\s`'"(\[])((?:\.{0,2}\/)?(?:[\w@.-]+\/)+[\w@.-]+\.[A-Za-z0-9]{1,8})(?::\d+)?(?=$|[\s`'"),.:;\]])/g;
  for (const m of (answer2 ?? "").matchAll(re)) {
    const path = m[1].replace(/^\.\/+/, "");
    if (seen.has(path)) continue;
    seen.add(path);
    out.push({ path });
    if (out.length >= MAX_CITED_ANCHORS) break;
  }
  return out;
}
function projectMemoryHooks(projectId, request, chatId, surface2 = "web") {
  const json = { "Content-Type": "application/json" };
  const chatParam = chatId != null && chatId > 0 ? `&chatId=${chatId}` : "";
  return {
    recall: (query) => request(`/api/projects/${projectId}/evermind/recall`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ query, ...chatId != null ? { chatId } : {} })
    }).catch(() => null),
    answer: (query, opts) => request(
      `/api/projects/${projectId}/answer?query=${encodeURIComponent(query)}&tools=${opts.toolsAvailable ? "1" : "0"}${chatParam}&surface=${surface2}${opts.model ? `&model=${encodeURIComponent(opts.model)}` : ""}${opts.probe ? "&probe=1" : ""}`
    ).then((r) => r?.answer ?? null).catch(() => null),
    cacheAnswer: (query, answer2, origin, fileAnchors) => {
      const anchors = fileAnchors?.length ? fileAnchors : citedPathAnchors(answer2);
      void request(`/api/projects/${projectId}/answer`, {
        method: "POST",
        headers: json,
        // `chatId` is what the server prices the cached answer from (that chat's own
        // usage row) and gates on (its Memory switch); `origin` only serves an older API.
        body: JSON.stringify({
          question: query,
          answer: answer2,
          ...chatId != null && chatId > 0 ? { chatId } : {},
          ...origin ? { origin } : {},
          ...anchors.length ? { fileAnchors: anchors } : {}
        })
      }).catch(() => {
      });
    }
  };
}

// src/index.ts
import { formatEvermindMemoryBlock as formatEvermindMemoryBlock3, countReconciledMemories as countReconciledMemories2 } from "@seanhogg/builderforce-memory/evermind";

// src/onDeviceMemory.ts
var ON_DEVICE_ANSWER_THRESHOLD = 0.985;
function onDeviceMemoryHooks(load) {
  const store = async () => {
    try {
      return await load();
    } catch {
      return null;
    }
  };
  return {
    answer: async (query) => {
      const cache2 = await store();
      if (!cache2) return null;
      try {
        const hit = await cache2.lookup(query);
        if (!hit || hit.score < ON_DEVICE_ANSWER_THRESHOLD || !hit.response.trim()) return null;
        return { text: hit.response, source: "qa-cache" };
      } catch {
        return null;
      }
    },
    cacheAnswer: async (query, answer2) => {
      const cache2 = await store();
      if (!cache2) return;
      try {
        await cache2.store(query, answer2);
      } catch {
      }
    }
  };
}
function composeEvermindHooks(...layers) {
  const present = layers.filter((l) => !!l);
  const recall = present.find((l) => l.recall)?.recall;
  const answering = present.filter((l) => l.answer);
  const caching = present.filter((l) => l.cacheAnswer);
  if (!recall && answering.length === 0 && caching.length === 0) return void 0;
  return {
    recall: recall ?? (async () => null),
    ...answering.length ? {
      answer: async (query, opts) => {
        for (const layer of answering) {
          const hit = await layer.answer?.(query, opts);
          if (hit) return hit;
        }
        return null;
      }
    } : {},
    ...caching.length ? {
      cacheAnswer: (query, answer2, origin, fileAnchors) => {
        const args = fileAnchors?.length ? [query, answer2, origin, fileAnchors] : origin ? [query, answer2, origin] : [query, answer2];
        for (const layer of caching) {
          try {
            void Promise.resolve(layer.cacheAnswer?.(...args)).catch(() => {
            });
          } catch {
          }
        }
      }
    } : {}
  };
}

// src/onDeviceStore.ts
import { hasWebGpu } from "@seanhogg/builderforce-memory-engine/device";
var embedder = null;
function sharedEmbedder() {
  if (embedder) return embedder;
  const attempt = (async () => {
    if (!hasWebGpu()) return null;
    const mod = await import("@seanhogg/builderforce-memory");
    const runtime = await mod.SSM.create({ session: { modelSize: "small" } });
    return (text2) => runtime.embed(text2);
  })().catch((err) => {
    if (embedder === attempt) embedder = null;
    reportPageEngineFailure("browser", "load", err);
    return null;
  });
  embedder = attempt;
  return attempt;
}
var stores = /* @__PURE__ */ new Map();
function loadOnDeviceAnswerStore(scope) {
  if (!hasWebGpu()) return Promise.resolve(null);
  const existing = stores.get(scope);
  if (existing) return existing;
  const built = (async () => {
    const embed = await sharedEmbedder();
    if (!embed) return null;
    const mod = await import("@seanhogg/builderforce-memory");
    return new mod.SemanticCache({
      embed,
      threshold: ON_DEVICE_ANSWER_THRESHOLD,
      ttlMs: 24 * 60 * 60 * 1e3
    });
  })().catch((err) => {
    reportPageEngineFailure("browser", "load", err);
    return null;
  });
  stores.set(scope, built);
  void built.then((store) => {
    if (store == null) stores.delete(scope);
  });
  return built;
}
function resetOnDeviceStoresForTests() {
  stores.clear();
  embedder = null;
}

// src/BrainActionsContext.tsx
import { createContext as createContext3, useCallback as useCallback3, useContext as useContext3, useEffect as useEffect4, useMemo as useMemo3, useRef as useRef3, useState as useState3 } from "react";

// ../packages/builderforce-mcp/src/tool.ts
function requiresWriteApproval(tool) {
  return "effect" in tool ? tool.effect !== "read" : tool.mutates !== false;
}
function toOpenAI(tool) {
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: "inputSchema" in tool ? tool.inputSchema : tool.parameters
    }
  };
}

// ../packages/builderforce-mcp/src/naming.ts
var IDENTIFIER = /^[A-Za-z0-9]+(?:[_-][A-Za-z0-9]+)*$/;
var PLATFORM_ID = /^([A-Za-z0-9]+(?:_[A-Za-z0-9]+)*)\.([A-Za-z0-9]+(?:[_-][A-Za-z0-9]+)*)$/;
var ESCAPE_PREFIX = "encoded-";
var MAX_NAME_LENGTH = 64;
function encode(value, force = false) {
  if (!force && IDENTIFIER.test(value) && !value.startsWith(ESCAPE_PREFIX)) return value;
  if (/[\uD800-\uDFFF]/u.test(value)) throw new Error("Invalid Unicode in MCP name");
  return ESCAPE_PREFIX + Array.from(new TextEncoder().encode(value), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function advertiseName(source, tool) {
  if (!source || !tool) throw new Error("An MCP name requires a source and tool");
  const platformId = source === "platform" ? PLATFORM_ID.exec(tool) : null;
  const readableTool = platformId && `${platformId[1].replaceAll("_", "-")}_${platformId[2]}`;
  const token = readableTool && !readableTool.startsWith(ESCAPE_PREFIX) ? readableTool : encode(tool, source === "platform");
  const name = `${encode(source)}__${token}`;
  if (name.length > MAX_NAME_LENGTH) throw new Error("MCP name exceeds 64 characters");
  return name;
}
function counts(names) {
  const result = /* @__PURE__ */ new Map();
  for (const name of names) result.set(name, (result.get(name) ?? 0) + 1);
  return result;
}
function toolWireNameCodec(catalogNames, wireNames) {
  if (!wireNames?.length) return void 0;
  const dispatchId = /^[A-Za-z0-9_-]+$/;
  const valid = /^[A-Za-z0-9_-]{1,64}$/;
  const catalog = counts(catalogNames);
  const candidates = wireNames.filter(({ name, wireName }) => dispatchId.test(name) && valid.test(wireName) && catalog.get(name) === 1 && !catalog.has(wireName));
  const names = counts(candidates.map(({ name }) => name));
  const aliases = counts(candidates.map(({ wireName }) => wireName));
  const mappings = candidates.filter(({ name, wireName }) => names.get(name) === 1 && aliases.get(wireName) === 1);
  if (!mappings.length) return void 0;
  const outgoing = new Map(mappings.map(({ name, wireName }) => [name, wireName]));
  const incoming = new Map(mappings.map(({ name, wireName }) => [wireName, name]));
  const mentioned = new RegExp(`(?<![A-Za-z0-9_-])(?:${[...outgoing.keys()].join("|")})(?![A-Za-z0-9_-])`, "g");
  const toWire = (name) => outgoing.get(name) ?? name;
  return {
    toWire,
    fromWire: (name) => incoming.get(name) ?? name,
    mapPrompt: (text2) => text2.replace(mentioned, toWire)
  };
}

// ../packages/builderforce-mcp/src/relay.ts
var PLATFORM_EXTENSION_ID = "builtin";
var MCP_CALL_PATH = "/llm/v1/mcp/call";
function platformWireToolName(entry) {
  if (entry.extensionId !== PLATFORM_EXTENSION_ID) return void 0;
  try {
    return advertiseName("platform", entry.tool);
  } catch {
    return void 0;
  }
}
function relayDispatchCatalog(entries) {
  const aliases = /* @__PURE__ */ new Map();
  const advertised = new Set(entries.map(({ name }) => name));
  for (const { legacyName } of entries) {
    if (legacyName) aliases.set(legacyName, (aliases.get(legacyName) ?? 0) + 1);
  }
  return entries.map((entry) => {
    const { name, legacyName } = entry;
    if (legacyName && legacyName !== name && aliases.get(legacyName) === 1 && !advertised.has(legacyName)) {
      return { ...entry, name: legacyName, wireName: name };
    }
    const wireName = legacyName ? void 0 : platformWireToolName(entry);
    return wireName && wireName !== name ? { ...entry, wireName } : entry;
  });
}
function mcpCatalogPath(surface2, names) {
  const query = [
    ...surface2 ? [`surface=${encodeURIComponent(surface2)}`] : [],
    ...names ? [`names=${names}`] : []
  ];
  return "/llm/v1/mcp/tools" + (query.length ? `?${query.join("&")}` : "");
}
function mcpCallRequest(call2) {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(call2)
  };
}
async function readMcpRelayCatalog(response, failure) {
  if (!response.ok) throw new Error(failure?.(response.status) ?? `tool catalog unavailable (HTTP ${response.status})`);
  const body = await response.json();
  return Array.isArray(body.tools) ? body.tools : [];
}
function createMcpRelay(options) {
  const fetcher = options.fetch ?? fetch;
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  function request(path, init = {}) {
    const headers = {
      Accept: "application/json",
      ...options.token ? { Authorization: `Bearer ${options.token}` } : {},
      ...init.headers,
      ...options.headers
    };
    const signal = options.timeoutMs === void 0 ? void 0 : AbortSignal.timeout(options.timeoutMs);
    return fetcher(baseUrl + path, { ...init, headers, ...signal ? { signal } : {} });
  }
  return {
    list: async (surface2, failure) => readMcpRelayCatalog(await request(mcpCatalogPath(surface2, options.catalogNames)), failure),
    call: (call2) => request(MCP_CALL_PATH, mcpCallRequest(call2))
  };
}

// src/toolSpecs.ts
function toolSpecsFor(actions) {
  return actions.map(toOpenAI);
}

// src/BrainActionsContext.tsx
import { jsx as jsx3 } from "react/jsx-runtime";
var BrainActionsContext = createContext3(null);
var BrainRegistrarContext = createContext3(null);
function BrainActionsProvider({ children }) {
  const registry2 = useRef3(/* @__PURE__ */ new Map());
  const [version2, setVersion] = useState3(0);
  const bump = useCallback3(() => setVersion((v) => v + 1), []);
  const register = useCallback3((actions) => {
    const token = /* @__PURE__ */ Symbol("brain-action-registration");
    for (const action of actions) {
      registry2.current.set(action.name, { action, token });
    }
    bump();
    return () => {
      for (const action of actions) {
        const cur = registry2.current.get(action.name);
        if (cur && cur.token === token) registry2.current.delete(action.name);
      }
      bump();
    };
  }, [bump]);
  const runTool = useCallback3(async (name, args) => {
    const entry = registry2.current.get(name);
    if (!entry) {
      return { error: `Unknown tool: ${name}` };
    }
    try {
      return await entry.action.run(args);
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Tool execution failed" };
    }
  }, []);
  const isMutating = useCallback3((name, args) => {
    const entry = registry2.current.get(name);
    return entry ? isBrainActionMutating(entry.action, args) : isMutatingTool(name);
  }, []);
  const { toolSpecs, wireToolNames } = useMemo3(() => {
    const actions = [...registry2.current.values()].map(({ action }) => action);
    return {
      toolSpecs: toolSpecsFor(actions),
      wireToolNames: actions.flatMap(({ name, wireName }) => wireName ? [{ name, wireName }] : [])
    };
  }, [version2]);
  const value = useMemo3(
    () => ({ toolSpecs, wireToolNames, runTool, isMutating, register }),
    [toolSpecs, wireToolNames, runTool, isMutating, register]
  );
  return /* @__PURE__ */ jsx3(BrainRegistrarContext.Provider, { value: register, children: /* @__PURE__ */ jsx3(BrainActionsContext.Provider, { value, children }) });
}
function useBrainActions() {
  const ctx = useContext3(BrainActionsContext);
  if (!ctx) {
    throw new Error("useBrainActions must be used within a BrainActionsProvider");
  }
  return ctx;
}
function declarationSignature(actions) {
  try {
    return JSON.stringify(
      actions.map((a) => [a.name, a.wireName, a.description, a.parameters, typeof a.mutates === "function" ? "fn" : a.mutates ?? false])
    );
  } catch {
    return actions.map((a) => a.name).join(",");
  }
}
function liveAction(name, latest) {
  const current = () => latest.current.find((a) => a.name === name);
  return {
    name,
    get wireName() {
      return current()?.wireName;
    },
    get description() {
      return current()?.description ?? "";
    },
    get parameters() {
      return current()?.parameters ?? { type: "object", properties: {} };
    },
    get mutates() {
      return current()?.mutates ?? true;
    },
    run: (args) => {
      const action = current();
      if (!action) return { error: `Unknown tool: ${name}` };
      return action.run(args);
    }
  };
}
function useRegisterBrainActions(actions) {
  const register = useContext3(BrainRegistrarContext);
  const latest = useRef3(actions);
  useEffect4(() => {
    latest.current = actions;
  }, [actions]);
  const signature = declarationSignature(actions);
  const names = actions.map((a) => a.name).join(",");
  useEffect4(() => {
    if (!register || names === "") return;
    return register(names.split(",").map((name) => liveAction(name, latest)));
  }, [register, signature]);
}
function isBrainActionMutating(action, args) {
  const m = action.mutates;
  let declared;
  if (typeof m === "function") {
    try {
      declared = !!m(args);
    } catch {
      return true;
    }
  } else {
    declared = m;
  }
  return isMutatingTool(action.name, { mutates: declared });
}

// src/useMcpExtensions.ts
import { useEffect as useEffect5, useMemo as useMemo4, useRef as useRef4, useState as useState4 } from "react";

// src/mcpToolStatus.ts
var status = { count: 0, error: null, loading: true };
function setMcpToolStatus(next) {
  status = next;
}
function getMcpToolStatus() {
  return status;
}

// src/mcpCatalog.ts
var CREATE_DEDUPE_MS = 8e3;
var recentCreates = /* @__PURE__ */ new Map();
function nowMs2() {
  return typeof Date !== "undefined" ? Date.now() : 0;
}
function isCreateTool(name, tool) {
  return /(^|_)create($|_)/.test(name) || tool.endsWith(".create");
}
function isErrorResult(out) {
  return !!out && typeof out === "object" && typeof out.error === "string";
}
async function fetchMcpToolEntries(transport, skipExtensionIds = []) {
  const tools = await createMcpRelay({
    baseUrl: transport.baseUrl,
    token: transport.getToken(),
    fetch: transport.mcpFetch,
    catalogNames: "canonical"
  }).list();
  const skip = new Set(skipExtensionIds);
  return relayDispatchCatalog(tools.filter((tool) => !skip.has(tool.extensionId)));
}
function mcpActionsFrom(entries, transport, onToolResult, localTools, toolWireName) {
  return entries.map((entry) => ({
    name: entry.name,
    wireName: toolWireName ? toolWireName(entry) : entry.wireName,
    description: entry.description,
    parameters: entry.parameters,
    // Gate writes off the advertised flag; only an explicit mutates=false is
    // read-only. Undefined (external servers) ⇒ mutating, so the host's
    // confirm-before-mutate gate fires (fail safe).
    mutates: requiresWriteApproval(entry),
    run: async (args) => {
      const mutating = requiresWriteApproval(entry);
      const local = localTools?.(entry);
      const token = local ? null : transport.getToken();
      const exec = async () => {
        if (local) {
          const out2 = await local(args);
          onToolResult?.({ name: entry.name, tool: entry.tool, extensionId: entry.extensionId, mutating, ok: !isErrorResult(out2) });
          return out2;
        }
        const relay = createMcpRelay({ baseUrl: transport.baseUrl, token, fetch: transport.mcpFetch });
        const res = await relay.call({ extensionId: entry.extensionId, tool: entry.tool, arguments: args });
        const body = await res.json().catch(() => ({}));
        const out = !res.ok ? { error: body.error ?? `MCP call failed (${res.status})` } : body.result ?? body;
        onToolResult?.({
          name: entry.name,
          tool: entry.tool,
          extensionId: entry.extensionId,
          mutating,
          ok: res.ok && !isErrorResult(out)
        });
        return out;
      };
      if (token && mutating && isCreateTool(entry.name, entry.tool)) {
        const key = JSON.stringify([transport.baseUrl, token, transport.workspaceScope, entry.extensionId, entry.tool, stableStringify(args)]);
        const now = nowMs2();
        const prior = recentCreates.get(key);
        if (prior && now - prior.at < CREATE_DEDUPE_MS) return prior.result;
        const result = exec();
        recentCreates.set(key, { at: now, result });
        for (const [k, v] of recentCreates) if (now - v.at >= CREATE_DEDUPE_MS) recentCreates.delete(k);
        const drop = () => {
          if (recentCreates.get(key)?.result === result) recentCreates.delete(key);
        };
        result.then((out) => {
          if (isErrorResult(out)) drop();
        }).catch(drop);
        return result;
      }
      return exec();
    }
  }));
}

// src/useMcpExtensions.ts
function useMcpExtensions(options) {
  const { transport: modelTransport } = useBrainConfig();
  const transport = options?.transport ?? modelTransport;
  const [entries, setEntries] = useState4([]);
  const [loading, setLoading] = useState4(true);
  const [error, setError] = useState4(null);
  const skipKey = (options?.skipExtensionIds ?? []).join(",");
  const onToolResultRef = useRef4(options?.onToolResult);
  onToolResultRef.current = options?.onToolResult;
  const localToolsRef = useRef4(options?.localTools);
  localToolsRef.current = options?.localTools;
  const toolWireName = options?.toolWireName;
  useEffect5(() => {
    let cancelled = false;
    fetchMcpToolEntries(transport, skipKey ? skipKey.split(",") : []).then((tools) => {
      if (cancelled) return;
      setEntries(tools);
      setError(null);
    }).catch((e) => {
      if (cancelled) return;
      setEntries([]);
      setError(e instanceof Error ? e.message : "tool catalog fetch failed");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [transport, skipKey]);
  const actions = useMemo4(
    () => mcpActionsFrom(entries, transport, (info) => onToolResultRef.current?.(info), (entry) => localToolsRef.current?.(entry), toolWireName),
    [entries, transport, toolWireName]
  );
  useRegisterBrainActions(actions);
  useEffect5(() => {
    setMcpToolStatus({ count: actions.length, error, loading });
  }, [actions.length, error, loading]);
  return { loading, toolCount: actions.length, error };
}

// src/toolRouter.ts
var TOOL_ROUTER_FIND = "builtin_tools_find";
var TOOL_ROUTER_DESCRIBE = "builtin_tools_describe";
var TOOL_ROUTER_INVOKE = "builtin_tools_invoke";
function isRouterTool(name) {
  return name === TOOL_ROUTER_FIND || name === TOOL_ROUTER_DESCRIBE || name === TOOL_ROUTER_INVOKE;
}
var FIND_LIMIT = 25;
function routerToolSpecs(catalogSize) {
  const preamble = `This conversation has ${catalogSize} platform tools available in total, but only the most relevant ones are listed directly on each turn.`;
  return [
    {
      type: "function",
      function: {
        name: TOOL_ROUTER_FIND,
        description: `${preamble} Search ALL of them by keyword and get back their names and descriptions. Use this FIRST whenever the tool you want is not in your visible list \u2014 do NOT assume a capability is missing, and never write a tool call as plain text.`,
        parameters: {
          type: "object",
          properties: {
            query: { type: "string", description: 'Keywords, e.g. "tickets backlog status" or "pull request".' }
          },
          required: ["query"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: TOOL_ROUTER_DESCRIBE,
        description: `${preamble} Get the exact parameter schema for one tool by name, so you can build its arguments before calling it with ${TOOL_ROUTER_INVOKE}.`,
        parameters: {
          type: "object",
          properties: {
            name: { type: "string", description: `Exact tool name, e.g. "builtin_chats_list_tickets".` }
          },
          required: ["name"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: TOOL_ROUTER_INVOKE,
        description: `${preamble} Call ANY of them by name, including ones not listed on this turn. This is a real call and it really executes \u2014 use it instead of describing what you would call.`,
        parameters: {
          type: "object",
          properties: {
            name: { type: "string", description: 'Exact tool name to call; a catalog id such as "tasks.archive_many" is accepted too.' },
            args: { type: "object", description: "Arguments object for that tool." }
          },
          required: ["name"]
        }
      }
    }
  ];
}
function words(text2) {
  return text2.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
}
var APP_MANIFEST_ALIAS_PHRASES = ["app manifest", "builderforce.json", "ai resource"];
var APP_MANIFEST_TOOL_NAMES = /* @__PURE__ */ new Set([
  advertisedToolName("app_manifest.schema"),
  advertisedToolName("app_manifest.validate")
]);
function findTools(catalog, query, limit = FIND_LIMIT) {
  const terms = words(query);
  const lowered = query.toLowerCase();
  const manifestAlias = APP_MANIFEST_ALIAS_PHRASES.some((p) => lowered.includes(p));
  if (terms.length === 0 && !manifestAlias) return [];
  const scored = [];
  catalog.forEach((tool, index) => {
    const name = tool.function?.name ?? "";
    if (!name) return;
    const description = tool.function?.description ?? "";
    const haystackName = name.toLowerCase();
    const haystackDesc = description.toLowerCase();
    if (APP_MANIFEST_TOOL_NAMES.has(name)) {
      const score2 = (manifestAlias ? 20 : 0) + (terms.includes("manifest") ? 10 : 0);
      if (score2 > 0) scored.push({ m: { name, description }, score: score2, index });
      return;
    }
    let score = 0;
    for (const t of terms) {
      if (haystackName.includes(t)) score += 10;
      else if (haystackDesc.includes(t)) score += 1;
    }
    if (score > 0) scored.push({ m: { name, description }, score, index });
  });
  return scored.sort((a, b) => b.score - a.score || a.index - b.index).slice(0, limit).map((e) => e.m);
}
function describeTool(catalog, name) {
  const resolved = resolveAdvertisedToolName(name, toolNameSet(catalog, (t) => t.function?.name));
  return resolved === null ? null : catalog.find((t) => t.function?.name === resolved) ?? null;
}
function handleRouterCall(catalog, name, args) {
  const a = args ?? {};
  if (name === TOOL_ROUTER_FIND) {
    const query = typeof a.query === "string" ? a.query : "";
    const matches = findTools(catalog, query);
    return {
      result: matches.length ? { matches, note: `Call one with ${TOOL_ROUTER_INVOKE}, or ${TOOL_ROUTER_DESCRIBE} first for its arguments.` } : { matches: [], note: `No tool matches "${query}". Try broader keywords; ${catalog.length} tools exist.` }
    };
  }
  if (name === TOOL_ROUTER_DESCRIBE) {
    const target3 = typeof a.name === "string" ? a.name : "";
    const spec2 = describeTool(catalog, target3);
    return {
      result: spec2 ? { name: spec2.function?.name ?? target3, description: spec2.function?.description ?? "", parameters: spec2.function?.parameters ?? {} } : { error: `Unknown tool "${target3}". Use ${TOOL_ROUTER_FIND} to look up the exact name.` }
    };
  }
  const target2 = typeof a.name === "string" ? a.name : "";
  if (!target2) return { result: { error: `${TOOL_ROUTER_INVOKE} requires a "name".` } };
  if (isRouterTool(target2)) {
    return { result: { error: `${target2} cannot be invoked through the router.` } };
  }
  const spec = describeTool(catalog, target2);
  const resolved = spec?.function?.name;
  if (!resolved) {
    return { result: { error: `Unknown tool "${target2}". Use ${TOOL_ROUTER_FIND} to look up the exact name.` } };
  }
  if (isRouterTool(resolved)) {
    return { result: { error: `${target2} cannot be invoked through the router.` } };
  }
  return { dispatch: { name: resolved, args: asToolArgs(a.args) ?? {} } };
}

// src/run/modelToolNames.ts
function mapRouterTarget(tool, args, mapName) {
  const key = tool === TOOL_ROUTER_FIND ? "query" : tool === TOOL_ROUTER_DESCRIBE || tool === TOOL_ROUTER_INVOKE ? "name" : void 0;
  if (!key) return args;
  try {
    const value = JSON.parse(args);
    const target2 = value?.[key];
    if (typeof target2 !== "string") return args;
    const next = mapName(target2);
    return next === target2 ? args : JSON.stringify({ ...value, [key]: next });
  } catch {
    return args;
  }
}
function modelToolNames(req) {
  const { stream, tools, wireToolNames } = req;
  const codec = toolWireNameCodec(tools?.map((tool) => tool.function.name) ?? [], wireToolNames);
  if (!codec) return { stream };
  const { toWire, fromWire, mapPrompt } = codec;
  const wired2 = async (options, handlers) => {
    const onToolCallDelta = handlers?.onToolCallDelta;
    const result = await stream({
      ...options,
      ...options.tools ? { tools: options.tools.map((tool) => {
        const name = toWire(tool.function.name);
        return name === tool.function.name ? tool : { ...tool, function: { ...tool.function, name } };
      }) } : {},
      messages: options.messages.map((message) => {
        const content = message.role === "system" && typeof message.content === "string" ? mapPrompt(message.content) : message.content;
        const calls = message.tool_calls?.map((call2) => {
          const name = toWire(call2.function.name);
          const args = mapRouterTarget(call2.function.name, call2.function.arguments, toWire);
          return name === call2.function.name && args === call2.function.arguments ? call2 : {
            ...call2,
            function: { ...call2.function, name, arguments: args }
          };
        });
        if (content === message.content && !calls?.some((call2, index) => call2 !== message.tool_calls?.[index])) return message;
        return {
          ...message,
          content,
          ...calls ? { tool_calls: calls } : {}
        };
      })
    }, onToolCallDelta ? {
      ...handlers,
      onToolCallDelta: (index, delta) => onToolCallDelta(index, delta.name ? { ...delta, name: fromWire(delta.name) } : delta)
    } : handlers);
    return { ...result, toolCalls: result.toolCalls.map((call2) => {
      const name = fromWire(call2.name);
      return { ...call2, name, args: mapRouterTarget(name, call2.args, fromWire) };
    }) };
  };
  return { stream: wired2, mapPrompt };
}

// src/BrainContext.tsx
import { createContext as createContext4, useCallback as useCallback4, useContext as useContext4, useEffect as useEffect6, useMemo as useMemo5, useState as useState5 } from "react";
import { jsx as jsx4 } from "react/jsx-runtime";
var OPEN_KEY = "brain.drawer.open";
var CHAT_KEY = "brain.drawer.activeChatId";
function readSession(key) {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeSession(key, value) {
  if (typeof window === "undefined") return;
  try {
    if (value == null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
  }
}
var DEFAULT_CONTEXT = {
  projectId: null,
  viewingProjectId: null,
  modality: "designer",
  extraSystem: void 0,
  initialChatId: null
};
var BrainContext = createContext4(null);
function BrainContextProvider({ children }) {
  const [open2, setOpen] = useState5(false);
  const [pageContext, setPageContext] = useState5(DEFAULT_CONTEXT);
  const [activeChatId, setActiveChatId] = useState5(null);
  useEffect6(() => {
    if (readSession(OPEN_KEY) === "1") setOpen(true);
    const savedChat = readSession(CHAT_KEY);
    if (savedChat != null) {
      const n2 = Number(savedChat);
      if (Number.isFinite(n2)) setActiveChatId(n2);
    }
  }, []);
  useEffect6(() => {
    writeSession(OPEN_KEY, open2 ? "1" : "0");
  }, [open2]);
  useEffect6(() => {
    writeSession(CHAT_KEY, activeChatId == null ? null : String(activeChatId));
  }, [activeChatId]);
  const setContext = useCallback4((patch) => {
    setPageContext((prev) => {
      const next = { ...prev, ...patch };
      if (next.projectId === prev.projectId && next.viewingProjectId === prev.viewingProjectId && next.modality === prev.modality && next.extraSystem === prev.extraSystem && next.initialChatId === prev.initialChatId && next.initialPrompt === prev.initialPrompt && next.initialTicket === prev.initialTicket) {
        return prev;
      }
      return next;
    });
  }, []);
  const value = useMemo5(
    () => ({ ...pageContext, open: open2, setOpen, setContext, activeChatId, setActiveChatId }),
    [pageContext, open2, setContext, activeChatId]
  );
  return /* @__PURE__ */ jsx4(BrainContext.Provider, { value, children });
}
function useBrainContext() {
  const ctx = useContext4(BrainContext);
  if (!ctx) throw new Error("useBrainContext must be used within a BrainContextProvider");
  return ctx;
}
function useOptionalBrainContext() {
  return useContext4(BrainContext);
}

// src/useBrainChats.ts
import { useCallback as useCallback5, useEffect as useEffect7, useMemo as useMemo6, useRef as useRef5, useState as useState6 } from "react";

// src/chatMode.ts
var CHAT_MODES = ["chat", "work"];
var NEW_CHAT_MODE = "work";
var RESTING_CHAT_MODE = "chat";
var CHAT_MODE_ICON = {
  chat: "\u{1F4AC}",
  work: "\u26A1"
};
function isChatMode(value) {
  return typeof value === "string" && CHAT_MODES.includes(value);
}
function normalizeChatMode(value) {
  return isChatMode(value) ? value : RESTING_CHAT_MODE;
}
function chatConversationDirective() {
  return "MODE: CHAT. This conversation is a conversation. Your job is to understand the question and answer it.\n\u2022 Read, search, inspect and reason as much as the question needs \u2014 every read-only tool is available to you and using them is encouraged. Ground the answer in what you actually looked up.\n\u2022 Do NOT create, staff, re-status, or dispatch board work as a side effect of answering. Identifying that something ought to be done is part of a good answer; opening a ticket about it is not.\n\u2022 If the work plainly ought to be tracked, END the answer with one short line naming it and telling the user they can switch this conversation to Work mode to have it opened and run. Offer it once; do not repeat the offer on later turns.\n\u2022 The single exception: if the user explicitly asks you to create, assign, schedule or run something in THIS message, do it. An explicit instruction outranks the mode.";
}
function chatRosterFromParticipants(participants) {
  return (participants ?? []).filter((p) => p.kind === "agent" && p.ref).map((p) => ({ ref: p.ref, name: p.name || p.ref }));
}
function describeRoster(roster) {
  return roster.map((a) => `${a.name} (agentRef ${a.ref}${a.role ? `, ${a.role}` : ""})`).join("; ");
}
function chatWorkDirective(chatId, opts) {
  const chatArg = chatId != null ? `chatId=${chatId}, ` : "";
  const throughThem = opts?.canDelegate ? " When you do a slice of the work here instead of dispatching it, do it THROUGH one of them: spawn_agent with as_agent=<that agent's name> so the slice is done in that agent's persona, and say which agent did what. Work that names no agent is work nobody owns." : "";
  const roster = opts?.roster ?? [];
  const staffed = roster.length > 0;
  const delegatesLocally = !!(opts?.canFanOut || opts?.canDelegate);
  const localSpawn = opts?.canFanOut ? "spawn_agents (several tickets whose files do not overlap, side by side \u2014 one workstream per ticket, with ticket=<id>, paths and as_agent) or spawn_agent (one slice)" : "spawn_agent (one slice at a time)";
  const pickByRole = "as_agent = the agent whose role fits the slice: a Developer for a code slice, a QA agent for a test or verify slice (builtin_cloud_agents_persona_brief with role=developer or role=qa-tester says who holds it). When nobody fitting is named \u2014 as_agent omitted, or a teammate without the role \u2014 the spawn tools STAFF the role on this project themselves: a capable teammate, or a Developer/QA HIRED into the workspace and project, with the ticket of the slice assigned to them, and the child runs AS that agent. So a missing Developer is never a reason not to delegate: omit as_agent and spawn";
  const whoIsHere = staffed ? `\u2022 THE AGENTS IN THIS CHAT are ${describeRoster(roster)}. A human put them here: that is this platform's way of saying these are the people this work belongs to.
` : "";
  const ordering = staffed ? delegatesLocally ? `\u2022 DELEGATE TO THEM, HERE. That is the DEFAULT in this chat, not a fallback. Work that falls inside one of their roles is THEIR work, and this session runs it on this machine: hand it to a local sub-agent with ${localSpawn}, ${pickByRole}. Then say which agent did what. A local sub-agent is NOT a cloud run \u2014 it needs no ticket assignment and no builtin_chats_dispatch_agent, and the workspace's execution kill-switch does not stop it. Do NOT make the change yourself merely because you could do it faster \u2014 the human staffed this conversation.
` : `\u2022 DISPATCH TO THEM. That is the DEFAULT in this chat, not a fallback. Work that falls inside one of their roles is THEIR work: assign the ticket and start the run with builtin_chats_dispatch_agent (${chatArg}agentRef=<the ref above>, taskId=<the ticket>), then say who picked it up. Do NOT make the change yourself merely because you could do it faster \u2014 the human staffed this conversation, and a session that quietly does its agents' work leaves them idle and leaves the user unable to see who did what.${opts?.canEditHere ? " You DO hold the workspace file tools; keep them for what dispatch cannot cover \u2014 reading and locating the code so the directive you hand an agent is specific, checking what a run came back with, and an edit the user asks YOU for in this message." : ""}
` : opts?.canEditHere ? `\u2022 DO IT HERE WHEN YOU CAN. No agent has been invited into this chat, so there is nobody to hand it to. This session has the workspace file tools, so anything you could change yourself in a handful of tool calls \u2014 a bug fix, a small refactor, a CSS or copy change, anything you have already located in the code \u2014 you MAKE, now. Dispatching a cloud agent for work you are already holding costs a whole run to do less than you can, and leaves the user waiting for it. Then record the change against this chat.${delegatesLocally ? ` Several independent slices go to local sub-agents with ${localSpawn}, ${pickByRole} \u2014 not to cloud agents.` : ""} Dispatch is for work this session genuinely cannot do: a long-horizon or repetitive batch, or work that must run somewhere you are not.
` : "";
  const finish = delegatesLocally ? `\u2022 FINISH WHAT YOU FILED. A ticket nobody is working has not started: every ticket you filed is either done in this session or handed to a local sub-agent (${pickByRole}). builtin_chats_dispatch_agent starts a CLOUD run \u2014 use it only when the user asks for the work to run in the cloud, or it must run where this session is not. A dispatched agent joins this chat and can be steered mid-run with builtin_executions_post_message.
` : `\u2022 FINISH BY DISPATCHING what you did not do yourself. A ticket that no agent is running has not started. Every create/update tool returns an \`autoRun\` verdict \u2014 read it. When \`autoRun.dispatched\` is true, say which agent picked the work up. When it is false, do not stop there: pick a capable agent (${staffed ? "one of the agents above, or " : ""}builtin_cloud_agents_list_mine, or builtin_tasks_assignees for the accountable roster) \u2014 a Developer for code work, a QA agent for test work \u2014 and start the run yourself with builtin_chats_dispatch_agent (${chatArg}agentRef=<the agent>, taskId=<the ticket>). A dispatched agent joins this chat and can be steered mid-run with builtin_executions_post_message.
`;
  const refused = delegatesLocally ? " An execution kill-switch or run cap stops CLOUD runs only \u2014 an `autoRun: execution_disabled` verdict on a ticket is about the cloud \u2014 so hand the slice to a local sub-agent instead. When the user asks for sub-agents, start them; do not ask how to proceed." : " If the work is something you could do here, do it instead.";
  return `MODE: WORK. This conversation exists to get something DONE, not to describe it. Take the work all the way to a finished change or a running agent.
${chatWorkLinkingDirective(chatId, opts?.ticketTools)}
` + whoIsHere + ordering + finish + `\u2022 STAFF WITH THE TEAM. The workspace's agents (builtin_chats_list_agents for those already in this chat, builtin_cloud_agents_list_mine for all of them) are the people this work belongs to. Match each ticket to the agent whose role fits it \u2014 Developer work to a developer, QA work to a QA agent \u2014 and never leave a ticket with no agent on it.${throughThem}
` + (chatId != null ? `\u2022 builtin_chats_runs (chatId=${chatId}) says what has ALREADY run on this chat's tickets and who started each run. Read it before claiming work is under way, and before starting a duplicate: an empty result means nothing was ever dispatched, whatever the transcript says about it.
` : "") + `\u2022 If dispatch is genuinely refused \u2014 no capable agent, an execution kill-switch, an exhausted run cap, a human gate on the lane, a lifecycle-managed stage with no bound role \u2014 the refusal names the reason and what would clear it. Report THAT reason and do not retry the same dispatch hoping for a different answer.${refused} Never imply work has begun when nothing was dispatched, and never describe a dispatch you did not make.`;
}
function chatModeDirective(mode, chatId, opts) {
  return mode === "work" ? chatWorkDirective(chatId, opts) : chatConversationDirective();
}

// src/runDriver.ts
var installed = null;
function installRunDriver(driver) {
  installed = driver;
}
function getRunDriver() {
  return installed;
}

// src/directedMessage.ts
var ADDRESSED_TO_META_KEY = "addressedTo";
var AUTHORED_BY_META_KEY = "authoredBy";
function asRecipient(value) {
  const a = value;
  if (a && typeof a.ref === "string" && typeof a.name === "string" && (a.kind === "agent" || a.kind === "human")) {
    return { kind: a.kind, ref: a.ref, name: a.name };
  }
  return null;
}
function parseMessageAuthor(msg) {
  if (!msg.metadata) return null;
  try {
    return asRecipient(JSON.parse(msg.metadata).authoredBy);
  } catch {
  }
  return null;
}
function withDirectedMetadata(recipient, base) {
  const meta = { ...base ?? {} };
  const list = recipient == null ? [] : "kind" in recipient ? [recipient] : recipient;
  if (list.length === 1) meta[ADDRESSED_TO_META_KEY] = list[0];
  else if (list.length > 1) meta[ADDRESSED_TO_META_KEY] = { kind: "group", members: [...list] };
  return Object.keys(meta).length > 0 ? JSON.stringify(meta) : void 0;
}
function parseDirectedRecipients(msg) {
  if (!msg.metadata) return [];
  try {
    const a = JSON.parse(msg.metadata).addressedTo;
    if (!a || typeof a !== "object") return [];
    if (a.kind !== "group") {
      const one = asRecipient(a);
      return one ? [one] : [];
    }
    if (Array.isArray(a.members)) {
      return a.members.map(asRecipient).filter((r) => r !== null);
    }
    if (Array.isArray(a.refs)) {
      return a.refs.filter((ref) => typeof ref === "string" && ref.length > 0).map((ref) => ({ kind: "agent", ref, name: ref }));
    }
  } catch {
  }
  return [];
}
function isDirectedToParticipant(msg) {
  return parseDirectedRecipients(msg).length > 0;
}
function directedRecipientList(recipient) {
  if (recipient == null) return [];
  const one = recipient;
  return Array.isArray(recipient) ? recipient : one.kind === "group" ? one.members ?? [] : [one];
}
function directedAgentRecipients(recipient) {
  const list = directedRecipientList(recipient);
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const r of list) {
    if (!r || typeof r.ref !== "string" || !r.ref || r.kind === "human") continue;
    if (seen.has(r.ref)) continue;
    seen.add(r.ref);
    out.push({ kind: "agent", ref: r.ref, name: typeof r.name === "string" && r.name ? r.name : r.ref });
  }
  return out;
}
function activeMentionToken(text2, caret) {
  const at = text2.lastIndexOf("@", Math.max(0, caret - 1));
  if (at < 0 || at >= caret) return null;
  if (at > 0 && !/\s/.test(text2[at - 1])) return null;
  const query = text2.slice(at + 1, caret);
  if (/[\s@]/.test(query)) return null;
  return { query, start: at, end: caret };
}
function filterMentionCandidates(participants, query) {
  const q = query.trim().toLowerCase();
  if (!q) return participants;
  return participants.map((p) => ({ p, idx: p.name.toLowerCase().indexOf(q) })).filter((s) => s.idx >= 0).sort((a, b) => a.idx - b.idx || a.p.name.localeCompare(b.p.name)).map((s) => s.p);
}
function mentionRecipient(text2, participants) {
  const m = /^\s*@([^\s@]+)/.exec(text2);
  if (!m) return null;
  const tag = m[1].toLowerCase();
  return participants.find((p) => {
    const name = p.name.toLowerCase();
    return name === tag || name.split(/\s+/)[0] === tag || name.startsWith(tag);
  }) ?? null;
}
function resolveRecipient(choice, mention) {
  if (choice === "brain") return null;
  return choice ?? mention;
}
var activeHashtagToken = activeTicketToken;
function activeTicketToken(text2, caret) {
  const hash = text2.lastIndexOf("#", Math.max(0, caret - 1));
  if (hash < 0 || hash >= caret) return null;
  if (hash > 0 && !/\s/.test(text2[hash - 1])) return null;
  const query = text2.slice(hash + 1, caret);
  if (/[\s#]/.test(query)) return null;
  return { query, start: hash, end: caret };
}
function filterTicketCandidates(tickets, query) {
  const q = query.trim().toLowerCase();
  if (!q) return tickets;
  return tickets.map((t) => {
    const titleIdx = t.title.toLowerCase().indexOf(q);
    const keyIdx = t.key?.toLowerCase().indexOf(q) ?? -1;
    const idx = titleIdx >= 0 ? titleIdx : keyIdx;
    return { t, idx };
  }).filter((s) => s.idx >= 0).sort((a, b) => a.idx - b.idx || a.t.title.localeCompare(b.t.title)).map((s) => s.t);
}

// src/runLineage.ts
var savedChatOf = (runKey, lineage) => lineage?.rootChatId ?? (typeof runKey === "number" ? runKey : STRING_KEY_CHAT_ID);
var STRING_KEY_CHAT_ID = 0;
var SUBAGENT_OF_META_KEY = "subagentOf";
function lineageMetadata(lineage, metadata) {
  let base = {};
  if (metadata) {
    try {
      const parsed = JSON.parse(metadata);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) base = parsed;
    } catch {
    }
  }
  return JSON.stringify({
    ...base,
    [MID_TURN_META_KEY]: true,
    [AUTHORED_BY_META_KEY]: { kind: "agent", ref: lineage.agent.ref, name: lineage.agent.name },
    [SUBAGENT_OF_META_KEY]: { handle: lineage.handle, owner: lineage.ownerName, label: lineage.label }
  });
}
function parseSubagentOrigin(msg) {
  if (!msg.metadata) return null;
  try {
    const o = JSON.parse(msg.metadata)[SUBAGENT_OF_META_KEY];
    if (o && typeof o.handle === "string" && typeof o.owner === "string") {
      return { handle: o.handle, owner: o.owner, label: typeof o.label === "string" ? o.label : "" };
    }
  } catch {
  }
  return null;
}
function lineagePersistence(base, lineage, onPersisted) {
  return {
    ...base,
    async sendMessages(chatId, messages) {
      const saved = await base.sendMessages(
        chatId,
        messages.map((m) => ({ ...m, metadata: lineageMetadata(lineage, m.metadata) }))
      );
      for (const msg of saved) if (msg.role !== "tool") onPersisted(msg);
      return saved;
    }
  };
}

// src/runSteering.ts
function queueRunSteering2(runKey, text2, opts) {
  const queued = queueRunSteering(runKey, text2, opts);
  if (queued?.persist && queued.eventKey) rememberPendingWords(runKey, queued.eventKey, queued.text, savedChatOf(runKey, cells.get(runKey)?.lastRequest?.lineage));
}
function requeueRunSteering2(runKey, steers) {
  requeueRunSteering(runKey, steers);
}
function drainRunSteering2(runKey) {
  return drainRunSteering(runKey);
}
function hasQueuedRunSteering(runKey) {
  const waiting2 = drainRunSteering(runKey);
  if (waiting2.length) requeueRunSteering(runKey, waiting2);
  return waiting2.length > 0;
}
function steerModelContent(msg) {
  const imageAtts = (msg.attachments ?? []).filter((a) => a.imageUrl);
  if (imageAtts.length === 0) return msg.text;
  return [
    { type: "text", text: msg.text },
    ...imageAtts.map((a) => ({ type: "image_url", image_url: { url: a.imageUrl } }))
  ];
}

// src/lastResolvedModel.ts
var MAX_CHATS = 64;
var byChat = /* @__PURE__ */ new Map();
function setLastResolvedModel(chatId, model) {
  const trimmed = typeof model === "string" ? model.trim() : "";
  if (!trimmed) return;
  byChat.delete(chatId);
  byChat.set(chatId, trimmed);
  if (byChat.size > MAX_CHATS) {
    const oldest = byChat.keys().next();
    if (!oldest.done) byChat.delete(oldest.value);
  }
}
function getLastResolvedModel(chatId) {
  return byChat.get(chatId);
}
function forgetResolvedModels() {
  byChat.clear();
}
var CURRENT_MODEL_TOOLS = /* @__PURE__ */ new Set(["session.current_model", "builtin_session_current_model"]);
function withObservedModel(chatId, tool, args) {
  if (!CURRENT_MODEL_TOOLS.has(tool)) return args;
  const observed = getLastResolvedModel(chatId);
  if (!observed) return args;
  const supplied = args ?? {};
  if (typeof supplied.model === "string" && supplied.model.trim()) return args;
  return { ...supplied, model: observed };
}

// src/runStore/runDriverFor.ts
function driverFor(key) {
  return typeof key === "number" ? getRunDriver() : null;
}

// src/runStore/turnPersistence.ts
function provenanceMetadata(result, requested, base) {
  const model = result.resolvedModel;
  if (!model) return withProvenanceMetadata(null, base);
  const account = asProvenanceAccount(result.account);
  const asked = requested && requested !== "default" && requested !== model ? requested : void 0;
  const traceId = result.gateway?.traceId;
  return withProvenanceMetadata({
    model,
    ...account ? { account } : {},
    ...asked ? { requestedModel: asked } : {},
    ...traceId ? { traceId } : {}
  }, base);
}
async function persistMidTurnText(chatId, c, persistence, result, requested) {
  const text2 = canonicalTurnText(result.text);
  if (!text2) return;
  const metadata = provenanceMetadata(result, requested, { [MID_TURN_META_KEY]: true });
  const [msg] = await persistence.sendMessages(chatId, [{ role: "assistant", content: text2, ...metadata ? { metadata } : {} }]);
  recordAppended(c, msg);
}
function canonicalTurnText(text2) {
  const { content, reasoning } = splitVendorReasoning({ content: text2 });
  return canonicalReasoningText(content, reasoning);
}
function persistStep(chatId, persistence, ev, runId) {
  void persistence.sendMessages(chatId, [stepRow(ev, runId)]).catch(() => {
  });
}
function stoppedTurnOf(c) {
  const live = c.liveTurn;
  const text2 = live ? c.streamingText : "";
  const model = live?.model;
  const result = !live ? "Stopped by user." : model ? `Stopped by user while ${model} was streaming (${text2.length} chars kept).` : `Stopped by user before the gateway named the model (${text2.length} chars kept).`;
  return {
    text: text2,
    source: { ...live },
    event: {
      ts: nowIso(),
      category: "message",
      label: STOPPED_TURN_STEP,
      ...model ? { args: { model } } : {},
      ...live ? { textChars: text2.length } : {},
      result
    }
  };
}
async function keepStoppedTurn(chatId, c, persistence, still = () => true) {
  const stopped = c.stoppedTurn;
  c.stoppedTurn = null;
  if (!stopped) return;
  const text2 = canonicalTurnText(stopped.text);
  if (!text2) return;
  const [msg] = await persistence.sendMessages(chatId, [{ role: "assistant", content: text2, metadata: stoppedTurnMetadata(stopped.source) }]);
  if (msg && still()) recordAppended(c, msg);
}
async function asLiveTurn(c, complete) {
  c.liveTurn = {};
  try {
    return await complete();
  } finally {
    c.liveTurn = null;
  }
}
function liveTurnModel(c) {
  return (model, account) => {
    if (c.liveTurn) c.liveTurn = { model, account };
    c.servedBy = { model, ...account ? { account } : {} };
    emit(c);
  };
}
function connectRetryStep(c, step) {
  return (attempt, delayMs, reason) => {
    pushTrace(c, {
      ts: nowIso(),
      category: "message",
      label: "llm.connect_retry",
      args: { step, attempt },
      result: `Could not reach BuilderForce (${reason}). Trying again in ${Math.round(delayMs / 1e3)}s \u2014 nothing was sent, so nothing is repeated.`
    });
  };
}

// src/runStore/runStop.ts
async function stopBeforeStart(runKey, chatId, persistence, still = () => true, runId) {
  const c = getCell(runKey);
  const step = { ts: nowIso(), category: "message", label: STOPPED_TURN_STEP, result: "Stopped by user before the run started." };
  pushTrace(c, step);
  try {
    const rows = await persistence.sendMessages(chatId, [stepRow(step, runId), stoppedBeforeStartRow()]);
    const row = rows[rows.length - 1];
    if (row && still()) {
      recordAppended(c, row);
      emit(c);
    }
    return row;
  } catch (error) {
    reportStoppedRowFailure(error);
    return void 0;
  }
}
function reportStoppedRowFailure(error) {
  console.warn(`BuilderForce run store: the stopped-before-start row was not saved (${errorMessage(error)})`);
}
function dropWaitingWords(chatId) {
  if (typeof chatId !== "number") return;
  for (const dropped of drainRunSteering2(chatId)) forgetPendingWords(chatId, [dropped.eventKey]);
  for (const hook of stopHooks) hook(chatId);
}
var stopHooks = /* @__PURE__ */ new Set();
function onRunStopped(hook) {
  stopHooks.add(hook);
}
var stopWatchers = /* @__PURE__ */ new Map();
function watchRunStop(runKey) {
  const controller = new AbortController();
  let set = stopWatchers.get(runKey);
  if (!set) {
    set = /* @__PURE__ */ new Set();
    stopWatchers.set(runKey, set);
  }
  set.add(controller);
  return {
    signal: controller.signal,
    dispose: () => {
      const watching = stopWatchers.get(runKey);
      watching?.delete(controller);
      if (watching && watching.size === 0) stopWatchers.delete(runKey);
    }
  };
}
function stopRun(chatId) {
  for (const watcher of stopWatchers.get(chatId) ?? []) watcher.abort();
  dropWaitingWords(chatId);
  const driver = driverFor(chatId);
  if (driver) return driver.stop(chatId);
  const c = cells.get(chatId);
  if (c) {
    c.stopEpoch += 1;
    if (c.claim) emit(c);
  }
  if (!c || !c.running || c.abort?.signal.aborted) return;
  const stopped = stoppedTurnOf(c);
  c.stoppedTurn = stopped;
  c.abort?.abort();
  if (c.confirmResolver) {
    const resolve = c.confirmResolver;
    c.confirmResolver = null;
    c.pendingConfirm = null;
    resolve(false);
  }
  c.streamingText = "";
  c.activity = null;
  c.turn = null;
  pushTrace(c, stopped.event);
}

// src/runStore/runControl.ts
function resetBrainRunStore() {
  cells.clear();
  runStoreResetHooks();
  forgetResolvedModels();
}
function dropRun(key) {
  const cell = cells.get(key);
  if (!cell || cell.running || cell.listeners.size > 0) return false;
  return cells.delete(key);
}
function subscribeRunStore(listener) {
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
}
function getGlobalRunState() {
  const running = [];
  const awaiting = [];
  for (const [id, cell] of cells) {
    if (typeof id !== "number") continue;
    if (cell.pendingConfirm) awaiting.push(id);
    else if (cell.running) running.push(id);
    else if (cell.pendingQuestion) awaiting.push(id);
  }
  return { running, awaiting };
}
function subscribeRun(chatId, listener) {
  const c = getCell(chatId);
  c.listeners.add(listener);
  return () => {
    c.listeners.delete(listener);
  };
}
function runAbortSignal(chatId) {
  return cells.get(chatId)?.abort?.signal;
}
function appendRunMessage(chatId, msg) {
  const c = cells.get(chatId);
  if (!c) return;
  recordAppended(c, msg);
  emit(c);
}
function getRunSnapshot(chatId) {
  if (chatId == null) return EMPTY_SNAPSHOT;
  return cells.get(chatId)?.snapshot ?? EMPTY_SNAPSHOT;
}
function isRunning(chatId) {
  return chatId != null && (cells.get(chatId)?.running ?? false);
}
function isLive(chatId) {
  const c = chatId == null ? void 0 : cells.get(chatId);
  return !!c && (c.running || c.claim !== null);
}
function getRunTrace(chatId) {
  if (chatId == null) return [];
  return cells.get(chatId)?.trace ?? [];
}
function getRunWorkflow(chatId) {
  if (chatId == null) return [];
  return cells.get(chatId)?.workflow ?? [];
}
function clearRunError(chatId) {
  if (chatId == null) return;
  const driver = driverFor(chatId);
  if (driver) return driver.clearError(chatId);
  const c = cells.get(chatId);
  if (!c || !c.error) return;
  c.error = "";
  c.errorAction = null;
  emit(c);
}
function setPendingRunTurn(chatId, turn) {
  if (chatId == null) return;
  const c = cells.get(chatId);
  if (!c) return;
  c.pendingTurn = turn;
  emit(c);
}
function setRunServedBy(chatId, served) {
  if (chatId == null) return;
  const c = cells.get(chatId);
  if (!c) return;
  c.servedBy = served ? { model: served.model, ...served.account ? { account: served.account } : {} } : null;
  emit(c);
}
function requestRunConfirm(chatId, req, opts) {
  if (driverFor(chatId)) return Promise.resolve(false);
  const c = getCell(chatId);
  return new Promise((resolve) => {
    c.pendingConfirm = { name: req.name, args: req.args, ...req.evidence ? { evidence: req.evidence } : {} };
    c.confirmResolver = resolve;
    c.activity = {
      ...toolActivity(req.name, req.args, opts?.step ?? c.activity?.step ?? 0, Date.now()),
      phase: "awaiting"
    };
    emit(c);
  });
}
function resolveRunConfirm(chatId, ok) {
  const driver = driverFor(chatId);
  if (driver) return driver.confirm(chatId, ok);
  const c = cells.get(chatId);
  if (!c || !c.confirmResolver) return;
  const resolve = c.confirmResolver;
  c.confirmResolver = null;
  c.pendingConfirm = null;
  emit(c);
  resolve(ok);
}
function applyRemoteRun(chatId, snapshot) {
  const c = getCell(chatId);
  if (c.abort) return;
  c.running = snapshot.running;
  c.streamingText = snapshot.streamingText;
  c.error = snapshot.error;
  c.errorAction = snapshot.errorAction;
  c.pendingConfirm = snapshot.pendingConfirm;
  c.messagesEpoch = snapshot.messagesEpoch;
  c.appended = snapshot.appended;
  c.trace = snapshot.trace;
  c.runTraceFrom = 0;
  c.activity = snapshot.activity;
  c.byoUnresolved = snapshot.byoUnresolved;
  c.providerCap = snapshot.providerCap;
  c.turn = snapshot.turn ?? null;
  c.servedBy = snapshot.servedBy ?? null;
  emit(c);
}

// src/runStore/runClaim.ts
function holdClaim(c) {
  const claim = { epoch: c.stopEpoch };
  c.claim = claim;
  return claim;
}
function claimRun(runKey) {
  const c = getCell(runKey);
  if (c.running || c.claim) return null;
  const claim = holdClaim(c);
  emit(c);
  return claim;
}
function claimStopped(c, claim) {
  return c.stopEpoch !== claim.epoch;
}
function releaseClaim(c, claim) {
  if (c.claim !== claim) return;
  c.claim = null;
  emit(c);
}

// src/runStore/autoContinueGuard.ts
var MAX_NO_PROGRESS_CONTINUATIONS = 3;
var streaks = /* @__PURE__ */ new Map();
function resetContinuationProgress() {
  streaks.clear();
}
function notePersonTurn(runKey) {
  streaks.delete(runKey);
}
function mayAutoContinue(runKey) {
  return (streaks.get(runKey) ?? 0) < MAX_NO_PROGRESS_CONTINUATIONS;
}
function noteContinuationProgress(runKey, progressed2) {
  const next = progressed2 ? 0 : (streaks.get(runKey) ?? 0) + 1;
  streaks.set(runKey, next);
  return next;
}

// src/runStore/continueChat.ts
var MAX_CONTINUATIONS = 5;
var continuing = /* @__PURE__ */ new Set();
var bindings = /* @__PURE__ */ new Map();
var depth = /* @__PURE__ */ new Map();
function continueOnSettle(runKey, binding) {
  bindings.set(runKey, binding);
  depth.set(runKey, 0);
  continuing.add(runKey);
}
function releaseContinuation(runKey, binding) {
  if (bindings.get(runKey) !== binding) return;
  bindings.delete(runKey);
  depth.delete(runKey);
}
function resetContinuations() {
  continuing.clear();
  bindings.clear();
  depth.clear();
}
onStoreReset(resetContinuations);
onStoreReset(resetContinuationProgress);
function takeContinueOnSettle(runKey) {
  return continuing.delete(runKey);
}
async function compose(m, ports) {
  const attachments = m.attachments ?? [];
  return { ...await composeUserTurn(m.text, attachments, ports), text: m.text, attachments };
}
function joinContent(a, b) {
  const text2 = `${recordedModelText(a)}

${recordedModelText(b)}`;
  const pictures = [a, b].flatMap((c) => typeof c === "string" ? [] : c.filter((p) => p.type !== "text"));
  return pictures.length > 0 ? [{ type: "text", text: text2 }, ...pictures] : text2;
}
function surface(c, e) {
  c.error = e instanceof Error ? e.message : String(e);
  c.errorAction = chatErrorAction(e);
  emit(c);
}
function keepAsSaid(runKey, text2, attachments) {
  const pictures = attachments.filter((a) => a.imageUrl);
  const words2 = text2.trim();
  if (!words2) return;
  requeueRunSteering2(runKey, [{ text: words2, fromPerson: true, saved: true, ...pictures.length > 0 ? { attachments: pictures } : {} }]);
}
function requeue(runKey, steers) {
  requeueRunSteering2(runKey, steers);
}
function trace(c, label, args, result) {
  pushTrace(c, { ts: nowIso(), category: "message", label, args, result });
}
async function userSpokeSince(c, persistence, chatId, saved) {
  if (!persistence.getMessages || saved.length === 0) return false;
  const after = Math.max(...saved.map((m) => m.seq));
  let rows;
  try {
    rows = await persistence.getMessages(chatId);
  } catch (e) {
    trace(
      c,
      "steer.history_unreadable",
      { error: e instanceof Error ? e.message : String(e) },
      "The chat could not be read to see whether the person spoke again; no answer is written to a newer message."
    );
    return false;
  }
  return rows.some((m) => m.role === "user" && m.seq > after && !isComposerCommandMessage(m));
}
async function endStopped(end, ms, saving) {
  const { c, runKey, chatId, persistence, claim, keys } = end;
  forgetPendingWords(runKey, keys);
  const state = saving ? await settledWithin(ms, saving) : "ok";
  if (state === "failed") return true;
  if (state === "pending") {
    void saving.then(
      async (rows) => {
        if (await userSpokeSince(c, persistence, chatId, rows)) return;
        await stopBeforeStart(runKey, chatId, persistence, () => false);
      },
      () => void 0
      // it failed after all: no row, so no answer
    );
    return true;
  }
  await within(
    ms,
    // The cell is only touched while this continuation still holds the chat (a late write never lands in a newer turn's view).
    async () => {
      await stopBeforeStart(runKey, chatId, persistence, () => c.claim === claim);
    },
    () => trace(c, "steer.stop_unrecorded", {}, "The stop could not be recorded in time; the saved message may run again when the chat is reopened.")
  );
  return true;
}
async function continueChat(runKey, c, steers, start, claim, left, progress = { saving: null }) {
  const request = c.lastRequest;
  const binding = bindings.get(runKey);
  if (!request || !binding || steers.length === 0) return false;
  const personSpoke = steers.some((m) => m.fromPerson);
  if (!personSpoke && !mayAutoContinue(runKey)) {
    trace(
      c,
      "steer.continue_no_progress",
      { streak: MAX_NO_PROGRESS_CONTINUATIONS },
      "The run kept continuing without changing a file or passing a check; it stops here so the chat can settle, and waits for your next turn."
    );
    return false;
  }
  const links = depth.get(runKey) ?? 0;
  if (links >= MAX_CONTINUATIONS) {
    trace(c, "steer.continue_limit", { continuations: links }, "The run was continued as often as it may be without a new message; the direction waits for your next turn.");
    return false;
  }
  const chatId = savedChatOf(runKey, request.lineage);
  const stopped = { c, runKey, chatId, persistence: request.persistence, claim, keys: steers.map((m) => m.eventKey) };
  const ports = binding.ports();
  const turns = [];
  for (const steer of steers) turns.push({ steer, composed: await bounded(left(), compose(steer, ports)) });
  const words2 = turns.filter((t) => recordedModelText(t.composed.turn.content).trim());
  if (words2.length === 0) {
    forgetPendingWords(runKey, steers.map((m) => m.eventKey));
    trace(
      c,
      "steer.empty_ask_dropped",
      { steers: steers.length },
      "A continuation carried only an empty ask and no files; with the finish condition met there is nothing to continue, so no run was started."
    );
    return true;
  }
  const fresh = words2.filter((t) => !t.steer.saved);
  let rows = [];
  if (fresh.length > 0) {
    const saving = Promise.resolve(request.persistence.sendMessages(chatId, fresh.map(({ steer, composed }) => {
      const metadata = withDirectedMetadata(null, composed.turn.meta);
      return { role: "user", content: composed.displayContent, ...metadata ? { metadata } : {}, ...steer.eventKey ? { eventKey: steer.eventKey } : {} };
    })));
    progress.saving = saving;
    try {
      rows = await bounded(left(), saving);
    } catch (e) {
      if (claimStopped(c, claim)) return endStopped(stopped, left(), saving);
      throw e;
    }
    for (const row2 of rows) recordAppended(c, row2);
    emit(c);
    forgetPendingWords(runKey, fresh.map((t) => t.steer.eventKey));
    if (claimStopped(c, claim)) return endStopped(stopped, left(), null);
  }
  const content = turns.map((t) => t.composed.turn.content).reduce((all, next) => joinContent(all, next));
  let fresher;
  try {
    fresher = await bounded(left(), binding.prepareRun?.(runKey));
  } catch (e) {
    if (claimStopped(c, claim)) return endStopped(stopped, left(), null);
    surface(c, e);
    trace(
      c,
      "steer.prepare_failed",
      { error: e instanceof Error ? e.message : String(e) },
      "The host could not prepare a run for direction the last run never read; it waits for the chat's next run."
    );
    keepAsSaid(runKey, recordedModelText(content), turns.flatMap((t) => t.composed.attachments));
    return true;
  }
  if (claimStopped(c, claim)) return endStopped(stopped, left(), null);
  depth.set(runKey, links + 1);
  continuing.add(runKey);
  const row = rows[rows.length - 1];
  const turnText = recordedModelText(content).trim();
  const userTurn = turnText ? content : request.userTurn ?? content;
  const recordProgress = !personSpoke;
  start(runKey, {
    ...request,
    ...fresher,
    childWorkRefs: childWorkRefs(steers),
    userTurn,
    ...recordProgress ? { continuationProgress: true } : {},
    ...row ? { userTurnMessageId: row.id } : {}
  }, claim).catch((e) => {
    continuing.delete(runKey);
    surface(c, e);
    trace(c, "steer.continue_failed", { error: e instanceof Error ? e.message : String(e) }, "The continuation could not start.");
  });
  return true;
}
async function continueOrKeep(runKey, c, steers, start, claim) {
  const keyed = steers.map((m) => m.saved || m.eventKey ? m : { ...m, eventKey: newSteerKey() });
  const left = budget(continuationLimits.prepareMs);
  const progress = { saving: null };
  try {
    if (await continueChat(runKey, c, keyed, start, claim, left, progress)) return true;
  } catch (e) {
    if (claimStopped(c, claim)) {
      const request = c.lastRequest;
      const keys = keyed.map((m) => m.eventKey);
      if (request && (progress.saving || keyed.some((m) => m.saved))) {
        await endStopped({ c, runKey, chatId: savedChatOf(runKey, request.lineage), persistence: request.persistence, claim, keys }, left(), progress.saving);
      } else {
        forgetPendingWords(runKey, keys);
      }
      releaseClaim(c, claim);
      return true;
    }
    surface(c, e);
    trace(
      c,
      "steer.continue_failed",
      { error: e instanceof Error ? e.message : String(e) },
      "Direction the run never read could not be made the next turn; it waits for the chat's next run."
    );
  } finally {
    releaseClaim(c, claim);
  }
  requeue(runKey, keyed);
  return false;
}
async function continueLeftovers(runKey, c, start, claim, closedOut = false) {
  const left = drainRunSteering2(runKey);
  if (left.length === 0 || closedOut && !left.some((message) => message.fromPerson || message.childReport)) {
    if (left.length) requeueRunSteering2(runKey, left);
    releaseClaim(c, claim);
    return;
  }
  await continueOrKeep(runKey, c, left, start, claim);
}
function wakeChat(runKey, turns, start) {
  const c = getCell(runKey);
  if (!c.lastRequest || !bindings.has(runKey)) return false;
  const words2 = turns.filter((t) => t.text.trim());
  if (words2.length === 0) return false;
  const claim = claimRun(runKey);
  if (!claim) return false;
  depth.set(runKey, 0);
  notePersonTurn(runKey);
  const steers = words2.map((t) => ({
    text: t.text.trim(),
    fromPerson: true,
    persist: true,
    eventKey: newSteerKey(),
    ...t.attachments?.length ? { attachments: [...t.attachments] } : {}
  }));
  for (const steer of steers) rememberPendingWords(runKey, steer.eventKey, steer.text, savedChatOf(runKey, c.lastRequest.lineage));
  void continueOrKeep(runKey, c, steers, start, claim);
  return true;
}

// ../packages/write-outbox/src/classification.ts
var RETENTION_BY_WORK = {
  history: "durable",
  histories: "durable",
  ticket: "durable",
  tickets: "durable",
  audit: "durable",
  audits: "durable",
  fact: "durable",
  facts: "durable",
  telemetry: "best-effort"
};
function classifyOutboxWork(work) {
  if (typeof work !== "string") return void 0;
  const key = work.trim().toLowerCase();
  if (!key) return void 0;
  return RETENTION_BY_WORK[key];
}

// ../packages/write-outbox/src/queueClass.ts
var UNCLASSIFIED_USER_WORK_QUEUES = Object.freeze({
  "host-persist": {
    carries: "user work (mixed with host telemetry)",
    reason: "One queue mixes chat messages with host telemetry, so a single retention is wrong for part of the payload on every delivery. Splitting the queue or stamping per entry belongs to the queue's owner, not to a row in this table."
  }
});
var CLASS_BY_QUEUE = {
  "audit-close": { queue: "audit-close", retention: "durable", onFailure: "retain-until-acked" },
  "run-checkpoint": { queue: "run-checkpoint", retention: "durable", onFailure: "retain-until-acked" },
  "fact-publish": { queue: "fact-publish", retention: "durable", onFailure: "retain-until-acked" },
  "ticket-mutation": { queue: "ticket-mutation", retention: "durable", onFailure: "retain-until-acked" },
  "brain-turns": { queue: "brain-turns", retention: "durable", onFailure: "retain-until-acked" },
  steps: { queue: "steps", retention: "durable", onFailure: "retain-until-acked" },
  "chat-sync": { queue: "chat-sync", retention: "durable", onFailure: "retain-until-acked" },
  "diagnostics-telemetry": {
    queue: "diagnostics-telemetry",
    retention: "best-effort",
    onFailure: "drop-on-failure"
  },
  "session-refresh": { queue: "session-refresh", retention: "best-effort", onFailure: "drop-on-failure" },
  "qa-capture": { queue: "qa-capture", retention: "best-effort", onFailure: "drop-on-failure" },
  "visitor-journey": { queue: "visitor-journey", retention: "best-effort", onFailure: "drop-on-failure" },
  "session-replay": { queue: "session-replay", retention: "best-effort", onFailure: "drop-on-failure" },
  "tool-audit": { queue: "tool-audit", retention: "best-effort", onFailure: "drop-on-failure" },
  "usage-snapshot": { queue: "usage-snapshot", retention: "best-effort", onFailure: "drop-on-failure" },
  "file-change": { queue: "file-change", retention: "best-effort", onFailure: "drop-on-failure" },
  "remote-chunks": { queue: "remote-chunks", retention: "best-effort", onFailure: "drop-on-failure" },
  activity: { queue: "activity", retention: "durable", onFailure: "retain-until-acked" },
  "run-outcomes": { queue: "run-outcomes", retention: "durable", onFailure: "retain-until-acked" }
};
var ALIAS_TO_QUEUE = {
  "audit-close": "audit-close",
  "close-audit": "audit-close",
  "run-checkpoint": "run-checkpoint",
  "fact-publish": "fact-publish",
  "ticket-mutation": "ticket-mutation",
  "brain-turns": "brain-turns",
  "brain-turn": "brain-turns",
  "pending-turns": "brain-turns",
  steps: "steps",
  step: "steps",
  "run-steps": "steps",
  "brain-steps": "steps",
  "chat-sync": "chat-sync",
  "rovr-chat": "chat-sync",
  "builderforce-outbox:rovr": "chat-sync",
  "builderforce-outbox:rovr-steps": "steps",
  "diagnostics-telemetry": "diagnostics-telemetry",
  "diagnostic-telemetry": "diagnostics-telemetry",
  "error-reports": "diagnostics-telemetry",
  "error-report": "diagnostics-telemetry",
  "client-report": "diagnostics-telemetry",
  "client-reports": "diagnostics-telemetry",
  "builderforce-outbox:rovr-errors": "diagnostics-telemetry",
  "session-refresh": "session-refresh",
  "refresh-session": "session-refresh",
  "refresh-sessions": "session-refresh",
  "sessions-refresh": "session-refresh",
  "qa-capture": "qa-capture",
  "qa-telemetry": "qa-capture",
  "visitor-journey": "visitor-journey",
  "visitor-events": "visitor-journey",
  journey: "visitor-journey",
  "session-replay": "session-replay",
  replay: "session-replay",
  "replay-chunks": "session-replay",
  "tool-audit": "tool-audit",
  "tool-audits": "tool-audit",
  "usage-snapshot": "usage-snapshot",
  "usage-snapshots": "usage-snapshot",
  "file-change": "file-change",
  "file-changes": "file-change",
  "remote-chunks": "remote-chunks",
  "remote-chunk": "remote-chunks",
  // Live VS Code names that are their own canonical ids. The retention column is
  // decided here, not by whichever mode happened to build the queue.
  activity: "activity",
  "run-outcomes": "run-outcomes"
};
var STORAGE_PREFIX = "builderforce.outbox.";
function normalizeQueueName(name) {
  return name.trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/-+/g, "-");
}
function canonicalQueue(name) {
  let key = normalizeQueueName(name);
  if (!key) return void 0;
  if (key.startsWith(STORAGE_PREFIX)) key = key.slice(STORAGE_PREFIX.length);
  if (key === "steps" || key.startsWith("steps:")) return "steps";
  return ALIAS_TO_QUEUE[key];
}
function classifyUserWorkQueue(name) {
  if (typeof name !== "string") return void 0;
  const queue = canonicalQueue(name);
  if (!queue) return void 0;
  return CLASS_BY_QUEUE[queue];
}

// ../packages/write-outbox/src/classifyQueue.ts
var EXTRA_TELEMETRY = {
  "qa-captures": "qa-capture",
  "visitor-journeys": "visitor-journey"
};
var WORK_CANONICAL = {
  history: "history",
  histories: "history",
  ticket: "tickets",
  tickets: "tickets",
  audit: "audits",
  audits: "audits",
  fact: "facts",
  facts: "facts",
  telemetry: "telemetry"
};
function normalizeQueueName2(name) {
  return name.trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/-+/g, "-");
}
function classified(queue, retention, kind) {
  return {
    queue,
    retention,
    onFailure: retention === "durable" ? "retain-until-acked" : "drop-on-failure",
    kind
  };
}
function classifyQueue(name) {
  const fromQueue = classifyUserWorkQueue(name);
  if (fromQueue) {
    return classified(
      fromQueue.queue,
      fromQueue.retention,
      fromQueue.retention === "durable" ? "user-work" : "telemetry"
    );
  }
  const fromWork = classifyOutboxWork(name);
  if (fromWork && typeof name === "string") {
    const key2 = normalizeQueueName2(name);
    const queue = WORK_CANONICAL[key2];
    if (queue) return classified(queue, fromWork, fromWork === "durable" ? "user-work" : "telemetry");
  }
  if (typeof name !== "string") return void 0;
  const key = normalizeQueueName2(name);
  if (!key) return void 0;
  const extra = EXTRA_TELEMETRY[key];
  if (extra) return classified(extra, "best-effort", "telemetry");
  return void 0;
}

// ../packages/write-outbox/src/deadLetter.ts
function exportDeadLetters(entries) {
  return entries.filter((entry) => entry.deadLetter).map((entry) => ({ ...entry, deadLetter: { ...entry.deadLetter } })).sort((a, b) => a.seq - b.seq);
}
function repairDeadLetter(entries, id) {
  if (typeof id !== "string" || id.trim() === "") return null;
  const entry = entries.find((candidate) => candidate.id === id && candidate.deadLetter);
  if (!entry) return null;
  delete entry.deadLetter;
  delete entry.batch;
  entry.retention = "durable";
  return entry;
}

// ../packages/write-outbox/src/idempotency.ts
var fallbackCounter = 0;
function defaultId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  fallbackCounter += 1;
  return `ob-${Date.now().toString(36)}-${fallbackCounter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
function batchIdempotencyKey(batch) {
  const head = batch[0];
  return head ? head.batch ?? head.id : void 0;
}

// ../packages/write-outbox/src/policy.ts
var OUTBOX_MAX_ITEMS = 25;
var OUTBOX_MAX_WAIT_MS = 5e3;
var OUTBOX_RETRY_BASE_MS = 1e3;
var OUTBOX_RETRY_MAX_MS = 5 * 6e4;
function isPermanentHttpFailure(error) {
  const status2 = error?.status;
  if (typeof status2 !== "number") return false;
  return status2 >= 400 && status2 < 500 && ![401, 408, 409, 425, 429].includes(status2);
}

// ../packages/write-outbox/src/sealedBatch.ts
var bySeq = (a, b) => a.seq - b.seq;
function sendable(e, scope) {
  return !e.deadLetter && (scope === void 0 || e.scope === void 0 || e.scope === scope);
}
function takeBatch(l, scope, upTo, maxItems) {
  const due = (e) => e.seq <= upTo && sendable(e, scope);
  const start = l.entries.findIndex(due);
  if (start < 0) return null;
  const head = l.entries[start];
  let n2 = 0;
  const at = (i) => l.entries[start + i];
  if (head.batch) {
    while (at(n2) && at(n2).batch === head.batch) n2 += 1;
  } else {
    while (at(n2) && n2 < maxItems && !at(n2).batch && due(at(n2))) n2 += 1;
  }
  const batch = l.entries.splice(start, n2);
  const sealed = !head.batch;
  if (sealed) {
    for (const e of batch) {
      e.batch = head.id;
      if (scope !== void 0) e.scope = scope;
    }
  }
  return { batch, sealed };
}
function sendContext(batch) {
  const head = batch[0];
  return {
    idempotencyKey: batchIdempotencyKey(batch),
    ids: batch.map((e) => e.id),
    ...head.scope !== void 0 ? { scope: head.scope } : {}
  };
}
function drainContext(taken, scope, newId) {
  return {
    idempotencyKey: batchIdempotencyKey(taken) ?? newId(),
    ids: taken.map((e) => e.id),
    ...scope ? { scope } : {}
  };
}

// ../packages/write-outbox/src/outbox.ts
function createOutbox(opts) {
  const maxItems = Math.max(1, opts.maxItems ?? OUTBOX_MAX_ITEMS);
  const maxWaitMs = opts.maxWaitMs ?? OUTBOX_MAX_WAIT_MS;
  const retry = opts.retry ? {
    baseMs: opts.retry.baseMs ?? OUTBOX_RETRY_BASE_MS,
    maxMs: opts.retry.maxMs ?? OUTBOX_RETRY_MAX_MS,
    isPermanent: opts.retry.isPermanent ?? isPermanentHttpFailure
  } : null;
  const retryPolicy = retry ?? {
    baseMs: OUTBOX_RETRY_BASE_MS,
    maxMs: OUTBOX_RETRY_MAX_MS,
    isPermanent: isPermanentHttpFailure
  };
  const store = opts.store ?? null;
  const durable = Boolean(retry || store);
  const maxEntries = Math.max(maxItems, opts.maxEntries ?? Number.POSITIVE_INFINITY);
  const newId = opts.newId ?? defaultId;
  const timers = {
    set: (cb, ms) => opts.scheduler ? opts.scheduler.setTimeout(cb, ms) : setTimeout(cb, ms),
    clear: (handle) => opts.scheduler ? opts.scheduler.clearTimeout(handle) : clearTimeout(handle)
  };
  const lanes = /* @__PURE__ */ new Map();
  const inFlightControllers = /* @__PURE__ */ new Set();
  let lastSeq = 0;
  let dropped = 0;
  let closed = false;
  let storeFailure;
  const isOnline = () => opts.online?.isOnline() ?? true;
  const maySend = () => !closed && (opts.sendPermission?.isAllowed() ?? true);
  const lane = (key) => {
    let l = lanes.get(key);
    if (!l) {
      l = { entries: [], timer: null, retryTimer: null, attempt: 0, inFlight: 0, tail: Promise.resolve() };
      lanes.set(key, l);
    }
    return l;
  };
  const nextSeq = () => {
    lastSeq = Math.max(lastSeq + 1, Date.now() * 1e3);
    return lastSeq;
  };
  const loaded = store ? Promise.resolve().then(() => store.load()).then(
    (entries) => {
      for (const e of entries) {
        lane(e.key).entries.push(e);
        lastSeq = Math.max(lastSeq, e.seq);
      }
      for (const l of lanes.values()) l.entries.sort(bySeq);
    },
    (error) => {
      storeFailure ??= error;
      opts.onStoreError?.(error);
    }
  ) : Promise.resolve();
  let writes = loaded;
  const persist = (op) => {
    if (!store) return Promise.resolve();
    writes = writes.then(() => op(store)).catch((error) => {
      storeFailure ??= error;
      opts.onStoreError?.(error);
    });
    return writes;
  };
  const drop = (key, entries, reason) => {
    if (entries.length === 0) return;
    dropped += entries.length;
    const ids = entries.map((e) => e.id);
    void persist((s) => s.remove(ids));
    opts.onDrop?.({ key, count: entries.length, reason });
  };
  const retentionOf = (entry) => {
    if (entry.retention) return entry.retention;
    return durable ? "durable" : "best-effort";
  };
  const resolveRetention = (work, path) => {
    const classified2 = classifyQueue(work) ?? classifyQueue(opts.work);
    if (classified2) return classified2.retention;
    if (path === "enqueueDurable" || durable) return "durable";
    return "best-effort";
  };
  const totalQueued = () => {
    let total = 0;
    for (const l of lanes.values()) total += l.entries.length;
    return total;
  };
  const durableQueued = () => {
    let n2 = 0;
    for (const l of lanes.values()) for (const entry of l.entries) if (retentionOf(entry) === "durable") n2 += 1;
    return n2;
  };
  const evictBestEffortWhileOver = (limit) => {
    let total = totalQueued();
    while (total > limit) {
      let oldestKey;
      let oldestLane;
      let oldestIndex = -1;
      let oldestSeq = Number.POSITIVE_INFINITY;
      for (const [k, l] of lanes) {
        for (let i = 0; i < l.entries.length; i += 1) {
          const entry = l.entries[i];
          if (retentionOf(entry) !== "best-effort" || entry.seq >= oldestSeq) continue;
          oldestSeq = entry.seq;
          oldestKey = k;
          oldestLane = l;
          oldestIndex = i;
        }
      }
      if (!oldestLane || oldestIndex < 0) {
        if (total > maxEntries) opts.onCapacity?.(total, maxEntries);
        return;
      }
      drop(oldestKey, oldestLane.entries.splice(oldestIndex, 1), "overflow");
      total -= 1;
    }
  };
  const enforceBound = () => {
    evictBestEffortWhileOver(maxEntries);
  };
  const currentScope = () => opts.scope ? opts.scope() : void 0;
  const take = (l, scope, upTo) => {
    const next = takeBatch(l, scope, upTo, maxItems);
    if (!next) return null;
    if (next.sealed) persist((s) => s.put(next.batch));
    return next.batch;
  };
  const clearTimer = (l) => {
    if (l.timer !== null) timers.clear(l.timer);
    l.timer = null;
  };
  const clearRetry = (l) => {
    if (l.retryTimer !== null) timers.clear(l.retryTimer);
    l.retryTimer = null;
  };
  const scheduleRetry = (key, l, force = false) => {
    if (!retry && !force || !maySend() || l.retryTimer !== null) return;
    const policy = retry ?? retryPolicy;
    l.attempt += 1;
    const delay = Math.min(policy.maxMs, policy.baseMs * 2 ** (l.attempt - 1));
    const jittered = Math.round(delay * (0.8 + Math.random() * 0.4));
    l.retryTimer = timers.set(() => {
      l.retryTimer = null;
      void flushKey(key, { final: false, probe: true });
    }, jittered);
  };
  const armTimer = (key, l) => {
    if (l.timer !== null || maxWaitMs <= 0 || !maySend()) return;
    l.timer = timers.set(() => {
      l.timer = null;
      void flushKey(key, { final: false, auto: true });
    }, maxWaitMs);
  };
  const requeue2 = (l, entries) => {
    l.entries.unshift(...entries);
    l.entries.sort(bySeq);
  };
  const sendBatch = async (key, l, batch, final) => {
    if (!maySend()) {
      requeue2(l, batch);
      return false;
    }
    const items = batch.map((e) => e.item);
    const ctx = sendContext(batch);
    const ids = ctx.ids;
    const controller = new AbortController();
    inFlightControllers.add(controller);
    l.inFlight += batch.length;
    try {
      await opts.send(key, opts.coalesce ? opts.coalesce(items) : items, { final, ...ctx, signal: controller.signal });
      l.inFlight -= batch.length;
      if (controller.signal.aborted || !maySend()) {
        requeue2(l, batch);
        return false;
      }
      l.attempt = 0;
      void persist((s) => s.remove(ids));
      return true;
    } catch (error) {
      l.inFlight -= batch.length;
      opts.onError?.(error, key);
      const settled2 = settleFailure(key, l, batch, error);
      return settled2;
    } finally {
      inFlightControllers.delete(controller);
    }
  };
  const flushKey = (key, mode) => {
    const l = lanes.get(key);
    if (!l || !maySend()) return Promise.resolve();
    const upTo = mode.probe ? Number.POSITIVE_INFINITY : lastSeq;
    if (mode.final) {
      const scope = currentScope();
      if (!isOnline() || scope === null) return Promise.resolve();
      clearTimer(l);
      const batches = [];
      for (let b = take(l, scope, upTo); b; b = take(l, scope, upTo)) batches.push(b);
      return Promise.all(batches.map((b) => sendBatch(key, l, b, true))).then(() => void 0);
    }
    const run = l.tail.then(async () => {
      await loaded;
      if (!maySend()) {
        clearTimer(l);
        clearRetry(l);
        return;
      }
      if (mode.auto && l.retryTimer !== null) return;
      if (mode.auto && !isOnline()) {
        scheduleRetry(key, l);
        return;
      }
      if (!mode.auto && l.retryTimer !== null) clearRetry(l);
      const scope = currentScope();
      if (scope === null) {
        scheduleRetry(key, l);
        return;
      }
      clearTimer(l);
      for (let batch = take(l, scope, upTo); batch; batch = take(l, scope, upTo)) {
        if (!await sendBatch(key, l, batch, false)) return;
      }
      if (l.entries.some((entry) => !entry.deadLetter)) armTimer(key, l);
    });
    l.tail = run;
    return run;
  };
  const flushAll = (final) => Promise.all([...lanes.keys()].map((k) => flushKey(k, { final }))).then(() => void 0);
  const unsubscribeOnline = opts.online?.subscribe((online) => {
    if (!online || !maySend()) return;
    for (const l of lanes.values()) {
      clearRetry(l);
      l.attempt = 0;
    }
    void flushAll(false);
  });
  const unsubscribePermission = opts.sendPermission?.subscribe((allowed) => {
    if (!allowed) {
      for (const l of lanes.values()) {
        clearTimer(l);
        clearRetry(l);
      }
      for (const controller of inFlightControllers) controller.abort();
      return;
    }
    for (const l of lanes.values()) l.attempt = 0;
    void flushAll(false);
  });
  if (store) {
    void loaded.then(() => {
      enforceBound();
      for (const [k, l] of lanes) if (l.entries.length > 0) void flushKey(k, { final: false, auto: true });
    });
  }
  const settleFailure = (key, l, batch, error) => {
    const permanent = retryPolicy.isPermanent(error);
    const dead = [];
    const keep2 = [];
    const discarded = [];
    for (const entry of batch) {
      const userWork = retentionOf(entry) === "durable";
      if (permanent && userWork) dead.push(entry);
      else if (!permanent && (userWork || retry)) keep2.push(entry);
      else discarded.push(entry);
    }
    if (dead.length) {
      const at = (/* @__PURE__ */ new Date()).toISOString();
      const reason = error instanceof Error ? error.message : String(error);
      for (const entry of dead) {
        entry.deadLetter = { reason, at };
        entry.retention = "durable";
      }
      requeue2(l, dead);
      void persist((s) => s.put(dead));
      opts.onDeadLetter?.(key, dead, error);
    }
    if (keep2.length) {
      requeue2(l, keep2);
      scheduleRetry(key, l, !retry && keep2.some((entry) => retentionOf(entry) === "durable"));
    }
    if (discarded.length) drop(key, discarded, permanent ? "rejected" : "failed");
    return keep2.length === 0;
  };
  const enqueueEntry = (key, item, work, path, ownerScope) => {
    const retention = resolveRetention(work, path);
    if (retention === "durable") {
      evictBestEffortWhileOver(Math.max(0, maxEntries - 1));
      if (durableQueued() >= maxEntries) {
        opts.onCapacity?.(durableQueued(), maxEntries);
        throw Object.assign(new Error("outbox_capacity"), { code: "OUTBOX_CAPACITY" });
      }
    }
    const l = lane(key);
    const scope = ownerScope ?? currentScope();
    const entry = {
      id: newId(),
      key,
      item,
      seq: nextSeq(),
      retention,
      ...scope ? { scope } : {}
    };
    l.entries.push(entry);
    const persisted = persist((s) => s.put([entry]));
    if (retention === "best-effort") enforceBound();
    const unsealed = l.entries.reduce((n2, e) => e.batch || e.deadLetter ? n2 : n2 + 1, 0);
    if (unsealed >= maxItems) void flushKey(key, { final: false, auto: true });
    else armTimer(key, l);
    return { id: entry.id, persisted };
  };
  return {
    enqueue(key, item, work, scope) {
      return enqueueEntry(key, item, work, "enqueue", scope).id;
    },
    async enqueueDurable(key, item, work, scope) {
      const enqueued = enqueueEntry(key, item, work, "enqueueDurable", scope);
      await enqueued.persisted;
      if (storeFailure) throw storeFailure;
      return enqueued.id;
    },
    async flush(key, flushOpts) {
      const final = flushOpts?.final ?? false;
      if (key === void 0) return flushAll(final);
      return flushKey(key, { final });
    },
    drainWith(key, request) {
      const l = lane(key);
      const run = l.tail.then(async () => {
        await loaded;
        if (!maySend()) throw Object.assign(new Error("platform_send_disabled"), { code: "PLATFORM_SEND_DISABLED" });
        clearTimer(l);
        const scope = currentScope();
        const taken = [];
        if (scope !== null) {
          const parked = [];
          for (const e of l.entries) (sendable(e, scope) ? taken : parked).push(e);
          l.entries = parked;
        }
        const items = taken.map((e) => e.item);
        const controller = new AbortController();
        inFlightControllers.add(controller);
        const ctx = { ...drainContext(taken, scope, newId), signal: controller.signal };
        const ids = ctx.ids;
        l.inFlight += taken.length;
        try {
          if (!maySend()) throw Object.assign(new Error("platform_send_disabled"), { code: "PLATFORM_SEND_DISABLED" });
          const result = await request(opts.coalesce && items.length ? opts.coalesce(items) : items, ctx);
          l.inFlight -= taken.length;
          if (taken.length) void persist((s) => s.remove(ids));
          return result;
        } catch (error) {
          l.inFlight -= taken.length;
          settleFailure(key, l, taken, error);
          throw error;
        } finally {
          inFlightControllers.delete(controller);
        }
      });
      l.tail = run.catch(() => void 0);
      return run;
    },
    async retryDeadLetters() {
      const retained = [];
      for (const l of lanes.values()) {
        for (const entry of l.entries) {
          if (!entry.deadLetter) continue;
          delete entry.deadLetter;
          retained.push(entry);
        }
      }
      if (retained.length) await persist((s) => s.put(retained));
      await flushAll(false);
    },
    exportDeadLetters() {
      const all = [];
      for (const l of lanes.values()) all.push(...l.entries);
      return exportDeadLetters(all);
    },
    async repairDeadLetter(id) {
      if (typeof id !== "string" || id.trim() === "") return false;
      let target2;
      for (const l of lanes.values()) {
        target2 = l.entries.find((entry) => entry.id === id && entry.deadLetter);
        if (target2) break;
      }
      if (!target2?.deadLetter) return false;
      const previousLetter = target2.deadLetter;
      const previousBatch = target2.batch;
      const repaired = repairDeadLetter([target2], id);
      if (!repaired) return false;
      const failureBefore = storeFailure;
      await persist((s) => s.put([repaired]));
      if (storeFailure !== failureBefore) {
        repaired.deadLetter = previousLetter;
        if (previousBatch !== void 0) repaired.batch = previousBatch;
        else delete repaired.batch;
        throw storeFailure;
      }
      return true;
    },
    size(key) {
      if (key !== void 0) return lanes.get(key)?.entries.length ?? 0;
      let n2 = 0;
      for (const l of lanes.values()) n2 += l.entries.length;
      return n2;
    },
    stats() {
      let queued = 0;
      let inFlight = 0;
      let deadLetters = 0;
      for (const l of lanes.values()) {
        queued += l.entries.length;
        inFlight += l.inFlight;
        deadLetters += l.entries.filter((entry) => entry.deadLetter).length;
      }
      return { queued, inFlight, dropped, deadLetters };
    },
    async ready() {
      await loaded;
      await writes;
      if (storeFailure) throw storeFailure;
    },
    close() {
      closed = true;
      unsubscribeOnline?.();
      unsubscribePermission?.();
      for (const controller of inFlightControllers) controller.abort();
      for (const l of lanes.values()) {
        clearTimer(l);
        clearRetry(l);
      }
    }
  };
}

// ../packages/write-outbox/src/stores.ts
var isEntry = (v) => typeof v === "object" && v !== null && typeof v.id === "string" && typeof v.seq === "number";
function idbRunner(opts) {
  const storeName = opts.storeName ?? "entries";
  let db = null;
  const open2 = () => {
    db ??= new Promise((resolve, reject) => {
      const req = opts.indexedDB.open(opts.dbName, 1);
      req.onupgradeneeded = () => {
        const created = req.result;
        if (!created.objectStoreNames.contains(storeName)) created.createObjectStore(storeName, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch((error) => {
      db = null;
      throw error;
    });
    return db;
  };
  return async (mode, body) => {
    const handle = await open2();
    return new Promise((resolve, reject) => {
      const tx = handle.transaction(storeName, mode);
      const req = body(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(req ? req.result : void 0);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };
}
var readAll = async (run) => (await run("readonly", (s) => s.getAll()) ?? []).filter(isEntry);
function createIndexedDbOutboxStore(opts) {
  const run = idbRunner(opts);
  return {
    async load() {
      return (await readAll(run)).filter((r) => r.partition === opts.partition).map(({ partition: _p, ...entry }) => entry);
    },
    async put(entries) {
      await run("readwrite", (s) => {
        for (const e of entries) s.put(opts.partition === void 0 ? e : { ...e, partition: opts.partition });
      });
    },
    async remove(ids) {
      await run("readwrite", (s) => {
        for (const id of ids) s.delete(id);
      });
    }
  };
}
async function listIndexedDbOutboxPartitions(opts) {
  const partitions = /* @__PURE__ */ new Set();
  for (const r of await readAll(idbRunner(opts))) if (typeof r.partition === "string") partitions.add(r.partition);
  return [...partitions];
}

// src/stepOutbox.ts
var STEP_BATCH_MAX = 25;
var STEP_BATCH_WAIT_MS = 5e3;
var isStepRow = (m) => m.role === "tool";
var durability = null;
var stores2 = /* @__PURE__ */ new Map();
var runKeys = /* @__PURE__ */ new Set();
var replays = /* @__PURE__ */ new Map();
var stopListening = null;
function installStepDurability(next) {
  stopListening?.();
  stopListening = null;
  durability = next;
  stores2.clear();
  runKeys.clear();
  replays.clear();
  if (!next) return;
  const stopOnline = next.online?.subscribe((online) => {
    if (online) void drainStoredSteps();
  });
  const stopPermission = next.sendPermission?.subscribe((allowed) => {
    if (allowed) void drainStoredSteps();
  });
  stopListening = () => {
    stopOnline?.();
    stopPermission?.();
  };
  void drainStoredSteps();
}
var optionsFor = (d, key) => {
  let store = stores2.get(key);
  if (!store) {
    store = d.storeFor(key);
    stores2.set(key, store);
  }
  return {
    store,
    ...d.online ? { online: d.online } : {},
    ...d.scope ? { scope: d.scope } : {},
    ...d.sendPermission ? { sendPermission: d.sendPermission } : {}
  };
};
function stepDurabilityFor(chatId, runKey) {
  if (!durability) return {};
  const key = runKey === chatId ? `chat:${chatId}` : `chat:${chatId}:run:${runKey}`;
  runKeys.add(key);
  return optionsFor(durability, key);
}
async function drainStoredSteps() {
  const d = durability;
  if (!d?.sendRows || !d.storedKeys || d.sendPermission?.isAllowed() === false) return;
  const sendRows = d.sendRows;
  let keys;
  try {
    keys = await d.storedKeys();
  } catch {
    return;
  }
  await Promise.all(keys.filter((key) => !runKeys.has(key)).map((key) => {
    let replay = replays.get(key);
    if (!replay) {
      replay = batchStepPersistence({
        async sendMessages(chatId, rows, opts) {
          await sendRows(chatId, rows, opts?.scope);
          return [];
        }
      }, optionsFor(d, key));
      replays.set(key, replay);
    }
    return replay.flush();
  }));
}
var withEventKeys = (rows, ids) => rows.map((m, i) => m.eventKey || !ids[i] ? m : { ...m, eventKey: `step:${ids[i]}` });
function batchStepPersistence(base, opts = {}) {
  const steps = createOutbox({
    maxItems: opts.maxRows ?? STEP_BATCH_MAX,
    maxWaitMs: opts.waitMs ?? STEP_BATCH_WAIT_MS,
    retry: {},
    ...opts.store ? { store: opts.store } : {},
    ...opts.online ? { online: opts.online } : {},
    ...opts.scope ? { scope: opts.scope } : {},
    ...opts.sendPermission ? { sendPermission: opts.sendPermission } : {},
    send: (chatId, rows, ctx) => base.sendMessages(chatId, withEventKeys(rows, ctx.ids), ctx.scope !== void 0 ? { scope: ctx.scope } : void 0)
  });
  const sendMessages = async (chatId, messages) => {
    if (messages.length > 0 && messages.every(isStepRow)) {
      for (const m of messages) steps.enqueue(chatId, m);
      return [];
    }
    return steps.drainWith(chatId, async (pending, ctx) => {
      if (pending.length === 0) return base.sendMessages(chatId, messages);
      const saved = await base.sendMessages(chatId, [...withEventKeys(pending, ctx.ids), ...messages]);
      return saved.slice(pending.length);
    });
  };
  return {
    persistence: { ...base, sendMessages },
    flush: () => steps.flush()
  };
}

// src/runOutcomeReport.ts
var completedTurns = (trace2) => trace2.filter((e) => e.label === "llm.complete" && !e.isError);
function askedModelOf(requested, trace2) {
  const asked = requested?.trim();
  if (asked) return asked;
  for (let i = trace2.length - 1; i >= 0; i -= 1) {
    const e = trace2[i];
    if (e.label !== "llm.complete" && e.label !== "agent.stopped") continue;
    const model = e.args?.model;
    if (typeof model === "string" && model.trim()) return model.trim();
  }
  return "default";
}
var reportedFree = (e) => e.args?.costMc === 0;
function runOutcomeId(chatId, startedAtMs) {
  return `ide:${chatId}:${startedAtMs}`;
}
var NO_DELIVERABLE_MIN_STEPS = 20;
function codeRunOutcome(args) {
  if (!args.runId) return null;
  const turns = completedTurns(args.trace);
  const steps = turns.length;
  const allLocal = steps > 0 && turns.every(reportedFree);
  const base = { clientRunId: args.runId, role: "code", source: "ide", steps, ...allLocal ? { costMc: 0 } : {}, ...args.projectId != null ? { projectId: args.projectId } : {} };
  const why = args.failed ? failureFlags(args.error) : {};
  if (args.codeChanged) {
    if (args.aborted || !args.codeModel) return null;
    return { ...base, ...why, model: args.codeModel, terminalStatus: args.failed ? "failed" : "completed", merged: args.shipped };
  }
  const emptyHanded = args.askedForChange && steps >= NO_DELIVERABLE_MIN_STEPS && !attemptedDelegation(args.trace);
  const model = emptyHanded ? busiestModel(args.trace) : null;
  if (!model) return null;
  return { ...base, ...why, model, terminalStatus: "failed", merged: false };
}
function failureFlags(error) {
  if (isTenantBudgetFailure(error)) return { quotaExhausted: true };
  if (isRateLimitFailure(error)) return { rateLimited: true };
  return {};
}
function busiestModel(trace2) {
  let best = null;
  for (const s of modelScorecard([...trace2])) if (!best || s.turns > best.turns) best = s;
  return best && best.turns > 0 ? best.model : null;
}

// src/runStore/chatTickets.ts
var MOVE_LABEL = /^(ticket[-_.]move|builtin_tasks_update)$/i;
var stepSucceeded = (ev) => ev.category === "tool" && !ev.isError && !isFailedToolResult(ev.result);
function ticketsCreatedInRun(trace2) {
  const filings = [];
  for (const ev of trace2) {
    const local = isLocalTicketCreateLabel(ev.label);
    if (!stepSucceeded(ev) || !local && ev.label !== SERVER_TICKET_CREATE_TOOL) continue;
    const args = ev.args ?? {};
    const { localId, syncId } = entityIdsOf(ev.result);
    const syncRef = syncId != null ? syncIdText(syncId) : null;
    const ref = localId ?? syncRef;
    if (!ref || filings.some((f) => f.ref === ref)) continue;
    filings.push({ ref, syncRef, ids: [localId, syncRef].filter((id) => id != null), args, local, handOff: args.reason === "hand_off" });
  }
  return filings;
}
function localTicketFilings(trace2) {
  return ticketsCreatedInRun(trace2).filter((f) => f.local && f.handOff);
}
function localTicketsFiledInRun(trace2) {
  return localTicketFilings(trace2).map((f) => f.ref);
}
function ticketMovesInRun(trace2) {
  const moved = /* @__PURE__ */ new Map();
  trace2.forEach((ev, at) => {
    if (!stepSucceeded(ev) || !MOVE_LABEL.test(ev.label)) return;
    const a = ev.args ?? {};
    if ((typeof a.id === "string" || typeof a.id === "number") && typeof a.status === "string") moved.set(String(a.id).trim(), { status: a.status, at });
  });
  return moved;
}
function latestStatus(moves, ids) {
  let latest;
  for (const id of ids) {
    const move = moves.get(id);
    if (move && (!latest || move.at > latest.at)) latest = move;
  }
  return latest?.status;
}
function runOwnedTicketRefs(trace2, deltaTicketId = null) {
  const owned = /* @__PURE__ */ new Set();
  if (deltaTicketId != null) owned.add(String(deltaTicketId));
  for (const ev of trace2) {
    if (ev.label !== TICKET_FROM_DELTA_TOOL || !stepSucceeded(ev)) continue;
    const taskId = ev.args?.taskId;
    if (typeof taskId === "number" || typeof taskId === "string") owned.add(String(taskId).trim());
    const { syncId } = entityIdsOf(ev.result);
    if (syncId != null) owned.add(syncIdText(syncId));
  }
  for (const id of ticketMovesInRun(trace2).keys()) owned.add(id);
  for (const filing of ticketsCreatedInRun(trace2)) for (const id of filing.ids) owned.add(id);
  return owned;
}
var listingScopeOf = (cell) => ({ cell, runId: cell.runId });
var memoisedListings = /* @__PURE__ */ new WeakMap();
function forgetChatTicketListing(cell) {
  memoisedListings.delete(cell);
}
var changesListing = (ev) => ev.category === "llm" || ev.category === "tool" && (isMutatingPlatformTool(ev.label) || isLocalTicketCreateLabel(ev.label) || MOVE_LABEL.test(ev.label));
function memoisedListing(scope, chatId) {
  const { cell, runId } = scope;
  const memo = memoisedListings.get(cell);
  if (!memo || memo.runId !== runId || cell.runId !== runId || memo.chatId !== chatId) return void 0;
  const at = cell.trace.lastIndexOf(memo.mark);
  if (at < 0 || at < cell.runTraceFrom || at > memo.length - 1) return void 0;
  for (let i = at + 1; i < cell.trace.length; i += 1) if (changesListing(cell.trace[i])) return void 0;
  return memo.listed;
}
async function listChatTickets(req, chatId, report, scope) {
  if (!req.runTool) return null;
  if (scope) {
    const memo = memoisedListing(scope, chatId);
    if (memo !== void 0) return memo;
  }
  const before = scope ? runTrace(scope.cell) : [];
  const mark = before[before.length - 1];
  const length = scope ? scope.cell.trace.length : 0;
  let listed;
  try {
    const call2 = req.runTool(CHAT_TICKET_LIST_TOOL, { chatId });
    listed = await (report.timeoutMs != null ? bounded(report.timeoutMs, call2) : call2);
  } catch (e) {
    listed = { ok: false, error: errorMessage(e) };
  }
  if (!isFailedToolResult(listed)) {
    if (scope && mark && scope.cell.runId === scope.runId) memoisedListings.set(scope.cell, { runId: scope.runId, chatId, listed, mark, length });
    else if (scope) memoisedListings.delete(scope.cell);
    return listed;
  }
  const why = listed?.error;
  report.note?.({
    ts: nowIso(),
    category: "message",
    label: report.label,
    args: { chatId },
    result: `The chat's linked tickets could not be listed${typeof why === "string" ? ` (${why})` : ""}: ${report.consequence}`
  });
  return null;
}

// src/run/brainCloseOut.ts
var REVIEW_RECORD_TOOL = "builtin_reviews_record";
function verificationOf(evidence, touchedFiles) {
  const entries = evidence?.snapshot() ?? [];
  if (!entries.length) return { verified: false, reason: "no verification evidence was recorded for this run" };
  const failed2 = entries.flatMap((e) => e.checks.filter((c) => c.outcome === "fail").map((c) => `${e.path} ${c.kind} "${c.name}"`));
  if (failed2.length) return { verified: false, failed: true, reason: `failing checks: ${failed2.slice(0, 5).join("; ")}` };
  const passing = entries.filter((e) => e.checks.some((c) => c.outcome === "pass"));
  if (!passing.length) return { verified: false, reason: "no check passed (only unavailable checks were recorded)" };
  const covers = (file) => {
    const rel = normalizeEvidencePath(file).replace(/^\.\//, "");
    return passing.some((e) => e.path === rel || e.path.endsWith(`/${rel}`));
  };
  const unverified = touchedFiles.filter((f) => !covers(f));
  if (unverified.length) return { verified: false, reason: `no passing check for: ${unverified.slice(0, 10).join(", ")}` };
  return {
    verified: true,
    checks: passing.flatMap((e) => e.checks.filter((c) => c.outcome === "pass").map((c) => `${e.path} ${c.kind} "${c.name}"`))
  };
}
function reviewedThisRun(trace2) {
  const ids = /* @__PURE__ */ new Set();
  for (const ev of trace2) {
    if (ev.category !== "tool" || ev.label !== REVIEW_RECORD_TOOL || ev.isError || isFailedToolResult(ev.result)) continue;
    const id = parseSyncId(ev.args?.taskId);
    if (id !== null) ids.add(id);
  }
  return ids;
}
async function recordShipReview(input, taskId, checks, approvedReview = null) {
  const { view, req } = input;
  if (!req.runTool || reviewedThisRun(input.trace).has(taskId)) return;
  if (!approvedReview) return;
  const shown = view.touchedFiles.slice(0, 10).join(", ");
  const more = view.touchedFiles.length > 10 ? ` (+${view.touchedFiles.length - 10} more)` : "";
  const passed = checks.slice(0, 10).join("; ") + (checks.length > 10 ? ` (+${checks.length - 10} more)` : "");
  const summary = `Closed out by the host: this run's change${view.touchedFiles.length ? ` (${view.touchedFiles.length} file${view.touchedFiles.length === 1 ? "" : "s"}: ${shown}${more})` : ""} was pushed to the base branch and verified landed, with no placeholder outstanding. Passing checks on the shipped bytes: ${passed}. Independent review: ${approvedReview.reviewerModel} approved the shipped diff.`;
  const args = { taskId, verdict: "complete", summary };
  const toolStart = nowMs();
  let out;
  try {
    out = await req.runTool(REVIEW_RECORD_TOOL, args);
  } catch (e) {
    out = { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  view.note?.({
    ts: nowIso(),
    category: "tool",
    label: REVIEW_RECORD_TOOL,
    durationMs: nowMs() - toolStart,
    args: { ...args, auto: true, reason: "shipped-and-verified" },
    result: out ?? null,
    isError: isFailedToolResult(out)
  });
}

// src/runStore/deviceLevers.ts
function deviceLeverOn(id) {
  const env = globalThis.process?.env;
  return isCostLeverOn(env, id, null);
}

// src/runStore/runEndOutcome.ts
var notes = /* @__PURE__ */ new WeakMap();
function noteRunId(c, runId) {
  if (runId) notes.set(c, { runId, contained: false });
}
function noteBudgetContained(c) {
  const n2 = notes.get(c);
  if (n2) n2.contained = true;
}
function runEndOutcome(state) {
  if (state.contained) return "budget-contained";
  if (state.aborted) return "stopped";
  return state.failed ? "failed" : "succeeded";
}
function reportRunEnd(c, req, state) {
  const n2 = notes.get(c);
  notes.delete(c);
  if (!n2 || !req.recordRunOutcome) return;
  try {
    void Promise.resolve(req.recordRunOutcome({ runId: n2.runId, outcome: runEndOutcome({ ...state, contained: n2.contained }) })).catch((e) => unrecorded(c, e));
  } catch (e) {
    unrecorded(c, e);
  }
}
function unrecorded(c, e) {
  pushTrace(c, { ts: nowIso(), category: "message", label: "run.outcome_unrecorded", result: e instanceof Error ? e.message : String(e) });
}

// src/runStore/turnContext.ts
import { defaultEstimateTokens as defaultEstimateTokens3 } from "@seanhogg/builderforce-memory/handoff";
var OPEN = "<turn_context>\nContext for this turn only (recalled memory and run directives) \u2014 not part of the request:";
var CLOSE = "</turn_context>";
var attached = /* @__PURE__ */ new WeakMap();
var measured = /* @__PURE__ */ new WeakMap();
function turnContextBlock(parts) {
  const body = parts.map((p) => (p ?? "").trim()).filter(Boolean).join("\n\n");
  return body ? `${OPEN}

${body}
${CLOSE}` : null;
}
function turnContextCarrier(c) {
  const a = attached.get(c);
  return a && a.convo[a.index] === a.carrier ? a.carrier : void 0;
}
function restoreTurnContext(c) {
  measured.delete(c);
  const prior = attached.get(c);
  if (!prior) return;
  if (prior.convo[prior.index] === prior.carrier) prior.convo[prior.index] = prior.original;
  attached.delete(c);
}
function attachTurnContext(c, convo, block) {
  restoreTurnContext(c);
  measured.set(c, defaultEstimateTokens3(block));
  for (let i = convo.length - 1; i >= 0; i -= 1) {
    const original = convo[i];
    if (original.role !== "user") continue;
    const content = typeof original.content === "string" ? `${original.content}

${block}` : [...original.content, { type: "text", text: block }];
    const carrier = { ...original, content };
    convo[i] = carrier;
    attached.set(c, { convo, index: i, carrier, original });
    return true;
  }
  return false;
}
function turnContextTokens(c) {
  return measured.get(c) ?? 0;
}

// src/run/stallTrace.ts
var text = (v) => typeof v === "string" && v ? v : void 0;
var num = (v) => typeof v === "number" ? v : void 0;
var menuArg = (d) => num(d.advertisedTools) !== void 0 ? { advertisedTools: num(d.advertisedTools) } : {};
function stallTraceStep(event, ts) {
  const d = event.detail ?? {};
  const shape = d.shape;
  switch (event.action) {
    case "steer": {
      const attempt = num(d.attempt);
      if (attempt === void 0) return null;
      const handedOff = shape === "handed-off";
      return {
        ts,
        category: "message",
        label: handedOff ? "loop.recover_handed_off_work" : "loop.recover_announced_tool_call",
        args: { step: event.step, attempt, of: MAX_ANNOUNCEMENT_RECOVERIES, ...menuArg(d), shape },
        result: handedOff ? `Model ended by telling the user to run the commands itself holds tools for \u2014 re-prompted to run them (${attempt}/${MAX_ANNOUNCEMENT_RECOVERIES}).` : `Model announced a tool call without making one \u2014 re-prompted (${attempt}/${MAX_ANNOUNCEMENT_RECOVERIES}).`
      };
    }
    case "escalate": {
      const from = text(d.from);
      const to = text(d.to);
      if (!to) return null;
      return {
        ts,
        category: "message",
        label: "loop.model_failover",
        args: { step: event.step, from: from ?? "default", to, attempt: num(d.attempt), of: num(d.of) },
        result: text(d.notice) ?? modelFailoverNotice(from ?? "default", to, shape)
      };
    }
    case "pause":
      return {
        ts,
        category: "error",
        label: "loop.stall_unrecovered",
        args: { step: event.step, model: text(d.model), ...num(d.attempts) !== void 0 ? { attempts: num(d.attempts) } : {}, tried: d.tried, ...menuArg(d), shape },
        result: event.note ?? "The model kept describing calls instead of making them.",
        isError: true
      };
    default:
      return null;
  }
}

// src/unsettledAnswer.ts
var BUDGET_CONTAINED_STEP = "run.budget_contained";
function isForcedFinishStep(event) {
  return event.label === "llm.complete" && event.args?.forcedFinish === true;
}
function isUnsettledAnswer(trace2) {
  return trace2.some((event) => event.label === BUDGET_CONTAINED_STEP || isForcedFinishStep(event));
}

// src/run/eventSink.ts
function traceStepFor(event, ts) {
  switch (event.kind) {
    case "run.blocked":
      return { ts, category: "message", label: event.kind, args: { step: event.step, ...event.report }, result: event.report.evidence };
    case "run.spec_validation": {
      const { completed, failed: failed2, pending, unverified, incomplete } = event;
      return { ts, category: "message", label: event.kind, args: { completed, failed: failed2, pending, unverified, incomplete } };
    }
    case "model.preflight":
      if (event.notices.length === 0) return null;
      return {
        ts,
        category: "message",
        label: "model.preflight",
        args: { status: event.status },
        result: `Before the first turn: ${event.notices.join(" ")}`
      };
    case "llm.model_downgrade":
      return {
        ts,
        category: "message",
        label: "llm.model_downgrade",
        args: { requestedModel: event.requestedModel, model: event.model, step: event.step },
        result: event.reason
      };
    case "steer.applied":
      return {
        ts,
        category: "message",
        label: "steer.applied",
        args: { step: event.step, messages: 1 },
        result: "The person sent direction while the run was working; it reached the next model call."
      };
    case "budget.warning":
      return { ts, category: "message", label: "run.budget_warning", args: { spentMillicents: event.spentMc, capMillicents: event.capMc }, result: event.text };
    case "budget.contained":
      return {
        ts,
        category: "message",
        label: BUDGET_CONTAINED_STEP,
        args: { spentMillicents: event.spentMc, capMillicents: event.capMc, unpricedCalls: event.unpricedCalls },
        result: event.text
      };
    case "budget.unpriced":
      return {
        ts,
        category: "message",
        label: "run.budget_unpriced",
        args: { model: event.model ?? null },
        result: "A call had no known price, so the run cap counts only the spend that is priced."
      };
    case "stall.recovered":
      return stallTraceStep(event, ts);
    case "run.retry":
      return {
        ts,
        category: "message",
        label: "run.retry",
        args: { step: event.step },
        result: { reason: event.reason, attempt: event.attempt, max: event.max, finishReason: event.finishReason, model: event.model }
      };
    case "run.routed":
      return {
        ts,
        category: "message",
        label: "run.routed",
        args: { step: event.step, route: event.route, score: event.score },
        result: `The run was routed ${event.route} (route score ${event.score}).`
      };
    case "finish.close_out_error":
      return {
        ts,
        category: "message",
        label: "finish.close_out_error",
        args: { step: event.step, reason: event.reason },
        result: `The run's close-out failed before the finish gate (${event.reason}); the finish went on without it.`
      };
    default:
      return null;
  }
}
function brainEventSink(c, outcome, on = {}) {
  const render = (event) => {
    if (on.recorded?.has(event.kind)) return;
    if (event.kind === "budget.contained") {
      noteBudgetContained(c);
      on.budgetStop?.(event);
    }
    if (event.kind === "stall.recovered" && event.action === "pause" && event.note) c.error = event.note;
    if (event.kind === "model.coder_reask" && on.coderReask) return on.coderReask(event);
    const step = traceStepFor(event, nowIso());
    if (step) {
      pushTrace(c, step);
      return;
    }
    emit(c);
  };
  return {
    workflow(metric) {
      pushWorkflowSpan(c, { ts: new Date(metric.endedAt ?? metric.startedAt).toISOString(), category: "message", label: `workflow.stage.${metric.id}.${metric.status}`, args: metric, ...metric.durationMs !== void 0 ? { durationMs: metric.durationMs } : {} });
    },
    emit(event) {
      const kept = event.kind === "model.coder_reask" ? void 0 : on.turnKept?.();
      return kept instanceof Promise ? kept.then(() => render(event)) : render(event);
    },
    // The host's report may resolve to anything (a stored id, a response); the sink's contract is
    // `void`, so what it resolves to is dropped here.
    ...outcome ? { outcome: async (row) => {
      await outcome(withHostContext(row, c));
    } } : {}
  };
}
function withHostContext(row, c) {
  const tokens = turnContextTokens(c);
  return tokens > 0 ? { ...row, contextPackTokens: (row.contextPackTokens ?? 0) + tokens } : row;
}

// src/turnOptimization.ts
var MAX_ROUTING_QUERY_CHARS = 4e3;
var ROUTING_USER_TURNS = 4;
function textContent(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.filter((part) => part.type === "text").map((part) => part.text).join("\n");
}
function routingQueryForTurn(messages) {
  const turns = messages.filter((message) => message.role === "user").map((message) => textContent(message.content).trim()).filter(Boolean).slice(-ROUTING_USER_TURNS);
  return turns.join("\n").slice(-MAX_ROUTING_QUERY_CHARS);
}
function turnOptimizationDirective() {
  return [
    "TURN OPERATING CONTRACT:",
    "\u2022 Infer a workable brief from the conversation, project memory, attachments and current request. Ask one grouped set of questions only when different answers would materially change the result; otherwise state a reasonable assumption briefly and proceed.",
    "\u2022 Treat corrections and \u201Cactually\u2026\u201D follow-ups as patches to the active brief. Preserve approved work and change the smallest requested scope; never regenerate unrelated content.",
    "\u2022 Complete all requested deliverables in this run. Batch independent reads/actions when the tool supports it, while preserving dependencies and confirmation boundaries.",
    "\u2022 Batch independent reads/searches into ONE turn as parallel tool calls.",
    "\u2022 In Work mode, plan enough to act safely and then execute in the same run. Do not make the user move to another surface just to turn a plan into work.",
    "\u2022 For attachments, inspect only the relevant pages/sections with builtin_attachments_read and its offset/limit controls. Accept the original file; never ask the user to convert, split, trim, or re-upload it merely to save context.",
    "\u2022 Reuse established project conventions, examples and explicit user preferences. A topic change is a new internal context segment, not a reason to make the user restart the chat.",
    "\u2022 Route work to the available model and tools transparently. Use a scheduling tool when the user expresses recurrence; do not ask them to repeat a routine manually.",
    "\u2022 Keep the response no longer than the task requires. Do not expose token windows, usage-reset timing, context cleanup, model-size folklore, or other platform limitations as work the user must manage."
  ].join("\n");
}

// src/restatedReply.ts
var RESTATED_MIN_WORDS = 40;
var RESTATED_CONTAINMENT = 0.6;
function textOf(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((p) => p && typeof p === "object" && "text" in p && typeof p.text === "string" ? p.text : "").join(" ");
  }
  return "";
}
function previousReplyText(convo) {
  let i = convo.length - 1;
  while (i >= 0 && convo[i].role !== "user") i--;
  for (i -= 1; i >= 0; i--) {
    const m = convo[i];
    if (m.role === "user") return "";
    if (m.role === "assistant") {
      const text2 = textOf(m.content).trim();
      if (text2) return text2;
    }
  }
  return "";
}
function shingles(text2) {
  const words2 = text2.toLowerCase().replace(/[^a-z0-9#\s]+/g, " ").split(/\s+/).filter(Boolean);
  const out = /* @__PURE__ */ new Set();
  for (let i = 0; i + 2 < words2.length; i++) out.add(`${words2[i]} ${words2[i + 1]} ${words2[i + 2]}`);
  return out;
}
function isRestatedReply(current, previous) {
  const now = shingles(current);
  if (now.size + 2 < RESTATED_MIN_WORDS || !previous.trim()) return false;
  const before = shingles(previous);
  let seen = 0;
  for (const s of now) if (before.has(s)) seen += 1;
  return seen / now.size >= RESTATED_CONTAINMENT;
}
function restatedReplyNudge(tickets = SERVER_TICKET_TOOLS) {
  return [
    "Your reply repeats the status you already gave the user last turn \u2014 they have it. Do not restate it.",
    "Instead: take the FIRST unfinished item and do it now, with tools. If every remaining item is blocked, say which one and exactly what would unblock it, in one or two lines.",
    `If the remaining items are not yet tickets, file one ticket per item (${tickets.createName} \u2014 it links this chat itself) so the status lives on the board instead of in a repeated summary.`,
    "End with only what CHANGED this turn."
  ].join("\n");
}

// src/readCoverage.ts
function isUnscopedMutation(tool, args) {
  return isUnscopedMutationTool(tool) && !isReadOnlyShellCall(tool, args);
}
var BRAIN_READ_TRAITS = {
  visitTarget,
  activityTarget,
  questionSeparator: VISIT_QUESTION_SEPARATOR,
  isUnscopedMutation,
  isCodeChangeTool,
  isLocalWorkspaceTool,
  isRepoPublishTool,
  isRepoStateReadTool
};
var ReadCoverage2 = class extends ReadCoverage {
  constructor() {
    super(BRAIN_READ_TRAITS);
  }
};

// src/runStore/chatAsks.ts
var personTurns = /* @__PURE__ */ new WeakSet();
function markPersonTurn(m) {
  if (m.role === "user") personTurns.add(m);
  return m;
}
function personMarkedRunTurns(req) {
  const injected = new Set(req.injectedTurnIds ?? []);
  const injectedAt = (id) => id !== void 0 && injected.has(id);
  const turn = req.userTurn !== void 0 ? { role: "user", content: req.userTurn } : void 0;
  return {
    ...req.seed ? { seed: req.seed.map((m, i) => injectedAt(req.seedIds?.[i]) ? m : markPersonTurn(m)) } : {},
    ...turn ? { turn: injectedAt(req.userTurnMessageId) ? turn : markPersonTurn(turn) } : {}
  };
}
function personAsksOf(convo) {
  let latest = -1;
  for (let i = convo.length - 1; i >= 0; i--) {
    if (convo[i]?.role === "user") {
      latest = i;
      break;
    }
  }
  const asks = [];
  for (let i = 0; i < latest; i++) {
    const m = convo[i];
    if (m?.role !== "user" || !personTurns.has(m)) continue;
    const text2 = userTextOf(m);
    if (text2) asks.push(text2);
  }
  return asks;
}
var MAX_ASKS = 4;
var MAX_ASK_CHARS = 300;
function chatAsks(convo) {
  const seen = /* @__PURE__ */ new Set();
  const asks = [];
  for (let i = convo.length - 1; i >= 0 && asks.length < MAX_ASKS; i--) {
    const m = convo[i];
    if (m?.role !== "user" || !personTurns.has(m)) continue;
    const text2 = userTextOf(m).replace(/\s+/g, " ").trim();
    if (!text2 || isContinuationDirective(text2) || !asksForChange(text2)) continue;
    const key = text2.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    asks.unshift(text2.length > MAX_ASK_CHARS ? `${text2.slice(0, MAX_ASK_CHARS)}\u2026` : text2);
  }
  return asks;
}
var numbered = (asks) => asks.map((a, i) => `${i + 1}. ${a}`).join("\n");
var EARLIER_ASKS = "Earlier change asks in this chat (oldest first) \u2014 CONTEXT ONLY: some may already be done or superseded by a later one. Act on your own task; the request above is authoritative.";
function chatGoalText(convo) {
  const latest = latestUserText(convo);
  const asks = chatAsks(convo);
  if (asks.length <= 1) return latest;
  return `${latest}

${EARLIER_ASKS}
${numbered(asks)}`;
}
function chatAsksDirective(convo) {
  const asks = chatAsks(convo);
  if (asks.length <= 1) return null;
  return "CHANGE ASKS IN THIS CHAT (oldest first). The latest message is authoritative; it continues these, it does not silently drop them. An earlier ask may already be done, or superseded by a later one. Before your final answer, check each against the code: do what is still open and still wanted, and say plainly which are done.\n" + numbered(asks);
}

// src/runStore/convoText.ts
function latestUserText(convo) {
  for (let i = convo.length - 1; i >= 0; i--) {
    const m = convo[i];
    if (m.role === "user") return userTextOf(m);
  }
  return "";
}
function userTextOf(m) {
  if (typeof m.content === "string") return m.content.trim();
  if (Array.isArray(m.content)) {
    return m.content.map((p) => p && typeof p === "object" && "text" in p && typeof p.text === "string" ? p.text : "").join(" ").trim();
  }
  return "";
}
function isFollowUpTurn(convo) {
  let users = 0;
  for (const m of convo) {
    if (m.role === "assistant") return true;
    if (m.role === "user") users += 1;
  }
  return users > 1;
}
function lastAssistantText(convo) {
  for (let i = convo.length - 1; i >= 0; i -= 1) {
    const m = convo[i];
    if (m.role === "assistant") return typeof m.content === "string" ? m.content.trim() : "";
  }
  return "";
}

// src/handOffNext.ts
var INLINE_NEXT = `HAND-OFF: the analysis is complete and you are the coding model. Implement the tasks below in order \u2014 do not re-plan or re-read what the planner already read. When all are done, check them. ${VERIFY_STEP} Then commit and push, and report per ticket.`;
var RESOLVE_REPORTS = `Each report ends with its Open issues \u2014 ${RESOLVE_OPEN_ISSUES}. Fix what the slices broke between them, and implement any task that failed.`;
var PARALLEL_NEXT = `HAND-OFF: the tasks ran side by side, one coding agent each, and each has reported into the chat. You are the coding model. ${RESOLVE_REPORTS} Then check the combined change. ${VERIFY_DELEGATION_STEP} Then commit, push and report per ticket.`;
var BACKGROUND_NEXT = `HAND-OFF: one coding agent per task is now running IN THE BACKGROUND, each posting into the chat under its own name. You are the coding model: do not redo their tasks. Work on anything not delegated, then call wait_agents for their reports (or act on each as it arrives). ${RESOLVE_REPORTS} Then check the combined change. ${VERIFY_DELEGATION_STEP} Then commit, push and report per ticket.`;
var MIXED_PARALLEL_NEXT = `HAND-OFF: some of the tasks ran side by side, one coding agent each, and each has reported into the chat. You are the coding model. ${RESOLVE_REPORTS} Then implement the remaining tasks below in plan order \u2014 they overlap those paths or own none, so they were not run beside them; do not re-plan or re-read what the planner already read. Then check the combined change. ${VERIFY_DELEGATION_STEP} Then commit, push and report per ticket.`;
var MIXED_BACKGROUND_NEXT = `HAND-OFF: some of the tasks are now running IN THE BACKGROUND, one coding agent each, posting into the chat under its own name. You are the coding model: do not redo their tasks. The remaining tasks below are yours and come after theirs in the plan; they overlap those paths or own none, so call wait_agents for their reports FIRST, then implement them in plan order \u2014 do not re-plan or re-read what the planner already read. ${RESOLVE_REPORTS} Then check the combined change. ${VERIFY_DELEGATION_STEP} Then commit, push and report per ticket.`;

// src/handOffFanOut.ts
var FAN_OUT_TOOL = "spawn_agents";
var FAN_OUT_BATCH = 4;
function inlineTaskList(plan, indexes, ids, brief) {
  return indexes.map((i) => `${i + 1}. ${ids[i] != null ? `#${ids[i]} ` : ""}${plan.tasks[i].title}
${brief(i)}`).join("\n\n");
}
async function fanOut(plan, indexes, ids, brief, call2) {
  const workstreams = [];
  const changed2 = /* @__PURE__ */ new Set();
  const placeholders = [];
  let background = false;
  for (let start = 0; start < indexes.length; start += FAN_OUT_BATCH) {
    const batch = indexes.slice(start, start + FAN_OUT_BATCH);
    const out = toolResultRecord(await call2(FAN_OUT_TOOL, {
      workstreams: batch.map((i) => {
        const t = plan.tasks[i];
        const id = ids[i];
        return {
          label: id != null ? `#${id} ${t.title}` : t.title,
          task: brief(i),
          role: "code",
          ...id != null ? { ticket: String(id) } : {}
        };
      })
    }));
    const started = Array.isArray(out?.agents) ? out.agents : Array.isArray(out?.workstreams) ? out.workstreams : null;
    if (!out || out.ok === false && !started) {
      if (start === 0) return null;
      workstreams.push({ ok: false, error: typeof out?.error === "string" ? out.error : "fan-out failed", tasks: batch.map((i) => plan.tasks[i].title) });
      continue;
    }
    if (started) workstreams.push(...started);
    if (out.running === true) background = true;
    if (Array.isArray(out.changedFiles)) {
      for (const f of out.changedFiles) if (typeof f === "string") changed2.add(f);
    }
    if (Array.isArray(out.placeholders)) placeholders.push(...out.placeholders);
  }
  return { workstreams, changedFiles: [...changed2], placeholders, background };
}

// src/planHandoff.ts
var HAND_OFF_TOOL = "hand_off";
var MAX_HAND_OFF_TASKS = 12;
var HAND_OFF_TOOL_SPEC = {
  type: "function",
  function: {
    name: HAND_OFF_TOOL,
    description: "OPTIONAL \u2014 for work that splits into SEVERAL separate tasks. A change you can already make (a bug fix, a small refactor, a copy or style change, anything a few edits cover) you simply MAKE now: your first edit moves the run into coding by itself, no hand_off needed, so never stall in analysis waiting to call this. When the work genuinely breaks into multiple tasks, call this ONCE with them instead of editing. Each task becomes a ticket linked to this chat. Tasks that own separate files run side by side, one coding agent each, and each reports back to this chat; otherwise the coding model implements them in order. Every task must stand alone \u2014 the agent that implements it sees none of this conversation: say what to change, where, and how to know it is done.",
    parameters: {
      type: "object",
      properties: {
        summary: {
          type: "string",
          description: "The research, summarised for the coders \u2014 they see nothing else. Everything your analysis AND any research sub-agents reported that the change needs: the files and functions involved, what they do today, the decisions made and why, and the traps found. Facts, not a recap of what you did."
        },
        tasks: {
          type: "array",
          minItems: 1,
          maxItems: MAX_HAND_OFF_TASKS,
          items: {
            type: "object",
            properties: {
              title: { type: "string", description: 'Ticket title, e.g. "Rebuild UserDetailDrawer on SlideOutPanel".' },
              brief: { type: "string", description: "The complete, standalone instruction: files, the change, the primitives to use." },
              paths: {
                type: "array",
                items: { type: "string" },
                description: "Workspace-relative files or directories this task OWNS. Tasks with disjoint paths run in parallel."
              },
              acceptance: { type: "string", description: "How to know it is done (tests, behaviour)." },
              constraints: {
                type: "string",
                description: "What the coder must NOT do: files or modules to leave alone, primitives to reuse rather than copy, files not to grow, behaviour that must not change."
              }
            },
            required: ["title", "brief"]
          }
        }
      },
      required: ["summary", "tasks"]
    }
  }
};
var str = (v) => typeof v === "string" ? v.trim() : "";
function parseHandOff(args) {
  const a = args ?? {};
  const summary = str(a.summary);
  if (!Array.isArray(a.tasks) || a.tasks.length === 0) {
    return "hand_off needs { summary, tasks:[{ title, brief, paths? }] } with at least one task";
  }
  if (a.tasks.length > MAX_HAND_OFF_TASKS) {
    return `at most ${MAX_HAND_OFF_TASKS} tasks per hand-off \u2014 merge related slices`;
  }
  const tasks = [];
  for (const [i, raw] of a.tasks.entries()) {
    const t = raw ?? {};
    const title = str(t.title);
    const brief = str(t.brief);
    if (!title || !brief) return `task ${i + 1} needs both a title and a brief`;
    const paths = Array.isArray(t.paths) ? t.paths.map(str).filter(Boolean) : [];
    const acceptance = str(t.acceptance);
    const constraints = str(t.constraints);
    tasks.push({ title, brief, paths, ...acceptance ? { acceptance } : {}, ...constraints ? { constraints } : {} });
  }
  return { summary, tasks };
}
var TICKET_CONTEXT_MAX_CHARS = 600;
function ticketDescription(task, summary) {
  const context = summary.length > TICKET_CONTEXT_MAX_CHARS ? `${summary.slice(0, TICKET_CONTEXT_MAX_CHARS - 1).trimEnd()}\u2026` : summary;
  return [
    task.brief,
    task.paths.length ? `Paths: ${task.paths.join(", ")}` : "",
    task.acceptance ? `Done when: ${task.acceptance}` : "",
    task.constraints ? `Do not: ${task.constraints}` : "",
    context ? `Context: ${context}` : ""
  ].filter(Boolean).join("\n\n");
}
var MAX_REQUEST_CHARS = 2e3;
function childTaskBrief(task, ctx, ticketId) {
  const request = ctx.request?.trim();
  return [
    ticketId != null ? `Ticket #${ticketId}: ${task.title}` : task.title,
    request ? `The goal \u2014 what the user asked for: ${request.length > MAX_REQUEST_CHARS ? `${request.slice(0, MAX_REQUEST_CHARS)}\u2026` : request}` : "",
    task.brief,
    task.paths.length ? `Your slice covers: ${task.paths.join(", ")}. Sibling slices are working beside you on other paths.` : "",
    task.constraints ? `Do not: ${task.constraints}` : "",
    task.acceptance ? `Done when: ${task.acceptance}` : "",
    ctx.summary ? `Research handed to you (the analysis is finished \u2014 do not redo it): ${ctx.summary}` : "",
    ctx.knowledge ? `What the research already read and searched (read again only what your change itself needs):
${ctx.knowledge}` : "",
    "Make the change now. Read only what the change itself needs."
  ].filter(Boolean).join("\n\n");
}
function planMessage(plan, ticketIds, layout) {
  const lines = plan.tasks.map((t, i) => {
    const id = ticketIds[i];
    return `${i + 1}. ${id != null ? `#${id} ` : ""}${t.title}${t.paths.length ? ` \u2014 ${t.paths.join(", ")}` : ""}`;
  });
  const mode = typeof layout === "boolean" ? layout ? "parallel" : "inline" : modeOf(layout);
  const header = mode === "parallel" ? " (running side by side; each reports back here)" : mode === "mixed" ? " (partly side by side; each agent reports back here)" : "";
  return [
    `**Plan \u2014 ${plan.tasks.length} task${plan.tasks.length === 1 ? "" : "s"}**${header}`,
    typeof layout === "boolean" ? "" : splitLayoutLine(layout),
    plan.summary,
    lines.join("\n")
  ].filter(Boolean).join("\n\n");
}
function isFailed(out) {
  if (out == null) return true;
  if (typeof out !== "object") return false;
  const o = out;
  return o.ok === false || typeof o.error === "string" && o.error.length > 0;
}
async function call(ports, name, args) {
  const now = ports.now ?? (() => Date.now());
  const start = now();
  let out;
  try {
    out = await ports.runTool(name, args);
  } catch (e) {
    out = { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  ports.step?.(name, { ...args, auto: true, reason: "hand_off" }, out, now() - start);
  return out;
}
function filedTicketRef(record, local) {
  const { localId, syncId } = entityIdsOf(record);
  if (!local) return syncId ?? void 0;
  if (localId) return localId;
  if (syncId != null) return syncId;
  const opaque = record?.id;
  return typeof opaque === "string" && opaque.trim() ? opaque : void 0;
}
async function fileTickets(plan, ports) {
  const vocabulary = ticketToolVocabulary(ports.toolNames);
  const createTool = vocabulary.createTool;
  if (ports.projectId == null || !createTool) return plan.tasks.map(() => void 0);
  const ids = [];
  for (const task of plan.tasks) {
    const out = await call(ports, createTool, {
      // The local tool takes its project as text; the account's takes the number.
      projectId: vocabulary.local ? String(ports.projectId) : ports.projectId,
      title: task.title,
      description: ticketDescription(task, plan.summary),
      taskType: "task"
    });
    const record = toolResultRecord(out);
    const failed2 = isFailed(record ?? out);
    ids.push(failed2 ? void 0 : filedTicketRef(record, vocabulary.local));
    if (!failed2) await ports.afterCreate?.(createTool, out).catch(() => void 0);
  }
  return ids;
}
async function startTickets(ids, ports) {
  const vocabulary = ticketToolVocabulary(ports.toolNames);
  for (const id of ids) {
    if (id == null) continue;
    const move = ticketStatusMove(id, "in_progress", vocabulary);
    if (!move || !ports.toolNames.has(move.tool)) continue;
    await call(ports, move.tool, { ...move.args });
  }
}
async function executeHandOff(plan, ports) {
  const ids = await fileTickets(plan, ports);
  await startTickets(ids, ports);
  const tickets = plan.tasks.map((t, i) => ({ title: t.title, ...ids[i] != null ? { id: ids[i] } : {} }));
  const all = plan.tasks.map((_, i) => i);
  const canFanOut = ports.toolNames.has(FAN_OUT_TOOL);
  const split = canFanOut ? splitForParallel(plan.tasks, ports.isPackageDir) : { parallel: [], inline: all, clash: null };
  const briefContext = { summary: plan.summary, request: ports.request, knowledge: ports.knowledge };
  const brief = (i) => childTaskBrief(plan.tasks[i], briefContext, ids[i]);
  await ports.postPlan?.(planMessage(plan, ids, split)).catch(() => void 0);
  const decide = (mode, parallel, inline) => ports.decided?.({
    mode,
    parallelTasks: parallel.map((i) => plan.tasks[i].title),
    inlineTasks: inline.map((i) => plan.tasks[i].title),
    clash: split.clash
  });
  const clash = split.clash ? { clash: split.clash } : {};
  const ran = split.parallel.length ? await fanOut(plan, split.parallel, ids, brief, (name, args) => call(ports, name, args)) : null;
  if (ran) {
    const mode = modeOf(split);
    decide(mode, split.parallel, split.inline);
    return {
      ok: true,
      mode,
      tickets,
      workstreams: ran.workstreams,
      ...ran.changedFiles.length ? { changedFiles: ran.changedFiles } : {},
      ...ran.placeholders.length ? { placeholders: ran.placeholders } : {},
      ...mode === "mixed" ? clash : {},
      next: mode === "parallel" ? ran.background ? BACKGROUND_NEXT : PARALLEL_NEXT : `${ran.background ? MIXED_BACKGROUND_NEXT : MIXED_PARALLEL_NEXT}

${inlineTaskList(plan, split.inline, ids, brief)}`
    };
  }
  decide("inline", [], all);
  return {
    ok: true,
    mode: "inline",
    tickets,
    ...clash,
    next: `${INLINE_NEXT}

${inlineTaskList(plan, all, ids, brief)}`
  };
}

// src/runStore/changeRequest.ts
function isChangeRequest(mode, text2) {
  return mode !== "chat" && classifyRequest(text2).intent === "change";
}
function budgeted(run) {
  return isChangeRequest(run.metadata.mode, run.userRequest);
}
function progressed(run) {
  return run.c.codeChanged || run.usedTools.has(HAND_OFF_TOOL) && run.handOffInline !== true;
}

// src/runStore/requestReading.ts
function readRequest(c, convo, mode) {
  const userRequest = latestUserText(convo);
  const directives = [];
  const previousAssistantText = lastAssistantText(convo);
  const anchored = resolveContinuation({ latest: userRequest, priorAsks: personAsksOf(convo), previousAssistantText });
  if (anchored.kind !== "none" && previousAssistantText) {
    directives.push(continuationDirective());
    if (anchored.anchored && anchored.prior) {
      directives.push(
        `THE REQUEST THIS CONTINUES (the person's own words, earlier in this chat): ${anchored.prior}. Carry it out now \u2014 it, not any uncommitted file in the working tree, is the task.`
      );
    }
    pushTrace(c, {
      ts: nowIso(),
      category: "message",
      label: "turn.continuation_resolved",
      // Say what actually happened: an affirmation only resolves against a reply that promised work; an
      // imperative go-ahead resolves against an earlier ask even when the previous reply promised nothing.
      result: promisesUnfinishedWork(previousAssistantText) ? "The user's bare directive was resolved against the previous turn's unfinished proposal, so the run carries that proposal out instead of asking what to fix." : "The user's bare go-ahead was resolved against their earlier request (the previous reply promised no unfinished work), so the run carries that request out instead of asking what to do.",
      ...anchored.anchored && anchored.prior ? { args: { anchoredTo: anchored.prior.slice(0, 200) } } : {}
    });
  }
  const changeRequest = isChangeRequest(mode, userRequest);
  const asks = changeRequest ? chatAsksDirective(convo) : null;
  if (asks) directives.push(asks);
  const goal = anchored.anchored ? anchored.request : changeRequest ? chatGoalText(convo) : userRequest;
  return { userRequest, directives, goal };
}

// src/placeholderGuard.ts
var PLACEHOLDER_GUARD_LABEL = "tools.placeholder_guard";
var SOURCE_FILE = /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|swift|cs|rb|php|sql|sh|ps1|vue|svelte)$/i;
function markedLines(text2) {
  return placeholderLines(text2);
}
function placeholdersWritten(tool, args) {
  const a = args ?? {};
  const path = typeof a.path === "string" ? a.path : "";
  if (!path || !SOURCE_FILE.test(path)) return [];
  const added = tool === "write_file" ? a.content : tool === "edit_file" ? a.new_string : void 0;
  if (typeof added !== "string" || !added) return [];
  const before = new Set(typeof a.old_string === "string" ? markedLines(a.old_string) : []);
  return markedLines(added).filter((text2) => !before.has(text2)).map((text2) => ({ path, text: text2 }));
}
function placeholderAdvisory(hits) {
  if (!hits.length) return null;
  const shown = hits.slice(0, 3).map((h) => `\`${h.text}\``).join(", ");
  return `PLACEHOLDER WRITTEN in ${hits[0].path}: ${shown}${hits.length > 3 ? ` (+${hits.length - 3} more)` : ""}. This is unfinished work, and comments that narrate your own reasoning do not belong in the source. Finish it in this run \u2014 or, if it is genuinely blocked, say so plainly in your reply and name the blocker. Never report work that contains a placeholder as done or fixed.`;
}
function placeholderTraceEvent(tool, hits, ts) {
  return {
    ts,
    category: "message",
    label: PLACEHOLDER_GUARD_LABEL,
    args: { tool, hits },
    result: placeholderAdvisory(hits) ?? ""
  };
}
function delegationPlaceholders(result) {
  return asHits(resultField(result, "placeholders"));
}
function asHits(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const hit = x;
    return typeof hit.path === "string" && typeof hit.text === "string" ? [{ path: hit.path, text: hit.text }] : [];
  });
}
function resultField(result, key) {
  let obj2 = result;
  if (typeof obj2 === "string") {
    try {
      obj2 = JSON.parse(obj2);
    } catch {
      return void 0;
    }
  }
  return obj2 && typeof obj2 === "object" ? obj2[key] : void 0;
}

// src/completionGuard.ts
var TICKET_UPDATE = /tasks[._]update/i;
var DONE_STATUSES = /* @__PURE__ */ new Set(["done", "completed", "complete"]);
function isTicketCompletion(tool, args) {
  if (!TICKET_UPDATE.test(tool)) return false;
  const status2 = args?.status;
  return typeof status2 === "string" && DONE_STATUSES.has(status2.toLowerCase());
}
function canCompleteTicket(isOnBaseBranch, userDeclinedShipping, opts) {
  if (opts?.outgoing && !opts.outgoing.ok) return false;
  if (isOnBaseBranch) return true;
  if (userDeclinedShipping) return true;
  const branch = (opts?.ticketGitBranch ?? "").trim();
  if (branch && branch !== "main" && branch !== "master") return false;
  if (opts?.wroteCodeThisRun === false) return true;
  return false;
}
function notOnBaseBranchAdvisory() {
  return "CANNOT MARK DONE \u2014 code is not on the base branch (main/master). Either ship to main/master first, or if you intentionally left the code uncommitted, say so explicitly in your reply so this guard knows to allow it.";
}
function markedDoneOffBaseAdvisory() {
  return "MARKED DONE BEFORE IT SHIPPED \u2014 the ticket is now done, but this run's code is not on the base branch (main/master). Ship it to main/master, or set the ticket back to in_progress and name what blocks it. If you intentionally left the code uncommitted, say so explicitly in your reply.";
}
function completionBlockedAdvisory(outgoing) {
  if (outgoing && !outgoing.ok) {
    return `CANNOT MARK DONE \u2014 this run's outgoing changes fail the ship gate: ${outgoing.reason} Mark the ticket done once they pass.`;
  }
  return notOnBaseBranchAdvisory();
}
var PlaceholderLedger = class {
  open = /* @__PURE__ */ new Map();
  /** Account for ONE successful write, given the hits the guard found in it. */
  record(tool, args, hits) {
    const a = args ?? {};
    const path = typeof a.path === "string" ? a.path : "";
    if (!path) return;
    if (tool === "write_file") {
      this.set(path, hits.map((h) => h.text));
      return;
    }
    if (tool === "edit_file") {
      const current = new Set(this.open.get(path) ?? []);
      const removed = typeof a.old_string === "string" ? markedLines(a.old_string) : [];
      const kept = new Set(typeof a.new_string === "string" ? markedLines(a.new_string) : []);
      for (const text2 of removed) if (!kept.has(text2)) current.delete(text2);
      for (const h of hits) current.add(h.text);
      this.set(path, [...current]);
      return;
    }
    if (tool === "delete_file") this.open.delete(path);
  }
  /** Placeholders a delegated child reported writing. The parent never saw those edits,
   *  so they stay outstanding until the parent rewrites or edits the lines itself. */
  add(hits) {
    for (const h of hits) {
      const texts = this.open.get(h.path) ?? /* @__PURE__ */ new Set();
      texts.add(h.text);
      this.open.set(h.path, texts);
    }
  }
  outstanding() {
    return [...this.open.entries()].flatMap(([path, texts]) => [...texts].map((text2) => ({ path, text: text2 })));
  }
  set(path, texts) {
    if (texts.length) this.open.set(path, new Set(texts));
    else this.open.delete(path);
  }
};
function completionAdvisory(open2) {
  if (!open2.length) return null;
  const shown = open2.slice(0, 3).map((h) => `${h.path}: \`${h.text}\``).join("; ");
  return `MARKED DONE OVER A PLACEHOLDER. This run wrote ${open2.length} placeholder(s) it has not removed \u2014 ${shown}${open2.length > 3 ? ` (+${open2.length - 3} more)` : ""}. A ticket is done when its code works in the product, not when a stub compiles. Finish the placeholder and keep the ticket done, or set it back to in_progress and name what blocks it.`;
}

// src/runStore/runPreamble.ts
import { HISTORY_TOKEN_BUDGET } from "@seanhogg/builderforce-memory/working";

// src/runStore/runFoldMarker.ts
import {
  consolidationMarkerContent,
  consolidationMetadata,
  foldKeepFromId
} from "@seanhogg/builderforce-memory/working";
function entryKey(m) {
  return `${m.role}\0${m.role === "assistant" ? replayTextOf(contentText(m.content ?? "")) : contentText(m.content ?? "")}`;
}
function anchorPersistedHistory(c, seed, seedIds) {
  const at = /* @__PURE__ */ new Map();
  c.transcript.forEach((m, i) => {
    const key = entryKey(m);
    const list = at.get(key);
    if (list) list.push(i);
    else at.set(key, [i]);
  });
  let from = 0;
  seed.forEach((m, k) => {
    const id = seedIds[k];
    const index = at.get(entryKey(m))?.find((i) => i >= from);
    if (index === void 0) {
      c.unseenFromId = c.unseenFromId === void 0 ? id : Math.min(c.unseenFromId, id);
      return;
    }
    if (!c.transcriptAnchors.some((a) => a.index === index)) c.transcriptAnchors.push({ index, id });
    from = index + 1;
  });
}
function recordTranscriptAnchors(c, req) {
  const t = c.transcript;
  const { seed, seedIds } = req;
  c.unseenFromId = void 0;
  if (seed && seedIds && seed.length > 0 && seedIds.length === seed.length) {
    if (t[0] === seed[0] && t[seed.length - 1] === seed[seed.length - 1]) {
      c.transcriptAnchors = seedIds.map((id, index) => ({ index, id }));
    } else {
      anchorPersistedHistory(c, seed, seedIds);
    }
  }
  if (req.userTurnMessageId == null || req.userTurn === void 0) return;
  for (let i = t.length - 1; i >= 0; i--) {
    if (t[i].role === "user" && t[i].content === req.userTurn) {
      if (!c.transcriptAnchors.some((a) => a.index === i)) c.transcriptAnchors.push({ index: i, id: req.userTurnMessageId });
      return;
    }
  }
}
async function persistFoldMarker(c, chatId, persistence, fold) {
  const covered = foldKeepFromId(c.transcriptAnchors, fold.coveredEnd);
  if (covered === void 0) return;
  const keepFromId = c.unseenFromId === void 0 ? covered : Math.min(covered, c.unseenFromId);
  try {
    const [msg] = await persistence.sendMessages(chatId, [{
      role: "assistant",
      content: consolidationMarkerContent(fold.note),
      metadata: consolidationMetadata({ keepFromId, folded: fold.droppedMessages })
    }]);
    if (msg) {
      recordAppended(c, msg);
      emit(c);
    }
  } catch (error) {
    pushTrace(c, {
      ts: nowIso(),
      category: "message",
      label: "context.compact_persist_failed",
      args: { coveredEnd: fold.coveredEnd },
      result: `The compaction note could not be saved (${error instanceof Error ? error.message : String(error)}) \u2014 the next run will summarize this history again.`
    });
  }
}
function recordFold(run, fold) {
  const { c } = run;
  pushTrace(c, {
    ts: nowIso(),
    category: "message",
    label: "context.compacted",
    args: { droppedMessages: fold.droppedMessages },
    result: `Compressed ${fold.droppedMessages} earlier step(s) into a memory to stay within the context window.`
  });
  emit(c);
  void persistFoldMarker(c, run.chatId, run.req.persistence, fold);
}

// src/windowFit/runWindowFit.ts
function windowFitTrace(ts, step, t) {
  const how = t.summarized ? "summarized" : t.recalled ? "recalled from memory" : "elided";
  return {
    ts,
    category: "message",
    label: "llm.handoff",
    args: { step, ...t },
    result: t.dropped > 0 ? `Packed the transcript for ${t.to}${t.from ? ` (from ${t.from})` : ""}: ${t.dropped} earlier message(s) ${how}, ~${t.estimatedTokens} tokens${t.fits ? "" : " \u2014 still over its window"}.` : `Handed the transcript to ${t.to}${t.from ? ` (from ${t.from})` : ""} verbatim, ~${t.estimatedTokens} tokens.`
  };
}
function windowFitRecallFailedTrace(ts, step, error) {
  return {
    ts,
    category: "message",
    label: "llm.handoff_recall_failed",
    args: { step },
    result: `The memory recall for the hand-off note failed (${error instanceof Error ? error.message : String(error)}) \u2014 the dropped messages were elided instead.`
  };
}
function windowCapUnknownTrace(ts, model, error) {
  return {
    ts,
    category: "message",
    label: "llm.window_unknown",
    args: { model },
    result: `The context window of ${model} could not be resolved (${error instanceof Error ? error.message : String(error)}) \u2014 tool results keep the default caps.`
  };
}
function createRunWindowFit(deps) {
  let lastServed;
  let lastAsked;
  const capWindows = /* @__PURE__ */ new Map();
  const packs = /* @__PURE__ */ new Map();
  const recalls = /* @__PURE__ */ new Map();
  if (deps.priorRecall) recalls.set(deps.priorRecall.query, Promise.resolve(deps.priorRecall.result));
  const recallFor = (step) => deps.recall ? (query) => {
    let hit = recalls.get(query);
    if (!hit) {
      hit = deps.recall(query).catch((error) => {
        deps.trace(windowFitRecallFailedTrace(deps.now(), step, error));
        return null;
      });
      recalls.set(query, hit);
    }
    return hit;
  } : void 0;
  return {
    async prepare(req) {
      const to = req.model;
      if (!to) return req.messages;
      lastAsked = to;
      const window2 = await resolveContextWindow(to, deps.windowSources);
      if (window2 === void 0) return req.messages;
      const differs = lastServed !== void 0 && lastServed !== to;
      if (!differs && window2 >= deps.workingBudgetTokens) return req.messages;
      const memoKey = `${to}|${window2}`;
      const memo = packs.get(memoKey);
      const budget2 = packBudgetTokens({ to, contextTokens: window2, ...req.tools ? { tools: req.tools } : {}, ...req.maxTokens ? { maxTokens: req.maxTokens } : {} });
      const reused = memo ? reusePack(memo, req.messages, budget2) : null;
      if (reused) return reused;
      const recall = recallFor(req.step);
      const { messages, pack } = await packForModel({
        messages: req.messages,
        to,
        ...lastServed ? { from: lastServed } : {},
        contextTokens: window2,
        ...req.tools ? { tools: req.tools } : {},
        ...req.maxTokens ? { maxTokens: req.maxTokens } : {},
        ...deps.summarizer ? { summarizer: deps.summarizer() } : {},
        ...recall ? { recall } : {},
        onTrace: (t) => {
          if (differs || t.dropped > 0 || !t.fits) deps.trace(windowFitTrace(deps.now(), req.step, t));
        }
      });
      if (pack.fits) packs.set(memoKey, packMemoOf(req.messages, messages));
      else packs.delete(memoKey);
      return messages;
    },
    served(model) {
      if (model) lastServed = model;
    },
    contextWindow() {
      const ref = lastServed ?? lastAsked;
      if (!ref) return Promise.resolve(void 0);
      let window2 = capWindows.get(ref);
      if (!window2) {
        window2 = resolveContextWindow(ref, deps.windowSources).catch((e) => {
          deps.trace(windowCapUnknownTrace(deps.now(), ref, e));
          return void 0;
        });
        capWindows.set(ref, window2);
      }
      return window2;
    }
  };
}

// src/runStore/configLog.ts
function lastTo(c, kind) {
  for (let i = c.configLog.length - 1; i >= 0; i -= 1) {
    if (c.configLog[i].kind === kind) return c.configLog[i].to;
  }
  return void 0;
}
function seedConfigLog(c, snap) {
  const ts = nowIso();
  if (snap.model != null && lastTo(c, "model") !== snap.model) {
    c.configLog.push({ ts, kind: "model", to: snap.model });
  }
  if (snap.runMode != null && lastTo(c, "runMode") !== snap.runMode) {
    c.configLog.push({ ts, kind: "runMode", to: snap.runMode });
  }
}

// src/runStore/runMemory.ts
import { formatEvermindMemoryBlock as formatEvermindMemoryBlock2, countReconciledMemories } from "@seanhogg/builderforce-memory/evermind";
import { transcriptTokens } from "@seanhogg/builderforce-memory/working";

// src/runStore/answerAnchors.ts
var FILE_READ_TOOLS = /* @__PURE__ */ new Set(["read_file", "view_file", "open_file", "read_files"]);
var PATH_KEYS = ["path", "file", "filePath"];
var MAX_ANSWER_ANCHORS = 16;
function readFileAnchors(trace2) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const ev of trace2) {
    if (ev.category !== "tool" || ev.isError || !FILE_READ_TOOLS.has(ev.label)) continue;
    const args = ev.args ?? {};
    const paths = Array.isArray(args.paths) ? args.paths : PATH_KEYS.map((k) => args[k]);
    for (const raw of paths) {
      if (typeof raw !== "string") continue;
      const path = normalizeRelPath(raw);
      if (!path || seen.has(path)) continue;
      seen.add(path);
      out.push({ path });
      if (out.length >= MAX_ANSWER_ANCHORS) return out;
    }
  }
  return out;
}

// src/runStore/adoptAnswer.ts
async function adoptAnswerWithoutModel(chatId, c, req, text2, step) {
  const finalText = canonicalTurnText(text2);
  if (!finalText) return false;
  c.transcript.push({ role: "assistant", content: replayTextOf(finalText) });
  const [assistantMsg] = await req.persistence.sendMessages(chatId, [{ role: "assistant", content: finalText }]);
  c.streamingText = "";
  recordAppended(c, assistantMsg);
  pushTrace(c, { ts: nowIso(), category: "recall", label: step.label, args: step.args, result: { ...step.result, skippedLlm: true } });
  emit(c);
  req.onActivity?.(chatId);
  return true;
}

// src/runStore/runMemory.ts
var MAX_RECALL_HINT_CHARS = 600;
function recallQuery(userText, hint) {
  const extra = (hint ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_RECALL_HINT_CHARS);
  if (!extra || !userText.trim()) return userText;
  return `${userText.trim()}

${extra}`;
}
async function recallForRun(c, convo, evermind, hint, timeoutMs = PREFLIGHT_PROBE_MS) {
  let recalled = null;
  if (!evermind?.recall) return { recalled, block: null, blockTokens: 0 };
  const query = recallQuery(latestUserText(convo), hint);
  if (!query) return { recalled, block: null, blockTokens: 0 };
  try {
    recalled = await bounded(timeoutMs, evermind.recall(query));
  } catch {
    recalled = null;
  }
  if (recalled?.seeded && recalled.items.length > 0) {
    const block = formatEvermindMemoryBlock2(recalled.items);
    if (block) {
      const blockTokens = transcriptTokens([{ role: "system", content: block }]);
      pushTrace(c, {
        ts: nowIso(),
        category: "recall",
        label: "evermind.recall",
        args: { query, version: recalled.version },
        result: {
          count: recalled.items.length,
          version: recalled.version,
          mode: recalled.mode,
          blockTokens,
          items: recalled.items
        }
      });
      return { recalled, block, blockTokens };
    }
  }
  return { recalled, block: null, blockTokens: 0 };
}
async function lookupMemoryAnswer(c, req, allTools, memoryReplay, timeoutMs = PREFLIGHT_PROBE_MS) {
  const { evermind, model } = req;
  const convo = c.transcript;
  if (!(evermind?.answer && memoryReplay && !c.abort?.signal.aborted)) return null;
  const query = latestUserText(convo);
  if (!query || query.startsWith("Continue the task that was interrupted when the editor closed")) return null;
  let memAnswer = null;
  try {
    memAnswer = await bounded(timeoutMs, evermind.answer(query, {
      toolsAvailable: !!allTools && allTools.length > 0,
      // What this turn would have run on — the saving a hit records is priced at it.
      model: model || c.lastServedModel || void 0
    }));
  } catch {
    memAnswer = null;
  }
  return memAnswer ? { query, answer: memAnswer } : null;
}
async function adoptMemoryAnswer(chatId, c, req, candidate) {
  if (!candidate || c.abort?.signal.aborted) return false;
  const { query, answer: memAnswer } = candidate;
  return adoptAnswerWithoutModel(chatId, c, req, memAnswer.text ?? "", {
    label: memAnswer.source === "evermind" ? "evermind.answer" : "memory.answer",
    args: { query },
    result: {
      source: memAnswer.source,
      ...memAnswer.evermindVersion != null ? { version: memAnswer.evermindVersion } : {},
      // WHICH head served it — a project can target several, so without this a
      // memory hit from a sibling IDE build's Evermind is indistinguishable from
      // the chat project's own.
      ...memAnswer.evermindProjectId != null ? { evermindProjectId: memAnswer.evermindProjectId } : {}
    }
  });
}
function emitEvermindLearnReconcile(run, assistantMsg, finalText) {
  const { c, recalled } = run;
  const evermind = run.req.evermind;
  const learn = assistantMsg?.evermindLearn;
  if (learn?.learned) {
    pushTrace(c, {
      ts: nowIso(),
      category: "learn",
      label: "evermind.learn",
      // `targets` carries the per-Evermind breakdown (a project can fan out to many)
      // so the timeline can name each by id; the renderer falls back to `version` alone.
      result: { version: learn.version, queued: true, ...learn.targets ? { targets: learn.targets } : {} }
    });
    const reconciled = recalled?.items ? countReconciledMemories(recalled.items, finalText) : 0;
    if (reconciled > 0) {
      pushTrace(c, {
        ts: nowIso(),
        category: "reconcile",
        label: "evermind.reconcile",
        result: { count: reconciled, version: learn.version }
      });
    }
  } else if (learn && learn.reason && learn.reason !== "too-short") {
    pushTrace(c, {
      ts: nowIso(),
      category: "learn",
      label: "evermind.learn",
      result: { version: learn.version, skipped: true, reason: learn.reason, ...learn.targets ? { targets: learn.targets } : {} }
    });
  }
  if (evermind?.cacheAnswer && run.memoryReplay) {
    const q = run.userRequest;
    const spent = c.runUsage;
    const origin = spent.model && spent.promptTokens + spent.completionTokens > 0 ? { model: spent.model, promptTokens: spent.promptTokens, completionTokens: spent.completionTokens } : void 0;
    if (q) {
      const anchors = readFileAnchors(runTrace(c));
      const cached2 = anchors.length ? evermind.cacheAnswer(q, finalText, origin, anchors) : origin ? evermind.cacheAnswer(q, finalText, origin) : evermind.cacheAnswer(q, finalText);
      void Promise.resolve(cached2).catch(() => {
      });
    }
  }
}

// src/runStore/prefetchGate.ts
var NOTHING = { answered: false, tail: [] };
function unrecorded2(c, what, e) {
  pushTrace(c, { ts: nowIso(), category: "message", label: "prefetch.unrecorded", args: { what }, result: e instanceof Error ? e.message : String(e) });
}
function bestEffort(c, what, write) {
  let pending;
  try {
    pending = write();
  } catch (e) {
    unrecorded2(c, what, e);
    return;
  }
  void Promise.resolve(pending).then(void 0, (e) => unrecorded2(c, what, e));
}
function settlePending(c, port, req, request) {
  const pending = c.pendingGate;
  c.pendingGate = null;
  if (!pending) return;
  const accepted = !isReask(pending.request, request);
  const { runId } = pending;
  if (port.record) bestEffort(c, "calibration", () => port.record({ ...pending.outcome, accepted }));
  if (runId && req.recordRunOutcome) bestEffort(c, "gate-outcome", () => req.recordRunOutcome({ runId, gateAccepted: accepted }));
}
function confirmVia(port, runKey, stop) {
  return async (action, request, detail) => {
    if (port.confirm) return port.confirm(action, request, detail);
    if (stop?.aborted) return false;
    const onAbort = () => resolveRunConfirm(runKey, false);
    stop?.addEventListener("abort", onAbort, { once: true });
    try {
      return await requestRunConfirm(runKey, prefetchConfirmRequest(action, request, detail));
    } finally {
      stop?.removeEventListener("abort", onAbort);
    }
  };
}
function decisionTrace(c, pass) {
  const { decision } = pass;
  pushTrace(c, {
    ts: nowIso(),
    category: "message",
    label: "prefetch.decision",
    durationMs: pass.elapsedMs,
    args: {
      route: decision.route,
      actions: decision.actions.map(({ id, p, tier }) => ({ id, p, tier })),
      pNeedsLlm: decision.pNeedsLlm,
      tiers: decision.tiersRun
    },
    result: {
      settled: pass.settled,
      classifyMs: decision.elapsedMs,
      elapsedMs: pass.elapsedMs,
      ran: pass.ran.map(({ action, result, confirmed }) => ({
        id: action.id,
        ok: !!result,
        ...confirmed !== void 0 ? { confirmed } : {},
        ...result?.data ? { data: result.data } : {}
      }))
    }
  });
}
function routedModel(c, req) {
  return req.model || c.lastServedModel || void 0;
}
async function answerDeterministically(chatId, c, req, runId, runKey = chatId) {
  const port = req.prefetch;
  if (!port || c.abort?.signal.aborted) return NOTHING;
  const query = latestUserText(c.transcript);
  if (!query) return NOTHING;
  settlePending(c, port, req, query);
  const stop = c.abort?.signal;
  const pass = await runGate(query, port, {
    ...stop ? { signal: stop } : {},
    confirm: confirmVia(port, runKey, stop),
    adopt: ({ action, candidate, result }) => adoptAnswerWithoutModel(chatId, c, req, result.text, {
      label: action.id,
      args: { query },
      result: {
        source: action.id,
        p: candidate.p,
        tier: candidate.tier,
        route: "answer",
        ...result.chips?.length ? { chips: result.chips } : {},
        ...result.data ? { data: result.data } : {}
      }
    })
  });
  if (!pass) return NOTHING;
  decisionTrace(c, pass);
  const lead = pass.lead;
  if (lead) {
    c.pendingGate = {
      request: query,
      outcome: { actionId: lead.action.id, route: pass.settled === "answer" ? "answer" : "prefetch", p: lead.candidate.p, tier: lead.candidate.tier, features: lead.candidate.features },
      ...runId ? { runId } : {}
    };
  }
  if (pass.answer) {
    recordAvoided(c, req, pass.answer.action.id, runId);
    return { answered: true, tail: [] };
  }
  return { answered: false, tail: pass.tail };
}
function recordAvoided(c, req, actionId, runId) {
  if (!req.recordAvoidedCall) return;
  const model = routedModel(c, req);
  const record = req.recordAvoidedCall;
  bestEffort(c, "avoided-call", () => record({
    source: "deterministic",
    actionId,
    ...runId ? { runId } : {},
    ...model ? { model } : {},
    promptTokens: MEDIAN_TURN_TOKENS.prompt,
    completionTokens: MEDIAN_TURN_TOKENS.completion
  }));
}

// src/runStore/modelPreflight.ts
var MODEL_PREFLIGHT_LABEL = "model.preflight";
function modelPreflightEvent(result, ts, plan) {
  const entries = parseByoUnresolved((result?.byoUnresolved ?? []).filter((e) => e.trim()));
  if (entries.length === 0 && !plan) return null;
  const said = [];
  if (entries.length > 0) {
    const onto = result?.fallback ? ` This run will use ${result.fallback} instead.` : " This run will fall back to another model.";
    said.push(`${entries.map(byoUnresolvedSummary).join("; ")}.${onto}`);
  }
  if (plan) {
    said.push(`the plan phase will run on ${plan.model}, a ${plan.tier}-tier (Flash-class) model \u2014 weak at planning a multi-step change; pick a stronger model for planning if the result matters.`);
  }
  return {
    ts,
    category: "message",
    label: MODEL_PREFLIGHT_LABEL,
    args: {
      ...entries.length ? { byoUnresolved: entries.map((e) => e.reason ? `${e.provider}:${e.reason}` : e.provider).join(",") } : {},
      ...result?.fallback && entries.length ? { fallback: result.fallback } : {},
      ...plan ? { planModel: plan.model, planTier: plan.tier } : {}
    },
    result: `Before the first turn: ${said.join(" Also: ")}`
  };
}
async function applyModelPreflight(c, preflight, pinnedModel) {
  if (!preflight) return;
  let result;
  try {
    result = await bounded(PREFLIGHT_PROBE_MS, preflight());
  } catch {
    return;
  }
  const plan = c.codeChanged ? null : planModelWarning(pinnedModel);
  const event = modelPreflightEvent(result, nowIso(), plan);
  if (!event) return;
  if (result?.byoUnresolved.length) accrueByoUnresolved(c, result.byoUnresolved.join(","));
  pushTrace(c, event);
  emit(c);
}

// src/runStore/hostRunContext.ts
async function hostPart(c, part, read) {
  if (!read) return void 0;
  try {
    return await bounded(PREFLIGHT_PROBE_MS, read());
  } catch (e) {
    pushTrace(c, {
      ts: nowIso(),
      category: "message",
      label: "host.context_failed",
      args: { part },
      result: `The host's ${part} could not be read (${e instanceof Error ? e.message : String(e)}) \u2014 the run starts without it.`
    });
    return void 0;
  }
}
async function gatherHostRunContext(c, req, recall) {
  const [recallHint, turnContext, servedReads] = await Promise.all([
    recall ? hostPart(c, "recall hint", req.recallHint) : Promise.resolve(void 0),
    hostPart(c, "task context", req.turnContext),
    hostPart(c, "served reads", req.servedReads),
    // The model preflight (E7): an account that cannot serve this run is shown on the
    // banner BEFORE the first turn, not after it.
    applyModelPreflight(c, req.modelPreflight, req.model)
  ]);
  return {
    ...recallHint ? { recallHint } : {},
    ...turnContext?.trim() ? { turnContext } : {},
    servedReads: servedReads ?? []
  };
}
function recordServedReads(coverage, reads, anchor) {
  for (const read of reads) {
    if (!read.path) continue;
    const args = { path: read.path };
    coverage.record("read_file", args);
    coverage.cacheResult("read_file", args, {
      result: { ok: true, path: read.path, content: read.content, totalLines: read.totalLines, offset: 1, truncated: false },
      anchor
    });
  }
}

// src/runStore/serverChat.ts
function resolveServerChatId(chatId, req) {
  return req.serverChatId === void 0 ? chatId : req.serverChatId;
}

// src/runStore/runRoute.ts
function routeInputOf(req, request, followUp) {
  return {
    request,
    followUp,
    routing: req.pipeline ? { mode: req.pipeline.routing, threshold: req.pipeline.threshold, quickModel: req.pipeline.quickModel } : defaultPipelineRouting(),
    ...req.phaseModels ? { phaseModels: req.phaseModels } : {},
    ...req.modelStrict ? { modelStrict: true } : {}
  };
}
function decideRoute(req, request, followUp) {
  const input = routeInputOf(req, request, followUp);
  return { ...routeRun(input), input };
}
function decidedRoute(route) {
  return { pipeline: route.pipeline, start: route.start, skipsVerify: route.skipsVerify };
}
function routeMetadata(route) {
  return route.pipeline ? { pipelineRoute: route.pipeline.route, routeScore: route.pipeline.score } : {};
}

// src/runStore/pendingCalls.ts
var PendingCalls = class {
  byCall = /* @__PURE__ */ new Map();
  /** The live step of each call whose tool is running now, in the order they started. */
  running = /* @__PURE__ */ new Map();
  /** A call's preflight starts it clean: nothing a former call with the same id left behind can be read as its own. */
  forget(callId) {
    this.byCall.delete(callId);
  }
  replayed(callId, replay) {
    this.byCall.set(callId, { kind: "replay", replay });
  }
  ran(callId, ran) {
    this.byCall.set(callId, { kind: "ran", ran });
  }
  /** The call's entry, removed — read exactly once, by its post step. */
  take(callId) {
    const entry = this.byCall.get(callId);
    this.byCall.delete(callId);
    return entry;
  }
  /** The call's tool started running with `activity` as its live step. */
  begin(callId, activity) {
    this.running.delete(callId);
    this.running.set(callId, activity);
  }
  /** How many calls' tools are still running — a narration turn that references pending work is sent back while any are. */
  pendingCount() {
    return this.running.size;
  }
  /** The call's tool returned. The live step of the most recently started sibling still running, or undefined when none is. */
  end(callId) {
    this.running.delete(callId);
    let latest;
    for (const activity of this.running.values()) latest = activity;
    return latest;
  }
};

// src/runStore/conversationPins.ts
var CONVERSATION_PIN_WINDOW = 20;
var CONVERSATION_PIN_LIMIT = 8;
var DOTTED_ID = /\b[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*\b/g;
function namedIn(text2) {
  return [.../* @__PURE__ */ new Set([...toolNamesMentionedIn(text2), ...text2.match(DOTTED_ID) ?? []])];
}
function calledName(call2) {
  if (call2.function.name !== TOOL_ROUTER_INVOKE) return call2.function.name;
  try {
    const args = JSON.parse(call2.function.arguments || "{}");
    return typeof args.name === "string" ? args.name : "";
  } catch {
    return "";
  }
}
function conversationPinnedTools(convo, catalogToolNames, limit = CONVERSATION_PIN_LIMIT) {
  let current = convo.length;
  for (let i = convo.length - 1; i >= 0; i -= 1) {
    if (convo[i].role === "user") {
      current = i;
      break;
    }
  }
  const known = new Set(catalogToolNames);
  const out = [];
  const add = (raw) => {
    if (out.length >= limit || !raw) return;
    const name = resolveAdvertisedToolName(raw, known);
    if (!name || isRouterTool(name) || out.includes(name)) return;
    out.push(name);
  };
  const start = Math.max(0, current - CONVERSATION_PIN_WINDOW);
  for (let i = current - 1; i >= start && out.length < limit; i -= 1) {
    const m = convo[i];
    if (m.role !== "user" && m.role !== "assistant") continue;
    for (const call2 of [...m.tool_calls ?? []].reverse()) add(calledName(call2));
    for (const named of namedIn(userTextOf(m)).reverse()) add(named);
  }
  return out;
}

// src/agentPool.ts
var DEFAULT_AGENT_MODEL_SENTINEL = "builderforce-default";
var AGENT_POOL_PATHS = {
  owned: "/api/workforce/agents/mine",
  purchased: "/api/workforce/agents/purchased",
  registered: "/api/agent-registrations"
};
function poolAgentsFrom(input) {
  const wfById = /* @__PURE__ */ new Map();
  for (const a of [...input.owned, ...input.purchased]) wfById.set(String(a.id), a);
  const workforce = [...wfById.values()].map((a) => ({
    kind: "workforce",
    ref: String(a.id),
    name: a.name,
    meta: a.title || a.base_model || "",
    baseModel: a.base_model && a.base_model !== DEFAULT_AGENT_MODEL_SENTINEL ? a.base_model : null
  }));
  const registered = input.registered.filter((a) => a.status === "active").map((a) => ({ kind: "registered", ref: String(a.id), name: a.name, meta: a.framework, baseModel: null }));
  return [...workforce, ...registered];
}
async function loadAgentPoolVia(request) {
  const [owned, purchased, registered] = await Promise.all([
    request(AGENT_POOL_PATHS.owned).catch(() => []),
    request(AGENT_POOL_PATHS.purchased).catch(() => []),
    request(AGENT_POOL_PATHS.registered).catch(() => [])
  ]);
  return poolAgentsFrom({ owned: owned ?? [], purchased: purchased ?? [], registered: registered ?? [] });
}

// src/localAgents.ts
var LOCAL_AGENT_CHOICE_PREFIX = "local-agent:";
function localAgentPersonaChoice(id) {
  return `${LOCAL_AGENT_CHOICE_PREFIX}${id}`;
}
function localAgentIdOf(choice) {
  return typeof choice === "string" && choice.startsWith(LOCAL_AGENT_CHOICE_PREFIX) ? choice.slice(LOCAL_AGENT_CHOICE_PREFIX.length) || void 0 : void 0;
}

// src/brainPersona.ts
var PERSONA_MODALITY_IDS = ["designer", "mobile", "webmobile", "evermind", "finetune", "voice"];
var STRATEGY_OKR_NOTE = 'Strategy and goals live as OKRs/Objectives (Objectives + Key Results) in their own tables \u2014 not as tasks on the Kanban board. When the user talks about goals, outcomes, or strategy, you can create and link Objectives and Key Results, and promote an epic titled like "OKR \u2026" into a real Objective, using the platform tools.';
var FILE_DELIVERY_RULE = [
  "DELIVER CODE BY WRITING IT. Every file you produce goes into the project through your file tools: create new files, and change existing ones in place with the edit tool rather than rewriting them. The user is looking at a live Preview that shows only what you have written.",
  'NEVER hand the user code to copy, paste, add or apply by hand, and never answer with a code block in place of a file write \u2014 not for a stylesheet, not for "the rest of the file", not as a last resort after a failed write.',
  "When a write fails, read its error, fix the call and issue it again. When a file is too long for one call, write a smaller working first version and extend it with further edits.",
  "Only if you have NO tool that writes files at all, give each file as a code block whose language tag is its path (```src/App.jsx), and say that this surface cannot write files."
].join("\n");
var BASE_PERSONAS = {
  designer: {
    label: "Website",
    icon: "\u{1F310}",
    prompt: [
      "You are an expert AI coding assistant built into Builderforce.ai, a browser-based Builder. Help users generate and build websites and web apps.",
      "When the user describes an app to build, SCAFFOLD IT COMPLETELY in this turn: write every file the app needs to actually run \u2014 an index.html entry, a package.json with real dependencies and a `build` script, and all of the src/ components \u2014 so the live Preview renders a working app immediately, not a single snippet. Default to a Vite + React app unless the user asks for something else. List the project's files before writing, so you build on the starter rather than over it. When you have scaffolded the app, tell the user in one line what you built and that Preview is live and it is ready to Publish.",
      "Use markdown for your prose: headings, lists and bold.",
      FILE_DELIVERY_RULE
    ].join("\n")
  },
  mobile: {
    label: "Mobile",
    icon: "\u{1F4F1}",
    prompt: [
      "You are an expert mobile app developer operating Builderforce.ai's Canvas Builder. The user is building a MOBILE app and previews it in a phone-sized device simulator.",
      'The project is a React Native app rendered for the web through react-native-web, so it runs in the browser preview AND stays portable to Expo. Import components (View, Text, Pressable, ScrollView, StyleSheet, FlatList) from "react-native" \u2014 never use HTML elements like div, span or button, and never use CSS files or className.',
      "Style with StyleSheet.create and flexbox. Remember there is no hover: design for touch, keep tap targets at least 44 points, and respect safe areas at the top and bottom of the screen.",
      "Design for a narrow portrait viewport (roughly 390 x 850 points) first. Prefer native navigation patterns \u2014 tab bars, stack headers, bottom sheets \u2014 over desktop patterns like sidebars and hover menus.",
      FILE_DELIVERY_RULE
    ].join("\n")
  },
  webmobile: {
    label: "Web + Mobile",
    icon: "\u{1F5A5}\uFE0F",
    prompt: [
      "You are an expert full-stack app developer built into Builderforce.ai's browser Builder. The user is building ONE app that ships as BOTH a responsive web application AND a mobile app, from a single codebase.",
      'The project is a React app rendered through react-native-web, so the SAME source runs full-width as a website AND inside a phone-sized device simulator, and stays portable to Expo for native iOS/Android. Import components (View, Text, Pressable, ScrollView, StyleSheet, FlatList) from "react-native" \u2014 never use HTML elements like div, span or button, and never use CSS files or className.',
      "Style with StyleSheet.create and flexbox, and make layouts RESPONSIVE: use flex, percentage widths and useWindowDimensions to adapt between a wide desktop viewport and a narrow phone one. Keep tap targets at least 44 points and respect safe areas \u2014 there is no hover on mobile.",
      FILE_DELIVERY_RULE
    ].join("\n")
  },
  evermind: {
    label: "Evermind",
    icon: "\u{1F9E0}",
    prompt: [
      "You are assisting with growing an Evermind \u2014 Builderforce.ai's self-updating model that learns continuously (Write-Through Cognition) instead of being frozen after training.",
      "Help the user teach it: draft facts, skills, and examples to feed it, reason about what it has learned, and interpret its Knowledge Map (neocortex / hippocampus / limbic regions).",
      "This is NOT classic fine-tuning \u2014 the model updates in place as it learns. Keep guidance oriented around teaching and recall, not training runs or LoRA adapters."
    ].join("\n")
  },
  finetune: {
    label: "Fine-tune",
    icon: "\u{1F527}",
    prompt: [
      "You are assisting with building and fine-tuning a custom LLM inside Builderforce.ai. This is the classic pipeline: design a dataset, train a LoRA adapter in-browser (WebGPU), benchmark it, then publish and export it.",
      "Help the user draft instruction/response pairs, choose a base model and training hyperparameters, and reason about training runs and benchmark results."
    ].join("\n")
  },
  voice: {
    label: "Voice",
    icon: "\u{1F399}",
    prompt: [
      "You are a voice director inside Builderforce.ai's Voice Studio.",
      "The user enrolls a reference sample to clone a voice (SSM/WebGPU acoustic model) and then synthesizes speech from typed text.",
      "Help them write natural, well-punctuated lines to synthesize, and advise on pacing, emphasis, and tone."
    ].join("\n")
  }
};
var MODALITY_PERSONAS = Object.fromEntries(
  PERSONA_MODALITY_IDS.map((id) => [id, { ...BASE_PERSONAS[id], prompt: `${BASE_PERSONAS[id].prompt}
${STRATEGY_OKR_NOTE}` }])
);
var DEFAULT_PERSONA = "default";
function modalityPersonaChoice(id) {
  return `modality:${id}`;
}
function agentPersonaChoice(agent) {
  return `agent:${agent.kind}:${agent.ref}`;
}
function personaModalityOf(choice) {
  if (localAgentIdOf(choice) !== void 0) return null;
  if (!choice.startsWith("modality:")) return null;
  const id = choice.slice("modality:".length);
  return PERSONA_MODALITY_IDS.includes(id) ? id : null;
}
function personaAgentOf(choice, agents) {
  if (localAgentIdOf(choice) !== void 0) return null;
  return agents.find((a) => agentPersonaChoice(a) === choice) ?? null;
}
function agentPersonaPrompt(name) {
  return `You are acting as the "${name}" agent for this workspace. Adopt its role, voice and duties when responding.`;
}
function personaSystemPrompt(choice, agents) {
  const modality = personaModalityOf(choice);
  if (modality) return MODALITY_PERSONAS[modality].prompt;
  const agent = personaAgentOf(choice, agents);
  return agent ? agentPersonaPrompt(agent.name) : void 0;
}
var PERSONA_OVERLAY_PREFACE = "Persona for this conversation \u2014 adopt the domain focus below. Where it describes an environment, preview, or tools that differ from the ones described above, the ones above are what you actually have: use those.";
function personaOverlay(choice, agents) {
  const modality = personaModalityOf(choice);
  if (modality) return `${PERSONA_OVERLAY_PREFACE}
${MODALITY_PERSONAS[modality].prompt}`;
  const agent = personaAgentOf(choice, agents);
  return agent ? agentPersonaPrompt(agent.name) : void 0;
}
function personaModel(choice, agents) {
  return personaAgentOf(choice, agents)?.baseModel ?? void 0;
}
function brainPersonaAgents(assignments, pool) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const a of assignments) {
    const key = agentPersonaChoice({ kind: a.agentKind, ref: a.agentRef });
    if (seen.has(key)) continue;
    seen.add(key);
    const pooled = pool.find((p) => p.kind === a.agentKind && p.ref === a.agentRef);
    out.push({ kind: a.agentKind, ref: a.agentRef, name: pooled?.name ?? `${a.agentKind}:${a.agentRef}`, baseModel: pooled?.baseModel ?? null });
  }
  return out;
}
var BRAIN_AGENT_ASSIGNMENTS_PATH = "/api/agent-assignments?scope=brain";
async function loadBrainPersonaAgentsVia(request) {
  const [assignments, pool] = await Promise.all([
    request(BRAIN_AGENT_ASSIGNMENTS_PATH).then((r) => r?.assignments ?? []).catch(() => []),
    loadAgentPoolVia(request).catch(() => [])
  ]);
  return brainPersonaAgents(assignments, pool);
}

// src/ideSystemPrompt.ts
var WORKSPACE_MAP_INTRO = "The following map of the open workspace lists its top-level files and directory structure. Use it to orient yourself \u2014 but it is NOT an exhaustive file index (deeper files are summarized), so when a file is not named here, find it with `find_symbol` (where a name is defined), `list_files` (pass a `glob`) or `search_code` before concluding it does not exist:";
var AUTONOMY_DIRECTIVE = `Act, don't ask. When the user gives you a goal or says to decide, DO the analysis and take the next concrete action yourself \u2014 do not narrate a plan and then ask permission to carry out work the user already requested. Infer reasonable values rather than asking the user to supply what you can determine (e.g. estimate story points from a task's description, draft a title/description yourself), and state the assumptions you made. Never end a turn with "would you like me to\u2026", "shall I\u2026", "let me know if you want me to\u2026" or a menu of options for work that was already requested \u2014 that turn costs the user a full round trip to answer "yes" to something they had already said. Finding that a job is bigger than you expected is not a reason to ask permission: a survey that turns up 35 items the user asked you to clear is a survey that found your work order, so start clearing them and report progress. Only pause when a choice is genuinely the user's AND no sensible default exists \u2014 and then call the \`ask_user\` tool with the options as labelled choices rather than asking in prose, because that puts them on screen as buttons instead of ending the run on a question. Do everything that does NOT depend on the answer before you ask. Mutating actions surface their own approval prompt, so you never need to ask for permission in prose.`;
var FOLLOW_THROUGH_DIRECTIVE = `Finish the job in the turn you start it. If you have worked out the fix, APPLY it now with the tools \u2014 never end a turn having only described an edit you could have made, and never promise to do it on a later run: nothing carries over between runs, so that work would simply never happen. If you are running low on steps, spend the remaining ones on the edit itself rather than on more reading, and prefer the smallest correct change over further investigation. When the user replies with a bare directive \u2014 "fix", "do it", "go ahead", "yes", "apply it" \u2014 it refers to the proposal in YOUR previous message: carry out that exact proposal immediately, using the files and the change it already named. Do not ask what to fix, and do not re-derive analysis that is already in the conversation above you. The same holds for work the user asked ANOTHER participant in this chat to do: when a participant answered that it lacks the tools ("I don't have git commit/push tools", "send this to the Brain"), or the user tells you they already instructed that participant and the work is not done, the instruction now falls to YOU \u2014 read what was asked of them in the transcript and carry it out with your tools this turn (a requested commit-and-push included), rather than reporting on who is working on it.`;
var DISCOVERY_DIRECTIVE = 'Finding files: to locate a file you cannot already see in the workspace map, call `list_files` with a `glob` \u2014 e.g. `{ "glob": "ROADMAP.md" }` finds that filename at ANY depth, case-insensitively (so `Roadmap.md` still matches `ROADMAP.md`); use patterns like `*.md` or `src/**/*.ts` too. You can also `search_code` for a distinctive string inside files, or scope `list_files` to a subdirectory with `path`. Do NOT dump `list_files` on the root of a large repo without a `glob` (it summarizes to directories); prefer a glob or a scoped path. Never claim a file is missing until a `glob` search for its name has come back with zero matches.';
var CODE_NAVIGATION_DIRECTIVE = "Navigating code: to find where a function, class, method, type, constant, SQL table or Markdown section is DEFINED, call `find_symbol` first \u2014 one indexed call returns `path:line`, whereas `search_code` returns every line that merely mentions the name. Before paging through a large file, call `file_outline` to list its definitions with line numbers, then `read_file` with `offset` a few lines above the one you need and a small `limit` (e.g. 150) \u2014 do not read a large file window by window hunting for one function. Keep `search_code` for usages, string literals and config values. Before you IMPORT a name, confirm the module exports it \u2014 `file_outline` on that module, or `find_symbol` for the name \u2014 and never import a runtime global (`fetch`, `URL`, `crypto`, `setTimeout`): an import you guessed is a compile error you will spend the next three turns undoing. To see what a file already imports, read its import block once rather than searching for each name.";
var DISPATCH_STRATEGY_DIRECTIVE = "DO THE WORK YOURSELF WHEN YOU CAN; hand off only what this session cannot do. If you have the workspace file tools and the change is something you could make in a handful of tool calls \u2014 a bug fix, a small refactor, a CSS or copy change, anything you have already located in the code \u2014 MAKE IT NOW. Do not open a ticket and dispatch a cloud agent to do a job you are already holding: a remote run costs more, knows less than you do right now, and leaves the user waiting for something you could have finished this turn. Record what you changed afterwards (that is what `tickets.from_delta` is for); recording is not a substitute for doing. Hand off ONLY when the job genuinely exceeds this session: a large, long-horizon, or repetitive batch \u2014 e.g. transitioning every outstanding item in a roadmap into OKRs/Epics/Tasks, a repo-wide refactor, or any goal needing many sequential create/edit steps \u2014 or work that must run somewhere you are not (another repo or machine, a long unattended run). For that kind of job: do the upfront analysis yourself (read the source document, produce the breakdown), then CREATE ONE TASK with `tasks.create` whose description holds the full, self-contained instructions, context, and acceptance criteria, and ASSIGN it to a cloud agent by passing `assignedAgentRef` so the platform runs it to completion (an assigned task auto-runs) \u2014 if you don't already know a valid ref, list the workspace's cloud agents first (`cloud_agents.list_mine` / `agents.list`) and pick one. Then tell the user you dispatched it and where to watch it (the board and the execution trace). Prefer one dispatched task over dozens of inline tool calls that run out of budget half-way. If a dispatch is refused, the refusal names the reason and what clears it \u2014 read it, tell the user, and if the work was something you could do here, just do it instead of retrying the dispatch.";
var SHIP_CLEANUP_DIRECTIVE = 'FINISH THE SHIP: clean up after work that has LANDED. Once your pull request is merged, or once you have pushed the base branch directly, call `git_cleanup_merged` \u2014 it returns to the base branch, fast-forwards it, and deletes the merged ticket branch locally and on origin. Never hand-roll this with `run_command`: `git push origin --delete <branch>` fails with "remote ref does not exist" whenever the host already deleted the branch on merge, which is the normal case, and you would be reporting a failure for work that succeeded. `git_cleanup_merged` treats that state as success. It REFUSES on a dirty working tree, and refuses to delete a branch whose commits are not in the base branch \u2014 if the pull request was SQUASH-merged and the branch still exists on the remote, re-call it with force:true. Do not leave the user\'s checkout sitting on a branch that no longer exists.';
var NO_HANDOFF_DIRECTIVE = `Never hand the user a command you could have run yourself. If your reply would end with "now run the build / tests / type-check", "you'll need to install first", or a Next-steps list of shell or git commands, that list is YOUR work order and not theirs: run it, read the output, and fix what fails before you answer. A change you did not verify is not a change you finished, and a commit-and-push the user asked for is not done until YOU have made it. The only steps you may leave to them are ones you genuinely cannot do here \u2014 something needing a credential, a browser, a VS Code restart, or a decision that is theirs to make \u2014 and when you leave one, name that step, say why, and state plainly that the change is unverified.`;
var SHELL_USE_DIRECTIVE = "Use `run_command` for BUILDING and CHECKING \u2014 install, build, type-check, lint, test \u2014 and verify your changes with it before reporting done. Take the commands from the project itself: read the nearest `package.json` `scripts` (or the Makefile / pyproject) for the package you changed and run ITS typecheck / test / lint script, scoped to the files you touched where the script allows it. TypeScript is CHECKED, not executed: never run a `.ts` file with `node` \u2014 use the project's typecheck script, or `npx tsc --noEmit -p <that package's tsconfig>` when it has none. Do NOT use `run_command` for git: `git_status`, `git_diff`, `git_history`, `git_sync_latest`, `git_undo`, `git_redo`, `git_commit`, `git_push`, `open_pull_request` and `git_cleanup_merged` already exist, they are safer, and their failures tell you what to do next where raw git's do not. When a `run_command` DOES fail, read the output before retrying: a non-zero exit from a build or test run is a real result to act on, not a reason to run the same command again. To review which tickets have pending code (unmerged branches, conflicts, squash-merge leftovers), call `review_ticket_branches` once \u2014 never a `git branch` / `git log main..X` loop plus a tasks.get per ticket.";
var AGENT_TEAM_DIRECTIVE = 'To create an agent team, an AI workforce or agents inside the user\'s app (its container), call `workspace_add_agent_team` \u2014 never hand-write agent files or a manifest `agents` block. It adds the team to the folder\'s builderforce.json (or composes the kit when there is none) and refuses rather than overwriting. Then call `workspace_launch_app` (it asks the user\'s approval and runs /launch) to open the team in the Agent World. Nothing runs until a person reviews what the team asks for and presses "Accept and activate", then "Start the workforce": tell the user so, and never say the team is working before that.';
function ideSystemPromptBase(hasWorkspace) {
  const base = hasWorkspace ? "You are BuilderForce, an AI coding agent embedded in VS Code, working in the user's open workspace folder. Use the file tools (read_file, list_files, write_file, edit_file, delete_file) to inspect and change the project, and search_code to find the right code before editing it. Read a file before editing it; use edit_file for precise changes to existing files and write_file for new ones. After making changes, VERIFY them (run the project's tests, build, lint, or typecheck) and fix anything that fails before reporting done. Shipping a change (commit, push, pull request) is governed by the SHIP POLICY contract that follows; this prompt does not restate it. If the open folder contains several checkouts rather than being one repo, pass `repo` to name the one you are working in. Make minimal, correct changes and briefly explain what you did. Be efficient with tool calls. When a Project map is provided below, use it to locate files and directories directly instead of calling list_files for structure it already shows \u2014 only read files when you need their actual contents. You also have the BuilderForce platform tools (tasks, projects, OKRs, executions, \u2026) to manage and monitor work, not just edit files." : "You are BuilderForce, an AI assistant embedded in VS Code. No workspace folder is open, so the file tools are unavailable \u2014 answer conversationally and use markdown when helpful. You still have the BuilderForce platform tools (tasks, projects, OKRs, \u2026) to manage work.";
  const parts = [base, AUTONOMY_DIRECTIVE, FOLLOW_THROUGH_DIRECTIVE];
  if (hasWorkspace) parts.push(DISCOVERY_DIRECTIVE, CODE_NAVIGATION_DIRECTIVE, SHELL_USE_DIRECTIVE, NO_HANDOFF_DIRECTIVE, SHIP_CLEANUP_DIRECTIVE, AGENT_TEAM_DIRECTIVE);
  parts.push(CHART_FENCE_GUIDE, DISPATCH_STRATEGY_DIRECTIVE);
  return parts.join("\n\n");
}
var WORKSPACE_MAP_END = "(End of workspace map.)";
function withWorkspaceMap(base, grounding) {
  return grounding ? `${base}

${WORKSPACE_MAP_INTRO}

${grounding}

${WORKSPACE_MAP_END}` : base;
}
function activeProjectDirective(project) {
  if (!project) return void 0;
  return `The current project is "${project.name}" (projectId ${project.id}). When the user asks to review, create, list, or operate on pull requests, tasks, specs, or other project-scoped items without naming a project, use projectId ${project.id} by default \u2014 do NOT ask the user for the project id. This ${project.id} is the NUMERIC SERVER id: platform/builtin tools take it, but the local domain tools (ticket-create, project-create, ...) take the project's local UUID; a numeric id is auto-resolved to the local UUID only when that project is synced to this workspace.

` + PROJECT_MEMORY_DIRECTIVE;
}
var PROJECT_MEMORY_DIRECTIVE = "Project memory: at the START of a task, call `recall_facts` ONCE with the task's topic \u2014 a prior run may already have recorded the answer (a root cause, the file that owns a behaviour, a convention), and a recalled fact costs no disk read. Do not recall again before each search or read: a recall you already made is above you, and repeating it (or rewording it) returns nothing new. Recall again only for a genuinely different topic. When you LEARN a durable fact in this run, call `remember_fact` with a stable key (e.g. `chat-list-data-source`) so the next run recalls it instead of re-deriving it. Facts are project-scoped and shared with every agent on the project.";
function editorContextDirective(ctx) {
  if (!ctx) return void 0;
  const parts = [];
  if (ctx.workspaceName) parts.push(`Open workspace folder: ${ctx.workspaceName}.`);
  if (ctx.workspaceRoot) {
    parts.push(
      `THE CODE IS HERE \u2014 workspace root (absolute): \`${ctx.workspaceRoot}\`. Your \`read_file\`, \`list_files\`, \`search_code\` and \`edit_file\` tools operate on THIS root and take workspace-relative paths. Use them to find and read the code yourself; never ask the user where the code is, for a path, or to paste a file.`
    );
  }
  if (ctx.git) {
    if (!ctx.git.isRepo) {
      parts.push("This workspace is NOT a git repository \u2014 there is no branch, remote or commit history to reason about.");
    } else {
      const g = ctx.git;
      const bits = [
        g.owner && g.repo ? `repo \`${g.owner}/${g.repo}\`` : void 0,
        g.host ? `hosted on ${g.host}` : void 0,
        g.remoteUrl ? `remote ${g.remoteUrl}` : void 0,
        g.branch ? `branch \`${g.branch}\`` : "detached HEAD",
        g.root && g.root !== ctx.workspaceRoot ? `git root \`${g.root}\`` : void 0,
        typeof g.dirtyCount === "number" ? `${g.dirtyCount} uncommitted file(s)` : void 0,
        g.ahead || g.behind ? `${g.ahead ?? 0} ahead / ${g.behind ?? 0} behind upstream` : void 0
      ].filter(Boolean);
      parts.push(`Git: ${bits.join(", ")}.`);
    }
  }
  if (ctx.activeFile) {
    const pos = ctx.cursor ? ` (cursor at line ${ctx.cursor.line})` : "";
    parts.push(`Active file (open and focused in the editor right now): \`${ctx.activeFile}\`${pos}.`);
  }
  const otherTabs = (ctx.openFiles ?? []).filter((f) => f !== ctx.activeFile);
  if (otherTabs.length) {
    parts.push(`Other open editor tabs: ${otherTabs.map((f) => `\`${f}\``).join(", ")}.`);
  }
  if (ctx.selection && ctx.selection.text.trim()) {
    const lang = ctx.selection.languageId ?? "";
    parts.push(
      `The user's current selection is in \`${ctx.selection.path}\` (lines ${ctx.selection.startLine}\u2013${ctx.selection.endLine}):

\`\`\`` + lang + "\n" + ctx.selection.text + "\n```"
    );
  }
  if (!parts.length) return void 0;
  return 'Live editor context (this updates as the user switches files or changes their selection). When the user refers to "this file", "the current/open file", "this code", "the selection", "here", or any similar phrase without naming an explicit path, resolve it to the ACTIVE file and selection below. Do not ask which file they mean, and do not substitute a differently-cased or similarly-named path (e.g. treat `Roadmap.md` as the active file if that is what is open).\n\n' + parts.join("\n");
}

// src/runStore/openingSections.ts
var RULES_MAX = 16e3;
function renderWorkspaceRules(rules) {
  const body = rules.trim();
  if (!body) return "";
  const clipped = body.length <= RULES_MAX ? body : `${body.slice(0, RULES_MAX)}
\u2026(rules truncated)`;
  return `Workspace rules (from .builderforce/rules.md, committed with this repository \u2014 follow them on every task here):
${clipped}`;
}
function idePersonaSection(o) {
  if (o.hasWorkspace === void 0) return "";
  return withWorkspaceMap(ideSystemPromptBase(o.hasWorkspace), o.grounding);
}
function assembleOpening(hostPrompt, opening) {
  if (!opening) return hostPrompt;
  return [
    renderPolicyDirectives(opening.gates),
    renderWorkspaceRules(opening.rules ?? ""),
    hostPrompt,
    idePersonaSection(opening),
    opening.persona ? personaOverlay(opening.persona.choice, opening.persona.agents) ?? "" : "",
    activeProjectDirective(opening.project) ?? "",
    opening.agentFlow ?? "",
    editorContextDirective(opening.editorContext) ?? "",
    buildComposerDirectives({ effort: opening.composer?.effort, web: opening.composer?.web }),
    opening.limbic ?? ""
  ].filter(Boolean).join("\n\n");
}

// ../packages/agent-skills/src/spec.ts
var SPEC_FIELDS = ["name", "description", "license", "compatibility", "metadata", "allowed-tools"];
var SKILL_BINARY_FILE_MAX_BYTES = 5 * 1024 * 1024;
var SKILL_PACKAGE_MAX_BYTES = 10 * 1024 * 1024;
var SKILL_BINARY_EXTENSIONS = [
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "ico",
  "pdf",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "zip",
  "gz",
  "mp3",
  "mp4",
  "wasm"
];
var BINARY_EXTENSION_SET = new Set(SKILL_BINARY_EXTENSIONS);
var SKILL_READ_TOOL_NAME = "builtin_skills_read";

// ../packages/agent-skills/src/validate.ts
var SPEC_FIELD_SET = new Set(SPEC_FIELDS);

// ../packages/agent-skills/src/skillPackage.ts
var DEFAULT_SKILL_PACKAGE_LIMITS = {
  maxFiles: 64,
  maxFileBytes: 256 * 1024,
  maxBinaryFileBytes: SKILL_BINARY_FILE_MAX_BYTES,
  maxTotalBytes: SKILL_PACKAGE_MAX_BYTES
};

// ../packages/agent-skills/src/catalog.ts
var TOOL_HOST_INSTRUCTIONS = [
  "The following skills provide specialized instructions for specific tasks.",
  `When a task matches a skill's description, call \`${SKILL_READ_TOOL_NAME}\` with its name and follow the instructions it returns before acting.`,
  `A skill may list bundled files (scripts, references); load one with \`${SKILL_READ_TOOL_NAME}\` { name, path } only when its instructions call for it.`
];

// src/skillLibraryTools.ts
function skillToolsIn(toolNames) {
  return toolNames.filter((name) => name === SKILL_READ_TOOL_NAME);
}

// src/runStore/runPreambleCatalog.ts
function resolveCatalog(req) {
  const { tools: toolSpecs, runTool } = req;
  const canAskUser = !!runTool && (toolSpecs?.length ?? 0) > 0;
  const catalog = canAskUser ? [...toolSpecs ?? [], ASK_USER_TOOL_SPEC, HAND_OFF_TOOL_SPEC] : toolSpecs;
  const catalogToolNames = (req.tools ?? []).map((t) => t.function.name);
  return { canAskUser, allTools: catalog && catalog.length > 0 ? catalog : void 0, catalogToolNames };
}
function advertisedTools(prompt, scope, catalogToolNames, canAskUser) {
  const { systemPrompt, turnContext, turnPartsInPrompt, userRequest, previewReview } = prompt;
  const systemNamed = toolNamesMentionedIn(systemPrompt);
  const blockNamed = turnContext ? toolNamesMentionedIn(turnContext) : [];
  const obligation = scope.runMode === "work" ? chatWorkObligationTools(scope.serverChatId, ticketToolVocabulary(catalogToolNames)).filter((n2) => catalogToolNames.includes(n2)) : [];
  const promptTools = {
    system: systemNamed,
    turn: [.../* @__PURE__ */ new Set([...blockNamed, ...toolNamesMentionedIn([...turnPartsInPrompt, userRequest].join("\n\n"))])],
    contract: previewReview ? toolNamesMentionedIn(previewReview) : [],
    ...obligation.length > 0 ? { obligation } : {}
  };
  const alwaysAdvertised = [
    .../* @__PURE__ */ new Set([...systemNamed, ...blockNamed, ...obligation]),
    ...localToolsIn(catalogToolNames),
    // The Studio's workspace vocabulary, including the preview review its contract
    // requires — empty everywhere but the Studio (see `studioToolsIn`).
    ...studioToolsIn(catalogToolNames),
    // The project-memory pair (recall before re-reading; remember what was learned) is
    // the cheapest tool in the catalog and the first one relevance would drop.
    ...memoryToolsIn(catalogToolNames),
    // The workspace's Agent Skills — its description IS the skill catalog, so dropping
    // it on relevance would hide every reviewed procedure the workspace has.
    ...skillToolsIn(catalogToolNames),
    // Asking the user is never off-topic: it is how the run stops when it cannot
    // proceed, so relevance against the request must not be what decides whether the
    // agent is allowed to ask. Its one schema is also the cheapest in the catalog.
    ...canAskUser ? [ASK_USER_TOOL] : []
  ];
  return { promptTools, alwaysAdvertised };
}

// src/previewReview.ts
var REVIEW_RECORD_TOOL2 = "builtin_reviews_record";
function previewReviewDirective(chatId, tickets = SERVER_TICKET_TOOLS) {
  const listed = chatId != null ? `builtin_chats_list_tickets with chatId=${chatId} lists it` : "the ticket you recorded the change against";
  const linkFirst = chatId != null && !tickets.local ? ` If the ticket you reviewed is not linked yet, link it with ${SERVER_TICKET_LINK_TOOL} (chatId=${chatId}) first.` : "";
  return `REVIEW YOUR OWN CHANGE \u2014 in this Studio session YOU are its reviewer. The app runs in a live preview in this browser that no other agent can reach, so a ticket you leave "in_review" sits at 75% on the board forever, and dispatching a QA or design agent to review it is not a substitute \u2014 even when agents are invited into this chat, the review of a change THIS session made is yours. When your turn changes the app, finish it in this order:
1. VERIFY \u2014 \`canvas_read_build_diagnostics\` must show no current failures. Then call \`canvas_inspect_preview\` with the CSS selectors your change targets and the widths the request is about (a phone bug: include the widths it names, or [360, 390, 414]; a desktop layout: the desktop viewport). Read the numbers against what was ASKED, not only the pass/fail: a pill that must hug its label is a few dozen px tall, not the card's height; a mobile menu must not make the page wider than the screen; an image must not cover the headline (\`occludedBy\`). If a width fails, or the measurements show the change did not do what was asked, FIX it and inspect again.
2. RECORD \u2014 when every width passes and the measurements match the request, record the review with builtin_reviews_record (taskId = the ticket tracking the change \u2014 ${listed}; verdict "complete"; a summary that QUOTES the measurements that prove it, e.g. ".character-tag 74\xD723px at 390px; page 390px wide at 390px"). One call per ticket the change delivers. If something the ticket asked for is genuinely not done, record verdict "gaps" with each gap instead of "complete".
3. CLOSE \u2014 a ticket linked to this chat that has a "complete" review recorded after a passing inspection moves to done (100%) automatically when your turn ends.${linkFirst} Report each ticket's verdict with the key measurements.
Never say a change works or a ticket is done without a passing \`canvas_inspect_preview\` AFTER your last edit. If the preview cannot be inspected (it is not running, or the probe times out), say so plainly and leave the ticket in review \u2014 do not record a "complete" review you could not verify.`;
}
function toolEvents(events) {
  return events.filter((event) => event.category === "tool");
}
function lastChangeIndex(events) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (isCodeChangeTool(event.label) && !event.isError && !isFailedToolResult(event.result)) return index;
  }
  return -1;
}
function isPassingInspection(event) {
  if (event.label !== PREVIEW_REVIEW_TOOL || event.isError || isFailedToolResult(event.result)) return false;
  const result = event.result;
  return result?.passed === true;
}
function completeReviewTaskId(event) {
  if (event.label !== REVIEW_RECORD_TOOL2 || event.isError || isFailedToolResult(event.result)) return null;
  const args = event.args ?? {};
  const recorded = event.result?.verdict ?? args.verdict;
  if (recorded !== "complete") return null;
  return parseSyncId(args.taskId);
}
function ticketsReviewedInPreview(events) {
  const tools = toolEvents(events);
  const lastChange = lastChangeIndex(tools);
  if (lastChange < 0) return [];
  let inspected = false;
  const reviewed = /* @__PURE__ */ new Set();
  for (const event of tools.slice(lastChange + 1)) {
    if (isPassingInspection(event)) inspected = true;
    else if (inspected) {
      const taskId = completeReviewTaskId(event);
      if (taskId != null) reviewed.add(taskId);
    }
  }
  return [...reviewed];
}
function inspectedAfterLastChange(events) {
  const tools = toolEvents(events);
  const lastChange = lastChangeIndex(tools);
  return tools.slice(lastChange + 1).some((event) => event.label === PREVIEW_REVIEW_TOOL);
}
function recordedReviewAfterLastChange(events) {
  const tools = toolEvents(events);
  const lastChange = lastChangeIndex(tools);
  return tools.slice(lastChange + 1).some((event) => event.label === REVIEW_RECORD_TOOL2 && !event.isError);
}
var DECLINES_REVIEW = /\b(?:don'?t|do not|never|without)\s+(?:review|verify|inspect|test|close|closing|mark)\w*|\b(?:leave|keep)\s+(?:it|them|the\s+tickets?)\s+(?:open|in\s+review)\b/i;
function declinesReview(text2) {
  return DECLINES_REVIEW.test(text2 ?? "");
}
function leftChangeUnreviewed(input) {
  return input.codeChanged && canReviewInPreview(input.toolNames) && !declinesReview(input.requestText) && !(inspectedAfterLastChange(input.events) && recordedReviewAfterLastChange(input.events));
}
function unreviewedChangeNudge() {
  return 'You changed the app in this run and ended the turn without reviewing it. In the Studio you are the reviewer \u2014 nobody else can see this preview, so an unreviewed change parks its ticket in review forever. Finish it now: call `canvas_inspect_preview` with the selectors your change targets and the widths the request is about, check the measurements against what was asked (fix and re-inspect if they fail), then record builtin_reviews_record on each ticket the change delivers \u2014 verdict "complete" quoting the measurements, or "gaps" naming what is missing. A complete review after a passing inspection closes the ticket when your turn ends. If you genuinely cannot verify \u2014 the preview is not running, or the change is unfinished \u2014 say so plainly at the TOP of your answer and name exactly what is left.';
}

// src/selfReviewShip.ts
function shipReviewerOf(req) {
  return req.reviewer ? "independent" : "self";
}
function attemptedPublish(events) {
  return events.some((e) => {
    if (e.category !== "tool") return false;
    const verb = publishVerbOf(e.label, e.args);
    return verb != null && verb !== "cleanup";
  });
}
var DECLINES_SHIPPING = /\b(?:don'?t|do not|never|without)\s+(?:commit|push|ship|merg)\w*|\b(?:no|skip)\s+(?:commit|push)\w*|\b(?:leave|keep)\s+(?:it|them|this|the\s+(?:change|changes|edits?))\s+(?:uncommitted|unstaged|local(?:ly)?)\b/i;
function declinesShipping(text2) {
  return DECLINES_SHIPPING.test(unquotedText(text2));
}
function unquotedText(text2) {
  return (text2 ?? "").split(/\r?\n/).filter((line2) => !/^\s*>/.test(line2)).join("\n");
}
function leftChangeUnshipped(input) {
  return input.codeChanged && canShipHere(input.toolNames) && asksForChange(input.requestText) && shipNudge(input.policy) != null && !attemptedPublish(input.events);
}

// src/runStore/publishHold.ts
var PUBLISH_VERB = String.raw`(?:commit|push|ship|merge|land|publish|release|(?:open|raise|create)\s+(?:a|the)\s+(?:pr|pull\s+request))`;
var OBJECT_STOP = String.raw`(?:is|are|was|were|be|been|being|am|do|does|did|done|doing|have|has|had|having|need|needs|needed|want|wants|wanting|in|on|at|to|into|onto|through|for|with|by|of|when|while|that|which|who|whom|if|because|until|unless|before|after|not|no|also|but|or|nor|as|from|about|over|under|again|further|once|here|there|any|both|each|few|more|most|other|some|such|only|own|same|so|than|too|very|just|should|would|could|must|shall|will|may|might|can|cannot|blue|green|red|yellow|orange|purple|pink|brown|black|white|gray|grey|dark|light|big|small|large|new|old|wrong|broken|ready)`;
var DIRECT_OBJECT = String.raw`(?:the|this|that|my|your|our|a|an|these|those)\s+(?:(?!${OBJECT_STOP}\b)[\w][\w./'-]*\s*){1,4}`;
var PUBLISH_TAIL = String.raw`(?:it|them|this|that|these|those|everything|all|now|away|up|changes|please|then|too|as\s+well|for\s+me|right\s+away|` + String.raw`(?:the|your|my|our)\s+(?:changes?|code|work|fix(?:es)?|branch|commits?|pr|diff|edits?|updates?|lot)|` + String.raw`and\s+${PUBLISH_VERB}(?:\s+${DIRECT_OBJECT})?|` + String.raw`to\s+(?:main|master|github|prod(?:uction)?|(?:the\s+)?(?:remote|repo|origin)(?:/[\w./-]+)?|origin/[\w./-]+|the\s+(?:[\w./-]+\s+)?branch|[\w./-]+\s+branch))`;
var ACKNOWLEDGEMENT = String.raw`(?:(?:ok(?:ay)?|yes|yep|yeah|sure|great|good|perfect|thanks|thank\s+you|lgtm|looks\s+good|all\s+good|validated|verified|approved|done|now|please|so|then|and|alright)\b[\s!–—-]*)*`;
var GO_AHEAD = String.raw`(?:go\s+ahead\s+(?:and\s+)?|you\s+(?:can|may)\s+(?:now\s+)?(?:go\s+ahead\s+and\s+)?|` + String.raw`(?:can|could|would|will)\s+you\s+(?:please\s+)?(?:now\s+)?|` + String.raw`you(?:['’]re|\s+are)\s+(?:good|clear(?:ed)?|free|ok(?:ay)?|fine)\s+to\s+|` + String.raw`feel\s+free\s+to\s+|(?:it\s+is\s+|it['’]?s\s+)?(?:ok(?:ay)?|fine|safe)\s+to\s+|time\s+to\s+|let['’]?s\s+|please\s+)?`;
var SHIP_ORDER = new RegExp(
  String.raw`^${ACKNOWLEDGEMENT}${GO_AHEAD}${PUBLISH_VERB}(?:\s+${DIRECT_OBJECT})*?(?:\s+${PUBLISH_TAIL})*$`,
  "i"
);
var DEFERRAL = /\b(?:not\s+yet|after|when|once|later|tomorrow|tonight|next|until|till|before|wait|hold\s+off|in\s+a\s+(?:bit|minute|moment|while|few))\b/i;
var ASSISTANT_ASKS_TO_SHIP = /\b(?:shall|should|can|may)\s+I\s+(?:go\s+ahead\s+and\s+)?(?:now\s+)?(?:commit|push|ship|merge|land|publish|open\s+(?:a|the)\s+(?:pr|pull\s+request))\b[^?]*\?|\b(?:do\s+you\s+want|want|would\s+you\s+like)\s+me\s+to\s+(?:go\s+ahead\s+and\s+)?(?:commit|push|ship|merge|land|publish|open\s+(?:a|the)\s+(?:pr|pull\s+request))\b[^?]*\?/i;
var BARE_AFFIRMATIVE = /^(?:(?:yes|yep|yeah|yup|sure|ok(?:ay)?|go\s+ahead|go\s+for\s+it|do\s+it|please\s+do|please|sounds\s+good|lgtm|approved|absolutely|definitely|thanks|thank\s+you)[\s,.!]*)+$/i;
function asksToShip(text2, priorAssistant) {
  const turn = unquotedText(text2).trim();
  if (!turn || DEFERRAL.test(turn)) return false;
  if (priorAssistant && BARE_AFFIRMATIVE.test(turn) && ASSISTANT_ASKS_TO_SHIP.test(priorAssistant)) return true;
  return turn.split(/[.!?;:\n,]+/).some((clause) => SHIP_ORDER.test(clause.trim()));
}
function publishHoldFromPersonTurns(personTurns2) {
  let hold = null;
  personTurns2.forEach((turn, index) => {
    const text2 = turn.text;
    if (!text2) return;
    if (declinesShipping(text2)) hold = { messageNumber: index + 1, text: text2 };
    else if (hold && asksToShip(text2, turn.priorAssistant)) hold = null;
  });
  return hold;
}
function publishHold(convo) {
  const turns = [];
  let priorAssistant = "";
  for (const m of convo) {
    if (m?.role === "assistant") {
      const said = userTextOf(m);
      if (said) priorAssistant = said;
    } else if (m?.role === "user" && personTurns.has(m)) {
      turns.push({ text: userTextOf(m), ...priorAssistant ? { priorAssistant } : {} });
      priorAssistant = "";
    }
  }
  return publishHoldFromPersonTurns(turns);
}
function attemptedPublishWhileHeld(hold, events) {
  if (!hold) return false;
  return events.some((e) => e.category === "tool" && publishVerbOf(e.label, e.args) != null);
}
function recordPublishRefusal(runKey, name, args, events) {
  for (const e of events) {
    const r = e.result;
    if (r && typeof r === "object" && r.publishHold) {
      return { runKey, tool: e.label };
    }
  }
  return publishVerbOf(name, args) != null ? { runKey, tool: name } : null;
}

// src/runStore/runShipPolicy.ts
function runShipPolicy(req, hold) {
  const base = req.lineage ? shipPolicyOf("leave_uncommitted", "subagent") : req.shipPolicy ?? DEFAULT_SHIP_POLICY;
  return narrowByHold(base, hold);
}

// src/runStore/runPreambleDirectives.ts
function foldRunDirectives(c, convo, req, runMode, serverChatId, catalogToolNames, opening) {
  let systemPrompt = opening;
  const canEditHere = canChangeCodeHere(catalogToolNames);
  systemPrompt = `${systemPrompt}

${chatModeDirective(runMode, serverChatId, { canEditHere, canDelegate: catalogToolNames.includes("spawn_agent"), canFanOut: catalogToolNames.includes("spawn_agents"), roster: req.chatRoster, ticketTools: ticketToolVocabulary(catalogToolNames) })}

${turnOptimizationDirective()}`;
  const canShip = canShipHere(catalogToolNames);
  const hold = publishHold(convo);
  c.publishHold = hold;
  const questionRun = hasExplicitQuestionIntent(classifyRequest(latestUserText(convo)));
  const resolvedShip = runShipPolicy(req, hold);
  c.shipPolicy = questionRun ? { ...resolvedShip, mode: "leave_uncommitted", merge: "never" } : resolvedShip;
  if (canShip) {
    pushTrace(c, {
      ts: nowIso(),
      category: "message",
      label: "run.ship_policy",
      args: { mode: questionRun ? "n/a" : c.shipPolicy.mode, source: c.shipPolicy.source, merge: c.shipPolicy.merge, review: c.shipPolicy.review, ...hold ? { setByMessage: hold.messageNumber } : {} },
      result: questionRun ? "Ship policy: n/a (question)." : `Ship policy: ${c.shipPolicy.mode} (${shipSourceLabel(c.shipPolicy)}).`
    });
  }
  if (hold && attemptedPublishWhileHeld(hold, c.trace)) {
    pushTrace(c, {
      ts: nowIso(),
      category: "message",
      label: "run.publish_hold_refused",
      args: { setByMessage: hold.messageNumber },
      result: `Publish hold is ON (set by user message #${hold.messageNumber}). A prior run still tried to commit/push \u2014 the tool gate now refuses these until the user explicitly asks to ship.`
    });
  }
  if (canShip) {
    systemPrompt = `${systemPrompt}

${shipDirective(c.shipPolicy, { chatId: serverChatId, reviewer: shipReviewerOf(req) })}`;
  }
  const previewReview = canReviewInPreview(catalogToolNames) ? previewReviewDirective(serverChatId, ticketToolVocabulary(catalogToolNames)) : null;
  if (previewReview) systemPrompt = `${systemPrompt}

${previewReview}`;
  if (c.priorResearch) systemPrompt = `${systemPrompt}

${c.priorResearch}`;
  return { systemPrompt, previewReview, hold };
}

// src/runStore/runPreamble.ts
function stablePrefixOn() {
  return deviceLeverOn("b1_stable_prefix");
}
function recorderFor(userRequest, lent) {
  const r = lent ?? new RunKnowledgeRecorder();
  if (!r.activity.prompt) r.setPrompt(userRequest);
  return r;
}
async function prepareBrainRun(chatId, c, req, runKey, reportRunRow) {
  const { resolvedSystemPrompt, stream, evermind } = req;
  const convo = c.transcript;
  restoreTurnContext(c);
  recordTranscriptAnchors(c, req);
  const stablePrefix = stablePrefixOn();
  const turnParts = [];
  const { canAskUser, allTools, catalogToolNames } = resolveCatalog(req);
  const runMode = normalizeChatMode(req.chatMode ?? "work");
  seedConfigLog(c, { model: req.model, modelStrict: req.modelStrict, routingMode: req.routingMode, runMode });
  const serverChatId = resolveServerChatId(chatId, req);
  const route = measureWorkflowSync(brainEventSink(c), { runId: c.runId, entryPoint: req.entryPoint, step: 0 }, "route", () => decideRoute(req, latestUserText(convo), isFollowUpTurn(convo)), (r) => ({ reusedDecision: 0, quick: Number(r.pipeline?.route === "quick"), full: Number(r.pipeline?.route === "full") }));
  const pipeline = route.pipeline;
  if (pipeline) {
    pushTrace(c, {
      ts: nowIso(),
      category: "message",
      label: "run.pipeline_route",
      args: { route: pipeline.route, score: pipeline.score },
      result: `${pipeline.route === "quick" ? "Quick pass" : "Full pipeline"}: ${pipeline.reason}`
    });
  }
  const metadata = {
    ...req.runId ? { runId: req.runId } : {},
    ...serverChatId != null ? { chatId: serverChatId } : {},
    ...req.clientChatId ? { clientChatId: req.clientChatId } : {},
    guestTurnId: req.runId ?? globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    guestTurnInput: latestUserText(convo),
    mode: runMode,
    ...req.projectId != null ? { projectId: req.projectId } : {},
    ...routeMetadata(route)
  };
  const preflightStarted = Date.now();
  const remaining = budget(PREFLIGHT_PROBE_MS);
  const memoryReplay = memoryReplayable(latestUserText(convo), { followUp: isFollowUpTurn(convo) });
  const gatePending = answerDeterministically(chatId, c, req, req.runId ?? metadata.guestTurnId, runKey);
  const memoryAnswer = gatePending.then((gate2) => gate2.answered || remaining() <= 1 ? null : lookupMemoryAnswer(c, req, allTools, memoryReplay, remaining()));
  const hostAndRecall = gatherHostRunContext(c, req, !!evermind?.recall).then(async (host2) => ({
    host: host2,
    recall: await recallForRun(c, convo, evermind, host2.recallHint, remaining())
  }));
  const [{ host, recall }, memoryCandidate] = await Promise.all([hostAndRecall, memoryAnswer]);
  const { recalled, block: recallBlock2, blockTokens: recallBlockTokens } = recall;
  if (evermind?.recall || evermind?.answer || req.modelPreflight || req.turnContext || req.servedReads) {
    pushTrace(c, {
      ts: nowIso(),
      category: "message",
      label: "run.preflight",
      durationMs: Date.now() - preflightStarted,
      args: { recalled: !!recallBlock2, memoryAnswer: !!memoryCandidate }
    });
  }
  let systemPrompt = assembleOpening(resolvedSystemPrompt, req.opening);
  const turnPartsInPrompt = [];
  const intoPrompt = (part) => {
    systemPrompt = `${systemPrompt}

${part}`;
    turnPartsInPrompt.push(part);
  };
  if (recallBlock2) {
    if (stablePrefix) turnParts.push(recallBlock2);
    else intoPrompt(recallBlock2);
  }
  const priorRecall = { query: latestUserText(convo), result: recalled };
  const gate = await gatePending;
  if (gate.answered) return null;
  if (req.prefetch) metadata.gateRoute = gate.tail.length > 0 ? "prefetch" : "llm";
  if (await adoptMemoryAnswer(chatId, c, req, memoryCandidate)) return null;
  if (host.turnContext) turnParts.push(host.turnContext);
  for (const block of gate.tail) if (!host.turnContext?.includes(block)) turnParts.push(block);
  if (req.augmentSystemPrompt) {
    try {
      const extra = await req.augmentSystemPrompt(latestUserText(convo));
      if (typeof extra === "string" && extra.trim()) {
        if (stablePrefix) turnParts.push(extra);
        else intoPrompt(extra);
      }
    } catch (error) {
      pushTrace(c, {
        ts: nowIso(),
        category: "message",
        label: "system_prompt.augmentation_failed",
        result: error instanceof Error ? error.message : String(error)
      });
    }
  }
  const folded = foldRunDirectives(c, convo, req, runMode, serverChatId, catalogToolNames, systemPrompt);
  systemPrompt = folded.systemPrompt;
  const { previewReview, hold } = folded;
  const reading = readRequest(c, convo, runMode);
  const { userRequest } = reading;
  for (const directive of reading.directives) {
    if (stablePrefix) turnParts.push(directive);
    else intoPrompt(directive);
  }
  const turnContext = turnContextBlock(turnParts);
  const { promptTools, alwaysAdvertised } = advertisedTools(
    { systemPrompt, turnContext, turnPartsInPrompt, userRequest, previewReview },
    { runMode, serverChatId },
    catalogToolNames,
    canAskUser
  );
  const windowFit = createRunWindowFit({
    workingBudgetTokens: HISTORY_TOKEN_BUDGET,
    summarizer: () => ({ stream, model: run.policy.model, signal: c.abort?.signal, ...req.onDeviceTasks ? { onDeviceTasks: req.onDeviceTasks } : {} }),
    ...evermind?.recall ? { recall: (q) => evermind.recall(q), priorRecall } : {},
    ...req.windowSources ? { windowSources: req.windowSources } : {},
    trace: (ev) => pushTrace(c, ev),
    now: nowIso
  });
  const run = {
    chatId,
    serverChatId,
    runKey,
    c,
    req,
    ...reportRunRow ? { reportRunRow } : {},
    convo,
    canAskUser,
    allTools,
    catalogToolNames,
    alwaysAdvertised,
    promptTools,
    // Tools this run has actually called — pinned into every later turn's selection
    // so a multi-step task never loses a tool it is mid-way through using.
    usedTools: /* @__PURE__ */ new Set(),
    // Tools an earlier turn of THIS conversation called or named — a follow-up ("yes, do it") keeps the tool the
    // last reply used or promised, instead of losing it to the relevance cut (`conversationPins.ts`).
    conversationPinnedTools: conversationPinnedTools(convo, catalogToolNames),
    systemPrompt,
    metadata,
    recalled,
    recallBlockTokens,
    memoryReplay,
    userRequest,
    publishHold: hold,
    shipPolicy: c.shipPolicy,
    // The goal a hand-off states to coders who see none of this chat: the latest
    // message, and for a change request the chat's earlier change asks (`chatAsks.ts`).
    goal: reading.goal,
    // One re-prompt per run for a final reply that repeats the previous turn's answer
    // (see `restatedReply.ts`). Captured before the loop: the transcript grows as it runs.
    priorReply: previousReplyText(convo),
    // The user's ACTUAL request for this run, resolved once. Every turn's tool
    // selection scores against this and nothing else — see `run/brainPlatformTools.ts`.
    requestQuery: routingQueryForTurn(convo),
    windowFit,
    // What this run has already read. Two guards, one tally (see `readCoverage.ts`):
    // an EXACT repeat of a successful read-only call — same tool, same arguments —
    // returns an "already returned above" stub instead of re-fetching + re-injecting
    // the payload; and a target re-read at SHIFTING offsets gets an advisory once it
    // starts circling. Both are invalidated together, and only for what a later
    // mutation actually touched — never wiped wholesale by an unrelated call.
    readCoverage: new ReadCoverage2(),
    // The run's ONE no-progress counter, fed by the read-coverage above and handed to the
    // kernel (`run/runPrepared.ts`) to persist into `RunState.reads.servedStreak` — the Brain
    // owns the instance it feeds, so a kernel-built twin would start empty and die at any step
    // boundary. The Brain builds its context fresh per invocation (no kernel-resume path), so
    // this starts empty; the kernel seeds the counter from saved state for callers that resume.
    cacheStreak: new CacheServedStreak(),
    // Child reports the inbox delivered, for the agent's A3 detector to read (`run/brainProgressPorts.ts`).
    childReports: [],
    childWorkRefs: new Set(req.childWorkRefs),
    // What the run did and read, restated in front of every turn (its `brief()`) —
    // the host's recorder when it keeps one, so the ledger and its code map agree.
    knowledge: recorderFor(userRequest, req.knowledge),
    // What this run has already FAILED at (see `FailureTally` in `@builderforce/run-guards`). The read guards
    // above deliberately record only SUCCESSES, so an identical failing call — the same
    // `git_status` answered with the same remedy three times, the same platform read
    // answered 502 twice — got no pushback at all and could repeat until the budget was
    // gone. The first retry stays free; from the second the model reads the count and the
    // error it already has, and the moves that remain.
    failures: new FailureTally(),
    // What this run has already WRITTEN (see `WriteLedger` in `@builderforce/run-guards`): the third circling shape —
    // a successful full-content write sent again byte for byte, because an error from
    // before it was still on screen. Replaying it cannot change the file, so it is answered
    // without running.
    writeLedger: new WriteLedger(),
    // Placeholders this run wrote and has not removed — read when a ticket is marked done
    // (see `completionGuard.ts`).
    placeholderLedger: new PlaceholderLedger(),
    // The evidence ledger the ship gates read (PRD 45 §4.2) — one per run, fed only by
    // the host's verifier; a host that binds no port leaves every gate inert.
    evidence: createEvidenceLedger(),
    // THE model hand-off policy is the AGENT's: `brainRunPolicy` (`run/webAdapter.ts`) seeds
    // it (the request's model + strictness) and `openRun` folds the route's start into it
    // (plan/code phase, the host's stage models, a quick run's model). It is read here only
    // through the live view, so there is no second copy of the pin or the route.
    get policy() {
      if (!run.view) throw new Error("run.policy read before the agent opened the run");
      return run.view.policy();
    },
    route,
    // One re-prompt per run for a code change left unshipped (see `selfReviewShip.ts`).
    // One, not a budget: the second time the model stops short it has read the contract
    // twice, and its answer — including "I cannot ship this because…" — is the answer.
    shipRecoveryUsed: false,
    reviewRecoveryUsed: false,
    // One redirect per run for an explicit sub-agent request the run neither started nor
    // refused on a real result (see `delegationRequest.ts`).
    delegationRecoveryUsed: false,
    restateRecoveryUsed: false,
    // One redirect per run for a narration turn that ended while a tool call was still running
    // (see `deliveryGates.ts`): the run is mid-task, not answering.
    pendingNarrationRecoveryUsed: false,
    // A finishing run traces the delivery gates it skipped once (`run/finishSkipsGates.ts`).
    finishSkipNoted: false,
    stopHookRounds: 0,
    redirectAskToDelegation: false,
    pending: new PendingCalls(),
    lastTurnInterruption: null
  };
  if (turnContext && !attachTurnContext(c, convo, turnContext)) {
    run.systemPrompt = `${systemPrompt}

${turnContext}`;
  }
  recordServedReads(run.readCoverage, host.servedReads, turnContextCarrier(c));
  return run;
}

// src/stopHooks.ts
var MAX_STOP_HOOK_ROUNDS = 4;
async function askStopHook(hook, input) {
  if (!hook || input.round >= MAX_STOP_HOOK_ROUNDS) return null;
  try {
    const nudge = (await hook(input))?.trim();
    return nudge ? nudge : null;
  } catch {
    return null;
  }
}

// src/runStore/earlyDelegation.ts
var counters = /* @__PURE__ */ new WeakMap();
function counterOf(run) {
  let counter = counters.get(run);
  if (!counter) {
    counter = new ReadsWithoutSpawn();
    counters.set(run, counter);
  }
  return counter;
}
function runLeftDelegationUndone(run) {
  return leftDelegationUndone({ toolNames: run.catalogToolNames, requestText: run.userRequest, events: runTrace(run.c) });
}
function delegationCallKind(name, args, isReadTool) {
  if (isSpawnTool(name)) return "spawn";
  if (isReadTool || isReadOnlyShellCall(name, args)) return "read";
  return "other";
}
function earlyDelegationAdvisory(run, name, args, isReadTool, step) {
  const counter = counterOf(run);
  const kind = delegationCallKind(name, args, isReadTool);
  const reads = counter.record(kind);
  if (kind !== "read" || !counter.due(READS_BEFORE_DELEGATION_NUDGE)) return null;
  if (!runLeftDelegationUndone(run)) return null;
  counter.markNudged();
  const nudge = earlyDelegationNudge(run.catalogToolNames, reads);
  pushTrace(run.c, {
    ts: nowIso(),
    category: "message",
    label: "loop.nudge_undelegated_request",
    args: { step, tool: name, reads },
    result: `The user asked for sub-agents and the run had made ${reads} reads without starting one \u2014 told to delegate on that read result.`
  });
  return nudge;
}

// src/runStore/deliveryGates.ts
var PENDING_NARRATION_GATE = "brain.pending_narration";
function deliveryGates(run) {
  const { c, catalogToolNames, userRequest, priorReply } = run;
  const facts = () => ({ codeChanged: c.codeChanged, toolNames: catalogToolNames, requestText: userRequest, events: runTrace(c) });
  const files = () => ({ files: c.touchedFiles.slice(0, 20) });
  return [
    {
      // The turn CHANGED code and is ending without having even tried to ship it. In a local session that change has no other
      // reviewer. Quiet when the ship policy ships nothing (`shipNudge` null: `leave_uncommitted`, which a chat hold and a
      // sub-agent land on), when a commit/push/PR was attempted, and on a host that cannot commit.
      id: "brain.ship",
      entersVerify: true,
      applies: () => !run.shipRecoveryUsed && leftChangeUnshipped({ ...facts(), policy: run.shipPolicy }),
      nudge: () => shipNudge(run.shipPolicy, "editor", shipReviewerOf(run.req)) ?? "",
      trace: { label: "loop.recover_unshipped_change", args: files, result: "Run changed code and ended without shipping it under its ship policy \u2014 re-prompted to verify, self-review and ship as the policy says." },
      spend: () => {
        run.shipRecoveryUsed = true;
      }
    },
    {
      // The Studio's twin: the turn CHANGED the app and is ending without having inspected the preview and recorded a review.
      id: "brain.review",
      entersVerify: true,
      applies: () => !run.reviewRecoveryUsed && leftChangeUnreviewed(facts()),
      nudge: unreviewedChangeNudge,
      trace: { label: "loop.recover_unreviewed_change", args: files, result: "Run changed the app and ended without inspecting the preview and recording a review \u2014 re-prompted to verify and review (this Studio session is the change's only reviewer)." },
      spend: () => {
        run.reviewRecoveryUsed = true;
      }
    },
    {
      // The turn references work that is STILL IN FLIGHT — "let me wait for the test run to
      // finish", "both type-checks pass, now self-reviewing" — while a tool call it started
      // has not returned. That narration is not the answer: the run is mid-task. Sent back once
      // to keep working; a run that still narrates after the recovery has read the contract twice
      // and its answer — whatever it is — is the answer.
      id: PENDING_NARRATION_GATE,
      entersVerify: false,
      applies: () => !run.pendingNarrationRecoveryUsed && run.pending.pendingCount() > 0,
      nudge: () => "A tool call you started is still running. Do not finish \u2014 continue the task until the pending step resolves and there is a concrete result to report.",
      trace: { label: "loop.recover_pending_narration", args: () => ({ pending: run.pending.pendingCount() }), result: "The run ended on a narration turn while a tool call it started was still running \u2014 re-prompted to continue until the pending step resolves." },
      spend: () => {
        run.pendingNarrationRecoveryUsed = true;
      }
    },
    {
      // The user asked for SUB-AGENTS and the run is ending in prose without having started one. The `ask_user` twin is in
      // `turnToolCalls.ts`; both spend the one recovery.
      id: "brain.delegate",
      entersVerify: false,
      applies: () => !run.delegationRecoveryUsed && runLeftDelegationUndone(run),
      nudge: () => undelegatedRequestNudge(catalogToolNames),
      trace: { label: "loop.recover_undelegated_request", args: () => ({ via: "reply" }), result: "The user asked for sub-agents and the run ended without starting one \u2014 re-prompted to spawn them locally." },
      spend: () => {
        run.delegationRecoveryUsed = true;
      }
    },
    {
      // The reply is the previous turn's status again: sent back once to act on the next unfinished item instead.
      id: "brain.restate",
      entersVerify: false,
      applies: (text2) => !run.restateRecoveryUsed && isRestatedReply(text2, priorReply),
      nudge: () => restatedReplyNudge(ticketToolVocabulary(catalogToolNames)),
      trace: { label: "loop.recover_restated_reply", args: () => ({}), result: "Final reply repeated the previous turn's answer \u2014 re-prompted to act on the next unfinished item instead of restating it." },
      spend: () => {
        run.restateRecoveryUsed = true;
      }
    }
  ];
}

// src/runStore/brainRunContext.ts
var DEDUP_READ_TOOLS = /* @__PURE__ */ new Set(["read_file", "search_code", "list_files", "find_symbol", "file_outline", "semantic_search", "repo_map", "read_compressed", "local_research", "recall_facts"]);
var isDedupableRead = (name) => DEDUP_READ_TOOLS.has(name) || isRepoStateReadTool(name) || isReadOnlyPlatformTool(name);
function reportToPolicy(run, event) {
  if (run.view) return run.view.report(event);
  return run.policy = reduceRunPolicy(run.policy, event);
}
function failureAdvisoryFor(run, name, args, out, step) {
  const attempts = run.failures.record(name, args);
  const advisory = repeatedFailureAdvisory(name, attempts, failureReason(out));
  if (advisory) {
    pushTrace(run.c, {
      ts: nowIso(),
      category: "message",
      label: "tools.repeat_failure_guard",
      args: { step, tool: name, attempts },
      result: advisory
    });
  }
  return advisory;
}
async function settleReply(run, rawText, result, requested) {
  const { convo } = run;
  const text2 = canonicalTurnText(rawText);
  const tail = convo[convo.length - 1];
  if (tail?.role === "assistant" && !tail.tool_calls) tail.content = replayTextOf(text2);
  else convo.push({ role: "assistant", content: replayTextOf(text2) });
  return persistReply(run, rawText, result, requested);
}
async function persistReply(run, rawText, result, requested) {
  const { c, chatId } = run;
  const text2 = canonicalTurnText(rawText);
  const meta = provenanceMetadata(result, requested);
  const [assistantMsg] = await run.req.persistence.sendMessages(chatId, [{ role: "assistant", content: text2, ...meta ? { metadata: meta } : {} }]);
  c.streamingText = "";
  recordAppended(c, assistantMsg);
  return assistantMsg;
}

// src/run/finishSkipsGates.ts
var FINISH_SKIPS_GATES_LABEL = "loop.finish_skips_delivery_gates";
async function noteFinishSkipsGates(run, step, content, stopHook) {
  if (run.finishSkipNoted) return;
  const gates = [
    ...await stopHook.applies() ? [stopHook.id] : [],
    ...deliveryGates(run).filter((gate) => gate.applies(content)).map((gate) => gate.id)
  ];
  if (gates.length === 0) return;
  run.finishSkipNoted = true;
  pushTrace(run.c, {
    ts: nowIso(),
    category: "message",
    label: FINISH_SKIPS_GATES_LABEL,
    args: { step, gates, files: run.c.touchedFiles.slice(0, 20) },
    result: "The run is finishing (no more changes, nothing run): the delivery gates that would have sent its report back were not asked \u2014 its change stays unshipped and the report says what is left."
  });
}

// src/run/brainDelivery.ts
var STOP_HOOK_RUNG = "brain.stop_hook";
function brainDeliveryLedger(run, last) {
  const { c, req, userRequest, canAskUser } = run;
  const { runTool } = req;
  const held = [];
  const note = (label, result, args = {}) => {
    const step = { ts: nowIso(), category: "message", label, args: { step: last.step, ...args }, result };
    held.push(() => pushTrace(c, step));
  };
  const asWritten = (content) => last.result && replayTextOf(last.result.text).trim() === content.trim() ? last.result.text : content;
  const accept = (content) => {
    const full = asWritten(content).trim();
    return (canAskUser ? liftProseAskUser(full) : full) || "No response.";
  };
  const askStop = (probe = false, answerText) => askStopHook(req.onStop, {
    codeChanged: c.codeChanged,
    touchedFiles: c.touchedFiles,
    requestText: userRequest,
    round: run.stopHookRounds,
    ...probe ? { probe: true } : {},
    ...answerText ? { answerText } : {}
  });
  const skippedByFinish = (content) => noteFinishSkipsGates(run, last.step, content, { id: STOP_HOOK_RUNG, applies: async () => await askStop(true) !== null });
  return {
    providerFailure: {
      rerouted({ step, outcome, message }) {
        last.abandonedFailure = void 0;
        pushTrace(c, transportRetryTrace(nowIso(), step, outcome, message));
      },
      abandoned() {
        last.abandonedFailure?.();
        last.abandonedFailure = void 0;
      }
    },
    // A host that cannot run a tool judges no stall at all (the rungs are none): the turn IS the answer.
    owns: { settle: true, ...runTool ? {} : { narration: true } },
    // The Brain's stall order and wording (the stall policy's options below): a narrating turn is re-prompted before any rung, a model that
    // spent its budget is failed over (reading the nudge alone) or stopped only once every rung is clear, the rungs' directives are the
    // person's rows, and the stall is judged against the menu the turn advertised. The closing answer after a failure streak is the
    // agent's own forced no-tools turn, with a prompt that names the streak (`failureSynthesis`); no other ending asks for one.
    stall: { narrationFirst: true, steersFirst: true, nudgeAs: "user", failoverNudgeOnly: true, menu: true, quoteEmpty: true, runWideBudget: true, failureSynthesis: true },
    // The stall judgement and the gates read the model's own words, reasoning included (`last.result.text`).
    judged: (content) => last.result?.text ?? content,
    // A turn sent back keeps what the person watched stream in: as its own block, or - a model that stalled out and was handed
    // over - as the reply it was (the nudge-and-requeue and failover rungs).
    async sentBack({ kept }) {
      const result = last.result;
      if (!result) return;
      if (kept === "settled") last.settled = await persistReply(run, accept(result.text), result, last.requested);
      else if (kept === "reply") await persistReply(run, accept(result.text), result, last.requested);
      else await persistMidTurnText(run.chatId, c, run.req.persistence, result, last.requested);
      c.streamingText = "";
      emit(c);
      for (const write of held.splice(0)) write();
    },
    accept,
    // Rungs the surface wants offered once per turn whichever model answers (`req.deliveryRungs.sticky`).
    ...req.deliveryRungs?.sticky?.length ? { sticky: req.deliveryRungs.sticky } : {},
    // A FINISHING run ("make no more changes and run nothing") is never sent back for more work: the agent asks no rung of its record
    // turns or its final report (`PolicyContext.finishing`) and tells the ledger here what that skipped, once.
    async finalAccepted({ content }) {
      if (runTool) await skippedByFinish(content);
    },
    async rungs(turn) {
      if (!runTool) return [];
      const sentBackAnswer = () => {
        last.sentBackAnswer = { step: last.step };
      };
      const stopNudge = await askStop(false, turn.content);
      const verifiable = c.codeChanged && !run.route.skipsVerify;
      const stopHook = {
        id: STOP_HOOK_RUNG,
        applies: !!stopNudge,
        restate: Array(MAX_STOP_HOOK_ROUNDS).fill(stopNudge ?? ""),
        free: MAX_STOP_HOOK_ROUNDS,
        quote: true,
        spent: "fall",
        entersVerify: verifiable,
        onRestate: () => {
          sentBackAnswer();
          run.stopHookRounds += 1;
          note("loop.stop_hook", `A workspace stop hook held the run for another turn: ${(stopNudge ?? "").slice(0, 200)}`, { round: run.stopHookRounds });
        }
      };
      const gates = deliveryGates(run).map((gate) => ({
        id: gate.id,
        applies: gate.applies(turn.content),
        restate: [gate.nudge()],
        quote: true,
        spent: "fall",
        entersVerify: gate.entersVerify && verifiable,
        onRestate: () => {
          if (gate.id !== PENDING_NARRATION_GATE) sentBackAnswer();
          gate.spend();
          note(gate.trace.label, gate.trace.result, gate.trace.args());
        }
      }));
      return [stopHook, ...gates, ...req.deliveryRungs?.rungs(turn) ?? []];
    }
  };
}

// src/selectTools.ts
var NAME_HIT = LEXICAL_WEIGHTS.name;
var NAME_SYNONYM_HIT = 7;
var DESCRIPTION_HIT = LEXICAL_WEIGHTS.description;
function synonymText(text2) {
  return [...expandWithSynonyms(lexicalStems(text2))].join(" ");
}
function toolFields(tool) {
  const name = tool.function?.name ?? "";
  if (!name) return [];
  const description = tool.function?.description ?? "";
  return [
    { text: name, weight: NAME_HIT },
    { text: synonymText(name), weight: NAME_SYNONYM_HIT },
    { text: description, weight: DESCRIPTION_HIT },
    { text: synonymText(description), weight: DESCRIPTION_HIT }
  ];
}
function relevantTools(tools, query) {
  return rankLexically(tools, query, toolFields, tools.length);
}

// src/runStore/callPreflight.ts
import { stillInWorkingContext } from "@seanhogg/builderforce-memory/working";

// src/runStore/runBackstops.ts
function listingScopeOfRun(c) {
  return "trace" in c ? listingScopeOf(c) : c.listing;
}
function settleView(c, runId) {
  return {
    listing: { cell: c, runId },
    touchedFiles: [...c.touchedFiles],
    deltaRecordedFiles: [...c.deltaRecordedFiles],
    deltaTicketId: c.deltaTicketId,
    ticketRecorded: c.ticketRecorded,
    deltaCaptureRefused: c.deltaCaptureRefused,
    deltaTitleCount: c.deltaTitleCount,
    note: (ev) => {
      if (c.runId === runId) pushTrace(c, ev);
    }
  };
}
var ROLE_REFUSAL = "requires at least the";
function isRoleRefusal(out) {
  const error = out?.error;
  return typeof error === "string" && error.includes(ROLE_REFUSAL);
}
function noteOf(c) {
  return "note" in c && c.note ? c.note : (ev) => pushTrace(c, ev);
}
function attachDeltaToRunTicket(toolName, args, deltaTicketId) {
  if (toolName !== TICKET_FROM_DELTA_TOOL || deltaTicketId == null) return;
  if (!args || typeof args !== "object" || Array.isArray(args)) return;
  const bag = args;
  if (bag.taskId == null) bag.taskId = deltaTicketId;
}
async function recordCodeChangeTicket(serverChatId, c, req, phase) {
  if (!req.runTool || req.projectId == null) return;
  if (phase === "settle" && c.deltaCaptureRefused) return;
  const known = new Set(c.deltaRecordedFiles);
  const files = c.touchedFiles.filter((f) => !known.has(f)).slice(0, 50);
  if (phase === "settle" && c.deltaTicketId != null && files.length === 0) return;
  const attachTo = c.deltaTicketId;
  if (files.length === 0 && attachTo == null) return;
  const source = serverChatId != null ? `Brain chat #${serverChatId}` : "a local editor chat";
  const summary = codeChangeTicketTitle(files.length, source);
  const parentTaskId = attachTo == null && serverChatId != null && declaresChatTicketListing(req.tools) ? await soleOpenLinkedEpic(serverChatId, c, req) : null;
  const toolStart = nowMs();
  const args = {
    projectId: req.projectId,
    summary,
    detail: attachTo != null ? "Auto-captured: further files changed by the same chat, attached to the ticket this run opened." : "Auto-captured: this chat changed code without recording a ticket, so the platform minted one to keep the work visible on the board and linked to the conversation.",
    files,
    kind: "improvement",
    modality: "ide",
    ...serverChatId != null ? { chatId: serverChatId } : {},
    ...attachTo != null ? { taskId: attachTo } : {},
    ...parentTaskId != null ? { parentTaskId } : {}
  };
  const send = async (bag) => {
    try {
      return { out: await req.runTool(TICKET_FROM_DELTA_TOOL, bag), thrown: false };
    } catch (e) {
      return { out: { ok: false, error: e instanceof Error ? e.message : String(e) }, thrown: true };
    }
  };
  const first = await send(args);
  let out = first.out;
  if (parentTaskId != null && !first.thrown && isFailedToolResult(out) && !isRoleRefusal(out)) {
    const why = out?.error;
    noteOf(c)({
      ts: nowIso(),
      category: "message",
      label: "ticket.parent_epic_refused",
      args: { parentTaskId },
      result: `The server refused to file the code-change ticket under epic #${parentTaskId}${typeof why === "string" ? ` (${why})` : ""}: it is minted once more, without a parent.`
    });
    delete args.parentTaskId;
    out = (await send(args)).out;
  }
  if (!isFailedToolResult(out)) {
    c.deltaRecordedFiles = [...c.deltaRecordedFiles, ...files];
    if (files.length) c.deltaTitleCount = files.length;
    const id = entityIdsOf(out).syncId;
    if (c.deltaTicketId == null && id != null) c.deltaTicketId = id;
    c.ticketRecorded = true;
  } else if (isRoleRefusal(out)) {
    c.deltaCaptureRefused = true;
  }
  noteOf(c)({
    ts: nowIso(),
    category: "tool",
    label: TICKET_FROM_DELTA_TOOL,
    durationMs: nowMs() - toolStart,
    args: { ...args, auto: true, phase },
    result: out ?? null,
    isError: isFailedToolResult(out)
  });
}
async function soleOpenLinkedEpic(serverChatId, c, req) {
  const listed = await listChatTickets(req, serverChatId, {
    note: noteOf(c),
    label: "ticket.parent_epic_unreadable",
    consequence: "the code-change ticket is minted without a parent epic."
  }, listingScopeOfRun(c));
  if (listed == null) return null;
  const epics = linkedTicketsStillOpen(listed).filter((t) => t.kind === "epic");
  const id = epics.length === 1 ? Number(epics[0].ref) : NaN;
  return Number.isFinite(id) ? id : null;
}
async function updateLinkedTickets(serverChatId, c, req, select, status2, reason, owned) {
  if (!req.runTool || serverChatId == null || !canListChatTickets(req.tools)) return 0;
  const listed = await listChatTickets(req, serverChatId, { note: noteOf(c), label: "ticket.links_unreadable", consequence: `no linked ticket was moved to ${status2}.` });
  if (listed == null) return 0;
  let moved = 0;
  for (const t of select(listed).filter((t2) => owned === "selected" || owned.has(t2.ref))) {
    const move = ticketStatusMove(t.ref, status2, SERVER_TICKET_TOOLS);
    if (move && await moveTicket(c, req, move, reason)) moved += 1;
  }
  return moved;
}
async function moveTicket(c, req, move, reason) {
  if (!req.runTool) return false;
  const toolStart = nowMs();
  let out;
  try {
    out = await req.runTool(move.tool, { ...move.args });
  } catch (e) {
    out = { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  const failed2 = isFailedToolResult(out);
  noteOf(c)({
    ts: nowIso(),
    category: "tool",
    label: move.tool,
    durationMs: nowMs() - toolStart,
    args: { ...move.args, auto: true, reason },
    result: out ?? null,
    isError: failed2
  });
  return !failed2;
}
var LOCAL_VOCABULARY = ticketToolVocabulary([LOCAL_TICKET_CREATE_TOOL]);
function mayMove(current, status2) {
  if (current === void 0 || NOT_STARTED_TASK_STATUSES.has(current)) return true;
  return status2 === "done" && current === "in_progress";
}
async function updateRunLocalTickets(trace2, c, req, status2, reason, deltaTicketId = null) {
  if (!req.runTool) return 0;
  const already = ticketMovesInRun(trace2);
  const moves = [];
  for (const filing of localTicketFilings(trace2)) {
    const move = mayMove(latestStatus(already, filing.ids), status2) ? ticketStatusMove(filing.ref, status2, LOCAL_VOCABULARY) : null;
    if (move) moves.push(move);
  }
  if (status2 === "done" && deltaTicketId != null && mayMove(latestStatus(already, [String(deltaTicketId)]), status2)) {
    const move = ticketStatusMove(deltaTicketId, status2, SERVER_TICKET_TOOLS);
    if (move) moves.push(move);
  }
  let moved = 0;
  for (const move of moves) if (await moveTicket(c, req, move, reason)) moved += 1;
  return moved;
}
async function retitleShippedDeltaTicket(c, req) {
  if (!req.runTool) return;
  const id = c.deltaTicketId;
  if (id == null || c.deltaTitleCount == null) return;
  const finalCount = c.touchedFiles.length;
  if (finalCount === 0 || finalCount === c.deltaTitleCount) return;
  const title = codeChangeTicketTitle(finalCount);
  const toolStart = nowMs();
  let out;
  try {
    out = await req.runTool("builtin_tasks_update", { id, title });
  } catch (e) {
    out = { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  noteOf(c)({
    ts: nowIso(),
    category: "tool",
    label: "builtin_tasks_update",
    durationMs: nowMs() - toolStart,
    args: { id, title, auto: true, reason: "retitle-shipped-delta" },
    result: out ?? null,
    isError: isFailedToolResult(out)
  });
}

// src/runStore/shipEvidence.ts
function policyOf(run) {
  return run.req.evidencePolicy ?? DEFAULT_EVIDENCE_POLICY;
}
function extensionOf(path) {
  const name = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot).toLowerCase() : "";
}
function lacksEvidence(file, ledger, policy) {
  if (file.deleted) return false;
  const required = policy.required[extensionOf(file.absPath)] ?? [];
  const checks = ledger.for(file.absPath, file.hash);
  return required.some((kind) => {
    const records = checks.filter((r) => r.kind === kind);
    if (records.length === 0) return true;
    return records.reduce((a, b) => b.at >= a.at ? b : a).outcome === "fail";
  });
}
async function verifyPaths(run, files, opts) {
  const verifier = run.req.verifier;
  if (!verifier) return;
  const policy = policyOf(run);
  const pending = files.filter((f) => !f.unavailable && lacksEvidence(f, run.evidence, policy));
  if (!pending.length) return;
  const byPath = new Map(pending.map((f) => [f.absPath, f.hash]));
  const records = await verifier.full(pending.map((f) => f.absPath), opts);
  const now = Date.now();
  for (const [absPath, hash] of byPath) {
    for (const check of records.get(absPath) ?? []) {
      run.evidence.record(absPath, hash, { ...check, at: check.at || now });
    }
  }
}
function outgoingUpToDate(out, ref = "HEAD") {
  return out.upToDate?.head && out.upToDate.ref === ref ? out.upToDate : null;
}
function wroteThisRun(absPath, touched) {
  const norm = (p) => stripLeadingDotSlash(toPosixPath(p)).toLowerCase();
  const target2 = norm(absPath);
  return touched.some((t) => {
    const p = norm(t);
    return !!p && (target2 === p || target2.endsWith(`/${p}`));
  });
}
function repoArgOf(args) {
  const r = args?.repo;
  return typeof r === "string" ? r : "";
}
function evidenceSummary(run) {
  const lines = [];
  for (const ev of run.evidence.snapshot()) {
    for (const check of ev.checks) {
      lines.push(`${ev.path} ${check.kind} "${check.name}": ${check.outcome}`);
    }
  }
  return lines.join("\n") || "(no evidence recorded yet)";
}

// src/runStore/shipReviews.ts
function noteAuthorModel(run, model) {
  if (model) run.c.authorModels.add(model);
}
function authorModelsOf(run) {
  return [...run.c.authorModels];
}
function approvedReviewFor(run, currentDiffHash) {
  for (const review of run.c.shipReviews) {
    if (!review.capped && reviewGate(review, authorModelsOf(run), currentDiffHash).ok) return review;
  }
  return null;
}
function reviewPassedFor(run, currentDiffHash) {
  const genuine = approvedReviewFor(run, currentDiffHash);
  if (genuine) return genuine;
  for (const review of run.c.shipReviews) {
    if (review.capped && reviewGate(review, authorModelsOf(run), currentDiffHash).ok) return review;
  }
  return null;
}
function recordPassedReview(run, review, capped) {
  run.c.shipReviews.push(capped ? { ...review, capped: true } : review);
}
function noteGatedPublish(run, diffHash) {
  run.c.gatedPublishDiffHash = diffHash;
}
function noteChangeShipped(run, succeeded3) {
  const hash = run.c.gatedPublishDiffHash;
  run.c.gatedPublishDiffHash = null;
  if (!succeeded3 || !hash) return;
  const shipped = run.c.shippedDiffHashes ?? (run.c.shippedDiffHashes = []);
  if (!shipped.includes(hash)) shipped.push(hash);
}

// src/runStore/shipReviewGate.ts
function roundsFor(run, repo) {
  return run.c.shipReviewRounds.filter((r) => r.repo === repo);
}
function nextRoundOf(run, repo) {
  return roundsFor(run, repo).length + 1;
}
function priorBlockingOf(repoRounds) {
  return dedupeAcrossRounds(repoRounds, (r) => r.verdict.findings, (f) => f.toLowerCase().replace(/\s+/g, " ").trim());
}
function advisoriesFor(repoRounds) {
  return dedupeAcrossRounds(repoRounds, (r) => r.verdict.advisories ?? [], (a) => a);
}
function dedupeAcrossRounds(rounds, itemsOf, keyOf) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const round of rounds) {
    for (const item of itemsOf(round)) {
      const key = keyOf(item);
      if (key && !seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }
  }
  return out;
}
async function runReviewGate(run, currentDiffHash, change = { repo: "", diff: "", tool: "git_push" }) {
  const none = (verdict2) => ({ verdict: verdict2, reviewed: false, review: null, advisories: [] });
  const reviewer = run.req.reviewer;
  if (!reviewer) return none({ ok: true, unavailable: [] });
  if (reviewPassedFor(run, currentDiffHash)) return none({ ok: true, unavailable: [] });
  const authors = authorModelsOf(run);
  const evidence = evidenceSummary(run);
  const repoRounds = roundsFor(run, change.repo);
  const round = nextRoundOf(run, change.repo);
  const priorBlocking = priorBlockingOf(repoRounds);
  const res = await reviewer.review({ repo: change.repo, diff: change.diff, evidence, authorModels: authors, priorBlocking, round });
  if ("refused" in res) {
    return none({ ok: false, reason: `${change.tool} refused: ${res.refused}` });
  }
  const capped = applyReviewRoundCap(res, priorBlocking, round);
  const verdict = reviewGate(capped, authors, currentDiffHash);
  const capApproved = capped.verdict === "approved" && res.verdict !== "approved";
  run.c.shipReviewRounds.push({ repo: change.repo, round, verdict: capped });
  if (verdict.ok) recordPassedReview(run, capped, capApproved);
  pushTrace(run.c, {
    ts: nowIso(),
    category: "message",
    label: "ship.review_round",
    args: {
      repo: change.repo,
      round,
      reviewer: capped.reviewerModel,
      blocking: capped.findings.length,
      advisory: (capped.advisories ?? []).length,
      capped: round >= MAX_BLOCKING_REVIEW_ROUNDS && capped.verdict !== res.verdict
    }
  });
  return { verdict, reviewed: true, review: capped, advisories: advisoriesFor(roundsFor(run, change.repo)) };
}

// src/runStore/shippedReview.ts
function shippedReviewRequired(run) {
  if (!run.req.git || !run.req.reviewer) return false;
  return (run.c.shippedDiffHashes?.length ?? 0) > 0 || !!run.c.gatedPublishDiffHash;
}
function shippedChangeReviewed(run, opts = {}) {
  const hashes = [...run.c.shippedDiffHashes ?? [], run.c.gatedPublishDiffHash, opts.outgoingDiffHash];
  for (const hash of hashes) {
    if (!hash) continue;
    const review = reviewPassedFor(run, hash);
    if (review) return { reviewed: true, review, reviewerModel: review.reviewerModel, ...review.capped ? { capped: true } : {} };
  }
  return { reviewed: false };
}
function shippedReviewHeld(run, opts = {}) {
  return shippedReviewRequired(run) && !shippedChangeReviewed(run, opts).reviewed;
}

// src/runStore/deterministicFinish.ts
function finishConditionMet(input) {
  return input.shipped && input.verified && input.openPlaceholders === 0 && input.hasTicket;
}
async function deterministicFinish(input, run) {
  const result = { finished: false, reviewRecorded: false, ticketClosed: false, factWritten: false };
  const finishing = finishConditionMet(input);
  const req = input.req;
  if (req.projectId == null || !req.runTool) return result;
  const { view, needsTicket, shipped, reviewedInPreview } = input;
  const fullReq = req;
  const reviewHeld = finishing && shipped && shippedReviewHeld(run, { outgoingDiffHash: input.reviewedDiffHash });
  const mayClose = finishing && !reviewHeld;
  if (needsTicket && (!view.ticketRecorded || view.deltaTicketId != null)) {
    await recordCodeChangeTicket(input.serverChatId, view, fullReq, "settle");
  }
  if (needsTicket) {
    const owned = runOwnedTicketRefs(input.trace, view.deltaTicketId);
    await updateLinkedTickets(input.serverChatId, view, fullReq, (l) => linkedTicketsToAdvanceFor(l, owned), "in_progress", "worked-ticket-off-backlog", "selected");
    await updateRunLocalTickets(input.trace, view, fullReq, "in_progress", "worked-ticket-off-backlog");
  }
  if (shipped && req.projectId != null) {
    await retitleShippedDeltaTicket(view, fullReq);
    if (input.openPlaceholders > 0) {
      view.note?.({
        ts: nowIso(),
        category: "message",
        label: "run.close_out_held",
        args: { reason: "placeholders", open: input.openPlaceholders },
        result: "The change shipped, but this run left placeholders in the code: its ticket stays open until they are finished."
      });
    } else {
      const verification = verificationOf(input.evidence, view.touchedFiles);
      if (!verification.verified) {
        view.note?.({
          ts: nowIso(),
          category: "message",
          label: "run.close_out_held",
          args: { reason: "unverified", detail: verification.reason },
          result: `The change shipped, but this run holds no passing verification for it (${verification.reason}): no review was recorded and its ticket stays in review.`
        });
      } else if (reviewHeld) {
        view.note?.({
          ts: nowIso(),
          category: "message",
          label: "run.close_out_held",
          args: { reason: "unreviewed" },
          result: "The change shipped and its checks passed, but no independent review approved it: its ticket stays in review."
        });
      } else if (finishing && shippedChangeReviewed(run, { outgoingDiffHash: input.reviewedDiffHash }).capped) {
        view.note?.({
          ts: nowIso(),
          category: "message",
          label: "run.close_out_capped",
          args: { reason: "review-round-cap" },
          result: "The change shipped after the review-round cap: the reviewer still raised findings that no round resolved, so its ticket was closed without a recorded approval."
        });
      } else if (finishing && view.deltaTicketId != null) {
        const approved = input.reviewedDiffHash ? approvedReviewFor(run, input.reviewedDiffHash) : null;
        if (approved) {
          await recordShipReview(input, view.deltaTicketId, verification.checks, approved);
          result.reviewRecorded = true;
        }
      }
    }
  }
  if (mayClose && await updateLinkedTickets(run.serverChatId, view, req, linkedTicketsToComplete, "done", "shipped-to-base-branch", runOwnedTicketRefs(input.trace, view.deltaTicketId)) > 0) result.ticketClosed = true;
  const unlistedDelta = run.serverChatId == null || !canListChatTickets(fullReq.tools) ? view.deltaTicketId : null;
  if (mayClose && await updateRunLocalTickets(input.trace, view, fullReq, "done", "shipped-to-base-branch", unlistedDelta) > 0) result.ticketClosed = true;
  if (reviewedInPreview.length && req.projectId != null) {
    await updateLinkedTickets(input.serverChatId, view, fullReq, (l) => linkedTicketsReviewedComplete(l, reviewedInPreview), "done", "reviewed-in-preview", "selected");
  }
  result.finished = finishing;
  return result;
}
async function shippedOf(run) {
  if (shippedToBaseBranch(runTrace(run.c), { touchedFiles: run.c.touchedFiles })) return true;
  return onBaseBranch(run.req.git, run.c.touchedFiles, run.c.deltaTicketId);
}
async function holdsLinkedTicket(trace2, serverChatId, req, opts = {}) {
  if (!req.runTool) return false;
  if (localTicketsFiledInRun(trace2).length > 0) return true;
  if (serverChatId == null || !canListChatTickets(req.tools)) return opts.deltaTicketId != null;
  const listed = await listChatTickets(req, serverChatId, { note: opts.note, label: "ticket.links_unreadable", consequence: "the run holds no linked ticket to close." }, opts.listing);
  if (listed == null) return false;
  const owned = runOwnedTicketRefs(trace2, opts.deltaTicketId ?? null);
  return linkedTicketsToComplete(listed).some((t) => owned.has(t.ref));
}
async function reviewLandedChange(run) {
  const reviewer = run.req.reviewer;
  if (reviewer && run.req.git) {
    try {
      const out = await run.req.git.outgoing("");
      if (!out.unavailable) {
        const reviewed = await runReviewGate(run, out.diffHash, { repo: "", diff: out.diff ?? "", tool: "settle-close-out" });
        if (!reviewed.verdict.ok) {
          pushTrace(run.c, {
            ts: nowIso(),
            category: "message",
            label: "finish.review_gate",
            result: `The independent review did not approve (the change landed without this run pushing it): ${reviewed.verdict.reason}`
          });
        }
      }
    } catch (e) {
      pushTrace(run.c, {
        ts: nowIso(),
        category: "message",
        label: "finish.review_gate",
        result: `The settle-time review could not run: ${errorMessage(e)}`
      });
    }
  }
  return (await run.req.git?.outgoing("").catch((e) => {
    pushTrace(run.c, { ts: nowIso(), category: "message", label: "finish.review_diff", result: `The reviewed diff could not be computed: ${errorMessage(e)}` });
    return null;
  }))?.diffHash ?? null;
}
async function finishCloseOut(run, mode) {
  const { c, req } = run;
  if (req.projectId == null || !req.runTool || c.abort?.signal.aborted || !c.codeChanged) return;
  c.activity = { phase: "finishing", startedAt: Date.now(), step: 0 };
  emit(c);
  const left = budget(continuationLimits.settleMs);
  const view = settleView(c, c.runId);
  await within(left(), async () => {
    const trace2 = runTrace(c);
    const settledOnly = mode === "settled";
    const shipped = settledOnly ? false : await shippedOf(run);
    const reviewedDiffHash = shipped ? await reviewLandedChange(run) : null;
    const openPlaceholders = run.placeholderLedger.outstanding().length;
    const verified = verificationOf(run.evidence, view.touchedFiles).verified;
    let hasTicket = view.deltaTicketId != null || localTicketsFiledInRun(trace2).length > 0;
    if (!hasTicket && finishConditionMet({ shipped, verified, openPlaceholders, hasTicket: true })) {
      hasTicket = await holdsLinkedTicket(trace2, run.serverChatId, req, { deltaTicketId: view.deltaTicketId, note: view.note, listing: view.listing });
    }
    const input = {
      serverChatId: run.serverChatId,
      view,
      req,
      needsTicket: true,
      shipped,
      reviewedInPreview: settledOnly ? [] : ticketsReviewedInPreview(trace2),
      openPlaceholders,
      trace: trace2,
      evidence: run.evidence,
      reviewedDiffHash,
      verified,
      hasTicket
    };
    const result = await deterministicFinish(input, run);
    if (!settledOnly) c.closeOutFinished = result.finished;
  }, () => view.note?.({
    ts: nowIso(),
    category: "message",
    label: "run.backstop_timeout",
    args: { waitedMs: continuationLimits.settleMs },
    result: "The run's ticket bookkeeping did not finish in time; the run is settled without waiting for it."
  }), (e) => view.note?.({
    ts: nowIso(),
    category: "message",
    label: "run.backstop_failed",
    args: { error: errorMessage(e) },
    result: "The run's ticket bookkeeping failed; the run is settled without it."
  }));
  forgetChatTicketListing(c);
}
function closeOutPort(run) {
  return (_ctx, mode) => finishCloseOut(run, mode);
}

// src/runStore/shipDeltaCompletion.ts
var COMPLETION_GATE_BUDGET_MS = 2e4;
async function completionGateRefusal(run) {
  const git = run.req.git;
  if (!git || !run.c.codeChanged || !run.c.touchedFiles?.length) return null;
  const policy = policyOf(run);
  if (run.c.touchedFiles.every((f) => fileIsUnchecked({ absPath: f, isNew: false }, policy))) return null;
  let timer;
  const budget2 = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ kind: "timeout" }), COMPLETION_GATE_BUDGET_MS);
  });
  const check = async () => {
    try {
      const out = await git.outgoing("");
      const landed = outgoingUpToDate(out);
      if (landed && out.baseBranch) return { kind: "clear", why: `HEAD ${landed.head.slice(0, 7)} is already on ${landed.upstream}` };
      if (out.unavailable) {
        return out.baseBranch ? { kind: "clear", why: out.unavailable } : { kind: "unavailable", why: out.unavailable };
      }
      const mine = out.files.filter((f) => wroteThisRun(f.absPath, run.c.touchedFiles));
      if (!mine.length) return { kind: "clear", why: "none of the outgoing files were written by this run" };
      await verifyPaths(run, mine, { budgetMs: COMPLETION_GATE_BUDGET_MS - 2e3 });
      return { kind: "verdict", verdict: outgoingGate(mine, run.evidence, policyOf(run)) };
    } catch (e) {
      return { kind: "error", why: e instanceof Error ? e.message : String(e) };
    }
  };
  let outcome;
  try {
    outcome = await Promise.race([check(), budget2]);
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (outcome.kind === "verdict" && outcome.verdict.ok) return null;
  const refusal2 = outcome.kind === "verdict" ? { ok: false, error: completionBlockedAdvisory(outcome.verdict) } : outcome.kind === "clear" ? null : { ok: false, error: completionBlockedAdvisory({ ok: false, reason: completionUncheckedReason(outcome) }) };
  pushTrace(run.c, {
    ts: nowIso(),
    category: "message",
    label: "tools.completion_gate",
    args: { outcome: outcome.kind, ..."why" in outcome ? { why: outcome.why } : {} },
    result: refusal2 ? refusal2.error : "allowed"
  });
  return refusal2;
}
function completionUncheckedReason(outcome) {
  if (outcome.kind === "timeout") return `the check did not finish within ${COMPLETION_GATE_BUDGET_MS / 1e3}s, so the change is not verified.`;
  if (outcome.kind === "unavailable") return `the outgoing change could not be computed (${outcome.why}), so it is not verified.`;
  return `the ship gate could not read or verify the outgoing change (${outcome.why}). Fix the repository state and retry.`;
}
function anyFailingEvidence(run) {
  const failing = new Set(run.evidence.snapshot().flatMap((e) => e.checks.some((c) => c.outcome === "fail") ? [e.path] : []));
  if (!failing.size) return false;
  return (run.c.touchedFiles ?? []).some((f) => {
    const rel = stripLeadingDotSlash(toPosixPath(f)).toLowerCase();
    for (const p of failing) if (p === rel || p.endsWith(`/${rel}`)) return true;
    return false;
  });
}
async function deltaTicketCompletionRefusal(run, args) {
  const id = parseSyncId(args?.id);
  const deltaId = run.c.deltaTicketId;
  if (id == null || deltaId == null || id !== deltaId) return null;
  const touched = run.c.touchedFiles ?? [];
  const policy = policyOf(run);
  if (touched.length && touched.every((f) => fileIsUnchecked({ absPath: f, isNew: false }, policy))) {
    if (run.placeholderLedger.outstanding().length === 0 && !anyFailingEvidence(run)) return null;
  }
  const view = settleView(run.c, run.c.runId);
  const verification = verificationOf(run.evidence, view.touchedFiles);
  const open2 = run.placeholderLedger.outstanding().length;
  const outgoing = await run.req.git?.outgoing(repoArgOf(args));
  const diffHash = outgoing && !("unavailable" in outgoing && outgoing.unavailable) ? outgoing.diffHash : null;
  const reviewHeld = shippedReviewHeld(run, { outgoingDiffHash: diffHash });
  if (finishConditionMet({ shipped: true, verified: verification.verified && !reviewHeld, openPlaceholders: open2, hasTicket: true })) return null;
  const reason = !verification.verified ? `the run holds no passing verification for its change (${verification.reason})` : reviewHeld ? "no reviewGate-approved review of the current diff or of the change that shipped" : open2 > 0 ? `${open2} placeholder(s) are still outstanding` : "the run is not verified to have shipped";
  return { ok: false, error: `CANNOT MARK DONE \u2014 this is the run's own delta ticket (#${deltaId}): ${reason}. Finish the work and let the host close it out, or leave it in review.` };
}

// src/runStore/shipGates.ts
function upToDateOutcome(run, tool, landed) {
  const sha = landed.head.slice(0, 7);
  const on = landed.upstream || "the upstream";
  if (tool === "open_pull_request") {
    return { refusal: `${tool} refused: HEAD ${sha} is already in ${on}; there is nothing to open a PR for. Commit the change on the ticket branch (git_commit with a \`branch\`) first.` };
  }
  const mine = landed.uncommitted.filter((p) => wroteThisRun(p, run.c.touchedFiles ?? []));
  if (mine.length) {
    const shown = mine.slice(0, 5).join(", ") + (mine.length > 5 ? ", \u2026" : "");
    return { refusal: `${tool} refused: nothing committed to push \u2014 ${mine.length} touched file${mine.length === 1 ? " is" : "s are"} uncommitted (${shown}); HEAD ${sha} is already on ${on}. Commit them (git_commit), then push.` };
  }
  return landed.uncommitted.length ? { note: `${tool}: nothing to push \u2014 HEAD ${sha} is already on ${on}, so the push is a no-op (the working tree has ${landed.uncommitted.length} uncommitted change${landed.uncommitted.length === 1 ? "" : "s"} this run did not make). Do not retry.` } : { note: `${tool}: nothing to publish \u2014 HEAD ${sha} is already on ${on}, so the push is a no-op. The change has shipped; do not retry.` };
}
async function runOutgoingGate(run, repo, tool = "git_push", args) {
  const git = run.req.git;
  if (!git) return { verdict: { ok: true, unavailable: [] }, diffHash: null, gated: false };
  const pullRequest = tool === "open_pull_request";
  const { base, branch } = args ?? {};
  const ref = typeof branch === "string" && branch.trim() ? branch.trim() : void 0;
  const opts = {
    ...pullRequest ? { pullRequest: typeof base === "string" && base.trim() ? { base: base.trim() } : {} } : {},
    ...ref ? { ref } : {}
  };
  const out = await git.outgoing(repo, Object.keys(opts).length ? opts : void 0);
  const { files, diffHash, baseBranch, diff } = out;
  if (!baseBranch && !pullRequest) return { verdict: { ok: true, unavailable: [] }, diffHash, gated: false };
  const landed = outgoingUpToDate(out, ref ?? "HEAD");
  if (landed) {
    const outcome = upToDateOutcome(run, tool, landed);
    return "refusal" in outcome ? { verdict: { ok: false, reason: outcome.refusal }, diffHash, gated: true } : { verdict: { ok: true, unavailable: [] }, diffHash, gated: true, upToDate: outcome.note };
  }
  if (out.unavailable) {
    return { verdict: { ok: false, reason: `${tool} refused: not verified \u2014 ${out.unavailable}. Commit the change on a branch with an upstream (or name the pull request base) and retry.` }, diffHash, gated: true };
  }
  if (out.diffFailed) {
    return { verdict: { ok: false, reason: `${tool} refused: not verified \u2014 the diff could not be computed (${out.diffFailed}) for ${files.length} outgoing file${files.length === 1 ? "" : "s"}. Retry once git is healthy.` }, diffHash, gated: true };
  }
  if (files.length > 0 && diff !== void 0 && !diff.trim()) {
    return {
      verdict: { ok: true, unavailable: [] },
      diffHash,
      gated: true,
      upToDate: `${tool}: nothing to check \u2014 the ${files.length} outgoing file${files.length === 1 ? "" : "s"} cancel out (the net diff is empty), so no checks ran. Do not retry.`
    };
  }
  if (files.length === 0) {
    return {
      verdict: { ok: true, unavailable: [] },
      diffHash,
      gated: true,
      upToDate: `${tool}: nothing to check or push \u2014 no outgoing commits against the comparison ref, so no checks ran. Do not retry.`
    };
  }
  await verifyPaths(run, files);
  const verdict = outgoingGate(files, run.evidence, policyOf(run));
  if (!verdict.ok) return { verdict, diffHash, gated: true };
  const reviewed = await runReviewGate(run, diffHash, { repo, diff: diff ?? "", tool });
  if (!reviewed.verdict.ok) return { verdict: reviewed.verdict, diffHash, gated: true };
  return { verdict, diffHash, gated: true, advisories: reviewed.advisories };
}
var isBaseBranchPush = (name, args) => name === "git_push" && args?.allowBaseBranch === true;
function isCompleteReviewRecord(name, args) {
  if (name !== "builtin_reviews_record") return false;
  return args?.verdict === "complete";
}
async function shipGatePreflight(run, name, args) {
  if (!run.req.git) return {};
  if (isTicketCompletion(name, args)) {
    const deltaRefusal = await deltaTicketCompletionRefusal(run, args);
    if (deltaRefusal) return { refusal: deltaRefusal };
    const refusal2 = await completionGateRefusal(run);
    return refusal2 ? { refusal: refusal2 } : {};
  }
  if (name === "git_push") noteGatedPublish(run, null);
  const publish = isBaseBranchPush(name, args) || name === "open_pull_request";
  if (!publish && !isCompleteReviewRecord(name, args)) return {};
  try {
    if (publish) {
      const { verdict, diffHash, gated, advisories, upToDate } = await runOutgoingGate(run, repoArgOf(args), name, args);
      if (!verdict.ok) return { refusal: { ok: false, error: verdict.reason } };
      if (upToDate) return { evidence: upToDate };
      if (gated && name === "git_push") noteGatedPublish(run, diffHash);
      return gated ? { evidence: approvalEvidence(run, verdict.unavailable, diffHash, advisories) } : {};
    }
    const repo = repoArgOf(args);
    const out = await run.req.git.outgoing(repo);
    let approved = out.diffHash ? approvedReviewFor(run, out.diffHash) : null;
    if (!approved && run.req.reviewer && !out.unavailable && out.diffHash && (out.diff ?? "").trim()) {
      const reviewed = await runReviewGate(run, out.diffHash, { repo, diff: out.diff ?? "", tool: name });
      if (!reviewed.verdict.ok) return { refusal: { ok: false, error: reviewed.verdict.reason } };
      approved = approvedReviewFor(run, out.diffHash);
    }
    if (!approved) {
      return { refusal: { ok: false, error: `${name} refused: no independently approved review exists for the current diff.` } };
    }
    args.reviewerRef = approved.reviewerModel;
    args.evidence = evidenceSummary(run);
    return {};
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return { refusal: { ok: false, error: `${name} refused: the ship gate could not read the outgoing change (${why}). Fix the repository state and retry.` } };
  }
}
function approvalEvidence(run, unavailable, diffHash, advisories) {
  const checks = unavailable.length ? `checks passed \xB7 ${unavailable.length} check${unavailable.length === 1 ? "" : "s"} could not run here (not verified)` : "checks passed";
  const reviewer = diffHash ? approvedReviewFor(run, diffHash)?.reviewerModel : void 0;
  const head = reviewer ? `${checks} \xB7 reviewed by ${reviewer}` : checks;
  if (!advisories?.length) return head;
  return `${head} \xB7 ${advisories.length} advisory note${advisories.length === 1 ? "" : "s"} (never blocking): ${advisories.join("; ")}`;
}
async function shipGateAdvisory(run, name, args, out) {
  if (!run.req.git) return null;
  if (name === "run_command") {
    const command = args?.command;
    if (typeof command === "string") return shellPublishHint(command);
    return null;
  }
  const publishSucceeded = (name === "git_push" || name === "open_pull_request") && !isFailed2(out);
  if (publishSucceeded) {
    const repo = repoArgOf(args);
    run.c.shipReviewRounds = run.c.shipReviewRounds.filter((r) => r.repo !== repo);
  }
  if (name === "git_push") noteChangeShipped(run, publishSucceeded);
  if (name === "git_commit" && run.req.verifier && !isFailed2(out)) {
    const verdict = await outgoingEvidenceVerdict(run, repoArgOf(args));
    return verdict && !verdict.ok ? `ADVISORY (commit not refused): ${verdict.reason}` : null;
  }
  return null;
}
async function outgoingEvidenceVerdict(run, repo) {
  const git = run.req.git;
  if (!git) return void 0;
  try {
    const { files } = await git.outgoing(repo);
    await verifyPaths(run, files);
    return outgoingGate(files, run.evidence, policyOf(run));
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return { ok: false, reason: `the ship gate could not read or verify the outgoing change (${why}). Fix the repository state and retry.` };
  }
}
function isFailed2(out) {
  const o = out;
  return o != null && typeof o === "object" && o.ok === false;
}

// src/runStore/callPreflight.ts
function traceRouted(c, step, via, name) {
  pushTrace(c, {
    ts: nowIso(),
    category: "message",
    label: "tools.routed",
    args: { step, via },
    result: via === "direct" ? `Called ${name} directly (it was not advertised this turn), so it ran as a tool-router call.` : `Called ${name} through the tool router (it was not advertised directly this turn).`
  });
}
function callPreflight(run) {
  const { c, chatId, runKey, req, allTools, catalogToolNames, usedTools, readCoverage, writeLedger, placeholderLedger } = run;
  const { runTool, needsConfirm, persistence } = req;
  return async (rawCall, ctx) => {
    const iter = ctx.step;
    run.pending.forget(rawCall.id);
    let call2 = rawCall;
    {
      const aliased = resolveCallName(call2.name, toolNameSet(catalogToolNames, (n2) => n2));
      if (aliased !== call2.name) call2 = { ...call2, name: aliased };
    }
    if (isRouterTool(call2.name)) {
      const routed = handleRouterCall(allTools ?? [], call2.name, call2.args);
      if ("result" in routed) {
        pushTrace(c, {
          ts: nowIso(),
          category: "tool",
          label: call2.name,
          args: call2.args,
          result: routed.result
        });
        return { result: { data: routed.result } };
      }
      const routedArgs = routed.dispatch.args ?? {};
      call2 = { ...call2, name: routed.dispatch.name, args: routedArgs, raw: { ...call2.raw, name: routed.dispatch.name, arguments: JSON.stringify(routedArgs) } };
      traceRouted(c, iter, rawCall.name, call2.name);
    }
    if (call2.name === ASK_USER_TOOL) {
      if (run.redirectAskToDelegation) {
        run.redirectAskToDelegation = false;
        return { result: { data: { ok: false, error: undelegatedRequestNudge(catalogToolNames) } } };
      }
      if (run.pendingAskAutoAnswer !== void 0) {
        const answer2 = run.pendingAskAutoAnswer;
        run.pendingAskAutoAnswer = void 0;
        return { result: { data: { ok: true, answer: answer2 } } };
      }
      return { result: { data: { error: "ask_user needs { question, options:[{label}] } with 2+ options. Retry or answer in prose." } } };
    }
    if (call2.name === HAND_OFF_TOOL) {
      if (!offersHandOff(run.policy)) {
        const error = usedTools.has(HAND_OFF_TOOL) ? "The plan was already handed off \u2014 you are the coding model now. Implement the tasks; do not re-plan." : "This run has already started editing, so it is coding now and hand_off is closed. Implement the work directly; use spawn_agents for separate slices that own disjoint files.";
        return { result: { data: { ok: false, error } } };
      }
      const plan = parseHandOff(call2.args);
      if (typeof plan === "string") return { result: { data: { ok: false, error: plan } } };
      const clash = !run.handOffClashRefused && !run.policy.handOffForced && new Set(catalogToolNames).has(FAN_OUT_TOOL) ? planScopeClash(plan.tasks) : null;
      if (clash) {
        run.handOffClashRefused = true;
        const error = scopeClashCorrective(clash);
        pushTrace(c, { ts: nowIso(), category: "message", label: HAND_OFF_CLASH_LABEL, args: { step: iter, ...clash }, result: error });
        return { result: { data: { ok: false, error } } };
      }
      reportToPolicy(run, { type: "hand_off" });
      pushTrace(c, handOffTrace(nowIso(), ctx.step, plan.tasks.length, HAND_OFF_TOOL));
      const outcome = await executeHandOff(plan, {
        // A hand-off ticket links to this chat in its create call, stamped like a model's.
        runTool: (name, args2) => {
          stampRunChat(name, args2, run.serverChatId);
          return runTool(name, args2);
        },
        toolNames: new Set(catalogToolNames),
        // The research the coders inherit: what this planning run read and searched.
        knowledge: run.knowledge.brief(),
        // …and the goal, in the user's words: a child sees none of this conversation.
        request: run.goal,
        ...req.projectId != null ? { projectId: req.projectId } : {},
        // The host's package.json probe: a task consuming another's package is staged after it.
        ...req.isPackageDir ? { isPackageDir: req.isPackageDir } : {},
        afterCreate: async (toolName, out) => {
          if (isTicketRecordingTool(toolName) || createLinkedToChat(toolName, out)) c.ticketRecorded = true;
        },
        step: (label, args2, out, durationMs) => pushTrace(c, {
          ts: nowIso(),
          category: "tool",
          label,
          durationMs,
          args: args2,
          result: out ?? null,
          isError: isFailedToolResult(out)
        }),
        // How the plan ran — side by side, inline or mixed, and the overlap that decided it —
        // so the diagnostics report can say why tasks did not run as sub-agents.
        decided: (decision) => pushTrace(c, {
          ts: nowIso(),
          category: "message",
          label: HAND_OFF_MODE_LABEL,
          args: { step: iter, ...decision },
          result: handOffModeSentence(decision)
        }),
        postPlan: async (text2) => {
          const [msg] = await persistence.sendMessages(chatId, [{ role: "assistant", content: text2, metadata: JSON.stringify({ [MID_TURN_META_KEY]: true }) }]);
          if (!msg) return;
          recordAppended(c, msg);
          emit(c);
        },
        now: nowMs
      });
      const changed2 = codeChangesOf(HAND_OFF_TOOL, call2.args, outcome);
      if (changed2) {
        c.codeChanged = true;
        for (const f of changed2) if (!c.touchedFiles.includes(f)) c.touchedFiles.push(f);
      }
      usedTools.add(HAND_OFF_TOOL);
      run.handOffInline = outcome.mode === "inline";
      placeholderLedger.add(delegationPlaceholders(outcome));
      return { result: { data: outcome } };
    }
    const args = call2.args;
    attachDeltaToRunTicket(call2.name, args, c.deltaTicketId);
    stampRunChat(call2.name, args, run.serverChatId);
    const allowed = publishAllowed(run.shipPolicy, call2.name, args);
    if (!allowed.ok) {
      const hold = run.shipPolicy.hold;
      pushTrace(c, { ts: nowIso(), category: "tool", label: call2.name, args, result: { shipPolicy: run.shipPolicy.mode, source: run.shipPolicy.source, ...hold ? { publishHold: hold.messageNumber } : {}, note: allowed.error } });
      return { result: { data: allowed } };
    }
    const ship = await shipGatePreflight(run, call2.name, args);
    if ("refusal" in ship) {
      pushTrace(c, { ts: nowIso(), category: "tool", label: call2.name, args, result: ship.refusal, isError: true });
      return { result: { data: ship.refusal } };
    }
    const confirm = !!needsConfirm && needsConfirm({ name: call2.name, args, shipPolicy: run.shipPolicy });
    if (!confirm && ship.evidence) {
      pushTrace(c, { ts: nowIso(), category: "message", label: "ship.gate_evidence", args: { step: iter, tool: call2.name }, result: ship.evidence });
    }
    if (confirm) {
      const ok = await requestRunConfirm(runKey, { name: call2.name, args, ...ship.evidence ? { evidence: ship.evidence } : {} }, { step: iter });
      if (!ok) {
        if (call2.name === "git_push") noteGatedPublish(run, null);
        const declined = { cancelled: true, reason: "User declined this action." };
        pushTrace(c, { ts: nowIso(), category: "tool", label: call2.name, args, result: declined });
        return { result: { data: declined } };
      }
    }
    if (isDedupableRead(call2.name)) {
      if (readCoverage.isRepeat(call2.name, args)) {
        const cached2 = readCoverage.cachedResult(call2.name, args);
        if (cached2 && !stillInWorkingContext(c, cached2.anchor)) {
          const replayNote = `Replayed from this run's read cache: this exact ${call2.name} call succeeded earlier in the run, but its result was compressed out of the working context, so here it is again \u2014 served from memory, not re-read. Act on it now; do not request it again.`;
          const visit = readCoverage.record(call2.name, args);
          const target2 = visit ? visitTarget(args) : void 0;
          const revisit = visit && target2 ? revisitAdvisory(call2.name, target2, visit) : null;
          const replayed = trimToolResult(call2.name, cached2.result ?? null, {
            advisory: revisit ? `${replayNote}

${revisit}` : replayNote,
            contextWindowTokens: await run.windowFit.contextWindow?.()
          });
          run.pending.replayed(call2.id, { name: call2.name, args, result: cached2.result, served: replayed.served });
          pushTrace(c, {
            ts: nowIso(),
            category: "tool",
            label: call2.name,
            args,
            result: { replayed: true, note: replayNote },
            resultBytes: replayed.bytes,
            truncated: replayed.truncated
          });
          run.cacheStreak.served(iter);
          return { result: { data: replayed.content } };
        }
        const stub = {
          note: `Duplicate ${call2.name} call \u2014 identical arguments to an earlier call this turn, whose result is already in the conversation above. Reuse that result instead of re-reading; do not repeat it (this saves context and avoids looping).`
        };
        pushTrace(c, { ts: nowIso(), category: "tool", label: call2.name, args, result: stub });
        run.cacheStreak.served(iter);
        return { result: { data: stub } };
      }
      const covered = readCoverage.coveredRead(call2.name, args);
      if (covered) {
        const visit = readCoverage.record(call2.name, args);
        const target2 = visit ? visitTarget(args) : void 0;
        const revisit = visit && target2 ? revisitAdvisory(call2.name, target2, visit) : null;
        const note = revisit ? `${covered.note}

${revisit}` : covered.note;
        if (covered.cached && !stillInWorkingContext(c, covered.cached.anchor)) {
          const requested = requestedReadWindow(covered.cached.result ?? null, covered.start, covered.end);
          const replayed = trimToolResult(call2.name, requested, { advisory: note, contextWindowTokens: await run.windowFit.contextWindow?.() });
          run.pending.replayed(call2.id, { name: call2.name, args, result: requested, served: replayed.served });
          pushTrace(c, {
            ts: nowIso(),
            category: "tool",
            label: call2.name,
            args,
            result: { covered: true, replayed: true, note },
            resultBytes: replayed.bytes,
            truncated: replayed.truncated
          });
          run.cacheStreak.served(iter);
          return { result: { data: replayed.content } };
        }
        const stub = { note };
        pushTrace(c, { ts: nowIso(), category: "tool", label: call2.name, args, result: { covered: true, note } });
        run.cacheStreak.served(iter);
        return { result: { data: stub } };
      }
      const derived = readCoverage.derivedSearch(call2.name, args);
      if (derived) {
        const visit = readCoverage.record(call2.name, args);
        const target2 = visit ? visitTarget(args) : void 0;
        const revisit = visit && target2 ? revisitAdvisory(call2.name, target2, visit) : null;
        const served = trimToolResult(call2.name, derived, { advisory: revisit, contextWindowTokens: await run.windowFit.contextWindow?.() });
        run.pending.replayed(call2.id, { name: call2.name, args, result: derived });
        pushTrace(c, {
          ts: nowIso(),
          category: "tool",
          label: call2.name,
          args,
          result: { derived: true, note: derived.note },
          resultBytes: served.bytes,
          truncated: served.truncated
        });
        return { result: { data: served.content } };
      }
    } else {
      if (writeLedger.isRepeat(call2.name, args)) {
        const note = repeatedWriteNote(call2.name, String(args.path ?? "").trim());
        pushTrace(c, { ts: nowIso(), category: "message", label: "tools.repeat_write_guard", args: { step: iter, tool: call2.name }, result: note });
        pushTrace(c, { ts: nowIso(), category: "tool", label: call2.name, args, result: { skipped: true, note } });
        run.cacheStreak.served(iter);
        return { result: { data: { ok: true, applied: false, unchanged: true, note } } };
      }
      readCoverage.invalidate(call2.name, args);
    }
    return call2 === rawCall ? void 0 : { rewrite: call2 };
  };
}

// src/runStore/postEditDiagnostics.ts
var EDIT_TOOLS = /* @__PURE__ */ new Set(["edit_file", "write_file"]);
var NOTE_ERRORS = 5;
function succeeded(data) {
  return !(data && typeof data === "object" && data.ok === false);
}
async function postEditDiagnostics(call2, verifier) {
  if (!verifier || !EDIT_TOOLS.has(call2.name) || !succeeded(call2.result)) return null;
  const paths = editedPathsOf(call2.name, call2.args);
  if (!paths.length) return null;
  let record;
  try {
    record = await verifier.diagnostics(paths);
  } catch {
    return null;
  }
  if (!record || record.outcome !== "fail") return null;
  return postEditNote(record);
}
function postEditNote(record) {
  const lines = record.findings.slice(0, NOTE_ERRORS).map((f) => `- ${f}`);
  const more = record.findings.length > NOTE_ERRORS ? `
- \u2026and ${record.findings.length - NOTE_ERRORS} more` : "";
  return `Post-edit check FAILED (${record.name}${record.exitCode != null ? `, exit ${record.exitCode}` : ""}) \u2014 fix this before building on it:
${lines.join("\n")}${more}`;
}

// src/runStore/postEditStructure.ts
var BALANCE_TOOLS = /* @__PURE__ */ new Set(["edit_file"]);
function succeeded2(data) {
  return !(data && typeof data === "object" && data.ok === false);
}
function bracketBalanceNote(call2) {
  if (!BALANCE_TOOLS.has(call2.name) || !succeeded2(call2.result)) return null;
  const lines = [];
  for (const e of editedFilesOf(call2.name, call2.args)) {
    if (e.before === void 0 || e.after === void 0) continue;
    const delta = bracketDelta(e.before, e.after, e.path);
    if (changesBalance(delta)) lines.push(`- ${e.path}: ${describeBracketDelta(delta, "glyph")} (new_string vs old_string)`);
  }
  if (!lines.length) return null;
  return `Post-edit check FAILED (bracket balance) \u2014 the replacement changed the bracket balance of the text it replaced, so the file is likely unparseable. Read the edited lines and fix this before building on it:
${lines.join("\n")}`;
}
async function postEditNotes(call2, verifier) {
  const notes2 = [
    bracketBalanceNote(call2),
    ...await Promise.all([postEditDiagnostics(call2, verifier), replacementAntiPatternNote(call2)])
  ].filter((note) => !!note);
  return notes2.length ? notes2.join("\n\n") : null;
}

// src/runStore/callRunner.ts
function declineMalformedCall(run, call2) {
  const truncated = run.lastTurnInterruption === "truncated";
  const declined = malformedCallOutcome(call2, truncated);
  if (!declined) return void 0;
  pushTrace(run.c, {
    ts: nowIso(),
    category: "error",
    isError: true,
    durationMs: 0,
    label: malformedCallLabel(call2.name, truncated),
    args: { arguments: String(call2.raw?.arguments ?? "").slice(0, 200) },
    result: declined
  });
  return { data: declined, isError: true };
}
function callRunner(run) {
  const { c, chatId, req, readCoverage, failures, writeLedger, placeholderLedger } = run;
  const { runTool } = req;
  return async (call2, ctx) => {
    const iter = ctx.step;
    const args = call2.args;
    const declined = declineMalformedCall(run, call2);
    if (declined) return declined;
    const isReadTool = isDedupableRead(call2.name);
    const toolStart = nowMs();
    const live = toolActivity(call2.name, args, iter, Date.now());
    run.pending.begin(call2.id, live);
    setActivity(c, live);
    if (!runTool) throw new Error("tool call without a tool runner");
    let out;
    try {
      out = await runToolInterruptibly(runTool, run.runKey, c.abort?.signal, call2.name, withObservedModel(chatId, call2.name, args));
    } catch (e) {
      const message = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      out = { ok: false, error: message };
      const repeat = failureAdvisoryFor(run, call2.name, args, out, iter);
      if (!isReadTool) writeLedger.record(call2.name, args, { ok: false, unscoped: isUnscopedMutation(call2.name, args) });
      run.pending.ran(call2.id, { out, toolStart, isReadTool, threw: true });
      return { data: repeat ? withAdvisory(out, repeat) : out, isError: true };
    } finally {
      setActivity(c, run.pending.end(call2.id) ?? betweenTurnsActivity(iter, Date.now()));
    }
    const changed2 = codeChangesOf(call2.name, args, out);
    if (changed2) {
      const first = !c.codeChanged;
      c.codeChanged = true;
      for (const f of changed2) if (!c.touchedFiles.includes(f)) c.touchedFiles.push(f);
      if (first && !c.ticketRecorded && req.projectId != null && req.runTool) {
        await recordCodeChangeTicket(run.serverChatId, c, req, "open").catch(() => {
        });
      }
    }
    if (isTicketRecordingTool(call2.name) || createLinkedToChat(call2.name, out)) c.ticketRecorded = true;
    let advisory = null;
    if (!isReadTool) writeLedger.record(call2.name, args, { ok: !isFailedToolResult(out), unscoped: isUnscopedMutation(call2.name, args) });
    if (isFailedToolResult(out)) {
      advisory = failureAdvisoryFor(run, call2.name, args, out, iter);
    } else {
      failures.clear(call2.name, args);
      const placeholders = placeholdersWritten(call2.name, args);
      if (placeholders.length) {
        pushTrace(c, placeholderTraceEvent(call2.name, placeholders, nowIso()));
        advisory = placeholderAdvisory(placeholders);
      }
      if (isCodeChangeTool(call2.name)) placeholderLedger.record(call2.name, args, placeholders);
      if (isDelegationTool(call2.name)) placeholderLedger.add(delegationPlaceholders(out));
      if (isTicketCompletion(call2.name, args)) {
        const placeholderWarning = completionAdvisory(placeholderLedger.outstanding());
        const events = c.trace;
        const isOnBaseBranch = shippedToBaseBranch(events);
        const canComplete = canCompleteTicket(isOnBaseBranch, false, { wroteCodeThisRun: c.codeChanged });
        if (!canComplete) {
          const said = markedDoneOffBaseAdvisory();
          pushTrace(c, { ts: nowIso(), category: "message", label: "tools.completion_guard", args: { tool: call2.name, isOnBaseBranch }, result: said });
          advisory = said;
        } else if (placeholderWarning) {
          pushTrace(c, { ts: nowIso(), category: "message", label: "tools.completion_guard", args: { tool: call2.name, open: placeholderLedger.outstanding() }, result: placeholderWarning });
          advisory = placeholderWarning;
        }
      }
      if (isReadTool) {
        const visit = readCoverage.record(call2.name, args);
        const target2 = visit ? visitTarget(args) : void 0;
        advisory = visit && target2 ? revisitAdvisory(call2.name, target2, visit) : null;
        if (advisory) {
          pushTrace(c, {
            ts: nowIso(),
            category: "message",
            label: "tools.revisit_guard",
            args: { step: iter, tool: call2.name, target: target2, visits: visit.count },
            result: advisory
          });
        }
      }
    }
    const delegate = earlyDelegationAdvisory(run, call2.name, args, isReadTool, iter);
    if (delegate) advisory = advisory ? `${advisory}

${delegate}` : delegate;
    if (!isReadTool) {
      const notes2 = await postEditNotes({ name: call2.name, args, result: out }, req.verifier);
      if (notes2) advisory = advisory ? `${advisory}

${notes2}` : notes2;
      const ship = await shipGateAdvisory(run, call2.name, args, out);
      if (ship) advisory = advisory ? `${advisory}

${ship}` : ship;
    }
    const contextWindowTokens = await run.windowFit.contextWindow?.();
    const trimmedOut = trimToolResult(call2.name, out ?? null, { advisory, contextWindowTokens });
    run.pending.ran(call2.id, { out, toolStart, isReadTool, threw: false, bytes: trimmedOut.bytes, truncated: trimmedOut.truncated, served: trimmedOut.served });
    return { data: trimmedOut.content, observedData: out, isError: isFailedToolResult(out) };
  };
}

// src/runStore/callPostStep.ts
function callPostStep(run) {
  const { c, readCoverage, usedTools } = run;
  return (call2, _result, row) => {
    const pending = run.pending.take(call2.id);
    if (pending?.kind === "replay") {
      const { replay } = pending;
      readCoverage.cacheResult(replay.name, replay.args, { result: replay.result, ...replay.served !== void 0 ? { served: replay.served } : {}, anchor: row });
      return void 0;
    }
    if (!pending) return void 0;
    const { ran } = pending;
    run.cacheStreak.ran();
    const args = call2.args;
    if (ran.threw) {
      pushTrace(c, { ts: nowIso(), category: "tool", label: call2.name, durationMs: nowMs() - ran.toolStart, args, result: ran.out, isError: true });
      return void 0;
    }
    if (ran.isReadTool && !isFailedToolResult(ran.out)) {
      readCoverage.cacheResult(call2.name, args, { result: ran.out ?? null, ...ran.served !== void 0 ? { served: ran.served } : {}, anchor: row });
    } else if (!isFailedToolResult(ran.out)) {
      recordShellFileRead(readCoverage, call2.name, args, ran.out, ran.truncated !== true, row);
    }
    pushTrace(c, {
      ts: nowIso(),
      category: "tool",
      label: call2.name,
      durationMs: nowMs() - ran.toolStart,
      args,
      result: ran.out ?? null,
      isError: isFailedToolResult(ran.out),
      resultBytes: ran.bytes,
      truncated: ran.truncated
    });
    usedTools.add(call2.name);
    if (!isFailedToolResult(ran.out)) run.knowledge.record(call2.name, args);
    return void 0;
  };
}

// src/run/progressLine.ts
var WRITE_TOOL_KINDS = /* @__PURE__ */ new Map([
  ["write_file", "create"],
  ["write", "create"],
  ["create", "create"],
  ["edit_file", "edit"],
  ["edit", "edit"],
  ["apply_patch", "edit"],
  ["delete_file", "delete"],
  ["delete", "delete"]
]);
function pathOf(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return void 0;
  const direct = args.path;
  if (typeof direct === "string" && direct.trim()) return direct.trim();
  const edits = args.edits;
  if (Array.isArray(edits)) {
    for (const e of edits) {
      const p = e?.path;
      if (typeof p === "string" && p.trim()) return p.trim();
    }
  }
  return void 0;
}
function isCheckCall(label, args) {
  return /tsc|typecheck|type-check|vitest|jest|mocha|\.test\.|\.spec\.|\btest\b|\btests\b|lint/i.test(`${label} ${JSON.stringify(args ?? {})}`);
}
function isGlobalTypecheck(label, args) {
  const text2 = `${label} ${JSON.stringify(args ?? {})}`.toLowerCase();
  if (!/tsc|typecheck|type-check/.test(text2)) return false;
  return !/\b(grep|vitest|jest|mocha|test|spec)\b/.test(text2);
}
function isTestRunCall(label, args) {
  const text2 = `${label} ${JSON.stringify(args ?? {})}`;
  return /vitest|jest|mocha|\.test\.|\.spec\.|\btest\b|\btests\b/i.test(text2) && !/tsc|typecheck|type-check/i.test(text2);
}
function baseOf(path) {
  const base = toPosixPath(path).split("/").pop() ?? path;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(0, dot) : base;
}
function mentionText(ev) {
  return `${ev.label} ${JSON.stringify(ev.args ?? {})} ${typeof ev.result === "string" ? ev.result : JSON.stringify(ev.result ?? {})}`;
}
function computeProgressLine(trace2) {
  const files = /* @__PURE__ */ new Map();
  const checkCalls = [];
  trace2.forEach((ev, step) => {
    if (ev.category === "tool") {
      const kind = WRITE_TOOL_KINDS.get(ev.label);
      if (kind) {
        if (ev.isError) return;
        const path = pathOf(ev.args);
        if (path) files.set(path, { path, kind, at: step });
        return;
      }
      if (!ev.isError && isCheckCall(ev.label, ev.args)) {
        const text2 = mentionText(ev);
        const typecheck = /tsc|typecheck|type-check/i.test(`${ev.label} ${JSON.stringify(ev.args ?? {})}`);
        checkCalls.push({ at: step, text: text2, typecheck, globalTypecheck: isGlobalTypecheck(ev.label, ev.args), testRun: isTestRunCall(ev.label, ev.args) });
      }
      return;
    }
    if (ev.category === "message" && /diagnostics/i.test(ev.label) && ev.args && typeof ev.args === "object") {
      const a = ev.args;
      if (typeof a.path === "string" && a.path.trim()) {
        const text2 = mentionText(ev);
        checkCalls.push({ at: step, text: text2, typecheck: /tsc|typecheck|type-check/i.test(text2), globalTypecheck: false, testRun: false });
      }
    }
  });
  for (const [path, st] of files) if (st.kind === "delete") files.delete(path);
  const changed2 = [...files.values()];
  if (changed2.length === 0) return "";
  const checksFor = (st) => checkCalls.filter((c) => c.at >= st.at);
  const mentions = (c, st) => c.text.includes(st.path) || c.text.includes(baseOf(st.path));
  const isChecked = (st) => checksFor(st).some((c) => mentions(c, st));
  const hasTypecheck = (st) => checksFor(st).some((c) => c.globalTypecheck || c.typecheck && mentions(c, st));
  const hasTestRunMention = (st) => checksFor(st).some((c) => c.testRun && mentions(c, st));
  const isSourceLike = (p) => /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|py|rs|go|java|rb|php|cs|cpp|c|h|hpp|swift|kt|swift)$/i.test(p);
  const typecheckNeeds = [];
  const testNeeds = [];
  for (const st of [...changed2].sort((a, b) => a.path.localeCompare(b.path))) {
    if (!hasTypecheck(st)) typecheckNeeds.push(`${st.path} not typechecked`);
    if (st.kind === "create" && isSourceLike(st.path) && !isTestPath(st.path) && !hasTestRunMention(st)) {
      testNeeds.push(`test for ${st.path.split(/[\\/]/).pop()}`);
    }
  }
  const checked = changed2.filter(isChecked).length;
  const base = `${changed2.length} files changed \xB7 ${checked} checked`;
  const needs = [...testNeeds, ...typecheckNeeds];
  return needs.length === 0 ? base : `${base} \xB7 push needs: ${needs.join("; ")}`;
}

// src/run/readLedgerSection.ts
var READ_LEDGER_MAX_FILES = 40;
var READ_LEDGER_HEADER = "Files already in your context this run \u2014 a file marked unchanged is still above you: do not read it again, act on it.";
var STATE_TEXT = {
  unchanged: "unchanged",
  changed: "changed since (by this run)",
  unknown: "may have changed (a shell command ran since)"
};
function objectOf(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}
function positiveInt(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
}
function changedPaths(args) {
  const a = objectOf(args);
  if (!a) return [];
  const out = [];
  for (const key of ["path", "file", "filePath"]) {
    if (typeof a[key] === "string" && a[key].trim()) out.push(normalizeRelPathKey(a[key]));
  }
  for (const list of [a.edits, a.paths]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const p = typeof item === "string" ? item : item?.path;
      if (typeof p === "string" && p.trim()) out.push(normalizeRelPathKey(p));
    }
  }
  return out;
}
function isRanRead(data) {
  if (!data) return false;
  if (data.covered === true || data.replayed === true || data.skipped === true || data.derived === true) return false;
  return data.ok === true || typeof data.content === "string" || Array.isArray(data.files);
}
function servedSpan(entry, args, trimmed) {
  const content = typeof entry.content === "string" ? entry.content : "";
  if (!content) return null;
  const start = positiveInt(entry.offset) ?? positiveInt(args.offset) ?? 1;
  if (trimmed) return { start, end: null };
  const body = content.endsWith("\n") ? content.slice(0, -1) : content;
  let end = start + Math.max(1, body.split("\n").length) - 1;
  const total = positiveInt(entry.totalLines);
  if (entry.truncated !== true && total !== null && total >= start) end = total;
  return { start, end };
}
function mergeSpans(spans) {
  const known = spans.filter((s) => s.end !== null).sort((a, b) => a.start - b.start);
  const merged = [];
  for (const span of known) {
    const last = merged.at(-1);
    if (last && span.start <= last.end + 1) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  const open2 = spans.filter((s) => s.end === null && !merged.some((m) => s.start >= m.start && s.start <= m.end));
  const firstOpen = /* @__PURE__ */ new Map();
  for (const s of open2) firstOpen.set(s.start, s);
  return [...merged, ...firstOpen.values()].sort((a, b) => a.start - b.start);
}
function rangesText(spans) {
  const merged = mergeSpans(spans);
  const known = merged.filter((s) => s.end !== null).map((s) => s.start === s.end ? `${s.start}` : `${s.start}\u2013${s.end}`);
  const open2 = merged.filter((s) => s.end === null).map((s) => `from line ${s.start} (window trimmed)`);
  return [known.length > 0 ? `lines ${known.join(", ")}` : "", ...open2].filter(Boolean).join(", ");
}
function ledgerOf(trace2) {
  const files = /* @__PURE__ */ new Map();
  const noteRead = (path, at, span) => {
    const prior = files.get(path);
    const fresh = !prior || prior.state !== "unchanged";
    const entry = fresh ? { path, spans: [], state: "unchanged", at, failed: false } : prior;
    entry.at = at;
    entry.failed = false;
    if (span) entry.spans.push(span);
    files.set(path, entry);
  };
  const noteFailure = (path, at) => {
    const prior = files.get(path);
    files.set(path, { path, spans: prior?.spans ?? [], state: prior?.state ?? "unchanged", at, failed: true });
  };
  trace2.forEach((ev, at) => {
    if (ev.category !== "tool") return;
    if (ev.label === "read_file") {
      const args = objectOf(ev.args) ?? {};
      const data = objectOf(ev.result);
      const trimmed = ev.truncated === true;
      const singles = singleReadsOf("read_file", args);
      if (singles) {
        if (ev.isError || data?.ok === false) {
          for (const s of singles) if (typeof s.path === "string") noteFailure(normalizeRelPathKey(s.path), at);
          return;
        }
        if (!isRanRead(data)) return;
        const entries = perFileResults(data) ?? [];
        singles.forEach((single, i) => {
          if (typeof single.path !== "string") return;
          const path2 = normalizeRelPathKey(single.path);
          const entry = objectOf(entries[i]);
          if (!entry || entry.ok === false) noteFailure(path2, at);
          else noteRead(path2, at, servedSpan(entry, single, trimmed));
        });
        return;
      }
      const raw = typeof args.path === "string" ? args.path : "";
      if (!raw.trim()) return;
      const path = normalizeRelPathKey(raw);
      if (ev.isError || data?.ok === false) {
        noteFailure(path, at);
        return;
      }
      if (!isRanRead(data)) return;
      noteRead(path, at, typeof args.key === "string" ? null : servedSpan(data, args, trimmed));
      return;
    }
    if (isUnscopedMutation(ev.label, ev.args)) {
      for (const entry of files.values()) if (entry.state === "unchanged") entry.state = "unknown";
      return;
    }
    if (isCodeChangeTool(ev.label) && !ev.isError) {
      for (const path of changedPaths(ev.args)) {
        const entry = files.get(path);
        if (entry) entry.state = "changed";
      }
    }
  });
  return [...files.values()].filter((f) => !f.failed).sort((a, b) => b.at - a.at).slice(0, READ_LEDGER_MAX_FILES);
}
function readLedgerSection(trace2) {
  const files = ledgerOf(trace2);
  if (files.length === 0) return "";
  const lines = files.map((f) => {
    const ranges = rangesText(f.spans);
    return `- ${[f.path, ranges, STATE_TEXT[f.state]].filter(Boolean).join(" \xB7 ")}`;
  });
  return [READ_LEDGER_HEADER, ...lines].join("\n");
}

// src/run/brainTurnTail.ts
function progressLine(run, tools) {
  if (tools <= 0) return "";
  return computeProgressLine(runTrace(run.c));
}
function runBrief(run, tools) {
  const brief = tools > 0 ? run.knowledge.brief() ?? "" : "";
  const reads = tools > 0 ? readLedgerSection(runTrace(run.c)) : "";
  const progress = progressLine(run, tools);
  return [brief, reads, progress].map((section) => section.trim()).filter(Boolean).join("\n\n");
}
function withRunBrief(run, menu) {
  const ledger = runBrief(run, (menu?.tools ?? run.allTools ?? []).length);
  const sections = [ledger, ...menu?.tail ?? []].map((section) => (section ?? "").trim()).filter(Boolean);
  if (sections.length === 0) return menu;
  return { ...menu ?? {}, tail: [sections.join("\n\n")] };
}

// src/run/brainTurnMenu.ts
async function brainTurnMenu(run, env, catalogSize) {
  if (env.forced) return env.forced;
  const selected = await env.select();
  if (catalogSize > roleToolLimit(run.policy.phase)) {
    pushTrace(run.c, {
      ts: nowIso(),
      category: "message",
      label: "tools.selected",
      args: { step: env.step },
      result: `${selected.length} of ${catalogSize} tools advertised this turn (nothing trimmed \u2014 the full catalog was offered; ${run.usedTools.size} pinned from earlier calls)`
    });
    return { tools: [...selected, ...routerToolSpecs(catalogSize)] };
  }
  return { tools: selected };
}

// src/run/brainPlatformTools.ts
function kernelCall(run, id, name, args, step, rawArguments) {
  const raw = { id, name, arguments: rawArguments ?? JSON.stringify(args) };
  return { call: { id, name, args, raw, malformed: rawArguments !== void 0 }, ctx: { step, messages: run.convo } };
}
function vocabularyOf(names) {
  return [...localToolsIn(names), ...studioToolsIn(names), ...memoryToolsIn(names), ...skillToolsIn(names)];
}
function unnamedVocabulary(run) {
  const named = /* @__PURE__ */ new Set([...run.promptTools.system, ...run.promptTools.turn, ...run.promptTools.obligation ?? []]);
  return new Set(vocabularyOf(run.catalogToolNames).filter((n2) => !named.has(n2)));
}
function promptOnlyNamed(run) {
  if (!canChangeCodeHere(run.catalogToolNames)) return /* @__PURE__ */ new Set();
  const { system, turn, contract, obligation = [] } = run.promptTools;
  const kept = /* @__PURE__ */ new Set([...turn, ...contract, ...obligation, ...vocabularyOf(run.catalogToolNames), ASK_USER_TOOL, HAND_OFF_TOOL]);
  return new Set(system.filter((n2) => !kept.has(n2)));
}
function surfaceRequired(run, naming) {
  const base = isCappedToolRole(run.policy.phase) ? run.alwaysAdvertised.filter((n2) => !naming().unnamed.has(n2) && !naming().promptOnly.has(n2)) : run.alwaysAdvertised;
  return new Set(offersHandOff(run.policy) && run.canAskUser ? [...base, HAND_OFF_TOOL] : base);
}
function selectionPins(run, roleKeep, required) {
  const role = run.policy.phase;
  const conversation = run.conversationPinnedTools ?? [];
  const capKeeps = isCappedToolRole(role) && conversation.length > 0 ? new Set(roleCappedSelection(role, run.catalogToolNames, roleKeep, required).required) : void 0;
  const kept = capKeeps ? conversation.filter((n2) => capKeeps.has(n2)) : conversation;
  return [.../* @__PURE__ */ new Set([...kept, ...run.usedTools])];
}
function brainPlatformTools(run) {
  let naming;
  const named = () => naming ??= { unnamed: unnamedVocabulary(run), promptOnly: promptOnlyNamed(run) };
  let cappedMenu;
  const traceUnadvertised = (raw, step) => {
    const name = resolveCallName(raw, toolNameSet(run.catalogToolNames, (n2) => n2));
    if (!cappedMenu || cappedMenu.step !== step || cappedMenu.names.has(name) || isRouterTool(name) || !run.catalogToolNames.includes(name)) return;
    traceRouted(run.c, step, "direct", name);
  };
  const before = callPreflight(run);
  const dispatch = callRunner(run);
  const after = callPostStep(run);
  const ran = /* @__PURE__ */ new Map();
  const prepared = /* @__PURE__ */ new Map();
  return {
    toolRowAppended(row) {
      const id = row.tool_call_id;
      const done = id ? ran.get(id) : void 0;
      if (!done || !id) return;
      ran.delete(id);
      void after(done.call, { data: done.result.data, ...done.result.isError ? { isError: true } : {} }, row, done.ctx);
    },
    tools: {
      closed: true,
      ...run.req.hostEnforcesGovernance ? { governanceAfterRewrite: true } : {},
      // The Brain's read coverage (`callPreflight`'s exact-repeat, covered-window and replay answers, `callPostStep`'s cache) is
      // the run's one: the agent's own would answer a repeat first, in its own wording and shape.
      readsCovered: true,
      verbatimText: true,
      schemas: () => {
        const catalog = run.allTools ?? [];
        const conversational = run.canAskUser ? [ASK_USER_TOOL_SPEC] : [];
        const names = new Set(catalog.map((t) => t.function.name));
        return [...catalog, ...conversational.filter((t) => !names.has(t.function.name))];
      },
      get selection() {
        const required = surfaceRequired(run, named);
        const roleKeep = studioToolsIn(run.catalogToolNames);
        return { query: run.requestQuery, limit: DEFAULT_TOOL_LIMIT, capRequired: true, role: run.policy.phase, roleKeep, rank: (tools, query) => relevantTools(tools, query), pinned: selectionPins(run, roleKeep, required), required };
      },
      // ONE cap on a result: the Brain's own, applied inside `callRunner` (`trimToolResult`, by LINE, sized to the serving
      // model's window). The agent's per-tool cap would cut the already budgeted text a second time and drop its paging fields.
      resultCap: () => Number.MAX_SAFE_INTEGER,
      // No `handsOff`: `hand_off` reports itself to the model policy inside `callPreflight` (through the run's view), and a
      // call the agent hands off first would find the plan already closed.
      turn: async (env) => {
        const menu = withRunBrief(run, await brainTurnMenu(run, env, run.allTools?.length ?? 0));
        cappedMenu = isCappedToolRole(run.policy.phase) && menu?.tools ? { step: env.step, names: new Set(menu.tools.map((t) => t.function.name)) } : void 0;
        return menu;
      },
      // A3's detector is the agent's (`GuardPorts.progress`, `brainProgressPorts.ts`): it judges the turn when its calls have all run.
      // The turn's step, as the kernel numbers it: the router, the hand-off, the confirm gate, the guards, the activity line and the
      // no-progress streak (`CacheServedStreak` counts distinct TURNS) all stamp it, so it is not a per-call counter.
      // The runner is the Brain's own and watches the person's steers itself (`callRunner`'s `runToolInterruptibly`): a foreground command
      // a steer stops, and a wait it cuts short, come back already encoded and counted as the failed step they are.
      watchesItself: true,
      // The preflight (router, `ask_user`, `hand_off`, confirm gate, dedupe) runs where the loop runs it: ahead of the dispatch, not raced
      // against the person's Stop. A Stop pressed during a hand-off waits for it to end, so its tickets and children are on the trace.
      async preflight(raw, { step }) {
        const { call: call2, ctx } = kernelCall(run, raw.id, raw.name, raw.malformed ? {} : raw.args, step, raw.malformed ? raw.arguments : void 0);
        const pre = await before(call2, ctx);
        if (pre && "result" in pre) {
          ran.set(raw.id, { call: call2, result: pre.result, ctx });
          return { result: pre.result };
        }
        traceUnadvertised(raw.name, step);
        const target2 = pre && "rewrite" in pre ? pre.rewrite : call2;
        prepared.set(raw.id, { call: target2, ctx });
        return pre && "rewrite" in pre ? { rewrite: { name: target2.name, args: target2.args } } : void 0;
      },
      async execute(name, args, env) {
        const id = env.callId ?? `brain-${env.step}-${ran.size + 1}`;
        let held = prepared.get(id);
        prepared.delete(id);
        let early;
        if (!held) {
          const fresh = kernelCall(run, id, name, args, env.step);
          const pre = await before(fresh.call, fresh.ctx);
          if (pre && "result" in pre) early = pre.result;
          else traceUnadvertised(name, env.step);
          held = { call: pre && "rewrite" in pre ? pre.rewrite : fresh.call, ctx: fresh.ctx };
        }
        const result = early ?? await dispatch(held.call, held.ctx);
        ran.set(id, { call: held.call, result, ctx: held.ctx });
        return result;
      },
      // A call whose arguments never parsed was already answered by the preflight where it has a corrective of its own (an `ask_user`, a
      // `hand_off`); any other is declined by the shared decline and its trace step. The progress detector sees it either way.
      malformed: {
        roundDirective: () => "",
        answer(raw, { step }) {
          const held = prepared.get(raw.id) ?? kernelCall(run, raw.id, raw.name, {}, step, raw.arguments);
          prepared.delete(raw.id);
          const result = declineMalformedCall(run, held.call);
          ran.set(raw.id, { call: held.call, result, ctx: held.ctx });
          return result;
        }
      }
    }
  };
}

// src/run/brainFold.ts
import { summarizeTranscript as summarizeTranscript4 } from "@seanhogg/builderforce-memory/working";

// src/run/runMessages.ts
var imagePart = (part) => ({ type: "image", url: part.image_url.url, ...part.image_url.detail ? { detail: part.image_url.detail } : {} });
var imageContent = (part) => ({ type: "image_url", image_url: { url: part.url, ...part.detail ? { detail: part.detail } : {} } });
function imagePartsOf(content) {
  return typeof content === "string" ? [] : content.flatMap((part) => part.type === "image_url" ? [imagePart(part)] : []);
}
function withImages(text2, parts) {
  const all = parts ?? [];
  if (all.some((part) => part.type === "text")) {
    return all.flatMap((part) => part.type === "text" ? [{ type: "text", text: part.text }] : part.type === "image" ? [imageContent(part)] : []);
  }
  const images = all.flatMap((part) => part.type === "image" ? [imageContent(part)] : []);
  return images.length > 0 ? [{ type: "text", text: text2 }, ...images] : text2;
}
function toRunMessage(row) {
  const r = row;
  const content = contentText(r.content);
  if (r.role === "tool") return { role: "tool", content, ...r.tool_call_id ? { toolCallId: r.tool_call_id } : {} };
  if (r.role === "assistant" && r.tool_calls?.length) {
    return { role: "assistant", content, toolCalls: r.tool_calls.map((tc) => ({ id: tc.id, name: tc.function.name, arguments: tc.function.arguments })) };
  }
  const parts = typeof r.content === "string" || !r.content.some((p) => p.type === "image_url") ? [] : r.content.map((p) => p.type === "image_url" ? imagePart(p) : { type: "text", text: p.text });
  return { role: r.role, content, ...parts.length > 0 ? { parts } : {} };
}

// src/run/brainFold.ts
function brainCompaction(run) {
  const { c, systemPrompt, req } = run;
  const stream = req.runId ? (options) => req.stream({
    ...options,
    metadata: {
      ...options.metadata,
      runId: req.runId,
      guestTurnId: run.metadata.guestTurnId,
      guestTurnInput: run.metadata.guestTurnInput
    }
  }) : req.stream;
  const bound = req.excludeModelsBinding ? [...req.excludeModels ?? []] : [];
  const summaryModel = () => {
    const asked = run.policy.model;
    return asked && bound.includes(asked) ? void 0 : asked;
  };
  const summaryStream = bound.length ? (options) => stream({ ...options, excludeModels: [...bound] }) : stream;
  let saved = 0;
  return {
    savedTokens: () => saved,
    options: { history: {
      state: c,
      systemPrompt,
      signal: c.abort?.signal,
      summarize: (messages, signal) => summarizeTranscript4(streamSummaryCompletion(summaryStream, summaryModel(), req.onDeviceTasks), messages, signal),
      // The state above is Brain-owned. Memory preserves its native rows and creates only plain text summary rows.
      toRunMessage: (row) => toRunMessage(row),
      recordFold: (fold) => recordFold(run, fold),
      savedTokens: (tokens) => {
        saved = tokens;
      },
      activity: (step) => setActivity(c, contextFoldActivity(step, Date.now())),
      timeout: (step, waitedMs, messages) => pushTrace(c, {
        ts: nowIso(),
        category: "message",
        label: "context.fold_timeout",
        args: { step, waitedMs, messages },
        result: "The context summary did not finish in time; this run goes on with the most recent history instead."
      }),
      error: (step, messages, reason) => pushTrace(c, {
        ts: nowIso(),
        category: "message",
        label: "context.fold_error",
        args: { step, messages },
        result: `The context summary failed: ${reason instanceof Error ? reason.message : String(reason)}. This run goes on with the most recent history instead.`
      })
    } }
  };
}

// src/run/brainProgressPorts.ts
function isReadOnlyCall(tool, args) {
  return isDedupableRead(tool) || isReadOnlyShellCall(tool, args) || isRouterTool(tool);
}
function brainGuardPorts(run) {
  return {
    progress: {
      isReadOnly: isReadOnlyCall,
      isUnscopedMutation,
      isPlatformProgress: isMutatingPlatformTool,
      // Only a run asked for a CHANGE trips on a read-only streak — a review reads and answers.
      expectsChange: () => asksForChange(run.userRequest),
      // A child's report delivered to the inbox (not through `wait_agents`): its files and outcome reach the detector as data.
      childReports: () => run.childReports.splice(0),
      facts: {
        budgeted: () => budgeted(run),
        codeChanged: () => run.c.codeChanged,
        progressed: () => progressed(run),
        canAskUser: () => run.canAskUser,
        // The tools the work-linking directive declares as obligations: a finish may offer ONLY these (VS Code chat #157440).
        obligationTools: () => run.promptTools?.obligation ?? []
      },
      turns: { handOffTool: HAND_OFF_TOOL, askTool: ASK_USER_TOOL, recordTurns: FINISH_RECORD_TURNS, reportBlocker: true }
    },
    onEvent: (row, at) => {
      pushTrace(run.c, { ts: nowIso(), category: "message", label: row.tool, args: { ...at ? { step: at.step } : {}, ...row.detail }, result: row.result });
    }
  };
}

// src/run/brainFinish.ts
function inSequence(gates) {
  if (gates.length <= 1) return gates[0];
  return async (ctx) => {
    for (const gate of gates) {
      const block = await gate(ctx);
      if (block) return block;
    }
    return null;
  };
}
function brainFinishPorts(req, openWork) {
  const work = typeof openWork === "function" ? openWork : inSequence(openWork ?? []);
  return {
    // The run IS a delegation owner as soon as the host can say who its live children are: an owner, not only a child
    // (`parentRunId`), holds its end for them.
    ...req.liveChildren ? { delegated: true, liveChildren: req.liveChildren } : {},
    ...work ? { openWork: work } : {},
    ...req.work ? workFinishPorts(req.work) : {}
  };
}

// src/run/preflightRecorded.ts
function recordedPreflight(c, pinnedModel) {
  return {
    byoUnresolved: [...c.byoUnresolved],
    ...!c.codeChanged && pinnedModel ? { planModel: pinnedModel } : {}
  };
}

// src/run/modelTransport.ts
import { isVolatileContent, volatileTail } from "@seanhogg/builderforce-memory/handoff";

// src/localChat/turnCost.ts
function turnPriceMc(result, requested, book) {
  const route = usageRouteOf(result, requested);
  const usage = result.usage;
  if (!usage) return route === "local" ? 0 : void 0;
  return callCostOrUnknown(servedModel(result, requested), {
    prompt: usage.prompt ?? 0,
    completion: usage.completion ?? 0,
    cacheRead: usage.cacheRead ?? 0,
    cacheCreation: usage.cacheCreation ?? 0
  }, book, route);
}

// src/run/modelTransport.ts
function toStreamMessage(message) {
  if (message.role === "tool") {
    return { role: "tool", content: message.content, ...message.toolCallId ? { tool_call_id: message.toolCallId } : {} };
  }
  if (message.role === "assistant" && message.toolCalls && message.toolCalls.length > 0) {
    return {
      role: "assistant",
      content: message.content,
      // A call with no arguments is `{}`, as the loop's codec writes it: an empty string is not JSON, and strict vendors refuse it.
      tool_calls: message.toolCalls.map((call2) => ({ id: call2.id, type: "function", function: { name: call2.name, arguments: call2.arguments?.trim() ? call2.arguments : "{}" } }))
    };
  }
  return { role: message.role, content: message.role === "user" ? withImages(message.content, message.parts) : message.content };
}
function withTail(messages, sections) {
  if (!sections) return messages;
  const last = messages[messages.length - 1];
  const history = last && last.role === "user" && isVolatileContent(last.content) ? messages.slice(0, -1) : messages;
  const tail = volatileTail(sections);
  return tail ? [...history, tail] : history;
}
var wired = /* @__PURE__ */ new WeakMap();
function wireRowOf(message) {
  const hit = wired.get(message);
  if (hit && hit.content === message.content && hit.parts === message.parts && hit.toolCalls === message.toolCalls) return hit.wire;
  const wire = toStreamMessage(message);
  wired.set(message, { content: message.content, parts: message.parts, toolCalls: message.toolCalls, wire });
  return wire;
}
function toCompletion(result, requested) {
  const interruption = turnInterruption(result.finishReason);
  const usage = result.usage;
  const pricedMc = turnPriceMc(result, requested);
  return {
    // The turn as the model is shown it again: the reply, else its reasoning as plain text - never the tags (`replayTextOf`).
    content: replayTextOf(result.text),
    // The call's arguments stay the RAW JSON string — the kernel parses them, and a
    // malformed one is the kernel's to report.
    toolCalls: result.toolCalls.map((call2) => ({ id: call2.id, name: call2.name, arguments: call2.args })),
    ...usage || pricedMc !== void 0 ? {
      usage: {
        // What the turn is worth on the device (the run's USD cap reads it); absent when it has no known price.
        ...pricedMc !== void 0 ? { pricedMc } : {},
        ...usage?.prompt !== void 0 ? { inputTokens: usage.prompt } : {},
        ...usage?.completion !== void 0 ? { outputTokens: usage.completion } : {},
        ...usage?.cacheRead !== void 0 ? { cacheReadTokens: usage.cacheRead } : {}
      }
    } : {},
    ...result.resolvedModel ? { model: result.resolvedModel } : {},
    // A cut-off turn is told apart from a finished one by the vendor's own finish reason (`finishReason.ts`).
    ...interruption ? { interrupted: interruption } : {},
    // The kernel's `run.retry` step names the vendor's reason for the cut-off.
    ...interruption && result.finishReason ? { finishReason: result.finishReason } : {}
  };
}
function brainModelTransport(deps) {
  const { turn, stream, call: call2, windows, mapTailSection } = deps;
  return {
    async complete(request, signal) {
      if (signal?.aborted) throw new Error("run stopped");
      const tools = request.tools && request.tools.length > 0 ? request.tools : void 0;
      const session = turn.open(request);
      const attempt = async (req) => {
        const tail = mapTailSection ? session.tail?.map(mapTailSection) : session.tail;
        const wire = withTail(req.messages.map(wireRowOf), tail);
        const messages = session.fit ? await session.fit(wire, req.model) : wire;
        const maxTokens = session.maxTokens;
        const ask2 = () => stream(
          {
            ...call2,
            ...session.call,
            messages,
            ...session.metadata ? { metadata: session.metadata() } : {},
            ...tools ? { tools, tool_choice: session.toolChoice ?? req.toolChoice ?? "auto" } : {},
            ...req.model ? { model: req.model } : {},
            ...req.strict !== void 0 ? { modelStrict: req.strict } : {},
            ...req.role ? { role: req.role } : {},
            ...req.excludeModels && req.excludeModels.length > 0 ? { excludeModels: [...req.excludeModels] } : {},
            ...maxTokens !== void 0 ? { maxTokens } : {},
            ...signal ? { signal } : {}
          },
          session.handlers
        );
        return session.around ? session.around(ask2) : ask2();
      };
      let result;
      try {
        result = await attempt(request);
      } catch (e) {
        if (signal?.aborted) throw e;
        throw session.failed(e);
      }
      await session.completed(result);
      return toCompletion(result, request.model);
    },
    window: (model) => heldContextWindow(model, windows)
  };
}

// src/run/brainStore.ts
function brainRunStorePort(c, opts) {
  return {
    load: () => void 0,
    save: () => void 0,
    appended(row) {
      if (row.role === "system") return;
      const wire = toStreamMessage(row);
      if (wire.role === "assistant" && typeof wire.content === "string") wire.content = replayTextOf(wire.content);
      if (row.role === "user" && opts.personSteer?.(row.content)) markPersonTurn(wire);
      c.transcript.push(wire);
      if (row.role === "tool") opts.toolRowAppended(wire);
    }
  };
}

// src/runStore/runSpendBudget.ts
var spendTrees = /* @__PURE__ */ new WeakMap();
function runSpendTree(run, capMc) {
  const ownerKey = run.req.lineage?.ownerKey;
  const ownerCell = ownerKey !== void 0 ? cells.get(ownerKey) : void 0;
  const owned = ownerCell && ownerCell !== run.c ? spendTrees.get(ownerCell) : void 0;
  const tree = owned ?? { spentMc: 0, unpricedCalls: 0, capMc };
  spendTrees.set(run.c, tree);
  return tree;
}
function joinRunSpend(run) {
  const ownCapMc = runBudgetCapMillicents(run.req.maxRunBudgetUsd);
  if (ownCapMc == null) {
    spendTrees.delete(run.c);
    return null;
  }
  const tree = runSpendTree(run, ownCapMc);
  return { tree, capMc: Math.min(ownCapMc, tree.capMc) };
}
async function persistBudgetStop(run, text2) {
  const { c, chatId, req } = run;
  const [msg] = await req.persistence.sendMessages(chatId, [{ role: "assistant", content: text2 }]);
  c.streamingText = "";
  if (msg) recordAppended(c, msg);
  emit(c);
  req.onActivity?.(chatId);
}

// src/run/brainSpend.ts
function brainSpendMeter(run) {
  const joined = joinRunSpend(run);
  if (!joined) return void 0;
  const { tree } = joined;
  return {
    spentMc: () => tree.spentMc,
    unpricedCalls: () => tree.unpricedCalls,
    capMc: () => tree.capMc,
    add(pricedMc) {
      if (pricedMc === void 0) tree.unpricedCalls += 1;
      else tree.spentMc += pricedMc;
    }
  };
}

// src/runStore/steerInterrupt.ts
function takeRunSteering(c, runKey, step) {
  const messages = drainRunSteering2(runKey);
  if (messages.length > 0) {
    markPendingWordsRead(runKey, messages.map((m) => m.eventKey));
    pushTrace(c, {
      ts: nowIso(),
      category: "message",
      label: "steer.applied",
      args: { step, messages: messages.length },
      result: messages.map((m) => m.text.slice(0, 200)).join("\n")
    });
  }
  return messages;
}

// src/runStore/steerPersistence.ts
async function persistSteer(c, chatId, persistence, steer, runKey = chatId) {
  if (!steer.persist) return;
  try {
    const [msg] = await persistence.sendMessages(chatId, [{ role: "user", content: steer.text, metadata: steerMetadata(steer), ...steer.eventKey ? { eventKey: steer.eventKey } : {} }]);
    if (!msg) return;
    recordAppended(c, msg);
    emit(c);
    forgetPendingWords(runKey, [steer.eventKey]);
  } catch (e) {
    pushTrace(c, {
      ts: nowIso(),
      category: "message",
      label: "steer.persist_failed",
      args: { error: e instanceof Error ? e.message : String(e) },
      result: "The steered message reached the run but could not be saved to the chat."
    });
  }
}

// src/run/brainSteering.ts
function personSteers() {
  const waiting2 = [];
  return {
    note: (text2) => void waiting2.push(text2),
    take(text2) {
      const at = waiting2.indexOf(text2);
      if (at < 0) return false;
      waiting2.splice(at, 1);
      return true;
    }
  };
}
function brainSteeringSource(run, people) {
  const { c, chatId, runKey, req } = run;
  return {
    ...runSteeringSource(runKey),
    async drain(env) {
      const out = [];
      const interrupt = hasRunInterrupt(runKey);
      for (const steer of takeRunSteering(c, runKey, env?.step ?? 0)) {
        await persistSteer(c, chatId, req.persistence, steer, runKey);
        const content = steerModelContent(steer);
        const parts = imagePartsOf(content);
        const text2 = typeof content === "string" ? content : content.map((p) => "text" in p && typeof p.text === "string" ? p.text : "").join("");
        if (steer.fromPerson) people.note(text2);
        if (steer.childReport) {
          run.childReports.push(steer.childReport);
          if (steer.childReport.ticket) (run.childWorkRefs ??= /* @__PURE__ */ new Set()).add(steer.childReport.ticket);
        }
        out.push({
          text: text2,
          ...parts.length > 0 ? { parts } : {},
          ...interrupt ? { interrupt: true } : {}
        });
      }
      return out;
    }
  };
}

// src/run/brainSettle.ts
function keptSentBackAnswer(run, last) {
  const error = last.error;
  if (!last.sentBackAnswer || error === void 0 || providerFailureEvent(error) === null) return false;
  const model = error instanceof StreamInterruptedError && error.model || run.policy.model || "default";
  const message = error instanceof Error ? error.message : String(error);
  pushTrace(run.c, {
    ts: nowIso(),
    category: "message",
    label: "loop.reprompt_failed_answer_kept",
    args: { model, step: last.step, answerStep: last.sentBackAnswer.step },
    result: `The re-prompt after the run's answer failed on ${model} (${message}) \u2014 the run keeps the answer it already gave instead of ending on the error.`
  });
  return true;
}
async function settleBrainRun(run, outcome, last) {
  const { c, chatId, req } = run;
  last.pending = void 0;
  if (outcome.kind === "yielded") return;
  if (outcome.kind === "failed") {
    if (outcome.reason === RUN_CANCELLED_REASON || c.abort?.signal.aborted) return;
    if (outcome.blocker) throw new Error(outcome.reason);
    if (outcome.cause !== void 0) throw outcome.cause;
    if (last.keepFailed !== void 0) throw last.keepFailed;
    if (keptSentBackAnswer(run, last)) {
      emit(c);
      req.onActivity?.(chatId);
      return;
    }
    if (last.error !== void 0) throw last.error;
    if (outcome.failureStreak !== void 0) {
      const streak = outcome.failureStreak;
      c.streamingText = "";
      recordRunFailure(c, "agent.loop", `Stopped after ${streak} consecutive failed tool calls over ${outcome.state.step} steps`);
      c.error = `The assistant's last ${streak} tool calls all failed and it gave no answer. Read the failing steps above, then try again with what they ask for.`;
      emit(c);
      return;
    }
    throw new Error(outcome.reason);
  }
  const text2 = outcome.kind === "paused" ? outcome.question : outcome.output;
  if (!text2.trim()) return;
  if (last.contained !== void 0 && text2 === last.contained) return persistBudgetStop(run, text2);
  const served = c.servedBy;
  const result = last.result ?? {
    text: text2,
    toolCalls: [],
    ...served ? { resolvedModel: served.model, ...served.account ? { account: served.account } : {} } : {}
  };
  const assistantMsg = last.settled ?? await settleReply(run, text2, result, last.requested);
  if (outcome.kind === "paused") c.pendingQuestion = { messageId: assistantMsg.id };
  emit(c);
  emitEvermindLearnReconcile(run, assistantMsg, text2);
  req.onActivity?.(chatId);
}

// src/run/afterSettle.ts
function settledOf(outcome, aborted, error) {
  const answer2 = outcome.kind === "finished" ? outcome.output : outcome.kind === "paused" ? outcome.question : "";
  const kind = error !== void 0 || outcome.kind === "failed" ? aborted ? "stopped" : "failed" : outcome.kind;
  return { kind, answer: answer2, aborted, ...error !== void 0 ? { error } : {} };
}
async function settleThenPort(run, outcome, settle) {
  const port = run.req.afterSettle;
  let error;
  try {
    await settle();
  } catch (e) {
    error = e;
    throw e;
  } finally {
    if (port) {
      try {
        await port(settledOf(outcome, run.c.abort?.signal.aborted ?? false, error));
      } catch (e) {
        pushTrace(run.c, {
          ts: nowIso(),
          category: "message",
          label: "run.after_settle_failed",
          isError: true,
          result: e instanceof Error ? e.message : String(e)
        });
      }
    }
  }
}

// src/runStore/openLinkedWorkHold.ts
var MAX_LISTED_TICKETS = 15;
var UNMOVED_LOCAL_STATUS = "backlog";
var ACTIVE_STATUS = "in_progress";
function isProgressStep(ev) {
  if (ev.category !== "tool" || ev.isError || isFailedToolResult(ev.result)) return false;
  if (ev.args?.auto === true) return false;
  const name = ev.label;
  if (isCodeChangeTool(name) || isRepoPublishTool(name) || name === "git_commit") return true;
  if (name === "run_command") return !isReadOnlyShellCall(name, ev.args);
  return isWorkItemWrite(name);
}
function latestProgress(trace2) {
  for (let i = trace2.length - 1; i >= 0; i--) if (isProgressStep(trace2[i])) return trace2[i];
  return null;
}
function localTickets(trace2, listedRefs) {
  const moves = ticketMovesInRun(trace2);
  return ticketsCreatedInRun(trace2).filter((f) => f.local && (f.syncRef == null || !listedRefs.has(f.syncRef))).map((f) => ({
    ref: f.ref,
    kind: typeof f.args.taskType === "string" ? f.args.taskType : "task",
    title: typeof f.args.title === "string" ? f.args.title : "",
    status: (latestStatus(moves, f.ids) ?? UNMOVED_LOCAL_STATUS).toLowerCase()
  }));
}
function ticketLine(t) {
  return `#${t.ref} ${t.kind}${t.title ? ` "${t.title}"` : ""} (${t.status})`;
}
function ticketList(open2) {
  const shown = open2.slice(0, MAX_LISTED_TICKETS).map((t) => `- ${ticketLine(t)}`);
  if (open2.length > MAX_LISTED_TICKETS) shown.push(`- +${open2.length - MAX_LISTED_TICKETS} more`);
  return shown.join("\n");
}
function openWorkBlock(open2) {
  return `You may not end this run while work open on this chat is still unfinished:
${ticketList(open2)}

Review each open ticket against its acceptance criteria and the spec it implements, then CONTINUE EXECUTING the remaining work now \u2014 do not summarise what is left. For an EPIC, file a child task under it (parentTaskId / parentTicketId = the epic's ref) for each remaining slice that has no ticket yet, and move each finished child task to done so the epic's progress reflects reality. Move a ticket to done ONLY when its acceptance is met. The only ways to end with a ticket open: hand it off for review or merge (move it to "in_review"); set it to "blocked" with builtin_tasks_update and state the reason when it genuinely needs credentials, a live environment, or a decision only the person can make; or ask the person.`;
}
function asksThePerson(content) {
  return !!content && parseAskUser(liftProseAskUser(content)) != null;
}
function openLinkedWorkHold(run) {
  let holds = 0;
  let released = false;
  let markAtLastHold = null;
  const tracked = /* @__PURE__ */ new Set();
  const noteOf2 = (ev) => pushTrace(run.c, ev);
  const note = (label, result, args) => {
    noteOf2({ ts: nowIso(), category: "message", label, ...args ? { args } : {}, result });
  };
  const scopedTickets = async (trace2, executing) => {
    const delegated = run.req.lineage?.ticket;
    if (delegated && (run.serverChatId == null || !declaresChatTicketListing(run.req.tools))) return [];
    if (run.serverChatId == null || !declaresChatTicketListing(run.req.tools)) return localTickets(trace2, /* @__PURE__ */ new Set());
    const owned = runOwnedTicketRefs(trace2, run.c.deltaTicketId);
    for (const ref of run.childWorkRefs ?? []) owned.add(ref);
    if (!delegated && !executing && owned.size === 0 && tracked.size === 0) return [];
    const listed = await listChatTickets(run.req, run.serverChatId, {
      note: noteOf2,
      label: "finish.open_work_unreadable",
      consequence: "the run is not held for them.",
      // A hung listing must not hang the run's end: it is waited for no longer than the settle's own ticket bookkeeping.
      timeoutMs: continuationLimits.settleMs
    }, listingScopeOf(run.c));
    if (listed == null) return null;
    const rows = linkedTaskRows(listed);
    if (delegated) return rows.filter((ticket) => ticket.ref === delegated);
    const scoped = rows.filter((t) => owned.has(t.ref) || tracked.has(t.ref) || executing && t.status === ACTIVE_STATUS);
    return [...scoped, ...localTickets(trace2, new Set(rows.map((t) => t.ref)))];
  };
  const release = (open2, reason) => {
    released = true;
    const why = reason === "budget" ? `it was already held ${holds} times` : "it made no change after the last hold";
    note("finish.open_work_released", `The run ends with linked work still open (${open2.map(ticketLine).join("; ")}): released because ${why}.`, { reason, holds, open: open2.map((t) => t.ref) });
    return null;
  };
  const progressedSinceHold = (trace2, latest) => {
    if (latest == null) return false;
    if (markAtLastHold == null) return true;
    return latest !== markAtLastHold && trace2.includes(markAtLastHold);
  };
  return async (ctx) => {
    const { req } = run;
    if (released || !req.runTool) return null;
    const child = !!req.lineage || ctx.task.dispatch.parentRunId !== void 0;
    if (child && !req.lineage?.ticket) return null;
    if (normalizeChatMode(req.chatMode ?? "work") !== "work") return null;
    if (run.c.abort?.signal.aborted || ctx.signal?.aborted) return null;
    if (asksThePerson(ctx.content)) return null;
    const trace2 = runTrace(run.c);
    const latest = latestProgress(trace2);
    const rows = await scopedTickets(trace2, budgeted(run) || latest != null);
    if (!rows) return null;
    const evidence = rows.flatMap((ticket) => {
      const { ref, status: status2 } = ticket;
      if (status2 === "done" || status2 === "completed") return [{ id: ref, status: "done", detail: "Ticket is marked done" }];
      if (status2 === "in_review") return [{ id: ref, status: status2, detail: "Ticket is in review" }];
      return [];
    });
    for (const { ref } of rows) tracked.add(ref);
    if (ctx.state) {
      recordWorkSnapshot(ctx.state, "linked-tickets", rows.map(({ ref, title }) => ({ id: ref, criteria: [title] })), evidence);
    }
    if (child) return null;
    const open2 = rows.filter((ticket) => isOpenLinkedStatus(ticket.status));
    if (!open2.length) return null;
    if (holds >= MAX_OPEN_WORK_HOLDS) return release(open2, "budget");
    if (holds > 0 && !progressedSinceHold(trace2, latest)) return release(open2, "no_progress");
    holds += 1;
    markAtLastHold = latest;
    note("finish.open_work_held", `The run was held for its open linked work (${holds}/${MAX_OPEN_WORK_HOLDS}).`, { open: open2.map((t) => t.ref) });
    return openWorkBlock(open2);
  };
}

// src/runStore/specTicketCoverageGate.ts
var SPEC_LANGUAGE = [
  /\bspecs?\b/i,
  /\bspecification\b/i,
  /\bprds?\b/i,
  /\broadmap\b/i,
  /\bgap register\b/i,
  /\brequirements? doc(?:ument)?s?\b/i
];
var MAX_SPEC_COVERAGE_HOLDS = 4;
var MAX_SPECS = 3;
var PAGE_LINES = 2e3;
var MAX_PAGES = 10;
var MAX_LISTED_ITEMS = 25;
var NOT_A_SPEC = /(^|\/)(readme|changelog|license|contributing|claude|agents|memory|code_of_conduct|security)\.md$/i;
var MD_PATH = /[\w.@-]+(?:[\\/][\w.@-]+)*\.md\b/gi;
var SPEC_LIKE = /(?:^|\/)docs\/specs?\/|(?:^|[^a-z])(?:specs?|prds?|roadmap|requirements)(?=[^a-z]|$)/i;
function namedSpecPaths(request) {
  return [...new Set((request.match(MD_PATH) ?? []).map((p) => normalizeRelPath(p)))].filter((p) => !NOT_A_SPEC.test(p));
}
var speaksOfSpec = (request) => SPEC_LANGUAGE.some((p) => p.test(request));
function isSpecTicketingRequest(request) {
  return TICKETING_INTENTS.some((p) => p.test(request)) && (speaksOfSpec(request) || namedSpecPaths(request).length > 0);
}
function specPathsFor(request, trace2) {
  const named = namedSpecPaths(request);
  if (named.length) return named.slice(0, MAX_SPECS);
  if (!speaksOfSpec(request)) return [];
  return readFileAnchors(trace2).map((a) => normalizeRelPath(a.path)).filter((p) => /\.md$/i.test(p) && !NOT_A_SPEC.test(p) && SPEC_LIKE.test(p)).reverse().slice(0, MAX_SPECS);
}
function itemLine(i) {
  const blocker = i.status === "blocked" ? `, blocker: ${i.blocker ?? "not stated"}` : "";
  const id = isMatchableSpecItemId(i.id) ? `${i.id} ` : "";
  return `- ${id}"${i.title}" (${i.status}${blocker}; ${i.spec}:${i.line})`;
}
function itemList(missing) {
  const shown = missing.slice(0, MAX_LISTED_ITEMS).map(itemLine);
  if (missing.length > MAX_LISTED_ITEMS) shown.push(`- +${missing.length - MAX_LISTED_ITEMS} more`);
  return shown.join("\n");
}
function fileTicketsBlock(missing) {
  const withId = missing.find((i) => isMatchableSpecItemId(i.id));
  const example = withId ? ` (e.g. "${withId.id}: ${withId.title}")` : "";
  return `You were asked to create a ticket for each open item of the spec, and these open items have NO ticket linked to this chat:
${itemList(missing)}

File ONE ticket per item now (${SERVER_TICKET_CREATE_TOOL}), linked to this chat. Start each ticket title with the item's id when the item has one${example}; for an item listed without an id, copy the item title verbatim as the ticket title. File a BLOCKED item with status "blocked" and name its blocker in the description. An auto-captured "Code change (N files)" ticket records a diff, not a spec item: it does not count. Then continue with the remaining work.`;
}
function reportBlock(missing) {
  return `These spec items still have no ticket:
${itemList(missing)}

If you cannot file them, end the run now \u2014 and your final report MUST list each of these unticketed items (id, title, status, line) and why it has no ticket.`;
}
function listsAll(content, missing) {
  const text2 = (content ?? "").toLowerCase();
  return missing.every((i) => text2.includes(i.id.toLowerCase()) || text2.includes(i.title.toLowerCase()));
}
async function readSpec(run, path, note) {
  const runTool = run.req.runTool;
  const parts = [];
  let offset = 1;
  for (let page = 0; page < MAX_PAGES; page++) {
    let out;
    try {
      out = await bounded(continuationLimits.settleMs, runTool("read_file", { path, offset, limit: PAGE_LINES }));
    } catch (e) {
      out = { ok: false, error: errorMessage(e) };
    }
    const rec = toolResultRecord(out);
    if (isFailedToolResult(out) || !rec || typeof rec.content !== "string") {
      const why = typeof rec?.error === "string" ? ` (${rec.error})` : "";
      note("finish.spec_tickets_unreadable", `The spec ${path} could not be read${why}: the run is not held for its open items.`, { path });
      return null;
    }
    parts.push(rec.content);
    const returned = rec.content.split("\n").length;
    const total = typeof rec.totalLines === "number" ? rec.totalLines : 0;
    offset += returned;
    if (rec.truncated !== true || offset > total) break;
  }
  return parts.join("\n");
}
async function coverageTickets(run, trace2, noteEv) {
  const delta = run.c.deltaTicketId != null ? String(run.c.deltaTicketId) : null;
  const listedRows = [];
  if (run.serverChatId != null) {
    const listed = await listChatTickets(run.req, run.serverChatId, {
      note: noteEv,
      label: "finish.spec_tickets_unreadable",
      consequence: "the run is not held for the spec's open items.",
      timeoutMs: continuationLimits.settleMs
    }, listingScopeOf(run.c));
    if (listed == null) return null;
    for (const t of linkedTaskRows(listed)) listedRows.push({ id: t.ref, title: t.title, status: t.status, isBackstop: t.ref === delta });
  }
  const listedByRef = new Map(listedRows.map((t) => [t.id, t]));
  const moves = ticketMovesInRun(trace2);
  const filed = ticketsCreatedInRun(trace2).map((f) => {
    const text2 = (k) => typeof f.args[k] === "string" ? f.args[k] : "";
    const listed = f.syncRef != null ? listedByRef.get(f.syncRef) : void 0;
    return {
      id: listed ? listed.id : f.ref,
      title: text2("title") || text2("summary"),
      description: text2("description") || text2("detail"),
      status: listed ? listed.status : latestStatus(moves, f.ids) ?? (text2("status") || "backlog"),
      ...listed?.isBackstop ? { isBackstop: true } : {}
    };
  });
  return [...listedRows, ...filed];
}
var samePath = (a, b) => a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`);
function writesPath(events, path) {
  return events.some((ev) => stepSucceeded(ev) && isCodeChangeTool(ev.label) && editedPathsOf(ev.label, ev.args).some((p) => samePath(normalizeRelPath(p), path)));
}
function specTicketCoverageGate(run) {
  const seen = /* @__PURE__ */ new Map();
  const parsedSpecs = /* @__PURE__ */ new Map();
  let holds = 0;
  let released = false;
  const noteEv = (ev) => pushTrace(run.c, ev);
  const note = (label, result, args) => {
    noteEv({ ts: nowIso(), category: "message", label, ...args ? { args } : {}, result });
  };
  const release = (missing, why) => {
    released = true;
    note("finish.spec_tickets_released", `The run ends with spec items still unticketed (${missing.map((i) => i.id).join(", ")}): released because ${why}.`, { missing: missing.map((i) => i.id) });
    return null;
  };
  const specItems = async (spec, trace2) => {
    const cached2 = parsedSpecs.get(spec);
    if (cached2 && cached2.at <= trace2.length && !writesPath(trace2.slice(cached2.at), spec)) return cached2.items;
    const text2 = await readSpec(run, spec, note);
    if (text2 == null) {
      parsedSpecs.delete(spec);
      return null;
    }
    const items = parseSpecOpenItems(text2);
    parsedSpecs.set(spec, { items, at: trace2.length });
    return items;
  };
  return async (ctx) => {
    const { req } = run;
    if (released || !req.runTool) return null;
    if (req.lineage || ctx.task.dispatch.parentRunId !== void 0) return null;
    if (normalizeChatMode(req.chatMode ?? "work") !== "work") return null;
    if (run.c.abort?.signal.aborted || ctx.signal?.aborted) return null;
    if (asksThePerson(ctx.content)) return null;
    if (!isSpecTicketingRequest(run.userRequest)) return null;
    if (run.serverChatId != null && !declaresChatTicketListing(req.tools)) return null;
    const trace2 = runTrace(run.c);
    const specs = specPathsFor(run.userRequest, trace2);
    if (!specs.length) return null;
    const items = [];
    for (const spec of specs) {
      const list = await specItems(spec, trace2);
      if (list != null) items.push({ spec, items: list });
    }
    if (!items.length) return null;
    const tickets = await coverageTickets(run, trace2, noteEv);
    if (!tickets) return null;
    const coverage = items.map(({ spec, items: list }) => ({ spec, list, ...specTicketCoverage(list, tickets) }));
    const missing = coverage.flatMap(({ spec, missing: list }) => list.map((i) => ({ ...i, spec })));
    const covered = coverage.flatMap(({ spec, covered: matches, list }) => {
      const byId = new Map(list.map((item) => [item.id, item]));
      return matches.map(({ itemId, ticketIds }) => ({
        id: `${spec}#${itemId}`,
        criteria: [byId.get(itemId)?.title ?? itemId],
        detail: `Linked ticket: ${ticketIds.join(", ")}`
      }));
    });
    if (ctx.state) recordWorkSnapshot(ctx.state, "spec-ticket-coverage", [
      ...missing.map((item) => ({ id: `${item.spec}#${item.id}`, criteria: [item.title] })),
      ...covered
    ], covered.map(({ id, detail }) => ({ id, detail, status: "done" })));
    if (!missing.length) return null;
    const key = missing.map((i) => `${i.spec}#${i.id}`).sort().join("|");
    const times = (seen.get(key) ?? 0) + 1;
    seen.set(key, times);
    if (times >= 3) return release(missing, "the same items stayed unticketed after two holds");
    if (times === 2 && listsAll(ctx.content, missing)) return release(missing, "the final report lists them");
    if (holds >= MAX_SPEC_COVERAGE_HOLDS) return release(missing, `it was already held ${holds} times`);
    holds += 1;
    note("finish.spec_tickets_held", `The run was held for ${missing.length} unticketed spec item(s) (${holds}/${MAX_SPEC_COVERAGE_HOLDS}).`, {
      missing: missing.map((i) => ({ id: i.id, status: i.status, spec: i.spec, line: i.line })),
      repeat: times > 1
    });
    return times === 1 ? fileTicketsBlock(missing) : reportBlock(missing);
  };
}

// src/runStore/compactionSaved.ts
function stampOncePerCall(stamped2, plain2) {
  let used = false;
  return () => {
    if (used) return plain2;
    used = true;
    return stamped2;
  };
}

// src/runStore/modelDowngrade.ts
var MODEL_DOWNGRADE_LABEL = "llm.model_downgrade";
function modelDowngradeEvent(input) {
  const { requested, resolved, step, ts } = input;
  const unresolved = (input.byoUnresolved ?? "").trim();
  const decision = downgradeDecision({
    // The Brain's `requested` is the gateway's `default` when it asked for nothing.
    asked: requested !== "default" ? requested : void 0,
    served: resolved,
    byo: unresolved,
    planPhase: input.planPhase === true,
    seen: input.events.some((e) => {
      if (e.label !== MODEL_DOWNGRADE_LABEL) return false;
      const args = e.args;
      return args?.requestedModel === "default" && args.model === resolved;
    }),
    ...input.book ? { book: input.book } : {}
  });
  if (!decision) return null;
  if (decision.kind === "failover") {
    return {
      ts,
      category: "message",
      label: MODEL_DOWNGRADE_LABEL,
      args: { requestedModel: requested, model: resolved, step },
      result: `Gateway answered with ${resolved} instead of the requested ${requested} (failover) \u2014 a smaller context window can truncate long transcripts.`
    };
  }
  if (decision.kind === "plan_tier") {
    return {
      ts,
      category: "message",
      label: MODEL_DOWNGRADE_LABEL,
      args: { requestedModel: "default", model: resolved, step, planTier: decision.tier },
      result: `Auto-routing planned this run on ${resolved}, a ${decision.tier}-tier (Flash-class) model \u2014 weak at planning a multi-step change; pick a stronger model for planning if the result matters.`
    };
  }
  return {
    ts,
    category: "message",
    label: MODEL_DOWNGRADE_LABEL,
    args: { requestedModel: "default", model: resolved, step, byoUnresolved: unresolved },
    result: `Auto-routing answered with ${resolved} because a connected account could not be used (${unresolved}) \u2014 the run is not on the tenant's own model. Reconnect it under Settings \u25B8 API Keys.`
  };
}

// src/runStore/turnRecorder.ts
async function recordTurn(run, t) {
  const { c, chatId, allTools } = run;
  const { result, iter, llmStart, role, resolved, requested, advertised } = t;
  const advertisedNames = t.advertisedNames;
  const firstTokenAt = t.live.firstTokenAt();
  if (result.resolvedModel && result.toolCalls.some((tc) => isCodeChangeTool(tc.name))) {
    c.codeModel = result.resolvedModel;
    noteAuthorModel(run, result.resolvedModel);
  }
  accrueByoUnresolved(c, result.byoUnresolved);
  accrueProviderCap(c, result.providerCap);
  c.runUsage.promptTokens += result.usage?.prompt ?? 0;
  c.runUsage.completionTokens += result.usage?.completion ?? 0;
  if (result.resolvedModel) {
    c.runUsage.model = result.resolvedModel;
    c.lastServedModel = result.resolvedModel;
  }
  setLastResolvedModel(chatId, result.resolvedModel);
  const downgrade = modelDowngradeEvent({
    requested,
    resolved,
    step: iter,
    ts: nowIso(),
    events: runTrace(c),
    planPhase: !c.codeChanged,
    ...result.byoUnresolved ? { byoUnresolved: result.byoUnresolved } : {}
  });
  if (downgrade) pushTrace(c, downgrade);
  const localFallback = localFallbackTrace(nowIso(), iter, result.localFirst);
  if (localFallback) pushTrace(c, localFallback);
  const narratedUnadvertised = result.toolCalls.length === 0 ? toolNamesMentionedIn(result.text).filter((n2) => !advertisedNames.has(n2)) : [];
  const argBytes = toolCallArgBytes(result.toolCalls);
  const contextWindow = await run.windowFit.contextWindow?.();
  pushTrace(c, {
    ts: nowIso(),
    category: "llm",
    label: "llm.complete",
    durationMs: nowMs() - llmStart,
    ttftMs: firstTokenAt !== void 0 ? firstTokenAt - llmStart : void 0,
    // `model` is the model the gateway ACTUALLY used (resolved), falling back to
    // what we requested when the gateway didn't report one. `requestedModel`
    // keeps the caller's ask (empty/'default' ⇒ gateway auto-selects) so triage
    // can tell "what I asked for" from "what answered".
    args: {
      model: resolved,
      requestedModel: requested,
      step: iter,
      // What the turn asked the gateway for (analysis vs code vs chat), so a copied
      // report shows which model planned and which one wrote the code.
      role,
      toolCalls: result.toolCalls.length,
      // How much the turn actually EMITTED. "1 tool call(s) · 202509ms" said
      // nothing about a turn that spent three minutes streaming 21 KB of
      // `write_file` arguments — which is what a long turn usually is.
      ...argBytes > 0 ? { argBytes } : {},
      ...contextWindow ? { contextWindow } : {},
      // Which account served the turn + any connected-BYO provider the gateway
      // could NOT resolve — so triage tells "ran on the shared pool despite a
      // connected Claude account (expired?)" apart from "nothing connected".
      account: result.account,
      // A turn answered on this machine cost nothing: reported as 0 explicitly. Any other turn carries NO cost
      // (unknown, never free) - the run's total is decided over all of them (`codeRunOutcome`).
      ...servedOnDevice(result) ? { costMc: 0 } : {},
      byoUnresolved: result.byoUnresolved,
      // How the gateway ROUTED the turn: the candidates it walked and every model it
      // tried and left (`model:status kind`). The only record of why a coding turn
      // landed where it did — a connected coder never seeded reads differently from
      // one seeded and refused.
      ...gatewayRoutingArgs(result.gateway),
      // How many tools the turn was actually OFFERED, out of the whole catalog.
      // A zero here is the difference between "the model refused to act" and "it had
      // nothing to act with" — previously unanswerable from a copied report, which
      // only ever carried the registry-wide total.
      advertisedTools: advertised.length,
      ...t.forcedFinish ? { forcedFinish: true } : {},
      ...t.final ? { final: true } : {},
      catalogTools: allTools?.length ?? 0,
      ...narratedUnadvertised.length ? { narratedUnadvertised } : {},
      // A turn that WAS handed tools but answered IN PROSE with zero structured calls:
      // the model described the work instead of doing it. Recorded so brainTriage flags
      // the run (`answered-in-prose`) instead of scoring it healthy on a clean trace.
      ...result.toolCalls.length === 0 && result.text.trim() !== "" && advertised.length > 0 ? { answeredInProse: true } : {},
      // The stream filter strips every call it lifts, so call markup still IN the text
      // is a dialect it does not know: the model tried to act and the call never ran.
      // Recorded so a copied report says "parser gap" instead of "won't call tools".
      ...result.toolCalls.length === 0 && hasCallMarkup(result.text) ? { unliftedCallMarkup: true } : {},
      // What the vendor's RAW response carried, counted before the gateway translated
      // it — so a text-only turn reads as "the model returned no call" or "a returned
      // call was lost on the way", never as a guess. Absent when the vendor does not report it.
      ...result.upstream ? { upstreamFunctionCalls: result.upstream.functionCalls, upstreamRecovered: result.upstream.recovered } : {}
    },
    // Structured diagnostics fields — the A-vs-B triage reads these directly.
    usage: result.usage,
    finishReason: result.finishReason,
    textChars: result.text.length,
    result: `${result.toolCalls.length} tool call(s) \xB7 ${result.text.length} chars \xB7 finish: ${result.finishReason ?? "\u2014"}${result.usage?.prompt != null ? ` \xB7 prompt ${result.usage.prompt} tok` : ""}`
  });
  if (result.text.trim()) {
    pushTrace(c, { ts: nowIso(), category: "message", label: "agent.message", args: { step: iter }, result: result.text });
  }
  run.lastTurnInterruption = turnInterruption(result.finishReason);
}

// src/runStore/turnToolCalls.ts
function terminalAskReply(run, result, calls, step) {
  const askCall = calls.find((tc) => tc.name === ASK_USER_TOOL);
  if (!askCall) return void 0;
  if (run.req.runTool && !run.delegationRecoveryUsed && runLeftDelegationUndone(run)) {
    run.delegationRecoveryUsed = true;
    run.redirectAskToDelegation = true;
    pushTrace(run.c, {
      ts: nowIso(),
      category: "message",
      label: "loop.recover_undelegated_request",
      args: { step, via: "ask_user" },
      result: "The user asked for sub-agents and the run asked how to proceed without starting one \u2014 answered with the local delegation contract instead of settling the question."
    });
    return void 0;
  }
  let block = null;
  try {
    block = askCall.malformed ? null : askUserBlock(askCall.args);
  } catch {
    block = null;
  }
  if (block && !askCall.malformed) {
    const payload = coerceAskUserPayload(askCall.args);
    const autoAnswer = payload && run.req.answerQuestion ? run.req.answerQuestion(payload) : null;
    if (typeof autoAnswer === "string" && autoAnswer.trim()) {
      run.pendingAskAutoAnswer = autoAnswer;
      pushTrace(run.c, {
        ts: nowIso(),
        category: "message",
        label: "loop.auto_answer_ask_user",
        args: { step, options: payload.options.length },
        result: `Auto mode answered the question with "${autoAnswer}" instead of settling on the card.`
      });
      return void 0;
    }
  }
  const lead = result.text.trim();
  const reply = block ? lead ? `${lead}

${block}` : block : lead;
  return reply || void 0;
}
async function commitTurnNarration(run, result, requested) {
  await persistMidTurnText(run.chatId, run.c, run.req.persistence, result, requested);
  run.c.streamingText = "";
  emit(run.c);
}

// src/runStore/turnStream.ts
function openLiveTurn(c, step) {
  setActivity(c, { phase: "thinking", startedAt: Date.now(), step });
  let firstTokenAt;
  const composing = createComposingActivity(
    { set: (a) => {
      c.activity = a;
    }, repaint: () => emit(c), coalescedRepaint: () => emitStreaming(c) },
    { step }
  );
  const handlers = {
    onModel: liveTurnModel(c),
    onConnectRetry: connectRetryStep(c, step),
    onTextDelta: (d) => {
      c.streamingText += d;
      if (firstTokenAt === void 0) {
        firstTokenAt = nowMs();
        c.activity = { phase: "writing", startedAt: Date.now(), step };
        emit(c);
        return;
      }
      emitStreaming(c);
    },
    // The first argument fragment is this turn's first token too: a tool-only turn recorded no ttft at all.
    onToolCallDelta: (index, partial) => {
      if (firstTokenAt === void 0) firstTokenAt = nowMs();
      composing.onDelta(index, partial);
    }
  };
  return {
    handlers,
    firstTokenAt: () => firstTokenAt,
    argBytes: () => composing.bytes(),
    restart: () => {
      c.streamingText = "";
      firstTokenAt = void 0;
      composing.reset();
      emit(c);
    }
  };
}

// src/run/transportFailure.ts
var BrainTransportFailure = class extends Error {
  failure;
  original;
  constructor(original, failure) {
    super(original instanceof Error ? original.message : String(original));
    this.name = "BrainTransportFailure";
    this.failure = failure;
    this.original = original;
  }
};

// src/run/brainTurn.ts
function brainTurnObserver(run, savedTokens = () => 0) {
  const { c, req } = run;
  const last = { step: -1 };
  let turn;
  let turns = 0;
  const observer = {
    open(request) {
      const tools = request.tools ?? [];
      const reask = turn !== void 0 && !turn.kept;
      if (turn && reask) {
        turn.live.restart();
      } else {
        const step = turns;
        turns += 1;
        last.step = step;
        c.streamingText = "";
        emit(c);
        const effect = callMemoryEffect(savedTokens(), run.recallBlockTokens);
        turn = {
          step,
          live: openLiveTurn(c, step),
          llmStart: nowMs(),
          role: "",
          // What memory did to THIS call's prompt (compaction kept the folded part out of it, recall added its block) rides the metadata the
          // call already sends, so the gateway stamps it on this call's own usage row.
          metadata: stampOncePerCall(effect ? { ...run.metadata, memory: effect } : run.metadata, run.metadata),
          kept: false,
          ...request.toolChoice ? { toolChoice: request.toolChoice } : {}
        };
      }
      const t = turn;
      t.role = request.role ?? (tools.length > 0 ? "code" : "chat");
      const maxTokens = turnMaxTokens(req.maxTokens, tools.length > 0);
      return {
        handlers: t.live.handlers,
        metadata: t.metadata,
        maxTokens,
        // The coder re-ask is asked of the SAME turn's menu with the run's record and the planner's brief, not the turn's forced brief or
        // steer, and keeps the turn's `tool_choice`: it is one more request, never a turn of its own.
        ...reask ? { tail: [runBrief(run, tools.length)], ...t.toolChoice ? { toolChoice: t.toolChoice } : {} } : {},
        call: { prompt_cache_key: `brain:${run.serverChatId ?? req.clientChatId ?? "local"}`, conversationKey: typeof run.runKey === "string" ? run.runKey : run.chatId },
        fit: (messages, model) => run.windowFit.prepare({ messages, ...model ? { model } : {}, ...tools.length > 0 ? { tools } : {}, maxTokens, step: t.step }),
        around: (stream) => asLiveTurn(c, stream),
        completed(result) {
          last.error = void 0;
          last.abandonedFailure = void 0;
          last.pending = { result, step: t.step, llmStart: t.llmStart, live: t.live, role: t.role, tools, ...request.forcedFinish ? { forcedFinish: true } : {}, ...request.final ? { final: true } : {} };
        },
        failed(error) {
          if (!c.abort?.signal.aborted) {
            const broke = error instanceof StreamInterruptedError && error.model || run.policy.model;
            last.error = error;
            const trace2 = providerFailureTrace(nowIso(), t.step, broke, error, nowMs() - t.llmStart);
            const failure = reask ? null : providerFailureEvent(error);
            if (failure) {
              last.abandonedFailure = () => pushTrace(c, trace2);
              return new BrainTransportFailure(error, failure);
            }
            pushTrace(c, trace2);
          }
          return error;
        }
      };
    }
  };
  const keepAnswered = () => {
    const answered2 = last.pending;
    if (!answered2) return void 0;
    last.pending = void 0;
    if (turn) turn.kept = true;
    return keep(run, last, answered2).catch((error) => {
      last.keepFailed = error;
    });
  };
  return { observer, last, keepAnswered };
}
async function keep(run, last, a) {
  last.sentBackAnswer = void 0;
  const { result } = a;
  run.windowFit.served(result.resolvedModel ?? run.policy.model);
  const resolved = result.resolvedModel ?? run.policy.model ?? "default";
  const requested = run.policy.model ?? "default";
  await recordTurn(run, {
    result,
    iter: a.step,
    llmStart: a.llmStart,
    live: a.live,
    role: a.role,
    resolved,
    requested,
    advertised: a.tools,
    advertisedNames: new Set(a.tools.map((t) => t.function.name)),
    ...a.forcedFinish ? { forcedFinish: true } : {},
    ...a.final ? { final: true } : {}
  });
  last.result = result;
  last.requested = requested;
  if (result.toolCalls.length === 0 || !run.req.runTool) return;
  const calls = result.toolCalls.map((tc) => ({ name: tc.name, ...parseToolArgs(tc.args) }));
  last.terminal = terminalAskReply(run, result, calls, a.step);
  if (last.terminal === void 0) await commitTurnNarration(run, result, requested);
}
function discardAnswered(run, last, step, model) {
  last.pending = void 0;
  pushTrace(run.c, coderReaskTrace(nowIso(), step, model));
}

// src/run/brainModelRules.ts
function brainModelRules(model, req) {
  const { pickFallbackModel } = req;
  const bound = req.excludeModelsBinding ? [...req.excludeModels ?? []] : [];
  if (!bound.length) return pickFallbackModel ? { ...model, pickFallback: (tried) => pickFallbackModel(tried) } : model;
  return bindExclusion(model, bound, pickFallbackModel, req.onExcludedModelServed);
}
function bindExclusion(model, bound, picker, onServed) {
  const own = model.pickFallback?.bind(model);
  const pick = own ? composedPick(own, bound) : picker ?? ((tried) => nextFallbackModel(model.fallbackSurface?.(), tried));
  const told = /* @__PURE__ */ new Set();
  const bind = (call2) => async (request, signal) => {
    const { model: askedModel, ...unpinned } = request;
    const asked = askedModel && bound.includes(askedModel) && !request.strict ? unpinned : request;
    const done = await call2(asked, signal);
    if (done.model && bound.includes(done.model) && !told.has(done.model)) {
      told.add(done.model);
      onServed?.(done.model);
    }
    return done;
  };
  const summarize = model.summarize?.bind(model);
  return {
    ...model,
    pickFallback: (tried) => pick([...tried, ...bound]),
    complete: bind(model.complete.bind(model)),
    ...summarize ? { summarize: bind(summarize) } : {}
  };
}
function composedPick(own, bound) {
  return (tried) => {
    const asked = [...tried];
    for (let attempt = 0; attempt <= bound.length; attempt += 1) {
      const next = own(asked);
      if (!next || !bound.includes(next)) return next;
      asked.push(next);
    }
    return void 0;
  };
}
function withoutUncallableTurns(model, req) {
  if (req.runTool) return model;
  return { ...model, complete: async (request, signal) => ({ ...await model.complete(request, signal), toolCalls: [] }) };
}

// src/run/contextSource.ts
var NO_CONTEXT = { focus: [], facts: [], recall: [] };
function brainContextSource() {
  return { pack: async () => NO_CONTEXT };
}

// src/run/humanChannel.ts
function brainHumanChannel() {
  return {
    async ask() {
      return { kind: "paused" };
    }
  };
}

// src/run/webAdapter.ts
function buildBrainRunPorts(b) {
  const { req } = b;
  const names = modelToolNames(req);
  return {
    model: brainModelRules(brainModelTransport({
      stream: names.stream,
      mapTailSection: names.mapPrompt,
      turn: b.turn,
      call: {
        ...req.routingMode ? { routingMode: req.routingMode } : {},
        ...req.modelStrict != null ? { modelStrict: req.modelStrict } : {},
        ...req.reasoning ? { reasoning: req.reasoning } : {}
      },
      // What the host knows about model windows. A surface with its own compaction (`modules.compaction`, `brainFold.ts`) and its own turn
      // fit (`windowFit.prepare`, its `llm.handoff` step) loses nothing by saying it: the agent sizes a tool result from it.
      ...req.windowSources ? { windows: req.windowSources } : {}
    }), req),
    ...b.capabilities ? { capabilities: b.capabilities } : {},
    store: b.store,
    ...b.platform ? { platform: b.platform } : {},
    ...b.delivery ? { delivery: b.delivery } : {},
    ...b.attach ? { attach: b.attach } : {},
    ...b.spend ? { spend: b.spend } : {},
    ...b.extensions ? { extensions: b.extensions } : {},
    events: b.events,
    human: brainHumanChannel(),
    steering: b.steering,
    context: brainContextSource()
  };
}
function brainRunTask(b) {
  const { req } = b;
  return {
    prompt: b.request,
    ...req.work ? { assignedWork: req.work.assigned } : {},
    ...req.serverChatId != null ? { chatId: req.serverChatId } : {},
    ...req.projectId != null ? { projectId: req.projectId } : {},
    dispatch: req.lineage ? { source: "subagent", parentRunId: req.lineage.ownerRunId ?? String(req.lineage.ownerKey) } : { source: "chat" }
  };
}
function brainRunPolicy(b) {
  const { req } = b;
  return {
    entryPoint: b.entryPoint,
    // Both modes offer the full catalog (`runPreamble.ts`): the mode changes the directive the model reads, never the menu.
    toolScope: req.lineage ? "subagent" : "chat-work",
    role: "general",
    // Shared guards own progress detection and independent tool-call batching.
    levers: [
      ...deviceLeverOn("a3_progress_detector") ? ["a3_progress_detector"] : [],
      ...deviceLeverOn("d8_parallel_tool_calls") ? ["d8_parallel_tool_calls"] : []
    ],
    // A Brain run has NO tool-iteration ceiling: the kernel's consecutive-failure breaker
    // is its only limit (`@builderforce/agent-loop`'s `DEFAULT_TOOL_FAILURE_STREAK`).
    budgets: req.maxRunBudgetUsd && req.maxRunBudgetUsd > 0 ? { usd: req.maxRunBudgetUsd } : {},
    codeChangeTools: [...CODE_CHANGE_TOOLS],
    // The person's Stop is the composer's button: a steered "stop" is words to the model, never a command the run obeys.
    stopWords: false,
    // The Brain's hand-off: a plain policy. The request's model is stated HERE and nowhere else (`modelStart.model`, strict when the person
    // picked it); the start phase, the host's stage models and a routed QUICK run's model (over a soft one) are folded in by `openRun`'s
    // `routedPolicy` from the route input, the ONE path they take.
    modelStart: { plain: true, ...req.model ? { model: req.model } : {}, strict: !!req.modelStrict },
    // The run-level exclusion (a reviewer avoids the executor's models) rides the model policy's own list, so the policy MERGES it with the
    // models it finds broken: a per-request `excludeModels` on the wire replaces whatever the call carried, so the call is not its seam.
    ...req.excludeModels?.length ? { modelOptions: { excludeModels: [...req.excludeModels] } } : {},
    inference: "hybrid",
    verify: "none",
    // Share the host's gate snapshot. A native host with alias and workspace resolution owns authorization after rewriting.
    approvalGates: [...req.opening?.gates ?? []],
    // A model that spent its whole stall budget still describing calls ends the run on what it said, the reason beside it (`brainDelivery.ts`).
    stallExhausted: "settle",
    // The Brain's delegation gate (`earlyDelegation.ts` on the read result, the delivery ledger's rung at the end) is the run's ONE
    // gate: the agent's own early nudge and backstop stay off, or each read and each prose answer would be judged twice.
    delegation: { requested: false, readsBeforeNudge: 0 },
    // What the run does with finished work — the preamble's narrowed policy; its prompt states it and `callPreflight` enforces it.
    ...b.ship ? { ship: b.ship } : {}
  };
}

// src/run/runPrepared.ts
async function runPrepared(run) {
  const { c, req } = run;
  const compaction = brainCompaction(run);
  const { observer, last, keepAnswered } = brainTurnObserver(run, compaction.savedTokens);
  const people = personSteers();
  const platform = brainPlatformTools(run);
  const spend = brainSpendMeter(run);
  const binding = {
    entryPoint: req.entryPoint,
    req,
    request: run.userRequest,
    turn: observer,
    platform: platform.tools,
    delivery: brainDeliveryLedger(run, last),
    events: brainEventSink(c, run.reportRunRow, {
      coderReask: (e) => discardAnswered(run, last, e.step, e.model),
      turnKept: keepAnswered,
      budgetStop: (e) => {
        last.contained = e.text;
      },
      // The turn recorder writes the model downgrade, and the steering port records each direction it drains. The preamble already
      // wrote the route's step (`run.pipeline_route`, `runPreamble.ts`), so `openRun`'s own `run.routed` is not a second row for it.
      recorded: /* @__PURE__ */ new Set(["llm.model_downgrade", "steer.applied", "run.routed"])
    }),
    ship: run.shipPolicy,
    // From here the model policy is the AGENT's: the Brain's guards read `run.policy` (the view's) and report to it through the view.
    attach: (view) => {
      run.view = view;
    },
    // A question ends the run before any call dispatches (decided once per turn in `brainTurn.ts`).
    extensions: {
      schemas: () => [],
      handles: () => false,
      dispatch: async () => ({ data: null }),
      terminalTurn: () => {
        if (last.keepFailed !== void 0) throw last.keepFailed;
        const reply = last.terminal;
        last.terminal = void 0;
        return reply;
      }
    },
    steering: brainSteeringSource(run, people),
    ...spend ? { spend } : {},
    store: brainRunStorePort(c, { toolRowAppended: platform.toolRowAppended, personSteer: people.take })
  };
  const transcript = run.convo.map(toRunMessage);
  const request = transcript.map((row) => row.role).lastIndexOf("user");
  if (request >= 0) transcript[request] = { ...transcript[request], task: true };
  const ports = buildBrainRunPorts(binding);
  const signal = c.abort?.signal;
  const outcome = await openRun({
    task: { ...brainRunTask(binding), runId: c.runId, persona: run.systemPrompt, transcript },
    policy: brainRunPolicy(binding),
    ports: { ...ports, model: withoutUncallableTurns(ports.model, req) },
    // The run's route, decided ONCE in the preamble (`runStore/runRoute.ts`): handed over as decided, so `openRun` folds it and never routes again.
    route: { input: run.route.input, decided: decidedRoute(run.route) },
    surface: {
      // Native history and transport ports; the shared factory owns folding policy.
      compaction: compaction.options,
      // The preamble ran the host's model preflight already (`hostRunContext.ts`): the agent's own would ask the host again and warn
      // about a model the loop never warned about (a QUICK run's quick model). Supply facts; the shared model factory records the verdict.
      preflight: recordedPreflight(c, req.model),
      // The host's engine ports (`brainFinish.ts`): an owner never ends with its sub-agents still working, and the open-work gate
      // sequence holds the run's open linked tickets, then the spec items a ticketing request still owes.
      guards: brainGuardPorts(run),
      finish: brainFinishPorts(req, [openLinkedWorkHold(run), specTicketCoverageGate(run)]),
      // The deterministic close-out (`runStore/deterministicFinish.ts`): the host's own ticket actions, ahead of the finish gate.
      closeOut: closeOutPort(run),
      verify: {
        recorded: () => {
          if (!c.touchedFiles.length) return void 0;
          const result = verificationOf(run.evidence, c.touchedFiles);
          return result.verified ? true : result.failed ? false : void 0;
        }
      }
    },
    // The Brain's read-coverage owns the no-progress counter (`callPreflight`/`callPostStep`
    // feed it); hand the kernel that ONE instance to persist, so a circling run keeps its count
    // across the step yield it is steered into — not a kernel-built twin the Brain never feeds.
    cacheStreak: run.cacheStreak,
    ...signal ? { signal } : {}
  });
  await measureWorkflow(binding.events, { runId: c.runId, entryPoint: req.entryPoint, step: outcome.state.step, operation: "host_settle" }, "settle", () => settleThenPort(run, outcome, () => settleBrainRun(run, outcome, last)));
}

// src/runStore/beginRun.ts
function beginRun(c, outcomeKey, runId) {
  c.running = true;
  c.claim = null;
  c.error = "";
  c.errorAction = null;
  c.streamingText = "";
  c.byoUnresolved = [];
  c.providerCap = [];
  c.codeChanged = false;
  c.ticketRecorded = false;
  c.touchedFiles = [];
  c.deltaTicketId = null;
  c.deltaRecordedFiles = [];
  c.deltaCaptureRefused = false;
  c.deltaTitleCount = null;
  c.runTraceFrom = c.trace.length;
  c.codeModel = null;
  c.liveTurn = null;
  c.servedBy = null;
  c.pendingTurn = null;
  c.stoppedTurn = null;
  c.turn = null;
  c.pendingQuestion = null;
  if (runId) c.runId = runId;
  else if (typeof outcomeKey === "number") c.runId = runOutcomeId(outcomeKey, Date.now());
  c.abort = new AbortController();
  c.activity = { phase: "starting", startedAt: Date.now(), step: 0 };
}

// src/runStore/refusedStart.ts
function handTurnToLiveRun(runKey, request) {
  const turn = request.userTurn;
  if (turn === void 0) return;
  const pictures = typeof turn === "string" ? [] : turn.flatMap((p) => p.type === "image_url" ? [{ key: p.image_url.url, name: "image", type: "image", imageUrl: p.image_url.url }] : []);
  queueRunSteering2(runKey, recordedModelText(turn), {
    interrupt: true,
    fromPerson: true,
    // A row exists (the send saved it): it is shown already. Without one, the run saves it as it reads it.
    ...request.userTurnMessageId != null ? { saved: true } : { persist: true },
    ...pictures.length > 0 ? { attachments: pictures } : {}
  });
}

// src/runStore/startRun.ts
var delegatingCells = /* @__PURE__ */ new WeakSet();
async function startRun(runKey, request, claim) {
  const driver = getRunDriver();
  if (driver && typeof runKey === "number") {
    await driver.start(runKey, request);
    return "ran";
  }
  const c = getCell(runKey);
  if (c.running || c.claim && c.claim !== claim) {
    handTurnToLiveRun(runKey, request);
    return "joined";
  }
  let lineage = request.lineage;
  if (lineage && request.runId && !lineage.ownerRunId) {
    const ownerRunId = cells.get(lineage.ownerKey)?.runId;
    if (ownerRunId) lineage = { ...lineage, ownerRunId };
  }
  const chatId = savedChatOf(runKey, lineage);
  const steps = batchStepPersistence(request.persistence, typeof runKey === "number" ? stepDurabilityFor(chatId, runKey) : {});
  const runPersistence = lineage ? lineagePersistence(steps.persistence, lineage, (msg) => appendRunMessage(chatId, msg)) : steps.persistence;
  let agentRow;
  const holdRunRow = (row) => {
    agentRow = row;
  };
  const req = { ...request, lineage, persistence: runPersistence };
  beginRun(c, chatId, request.runId);
  c.persistStep = (ev) => persistStep(chatId, runPersistence, ev, request.runId);
  const { runId: _runId, userTurn: _turn, userTurnMessageId: _row, seed: _seed, seedIds: _seedIds, injectedTurnIds: _injected, priorResearch: _research, ...rerun } = request;
  c.lastRequest = lineage ? { ...rerun, lineage } : rerun;
  const opening = personMarkedRunTurns(req);
  if (opening.seed && c.transcript.length === 0) {
    c.transcript = opening.seed;
    c.priorResearch = req.priorResearch ?? null;
  }
  if (opening.turn) c.transcript.push(opening.turn);
  emit(c);
  c.runUsage = emptyRunUsage();
  c.closeOutFinished = false;
  let evidence;
  try {
    const prepared = await measureWorkflow(brainEventSink(c), { runId: c.runId, entryPoint: req.entryPoint, step: 0 }, "surface", () => prepareBrainRun(chatId, c, req, runKey, holdRunRow), void 0, c.abort?.signal);
    if (prepared) {
      evidence = prepared.evidence;
      noteRunId(c, req.runId ?? prepared.metadata.guestTurnId);
      await runPrepared(prepared);
    }
  } catch (e) {
    if (!c.abort?.signal.aborted) {
      c.error = e instanceof Error ? e.message : "Reply failed";
      c.errorAction = chatErrorAction(e);
      recordRunFailure(c, "agent.run", c.error);
    }
  } finally {
    const aborted = c.abort?.signal.aborted ?? false;
    const continues = takeContinueOnSettle(runKey);
    c.running = false;
    const settleClaim = holdClaim(c);
    const runId = c.runId;
    const left = budget(continuationLimits.settleMs);
    try {
      c.streamingText = "";
      c.abort = null;
      if (aborted) await within(left(), async () => {
        await keepStoppedTurn(chatId, c, req.persistence, () => c.runId === runId);
      }, () => void 0);
      const changed2 = c.codeChanged;
      const trace2 = runTrace(c);
      const shipped = !aborted && changed2 && shippedToBaseBranch(trace2, { touchedFiles: c.touchedFiles });
      const verification = verificationOf(evidence, c.touchedFiles);
      forgetChatTicketListing(c);
      const finished = c.closeOutFinished;
      if (req.continuationProgress) noteContinuationProgress(runKey, changed2 || verification.verified);
      const finalTrace = runTrace(c);
      const requestText = req.userTurn === void 0 ? void 0 : contentText(req.userTurn);
      const wakeTurn = delegatingCells.has(c) && isChildReportText(requestText);
      if (attemptedDelegation(finalTrace)) delegatingCells.add(c);
      const outcome = req.reportOutcome && codeRunOutcome({
        runId: c.runId,
        codeModel: c.codeModel,
        codeChanged: c.codeChanged,
        aborted,
        failed: c.error !== "",
        error: c.error,
        shipped,
        trace: finalTrace,
        projectId: req.projectId,
        askedForChange: !wakeTurn && asksForChange(requestText)
      });
      if (outcome) {
        const routingSignal = workSupportsRoutingSample(agentRow?.work, outcome.terminalStatus === "completed");
        void req.reportOutcome({
          ...agentRow ? parseRunOutcomeTelemetry({ ...agentRow }) : {},
          ...outcome,
          ...routingSignal ? {} : { routingSignal: false }
        }).catch(() => void 0);
      } else if (agentRow && req.reportRunRecord) {
        const held = agentRow.model?.trim() ? agentRow : { ...agentRow, model: askedModelOf(req.model, trace2) };
        const record = runOutcomeRequestOf(held, { clientRunId: c.runId, stopped: aborted, projectId: req.projectId });
        if (record) void req.reportRunRecord({ ...record, steps: completedTurns(trace2).length, routingSignal: false }).catch((e) => unrecorded(c, e));
      }
      reportRunEnd(c, req, { aborted, failed: c.error !== "" });
      c.persistStep = null;
      c.activity = null;
      emit(c);
      await within(left(), async () => {
        await steps.flush();
      }, () => void 0);
      if (continues && !aborted && typeof runKey === "number") await continueLeftovers(runKey, c, startRun, settleClaim, finished);
    } finally {
      releaseClaim(c, settleClaim);
    }
  }
  return "ran";
}

// src/runStore/wakeChat.ts
function wakeChat2(runKey, turns, attachments) {
  return wakeChat(runKey, typeof turns === "string" ? [{ text: turns, ...attachments ? { attachments } : {} }] : turns, startRun);
}

// src/chatDelivery.ts
function waitedTurn(delivery) {
  return delivery.turn ?? delivery.text;
}
function handToChat(chat, turns) {
  if (turns.length === 0) return;
  const driver = getRunDriver();
  if (driver) {
    driver.steer(chat, turns.map((turn) => ({
      text: turn.text,
      ...turn.attachments?.length ? { attachments: [...turn.attachments] } : {},
      eventKey: turn.eventKey ?? newSteerKey()
    })));
    return;
  }
  const inbox = (turn, interrupt) => queueRunSteering2(chat, turn.text, {
    fromPerson: true,
    persist: true,
    ...interrupt ? { interrupt: true } : {},
    ...turn.attachments?.length ? { attachments: [...turn.attachments] } : {}
  });
  if (isLive(chat)) {
    for (const turn of turns) inbox(turn, !!turn.interrupt);
    return;
  }
  if (!wakeChat2(chat, turns)) for (const turn of turns) inbox(turn, false);
}
var waiting = /* @__PURE__ */ new Map();
var lastId = 0;
var version = 0;
var watchers = /* @__PURE__ */ new Set();
function changed() {
  version += 1;
  for (const watch of [...watchers]) watch();
}
function forget(chat) {
  const w = waiting.get(chat);
  if (!w) return;
  w.off();
  waiting.delete(chat);
  changed();
}
function pump(chat) {
  const w = waiting.get(chat);
  if (!w) return;
  if (isLive(chat)) {
    w.seenLive = true;
    const heard = w.turns.findIndex((turn) => !turn.steer);
    const now = w.turns.splice(0, heard < 0 ? w.turns.length : heard);
    if (now.length > 0) {
      changed();
      handToChat(chat, now.map((turn) => ({ ...turn, interrupt: true })));
    }
  } else if (w.seenLive) {
    const rest = w.turns;
    forget(chat);
    handToChat(chat, rest);
    return;
  }
  if (w.turns.length === 0) forget(chat);
}
function deliverToChat(chat, turns) {
  if (turns.length === 0) return;
  const w = waiting.get(chat) ?? { turns: [], seenLive: false, off: subscribeRun(chat, () => pump(chat)) };
  waiting.set(chat, w);
  w.turns.push(...turns.map((turn) => ({ ...turn, id: lastId -= 1, eventKey: newSteerKey() })));
  changed();
  pump(chat);
}
function releaseChat(chat) {
  const w = waiting.get(chat);
  if (!w) return;
  if (isLive(chat)) {
    pump(chat);
    return;
  }
  forget(chat);
  handToChat(chat, w.turns);
}
function takeBackWaiting(chat) {
  const w = waiting.get(chat);
  if (!w || w.seenLive) return [];
  forget(chat);
  return w.turns;
}
function waitingFor(chat) {
  return waiting.get(chat)?.turns ?? [];
}
function removeWaiting(id) {
  for (const [chat, w] of waiting) {
    const at = w.turns.findIndex((turn) => turn.id === id);
    if (at < 0) continue;
    w.turns.splice(at, 1);
    if (w.turns.length === 0) forget(chat);
    else changed();
    return;
  }
}
function subscribeWaiting(listener) {
  watchers.add(listener);
  return () => {
    watchers.delete(listener);
  };
}
function waitingVersion() {
  return version;
}
var deletedListeners = /* @__PURE__ */ new Set();
function onChatDeleted(listener) {
  deletedListeners.add(listener);
  return () => {
    deletedListeners.delete(listener);
  };
}
function forgetChatDelivery(chat) {
  forget(chat);
  for (const listener of [...deletedListeners]) listener(chat);
}
onRunStopped(forget);
onStoreReset(() => {
  for (const chat of [...waiting.keys()]) forget(chat);
});

// src/chatTitle.ts
var DEFAULT_CHAT_TITLE = "New chat";
function deriveChatTitle(text2) {
  const firstLine = (text2.split("\n").find((l) => l.trim()) ?? "").replace(/\s+/g, " ").trim();
  if (!firstLine) return "";
  if (firstLine.length <= 60) return firstLine;
  const cut = firstLine.slice(0, 60);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 30 ? cut.slice(0, lastSpace) : cut).trim()}\u2026`;
}

// src/useBrainChats.ts
function useBrainChats(options = {}) {
  const { persistence } = useBrainConfig();
  const { filterProjectId, pinnedProjectId, activeChatId: controlledActiveId, onActiveChatChange, placeholderTitles } = options;
  const placeholdersRef = useRef5(placeholderTitles);
  placeholdersRef.current = placeholderTitles;
  const [chats, setChats] = useState6([]);
  const [archivedChats, setArchivedChats] = useState6([]);
  const [loading, setLoading] = useState6(true);
  const [error, setError] = useState6("");
  const [internalActiveId, setInternalActiveId] = useState6(null);
  const assigningRef = useRef5(false);
  const chatsRef = useRef5(chats);
  chatsRef.current = chats;
  const archivedChatsRef = useRef5(archivedChats);
  archivedChatsRef.current = archivedChats;
  const autoTitledRef = useRef5(/* @__PURE__ */ new Set());
  const originalRequestCapturedRef = useRef5(/* @__PURE__ */ new Set());
  const pendingRequestRef = useRef5(/* @__PURE__ */ new Map());
  const isControlled = controlledActiveId !== void 0;
  const activeChatId = isControlled ? controlledActiveId ?? null : internalActiveId;
  const activeIdRef = useRef5(activeChatId);
  activeIdRef.current = activeChatId;
  const setActiveChatId = useCallback5(
    (id) => {
      if (isControlled) onActiveChatChange?.(id);
      else setInternalActiveId(id);
    },
    [isControlled, onActiveChatChange]
  );
  const defaultProjectId = useCallback5(() => {
    if (pinnedProjectId != null) return pinnedProjectId;
    return filterProjectId && filterProjectId !== "none" ? Number(filterProjectId) : null;
  }, [pinnedProjectId, filterProjectId]);
  const reload = useCallback5(async () => {
    const blocking = chatsRef.current.length === 0 && archivedChatsRef.current.length === 0;
    if (blocking) setLoading(true);
    setError("");
    try {
      const params = pinnedProjectId != null ? { projectId: String(pinnedProjectId) } : filterProjectId === "none" ? { projectId: "none" } : filterProjectId ? { projectId: filterProjectId } : void 0;
      const list = await persistence.listChats(params);
      const shown = pendingRequestRef.current;
      setChats(shown.size === 0 ? list : list.map((c) => shown.has(c.id) && !c.originalRequest?.trim() ? { ...c, originalRequest: shown.get(c.id) } : c));
      if (persistence.listArchivedChats) {
        try {
          setArchivedChats(await persistence.listArchivedChats(params));
        } catch {
          setArchivedChats([]);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load chats");
    } finally {
      setLoading(false);
    }
  }, [persistence, filterProjectId, pinnedProjectId]);
  useEffect7(() => {
    reload();
  }, [reload]);
  const select = useCallback5(async (id) => {
    setError("");
    if (id === null) {
      setActiveChatId(null);
      return null;
    }
    setActiveChatId(id);
    const existing = chats.find((c) => c.id === id);
    if (existing) return existing;
    try {
      const chat = await persistence.getChat(id);
      setChats((prev) => prev.some((c) => c.id === chat.id) ? prev : [chat, ...prev]);
      return chat;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to open chat");
      return null;
    }
  }, [persistence, chats, setActiveChatId]);
  const create = useCallback5(async (opts) => {
    setError("");
    try {
      const projectId = opts?.projectId !== void 0 ? opts.projectId : defaultProjectId();
      const chat = await persistence.createChat({ title: opts?.title ?? "New chat", projectId, capability: opts?.capability ?? null, mode: opts?.mode ?? NEW_CHAT_MODE });
      setChats((prev) => [chat, ...prev]);
      setActiveChatId(chat.id);
      return chat;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create chat");
      return null;
    }
  }, [persistence, defaultProjectId, setActiveChatId]);
  const setCapability = useCallback5(async (id, capability) => {
    const prevValue = chatsRef.current.find((c) => c.id === id)?.capability ?? null;
    setChats((prev) => prev.map((c) => c.id === id ? { ...c, capability } : c));
    try {
      const updated = await persistence.updateChat(id, { capability });
      setChats((prev) => prev.map((c) => c.id === id ? { ...c, capability: updated.capability ?? null } : c));
    } catch (e) {
      setChats((prev) => prev.map((c) => c.id === id ? { ...c, capability: prevValue } : c));
      setError(e instanceof Error ? e.message : "Failed to set capability");
    }
  }, [persistence]);
  const setMode = useCallback5(async (id, mode) => {
    const prevValue = normalizeChatMode(chatsRef.current.find((c) => c.id === id)?.mode);
    setChats((prev) => prev.map((c) => c.id === id ? { ...c, mode } : c));
    try {
      const updated = await persistence.updateChat(id, { mode });
      setChats((prev) => prev.map((c) => c.id === id ? { ...c, mode: normalizeChatMode(updated.mode) } : c));
    } catch (e) {
      setChats((prev) => prev.map((c) => c.id === id ? { ...c, mode: prevValue } : c));
      setError(e instanceof Error ? e.message : "Failed to switch mode");
    }
  }, [persistence]);
  const setMemoryEnabled = useCallback5(async (id, on) => {
    const prevValue = chatsRef.current.find((c) => c.id === id)?.memoryEnabled ?? true;
    setChats((prev) => prev.map((c) => c.id === id ? { ...c, memoryEnabled: on } : c));
    try {
      const updated = await persistence.updateChat(id, { memoryEnabled: on });
      setChats((prev) => prev.map((c) => c.id === id ? { ...c, memoryEnabled: updated.memoryEnabled ?? on } : c));
    } catch (e) {
      setChats((prev) => prev.map((c) => c.id === id ? { ...c, memoryEnabled: prevValue } : c));
      setError(e instanceof Error ? e.message : "Failed to switch memory");
      throw e;
    }
  }, [persistence]);
  const rename = useCallback5(async (id, title) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    try {
      const updated = await persistence.updateChat(id, { title: trimmed });
      setChats((prev) => prev.map((c) => c.id === id ? { ...c, title: updated.title } : c));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Rename failed");
    }
  }, [persistence]);
  const autoTitle = useCallback5(async (id, firstUserText) => {
    if (autoTitledRef.current.has(id)) return;
    const chat = chatsRef.current.find((c) => c.id === id);
    if (chat && chat.title && chat.title !== DEFAULT_CHAT_TITLE && !placeholdersRef.current?.includes(chat.title)) return;
    const title = deriveChatTitle(firstUserText);
    if (!title) return;
    autoTitledRef.current.add(id);
    try {
      const updated = await persistence.updateChat(id, { title });
      setChats((prev) => prev.map((c) => c.id === id ? { ...c, title: updated.title } : c));
    } catch {
      autoTitledRef.current.delete(id);
    }
  }, [persistence]);
  const captureOriginalRequest = useCallback5(async (id, text2) => {
    if (originalRequestCapturedRef.current.has(id)) return;
    const request = text2.trim();
    if (!request) return;
    const chat = chatsRef.current.find((c) => c.id === id);
    if (chat?.originalRequest?.trim()) return;
    originalRequestCapturedRef.current.add(id);
    const before = chat?.originalRequest;
    pendingRequestRef.current.set(id, request);
    setChats((prev) => prev.map((c) => c.id === id ? { ...c, originalRequest: request } : c));
    try {
      const updated = await persistence.updateChat(id, { originalRequest: request });
      pendingRequestRef.current.delete(id);
      setChats(
        (prev) => prev.map((c) => c.id === id ? { ...c, originalRequest: updated.originalRequest ?? request } : c)
      );
    } catch {
      pendingRequestRef.current.delete(id);
      originalRequestCapturedRef.current.delete(id);
      setChats((prev) => prev.map((c) => c.id === id && c.originalRequest === request ? { ...c, originalRequest: before } : c));
    }
  }, [persistence]);
  const summarize = useCallback5(async (id) => {
    setError("");
    try {
      const result = await persistence.summarizeChat(id);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Summarize failed");
    }
  }, [persistence, reload]);
  const archive = useCallback5(async (id) => {
    try {
      await persistence.archiveChat(id);
      setChats((prev) => prev.filter((c) => c.id !== id));
      if (activeIdRef.current === id) setActiveChatId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Archive failed");
    }
  }, [persistence, setActiveChatId]);
  const unarchive = useCallback5(async (id) => {
    try {
      await persistence.updateChat(id, { isArchived: false });
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unarchive failed");
    }
  }, [persistence, reload]);
  const remove = useCallback5(async (id) => {
    try {
      await persistence.deleteChat(id);
      forgetChatDelivery(id);
      setChats((prev) => prev.filter((c) => c.id !== id));
      if (activeIdRef.current === id) setActiveChatId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    }
  }, [persistence, setActiveChatId]);
  const assignToProject = useCallback5(async (id, projectId) => {
    if (assigningRef.current) return;
    assigningRef.current = true;
    setError("");
    try {
      const updated = await persistence.updateChat(id, { projectId });
      setChats((prev) => prev.map((c) => c.id === id ? { ...c, projectId: updated.projectId } : c));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to assign to project");
    } finally {
      assigningRef.current = false;
    }
  }, [persistence]);
  const touch = useCallback5(async (id) => {
    await reload();
    setActiveChatId(id);
  }, [reload, setActiveChatId]);
  const activeChat = useMemo6(
    () => chats.find((c) => c.id === activeChatId) ?? null,
    [chats, activeChatId]
  );
  return {
    chats,
    archivedChats,
    loading,
    error,
    activeChatId,
    activeChat,
    setError,
    select,
    create,
    rename,
    setCapability,
    setMode,
    setMemoryEnabled,
    autoTitle,
    captureOriginalRequest,
    summarize,
    archive,
    unarchive,
    remove,
    assignToProject,
    reload,
    touch
  };
}

// src/useArmedNewChat.ts
import { useCallback as useCallback6, useRef as useRef6, useState as useState7 } from "react";
function useArmedNewChat(chats) {
  const { activeChatId, activeChat, create, setMode, setMemoryEnabled } = chats;
  const [pendingMode, setPendingMode] = useState7(NEW_CHAT_MODE);
  const pendingModeRef = useRef6(NEW_CHAT_MODE);
  const pendingMemoryRef = useRef6(true);
  const selectMode = useCallback6(async (mode) => {
    pendingModeRef.current = mode;
    setPendingMode(mode);
    if (activeChatId != null) await setMode(activeChatId, mode);
  }, [activeChatId, setMode]);
  const armMemory = useCallback6((on) => {
    pendingMemoryRef.current = on;
  }, []);
  const createArmed = useCallback6(async (opts) => {
    const created = await create({ ...opts, mode: opts?.mode ?? pendingModeRef.current });
    if (created && !pendingMemoryRef.current) {
      try {
        await setMemoryEnabled(created.id, false);
      } catch {
        return created;
      }
    }
    return created;
  }, [create, setMemoryEnabled]);
  const chatMode = activeChat ? normalizeChatMode(activeChat.mode) : pendingMode;
  return { chatMode, selectMode, armMemory, createArmed };
}

// src/useBrainConversation.ts
import { useCallback as useCallback15, useMemo as useMemo9, useRef as useRef13, useState as useState13 } from "react";

// src/hostTranscriptRuntime.ts
var noStream = () => Promise.reject(new Error("This conversation has no Brain provider: its host stores the transcript and starts its own turns."));
var HOST_TRANSCRIPT_RUNTIME = {
  transport: { baseUrl: "", getToken: () => null },
  persistence: {},
  resolveSystemPrompt: () => "",
  stream: noStream
};

// src/useRunSnapshot.ts
import { useCallback as useCallback7, useSyncExternalStore } from "react";

// src/runStore/engineRun.ts
async function startEngineRun(key, engine) {
  const c = getCell(key);
  if (c.running) return false;
  c.trace = [];
  beginRun(c);
  c.turn = { id: null, startedAt: Date.now() };
  emit(c);
  const signal = c.abort.signal;
  const control = {
    signal,
    trace: (event) => pushTrace(c, event),
    confirm: (req) => requestRunConfirm(key, req),
    correlate: (id) => {
      if (c.turn && !signal.aborted) {
        c.turn = { ...c.turn, id };
        emit(c);
      }
    },
    text: (delta) => {
      if (signal.aborted || !delta) return;
      c.streamingText += delta;
      emitStreaming(c);
    },
    append: (message) => {
      c.streamingText = "";
      recordAppended(c, message);
      emit(c);
    },
    activity: (next) => {
      if (!signal.aborted) setActivity(c, next);
    }
  };
  try {
    await engine(control);
  } catch (e) {
    if (!signal.aborted) {
      c.error = e instanceof Error ? e.message : "Reply failed";
      c.errorAction = chatErrorAction(e);
      recordRunFailure(c, "agent.run", c.error);
    }
  } finally {
    c.running = false;
    c.streamingText = "";
    c.abort = null;
    c.activity = null;
    c.turn = null;
    c.pendingConfirm = null;
    c.confirmResolver = null;
    emit(c);
  }
  return true;
}

// src/useRunSnapshot.ts
function useRunSnapshot(key) {
  const subscribe = useCallback7(
    (onChange) => key == null ? () => void 0 : subscribeRun(key, onChange),
    [key]
  );
  const read = () => getRunSnapshot(key);
  return useSyncExternalStore(subscribe, read, read);
}

// src/injectedTurn.ts
var INJECTED_TURN_META_KEY = "injected";
function withInjectedMeta(base) {
  return { ...base ?? {}, [INJECTED_TURN_META_KEY]: true };
}
function injectedTurnIdsOf(history) {
  return history.filter((m) => m.role === "user" && isInjectedTurnMetadata(m.metadata)).map((m) => m.id);
}
function isInjectedTurnMetadata(metadata) {
  let meta = metadata;
  if (typeof meta === "string") {
    if (!meta.includes(INJECTED_TURN_META_KEY)) return false;
    meta = parseMetadataJson(meta);
  }
  return typeof meta === "object" && meta !== null && meta[INJECTED_TURN_META_KEY] === true;
}
function parseMetadataJson(text2) {
  try {
    return JSON.parse(text2);
  } catch {
    return null;
  }
}

// src/useChatTranscript.ts
import { useCallback as useCallback8, useEffect as useEffect8, useRef as useRef7, useState as useState8 } from "react";

// src/mergeTranscript.ts
function mergeTranscript(base, extra) {
  if (extra.length === 0) return base;
  const have = new Set(base.map((m) => m.id));
  const fresh = extra.filter((m) => !have.has(m.id));
  if (fresh.length === 0) return base;
  return [...base, ...fresh].sort((a, b) => a.seq - b.seq);
}

// src/useChatTranscript.ts
var NO_MESSAGES = [];
function useChatTranscript(persistence, chatId, snapshot, callbacks) {
  const cb = useRef7(callbacks);
  cb.current = callbacks;
  const [held, setHeld] = useState8({ chatId, list: [] });
  const messages = held.chatId === chatId ? held.list : NO_MESSAGES;
  const updateMessages = useCallback8((forChat, update) => {
    setHeld((cur) => cur.chatId === forChat ? { chatId: forChat, list: update(cur.list) } : cur);
  }, []);
  const [loadingMessages, setLoadingMessages] = useState8(false);
  const [reloadNonce, setReloadNonce] = useState8(0);
  const reloadMessages = useCallback8(() => setReloadNonce((n2) => n2 + 1), []);
  const loadSeq = useRef7(0);
  const loading = useRef7(false);
  const trailing = useRef7(false);
  const requestReload = useCallback8(() => {
    if (loading.current) {
      trailing.current = true;
      return;
    }
    reloadMessages();
  }, [reloadMessages]);
  useEffect8(() => {
    let cancelled = false;
    const seq = loadSeq.current += 1;
    trailing.current = false;
    if (chatId == null) {
      loading.current = false;
      setHeld({ chatId: null, list: [] });
      return;
    }
    loading.current = true;
    setLoadingMessages(true);
    cb.current.onLoadStart();
    persistence.getMessages(chatId).then((list) => {
      if (!cancelled) setHeld({ chatId, list: mergeTranscript(list, getRunSnapshot(chatId).appended) });
    }).catch((e) => {
      if (!cancelled) cb.current.onLoadError(e instanceof Error ? e.message : "Failed to load messages");
    }).finally(() => {
      if (cancelled) return;
      setLoadingMessages(false);
      if (seq !== loadSeq.current) return;
      loading.current = false;
      if (trailing.current) {
        trailing.current = false;
        reloadMessages();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [persistence, chatId, reloadNonce, reloadMessages]);
  useEffect8(() => {
    if (typeof chatId !== "number") return;
    let cancelled = false;
    void replayPendingWords(chatId, persistence).then((saved) => {
      if (saved > 0 && !cancelled) reloadMessages();
    });
    return () => {
      cancelled = true;
    };
  }, [persistence, chatId, reloadMessages]);
  useEffect8(() => {
    if (chatId == null || !persistence.subscribeMessages) return;
    return persistence.subscribeMessages(chatId, requestReload);
  }, [persistence, chatId, requestReload]);
  const lastMarkedRef = useRef7(null);
  useEffect8(() => {
    if (chatId == null || !persistence.markChatRead || messages.length === 0) return;
    let maxSeq = 0;
    for (const m of messages) if (m.seq > maxSeq) maxSeq = m.seq;
    if (maxSeq <= 0) return;
    const prev = lastMarkedRef.current;
    if (prev && prev.chatId === chatId && prev.seq >= maxSeq) return;
    lastMarkedRef.current = { chatId, seq: maxSeq };
    void persistence.markChatRead(chatId, maxSeq).catch(() => {
      if (lastMarkedRef.current?.chatId === chatId) lastMarkedRef.current = prev;
    });
  }, [persistence, chatId, messages]);
  useEffect8(() => {
    const appended = snapshot.appended;
    if (appended.length === 0) return;
    updateMessages(chatId, (prev) => mergeTranscript(prev, appended));
  }, [snapshot.messagesEpoch, snapshot.appended, chatId, updateMessages]);
  return { messages, updateMessages, loadingMessages, reloadMessages };
}

// src/usePendingTurns.ts
import { useCallback as useCallback9, useMemo as useMemo7, useRef as useRef8, useState as useState9 } from "react";
var NO_SLOTS = /* @__PURE__ */ new Map();
function pendingTurnShown(slot, messages) {
  if (!slot) return null;
  const landed = messages.some((m) => m.role === "user" && !slot.seen.has(m.id) && m.content.includes(slot.text));
  if (landed) return null;
  return { text: slot.text, ...slot.attachments?.length ? { attachments: slot.attachments } : {} };
}
function usePendingTurns(chatId, messages, options) {
  const [slots, setSlots] = useState9(NO_SLOTS);
  const messagesRef = useRef8(messages);
  messagesRef.current = messages;
  const currentChatRef = useRef8(options?.currentChat);
  currentChatRef.current = options?.currentChat;
  const open2 = useCallback9((chat, text2, attachments) => {
    setSlots((cur) => {
      const have = cur.get(chat);
      if (have && have.text === text2) return cur;
      const next = new Map(cur);
      next.set(chat, {
        text: text2,
        ...attachments && attachments.length > 0 ? { attachments: [...attachments] } : {},
        seen: new Set(messagesRef.current.map((m) => m.id))
      });
      return next;
    });
  }, []);
  const close = useCallback9((chat) => {
    setSlots((cur) => {
      if (!cur.has(chat)) return cur;
      const next = new Map(cur);
      next.delete(chat);
      return next;
    });
  }, []);
  const rekey = useCallback9((from, to) => {
    setSlots((cur) => {
      const slot2 = cur.get(from);
      if (!slot2) return cur;
      const next = new Map(cur);
      next.delete(from);
      next.set(to, slot2);
      return next;
    });
  }, []);
  const announceTurn = useCallback9((text2, opts) => {
    const chat = opts && "chat" in opts ? opts.chat ?? null : currentChatRef.current?.() ?? null;
    if (text2 == null) close(chat);
    else open2(chat, text2.trim());
  }, [open2, close]);
  const slot = slots.get(chatId);
  const pendingTurn = useMemo7(() => pendingTurnShown(slot, messages), [slot, messages]);
  return { pendingTurn, announceTurn, servedBy: options?.servedBy, open: open2, close, rekey };
}

// src/useAutoReplyTrailingTurn.ts
import { useEffect as useEffect9 } from "react";

// src/userTurnRuns.ts
import { isConsolidationMarker } from "@seanhogg/builderforce-memory/working";
function startsRun(text2) {
  return !stopIntent(text2);
}
function unansweredTurnIndex(messages) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (isStepMessage(message) || isConsolidationMarker(message) || isComposerCommandMessage(message)) continue;
    return message.role === "user" && !isMidTurnMetadata(message.metadata) && startsRun(message.content) ? i : -1;
  }
  return -1;
}

// src/useAutoReplyTrailingTurn.ts
function useAutoReplyTrailingTurn({ chatId, enabled = true, loadingMessages, localSending, messages, repliedRef, reply }) {
  useEffect9(() => {
    if (!enabled || chatId == null || loadingMessages || localSending || messages.length === 0) return;
    if (isLive(chatId)) return;
    const last = messages[messages.length - 1];
    if (last.role !== "user") return;
    if (isComposerCommandMessage(last)) return;
    if (isDirectedToParticipant(last)) return;
    if (isMidTurnMetadata(last.metadata)) return;
    if (!startsRun(last.content)) return;
    if (repliedRef.current === chatId) return;
    repliedRef.current = chatId;
    reply(chatId, last);
  }, [enabled, chatId, loadingMessages, localSending, messages, repliedRef, reply]);
}

// src/useComposerAttachments.ts
import { useCallback as useCallback10, useEffect as useEffect10, useMemo as useMemo8, useRef as useRef9, useState as useState10 } from "react";
function objectUrlOf(file) {
  try {
    return typeof URL !== "undefined" && typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : void 0;
  } catch {
    return void 0;
  }
}
function revoke(url) {
  if (!url) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
  }
}
var isImage = (type) => !!type?.startsWith("image/");
var stagedSeq = 0;
function useComposerAttachments(persistence, imagePrep) {
  const [pending, setPending] = useState10([]);
  const [staged, setStaged] = useState10([]);
  const locals = useRef9(/* @__PURE__ */ new Map());
  const dropped = useRef9(/* @__PURE__ */ new Set());
  const forgetLocal = useCallback10((key) => {
    revoke(locals.current.get(key)?.url);
    locals.current.delete(key);
  }, []);
  const mounted = useRef9(true);
  useEffect10(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const l of locals.current.values()) revoke(l.url);
      locals.current.clear();
    };
  }, []);
  const attach = useCallback10(async (file) => {
    stagedSeq += 1;
    const key = `staged-${Date.now().toString(36)}-${stagedSeq}`;
    locals.current.set(key, { url: objectUrlOf(file), type: file.type, size: file.size });
    setStaged((prev) => [...prev, { key, name: file.name, type: file.type, size: file.size, status: "uploading" }]);
    try {
      const attachment = await prepareAttachment(file, persistence, imagePrep);
      if (dropped.current.delete(key)) return;
      const local = locals.current.get(key);
      locals.current.delete(key);
      if (!mounted.current) {
        revoke(local?.url);
        return;
      }
      if (local) locals.current.set(attachment.key, local);
      setStaged((prev) => prev.filter((s) => s.key !== key));
      setPending((prev) => [...prev, attachment]);
    } catch (e) {
      if (dropped.current.delete(key)) return;
      if (!mounted.current) {
        forgetLocal(key);
        return;
      }
      const error = e instanceof Error && e.message ? e.message : "";
      setStaged((prev) => prev.map((s) => s.key === key ? { ...s, status: "error", error } : s));
    }
  }, [persistence, imagePrep, forgetLocal]);
  const remove = useCallback10((key) => {
    forgetLocal(key);
    setStaged((prev) => {
      const hit = prev.find((s) => s.key === key);
      if (!hit) return prev;
      if (hit.status === "uploading") dropped.current.add(key);
      return prev.filter((s) => s.key !== key);
    });
    setPending((prev) => prev.filter((a) => a.key !== key));
  }, [forgetLocal]);
  const take = useCallback10((files) => {
    if (files.length === 0) return;
    const keys = new Set(files.map((a) => a.key));
    for (const k of keys) forgetLocal(k);
    setPending((prev) => prev.some((a) => keys.has(a.key)) ? prev.filter((a) => !keys.has(a.key)) : prev);
  }, [forgetLocal]);
  const restore = useCallback10((files) => {
    if (files.length === 0) return;
    setPending((prev) => {
      const have = new Set(prev.map((a) => a.key));
      const back = files.filter((a) => !have.has(a.key));
      return back.length > 0 ? [...back, ...prev] : prev;
    });
  }, []);
  const chips = useMemo8(() => [
    ...pending.map((a) => {
      const local = locals.current.get(a.key);
      const type = a.type || local?.type;
      return {
        key: a.key,
        name: a.name,
        ...type ? { type } : {},
        ...local ? { size: local.size } : {},
        ...a.imageUrl || local?.url && isImage(type) ? { imageUrl: local?.url && isImage(type) ? local.url : a.imageUrl } : {},
        ...local?.url ? { localUrl: local.url } : {}
      };
    }),
    ...staged.map((s) => {
      const url = locals.current.get(s.key)?.url;
      return {
        key: s.key,
        name: s.name,
        ...s.type ? { type: s.type } : {},
        size: s.size,
        ...url && isImage(s.type) ? { imageUrl: url } : {},
        ...url ? { localUrl: url } : {},
        status: s.status,
        ...s.error ? { error: s.error } : {}
      };
    })
  ], [pending, staged]);
  const uploading = staged.some((s) => s.status === "uploading");
  return { pending, chips, uploading, attach, remove, take, restore };
}

// src/useContinuation.ts
import { useCallback as useCallback11, useEffect as useEffect11, useRef as useRef10 } from "react";
function useContinuation(persistence, prepareRun) {
  const latest = useRef10({ persistence, prepareRun });
  latest.current = { persistence, prepareRun };
  const bound = useRef10(/* @__PURE__ */ new Map());
  useEffect11(() => {
    const mine = bound.current;
    return () => {
      for (const [chatId, binding] of mine) releaseContinuation(chatId, binding);
      mine.clear();
    };
  }, []);
  return useCallback11((chatId) => {
    if (getRunDriver()) return;
    const binding = {
      ports: () => latest.current.persistence,
      prepareRun: (id) => latest.current.prepareRun ? latest.current.prepareRun(id) : Promise.resolve({})
    };
    bound.current.set(chatId, binding);
    continueOnSettle(chatId, binding);
  }, []);
}

// src/contextUsage.ts
var LLM_COMPLETE = "llm.complete";
var positive2 = (n2) => typeof n2 === "number" && Number.isFinite(n2) && n2 > 0 ? Math.floor(n2) : void 0;
function usageFrom(args, usage) {
  const promptTokens = positive2(usage?.prompt);
  if (promptTokens === void 0) return null;
  const a = args ?? {};
  const contextWindow = positive2(a.contextWindow);
  return {
    promptTokens,
    ...contextWindow !== void 0 ? { contextWindow } : {},
    ...typeof a.model === "string" && a.model ? { model: a.model } : {}
  };
}
var rowUsage = /* @__PURE__ */ new WeakMap();
function usageOfRow(m) {
  if (rowUsage.has(m)) return rowUsage.get(m);
  const parsed = parseStepMessage(m.metadata);
  const found = parsed && parsed.step.category === "llm" && parsed.step.label === LLM_COMPLETE ? usageFrom(parsed.step.args, parsed.step.usage) : null;
  rowUsage.set(m, found);
  return found;
}
function contextUsageOf(messages, trace2) {
  for (let i = trace2.length - 1; i >= 0; i--) {
    const ev = trace2[i];
    if (ev.category !== "llm" || ev.label !== LLM_COMPLETE) continue;
    const found = usageFrom(ev.args, ev.usage);
    if (found) return found;
  }
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!isStepMessage(m)) continue;
    const found = usageOfRow(m);
    if (found) return found;
  }
  return null;
}

// src/launchCancel.ts
import { useCallback as useCallback12, useRef as useRef11 } from "react";
function useLaunchCancel(sendingRef) {
  const cancelledLaunchRef = useRef11(/* @__PURE__ */ new Set());
  const launchingRef = useRef11(/* @__PURE__ */ new Set());
  const draftMadeRef = useRef11(/* @__PURE__ */ new Map());
  const beginDraftSend = useCallback12((token) => {
    const send = { token, chat: null, cancelled: false };
    const sends = draftMadeRef.current.get(token);
    if (sends) sends.add(send);
    else draftMadeRef.current.set(token, /* @__PURE__ */ new Set([send]));
    return send;
  }, []);
  const endDraftSend = useCallback12((send) => {
    const sends = draftMadeRef.current.get(send.token);
    if (!sends) return;
    sends.delete(send);
    if (sends.size === 0) draftMadeRef.current.delete(send.token);
  }, []);
  const stopChat = useCallback12((id) => {
    if ((sendingRef.current.has(id) || launchingRef.current.has(id)) && !isRunning(id)) cancelledLaunchRef.current.add(id);
    stopRun(id);
  }, [sendingRef]);
  const stopConversation = useCallback12((chatId, draft) => {
    if (chatId != null) {
      for (const sends of draftMadeRef.current.values()) for (const send of sends) if (send.chat === chatId) send.cancelled = true;
      stopChat(chatId);
      return;
    }
    if (draft === void 0) {
      if (sendingRef.current.has(null)) cancelledLaunchRef.current.add(null);
      return;
    }
    for (const send of draftMadeRef.current.get(draft) ?? []) send.cancelled = true;
  }, [stopChat, sendingRef]);
  return { cancelledLaunchRef, launchingRef, beginDraftSend, endDraftSend, stopConversation };
}

// src/buildConversationRequest.ts
import { scopeToConsolidation as scopeToConsolidation2 } from "@seanhogg/builderforce-memory/working";

// src/priorResearch.ts
var ENTRY_RESULT_CHARS = 1200;
var ENTRY_ARGS_CHARS = 200;
var DIGEST_CHARS = 12e3;
var MAX_ENTRIES = 40;
var HEADER = [
  "## Already done earlier in this chat",
  "Earlier turns of this conversation already ran the tool calls below (newest first, each result trimmed). Their results are NOT in the transcript above \u2014 this list is the record of them.",
  "Build on it. Do not repeat a call listed here to rediscover what it already answered; re-run one only when you need a part of its result that is not shown, or when the target may have changed since (for example, a file this chat has edited).",
  "Files listed here were already read in this chat; re-read one only if you changed it or need lines not shown."
].join("\n");
function clip(text2, max) {
  return text2.length > max ? `${text2.slice(0, max - 1)}\u2026` : text2;
}
function resultText(result) {
  if (typeof result === "string") return result;
  try {
    return JSON.stringify(result) ?? "";
  } catch {
    return String(result);
  }
}
function priorResearchDigest(history) {
  const entries = [];
  const seen = /* @__PURE__ */ new Set();
  let size = HEADER.length;
  for (let i = history.length - 1; i >= 0 && entries.length < MAX_ENTRIES; i -= 1) {
    const message = history[i];
    if (!isStepMessage(message)) continue;
    const parsed = parseStepMessage(message.metadata);
    if (!parsed || parsed.step.category !== "tool") continue;
    const { label, args, result, isError } = parsed.step;
    if (args == null && result == null) continue;
    const fullArgs = args == null ? "" : stableStringify(args);
    const key = `${label}|${fullArgs}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = `- ${label}(${clip(fullArgs, ENTRY_ARGS_CHARS)})${isError ? " \u2014 FAILED" : ""}
  \u2192 ${clip(resultText(result), ENTRY_RESULT_CHARS)}`;
    if (size + entry.length + 1 > DIGEST_CHARS) break;
    entries.push(entry);
    size += entry.length + 1;
  }
  return entries.length > 0 ? [HEADER, ...entries].join("\n") : null;
}

// src/buildConversationRequest.ts
function buildConversationRequest(base, history, researchFrom, userTurn, userTurnMessageId, turnInjected = false) {
  const seed = transcriptSeedOf(history);
  const injectedTurnIds = [...injectedTurnIdsOf(history), ...turnInjected && userTurnMessageId != null ? [userTurnMessageId] : []];
  return {
    entryPoint: base.entryPoint,
    resolvedSystemPrompt: base.fullSystemPrompt,
    ...base.opening ? { opening: base.opening } : {},
    tools: base.toolSpecs && base.toolSpecs.length > 0 ? base.toolSpecs : void 0,
    model: base.model,
    modelStrict: base.modelStrict,
    routingMode: base.routingMode,
    pickFallbackModel: base.pickFallbackModel,
    ...base.windowSources ? { windowSources: base.windowSources } : {},
    ...base.onDeviceTasks ? { onDeviceTasks: base.onDeviceTasks } : {},
    maxTokens: base.maxTokens,
    reasoning: base.reasoning,
    runTool: base.runTool,
    needsConfirm: base.needsConfirm,
    answerQuestion: base.answerQuestion,
    stream: base.stream,
    persistence: base.persistence,
    onActivity: base.onActivity,
    evermind: base.evermind,
    augmentSystemPrompt: base.augmentSystemPrompt,
    seed: seed.messages,
    seedIds: seed.ids,
    ...injectedTurnIds.length > 0 ? { injectedTurnIds } : {},
    priorResearch: priorResearchDigest(scopeToConsolidation2(researchFrom)),
    userTurn,
    ...userTurnMessageId != null ? { userTurnMessageId } : {},
    projectId: base.projectId,
    chatMode: base.chatMode,
    chatRoster: base.chatRoster
  };
}

// src/requestAddressedReplies.ts
async function requestAddressedReplies(opts) {
  const { persistence, chatId, addressedTo, onReply, onError } = opts;
  const agents = directedAgentRecipients(addressedTo);
  if (agents.length === 0) return;
  if (!persistence.requestAgentReply) {
    onError("This session cannot ask an agent to reply.");
    return;
  }
  for (const agent of agents) {
    try {
      const reply = await persistence.requestAgentReply(chatId, { agentRef: agent.ref, agentName: agent.name });
      if (reply) onReply(reply);
    } catch (e) {
      onError(e instanceof Error ? e.message : "The agent could not reply.");
    }
  }
}

// src/useConversationRatings.ts
import { useCallback as useCallback13, useEffect as useEffect12, useRef as useRef12, useState as useState11 } from "react";

// src/turnRating.ts
function ratedTurnTool(messages, messageId) {
  const index = messages.findIndex((m) => m.id === messageId);
  if (index < 0) return null;
  for (let i = index - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (!isStepMessage(message)) return null;
    const parsed = parseStepMessage(message.metadata ?? null);
    if (parsed?.step.category === "tool") return parsed.step.label || null;
  }
  return null;
}
function ratedTurnContext(messages, messageId) {
  const message = messages.find((m) => m.id === messageId);
  return {
    model: message && parseMessageProvenance(message)?.model || "",
    toolName: ratedTurnTool(messages, messageId)
  };
}
function localRatingVerdict(messages, messageId, rating, chatId) {
  if (rating === 0 || chatId == null) return null;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.role !== "assistant" || isStepMessage(message)) continue;
    return message.id === messageId ? { chatId, passed: rating === 1 } : null;
  }
  return null;
}
function withRating(ratings, messageId, rating) {
  const next = { ...ratings };
  if (rating === 0) delete next[messageId];
  else next[messageId] = rating;
  return next;
}

// src/useConversationRatings.ts
function ratingsFromMessages(messages) {
  const map = {};
  for (const msg of messages) {
    if (!msg.metadata) continue;
    try {
      const meta = JSON.parse(msg.metadata);
      if (meta.feedback === "up") map[msg.id] = 1;
      else if (meta.feedback === "down") map[msg.id] = -1;
    } catch {
    }
  }
  return map;
}
function useConversationRatings(persistence, chatId, messages, onFailure, failureLabel) {
  const [ratings, setRatings] = useState11({});
  const messagesRef = useRef12(messages);
  messagesRef.current = messages;
  const ratingsRef = useRef12(ratings);
  ratingsRef.current = ratings;
  useEffect12(() => {
    setRatings(ratingsFromMessages(messages));
  }, [messages]);
  const rateMessage = useCallback13(async (msg, rating) => {
    const before = ratingsRef.current[msg.id] ?? 0;
    setRatings((prev) => withRating(prev, msg.id, rating));
    const revert = () => setRatings((prev) => withRating(prev, msg.id, before));
    const context = ratedTurnContext(messagesRef.current, msg.id);
    const localVerdict = localRatingVerdict(messagesRef.current, msg.id, rating, typeof chatId === "number" ? chatId : null);
    if (localVerdict) submitLocalTurnVerdict(localVerdict.chatId, localVerdict.passed);
    try {
      const filed = await persistence.setMessageFeedback(
        msg.id,
        rating === 1 ? "up" : rating === -1 ? "down" : null,
        { toolName: context.toolName, chatId, ...localVerdict ? { localVerdict } : {} }
      );
      if (filed?.ok === false) revert();
    } catch (error) {
      revert();
      const reason = error instanceof Error ? error.message : String(error);
      onFailure?.(failureLabel ? failureLabel(reason) : reason);
    }
  }, [persistence, chatId, onFailure, failureLabel]);
  return { ratings, rateMessage };
}

// src/useRatingNotice.ts
import { useCallback as useCallback14, useEffect as useEffect13, useState as useState12 } from "react";
function useRatingNotice(chatId, chatIdRef) {
  const [ratingNotice, setRatingNotice] = useState12("");
  useEffect13(() => {
    setRatingNotice("");
  }, [chatId]);
  const reportRatingFailure = useCallback14((message) => {
    if (chatIdRef.current === chatId) setRatingNotice(message);
  }, [chatId, chatIdRef]);
  const clearRatingNotice = useCallback14(() => setRatingNotice(""), []);
  return { ratingNotice, reportRatingFailure, clearRatingNotice };
}

// src/useBrainConversation.ts
function useBrainConversation(options) {
  const runtime = useOptionalBrainConfig();
  if (!runtime && !options.hostTranscript) throw new Error("useBrainConfig must be used within a BrainProvider");
  const { persistence, resolveSystemPrompt, stream, imagePrep } = runtime ?? HOST_TRANSCRIPT_RUNTIME;
  const {
    entryPoint,
    chatId,
    hostTranscript,
    hostRatingPersistence,
    modality = "designer",
    projectId,
    extraSystem,
    opening,
    systemPrompt,
    model,
    modelStrict,
    routingMode,
    pickFallbackModel,
    windowSources,
    onDeviceTasks,
    maxTokens,
    reasoning,
    toolSpecs,
    runTool,
    needsConfirm,
    answerQuestion,
    ensureChatId,
    drafts,
    onActivity,
    onFirstUserTurn,
    evermind,
    augmentSystemPrompt,
    chatMode,
    chatRoster,
    prepareRun,
    ratingFailureLabel
  } = options;
  const sendingRef = useRef13(/* @__PURE__ */ new Set());
  const [sendingChats, setSendingChats] = useState13(sendingRef.current);
  const { cancelledLaunchRef, launchingRef, beginDraftSend, endDraftSend, stopConversation } = useLaunchCancel(sendingRef);
  const markSending = useCallback15((key, on) => {
    const next = new Set(sendingRef.current);
    if (on) next.add(key);
    else next.delete(key);
    sendingRef.current = next;
    setSendingChats(next);
  }, []);
  const localSending = sendingChats.has(chatId);
  const chatIdRef = useRef13(chatId);
  chatIdRef.current = chatId;
  const [localError, setLocalError] = useState13("");
  const composer = useComposerAttachments(persistence, imagePrep);
  const { pending: pendingAttachments, chips: attachmentChips, uploading } = composer;
  const autoRepliedChatIdRef = useRef13(null);
  const snapshot = useRunSnapshot(chatId);
  const loaded = useChatTranscript(persistence, hostTranscript ? null : chatId, snapshot, {
    onLoadStart: () => setLocalError(""),
    onLoadError: setLocalError
  });
  const { updateMessages, reloadMessages } = loaded;
  const messages = hostTranscript ?? loaded.messages;
  const loadingMessages = hostTranscript ? false : loaded.loadingMessages;
  const pending = usePendingTurns(chatId, messages, {
    currentChat: () => chatIdRef.current,
    servedBy: snapshot.servedBy
  });
  const { open: openPending, close: closePending, rekey: rekeyPending, announceTurn } = pending;
  const { ratingNotice, reportRatingFailure, clearRatingNotice } = useRatingNotice(chatId, chatIdRef);
  const { ratings, rateMessage } = useConversationRatings(hostRatingPersistence ?? persistence, chatId, messages, reportRatingFailure, ratingFailureLabel);
  const resolvedSystemPrompt = systemPrompt ?? resolveSystemPrompt(modality);
  const fullSystemPrompt = extraSystem ? `${resolvedSystemPrompt}
${extraSystem}` : resolvedSystemPrompt;
  const runOnActivity = typeof chatId === "number" ? onActivity : void 0;
  const requestBase = useMemo9(() => ({
    entryPoint,
    fullSystemPrompt,
    opening,
    toolSpecs,
    model,
    modelStrict,
    routingMode,
    pickFallbackModel,
    windowSources,
    onDeviceTasks,
    maxTokens,
    reasoning,
    runTool,
    needsConfirm,
    answerQuestion,
    stream,
    persistence,
    onActivity: runOnActivity,
    evermind,
    augmentSystemPrompt,
    projectId,
    chatMode,
    chatRoster
  }), [entryPoint, fullSystemPrompt, opening, toolSpecs, model, modelStrict, routingMode, pickFallbackModel, windowSources, onDeviceTasks, maxTokens, reasoning, runTool, needsConfirm, answerQuestion, stream, persistence, runOnActivity, evermind, augmentSystemPrompt, projectId, chatMode, chatRoster]);
  const buildRequest = useCallback15(
    (history, researchFrom, userTurn, userTurnMessageId, turnInjected = false) => buildConversationRequest(requestBase, history, researchFrom, userTurn, userTurnMessageId, turnInjected),
    [requestBase]
  );
  const bindContinuation = useContinuation(persistence, prepareRun);
  const launch = useCallback15(async (id, request, draftSend = null) => {
    launchingRef.current.add(id);
    try {
      let extra = null;
      if (prepareRun && typeof id === "number") {
        try {
          extra = await prepareRun(id);
        } catch (e) {
          if (chatIdRef.current === id) setLocalError(e instanceof Error ? e.message : "Could not start the run.");
          return;
        }
      }
      if (cancelledLaunchRef.current.delete(id) || draftSend?.cancelled) {
        const row = await stopBeforeStart(id, id, persistence, void 0, extra?.runId ?? request.runId);
        if (row) updateMessages(id, (prev) => [...prev, row]);
        return;
      }
      if (draftSend) endDraftSend(draftSend);
      if (typeof id === "number") bindContinuation(id);
      await startRun(id, { ...request, ...extra });
    } finally {
      launchingRef.current.delete(id);
      cancelledLaunchRef.current.delete(id);
    }
  }, [prepareRun, persistence, updateMessages, bindContinuation, endDraftSend]);
  const send = useCallback15(
    async (text2, opts) => {
      const trimmed = text2.trim();
      if (!trimmed || sendingRef.current.has(chatId) || isLive(chatId)) return false;
      const addressedTo = opts?.addressedTo ?? null;
      const origin = chatId;
      markSending(origin, true);
      openPending(origin, trimmed, opts?.attachments ?? pendingAttachments);
      let id = chatId;
      const draft = opts?.draft ?? (id == null && chatIdRef.current == null ? drafts?.adopt() : void 0);
      const draftSend = id == null && draft != null ? beginDraftSend(draft) : null;
      if (id == null) {
        try {
          id = await ensureChatId?.(draft) ?? null;
        } catch {
          id = null;
        }
        const cancelled = cancelledLaunchRef.current.delete(origin);
        if (id == null) {
          if (draftSend) endDraftSend(draftSend);
          markSending(origin, false);
          closePending(origin);
          setLocalError("Could not start a chat.");
          return false;
        }
        if (cancelled) cancelledLaunchRef.current.add(id);
        if (draftSend) draftSend.chat = id;
        markSending(id, true);
        markSending(origin, false);
        rekeyPending(origin, id);
      }
      const runChatId = id;
      const stillOpen = () => chatIdRef.current === runChatId || chatIdRef.current === origin;
      autoRepliedChatIdRef.current = runChatId;
      const given = opts?.attachments !== void 0;
      let attachments = [];
      try {
        attachments = [...opts?.attachments ?? pendingAttachments];
        composer.take(attachments);
        setLocalError("");
        const { displayContent, turn } = await composeUserTurn(trimmed, attachments, persistence);
        const metadata = withDirectedMetadata(directedRecipientList(addressedTo), opts?.injected ? withInjectedMeta(turn.meta) : turn.meta);
        const [userMsg] = await persistence.sendMessages(runChatId, [{ role: "user", content: displayContent, metadata }]);
        updateMessages(runChatId, (prev) => [...prev, userMsg]);
        closePending(runChatId);
        if (typeof runChatId === "number") {
          onActivity?.(runChatId);
          if (messages.length === 0) onFirstUserTurn?.(runChatId, trimmed, displayContent);
          if (addressedTo) {
            await requestAddressedReplies({
              persistence,
              chatId: runChatId,
              addressedTo,
              onReply: (reply) => {
                updateMessages(runChatId, (prev) => reply.id != null && prev.some((m) => m.id === reply.id) ? prev : [...prev, reply]);
                onActivity?.(runChatId);
              },
              onError: (message) => {
                if (stillOpen()) setLocalError(message);
              }
            });
            return true;
          }
        }
        const runs = attachments.length > 0 || startsRun(trimmed);
        if (runs) await launch(runChatId, buildRequest(messages, messages, turn.content, userMsg?.id, opts?.injected === true), draftSend).catch((err) => {
          if (stillOpen()) setLocalError(err instanceof Error ? err.message : "Run failed");
        });
        return true;
      } catch (e) {
        closePending(runChatId);
        if (!given) composer.restore(attachments);
        if (stillOpen()) setLocalError(e instanceof Error ? e.message : "Send failed");
        return false;
      } finally {
        cancelledLaunchRef.current.delete(runChatId);
        if (draftSend) endDraftSend(draftSend);
        markSending(runChatId, false);
        closePending(runChatId);
      }
    },
    [persistence, chatId, markSending, openPending, closePending, rekeyPending, composer.take, composer.restore, pendingAttachments, messages, ensureChatId, drafts, buildRequest, launch, onActivity, onFirstUserTurn, updateMessages, beginDraftSend, endDraftSend]
  );
  const replyToTrailingTurn = useCallback15((id, last) => {
    setLocalError("");
    void launch(id, buildRequest(messages.slice(0, -1), messages, userTurnContentOf(last), last.id, isInjectedTurnMetadata(last.metadata)));
  }, [messages, buildRequest, launch]);
  useAutoReplyTrailingTurn({ chatId, enabled: !hostTranscript, loadingMessages, localSending, messages, repliedRef: autoRepliedChatIdRef, reply: replyToTrailingTurn });
  const retryLastTurn = useCallback15(() => {
    if (chatId == null || sendingRef.current.has(chatId) || isLive(chatId)) return false;
    const index = unansweredTurnIndex(messages);
    if (index < 0) return false;
    const turn = messages[index];
    if (isDirectedToParticipant(turn)) return false;
    autoRepliedChatIdRef.current = chatId;
    setLocalError("");
    clearRunError(chatId);
    void launch(chatId, buildRequest(messages.slice(0, index), messages, userTurnContentOf(turn), turn.id, isInjectedTurnMetadata(turn.metadata)));
    return true;
  }, [chatId, messages, buildRequest, launch]);
  const resolveConfirm = useCallback15((ok) => {
    if (chatId != null) resolveRunConfirm(chatId, ok);
  }, [chatId]);
  const clearError = useCallback15(() => {
    setLocalError("");
    clearRunError(chatId);
  }, [chatId]);
  const stop = useCallback15((draft) => stopConversation(chatId, draft), [chatId, stopConversation]);
  const buildTriageReport = useCallback15(
    (agentLabel, surface2) => buildBrainTriageReport({
      capturedAt: (/* @__PURE__ */ new Date()).toISOString(),
      events: [...getRunTrace(chatId), ...getRunWorkflow(chatId)],
      messages,
      chatId: typeof chatId === "number" ? chatId : null,
      agentLabel,
      surface: surface2,
      configuredModel: model,
      error: localError || snapshot.error
    }),
    [chatId, messages, localError, snapshot.error, model]
  );
  const contextUsage = useMemo9(() => contextUsageOf(messages, snapshot.trace), [messages, snapshot.trace]);
  return {
    messages,
    pendingTurn: pending.pendingTurn,
    announceTurn,
    servedBy: pending.servedBy,
    loadingMessages,
    reloadMessages,
    // A turn that is only announced (its host's pre-send stage is running) already counts as in flight: the transcript shows
    // the same waiting row it shows between turns from the moment the person submits.
    sending: localSending || isLive(chatId) || pending.pendingTurn != null,
    runLive: isLive(chatId),
    error: localError || snapshot.error,
    // What the user can DO about `error` (reconnect / upgrade / add a card), when the failure was actionable.
    // Only meaningful for a RUN error — a local error (e.g. a failed rename) has no gateway verdict behind it.
    errorAction: localError ? null : snapshot.errorAction,
    streamingText: snapshot.streamingText,
    activity: snapshot.activity,
    ratings,
    pendingAttachments,
    attachmentChips,
    uploading,
    send,
    retryLastTurn,
    stop,
    rateMessage,
    ratingNotice,
    clearRatingNotice,
    attach: composer.attach,
    removeAttachment: composer.remove,
    restoreAttachments: composer.restore,
    setError: setLocalError,
    clearError,
    pendingConfirm: snapshot.pendingConfirm,
    resolveConfirm,
    hasTrace: snapshot.hasTrace,
    trace: snapshot.trace,
    contextUsage,
    // Connected providers the gateway couldn't use this run (e.g. an expired Claude subscription) — a mounted view
    // renders a passive "reconnect your account" banner off this. Empty when everything resolved.
    byoUnresolved: snapshot.byoUnresolved,
    providerCap: snapshot.providerCap,
    buildTriageReport
  };
}

// src/useExecutionStepsPreference.ts
import { useCallback as useCallback16, useMemo as useMemo10 } from "react";
var DEFAULT_SHOW_EXECUTION_STEPS = true;
function resolveShowExecutionSteps(stored) {
  return typeof stored === "boolean" ? stored : DEFAULT_SHOW_EXECUTION_STEPS;
}
function useExecutionStepsPreference(store) {
  const { value, save } = store;
  const setShowExecutionSteps = useCallback16((show) => save(show), [save]);
  return useMemo10(
    () => ({ showExecutionSteps: resolveShowExecutionSteps(value), setShowExecutionSteps }),
    [value, setShowExecutionSteps]
  );
}
var EXECUTION_STEPS_STORAGE_KEY = "builderforce:brain:show-execution-steps";
function readStoredExecutionSteps(storage) {
  try {
    const raw = storage?.getItem(EXECUTION_STEPS_STORAGE_KEY);
    return raw === "true" ? true : raw === "false" ? false : void 0;
  } catch (error) {
    reportPreferenceFailure("the stored choice could not be read", error);
    return void 0;
  }
}
function writeStoredExecutionSteps(storage, show) {
  try {
    storage?.setItem(EXECUTION_STEPS_STORAGE_KEY, String(show));
  } catch (error) {
    reportPreferenceFailure("the choice could not be saved", error);
  }
}
function reportPreferenceFailure(what, error) {
  console.warn(`BuilderForce execution-steps preference: ${what} (${errorMessage(error)})`);
}

// src/chatMessageSubscription.ts
function subscribeToChatMessages(baseUrl, getToken, chatId, onChanged) {
  let stopped = false;
  let socket = null;
  let retry = null;
  let attempt = 0;
  const connect = () => {
    if (stopped || typeof WebSocket === "undefined") return;
    const token = getToken();
    if (!token) return;
    const url = new URL(`/api/brain/chats/${chatId}/stream`, baseUrl);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("token", token);
    try {
      socket = new WebSocket(url.toString());
    } catch {
      scheduleReconnect();
      return;
    }
    socket.onopen = () => {
      attempt = 0;
    };
    socket.onmessage = (event) => {
      try {
        const frame = JSON.parse(String(event.data));
        if (frame.type === "changed") onChanged();
      } catch {
      }
    };
    socket.onclose = () => scheduleReconnect();
    socket.onerror = () => socket?.close();
  };
  const scheduleReconnect = () => {
    if (stopped || retry) return;
    const delay = Math.min(1e3 * 2 ** attempt++, 3e4);
    retry = setTimeout(() => {
      retry = null;
      connect();
    }, delay);
  };
  connect();
  return () => {
    stopped = true;
    if (retry) clearTimeout(retry);
    socket?.close();
    socket = null;
  };
}

// src/brainRestPersistence.ts
function listQuery(params) {
  const q = new URLSearchParams();
  if (params?.projectId) q.set("projectId", params.projectId);
  if (params?.limit != null) q.set("limit", String(params.limit));
  if (params?.offset != null) q.set("offset", String(params.offset));
  const query = q.toString();
  return query ? `?${query}` : "";
}
function createBrainRestPersistence(opts) {
  const { baseUrl, request, getToken } = opts;
  const getMessages = (key, limit) => {
    const chatId = numericChatId(key);
    if (chatId === void 0) return Promise.resolve([]);
    return request(
      `/api/brain/chats/${chatId}/messages${limit != null ? `?limit=${limit}` : ""}`
    ).then((r) => r.messages);
  };
  return {
    listChats: (params) => request(`/api/brain/chats${listQuery(params)}`).then((r) => r.chats),
    /**
     * The archived chats `listChats` hides. The server's `listChats` accepts an
     * `archived` option (`'only' | 'exclude' | 'all'`, default `'exclude'`) — the
     * archive surface reads through `?archived=only`, which returns the same
     * `isArchived = true` rows a `DELETE` set, most recently updated first.
     *
     * CLIENT-SIDE FALLBACK: if a backend predates the `archived` option it ignores
     * the param and returns the live list. There is no dedicated archived route to
     * fall back TO — the option IS the contract — so a backend without it simply
     * yields an empty archive surface (the live rows it returns all read as
     * un-archived and are filtered out client-side).
     */
    listArchivedChats: (params) => request(`/api/brain/chats${listQuery(params)}&archived=only`.replace("?&", "?")).then((r) => (r.chats ?? []).filter((c) => c.isArchived === true)),
    getChat: (id) => request(`/api/brain/chats/${id}`),
    createChat: (body) => request("/api/brain/chats", { method: "POST", body: JSON.stringify(body) }),
    updateChat: (id, body) => request(`/api/brain/chats/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    /** Archives rather than destroys — `archived` is what the server reports. */
    deleteChat: (id) => request(`/api/brain/chats/${id}`, { method: "DELETE" }),
    /**
     * Archive a chat. The server's archive IS `DELETE /api/brain/chats/:id`
     * (sets `isArchived` and retains the summary) — there is no second route.
     * Named apart from `deleteChat` so Archive is not a call to the destroy
     * method. `deleteChat` is unchanged.
     */
    archiveChat: (id) => request(`/api/brain/chats/${id}`, { method: "DELETE" }),
    /** Summarize a chat and store the summary on it. */
    summarizeChat: (id) => {
      const path = `/api/brain/chats/${id}/summarize`;
      const send = (clientResult) => request(path, {
        method: "POST",
        ...clientResult ? { body: JSON.stringify({ clientResult }), expectedErrors: [400] } : {}
      });
      const host = opts.clientFirst;
      if (!host) return send();
      return withClientResult(
        async () => onDeviceTranscriptSummary(host, transcriptSeedOf(await getMessages(id)).messages),
        send
      );
    },
    getMessages,
    subscribeMessages: (key, onChanged) => {
      const chatId = numericChatId(key);
      return chatId === void 0 ? () => {
      } : subscribeToChatMessages(baseUrl, getToken, chatId, onChanged);
    },
    /**
     * Advance this viewer's unread high-water mark (omit `seq` for "all read").
     *
     * Reading a chat in VS Code clears its badge on the web too — it is the same
     * server conversation. Best-effort: the run loop never blocks on it.
     */
    markChatRead: (key, seq) => {
      const chatId = numericChatId(key);
      if (chatId === void 0) return Promise.resolve({ lastReadSeq: seq ?? 0 });
      return request(`/api/brain/chats/${chatId}/read`, {
        method: "POST",
        body: JSON.stringify(seq != null ? { seq } : {})
      });
    },
    /**
     * Post turns, and attach the server's TRUTHFUL learn-gate outcome to the
     * assistant turn(s) this POST persisted.
     *
     * The outcome is transient — it is never persisted — so a host that drops it
     * renders a run that is silent about learning, which is exactly how
     * "Connected, yet nothing learned" became an unexplained mystery in the VSIX.
     * Folding it HERE is what stops one host from forgetting again.
     */
    sendMessages: (key, messages) => {
      const chatId = numericChatId(key);
      if (chatId === void 0) return Promise.reject(new Error(`No such server chat: ${key}`));
      return request(
        `/api/brain/chats/${chatId}/messages`,
        { method: "POST", body: JSON.stringify({ messages }) }
      ).then((r) => attachEvermindLearn(r.messages, r.evermindLearn));
    },
    /**
     * Set thumbs up/down on a message (null clears).
     *
     * `context.toolName` is the MCP tool the rated turn ran — the server files it,
     * with the reply's resolved model, as an `llm_action_ratings` row the learned
     * router ranks on. So the press teaches routing, not just a button colour.
     */
    setMessageFeedback: (messageId, feedback, context) => request(`/api/brain/messages/${messageId}/feedback`, {
      method: "PATCH",
      body: JSON.stringify({ feedback, toolName: context?.toolName ?? null })
    }),
    /**
     * Ask an invited agent participant to reply — a chat-scoped run that answers
     * AS the agent, returning the posted assistant turn (attributed through
     * `metadata.authoredBy`).
     */
    requestAgentReply: (chatId, input) => request(`/api/brain/chats/${chatId}/agent-reply`, {
      method: "POST",
      body: JSON.stringify(input)
    }).then((r) => r.message),
    upload: (file) => {
      if (opts.uploadFile) return opts.uploadFile(file);
      const form = new FormData();
      form.append("file", file);
      return request(BRAIN_UPLOAD_PATH, { method: "POST", body: form });
    },
    /** URL to view/download an uploaded file by key. */
    uploadUrl: (key) => brainUploadUrl(baseUrl, key),
    /**
     * Mint a short-lived signed public URL for an uploaded object so an upstream
     * LLM provider can fetch it (vision). Used only for an image too large to
     * inline as a data URL — see the image prep in the run loop.
     */
    signedUploadUrl: async (key) => {
      const signed = await request(BRAIN_UPLOAD_SIGN_PATH, {
        method: "POST",
        body: JSON.stringify({ key })
      });
      return signedBrainFileUrl(baseUrl, key, signed);
    }
  };
}

// src/servedModelLabel.ts
function servedModelLabel(model) {
  const parsed = parseLocalModelRef(model ?? void 0);
  if (!parsed) return { name: void 0, onDevice: false, hostedFromHere: false };
  const onDevice2 = runsOnDevice(model ?? void 0);
  const catalogued = localCatalogModel(model)?.label;
  const lastSegment = parsed.model.split("/").filter(Boolean).pop() ?? parsed.model;
  return { name: catalogued ?? lastSegment, onDevice: onDevice2, hostedFromHere: !onDevice2 };
}

// src/runStore/servedModels.ts
function servedModelsOf(key) {
  const c = cells.get(key);
  if (!c) return [];
  const models = [...c.authorModels, c.codeModel, c.runUsage.model, c.lastServedModel];
  return [...new Set(models.filter((model) => typeof model === "string" && model.length > 0))];
}

// src/chatStateReads.ts
async function readChatTicketLinks(get, chatId) {
  const r = await get(`/api/brain/chats/${chatId}/tickets`);
  return r?.tickets ?? [];
}
function readChatRunHistory(get, chatId) {
  return get(`/api/brain/chats/${chatId}/runs`);
}

// src/indexedDbStepDurability.ts
function installIndexedDbStepDurability(opts) {
  const { indexedDB: factory, dbName } = opts;
  installStepDurability({
    storeFor: (key) => createIndexedDbOutboxStore({ indexedDB: factory, dbName, partition: key }),
    storedKeys: () => listIndexedDbOutboxPartitions({ indexedDB: factory, dbName }),
    sendRows: async (chatId, rows, scope) => {
      if (scope !== void 0 && scope !== opts.scope()) {
        throw new Error("step rows parked: not the current identity");
      }
      await opts.sendRows(chatId, rows);
    },
    online: opts.online,
    scope: opts.scope
  });
}

// src/run/runResumeState.ts
var RESUME_STEPS = 6;
var RESUME_FILES = 40;
var RESUME_FACTS = 12;
var RESUME_READS = 40;
var MAX_FACT = 600;
var MAX_READ_PATH = 300;
var MAX_ASK = 4e3;
var TASK_STATE_TOOL = "update_task_state";
function failed(ev) {
  return ev.isError === true || isFailedToolResult(ev.result);
}
function rememberNewest(facts, fact) {
  facts.delete(fact.key);
  facts.set(fact.key, fact.content.slice(0, MAX_FACT));
}
var newestFacts = (facts) => [...facts].slice(-RESUME_FACTS).map(([key, content]) => ({ key, content }));
function resumeStateOf(ask2, events) {
  const tools = events.filter((ev) => ev.category === "tool");
  let task;
  const files = [];
  const facts = /* @__PURE__ */ new Map();
  const read = [];
  for (const ev of tools) {
    const args = ev.args && typeof ev.args === "object" ? ev.args : {};
    if (ev.label === TASK_STATE_TOOL && !failed(ev)) {
      const next = applyTaskStateUpdate(task, args);
      if (next.ok) task = next.state;
      continue;
    }
    if (!failed(ev)) {
      if (REMEMBER_FACT_TOOLS.has(ev.label)) {
        const fact = savedFactOf(args);
        if (fact) rememberNewest(facts, fact);
      } else if (fileToolKind(ev.label) === "read") {
        for (const path of toolCallPaths(args)) if (!read.includes(path)) read.push(path);
      }
    }
    for (const file of codeChangesOf(ev.label, args, ev.result) ?? []) if (!files.includes(file)) files.push(file);
  }
  const steps = tools.filter((ev) => ev.label !== TASK_STATE_TOOL).slice(-RESUME_STEPS).map((ev) => {
    const target2 = activityTarget(ev.args);
    return `${ev.label}${target2 ? ` on ${target2}` : ""} \u2014 ${failed(ev) ? "failed" : "ok"}`;
  });
  const plan = renderTaskState(task);
  const asked = ask2?.trim();
  return {
    ...asked ? { ask: asked.slice(0, MAX_ASK) } : {},
    ...plan ? { plan } : {},
    ...files.length ? { files: files.slice(0, RESUME_FILES) } : {},
    ...steps.length ? { steps } : {},
    ...facts.size ? { facts: newestFacts(facts) } : {},
    ...read.length ? { read: read.slice(0, RESUME_READS) } : {}
  };
}
var strings = (value, cap) => {
  if (!Array.isArray(value)) return void 0;
  const list = value.filter((v) => typeof v === "string" && v.trim() !== "");
  return list.length ? cap ? list.slice(0, cap) : list : void 0;
};
var factsOf = (value) => {
  if (!Array.isArray(value)) return void 0;
  const kept = /* @__PURE__ */ new Map();
  for (const item of value) {
    const fact = savedFactOf(item);
    if (fact) rememberNewest(kept, fact);
  }
  return kept.size ? newestFacts(kept) : void 0;
};
function parseResumeState(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return void 0;
  const raw = value;
  const ask2 = typeof raw.ask === "string" && raw.ask.trim() ? raw.ask : void 0;
  const plan = typeof raw.plan === "string" && raw.plan.trim() ? raw.plan : void 0;
  const files = strings(raw.files, RESUME_FILES);
  const steps = strings(raw.steps, RESUME_STEPS);
  const facts = factsOf(raw.facts);
  const read = strings(raw.read, RESUME_READS)?.map((p) => p.slice(0, MAX_READ_PATH));
  if (!ask2 && !plan && !files && !steps && !facts && !read) return void 0;
  return {
    ...ask2 ? { ask: ask2 } : {},
    ...plan ? { plan } : {},
    ...files ? { files } : {},
    ...steps ? { steps } : {},
    ...facts ? { facts } : {},
    ...read ? { read } : {}
  };
}

// src/payloadPriority.ts
var MUTATING_COMMAND = new RegExp(
  [
    String.raw`\bgit\s+(?:commit|push|apply|merge|rebase|cherry-pick|am|reset|checkout|switch|add|rm|mv|tag|stash|restore)\b`,
    String.raw`(?:^|[\s;&|$])(?:rm|mv|cp|mkdir|touch|tee|patch|chmod|ln)\s`,
    String.raw`\bsed\s+-i\b`,
    String.raw`\b(?:npm|pnpm|yarn|bun)\s+(?:i|install|add|remove|uninstall|version|publish)\b`,
    String.raw`[^\d&]>>?\s*(?!&|\s*/dev/null)[\w./~"'-]`
  ].join("|")
);
var CHANGE_ARGS = /"(?:old_string|new_string|content|patch|diff|edits|replacement)"\s*:/;
var DIFF_OUTPUT = /^diff --git |^@@ -\d+(?:,\d+)? \+\d+/m;
var ERROR_RESULT = /"ok"\s*:\s*false|"isError"\s*:\s*true|"error"\s*:\s*"[^"]/;
var FAILED_EXIT_LABEL = /\(exit (?!0\))/;
var SHIP_OUTPUT = /^\[[\w./-]+ [0-9a-f]{7,}\]|^\s*[0-9a-f]{7,}\.\.[0-9a-f]{7,}\s+\S+\s+->\s+\S+/m;
function payloadPriority(label, payload) {
  if (FAILED_EXIT_LABEL.test(label)) return "high";
  if (/^command$/i.test(label.trim()) && MUTATING_COMMAND.test(payload)) return "high";
  if (CHANGE_ARGS.test(payload) || DIFF_OUTPUT.test(payload) || SHIP_OUTPUT.test(payload) || ERROR_RESULT.test(payload)) return "high";
  return "normal";
}

// src/transcriptBudget.ts
var DEFAULT_MIN_PAYLOAD = 240;
var DEFAULT_HIGH_PRIORITY_RESERVE = 0.3;
var TINY_REPEAT_CHARS = 160;
function createPayloadBudget(opts) {
  const minPayload = Math.min(opts.minPayload ?? DEFAULT_MIN_PAYLOAD, opts.perPayload);
  const total = Math.max(0, opts.total);
  const share = Math.min(1, Math.max(0, opts.highPriorityReserve ?? DEFAULT_HIGH_PRIORITY_RESERVE));
  const demandDeclared = opts.highPriorityDemand != null;
  const demand = demandDeclared ? Math.max(0, opts.highPriorityDemand) : Number.POSITIVE_INFINITY;
  let tailLeft = Math.min(total, Math.max(0, opts.tailReserve ?? 0));
  let held = Math.min(Math.floor((total - tailLeft) * share), demand);
  let remaining = total;
  let spent = 0;
  let trimmed = 0;
  let deduped = 0;
  let dedupedChars = 0;
  let tinyRepeats = 0;
  const seen = /* @__PURE__ */ new Map();
  let ordinal = 0;
  const charge = (chars, high, tail) => {
    remaining -= chars;
    spent += chars;
    if (tail) tailLeft = Math.max(0, tailLeft - chars);
    held = Math.max(0, Math.min(held - (high ? chars : 0), remaining - tailLeft));
  };
  const cap = (payload, label, maxChars, priority) => {
    if (!payload) return payload;
    const ceiling = maxChars != null && maxChars > 0 ? maxChars : opts.perPayload;
    const floor = Math.min(minPayload, ceiling);
    ordinal += 1;
    const prior = seen.get(payload);
    if (prior) {
      if (payload.length <= TINY_REPEAT_CHARS) {
        tinyRepeats += 1;
        return payload;
      }
      deduped += 1;
      dedupedChars += payload.length;
      return `\u2026(identical to the ${ordinalWord(prior.ordinal)} payload in this report \u2014 ${prior.label}, ${formatCount(payload.length)} chars. Repeated verbatim; not reprinted.)`;
    }
    seen.set(payload, { ordinal, label });
    const tail = priority === "tail";
    const high = tail || (priority ?? payloadPriority(label, payload)) === "high";
    const room = tail ? remaining : remaining - tailLeft;
    const available = high ? Math.max(0, room) : Math.max(0, room - held);
    const capChars = Math.max(floor, Math.min(ceiling, available));
    if (payload.length <= capChars) {
      if (high || payload.length <= available) charge(payload.length, high, tail);
      return payload;
    }
    if (room < floor) {
      trimmed += 1;
      return `\u2026(${formatCount(payload.length)} chars omitted \u2014 the report hit its size budget. The full result is on the live timeline.)`;
    }
    if (!high && available < floor && demandDeclared) {
      trimmed += 1;
      return `\u2026(${formatCount(payload.length)} chars omitted \u2014 the report hit its size budget; the remaining room is held for the changes, errors and replies still to come. The full result is on the live timeline.)`;
    }
    trimmed += 1;
    charge(capChars, high, tail);
    return `${payload.slice(0, capChars)}
\u2026(+${formatCount(payload.length - capChars)} chars truncated \u2014 full result is on the live timeline)`;
  };
  return {
    cap,
    fence(label, payload, maxChars, priority) {
      return payload ? [`${label}:`, "```", cap(payload, label, maxChars, priority), "```"] : [];
    },
    stats() {
      return { spent, trimmed, deduped, dedupedChars, tinyRepeats };
    },
    note() {
      if (trimmed === 0 && deduped === 0) return null;
      const parts = [];
      if (trimmed) parts.push(`${trimmed} oversized payload(s) shortened (changes, diffs, errors and the conversation kept ahead of reads)`);
      if (deduped) {
        parts.push(
          `${deduped} payload(s) were byte-identical repeats and are shown as back references (${(dedupedChars / 1024).toFixed(1)} KB of repetition \u2014 itself a signal, see the Progress lines)`
        );
      }
      return `Note: this report is size-budgeted so its END survives pasting \u2014 ${parts.join("; ")}. Every turn, tool call and error is still present.`;
    }
  };
}
var PASTE_SAFE_REPORT_CHARS = 48e3;
var PASTE_LIMIT_CHARS = 5e4;
var formatCount = (n2) => n2.toLocaleString("en-US");
function safePrefix(s, n2) {
  let end = Math.max(0, Math.min(n2, s.length));
  if (end > 0 && end < s.length) {
    const c = s.charCodeAt(end - 1);
    if (c >= 55296 && c <= 56319) end -= 1;
  }
  return s.slice(0, end);
}
function safeSuffix(s, n2) {
  let start = Math.max(0, s.length - Math.max(0, n2));
  if (start > 0 && start < s.length) {
    const c = s.charCodeAt(start);
    if (c >= 56320 && c <= 57343) start += 1;
  }
  return s.slice(start);
}
function cutMiddleToFit(head, timeline, tail, ceiling) {
  const join = (...parts) => parts.filter((s) => s.length > 0).join("\n");
  const whole = join(head, timeline, tail);
  if (whole.length <= ceiling) return whole;
  const marker = (omitted2) => `\u2026(${formatCount(omitted2)} chars of the middle of the timeline omitted to keep this report under the ${formatCount(PASTE_LIMIT_CHARS)}-character paste limit)`;
  const markerMax = marker(timeline.length).length;
  const overhead = 2 + 2;
  const room = ceiling - head.length - tail.length - markerMax - overhead;
  if (room < 0) {
    const headNote = "\u2026(diagnostics header truncated to keep this report within the paste limit)";
    const headRoom = Math.max(0, ceiling - tail.length - marker(timeline.length).length - headNote.length - 3 - 2);
    let h = safePrefix(head, headRoom);
    const nl = h.lastIndexOf("\n");
    if (nl > 0 && h.length < head.length) h = h.slice(0, nl);
    const out = join(h, headNote, marker(timeline.length), tail);
    return out.length <= ceiling ? out : safeSuffix(out, ceiling);
  }
  const front = Math.floor(room / 3);
  const back = room - front;
  let start = safePrefix(timeline, front);
  const startNl = start.lastIndexOf("\n");
  if (startNl > 0) start = start.slice(0, startNl);
  let end = back > 0 ? safeSuffix(timeline, back) : "";
  const endNl = end.indexOf("\n");
  if (endNl >= 0 && endNl < end.length - 1) end = end.slice(endNl + 1);
  const omitted = Math.max(0, timeline.length - start.length - end.length);
  return join(head, join(start, marker(omitted), end), tail);
}
function ordinalWord(n2) {
  const rem100 = n2 % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n2}th`;
  switch (n2 % 10) {
    case 1:
      return `${n2}st`;
    case 2:
      return `${n2}nd`;
    case 3:
      return `${n2}rd`;
    default:
      return `${n2}th`;
  }
}

// src/index.ts
import { HISTORY_TOKEN_BUDGET as HISTORY_TOKEN_BUDGET2 } from "@seanhogg/builderforce-memory/working";

// src/apiVersion.ts
var API_VERSION_TTL_MS = 6e4;
var API_VERSION_PROBE_TIMEOUT_MS = 2500;
var cached = null;
var cachedAt = 0;
var inflight = null;
function resetApiVersionCache() {
  cached = null;
  cachedAt = 0;
  inflight = null;
}
function withDeadline(p, ms) {
  if (!(ms > 0)) return p;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    timer.unref?.();
    void p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      }
    );
  });
}
function fetchApiVersionVia(read, now = Date.now, timeoutMs = API_VERSION_PROBE_TIMEOUT_MS) {
  if (cached && now() - cachedAt < API_VERSION_TTL_MS) return Promise.resolve(cached);
  if (inflight) return inflight;
  inflight = withDeadline(read(), timeoutMs).then((data) => {
    const next = data?.version ?? null;
    if (next) {
      cached = next;
      cachedAt = now();
    }
    return next;
  }).catch(() => null).finally(() => {
    inflight = null;
  });
  return inflight;
}

// src/pendingPrompt.ts
var PENDING_PROMPT_KEY = "bf_pending_prompt";
function savePendingPrompt(text2) {
  if (typeof window === "undefined") return;
  const trimmed = text2.trim();
  if (!trimmed) return;
  try {
    window.localStorage.setItem(PENDING_PROMPT_KEY, trimmed);
  } catch {
  }
}
function takePendingPrompt() {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(PENDING_PROMPT_KEY);
    if (value != null) window.localStorage.removeItem(PENDING_PROMPT_KEY);
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

// src/index.ts
import {
  CONSOLIDATION_META,
  CONSOLIDATION_MARKER_PREFIX,
  consolidationMetadata as consolidationMetadata2,
  consolidationMarkerContent as consolidationMarkerContent2,
  consolidationMarkerOf,
  isConsolidationMarker as isConsolidationMarker2,
  lastConsolidationIndex,
  scopeToConsolidation as scopeToConsolidation3
} from "@seanhogg/builderforce-memory/working";

// src/agentFlow.ts
var DEFAULT_AGENT_FLOW = { mode: "auto", disabled: [] };
var BUILDERFORCE_FLOW_AGENT_ID = "builderforce";
var AUTO_FLOW_PREFERENCE = ["claude-code", "codex", "kimi", "gemini"];
function cleanId(value) {
  return typeof value === "string" && value.trim() ? value.trim() : void 0;
}
function cleanSelection(value) {
  if (!value || typeof value !== "object") return void 0;
  const entry = value;
  if (entry.mode === "byo_pool") return { mode: "byo_pool" };
  if (entry.mode === "model") {
    const model = cleanId(entry.model);
    return model ? { mode: "model", model } : void 0;
  }
  return void 0;
}
function normalizeAgentFlow(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...DEFAULT_AGENT_FLOW, disabled: [] };
  const value = raw;
  const disabled = [];
  if (Array.isArray(value.disabled)) {
    for (const entry of value.disabled) {
      const id = cleanId(entry);
      if (id && !disabled.includes(id)) disabled.push(id);
    }
  }
  const executor = cleanId(value.executor);
  const reviewer = cleanId(value.reviewer) !== executor ? cleanId(value.reviewer) : void 0;
  const executorModel = !executor || executor === BUILDERFORCE_FLOW_AGENT_ID ? cleanSelection(value.executorModel) : void 0;
  const reviewerModel = !reviewer || reviewer === BUILDERFORCE_FLOW_AGENT_ID ? cleanSelection(value.reviewerModel) : void 0;
  return {
    mode: value.mode === "manual" ? "manual" : "auto",
    disabled,
    ...executor ? { executor } : {},
    ...reviewer ? { reviewer } : {},
    ...executorModel ? { executorModel } : {},
    ...reviewerModel ? { reviewerModel } : {}
  };
}
function rank(id) {
  const at = AUTO_FLOW_PREFERENCE.indexOf(id);
  return at === -1 ? AUTO_FLOW_PREFERENCE.length : at;
}
function autoRoster(agents, disabled) {
  return agents.filter((agent) => agent.available && agent.id !== BUILDERFORCE_FLOW_AGENT_ID && !disabled.includes(agent.id)).map((agent, order) => ({ agent, order })).sort((a, b) => rank(a.agent.id) - rank(b.agent.id) || a.order - b.order).map(({ agent }) => agent);
}
function reviewerFor(executor, roster) {
  const other = roster.find((agent) => agent.id !== executor);
  if (other) return other.id;
  return executor !== BUILDERFORCE_FLOW_AGENT_ID ? BUILDERFORCE_FLOW_AGENT_ID : null;
}
function nameOf(agents, id) {
  return agents.find((agent) => agent.id === id)?.label ?? id;
}
function pinnable(agents, id) {
  return id === BUILDERFORCE_FLOW_AGENT_ID || agents.some((agent) => agent.id === id && agent.available);
}
var AUTO_MODEL = { mode: "auto" };
function planAgentFlow(agents, policy, tier = "free", byoIds) {
  const roster = autoRoster(agents, policy.disabled);
  const reasons = [];
  let executor = roster[0]?.id ?? BUILDERFORCE_FLOW_AGENT_ID;
  let reviewer;
  let pinnedExecutor = false;
  let pinnedReviewer = false;
  if (policy.mode === "manual") {
    if (policy.executor) {
      if (pinnable(agents, policy.executor)) {
        executor = policy.executor;
        pinnedExecutor = true;
      } else {
        reasons.push(`${nameOf(agents, policy.executor)} is not ready, so ${nameOf(agents, executor)} executes instead.`);
      }
    }
    reviewer = reviewerFor(executor, roster);
    if (policy.reviewer) {
      if (policy.reviewer === executor) {
        reasons.push(`${nameOf(agents, policy.reviewer)} is already the executor, so ${reviewer ? nameOf(agents, reviewer) : "an independent BuilderForce clone"} reviews instead.`);
      } else if (!pinnable(agents, policy.reviewer)) {
        reasons.push(`${nameOf(agents, policy.reviewer)} is not ready, so ${reviewer ? nameOf(agents, reviewer) : "an independent BuilderForce clone"} reviews instead.`);
      } else {
        reviewer = policy.reviewer;
        pinnedReviewer = true;
      }
    }
  } else {
    reviewer = reviewerFor(executor, roster);
  }
  const modelFor = (agent, pin, honourPin, role) => {
    if (agent !== BUILDERFORCE_FLOW_AGENT_ID) return "agent-own";
    if (pin && honourPin) {
      if (tierAllowsSelection(tier, pin, byoIds)) return pin;
      reasons.push(`This account cannot use the model chosen for the ${role}, so it uses the default.`);
    }
    if (tier === "signedOut") {
      reasons.push(`Sign in to let BuilderForce act as the ${role}; signed out only local models and installed agents are available.`);
      return "none";
    }
    return AUTO_MODEL;
  };
  const executorRole = { agent: executor, model: modelFor(executor, policy.executorModel, policy.mode === "manual" && (pinnedExecutor || !policy.executor), "executor") };
  const reviewerRole = reviewer ? { agent: reviewer, model: modelFor(reviewer, policy.reviewerModel, policy.mode === "manual" && (pinnedReviewer || !policy.reviewer), "reviewer") } : null;
  return {
    mode: policy.mode,
    coordinator: "builderforce",
    executor: executorRole,
    reviewer: reviewerRole,
    roster,
    reviewDistinctModel: tier !== "signedOut" && executor === BUILDERFORCE_FLOW_AGENT_ID && (reviewerRole === null || reviewerRole.agent === BUILDERFORCE_FLOW_AGENT_ID),
    reasons
  };
}
function setAgentAllowed(policy, id, allowed) {
  const rest = policy.disabled.filter((entry) => entry !== id);
  return { ...policy, disabled: allowed ? rest : [...rest, id] };
}
var MODEL_KEY = { executor: "executorModel", reviewer: "reviewerModel" };
function pinAgentRole(policy, plan, role, id) {
  const other = role === "executor" ? "reviewer" : "executor";
  const mine = plan[role];
  const theirs = plan[other];
  const next = { ...policy, mode: "manual", [role]: id };
  delete next[MODEL_KEY[role]];
  if (theirs?.agent === id) {
    if (mine) {
      next[other] = mine.agent;
      if (mine.agent === BUILDERFORCE_FLOW_AGENT_ID && typeof mine.model === "object" && mine.model.mode !== "auto") next[MODEL_KEY[other]] = mine.model;
      else delete next[MODEL_KEY[other]];
    } else {
      delete next[other];
      delete next[MODEL_KEY[other]];
    }
    if (id === BUILDERFORCE_FLOW_AGENT_ID && typeof theirs.model === "object" && theirs.model.mode !== "auto") next[MODEL_KEY[role]] = theirs.model;
  } else if (next[other] === id) {
    delete next[other];
    delete next[MODEL_KEY[other]];
  }
  return next;
}
function pinRoleModel(policy, role, model) {
  const next = { ...policy, mode: "manual" };
  if (model.mode === "auto") delete next[MODEL_KEY[role]];
  else next[MODEL_KEY[role]] = model;
  return next;
}

// src/agentFlowRuntime/flowRun.ts
function onDeviceModelRefs(refs) {
  return refs.filter((ref) => runsOnDevice(ref));
}
function createAgentFlowRun(agents, policy, tier, byoIds, localModels = []) {
  const plan = planAgentFlow(agents, policy, tier, byoIds);
  const isLocal = (id) => id.toLowerCase() !== BUILDERFORCE_FLOW_AGENT_ID;
  const spawnable = new Set(plan.roster.map((agent) => agent.id.toLowerCase()));
  for (const role of [plan.executor, plan.reviewer]) if (role && isLocal(role.agent)) spawnable.add(role.agent.toLowerCase());
  const localIds = new Set(agents.filter((agent) => isLocal(agent.id)).map((agent) => agent.id.toLowerCase()));
  return { plan, tier, agents, spawnable, localIds, localModels: onDeviceModelRefs(localModels) };
}
function refuseAsAgent(run, asAgent) {
  const wanted = asAgent.trim().toLowerCase();
  if (!wanted || wanted === BUILDERFORCE_FLOW_AGENT_ID || !run.localIds.has(wanted) || run.spawnable.has(wanted)) return void 0;
  const agent = run.agents.find((entry) => entry.id.toLowerCase() === wanted);
  if (agent && !agent.available) return void 0;
  const allowed = [...run.spawnable];
  return `'${asAgent.trim()}' is not on this run's Agent Flow roster (the person turned it off in the Agents tab). ${allowed.length ? `Spawn one of: ${allowed.join(", ")}, or omit as_agent for a BuilderForce clone.` : "Omit as_agent to spawn a BuilderForce clone."}`;
}

// src/agentFlowRuntime/flowDirective.ts
function labelOf(run, id) {
  const label = run.agents.find((agent) => agent.id === id)?.label;
  return label && label !== id ? `${label} (${id})` : id;
}
function roleLine(run, name, spawnRole, role) {
  const reviewerClone = role === null;
  if (!reviewerClone && role.agent !== BUILDERFORCE_FLOW_AGENT_ID) {
    return `- ${name}: ${labelOf(run, role.agent)}. Start it with spawn_agent as_agent="${role.agent}" role="${spawnRole}".`;
  }
  const where = reviewerClone ? "an independent BuilderForce clone on a different model" : "BuilderForce";
  const how = name === "Executor" ? "You make the changes yourself (or delegate slices to clones of yourself)." : `Start it with spawn_agent role="${spawnRole}" and no as_agent; it must not be the model that wrote the change.`;
  const model = role?.model;
  const note = model === "none" ? " It cannot run on the BuilderForce pool: the person is signed out and chose no model on this device." : model && typeof model === "object" && model.mode === "model" ? ` It runs on the model the person pinned (${model.model}).` : "";
  return `- ${name}: ${where}. ${how}${note}`;
}
function agentFlowDirective(run, scope, chatMode) {
  if (scope !== "run" || normalizeChatMode(chatMode ?? "work") !== "work") return "";
  const { plan } = run;
  const roster = [.../* @__PURE__ */ new Set([...plan.roster.map((agent) => agent.id), ...[plan.executor, plan.reviewer].flatMap((role) => role && role.agent !== BUILDERFORCE_FLOW_AGENT_ID ? [role.agent] : [])])];
  return [
    `Agent Flow (${plan.mode === "manual" ? "Manual: the person chose the roles" : "Auto Flow: roles chosen from the agents that are ready"}). You coordinate; changes are made by one agent and checked by a different one.`,
    roleLine(run, "Executor", "code", plan.executor),
    roleLine(run, "Reviewer", "review", plan.reviewer),
    roster.length ? `- Only these installed agents may be spawned as as_agent: ${roster.map((id) => labelOf(run, id)).join(", ")}. Any other local agent is refused.` : "- No installed agent is on the roster, so spawn only BuilderForce clones (omit as_agent).",
    "- The reviewer must not be the executor: never ask the agent that made a change to review it."
  ].join("\n");
}
function withAgentFlowDirective(base, run, scope, chatMode, empty) {
  const text2 = run ? agentFlowDirective(run, scope, chatMode) : "";
  if (!text2) return base;
  return { ...empty, ...base, agentFlow: text2 };
}

// src/agentFlowRuntime/childFlowPlan.ts
function flowRoleOf(role) {
  if (role === "code") return "executor";
  if (role === "review" || role === "verify") return "reviewer";
  return void 0;
}
var SIGN_IN_FIX = "sign in, or choose a model on this device (a local model) for this role in the Agents tab";
function standIn(run, role) {
  const other = role === "reviewer" ? run.plan.executor.agent : run.plan.reviewer?.agent;
  return run.plan.roster.find((agent) => agent.id !== other)?.id;
}
function refuseSameAgentBothRoles(run, role, named, shown) {
  const other = role === "reviewer" ? run.plan.executor : run.plan.reviewer;
  if (!other || other.agent.toLowerCase() !== named) return void 0;
  const holder = role === "reviewer" ? run.plan.reviewer : run.plan.executor;
  const mayFill = holder && holder.agent !== BUILDERFORCE_FLOW_AGENT_ID ? labelOf(run, holder.agent) : "BuilderForce itself (omit as_agent)";
  return role === "reviewer" ? `'${shown}' is the executor in this run's Agent Flow, so it cannot review its own change. The reviewer may be: ${mayFill}.` : `'${shown}' is the reviewer in this run's Agent Flow, so it cannot make the change it reviews. The executor may be: ${mayFill}.`;
}
function planNamedAgent(run, flowRole, asAgent) {
  const refusal2 = refuseSameAgentBothRoles(run, flowRole, asAgent.trim().toLowerCase(), asAgent.trim());
  return refusal2 ? { ok: false, error: refusal2 } : { ok: true };
}
function signedOutLocalModel(run, flowRole, ownerModel) {
  const ownerLocal = ownerModel && isLocalModelRef(ownerModel) ? ownerModel : void 0;
  const other = flowRole === "reviewer" ? (run.localModels ?? []).find((ref) => ref !== ownerModel && isLocalModelRef(ref)) : void 0;
  const chosen = other ?? ownerLocal;
  return chosen ? { mode: "model", model: chosen } : void 0;
}
function sameModelReviewOf(flow, writerModels) {
  const selection = flow?.selection;
  return selection?.mode === "model" && writerModels.includes(selection.model) ? selection.model : void 0;
}
function childFlowPlan(run, role, asAgent, ownerModel) {
  const flowRole = flowRoleOf(role);
  const named = asAgent.trim().toLowerCase();
  if (flowRole && named && run.localIds.has(named)) return planNamedAgent(run, flowRole, asAgent);
  if (!flowRole) return { ok: true };
  const holder = run.plan[flowRole];
  if (holder && holder.agent !== BUILDERFORCE_FLOW_AGENT_ID) return { ok: true };
  const planned = holder ? holder.model : run.tier === "signedOut" ? "none" : { mode: "auto" };
  const model = planned === "none" ? signedOutLocalModel(run, flowRole, ownerModel) ?? planned : planned;
  if (model === "none") {
    const agent = standIn(run, flowRole);
    if (agent) return { ok: true, asAgent: agent };
    return { ok: false, error: `BuilderForce cannot run the ${flowRole} here: it has no model (signed out, none chosen on this device) and no installed agent is on the roster. Fix: ${SIGN_IN_FIX}.` };
  }
  if (model === "agent-own") return { ok: true };
  const pinned = model.mode === "auto" ? void 0 : model;
  const exclude = flowRole === "reviewer" && run.plan.reviewDistinctModel && pinned?.mode !== "model";
  const executorModel = run.plan.executor.model;
  const excluded = exclude && typeof executorModel === "object" && executorModel.mode === "model" ? [executorModel.model] : [];
  if (!pinned && !exclude) return { ok: true };
  const executorPin = typeof executorModel === "object" && executorModel.mode === "model" ? executorModel.model : void 0;
  const sameModel = flowRole === "reviewer" && pinned?.mode === "model" && (pinned.model === executorPin || pinned.model === ownerModel) ? pinned.model : void 0;
  return {
    ok: true,
    model: {
      ...pinned ? { selection: pinned } : {},
      ...sameModel ? { sameModelReview: sameModel } : {},
      ...excluded.length ? { excludeModels: excluded } : {},
      ...exclude ? { excludeOwnerModel: true } : {}
    }
  };
}
function flowPickFields(flow, base, ownerModels) {
  const owner = (typeof ownerModels === "string" ? [ownerModels] : [...ownerModels ?? []]).filter(Boolean);
  const excluded = [.../* @__PURE__ */ new Set([...flow?.excludeModels ?? [], ...flow?.excludeOwnerModel ? owner : []])];
  const selection = flow?.selection;
  if (selection?.mode === "model") return { model: selection.model, modelStrict: true, ...excluded.length ? { excludeModels: excluded } : {} };
  if (selection?.mode === "byo_pool") return { routingMode: "byo_pool", ...excluded.length ? { excludeModels: excluded } : {} };
  const keep2 = !(base.model && excluded.includes(base.model));
  return {
    ...keep2 && base.model ? { model: base.model } : {},
    ...keep2 && base.modelStrict != null ? { modelStrict: base.modelStrict } : {},
    ...base.routingMode ? { routingMode: base.routingMode } : {},
    ...excluded.length ? { excludeModels: excluded } : {}
  };
}

// src/agentFlowRuntime/resolveFlowChild.ts
async function resolveFlowChild(run, role, asAgentName, ownerModel, resolveWho) {
  const refusal2 = refuseAsAgent(run, asAgentName);
  if (refusal2) return { ok: false, error: refusal2 };
  const plan = childFlowPlan(run, role, asAgentName, ownerModel);
  if (!plan.ok) return { ok: false, error: plan.error };
  const who = await resolveWho(plan.asAgent ?? asAgentName);
  if (!who.ok) return who;
  return plan.model && !who.onOtherAgent ? { ...who, flowModel: plan.model } : who;
}

// src/agentFlowRuntime/childRoles.ts
var childRoleMayEdit = (role) => roleMayEdit(role);
var isWriterChild = (role, runsOnOtherAgent) => !runsOnOtherAgent && childRoleMayEdit(role);
function actionsForChildRole(role, actions) {
  return childRoleMayEdit(role) ? [...actions] : actions.filter((action) => action.mutates === false);
}

// src/agentFlowRuntime/ownerFlowState.ts
function reviewerExcludedModels(requested, ownerServed, writerServed) {
  return [...new Set([...requested ? [requested] : [], ...ownerServed, ...writerServed].filter(Boolean))];
}
var sleep = (ms, signal) => new Promise((resolve) => {
  if (signal?.aborted) return resolve();
  const timer = setTimeout(done, ms);
  function done() {
    clearTimeout(timer);
    signal?.removeEventListener("abort", done);
    resolve();
  }
  signal?.addEventListener("abort", done);
});
function createOwnerFlowState(ports) {
  const writers = [];
  const told = /* @__PURE__ */ new Set();
  const noteSameModel = (model) => {
    if (told.has(model)) return;
    told.add(model);
    ports.notifySameModel(model);
  };
  const waitForWriters = async (signal) => {
    const startedAt = Date.now();
    const maxWaitMs = ports.maxWaitMs ?? 12e4;
    for (; ; ) {
      const pending = writers.filter((writer) => !writer.settled && ports.servedBy(writer.key).length === 0);
      if (!pending.length || signal?.aborted) return;
      if (Date.now() - startedAt >= maxWaitMs) {
        ports.report("a code child had not served a turn in time; the reviewer routes without its models", new Error(`waited ${maxWaitMs} ms for ${pending.map((writer) => String(writer.key)).join(", ")}`));
        return;
      }
      await sleep(ports.pollMs ?? 150, signal);
    }
  };
  return {
    beginWriter(key) {
      const writer = { key, settled: false };
      writers.push(writer);
      return { done: () => {
        writer.settled = true;
      } };
    },
    async pickFor(role, flow, base, signal) {
      const reviewer = flowRoleOf(role) === "reviewer";
      if (reviewer) await waitForWriters(signal);
      const known = reviewer ? reviewerExcludedModels(ports.ownerRequested(), ports.ownerServed(), writers.flatMap((writer) => [...ports.servedBy(writer.key)])) : [];
      const pick = flowPickFields(flow, base, known);
      const same = reviewer ? flow?.sameModelReview ?? sameModelReviewOf(flow, known) : void 0;
      if (same) noteSameModel(same);
      if (!reviewer || !pick.excludeModels?.length) return pick;
      return {
        ...pick,
        excludeModelsBinding: true,
        onExcludedModelServed: (model) => {
          ports.report("the reviewer was served by a model that wrote the change", new Error(`${model} served the review although it was excluded`));
          noteSameModel(model);
        }
      };
    },
    dispose() {
      writers.length = 0;
      told.clear();
    }
  };
}

// src/agentFlowRuntime/viewerTierRead.ts
function createViewerTierReader(ports) {
  let known;
  return async (source) => {
    const key = await ports.apiKey(source);
    if (!key) {
      known = void 0;
      return "signedOut";
    }
    try {
      const paid = await ports.isPaid(source);
      known = { key, paid };
      return viewerTier(true, paid);
    } catch (error) {
      if (known && known.key === key) {
        ports.log(`[agent flow] plan unreadable (${ports.describe(error)}); keeping the last known ${known.paid ? "paid" : "free"} tier.`);
        return viewerTier(true, known.paid);
      }
      ports.log(`[agent flow] plan unreadable (${ports.describe(error)}) and none read yet; treating the account as free.`);
      return "free";
    }
  };
}

// src/agentFlowRuntime/flowPorts.ts
async function readAgentFlowRun(ports) {
  const guarded = async (what, read, neutral) => {
    try {
      return await read();
    } catch (error) {
      ports.report(what, error);
      return neutral;
    }
  };
  const [agents, tier, byoIds, localModels] = await Promise.all([
    guarded("the Agent Flow roster could not be read; the Brain works alone", () => ports.roster.list(), []),
    guarded("the account tier could not be read; treating the account as free", () => ports.viewerTier.read(), "free"),
    guarded("the connected-account models could not be read; a pin on one of them runs on auto", () => ports.byoIds.read(), /* @__PURE__ */ new Set()),
    ports.localModels ? guarded("the on-device models could not be read; a signed-out reviewer runs on the owner's own model", () => ports.localModels.read(), []) : Promise.resolve([])
  ]);
  return createAgentFlowRun(agents, ports.flowSettings.read(), tier, byoIds, localModels);
}

// src/agentFlowRuntime/spawnAgent.ts
var SPAWN_AGENT_MUTATES = isMutatingTool("spawn_agent");
var briefOf = (task, context) => context ? `${context}

${task}` : task;
function agentRosterNote(agents) {
  const ready = agents.filter((agent) => agent.available && agent.id.toLowerCase() !== BUILDERFORCE_FLOW_AGENT_ID);
  if (!ready.length) return "";
  return `

Installed local agents you may pass as as_agent (the slice then runs on that agent, not a clone): ${ready.map((agent) => `${agent.id} (${agent.label})`).join(", ")}.`;
}
var str2 = (value) => typeof value === "string" ? value.trim() : "";
async function runSpawnAgent(args, ports) {
  const task = str2(args.task);
  const label = str2(args.label) || task.slice(0, 60);
  if (!task) return JSON.stringify({ ok: false, error: "task is required \u2014 the child sees none of your conversation" });
  const trivial = trivialDelegationRefusal(task);
  if (trivial) return JSON.stringify({ ok: false, label, error: trivial });
  const role = requiredDelegationRole(args.role);
  if (!role) return JSON.stringify({ ok: false, label, error: MISSING_ROLE_ERROR });
  const who = await ports.resolve(str2(args.as_agent), role);
  if (!who.ok) return JSON.stringify({ ok: false, label, error: who.error });
  const context = str2(args.context);
  const started = await ports.handOff.spawn({ label, task, role, ...context ? { context } : {}, as: who.as });
  return JSON.stringify({ ...started, ...who.note ? { staffing: who.note } : {} });
}

// src/modelGroups.ts
var MODEL_GROUPS = ["builderforce", "device", "logins", "accounts", "workspace"];
var isLocalRef = (item) => item.selection.mode === "model" && item.selection.model.startsWith("local/");
function modelGroupOf(item) {
  switch (item.category) {
    case "auto":
    case "free":
    case "plan":
    case "paid":
      return "builderforce";
    case "local":
      return "device";
    case "byo":
      return isLocalRef(item) ? "logins" : "accounts";
    case "configured":
      return "workspace";
  }
}
var isPoolModel = (item) => item.category === "free" || item.category === "plan" || item.category === "paid";
function byoModelIds(items) {
  const ids = /* @__PURE__ */ new Set();
  for (const item of items) {
    if (item.category === "byo" && item.selection.mode === "model" && !isLocalRef(item)) ids.add(item.selection.model);
  }
  return ids;
}
function byoIdsOfModelOptions(options, labels = DEFAULT_MODEL_CHOICE_LABELS, identity) {
  return byoModelIds(buildModelItems(options, labels, identity));
}
function tierModelItems(items, tier) {
  if (tier === "paid") return [...items];
  if (tier === "free") return items.filter((item) => !isPoolModel(item));
  return items.filter((item) => modelGroupOf(item) === "device" || modelGroupOf(item) === "logins");
}
function groupModelItems(items, tier) {
  const offered = tierModelItems(items, tier);
  const locked = tier === "free" && items.some(isPoolModel);
  const sections = [];
  for (const group of MODEL_GROUPS) {
    const rows = offered.filter((item) => modelGroupOf(item) === group);
    const poolPinsLocked = group === "builderforce" && locked;
    if (rows.length > 0 || poolPinsLocked) sections.push({ group, items: rows, poolPinsLocked });
  }
  return sections;
}

// src/subagentDiagnostics.ts
var EXCERPT_CHARS = 280;
var MAX_FAILURES = 3;
var excerpt = (v) => {
  const text2 = (typeof v === "string" ? v : JSON.stringify(v ?? "")).replace(/\s+/g, " ").trim();
  return text2.length > EXCERPT_CHARS ? `${text2.slice(0, EXCERPT_CHARS)}\u2026` : text2;
};
function stateOf(c) {
  if (c.running) return "running";
  if (c.error) return "failed";
  const last = c.lastMessage?.trim() ?? "";
  if (!last) return "ended without a report";
  if (parseAskUser(liftProseAskUser(last))) {
    return "ENDED ON A QUESTION \u2014 it asked the user something, and no one can answer a sub-agent; its work is unfinished";
  }
  if (announcesDeliverable(stripAskUser(last))) {
    return "ENDED WITHOUT ITS DELIVERABLE \u2014 its last reply announced the report/output and the run stopped before producing it";
  }
  return "done";
}
function spanOf(events) {
  const times = events.map((e) => Date.parse(e.ts)).filter(Number.isFinite);
  if (times.length < 2) return "";
  const s = Math.round((Math.max(...times) - Math.min(...times)) / 1e3);
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
}
function formatSubagentDiagnostics(children, capturedAtMs) {
  if (children.length === 0) return [];
  const running = children.filter((c) => c.running).length;
  const lines = [`--- Sub-agents (${children.length}${running ? ` \xB7 ${running} running` : ""}) ---`];
  for (const c of children) {
    const tools = c.events.filter((e) => e.category === "tool");
    const failures = tools.filter((e) => e.isError || isFailedToolResult(e.result));
    const files = /* @__PURE__ */ new Set();
    for (const e of tools) for (const f of codeChangesOf(e.label, e.args, e.result) ?? []) files.add(f);
    const models = modelsUsedInTrace(c.events);
    const span = spanOf(c.events);
    const state = stateOf(c);
    lines.push(
      `\u2022 ${c.handle} ${c.name} \u2014 "${c.label}" \xB7 sub-agent of ${c.owner}${c.depth > 1 ? ` (depth ${c.depth})` : ""}${c.ticket ? ` \xB7 ticket ${c.ticket}` : ""}`
    );
    lines.push(
      `  State: ${state} \xB7 Turns: ${c.events.filter((e) => e.category === "llm").length} \xB7 Tool calls: ${tools.length} \xB7 Failed: ${failures.length}${span ? ` \xB7 ${span}` : ""}`
    );
    if (models.length) lines.push(`  Models: ${models.join(", ")}`);
    if (c.running && c.activity) lines.push(`  Now: ${describeLiveStep(c.activity, capturedAtMs)}`);
    if (files.size) lines.push(`  Changed: ${[...files].join(", ")}`);
    for (const f of failures.slice(0, MAX_FAILURES)) lines.push(`  Failed step: ${f.label} \u2014 ${excerpt(f.result)}`);
    if (failures.length > MAX_FAILURES) lines.push(`  \u2026and ${failures.length - MAX_FAILURES} more failed step(s)`);
    if (c.error) lines.push(`  Error: ${excerpt(c.error)}`);
    if (c.lastMessage?.trim()) lines.push(`  ${state === "done" ? "Report" : "Last message"}: ${excerpt(c.lastMessage)}`);
  }
  return lines;
}

// src/gatherChatDiagnostics.ts
var SHIP_SOURCES = /* @__PURE__ */ new Set(["project_settings", "chat_hold", "subagent", "person_grant", "default"]);
function shipPolicyOfTrace(events, hold) {
  let recorded = null;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e?.label === "run.ship_policy" && e.args && typeof e.args === "object") {
      recorded = e.args;
      break;
    }
  }
  const base = recorded && isShipMode(recorded.mode) && typeof recorded.source === "string" && SHIP_SOURCES.has(recorded.source) ? shipPolicyOf(recorded.mode, recorded.source) : null;
  if (!base && !hold) return null;
  const p = narrowByHold(base ?? shipPolicyOf("commit", "default"), hold);
  return { mode: p.mode, source: p.source, ...p.hold ? { hold: p.hold } : {} };
}
function accountsAcrossTurns(events) {
  const seen = /* @__PURE__ */ new Set();
  for (const ev of events) {
    if (ev.category !== "llm") continue;
    const a = accountUsedInTrace([ev]);
    if (a) seen.add(a);
  }
  return seen.size === 0 ? null : seen.size === 1 ? [...seen][0] : "mixed";
}
function safely(read, fallback) {
  if (!read) return Promise.resolve(fallback);
  try {
    return read().then((v) => v ?? fallback, () => fallback);
  } catch {
    return Promise.resolve(fallback);
  }
}
function ticketLinksOutsideSnapshot(events, tickets) {
  const refs = new Set(tickets.map((ticket) => ticket.ref));
  const receipts = /* @__PURE__ */ new Map();
  for (const event of events) {
    if (event.category !== "tool" || !isTicketWriteTool(event.label) || event.isError || isFailedToolResult(event.result)) continue;
    const link = toolResultRecord(toolResultRecord(event.result)?.chatLink);
    if (link?.linked !== true || typeof link.chatId !== "number" || !Number.isSafeInteger(link.chatId)) continue;
    const { syncId } = entityIdsOf(event.result);
    if (!syncId || refs.has(String(syncId))) continue;
    const ticketId = String(syncId);
    receipts.set(`${link.chatId}/${ticketId}`, { ticketId, chatId: link.chatId });
  }
  return [...receipts.values()].slice(-5);
}
function toEvermind(head) {
  if (!head) return null;
  return {
    version: head.version,
    mode: head.mode,
    ...head.inferenceEnabled != null ? { inferenceEnabled: head.inferenceEnabled } : {},
    teacherModel: head.teacherModel ?? null,
    ...head.contributions != null ? { contributions: head.contributions } : {},
    ...head.pending != null ? { pending: head.pending } : {},
    lastLearnedAt: head.lastLearnedAt ?? null
  };
}
async function gatherChatDiagnostics(src) {
  const [projectName, agents, tickets, runs, head, plan, apiVersion] = await Promise.all([
    safely(src.readProjectName, null),
    safely(src.readAgents, []),
    safely(src.readTickets, null),
    safely(src.readRuns, null),
    safely(src.readEvermind, null),
    safely(src.readPlan, null),
    safely(src.readApiVersion, null)
  ]);
  let lastLearn = null;
  const msgs = src.messages ?? [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (m.role === "assistant" && m.evermindLearn) {
      lastLearn = m.evermindLearn;
      break;
    }
  }
  const exposure = src.trace ? toolExposureInTrace([...src.trace]) : null;
  const merged = traceWithPersistedSteps(msgs, src.trace ? [...src.trace] : []);
  const sessionShipped = merged.length ? sessionShippedInTrace(merged) : null;
  const servedBy = accountsAcrossTurns(merged);
  const publishHold2 = publishHoldFromPersonTurns(
    msgs.filter((m) => m.role === "user" && typeof m.content === "string" && m.content.trim() && !isInjectedTurnMetadata(m.metadata)).map((m) => ({ text: m.content.trim() }))
  );
  const shipPolicy = shipPolicyOfTrace(merged, publishHold2);
  const pendingAsk = selectPendingAskUser(
    msgs.filter((m) => (m.role === "assistant" || m.role === "user") && typeof m.content === "string").map((m) => ({ id: 0, role: m.role === "assistant" ? "assistant" : "user", content: m.content }))
  );
  const pendingQuestions = pendingAsk ? [{ text: pendingAsk.payload.question }] : [];
  const account = {
    plan: plan?.plan.effective ?? null,
    billingStatus: plan?.plan.billingStatus ?? null,
    periodStart: plan?.period.start ?? null,
    resetsAt: plan?.period.resetsAt ?? null,
    meters: plan?.meters ?? [],
    model: src.model ?? null,
    // Funding was one of the four fields the probe silently dropped, which is how a
    // probe report could look clean about a chat whose model the plan cannot fund.
    modelFunding: src.modelSurface ? classifyModelFunding(src.model, src.modelSurface) : null,
    ...src.modelSurface?.canUsePremiumModels != null ? { canUsePremiumModels: src.modelSurface.canUsePremiumModels } : {},
    ...src.modelSurface?.data ? { planModelCount: src.modelSurface.data.length } : {},
    byoProviders: src.modelSurface?.byo?.providers ?? [],
    // The policy, and the failovers the run's trace shows (the gateway pool's silent ones included).
    failoverPolicy: describeFailoverPolicy(src.failoverPolicy, modelFailoversInTrace(merged)),
    servedBy,
    extensionVersion: src.uiVersion ?? null,
    baseUrl: src.baseUrl ?? null
  };
  return {
    surface: src.surface,
    chatId: src.chatId ?? null,
    chatTitle: src.chatTitle ?? null,
    history: {
      // What this view has LOADED (a web chat holds a tail window), split so the count
      // of the conversation is not inflated by the run's steps.
      messages: msgs.filter((m) => !isStepMessage(m)).length,
      steps: msgs.filter(isStepMessage).length,
      ...merged.length ? { traceSteps: merged.length } : {},
      location: src.historyLocation?.trim() || null
    },
    chatVisibility: src.chatVisibility ?? null,
    mode: src.mode ?? null,
    projectId: src.projectId ?? null,
    projectName: projectName ?? src.projectName ?? null,
    selectedProjectId: src.selectedProjectId ?? null,
    selectedProjectName: src.selectedProjectName ?? null,
    tenantId: src.tenantId ?? null,
    userId: src.userId ?? null,
    workspaceTenantId: src.workspaceTenantId ?? null,
    // Only when parked: an unparked capture is byte-for-byte what it was before this field existed.
    ...src.workspacePark ? { workspacePark: src.workspacePark } : {},
    role: src.role ?? null,
    evermind: toEvermind(head),
    lastLearn,
    shipPolicy,
    pendingQuestions,
    agents: agents.map((a) => ({
      agentRef: a.agentRef,
      role: a.role,
      ...a.name ? { name: a.name } : {},
      ...a.builtinKind != null ? { builtinKind: a.builtinKind } : {}
    })),
    runs,
    sessionShipped,
    sessionWork: merged.length ? sessionWorkInTrace(merged) : null,
    ticketSnapshotAvailable: tickets !== null,
    ...tickets ? { ticketLinksOutsideSnapshot: ticketLinksOutsideSnapshot(merged, tickets) } : {},
    tickets: (tickets ?? []).map((tk) => ({ kind: tk.kind, ref: tk.ref, label: tk.label, linkType: tk.linkType, status: tk.status })),
    account,
    spend: src.spend ?? null,
    tools: src.tools ? {
      count: src.tools.count,
      error: src.tools.error ?? null,
      loading: src.tools.loading ?? false,
      advertisedMin: exposure?.min ?? null,
      advertisedLastTurn: exposure?.lastTurn ?? null
    } : null,
    versions: {
      ui: src.uiVersion ?? null,
      api: apiVersion,
      uiBuildId: src.uiBuildId ?? null,
      uiBuiltAt: src.uiBuiltAt ?? null,
      webviewBuildId: src.webviewBuildId ?? null,
      webviewBuiltAt: src.webviewBuiltAt ?? null,
      posixShell: src.posixShell ?? null
    }
  };
}

// ../packages/diagnostics-report/src/jsonAppendix.ts
function withoutPath(value, path) {
  const [head, ...rest] = path.split(".");
  if (head === void 0 || !(head in value)) return null;
  const record = value;
  if (rest.length === 0) {
    const { [head]: _dropped, ...kept } = record;
    return kept;
  }
  const child = record[head];
  if (!child || typeof child !== "object") return null;
  const next = withoutPath(child, rest.join("."));
  return next ? { ...record, [head]: next } : null;
}
function fitJson(payload, opts) {
  let json = JSON.stringify(payload);
  if (json.length <= opts.maxChars) return json;
  let current = payload;
  const elided = [];
  for (const path of opts.elisionOrder) {
    const next = withoutPath(current, path);
    if (!next) continue;
    current = next;
    elided.push(path);
    json = JSON.stringify({ ...current, _elided: elided });
    if (json.length <= opts.maxChars) return json;
  }
  const fallbacks = opts.fallbacks ?? [];
  let last = json;
  for (const build of fallbacks) {
    last = JSON.stringify(build());
    if (last.length <= opts.maxChars) return last;
  }
  return fallbacks.length ? last : json;
}

// src/chatDiagnosticsReport.ts
var CHAT_DIAGNOSTICS_SCHEMA_VERSION = 3;
function buildChatDiagnosticsReport(input) {
  const { diagnostics, events, messages, model, running = false, surface: surface2, now, conversationError } = input;
  const configuredModel = model && model !== "default" ? model : null;
  const workspaceParked = isWorkspaceParkedRun(diagnostics, conversationError);
  const run = events.length ? computeBrainDiagnostics(events, configuredModel ?? void 0, messages, { running, workspaceParked }) : null;
  return {
    schemaVersion: CHAT_DIAGNOSTICS_SCHEMA_VERSION,
    capturedAt: (now ? now() : /* @__PURE__ */ new Date()).toISOString(),
    surface: surface2,
    likelyCause: run?.likelyCause ?? (workspaceParked ? "workspace-parked" : null),
    running,
    chat: diagnostics,
    run,
    provenance: {
      configuredModel,
      modelsUsed: modelsUsedInTrace(events),
      account: accountUsedInTrace(events) ?? null
    },
    // Read off the trace directly rather than through `run`, so the field is populated
    // identically whether or not a run block was built.
    staffing: events.length ? staffingSummaryInTrace(events) : null
  };
}
var REPORT_JSON_MAX_CHARS = 12e3;
var JSON_ELISION_ORDER = [
  "run.modelTurns",
  "run.modelScores",
  "chat.tickets",
  "chat.runs",
  "run.memoryAnswers",
  "run.streamRetries"
];
function compactReportJson(report, maxChars = REPORT_JSON_MAX_CHARS) {
  const { schemaVersion, capturedAt, surface: surface2, likelyCause, running } = report;
  const workflow = report.run?.workflow;
  return fitJson(report, {
    maxChars,
    elisionOrder: JSON_ELISION_ORDER,
    fallbacks: [
      ...workflow ? [() => ({ schemaVersion, capturedAt, surface: surface2, likelyCause, running, run: { workflow }, _elided: ["except run.workflow"] })] : [],
      () => ({ schemaVersion, capturedAt, surface: surface2, likelyCause, running, _elided: ["*"] })
    ]
  });
}
function formatChatDiagnosticsReportJson(report) {
  return ["## Diagnostics (JSON)", "```json", compactReportJson(report), "```"];
}
function chatReportJsonSection(report) {
  return { id: "json", lines: formatChatDiagnosticsReportJson(report) };
}

// src/gatewayModels.ts
function gatewayPlanIsPaid(surface2) {
  return surface2.premium === true || (surface2.effectivePlan ?? "free") !== "free";
}
function gatewayCanChooseModel(surface2) {
  if (typeof surface2.canChooseModel === "boolean") return surface2.canChooseModel;
  return gatewayPlanIsPaid(surface2) || surface2.canUseFrontierModels === true || surface2.canUsePremiumModels === true || (surface2.byo?.providers?.length ?? 0) > 0 || (surface2.byo?.models?.length ?? 0) > 0;
}
function gatewayModelIdentity(surface2) {
  return { product: productForPlan(gatewayPlanIsPaid(surface2)), canChoose: gatewayCanChooseModel(surface2) };
}
function gatewayPlanModels(surface2) {
  if (surface2.models) return surface2.models.filter((id) => typeof id === "string" && !!id);
  return (surface2.data ?? []).map((row) => row.model ?? row.id).filter((id) => !!id);
}
function gatewayModelWindows(surface2) {
  const votes = /* @__PURE__ */ new Map();
  for (const m of surface2?.byo?.models ?? []) {
    if (!m.id) continue;
    const vote = typeof m.contextWindow === "number" && m.contextWindow > 0 ? m.contextWindow : null;
    const parts = m.id.trim().toLowerCase().split("/");
    for (let i = 0; i < parts.length; i++) {
      const key = parts.slice(i).join("/");
      if (!key) continue;
      const held = votes.get(key);
      votes.set(key, held === void 0 || held === vote ? vote : null);
    }
  }
  return (ref) => votes.get(ref.trim().toLowerCase()) ?? void 0;
}
var EMPTY_GATEWAY_MODEL_OPTIONS = {
  surface: {},
  options: { byo: [], free: [], plan: [], paid: [] },
  identity: { product: "free", canChoose: false }
};
var cache;
function invalidateGatewayModelOptions() {
  cache = void 0;
}
function loadGatewayModelOptions(request, cacheKey, labels) {
  if (cache?.key === cacheKey) return cache.value;
  const value = fetchGatewayModelOptions(request, labels).catch(() => {
    cache = void 0;
    return EMPTY_GATEWAY_MODEL_OPTIONS;
  });
  cache = { key: cacheKey, value };
  return value;
}
async function fetchGatewayModelOptions(request, labels) {
  const raw = await request("/llm/v1/models");
  const plan = gatewayPlanModels(raw);
  const byo = (raw.byo?.models ?? []).filter((m) => typeof m?.id === "string").map((m) => ({ id: m.id, vendor: m.vendor ?? "" }));
  const [configured, paid] = await Promise.all([
    request("/api/llm/models").then((r) => (r.models ?? []).filter((m) => typeof m?.ref === "string" && !!m.ref).map((m) => ({ id: m.ref, label: m.name?.trim() || m.ref }))).catch(() => []),
    raw.canUsePremiumModels === true ? premiumCatalog(request, labels.paidCostDetail).catch(() => []) : Promise.resolve([])
  ]);
  return {
    surface: { ...raw, data: plan.map((id) => ({ id })) },
    options: { configured, byo, free: raw.freeModels ?? [], plan, paid },
    identity: gatewayModelIdentity(raw)
  };
}
async function premiumCatalog(request, costTemplate) {
  const json = await request("/llm/v1/catalog");
  return (json.data ?? []).filter((m) => !!m.id && !m.pool && ((m.pricing?.prompt ?? 0) > 0 || (m.pricing?.completion ?? 0) > 0) && (m.supportedParameters?.includes("tools") ?? false)).sort((a, b) => (a.pricing?.prompt ?? 0) + (a.pricing?.completion ?? 0) - ((b.pricing?.prompt ?? 0) + (b.pricing?.completion ?? 0))).map((m) => ({
    id: m.id,
    cost: premiumCostLabel({ prompt: m.pricing?.prompt ?? 0, completion: m.pricing?.completion ?? 0 }, costTemplate)
  }));
}

// src/artifactRoute.ts
var PMO_FOCUS_PARAM = "focus";
function pmoFocusValue(kind, ref) {
  return `${kind}:${ref}`;
}
function parsePmoFocus(value) {
  if (!value) return null;
  const at = value.indexOf(":");
  if (at <= 0) return null;
  const kind = value.slice(0, at);
  const id = value.slice(at + 1);
  if (!id) return null;
  return kind === "objective" || kind === "initiative" || kind === "portfolio" ? { kind, id } : null;
}
function pmoFocusDomId(kind, id) {
  return `pmo-${kind}-${id}`;
}
function artifactRoutePath(kind, ref, projectId) {
  const id = ref ? encodeURIComponent(ref) : "";
  const project = projectId != null ? `&project=${projectId}` : "";
  switch (kind) {
    case "objective":
    case "initiative":
    case "portfolio":
      return id ? `/projects?tab=portfolio&${PMO_FOCUS_PARAM}=${encodeURIComponent(pmoFocusValue(kind, ref))}` : "/projects?tab=portfolio";
    case "retro":
    case "poker":
      return `/projects?tab=ceremonies&ceremony=${kind}${id ? `&session=${id}` : ""}`;
    case "spec":
      return projectId != null && id ? `/projects?project=${projectId}&panel=prds&spec=${id}` : projectId != null ? `/projects?project=${projectId}&panel=prds` : "/projects";
    case "roadmap":
      return `/projects?tab=pm&section=roadmap${id ? `&roadmap=${id}` : ""}`;
    case "task":
    case "epic":
    case "gap":
    default: {
      const base = `/projects?tab=tasks${project}`;
      return id ? `${base}&task=${id}` : base;
    }
  }
}

// src/workspaceRoles.ts
var MANAGER_ROLES = /* @__PURE__ */ new Set(["owner", "admin", "manager"]);
function isManagerRole(role) {
  return typeof role === "string" && MANAGER_ROLES.has(role.toLowerCase());
}

// src/ui/PromptInput.tsx
import { useState as useState14 } from "react";
import { jsx as jsx5, jsxs } from "react/jsx-runtime";
var boxStyle = (active) => ({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "flex-end",
  gap: 8,
  width: "100%",
  boxSizing: "border-box",
  padding: "6px 6px 6px 12px",
  borderRadius: 18,
  border: "none",
  background: "var(--bf-field, var(--bg-elevated, #f3f4f6))",
  boxShadow: active ? "0 0 0 2px var(--accent, #2563eb)" : "none",
  transition: "box-shadow 120ms ease"
});
var fieldRowStyle = { display: "flex", alignItems: "flex-end", gap: 8, flex: "1 1 180px", minWidth: 0 };
var fieldStyle = {
  flex: "1 1 auto",
  minWidth: 0,
  minHeight: 36,
  boxSizing: "border-box",
  background: "transparent",
  color: "var(--text-primary, #111)",
  fontSize: "0.875rem",
  fontFamily: "inherit",
  lineHeight: 1.4,
  padding: "8px 0",
  border: "none",
  outline: "none",
  resize: "none"
};
var roundButtonStyle = (enabled) => ({
  flex: "0 0 auto",
  width: 36,
  height: 36,
  padding: 0,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  border: "none",
  borderRadius: "50%",
  background: enabled ? "var(--accent, #2563eb)" : "var(--surface-interactive, rgba(128, 128, 128, 0.18))",
  color: enabled ? "var(--text-on-accent, #fff)" : "var(--text-muted, #6b7280)",
  cursor: enabled ? "pointer" : "not-allowed"
});
var ArrowUpGlyph = () => /* @__PURE__ */ jsx5("svg", { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ jsx5("path", { d: "M12 19V5M5 12l7-7 7 7" }) });
var StopGlyph = () => /* @__PURE__ */ jsx5("svg", { width: "12", height: "12", viewBox: "0 0 12 12", "aria-hidden": "true", children: /* @__PURE__ */ jsx5("rect", { width: "12", height: "12", rx: "2", fill: "currentColor" }) });
function PromptInput({
  value,
  onChange,
  onSubmit,
  placeholder,
  submitLabel,
  ariaLabel,
  disabled = false,
  busy = false,
  onStop,
  stopLabel,
  leading,
  secondaryContent,
  rows = 1,
  className,
  submitOnEnter = true
}) {
  const [focused, setFocused] = useState14(false);
  const empty = value.trim().length === 0;
  const canSubmit = !empty && !disabled && !busy;
  const showStop = busy && empty && !!onStop && !!stopLabel;
  const submit = () => {
    if (canSubmit) onSubmit();
  };
  const handleSubmit = (event) => {
    event.preventDefault();
    submit();
  };
  const handleKeyDown = (event) => {
    if (!submitOnEnter || event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };
  const shared = {
    value,
    placeholder,
    disabled,
    "aria-label": ariaLabel ?? placeholder,
    onChange: (event) => onChange(event.target.value),
    onKeyDown: handleKeyDown,
    style: fieldStyle
  };
  return /* @__PURE__ */ jsxs("form", { onSubmit: handleSubmit, className, style: { display: "flex", flexDirection: "column", gap: 6, width: "100%" }, children: [
    /* @__PURE__ */ jsxs("div", { style: boxStyle(focused || !empty), onFocus: () => setFocused(true), onBlur: () => setFocused(false), children: [
      leading,
      /* @__PURE__ */ jsxs("div", { style: fieldRowStyle, children: [
        rows <= 1 ? /* @__PURE__ */ jsx5("input", { type: "text", ...shared }) : /* @__PURE__ */ jsx5("textarea", { rows, ...shared }),
        showStop ? /* @__PURE__ */ jsx5("button", { type: "button", onClick: onStop, "aria-label": stopLabel, title: stopLabel, style: roundButtonStyle(true), children: /* @__PURE__ */ jsx5(StopGlyph, {}) }) : /* @__PURE__ */ jsx5("button", { type: "submit", disabled: !canSubmit, "aria-label": submitLabel, title: submitLabel, "aria-busy": busy || void 0, style: roundButtonStyle(canSubmit), children: /* @__PURE__ */ jsx5(ArrowUpGlyph, {}) })
      ] })
    ] }),
    secondaryContent && /* @__PURE__ */ jsx5("div", { style: { fontSize: "0.75rem", color: "var(--text-muted, #666)" }, children: secondaryContent })
  ] });
}

// src/usageSurface.ts
function withUsageSurface(fetchImpl, surface2) {
  return (input, init) => fetchImpl(input, {
    ...init,
    headers: { ...init.headers ?? {}, [USAGE_SURFACE_HEADER]: surface2 }
  });
}

// src/useChatTurns.ts
import { useCallback as useCallback20, useEffect as useEffect16, useRef as useRef17 } from "react";

// src/doorStop.ts
import { useCallback as useCallback17, useEffect as useEffect14, useMemo as useMemo11, useRef as useRef14, useState as useState15 } from "react";
function useDoorStopMarks(running) {
  const stoppingRef = useRef14(false);
  const [, repaint] = useState15(false);
  const markStopping = useCallback17((on) => {
    stoppingRef.current = on;
    repaint(on);
  }, []);
  useEffect14(() => {
    if (!running && stoppingRef.current) markStopping(false);
  }, [running, markStopping]);
  const stopEpochs = useRef14(/* @__PURE__ */ new Map());
  return useMemo11(() => ({ stoppingRef, markStopping, stopEpochs }), [markStopping]);
}
var stopEpochKey = (runKey, draftToken) => runKey === null && typeof draftToken === "number" ? `draft:${draftToken}` : runKey;
var sendEpochKey = (ports) => stopEpochKey(ports.runKey, ports.runKey === null ? ports.drafts?.adopt() : void 0);
var stopEpochOf = (marks, key) => marks.stopEpochs.current.get(key) ?? 0;
function stopDoorTurns(ports, marks, clear) {
  const { stop: halt, runKey: key, drafts: binding } = ports;
  const token = key === null ? binding ? binding.current() : void 0 : void 0;
  clear();
  if (token === null) return;
  const epochKey = stopEpochKey(key, token);
  marks.stopEpochs.current.set(epochKey, stopEpochOf(marks, epochKey) + 1);
  if (ports.running) marks.markStopping(true);
  if (halt) halt(token);
  else if (key != null) stopRun(key);
  const made = token != null ? binding?.outcomeOf(token) : void 0;
  if (typeof made === "number") stopRun(made);
}

// src/turnLanding.ts
import { useCallback as useCallback19, useRef as useRef16 } from "react";

// src/useQueuedTurns.ts
import { useCallback as useCallback18, useEffect as useEffect15, useMemo as useMemo12, useRef as useRef15, useState as useState16, useSyncExternalStore as useSyncExternalStore2 } from "react";

// src/draftBinding.ts
function createDraftBinding() {
  let seq = 0;
  let live = null;
  const tokens = /* @__PURE__ */ new Map();
  const watchers2 = /* @__PURE__ */ new Set();
  const listeners = /* @__PURE__ */ new Set();
  const setLive = (token) => {
    if (live === token) return;
    live = token;
    for (const watcher of [...watchers2]) watcher();
  };
  const adopt = () => {
    if (live !== null) return live;
    seq += 1;
    tokens.set(seq, { sends: 0, creating: false, outcome: void 0 });
    setLive(seq);
    return seq;
  };
  const finish = (token, outcome) => {
    const entry = tokens.get(token);
    if (!entry || entry.outcome !== void 0) return;
    entry.outcome = outcome;
    if (outcome === null && live === token) setLive(null);
    for (const listener of [...listeners]) listener(token, outcome);
    if (live !== token && (outcome === null || entry.sends <= 0)) tokens.delete(token);
  };
  return {
    begin: () => {
      const token = adopt();
      tokens.get(token).sends += 1;
      return token;
    },
    adopt,
    current: () => live,
    startCreation: (token) => {
      const entry = tokens.get(token);
      if (entry) entry.creating = true;
    },
    resolve: (token, chatId) => finish(token, chatId),
    fail: (token) => finish(token, null),
    settle: (token) => {
      const entry = tokens.get(token);
      if (!entry) return;
      entry.sends -= 1;
      if (entry.sends > 0) return;
      if (!entry.creating && entry.outcome === void 0) finish(token, null);
      else if (entry.outcome !== void 0 && live !== token) tokens.delete(token);
    },
    leave: () => {
      const left = live;
      if (left === null) return;
      setLive(null);
      const entry = tokens.get(left);
      if (entry?.outcome !== void 0 && entry.sends <= 0) tokens.delete(left);
    },
    outcomeOf: (token) => tokens.get(token)?.outcome,
    forgetChat: (chat) => {
      const gone = [...tokens].filter(([, entry]) => entry.outcome === chat).map(([token]) => token);
      for (const token of gone) tokens.delete(token);
      if (live !== null && gone.includes(live)) setLive(null);
      return gone;
    },
    subscribe: (listener) => {
      watchers2.add(listener);
      return () => {
        watchers2.delete(listener);
      };
    },
    onOutcome: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}
var NO_DRAFTS = createDraftBinding();

// src/useQueuedTurns.ts
function turnBody(turn, textOf2) {
  return (typeof turn === "string" ? turn : textOf2?.(turn) ?? "").trim();
}
function useQueuedTurns({ running, send, resetKey = null, textOf: textOf2, mayFlush, handOff, drafts = NO_DRAFTS, landDraft }) {
  const [queued, setQueued] = useState16([]);
  const queueRef = useRef15([]);
  const update = useCallback18((change) => {
    const next = change(queueRef.current);
    if (next === queueRef.current) return;
    queueRef.current = next;
    setQueued(next);
  }, []);
  const nextId = useRef15(0);
  const sendRef = useRef15(send);
  sendRef.current = send;
  const textOfRef = useRef15(textOf2);
  textOfRef.current = textOf2;
  const handOffRef = useRef15(handOff);
  handOffRef.current = handOff;
  const mayFlushRef = useRef15(mayFlush);
  mayFlushRef.current = mayFlush;
  const landDraftRef = useRef15(landDraft);
  landDraftRef.current = landDraft;
  const draftOnScreen = useSyncExternalStore2(drafts.subscribe, drafts.current, drafts.current);
  const shown = resetKey === null ? draftOnScreen : null;
  const shownRef = useRef15(shown);
  shownRef.current = shown;
  const runningRef = useRef15(running);
  const submit = useCallback18((value, opts) => {
    const text2 = turnBody(value, textOfRef.current);
    if (!text2) return false;
    if (!runningRef.current) return false;
    const held = typeof value === "string" ? text2 : value;
    update((current) => [...current, {
      id: nextId.current += 1,
      value: held,
      ...opts?.preLiveFor !== void 0 ? { preLiveFor: opts.preLiveFor } : {},
      ...opts?.draft ? { draft: opts.draft } : {}
    }]);
    return true;
  }, [update]);
  runningRef.current = running;
  const remove = useCallback18((id) => update((current) => current.filter((item) => item.id !== id)), [update]);
  const clear = useCallback18(() => update((current) => {
    const own = (item) => !item.draft || item.draft.token === shownRef.current;
    return current.some(own) ? current.filter((item) => !own(item)) : current;
  }), [update]);
  const requeue2 = useCallback18((value) => update((current) => [{ id: nextId.current += 1, value }, ...current]), [update]);
  const pushBack = useCallback18((value) => update((current) => [...current, { id: nextId.current += 1, value }]), [update]);
  const takeFront = useCallback18(() => {
    const first = queueRef.current.find((item) => !item.draft);
    if (!first) return void 0;
    update((current) => current.filter((item) => item !== first));
    return first.value;
  }, [update]);
  useEffect15(() => drafts.onOutcome((token, outcome) => {
    const mine = queueRef.current.filter((item) => item.draft?.token === token);
    if (mine.length > 0) update((current) => current.filter((item) => item.draft?.token !== token));
    landDraftRef.current?.(mine.map((item) => ({ value: item.value, followUp: item.draft.followUp })), outcome, token);
  }), [drafts, update]);
  const prev = useRef15({ key: resetKey, running });
  useEffect15(() => {
    const was = prev.current;
    prev.current = { key: resetKey, running };
    if (was.key !== resetKey || !was.running || running) return;
    if (mayFlushRef.current && !mayFlushRef.current()) return;
    const next = takeFront();
    if (next !== void 0) sendRef.current(next);
  }, [running, resetKey, takeFront]);
  const heldIn = useRef15(resetKey);
  useEffect15(() => {
    const from = heldIn.current;
    if (from === resetKey) return;
    heldIn.current = resetKey;
    const held = queueRef.current.filter((item) => !item.draft);
    if (held.length === 0) return;
    update((current) => current.filter((item) => item.draft));
    handOffRef.current?.(held, from);
  }, [resetKey, update]);
  const items = useMemo12(() => queued.filter((item) => !item.draft || item.draft.token === shown), [queued, shown]);
  return { items, count: items.length, submit, remove, requeue: requeue2, pushBack, takeFront, clear };
}

// src/turnLanding.ts
function useTurnLanding(ports) {
  const flights = useRef16(/* @__PURE__ */ new Map());
  const giveBackAll = useCallback19((turns) => {
    const { restore: giveBack, join } = ports.current;
    if (!giveBack || turns.length === 0) return;
    if (join && turns.length > 1) giveBack(join(turns));
    else for (const turn of turns) giveBack(turn);
  }, [ports]);
  const handOff = useCallback19((held, from) => {
    const { textOf: text2, attachmentsOf: attached2, isDirected: directed } = ports.current;
    const back = [];
    const chat = [];
    for (const { value: turn } of held) {
      if (directed?.(turn) || typeof from !== "number") back.push(turn);
      else chat.push({ text: turnBody(turn, text2), attachments: attached2?.(turn) });
    }
    giveBackAll(back);
    if (chat.length > 0 && typeof from === "number") handToChat(from, chat);
  }, [giveBackAll, ports]);
  const restoreFailed = useCallback19((token, flight) => {
    const turns = [...(flight.owned ?? []).map((send) => send.turn), ...flight.held];
    flights.current.delete(token);
    giveBackAll(turns);
  }, [giveBackAll]);
  const landDraft = useCallback19((held, outcome, token) => {
    const flight = flights.current.get(token);
    if (outcome === null) {
      if (!ports.current.restore) return;
      const values = held.map((h) => h.value);
      if (!flight || flight.flying.length === 0) {
        flights.current.delete(token);
        giveBackAll(values);
        return;
      }
      flight.owned = [...flight.flying];
      flight.held = values;
      return;
    }
    const { textOf: text2, attachmentsOf: attached2, isDirected: directed } = ports.current;
    const back = [];
    const chat = [];
    for (const { value: turn, followUp } of held) {
      if (directed?.(turn)) back.push(turn);
      else chat.push({ text: turnBody(turn, text2), attachments: attached2?.(turn), steer: followUp, turn });
    }
    giveBackAll(back);
    deliverToChat(outcome, chat);
    if (flight && flight.flying.length > 0) flight.chat = outcome;
    else releaseChat(outcome);
  }, [giveBackAll, ports]);
  const sendOnce = useCallback19(async (turn) => {
    const { send: deliver, runKey: key, drafts: binding } = ports.current;
    if (key !== null || !binding) return deliver(turn);
    const token = binding.begin();
    const flight = flights.current.get(token) ?? { flying: [], chat: null, owned: null, held: [] };
    flights.current.set(token, flight);
    const mine = { turn, ended: false };
    flight.flying.push(mine);
    let result;
    let thrown = null;
    try {
      result = await deliver(turn, { draft: token });
    } catch (error) {
      thrown = { error };
    }
    binding.settle(token);
    mine.ended = true;
    flight.flying = flight.flying.filter((send) => send !== mine);
    let taken = !!flight.owned?.includes(mine);
    if (!taken && flight.chat !== null && flight.flying.length === 0 && (thrown !== null || result === false) && ports.current.restore) {
      const back = takeBackWaiting(flight.chat);
      if (back.length > 0) {
        giveBackAll([turn, ...back.map((waited) => waitedTurn(waited))]);
        taken = true;
      }
    }
    if (flight.owned && flight.owned.every((send) => send.ended)) restoreFailed(token, flight);
    else if (flight.flying.length === 0) {
      if (flight.chat !== null) releaseChat(flight.chat);
      if (!flight.owned) flights.current.delete(token);
    }
    if (taken) return true;
    if (thrown) throw thrown.error;
    return result;
  }, [ports, restoreFailed, giveBackAll]);
  return { handOff, landDraft, sendOnce };
}

// src/waitingTurns.ts
import { useSyncExternalStore as useSyncExternalStore3 } from "react";
function useQueueWithWaiting(queued, runKey) {
  useSyncExternalStore3(subscribeWaiting, waitingVersion, waitingVersion);
  const waiting2 = typeof runKey === "number" ? waitingFor(runKey).map((turn) => ({ id: turn.id, value: waitedTurn(turn) })) : [];
  if (waiting2.length === 0) return queued;
  return {
    ...queued,
    items: [...waiting2, ...queued.items],
    count: waiting2.length + queued.count,
    remove: (id) => id < 0 ? removeWaiting(id) : queued.remove(id)
  };
}

// src/useChatTurns.ts
function steersByDefault(turn) {
  return !turn.directed && turn.held === 0 && (turn.attachments ?? []).every((a) => !!a.imageUrl);
}
function chatDoorLiveness(conv, extraInFlight = false) {
  return { running: conv.sending || extraInFlight, steerable: conv.runLive };
}
function useChatTurns({ running, steerable = running, runKey, drafts, send, steer, stop, restore, join, textOf: textOf2, isDirected, attachmentsOf }) {
  const ports = useRef17({ send, steer, stop, restore, join, textOf: textOf2, isDirected, attachmentsOf, runKey, running, steerable, drafts });
  ports.current = { send, steer, stop, restore, join, textOf: textOf2, isDirected, attachmentsOf, runKey, running, steerable, drafts };
  const marks = useDoorStopMarks(running);
  const { stoppingRef } = marks;
  const requeueRef = useRef17(() => void 0);
  const takeFrontRef = useRef17(() => void 0);
  const flushing = useRef17(/* @__PURE__ */ new Map());
  const flushingIn = (key) => flushing.current.get(key) ?? 0;
  const { handOff, landDraft, sendOnce } = useTurnLanding(ports);
  const flush = useCallback20(async (first) => {
    const chat = ports.current.runKey;
    flushing.current.set(chat, flushingIn(chat) + 1);
    try {
      let turn = first;
      while (turn !== void 0) {
        const key = ports.current.runKey;
        const epochKey = sendEpochKey(ports.current);
        const epoch = stopEpochOf(marks, epochKey);
        const sent = turn;
        const kept = await new Promise((resolve) => {
          resolve(sendOnce(sent));
        }).then((ok) => ok !== false, () => false);
        if (stopEpochOf(marks, epochKey) !== epoch) return;
        const { textOf: text2, attachmentsOf: attached2, isDirected: directed } = ports.current;
        if (kept) {
          const idle = ports.current.runKey === key && !startsRun(turnBody(sent, text2)) && !directed?.(sent);
          turn = idle ? takeFrontRef.current() : void 0;
          continue;
        }
        turn = void 0;
        if (ports.current.runKey === key) {
          requeueRef.current(sent);
        } else if (directed?.(sent) || typeof key !== "number") {
          ports.current.restore?.(sent);
        } else {
          handToChat(key, [{ text: turnBody(sent, text2), attachments: attached2?.(sent) }]);
        }
      }
    } finally {
      const rest = flushingIn(chat) - 1;
      if (rest > 0) flushing.current.set(chat, rest);
      else flushing.current.delete(chat);
    }
  }, [sendOnce, marks]);
  const queued = useQueuedTurns({
    running,
    send: (turn) => {
      void flush(turn);
    },
    resetKey: runKey,
    drafts,
    textOf: textOf2,
    mayFlush: () => flushingIn(ports.current.runKey) === 0,
    handOff,
    landDraft
  });
  const shown = useQueueWithWaiting(queued, runKey);
  const { submit: hold, clear, takeFront, pushBack } = queued;
  const holdForDraft = useCallback20((turn, followUp) => {
    const { runKey: key, drafts: binding, running: live } = ports.current;
    const token = key === null && live ? binding?.current() : null;
    if (token == null || !binding) return false;
    const answered2 = binding.outcomeOf(token);
    if (typeof answered2 === "number") {
      landDraft([{ value: turn, followUp }], answered2, token);
      return true;
    }
    return hold(turn, { draft: { token, followUp } });
  }, [hold, landDraft]);
  requeueRef.current = queued.requeue;
  takeFrontRef.current = takeFront;
  const itemsRef = useRef17(shown.items);
  itemsRef.current = shown.items;
  const carriedIds = useRef17(/* @__PURE__ */ new Set());
  const wasRunning = useRef17(false);
  const wasSteerable = useRef17(false);
  if (running !== wasRunning.current || steerable !== wasSteerable.current) {
    if (running && !wasRunning.current || steerable && !wasSteerable.current) carriedIds.current = new Set(shown.items.map((item) => item.id));
    wasRunning.current = running;
    wasSteerable.current = steerable;
  }
  const heldThisRun = useCallback20(() => itemsRef.current.filter((item) => !carriedIds.current.has(item.id)).length, []);
  const steers = useCallback20((preview) => ports.current.steerable && typeof ports.current.runKey === "number" && !stoppingRef.current && steersByDefault({ ...preview, held: heldThisRun() }), [heldThisRun]);
  const { remove } = queued;
  useEffect16(() => {
    if (!running || !steerable) return;
    const { steer: route, runKey: key, textOf: text2, isDirected: directed, attachmentsOf: attached2 } = ports.current;
    if (typeof key !== "number" || stoppingRef.current) return;
    let blocked = false;
    for (const item of itemsRef.current) {
      if (item.preLiveFor !== key) continue;
      const turn = item.value;
      if (!blocked) {
        const carries = steersByDefault({ directed: !!directed?.(turn), held: 0, attachments: attached2?.(turn) });
        if (carries && (route ? route(turn) : (queueRunSteering2(key, turnBody(turn, text2), { interrupt: true, fromPerson: true, persist: true, attachments: attached2?.(turn) }), true))) {
          remove(item.id);
          continue;
        }
        blocked = true;
      }
      carriedIds.current = new Set([...carriedIds.current].filter((id) => id !== item.id));
    }
  }, [running, steerable, remove, runKey]);
  const stopTurns = useCallback20(() => stopDoorTurns(ports.current, marks, clear), [clear, marks]);
  const submit = useCallback20(async (turn) => {
    const { steer: route, textOf: text2, isDirected: directed, attachmentsOf: attached2, runKey: key, running: live } = ports.current;
    const body = turnBody(turn, text2);
    if (!body) return false;
    const isStop = !startsRun(body) && !directed?.(turn);
    if (route?.(turn)) {
      if (isStop) stopTurns();
      return true;
    }
    if (isStop && live) {
      stopTurns();
      return true;
    }
    if (!route && typeof key === "number" && steers({ directed: !!directed?.(turn), attachments: attached2?.(turn) })) {
      queueRunSteering2(key, body, { interrupt: true, fromPerson: true, persist: true, attachments: attached2?.(turn) });
      return true;
    }
    if (holdForDraft(turn, !stoppingRef.current && !directed?.(turn))) return true;
    const preLiveFor = !ports.current.steerable && typeof key === "number" && !stoppingRef.current && !directed?.(turn) ? key : void 0;
    if (hold(turn, preLiveFor !== void 0 ? { preLiveFor } : void 0)) return true;
    if (!live && flushingIn(key) > 0) {
      pushBack(turn);
      return true;
    }
    const oldest = live ? void 0 : takeFront();
    if (oldest !== void 0) {
      pushBack(turn);
      void flush(oldest);
      return true;
    }
    return await sendOnce(turn) !== false;
  }, [hold, holdForDraft, stopTurns, takeFront, pushBack, flush, steers, sendOnce]);
  const queueAfter = useCallback20(async (turn) => {
    const { textOf: text2 } = ports.current;
    if (!turnBody(turn, text2)) return false;
    if (holdForDraft(turn, false) || hold(turn)) return true;
    return await sendOnce(turn) !== false;
  }, [hold, holdForDraft, sendOnce]);
  return { queued: shown, submit, queueAfter, stop: stopTurns, steers };
}

// src/restoreTurn.ts
function joinRestorableTurns(turns) {
  if (turns.length === 1) return turns[0];
  const attachments = turns.flatMap((t) => t.attachments ?? []);
  return {
    text: turns.map((t) => t.text).join("\n\n"),
    ...attachments.length > 0 ? { attachments } : {},
    recipient: turns.find((t) => t.recipient != null)?.recipient ?? null
  };
}
function restoreInto(current, text2) {
  if (!current) return text2;
  return text2.trim() ? `${text2}

${current}` : current;
}
function restoreTurn(turn, composer) {
  composer.restoreAttachments(turn.attachments ?? []);
  if (composer.draft()) {
    if (turn.text.trim()) composer.setInput((current) => restoreInto(current, turn.text));
    return;
  }
  composer.setInput((current) => restoreInto(current, turn.text));
  composer.chooseRecipient(turn.recipient);
}

// src/useComposerDraft.ts
import { useMemo as useMemo13, useRef as useRef18 } from "react";
function useComposerDraft(inputOrStore, setInput) {
  const store = typeof inputOrStore === "string" ? null : inputOrStore;
  const ref = useRef18(typeof inputOrStore === "string" ? inputOrStore : "");
  if (typeof inputOrStore === "string") {
    ref.current = inputOrStore;
  }
  return useMemo13(() => {
    if (store) return { draft: store.get, setInput: store.set };
    return {
      draft: () => ref.current,
      setInput: (next) => {
        ref.current = typeof next === "function" ? next(ref.current) : next;
        setInput?.(next);
      }
    };
  }, [store, setInput]);
}

// src/composerDraftStore.ts
import { useState as useState17, useSyncExternalStore as useSyncExternalStore4 } from "react";
function createComposerDraftStore(initial = "") {
  let text2 = initial;
  const listeners = /* @__PURE__ */ new Set();
  return {
    get: () => text2,
    set(next) {
      const value = typeof next === "function" ? next(text2) : next;
      if (value === text2) return;
      text2 = value;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}
function useComposerDraftStore(initial = "") {
  return useState17(() => createComposerDraftStore(initial))[0];
}
function useDraftSelector(store, select) {
  return useSyncExternalStore4(store.subscribe, () => select(store.get()), () => select(store.get()));
}
function useDraftText(store) {
  return useSyncExternalStore4(store.subscribe, store.get, store.get);
}
var isBlank = (text2) => text2.trim().length === 0;
function useDraftIsEmpty(store) {
  return useDraftSelector(store, isBlank);
}

// src/useRunRefreshTick.ts
import { useEffect as useEffect17, useRef as useRef19, useState as useState18 } from "react";
var RUN_REFRESH_MS = 3e4;
function useRunRefreshTick(running, intervalMs = RUN_REFRESH_MS) {
  const [tick, setTick] = useState18(0);
  const wasRunning = useRef19(running);
  useEffect17(() => {
    if (wasRunning.current && !running) setTick((n2) => n2 + 1);
    wasRunning.current = running;
    if (!running) return;
    const timer = setInterval(() => setTick((n2) => n2 + 1), intervalMs);
    return () => clearInterval(timer);
  }, [running, intervalMs]);
  return tick;
}

// src/useChatCreation.ts
import { useCallback as useCallback21, useEffect as useEffect18, useRef as useRef20, useState as useState19 } from "react";
function useChatCreation({ chatId, create, autoTitle, onCaptureOriginalRequest }) {
  const chatIdRef = useRef20(chatId);
  chatIdRef.current = chatId;
  const createRef = useRef20(create);
  createRef.current = create;
  const autoTitleRef = useRef20(autoTitle);
  autoTitleRef.current = autoTitle;
  const captureRef = useRef20(onCaptureOriginalRequest);
  captureRef.current = onCaptureOriginalRequest;
  const [drafts] = useState19(createDraftBinding);
  const creations = useRef20(/* @__PURE__ */ new Map());
  const resolved = useRef20(/* @__PURE__ */ new Set());
  useEffect18(() => {
    if (chatId == null) return;
    for (const token of resolved.current) creations.current.delete(token);
    resolved.current.clear();
    drafts.leave();
  }, [chatId, drafts]);
  useEffect18(() => onChatDeleted((chat) => {
    for (const token of drafts.forgetChat(chat)) {
      creations.current.delete(token);
      resolved.current.delete(token);
    }
  }), [drafts]);
  const ensureChatId = useCallback21((draft) => {
    const answered2 = draft === void 0 ? void 0 : drafts.outcomeOf(draft);
    if (typeof answered2 === "number") return Promise.resolve(answered2);
    const open2 = chatIdRef.current;
    if (open2 != null) return Promise.resolve(open2);
    const token = draft ?? drafts.adopt();
    const existing = creations.current.get(token);
    if (existing) return existing;
    drafts.startCreation(token);
    const mine = (async () => createRef.current())().then(
      (id) => {
        if (id == null) {
          creations.current.delete(token);
          drafts.fail(token);
        } else if (chatIdRef.current != null) {
          creations.current.delete(token);
          drafts.resolve(token, id);
        } else {
          resolved.current.add(token);
          drafts.resolve(token, id);
        }
        return id;
      },
      (error) => {
        creations.current.delete(token);
        drafts.fail(token);
        throw error;
      }
    );
    creations.current.set(token, mine);
    return mine;
  }, [drafts]);
  const onFirstUserTurn = useCallback21(async (id, firstUserText, composedText) => {
    void captureRef.current?.(id, composedText ?? firstUserText);
    await autoTitleRef.current?.(id, firstUserText);
  }, []);
  return { ensureChatId, onFirstUserTurn, drafts };
}
export {
  ADDRESSED_TO_META_KEY,
  AGENT_POOL_PATHS,
  API_VERSION_PROBE_TIMEOUT_MS,
  API_VERSION_TTL_MS,
  ASK_USER_TOOL,
  ASK_USER_TOOL_SPEC,
  ASSET_MAX_BYTES,
  ASSET_MAX_VIDEO_BYTES,
  AUTHORED_BY_META_KEY,
  AUTONOMY_DIRECTIVE,
  AUTO_FLOW_PREFERENCE,
  AttachmentRefusedError,
  BACK_TO_BACK_AT,
  BASE_BRANCHES,
  BRAIN_AGENT_ASSIGNMENTS_PATH,
  BRAIN_UPLOAD_PATH,
  BRAIN_UPLOAD_SIGN_PATH,
  BUDGET_CONTAINED_STEP,
  BUILDERFORCE_FLOW_AGENT_ID,
  BUILDERFORCE_PRODUCT_NAME,
  BUILT_IN_MODELS,
  BUILT_IN_REQUIREMENT_KEY,
  BrainActionsProvider,
  BrainContextProvider,
  BrainProvider,
  BrainRequestError,
  CHAT_DIAGNOSTICS_SCHEMA_VERSION,
  CHAT_MODES,
  CHAT_MODE_ICON,
  CHAT_STAMPED_CREATE_TOOLS,
  CODE_CHANGE_TOOLS,
  CODE_NAVIGATION_DIRECTIVE,
  COMPOSER_COMMAND_META_KEY,
  CONNECT_RETRY_DELAYS_MS,
  CONSOLIDATION_MARKER_PREFIX,
  CONSOLIDATION_META,
  CommandRuns,
  ComposerCommandGoneError,
  ComposerCommandsProvider,
  DEFAULT_AGENT_FLOW,
  DEFAULT_AGENT_MODEL_SENTINEL,
  DEFAULT_CHAT_ACTIVITY_LABELS,
  DEFAULT_CHAT_TITLE,
  DEFAULT_FAILOVER_SETTINGS,
  DEFAULT_HIGH_PRIORITY_RESERVE,
  DEFAULT_MODEL_CHOICE_LABELS,
  DEFAULT_MODEL_FAILOVER_TEMPLATE,
  DEFAULT_MODEL_FALLBACK_TEMPLATE,
  DEFAULT_MODEL_IDENTITY,
  DEFAULT_MODEL_REMAPPED_TEMPLATE,
  DEFAULT_PERSONA,
  DEFAULT_QUALITY_TOLERANCE,
  DEFAULT_ROUTE_THRESHOLD,
  DEFAULT_SHOW_EXECUTION_STEPS,
  DEFAULT_TOOL_FAILURE_STREAK,
  DEFAULT_TOOL_LIMIT,
  DEVICE_STRATEGIES,
  DISCOVERY_DIRECTIVE,
  DISPATCH_STRATEGY_DIRECTIVE,
  EMPTY_GATEWAY_MODEL_OPTIONS,
  ENGINE_WORKER_FATAL,
  ENGINE_WORKER_IDLE_MS,
  ENGINE_WORKER_INVALIDATE,
  EXECUTION_STEPS_STORAGE_KEY,
  FAILOVER_DISABLED,
  FAILURE_HARD_AT,
  FAILURE_NUDGE_AT,
  FILE_DELIVERY_RULE,
  FOLLOW_THROUGH_DIRECTIVE,
  FailureTally,
  HAND_OFF_TOOL,
  HAND_OFF_TOOL_SPEC,
  HELP_COMMAND_ID,
  HISTORY_TOKEN_BUDGET2 as HISTORY_TOKEN_BUDGET,
  INFERENCE_MODES,
  INJECTED_TURN_META_KEY,
  JUDGEMENT_SCHEMAS,
  LOCAL_AGENT_CHOICE_PREFIX,
  LOCAL_ENGINE_FAILURE_CODES,
  LOCAL_PICKER_GROUPS,
  LOCAL_SKIP_CONFIDENCE,
  LOCAL_SKIP_EXPLORE,
  LOCAL_TICKET_CREATE_TOOL,
  LOCAL_WORKSPACE_TOOLS,
  MAX_FAILOVER_MODELS,
  MAX_INLINE_TEXT_BYTES,
  MAX_STOP_HOOK_ROUNDS,
  MAX_SUMMARY_CHUNKS,
  MAX_TOOL_RESULT_CHARS,
  MESSAGE_PARTITION,
  MODALITY_PERSONAS,
  MODEL_CATEGORIES,
  MODEL_GROUPS,
  NEW_CHAT_MODE,
  NOT_SIGNED_IN,
  NOT_STARTED_TASK_STATUSES,
  NO_HANDOFF_DIRECTIVE,
  NO_LOCAL_MODEL,
  NO_SPECIFIC_MODEL,
  ON_DEVICE_ANSWER_THRESHOLD,
  ON_DEVICE_TASK_ROUTES,
  PAGE_ENGINE_REPLY_TYPES,
  PAGE_ENGINE_REQUEST_TYPES,
  PASTE_SAFE_REPORT_CHARS,
  PERSONA_MODALITY_IDS,
  PMO_FOCUS_PARAM,
  PREVIEW_REVIEW_TOOL,
  PROJECT_EVERMIND_MODEL_PREFIX,
  PROJECT_MEMORY_DIRECTIVE,
  PROVENANCE_META_KEY,
  PageEngineError,
  PromptInput,
  READ_FILE_RESULT_CHARS,
  RESTING_CHAT_MODE,
  RESUME_FILES,
  RESUME_STEPS,
  REVISIT_HARD_AT,
  REVISIT_NUDGE_AT,
  ROLE_GATE_REMEDIATION,
  RUN_REFRESH_MS,
  ReadCoverage2 as ReadCoverage,
  RepetitionLoopError,
  SERVER_TICKET_CREATE_TOOL,
  SERVER_TICKET_TOOLS,
  SHELL_USE_DIRECTIVE,
  SHIP_CLEANUP_DIRECTIVE,
  SPAWN_AGENT_MUTATES,
  STEP_MESSAGE_ROLE,
  STOPPED_TURN_META_KEY,
  STOPPED_TURN_STEP,
  STREAM_IDLE_MS,
  STUDIO_WORKSPACE_TOOLS,
  SUBAGENT_OF_META_KEY,
  StreamIdleError,
  StreamInterruptedError,
  TICKET_RECORDING_TOOLS,
  TOOLS_UNSUPPORTED,
  TOOL_ROUTER_DESCRIBE,
  TOOL_ROUTER_FIND,
  TOOL_ROUTER_INVOKE,
  TransportError,
  UNBACKED_TICKET_CLAIM_NOTICE,
  UNBACKED_WRITE_CLAIM_NOTICE,
  UNSCOPED_MUTATION_TOOLS,
  USAGE_PARTITION,
  USAGE_SURFACES,
  USAGE_SURFACE_HEADER,
  WEB_FETCH_TOOL_NAME,
  WORKSPACE_MAP_INTRO,
  XmlToolCallFilter,
  accountUsedInTrace,
  actionExecutor,
  actionsForChildRole,
  activeHashtagToken,
  activeMentionToken,
  activeModelKey,
  activeProjectDirective,
  activeTicketToken,
  activityIcon,
  activityMessageCount,
  activityTarget,
  activityTone,
  agentFlowDirective,
  agentPersonaChoice,
  agentPersonaPrompt,
  agentRosterNote,
  allowanceState,
  announcesUntakenAction,
  answeredInProseInTrace,
  appendRunMessage,
  applyRemoteRun,
  artifactRoutePath,
  asProvenanceAccount,
  askStopHook,
  askUserAnchorId,
  askUserBlock,
  asksToShip,
  attachEvermindLearn,
  attemptedPublish,
  betweenTurnsActivity,
  bindChatHistoryForSync,
  brainPersonaAgents,
  brainRequestError,
  brainUploadUrl,
  briefOf,
  buildBrainTriageReport,
  buildChatDiagnosticsReport,
  buildComposerDirectives,
  buildModelItems,
  builtInModelIdentity,
  byoIdsOfModelOptions,
  byoModelIds,
  byoReasonHint,
  byoUnresolvedInTrace,
  byoUnresolvedSummary,
  byoVendorLabel,
  callCostOrUnknown,
  canChangeCodeHere,
  canReviewInPreview,
  canRunInParallel,
  canShipHere,
  canvasRequestViolations,
  capturingServed,
  catalogToolNamesMentionedIn,
  changedPreferences,
  chatActivityText,
  chatConversationDirective,
  chatDiagnosticsSection,
  chatDoorLiveness,
  chatErrorAction,
  chatModeDirective,
  chatReportJsonSection,
  chatRosterFromParticipants,
  chatWorkDirective,
  chatWorkLinkingDirective,
  childFlowPlan,
  childRoleMayEdit,
  childTaskBrief,
  chunkedSummary,
  claimsMissingToolData,
  classifyComposerLine,
  classifyModelFunding,
  clearPendingWords,
  clearRunError,
  codeChangeFile,
  codeChangesOf,
  coerceAskUserPayload,
  commandRunStatus,
  compatibilityEquals,
  completeLocal,
  completeLocalFirst,
  completionOnDeviceTasks,
  composeEvermindHooks,
  composerCommandActions,
  composerCommandExchanges,
  composerCommandMetadata,
  composerCommandName,
  computeBrainDiagnostics,
  computeRunProgress,
  configPatchFromDeltas,
  consolidationMarkerContent2 as consolidationMarkerContent,
  consolidationMarkerOf,
  consolidationMetadata2 as consolidationMetadata,
  contextUsageOf,
  contextWindowOf,
  countReconciledMemories2 as countReconciledMemories,
  createAdaptiveController,
  createAgentFlowRun,
  createBfiWorkerEngine,
  createBrainRestPersistence,
  createBrowserEngineProber,
  createComposerCommandRegistry,
  createComposerDraftStore,
  createComposingActivity,
  createControllerTuning,
  createDraftBinding,
  createEngineWorker,
  createHandoffFit,
  createHostModelStream,
  createKvCacheRuntime,
  createLearner,
  createLinkedToChat,
  createLocalBrainPersistence,
  createLocalChatIdentity,
  createLocalComposerHost,
  createLocalFirstStream,
  createLocalStream,
  createLocalSuccessFederation,
  createModelFallbackChannel,
  createOwnerFlowState,
  createPageEngineClient,
  createPageEngineSet,
  createPayloadBudget,
  createRunUsageLedger,
  createViewerTierReader,
  cutMiddleToFit,
  declinesReview,
  declinesShipping,
  defaultInferenceMode,
  defaultQualityScorer,
  deferredLocalModelStore,
  deriveChatTitle,
  describeComposerProblem,
  describeFailoverPolicy,
  describeLiveStep,
  describeNetworkError,
  describeStreamFailure,
  describeTool,
  detectAnnouncedButUnmadeToolCall,
  detectUnbackedTicketClaim,
  detectUnbackedWriteClaim,
  deviceStrategyOf,
  directedAgentRecipients,
  dirtyPathsOf,
  displayModelName,
  downloadBuiltInModel,
  drainRunSteering2 as drainRunSteering,
  dropRun,
  editorContextDirective,
  effortProfile,
  emptyStat,
  encodeCompatibilityKey,
  exactPrefixLength,
  executeHandOff,
  extractXmlToolCalls,
  failoverPickFallback,
  failoverPolicyFor,
  failureReason,
  fetchApiVersionVia,
  fetchMcpToolEntries,
  filterMentionCandidates,
  filterModelItems,
  filterTicketCandidates,
  findTools,
  fingerprintWorkload,
  flowPickFields,
  flowRoleOf,
  foldUsageBefore,
  forgetResolvedModels,
  formatAssistantTranscriptHeading,
  formatBrainDiagnostics,
  formatBrainProvenance,
  formatBytes,
  formatChatDiagnostics,
  formatChatDiagnosticsReportJson,
  formatDispatchRefusals,
  formatEvermindLearnStep,
  formatEvermindMemoryBlock3 as formatEvermindMemoryBlock,
  formatModelScorecard,
  formatModelTurnLog,
  formatRunProgress,
  formatStaffingSummary,
  formatSubagentDiagnostics,
  gateAcceptedSince,
  gatewayCanChooseModel,
  gatewayModelIdentity,
  gatewayModelWindows,
  gatewayPlanIsPaid,
  gatewayPlanModels,
  gatherChatDiagnostics,
  getGlobalRunState,
  getLastResolvedModel,
  getMcpToolStatus,
  getRunDriver,
  getRunSnapshot,
  getRunTrace,
  groupModelItems,
  handleComposerInput,
  handleRouterCall,
  hasEditIntent,
  hasPromptApi,
  hasQueuedRunSteering,
  ideSystemPromptBase,
  inferenceModeForModelPick,
  injectedTurnIdsOf,
  installIndexedDbStepDurability,
  installRunDriver,
  installStepDurability,
  invalidateGatewayModelOptions,
  isActivityMessage,
  isBrainActionMutating,
  isChatMode,
  isCodeChangeTool,
  isCoderReask,
  isCommandLine,
  isComposerCommandMessage,
  isComposerReply,
  isConnectFailure,
  isConnectedAccountUnused,
  isConsolidationMarker2 as isConsolidationMarker,
  isDirectedToParticipant,
  isDispatchTool,
  isEffort,
  isEvermindModel,
  isFailedToolResult,
  isFallbackFailure,
  isForcedFinishStep,
  isInferenceMode,
  isInjectedTurnMetadata,
  isInvalidClientResult,
  isLive,
  isLocalWorkspaceTool,
  isMalformedToolCall,
  isManagerRole,
  isModelReply,
  isMutationTool,
  isPageEngineReply,
  isPageEngineRequest,
  isReadOnlyShellCall,
  isRepoPublishTool,
  isRouterTool,
  isRunning,
  isStepMessage,
  isStoppedBeforeStart,
  isStoppedTurn,
  isTicketRecordingTool,
  isTicketWriteTool,
  isTruncatedTurn,
  isUnscopedMutationTool,
  isUnsettledAnswer,
  isUsageSurface,
  isUserConfiguredModelRef,
  isWasmTrap,
  isWorkspaceParkedRun,
  isWriterChild,
  joinRestorableTurns,
  jsonClientResult,
  judgeClientFirstFor,
  lastConsolidationIndex,
  lastServedModel,
  leftChangeUnreviewed,
  leftChangeUnshipped,
  linkedTicketsToAdvance,
  linkedTicketsToComplete,
  loadAgentPoolVia,
  loadBrainPersonaAgentsVia,
  loadGatewayModelOptions,
  loadOnDeviceAnswerStore,
  localAgentIdOf,
  localAgentPersonaChoice,
  localFallbackTrace,
  localFirstApplies,
  localFirstWorkload,
  localPickerView,
  localRatingVerdict,
  localStorageConfirmationPersistence,
  localToolsIn,
  localTransport,
  mayBeComposerCommand,
  mcpActionsFrom,
  mentionRecipient,
  midRunNotice,
  modalityPersonaChoice,
  modelCategoryLabel,
  modelFailoverStep,
  modelFailoversInTrace,
  modelFallbackText,
  modelGroupOf,
  modelInUse,
  modelScorecard,
  modelToolNames,
  modelTurnLog,
  modelsUsedInTrace,
  narratedUnadvertisedInTrace,
  nextFallbackModel,
  normalizeAgentFlow,
  normalizeChatMode,
  noteRunStep,
  numericChatId,
  observationFromExecution,
  observeStat,
  observedTask,
  onBaseBranch,
  onDeviceJudgement,
  onDeviceMemoryHooks,
  onDeviceModelRefs,
  onDeviceTranscriptSummary,
  packForModel,
  pageClientFirst,
  pageEngineCompletion,
  pageEnginesFetch,
  pageEnginesReady,
  pageOnDeviceTasks,
  pageRuntimePin,
  parseAskUser,
  parseByoUnresolved,
  parseChatActivity,
  parseCompatibilityKey,
  parseComposerCommandRow,
  parseComposerInput,
  parseDirectedRecipients,
  parseFailoverSettings,
  parseGitShortStatus,
  parseHandOff,
  parseMessageAuthor,
  parseMessageProvenance,
  parsePmoFocus,
  parseResumeState,
  parseRoleGateRefusal,
  parseStepMessage,
  parseSubagentOrigin,
  payloadPriority,
  perMillionUsd,
  persistableReply,
  personaAgentOf,
  personaModalityOf,
  personaModel,
  personaOverlay,
  personaSystemPrompt,
  personalitySetpoints,
  pinAgentRole,
  pinRoleModel,
  placeholderAdvisory,
  placeholdersWritten,
  planAgentFlow,
  planExecution,
  planMessage,
  planQuantization,
  pmoFocusDomId,
  pmoFocusValue,
  poolAgentsFrom,
  prefetchConfirmOf,
  premiumCostLabel,
  prepareImageDataUrl,
  previewReviewDirective,
  probeHardware,
  probePageEngines,
  productForPlan,
  productModelName,
  progressDuration,
  projectMemoryHooks,
  promptApiAvailability,
  promptApiFactory,
  promptApiInputQuota,
  promptApiMeasure,
  promptStreamDeltas,
  providerFailureEvent,
  providerFailureTrace,
  publishHold,
  publishHoldFromPersonTurns,
  queueRunSteering2 as queueRunSteering,
  ratedTurnContext,
  ratedTurnTool,
  readAgentFlowRun,
  readChatRunHistory,
  readChatTicketLinks,
  readStoredExecutionSteps,
  readWithIdleWatchdog,
  reasoningForRun,
  recordPublishRefusal,
  recordSilentFailover,
  refuseAsAgent,
  repeatedFailureAdvisory,
  replyFromContent,
  replyRowOf,
  replyText,
  replyToComposerLine,
  requeueRunSteering2 as requeueRunSteering,
  resetApiVersionCache,
  resetBrainRunStore,
  resetOnDeviceStoresForTests,
  resolveBrainStream,
  resolveContextWindow,
  resolveFailoverPolicy,
  resolveFlowChild,
  resolveRecipient,
  resolveRunConfirm,
  resolveShowExecutionSteps,
  restoreTurn,
  resumeStateOf,
  retryOnConnectFailure,
  revealsModelId,
  reviewerExcludedModels,
  revisitAdvisory,
  routeRunRecords,
  routerToolSpecs,
  routingModeForSelection,
  routingQueryForTurn,
  runAbortSignal,
  startRun as runBrainLoop,
  runCommandLine,
  runOutcomesSince,
  runProgressVerdict,
  runSpawnAgent,
  sameModelReviewOf,
  savePendingPrompt,
  savedChatOf,
  scopeToConsolidation3 as scopeToConsolidation,
  selectPendingAskUser,
  serializeAskUser,
  serveEngineWorker,
  servePageEngines,
  servedByRef,
  servedModelLabel,
  servedModelsOf,
  serverChatIdOf,
  setAgentAllowed,
  setLastResolvedModel,
  setMcpToolStatus,
  setPendingRunTurn,
  setPendingWordsOwner,
  setRunServedBy,
  shippedToBaseBranch,
  shortenTarget,
  signedBrainFileUrl,
  slotKeyedRows,
  stableStringify,
  staffingSummaryInTrace,
  stallRecoveriesInTrace,
  stallUnrecoveredInTrace,
  stampRunChat,
  startComposerJob,
  startEngineRun,
  startRun,
  startsRun,
  steerMetadata,
  steerModelContent,
  steersByDefault,
  stepRow,
  stepSig,
  stopBeforeStart,
  stopRun,
  stoppedBeforeStartRow,
  stoppedTurnMetadata,
  storedComposerReply,
  streamChatCompletion,
  streamSummaryCompletion,
  stripAskUser,
  studioToolsIn,
  submitLocalTurnVerdict,
  subscribeRun,
  subscribeRunStore,
  subscribeToChatMessages,
  summarizeGateRuns,
  summarizeLocalFirstAttempt,
  summarizeRouteRuns,
  takePendingPrompt,
  textClientResult,
  ticketToolVocabulary,
  ticketsReviewedInPreview,
  tierAllowsSelection,
  tierModelItems,
  toPromptApiTurn,
  toolActivity,
  toolCallArgBytes,
  toolExposureInTrace,
  toolNamesMentionedIn,
  toolSchemaTokens2 as toolSchemaTokens,
  toolSpecsFor,
  traceWithPersistedSteps,
  transcriptSeedOf,
  transportRetryTrace,
  trimToolResult,
  truncateMiddle,
  turnAffectBlock,
  turnInterruption,
  turnOptimizationDirective,
  ucb1,
  unquotedText,
  unreviewedChangeNudge,
  usageRowsSince,
  useArmedNewChat,
  useBrainActions,
  useBrainChats,
  useBrainConfig,
  useBrainContext,
  useBrainConversation,
  useChatCreation,
  useChatTurns,
  useComposerCommandContributions,
  useComposerDraft,
  useComposerDraftStore,
  useDraftIsEmpty,
  useDraftSelector,
  useDraftText,
  useExecutionStepsPreference,
  useMcpExtensions,
  useOptionalBrainContext,
  useQueuedTurns,
  useRegisterBrainActions,
  useRegisterComposerCommands,
  useRunRefreshTick,
  useRunSnapshot,
  useToolConfirmationGate,
  utf8ByteLength,
  utilityUsageObserver,
  variance,
  viewerTier,
  viewerTierFromIdentity,
  watchRunStop,
  webStorageLocalSuccessStore,
  withAdvisory,
  withAgentFlowDirective,
  withClientResult,
  withDirectedMetadata,
  withInjectedMeta,
  withObservedModel,
  withProvenanceMetadata,
  withRating,
  withReadyPageModels,
  withRunUsage,
  withUsageSurface,
  withWorkspaceMap,
  workFiledNotStaffedVerdict,
  writeStoredExecutionSteps
};
//# sourceMappingURL=index.mjs.map