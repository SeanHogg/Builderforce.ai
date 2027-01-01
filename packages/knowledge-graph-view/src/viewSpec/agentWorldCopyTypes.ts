import type { InteriorCopy } from './interior/interiorCopy';

/**
 * The words the Agent World shell shows: every user-visible string, one key each. A host passes its translation
 * (the web's next-intl catalogs, VS Code's bundled `agentWorldShell` namespace); `AGENT_WORLD_COPY_EN` is the English.
 */
export interface AgentWorldCopy extends InteriorCopy {
    aria: string;
    openPanel: string;
    closePanel: string;
    close: string;
    tabNeedsYou: string;
    tabChats: string;
    tabAgents: string;
    tabSelected: string;
    tabReviews: string;
    tabChanges: string;
    tabEditor: string;
    placeRoom: string;
    placeTests: string;
    placePatterns: string;
    placeApi: string;
    placeDomains: string;
    placeFix: string;
    placeSimulate: string;
    search: string;
    more: string;
    modeGroup: string;
    modeLook: string;
    modeWalk: string;
    modeDesign: string;
    modeLookHint: string;
    modeWalkHint: string;
    modeDesignHint: string;
    projectMenu: string;
    live: string;
    commit: string;
    range: string;
    commitId: string;
    from: string;
    to: string;
    signTitle: string;
    files: string;
    rate: string;
    eta: string;
    now: string;
    loading: string;
    idle: string;
    empty: string;
    notHere: string;
    error: string;
    loadFailed: string;
    stale: string;
    refreshFailed: string;
    layoutPending: string;
    viewCrashed: string;
    ready: string;
    retry: string;
    run: string;
    reviewFolder: string;
    useServer: string;
    copyDiagnostics: string;
    backToWorld: string;
    stop: string;
    emptyNeedsYou: string;
    emptyChats: string;
    emptyAgents: string;
    emptySelected: string;
    emptyReviews: string;
    emptyChanges: string;
    emptyPlaces: string;
    emptyEditor: string;
    watch: string;
    notInView: string;
    approve: string;
    deny: string;
    answer: string;
    answerFailed: string;
    askInChat: string;
    plateLead: string;
    plateActiveChat: string;
    plateVsCodeChat: string;
    plateHostChat: string;
    plateHostAcp: string;
    plateHostWorkforce: string;
    plateYou: string;
    plateHere: string;
    /** A plate's action line while its agent is held by a Pause. */
    platePaused: string;
    askPillQuestion: string;
    askPillApproval: string;
    askVerbQuestion: string;
    askVerbApproval: string;
    askCompactLabel: string;
    signWebsite: string;
    signRunning: string;
    signStopped: string;
    signFiles: string;
    signAgentHere: string;
    signAgentsHere: string;
    signExpandRun: string;
    signExpand: string;
    signInPanel: string;
    siteLod: string;
    siteLodLevel: string;
    /** The LOD meter's spoken value; `{n}` is the level on show (0-3). */
    siteLodNow: string;
    focusChat: string;
    showChat: string;
    hideChat: string;
    backToAllChats: string;
    acceptStart: string;
    veilLoadingTitle: string;
    veilLoadingBody: string;
    veilEmptyTitle: string;
    veilEmptyBody: string;
    veilFailedTitle: string;
    veilFailedBody: string;
    veilDetails: string;
    needsYouCount: string;
    replayingCommit: string;
    backToLive: string;
    replaySource: string;
    compareCommits: string;
    brand: string;
    pinpoint: string;
    pinpointToast: string;
    views: string;
    /** The Views menu's first heading (mockup M:3501). */
    viewsHeading: string;
    /** Why a view is disabled before anything is reviewed. */
    viewsNeedReview: string;
    /** The breadcrumb away from the city; {name} is the view. */
    viewCrumb: string;
    /** The Data row (the schema as a blueprint) and its note. */
    viewDataNone: string;
    diagramsHeading: string;
    diagramAsk: string;
    /** The composer request "Ask an agent to draw one…" fills in: the diagram on show and its district. */
    diagramAskRequest: string;
    diagramAskAny: string;
    blueprintMore: string;
    /** The Views button while a diagram is on show; {name} is the diagram. */
    diagramCurrent: string;
    /** The diagram chip; {where} is the district, {name} the diagram. */
    diagramOnWhere: string;
    diagramFamilyUmlStructure: string;
    diagramFamilyUmlBehaviour: string;
    diagramFamilyUmlInteraction: string;
    diagramFamilyC4: string;
    diagramFamilyBpmn: string;
    diagramFamilyData: string;
    diagramFamilyArchitecture: string;
    diagramFamilyApi: string;
    diagramFamilyStrategy: string;
    /** The label of the header tools (Views, Search, More) when they sit in a host's page header. */
    headerTools: string;
    diagrams: string;
    projectHeading: string;
    sitesHeading: string;
    library: string;
    openLibrary: string;
    newProject: string;
    share: string;
    saved: string;
    stagesHeading: string;
    whatsWhere: string;
    whatsWhereLead: string;
    whatsWhereSearch: string;
    whatsWhereWas: string;
    whatsWhereNow: string;
    connectAgent: string;
    connectLead: string;
    timelineWaiting: string;
    timelineReview: string;
    pinpointTooLarge: string;
    connectBuilderforceTitle: string;
    connectBuilderforceTag: string;
    connectBuilderforceDetail: string;
    connectClaudeTitle: string;
    connectClaudeTag: string;
    connectClaudeDetail: string;
    connectMcpTitle: string;
    connectMcpTag: string;
    connectMcpDetail: string;
    connectExtensionsTitle: string;
    connectExtensionsTag: string;
    connectExtensionsDetail: string;
    connectWorkforcesTitle: string;
    connectWorkforcesTag: string;
    connectWorkforcesDetail: string;
    connect: string;
    board: string;
    designDoc: string;
    theme: string;
    review: string;
    reviewAll: string;
    flatMap: string;
    threeD: string;
    fit: string;
    colourBy: string;
    height: string;
    openOnGithub: string;
    backToCity: string;
    insideSite: string;
    diagramOn: string;
    copyMermaid: string;
    copiedMermaid: string;
    focusedOn: string;
    clearFocus: string;
    home: string;
    navGroup: string;
    navNorth: string;
    navOut: string;
    navIn: string;
    navTrack: string;
    /** The zoom track's spoken value; {n} is 0 (the flat map) to 100 (nearest). */
    navZoomLevel: string;
    /** The control column before the stage publishes its camera. */
    navPending: string;
    /** The HUD's questions, Colour and Height before a knowledge view can answer them (no project yet, or one still loading). */
    hudPending: string;
    navReset: string;
    navFlat: string;
    nav3d: string;
    navHelp: string;
    coachTitle: string;
    coachStep1Title: string;
    coachStep1: string;
    coachStep2Title: string;
    coachStep2: string;
    coachStep3Title: string;
    coachStep3: string;
    coachProgress: string;
    coachNext: string;
    coachDone: string;
    coachSkip: string;
    noWebgl: string;
    notWired: string;
    object: string;
    play: string;
    publish: string;
    address: string;
    openNewTab: string;
    openNewTabUnavailable: string;
    readings: string;
    furniture: string;
    /** The HQ's elevator: the storey with no level of its own, and the way back to every storey at once. */
    roomGround: string;
    roomWhole: string;
    /** Over an uploaded model's box while its file loads, and when it cannot be drawn. */
    modelLoading: string;
    modelFailed: string;
    fullScreen: string;
    exitFullScreen: string;
    device: string;
    deviceDesktop: string;
    deviceTablet: string;
    devicePhone: string;
    selectToEdit: string;
    problems: string;
    terminal: string;
    resize: string;
    addressStarting: string;
    addressStopped: string;
    addressSaved: string;
    notRunning: string;
    notRunningHint: string;
    startingVeil: string;
    selectChip: string;
    openInEditor: string;
    objectNote: string;
    back: string;
    subAgent: string;
    subObject: string;
    subEvents: string;
    eventsNote: string;
    editorFiles: string;
    fromGithub: string;
    srcHint: string;
    budget: string;
    budgetOf: string;
    budgetToday: string;
    budgetMonth: string;
    liveBehind: string;
    liveJumpBack: string;
    replaySpeed: string;
    /** Replaying a recorded time (`RecordedReplayBar.tsx`). */
    replayPeriod: string;
    replayToday: string;
    replayYesterday: string;
    replayWeek: string;
    replayDay: string;
    replayDate: string;
    replayTime: string;
    /** The recorded time's own row: the next event, try again. */
    replayActions: string;
    /** The timeline's play and speed. */
    playbackControls: string;
    replayNext: string;
    replayLoading: string;
    replayEmpty: string;
    replayFailed: string;
    replayRetry: string;
    replayPartial: string;
    replayDetailFrom: string;
    replayNoDetail: string;
    replayTotals: string;
    replayTotalRow: string;
    appPreview: string;
    appFiles: string;
    appMedia: string;
    appVersions: string;
    appAgent: string;
    appTrain: string;
    appState: string;
    hiddenInWorld: string;
    reviewerName: string;
    stageIdea: string;
    stageIdeaDesc: string;
    stageMake: string;
    stageMakeDesc: string;
    stageRun: string;
    stageRunDesc: string;
    stageMeasure: string;
    stageMeasureDesc: string;
    stageReach: string;
    stageReachDesc: string;
    /** The interaction grammar's action chips and badge verbs (`stage/interaction/affordances.ts`). */
    actEnter: string;
    actOpen: string;
    /** The object panel's title button: rename the open object. */
    renameTitle: string;
    saveTitle: string;
    actCode: string;
    actWho: string;
    actReview: string;
    actRun: string;
    actStop: string;
    actPublish: string;
    actChat: string;
    actAnswer: string;
    actFollow: string;
    actFollowing: string;
    /** An agent's Pause chip, and the label it reads while the agent is held. */
    actPause: string;
    actResume: string;
    actTurnLeft: string;
    actTurnRight: string;
    actRemove: string;
    /** What a person can do to an object on the field: the action bar's chips, and its Danger zone. */
    actLock: string;
    actUnlock: string;
    actHide: string;
    /** The same chip on an object that is hidden. */
    actShow: string;
    actDuplicate: string;
    actCopy: string;
    actDelete: string;
    dangerZone: string;
    /** A handle badge's accessible name; {name} is the object, {verb} its primary action. */
    handleLabel: string;
    /** The tooltip's line after the verb. */
    handleHint: string;
    /** The floating action bar's accessible name. */
    actionBar: string;
    /** A Design-mode drag grip's accessible name; {name} is the piece. */
    gripLabel: string;
    /** An object's resize grip; {name} is the object. */
    resizeLabel: string;
    /** The handle of one of its other sides; {name} is the object, {side} one of the seven below. */
    resizeSideLabel: string;
    sideTop: string;
    sideBottom: string;
    sideLeft: string;
    sideRight: string;
    sideTopLeft: string;
    sideTopRight: string;
    sideBottomLeft: string;
    /** The resize grip of an object that is put away: it opens it first. {name} is the object. */
    expandToResize: string;
    /** An object that waits for an answer; {name} is the object, {question} what is asked. */
    waitingLabel: string;
    /** An object's connect handle; {name} is the object. */
    connectLabel: string;
    /** The connect handle of one named way out of a step; {name} is the step, {outlet} the way out. */
    connectOutletLabel: string;
    /** Said while a connection waits for its other end; {name} is where it starts. */
    connectPick: string;
    /** Said while an object waits for its spot; {name} is the object. */
    placeHint: string;
    /** The hover tip's verb line on a piece Design mode can move (M:4549). */
    dragToMove: string;
}
