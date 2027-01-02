/**
 * `@builderforce/knowledge-graph-view` — the ONE knowledge-graph view (PRD 38 §4.6).
 * Source-only React, so Rovr can import it; pack-agnostic and host-agnostic.
 */

export { KnowledgeGraphView, type KnowledgeGraphViewProps } from './KnowledgeGraphView';
export {
    DEFAULT_KNOWLEDGE_GRAPH_LABELS, resolveLabels, fillTemplate, camelKind,
    type KnowledgeGraphLabels, type FindingKindLabels, type SurfaceLabels, type StringLabelKey,
} from './labels';
export { labelsFromCatalog } from './catalogLabels';
export * from './delta';
export * from './delta/history';
export { useCopyText, CopiedNote, CopyFallback, type CopyStatus } from './copyText';
export { setWorkerFactory } from './compute/sharedClient';
export { buildStations, changedRefs, type Station, type StationModel } from './surface/stations';
export { buildLines, type Line, type LinesModel } from './surface/lines';
export { makeOverlay, PRESETS, METRICS, CHANNELS, type Bindings, type OverlayModel } from './surface/overlays';
export { allQuestionsLabel, QUESTIONS, type QuestionId } from './surface/questions';
export { CAPABILITIES, missingCapabilities, type CapabilityId } from './surface/capabilities';
export type { CameraDef, PanelDef, SceneProps, PanelProps, SurfaceEnv } from './surface/registry';
export { LENSES, LENS_ORDER, lensesFor, lensApplies, lensFindings, type LensDef } from './lenses';
export { ReviewFailure, type ReviewFailureDetail } from './reviewFailure';
export { ABORT_GRACE_MS, STUCK_AFTER_MS } from './reviewTimings';
export { FIX_CHECK_IDS, HOST_CHECK_IDS, FixStepError, type FixCheckId, type FixCheckResult, type FixCheckUpdate, type FixCheckStatus, type FixPreview, type FixStepRequest, type AppliedFix, type RecordedRun, type RecordedValue } from './fixPorts';
export { findingDetail, findingRequest, findingBatchRequest, findingTitle } from './findingText';
export { edgeKindLabel, kindLabel, packLabel } from './names';
export { layout3d, planeOrder, type Layout3D, type LayoutOptions } from './scene/layout3d';
export { chromeGlyph, cameraGlyph } from './surface/ui/glyphs';
export { KG_TOKENS, cssVar, readThemeColors, useThemeColors, type ThemeTone, type ThemeColors } from './scene/themeColors';
export type {
    KnowledgeGraphSource, KnowledgeReviewEvent, KnowledgeScopeSummary, KnowledgeSearchHit, ReviewControl,
    ReviewEstimate, ReviewRequest, ReviewTarget, FactActions, LensId, KnowledgePanelRenderer,
    KnowledgePanelRenderProps, KnowledgeConfirm, KnowledgeBaseline, KnowledgeSnapshot, EvidenceSide,
    SourceLocation, FindingEvidence, ViewMode, PinpointResult, SyncStatus, SkippedFile, TryRequest, TryResponse, SymbolRecord,
    SourceRange, SourceText, EditorView, NotReviewedHere, ReplicaState, ReviewRunsPort, ReviewRunSummary, StoredReviewRun, ReviewKeep, ReviewScheduleRead,
    AgentRunSeverity, AgentRunSummary, AgentRunTurnKind, AgentRunTurn, AgentRunEvidence, AgentRunFinding, AgentRunFile,
    AgentRunReport, AgentRunsPort, KnowledgeGraphPatch, KnowledgeEdgeKey, LiveGraphDecorate, ComposeFn, RunTrace, RunTraceStep, RunTraces, RecordTracesResult, RecordTracesProblem, LastRecording,
} from './types';
export type { ViewSpec } from './types';
export { planViewSpec, type ViewSpecContext, type ViewSpecPlan, type ViewSpecReport } from './viewSpec/applyViewSpec';
export { focusFromViewSpec, StageVeil } from './viewSpec/AgentWorldSurface';
export { AgentWorldSurface, type HostedSurfaceProps } from './viewSpec/worldSurface';
export { AGENT_WORLD_COPY_EN } from './viewSpec/agentWorldCopy';
export { MenuItem, PopMenu } from './viewSpec/PopMenu';
export { WorldHeader } from './viewSpec/WorldHeader';
export { HeaderBrain, type WorldBrain, type WorldBrainNews } from './viewSpec/HeaderBrain';
export { HeaderCrumbs, type HeaderCrumb } from './viewSpec/WorldHeaderPlace';
export { HeaderFold, useHeaderFolded } from './viewSpec/headerFold';
export { nextAsk, type FocusTab } from './viewSpec/usePanelFront';
export { groupSystems, systemNameOf, systemsOf, wholeSystems, type SystemName, type WorldSystem, type WorldSystems } from './viewSpec/systems/worldSystems';
export type { WorldSession, WorldViewsPlace } from './viewSpec/useSessionDetails';
export type { WorldFullScreen } from './viewSpec/WorldNavRail';
export type { WorldSpot, WorldVisit } from './viewSpec/useWorldVisit';
export type { TownHue, TownId, WorldTown, WorldTownPlace } from './viewSpec/worldTowns';
export type { WorldPlaceView } from './viewSpec/places/worldPlaceView';
export type { AgentWorldRow, ObjectReadings, WorldRoom } from './viewSpec/agentWorldTypes';
export type { RecordedMoment, RecordedRange, RecordedReplay, RecordedTotal, ReplayRange } from './viewSpec/recordedReplay';
export type { GroundRect, GroundStroke, ObjectAction, WorldCamera, WorldConnecting, WorldEditing, WorldObjectEdge, WorldObjectPlacement, WorldPen, WorldPeople, WorldPerson, WorldPlacing, WorldSign } from './viewSpec/worldEditing';
export { FIELD_ORIGIN, FIELD_WEST, GROUND_PER_PX, SAME_PLACE, boardRectToGround, boardToGround, groundCentreToBoard, groundToBoard, groundToBoardLength, type BoardOrigin, type BoardPoint, type BoardRect } from './stage/world/field/boardGround';
export { areaHolds, autoHue, boardOriginIn, offGroundArea, clampResize, groundRectOfArea, groundRefusal, laySessions, mergedAreaPlan, nearestSpot, sessionAt, sessionObstacles, type GroundObstacle, type GroundRefusal, type HeldGround, type MergedAreaPlan, type SessionStand, type SessionToLay } from './stage/world/sessions/sessionGround';
export { fitBoard, type BoardCorner, type BoardFit } from './stage/world/sessions/boardFit';
export { sessionTone, standsOnGround, type SetAreaOutcome, type StandingSession, type WorldSessionEntry, type WorldSessions } from './viewSpec/sessions/worldSessions';
export { SessionDesk, isSessionGone, type SessionTask } from './viewSpec/sessions/sessionDesk';
export { isManaged, redoStep, startSessionMerge, storedArea, undoStep, type ManagedSessions } from './viewSpec/sessions/sessionActions';
export type { SessionStep } from './viewSpec/sessions/sessionDesk';
export { BUILD_MODES, type BuildCarry, type BuildMode, type BuildMovable, type BuildPiece, type BuildTool, type ChangeLayout, type DecorGround, type WorldBuild } from './viewSpec/build/worldBuild';
export { isFixedPiece, layoutRefusalText } from './stage/world/build/buildCheck';
export { canMerge } from './viewSpec/sessions/sessionMoves';
export type { SessionManagement, SessionOutcome } from './viewSpec/sessions/sessionManagement';
export { HQ_YARD, groundMeets, groundOnShow } from './stage/world/field/groundOnShow';
export { looksPastSession } from './stage/world/field/overview';
export { boundsOf } from './stage/world/field/placedSlots';
export { CANVAS_DOCK_IDS, REVIEW_SITE_LANDMARKS, SURFACE_LANDMARKS, TASK_BOARD_LANDMARK, TOUR_LANDMARK, landmarkOfSurface, type CanvasDockKey } from './viewSpec/placeLandmarks';
export type { AgentWorldLandmark } from './viewSpec/agentWorldTypes';
export { IN_PAGE_HEADER, WORLD_CAPABILITIES, absenceText, heldHostProps, isNotOffered, notOffered, worldAbsences, worldHostProps, type HostRoom, type NotOffered, type WorldAbsence, type WorldCapabilities, type WorldHostContract } from './viewSpec/worldHostContract';
export { WorldNoticeRow, type WorldNotice, type WorldNoticeAction } from './viewSpec/worldNotices';
export { groundPlaceAbsence, hostedWorldContract, placesOfBoth, type BoardBox, type BoardState, type BoardWorld, type FolderOffice, type FolderOfficeChoice, type HostOffice, type HostWorldPorts, type NamedAgent, type WorldAgentsRequest, type WorldGround } from './viewSpec/hostedBoard';
export { useAnsweredPlace, type AnsweredPlace } from './viewSpec/useAnsweredPlace';
// What the World's own room needs of the designer's words: light, so a host does not load the whole designer (`./room-designer`) for them.
export { refusalText } from './roomDesigner/roomWords';
export { judgeModelFile } from './roomDesigner/openModelFile';
export { roomDesignerLabelsFrom } from './roomDesigner/roomDesignerLabels';
export type { RoomDesignerLabels, RoomSurroundings } from './roomDesigner/roomDesignerTypes';
export type { InteriorReading, InteriorSource } from './viewSpec/interior/interiorSource';
export { useRoomView, type RoomView } from './roomDesigner/roomView';
export { WorldProjectSitesContext, type WorldProjectSites, type WorldProjectSitesSink } from './viewSpec/worldProjectSites';
export type { AgentWorldCopy, AgentWorldSurfaceProps, AgentWorldTab, PlaceTab, ReplaySelection, SiteSignState, WorldStage, ObjectViewModel, ConnectHost, WorldBudget, LibraryAction, WorldHeaderHost } from './viewSpec/AgentWorldSurface';
export type { WorkingChange, WorkingChangeHunk, WorkingChangeRow, WorkingChangeSet, WorkingChangesPort, WorkingChangeStatus } from './surface/changes/types';
export { applyGraphPatch } from './graphPatch';
export { isNotReviewedHere } from './types';
export type { LoadTrace, LoadTraceEntry, LoadTraceInFlight } from './loadTraceTypes';
