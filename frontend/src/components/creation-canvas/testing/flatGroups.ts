/**
 * TEST-ONLY: maps a test's FLAT partial (`{ prompt, setPrompt }`) onto the GROUPS the providers publish. A test names only the fields
 * it fixes; the production code names each field once, inside its group, and this is the one place the flat names are filed under a
 * group — so a test's own setup lines stay as they were and the helpers do the filing.
 */

export const BOARD_GROUPS = {
  graph: ['nodes', 'setNodes', 'onNodesChange', 'setNodesOnScreen', 'edges', 'setEdges', 'onEdgesChange', 'setEdgesOnScreen'],
  selection: ['selectedId', 'setSelectedId', 'selectedIds', 'setSelectedIds', 'selectedNode'],
  noticeText: ['notice'],
  noticeWriters: ['setNotice', 'noteSaveState'],
  flow: ['worldCameraRef', 'flowWrapRef', 'layoutViewportRef', 'placeAppendedRef'],
} as const;

export const BOARD_STATE_GROUPS = {
  refs: ['shellRef', 'hydratedRef', 'revisionRef', 'commitRevision', 'revealObjectRef', 'composerDockRef', 'topChromeSpaceRef', 'inFlightRequestRef', 'inFlightUseCaseIdRef', 'turnScopeRef', 'turnToolCallsRef', 'lastSavedGraphRef', 'sessionOpenCorrelationRef', 'currentGraphRef', 'saveInFlightRef', 'activePresenceInitializedRef', 'activeMemberIdsRef', 'viewportRef', 'cursorRef', 'liveSocketRef', 'pendingViewportRef', 'pendingFocusRef', 'initialPromptSubmittedRef', 'modelComparisonStartedRef', 'autoApplyRef'],
  revision: ['revision'],
  surface: ['comparisonModelIds', 'setSurfaceState', 'surfaceTarget', 'surfaceOrigin', 'surface', 'exitSurface', 'surfaceDef', 'setSurface', 'promptPlacement', 'setPromptPlacement', 'barCollapsed', 'setBarCollapsed', 'phase', 'setPhase', 'phaseReadiness', 'settleLoadedPhase'],
  menus: ['shareOpen', 'setShareOpen', 'closeShareSheet', 'moreOpen', 'setMoreOpen', 'closeMoreMenu', 'toggleMoreMenu', 'actionsOpen', 'closeActionsSheet', 'toggleActionsSheet', 'closeActionMenus'],
  templates: ['templateOpen', 'setTemplateOpen', 'templateBrowser', 'serverTemplates', 'setServerTemplates', 'framePresets', 'setFramePresets', 'inviteDraft'],
  panels: ['openObjectPicker', 'setNodePanel', 'openNodeInspector', 'openNodePanel', 'setObjectPicker', 'openInsertPicker', 'nodePanel', 'anchorFrom', 'objectPicker', 'objectPickerOpen', 'inspectorFocus', 'setInspectorFocus'],
  focus: ['frameFocus', 'setFrameFocus', 'trainingFocus', 'setTrainingFocus', 'gameShipFocus', 'setGameShipFocus', 'publishFocus', 'setPublishFocus', 'releaseFocus', 'setReleaseFocus', 'talktrackOpen', 'setTalktrackOpen', 'stopTalktrack', 'setStopTalktrack'],
  live: ['liveSession', 'presentMode', 'presentModeRef', 'setPresentMode', 'followingUserId', 'setFollowingUserId', 'liveRoom'],
  drawing: ['drawing', 'setDrawing', 'drawingMode', 'canvasGesture', 'setCanvasGesture', 'connecting', 'setConnecting', 'street', 'setStreet', 'connectionKind', 'setConnectionKind', 'connectionStyle', 'setConnectionStyleState'],
  view: ['cameraStored', 'setCameraStored', 'showHidden', 'setShowHidden', 'phoneViewport', 'runnableApp', 'title', 'setTitle', 'scopeMode', 'setScopeMode', 'evermindLiveByNodeId', 'setEvermindLiveByNodeId'],
  branching: ['branchParentId', 'setBranchParentId', 'mergeReview', 'setMergeReview', 'creatingBuild', 'setCreatingBuild'],
  i18n: ['fmt', 'locale', 't', 'canvasText', 'canvasTextRef', 'canvasNotices', 'templateText', 'tMiro', 'tSocial', 'tStep', 'tPoll', 'importLabel', 'errorText', 'router', 'toast'],
  turn: ['guestLimit', 'setGuestLimit', 'describeTurnError', 'modelRefusal', 'setModelRefusal', 'modeGate', 'canvasComposerId', 'canvasRun', 'thinking', 'brainRunStartedAt', 'brainTrace', 'activeAgentIds', 'setActiveAgentIds'],
  model: ['modelSelection', 'setModelSelection', 'canvasModelOptions', 'modelIdentity'],
  prompt: ['prompt', 'setPrompt', 'twilioPromptSelected', 'setTwilioPromptSelected'],
} as const;

export const SESSION_GROUPS = {
  panels: ['historyOpen', 'setHistoryOpen', 'history', 'setHistory', 'localCheckpoints', 'setLocalCheckpoints', 'checkpointName', 'setCheckpointName', 'conversationOpen', 'setConversationOpen'],
  metrics: ['outcomeMetricsOpen', 'setOutcomeMetricsOpen', 'outcomeMetrics', 'setOutcomeMetrics', 'outcomeMetricsLoading', 'setOutcomeMetricsLoading', 'outcomeMetricsError', 'setOutcomeMetricsError'],
  dock: ['dockPanel', 'setDockPanel', 'outlineHighlightIds', 'setOutlineHighlightIds', 'toggleDockPanel', 'closeDockPanel', 'openCardId', 'setOpenCardId', 'clearOpenPanel', 'brainDock', 'setBrainDock'],
  timeline: ['timeline', 'setTimeline', 'setTimelineOnScreen', 'presentStep', 'setPresentStep'],
  display: ['fullscreen', 'setFullscreen', 'nativeFullscreenRef'],
  proposals: ['proposedChanges', 'setProposedChanges', 'acceptedProposalIds', 'setAcceptedProposalIds', 'autoApply', 'setAutoApply', 'autoApplyPending', 'setAutoApplyPending', 'sessionMode', 'setSessionMode_', 'pendingBrainActions', 'setPendingBrainActions'],
  objects: ['persistedObjectIds', 'setPersistedObjectIds', 'datasetRowLimit', 'setDatasetRowLimit', 'isComposingPrompt'],
} as const;

export const RUNTIME_GROUPS = {
  room: ['loadingSession', 'realtimeState', 'sharedRoom', 'inRoom', 'persistSnapshot', 'presenceLive', 'livePresence', 'members', 'joinedCollaborator', 'allMembers', 'setAllMembers', 'pendingInvitations', 'setPendingInvitations', 'currentUserId', 'sendPresence', 'awaitingServer'],
  presence: ['liveMembers', 'presenceSelfId'],
  sync: ['currentSnapshot', 'boardLoaded', 'serverRoleResolved', 'nodesRef', 'framedBoardRef', 'edgesRef', 'stage', 'appendTimeline', 'updateNodeData', 'moveDealFromNode', 'updateWebsiteViewport', 'lockBlocked', 'heldByOthers', 'cardsEditable', 'surfaceNode', 'assistantGate'],
  lensScope: ['lensState', 'lensDef', 'scopedNodes', 'scopedNodeIds', 'effectiveSelectedIds', 'resolvedScopeMode', 'scopeLabel', 'showApp', 'openApp', 'sessionApp', 'roomSessionApp', 'entryApp', 'evermindProjectId'],
  composer: ['canvasComposer', 'canvasConversation', 'canvasModelSurface', 'failoverPolicy', 'failoverControl', 'pickFallbackModel', 'windowSources', 'runShapingControls', 'memoryEnabled', 'memoryLoading', 'setMemoryMode', 'setAutoApplyMode', 'setSessionMode', 'updateBrainDock', 'toggleFullscreen'],
  tour: ['localizedTourDefaults', 'sectionTour', 'prepareTourStep'],
} as const;

export const CHAT_GROUPS = {
  placement: ['brainDockDrawn', 'effectivePromptPlacement', 'promptInBrainPanel', 'promptControlProps', 'promptMoves'],
  agentDeclaration: ['agentDeclaration'],
  composer: ['composer'],
  conversation: ['conversation'],
} as const;

type UnionToIntersection<U> = (U extends unknown ? (value: U) => void : never) extends (value: infer I) => void ? I : never;

/** The FLAT, partial shape a test writes for a grouped value `T`: every field of every group, none required. */
export type Flat<T extends object> = Partial<UnionToIntersection<T[keyof T]>>;

/** Files a flat partial under its groups: EVERY group of `spec` is present (an empty one when the test named none of its fields). */
export function groupFlat<S extends Record<string, readonly string[]>>(spec: S, flat: object): { [K in keyof S]: Record<string, unknown> } {
  const record = flat as Record<string, unknown>;
  return Object.fromEntries(Object.entries(spec).map(([group, keys]) => [group, Object.fromEntries(keys.filter((key) => key in record).map((key) => [key, record[key]]))])) as { [K in keyof S]: Record<string, unknown> };
}
