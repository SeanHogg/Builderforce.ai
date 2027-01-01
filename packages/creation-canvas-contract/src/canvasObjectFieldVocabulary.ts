/**
 * The hand-authored fields of every object kind that is NOT spec-driven — the ONE owner of this data (WC-G022).
 *
 * The browser's object registry builds its mutable-field map from `HAND_KIND_FIELDS` and the API's canvas tools read the same
 * lists through `CANVAS_FIELD_VOCABULARY`, so the two accept and refuse the same fields by construction. Spec-driven kinds
 * (founder, academic, hiring, …, and the data-architecture kinds) derive theirs from their one frontend spec declaration
 * (`derived` / `restricted` flags decide what a model may write), so they are not listed here: the server stores a bounded
 * copy of the fields it is given for them.
 *
 * The `satisfies` at the bottom is the exhaustiveness check: a kind added to the contract that is in neither this table nor a
 * spec-driven family fails to compile here rather than rendering as an empty card.
 */
import type { CreationObjectKind, FounderObjectKind, HiringObjectKind, LegalObjectKind, SharedObjectKind } from './objectKinds.js';
import type { AcademicObjectKind } from './academic.js';
import type { CareerObjectKind } from './career.js';
import type { DataScienceObjectKind } from './dataScience.js';
import type { MarketingObjectKind } from './marketing.js';
import type { OperationsObjectKind } from './operations.js';
import type { PeopleObjectKind } from './people.js';
import type { SellMotionObjectKind } from './sellMotion.js';
import { BRAND_BINDING_FIELD, isBrandBoundKind } from './marketing.js';
import { CREATION_OBJECT_KINDS } from './objectKinds.js';
import { specKindContentFields, specKindMutableFields } from './canvasSpecVocabulary/index.js';

/** A kind's accepted authoring fields (`mutable`) and the subset that carries the actual work (`content`, for the empty-shell check). */
export interface CanvasKindFieldVocabulary {
  readonly mutable: readonly string[];
  readonly content: readonly string[];
}

/** The vocabulary by kind. A kind absent from it is not known to the server: the caller falls back to storing the fields it was given. */
export type CanvasFieldVocabulary = Readonly<Record<string, CanvasKindFieldVocabulary | undefined>>;

/** Identity fields present on every kind (`altText` is common because a text alternative is a property of the rendered artifact, WCAG 1.1.1). */
export const CANVAS_COMMON_FIELDS = ['title', 'subtitle', 'status', 'deliverables', 'altText'] as const;

/** Identity and bookkeeping — present on an empty object, so authoring one of these is not evidence that anything was written. */
export const CANVAS_NON_SUBSTANTIVE_FIELDS: ReadonlySet<string> = new Set<string>([
  ...CANVAS_COMMON_FIELDS, 'sources', 'fetchedAt', 'sourceDatasetId',
  // A practice set whose only authored field is its MODE is still an empty shell — the questions are the work.
  'practiceMode',
]);

export const HAND_KIND_FIELDS = {
  // NOT `steps`: a free-form step list on a card with no editor is an instruction with no surface. Brain authors `flowStep` objects.
  workflow: ['content', 'approvalMode', 'runTarget'],
  flowStep: ['content', 'stepKind', 'stepConfig', 'stepInputs', 'stepOutputs'],
  // `abTestKey`/`variantKey` are the SPLIT half of the `experiment` binding: the page names which arm of the test it IS.
  website: ['content', 'websiteHeadline', 'websiteBody', 'websiteCta', 'websiteAccent', 'websiteTheme', 'activeWebsitePageId', 'viewport', 'pages', 'subdomain', 'url', 'siteUrl', 'pathUrl', 'abTestKey', 'variantKey'],
  // `ideProjectId` is a legacy persistence name retained until that data contract is migrated.
  build: ['content', 'modality', 'template', 'ideProjectId', 'storageProjectId', 'storageProjectPublicId', 'containerProjectId', 'fileCount', 'previewUrl', 'subdomain', 'url', 'siteUrl', 'pathUrl'],
  chat: ['content', 'aiResponse', 'messages', 'trace'],
  // Governance state Brain MAY author (classifications, dataContract, lineage, dataUse) and the reproducibility pair (basis, datasetVersion).
  dataset: ['content', 'columns', 'rows', 'sampleRows', 'rowCount', 'profile', 'summary', 'fileName', 'mimeType', 'classifications', 'dataContract', 'violations', 'fetchedAt', 'lineage', 'producedAt', 'sourceUri', 'fixtureCases', 'dataUse', 'basis', 'datasetVersion'],
  table: ['content', 'columns', 'rows', 'rowCount', 'sampleRows', 'highlightRules', 'summary', 'sourceDatasetId', 'sources', 'classifications', 'lineage', 'producedAt', 'fetchedAt', 'basis'],
  spreadsheet: ['content', 'columns', 'rows', 'formulas', 'rowCount', 'highlightRules', 'summary'],
  // `widgets` is the dashboard's own model; `kpis` / `chartLabels` / `chartValues` are the flat wire format folded into widgets on read.
  // `lineage`/`producedAt`/`basis`/`intervals`/`sampleSize` travel with a derived artifact so it can be recomputed, go stale, and show its uncertainty.
  chart: ['content', 'chartType', 'chartTitle', 'xAxisLabel', 'yAxisLabel', 'chartLabels', 'chartValues', 'kpis', 'widgets', 'sources', 'summary', 'sourceDatasetId', 'lineage', 'producedAt', 'metricId', 'basis', 'intervals', 'sampleSize'],
  map: ['content', 'mapPoints', 'mapTitle', 'mapValueLabel', 'mapRegion', 'mapRegionName', 'mapOutline', 'mapAttribution', 'sources', 'summary', 'sourceDatasetId', 'lineage', 'producedAt'],
  kpi: ['content', 'value', 'target', 'unit', 'trend', 'sources', 'summary', 'sourceDatasetId', 'lineage', 'producedAt', 'metricId', 'basis', 'ciLow', 'ciHigh', 'sampleSize'],
  dashboard: ['content', 'kpis', 'chartLabels', 'chartValues', 'widgets', 'sources', 'fetchedAt', 'dateRange', 'chartTitle', 'xAxisLabel', 'yAxisLabel', 'summary', 'sourceDatasetId', 'lineage', 'producedAt', 'basis'],
  report: ['content', 'markdown', 'chartLabels', 'chartValues', 'widgets', 'sources', 'lineage', 'producedAt'],
  // An evaluation evaluates a SYSTEM, not one answer: golden set, judge identity, slices, baseline + gate, cost and latency.
  evaluation: ['content', 'criteria', 'verdict', 'gaps', 'recommendations', 'sources', 'testResults', 'passRate', 'runCount', 'lastRunAt', 'goldenDatasetId', 'judgeModel', 'judgeVersion', 'slices', 'baselineEvaluationId', 'baselinePassRate', 'gate', 'costPerCase', 'latencyMs', 'subjectObjectId'],
  projectComparison: ['content', 'projects', 'sources', 'fetchedAt', 'recommendations'],
  roadmap: ['content', 'items', 'milestones', 'sources'],
  note: ['content', 'markdown'],
  prototype: ['content', 'websiteHeadline', 'websiteBody', 'websiteCta', 'websiteAccent', 'websiteTheme', 'activeWebsitePageId', 'viewport', 'pages', 'abTestKey', 'variantKey'],
  code: ['content', 'code', 'language', 'path'],
  browser: ['content', 'url', 'viewport', 'pageTitle'],
  repository: ['content', 'url', 'branch'],
  pullRequest: ['content', 'url', 'number', 'branch', 'baseBranch', 'author', 'mergedAt'],
  ciRun: ['content', 'url', 'branch', 'commitSha', 'conclusion', 'startedAt', 'finishedAt'],
  deployment: ['content', 'environmentName', 'version', 'url', 'deployedAt', 'deployedBy'],
  productionIncident: ['content', 'severity', 'startedAt', 'resolvedAt', 'owner', 'postmortemUrl'],
  deliveryRollup: [
    'content', 'scopeKind', 'scopeId', 'totalTasks', 'completedCount', 'openCount',
    'avgCycleTimeHours', 'throughputPerWeek', 'agentLlmCostUsd',
    'deploymentFrequencyPerDay', 'leadTimeHours', 'changeFailureRatePct', 'mttrHours',
    'avgOkrProgress', 'fetchedAt',
  ],
  environment: ['content', 'environmentUrl', 'environmentKind', 'branch'],
  selection: ['content', 'code', 'language', 'path', 'range'],
  // `auditFindings` lands on `diagnostics` because that is what a diagnostic IS here — scored findings plus next steps.
  diagnostics: ['content', 'diagnostics', 'findings', 'checks', 'items', 'severity', 'result', 'results', 'summary', 'verdict', 'nextSteps', 'recommendations', 'actions', 'remediation', 'path', 'qualityScore', 'qualityLabel', 'qualityHeadline', 'diagnosticCount', 'gapCount', 'auditFindings', 'auditScore', 'auditPassed', 'auditTarget'],
  terminal: ['content', 'exitCode'],
  service: ['content', 'url', 'port', 'viewport', 'pageTitle'],
  course: ['content', 'course', 'exportStandards'],
  // `attempts` is absent on purpose: it is the learner's record, and a model that could write it could report mastery nobody demonstrated.
  practice: ['content', 'practiceMode', 'questions', 'sourceObjectId', 'summary'],
  guidedTour: ['content', 'tour'],
  project: ['content', 'projectLens', 'sources', 'qualityScore', 'qualityLabel', 'qualityHeadline', 'diagnosticCount', 'gapCount', 'diagnostics', 'recommendations', 'qualityUpdatedAt'],
  salesPipeline: ['content', 'ownerUserId', 'stages', 'pipelineCounts', 'recommendations', 'sources'],
  salesContact: ['content', 'ownerUserId', 'contactId', 'email', 'company', 'market', 'stage', 'lastTouchAt'],
  salesCampaign: ['content', 'ownerUserId', 'campaignId', 'market', 'subject', 'sent', 'replies', 'scheduledAt'],
  targetMarket: ['content', 'ownerUserId', 'market', 'segments', 'channels', 'recommendations', 'sources'],
  salesGoal: ['content', 'ownerUserId', 'outreachTarget', 'contactsTarget', 'meetingsTarget', 'revenueGoalCents', 'referralLink', 'salesLink', 'progress', 'recommendations'],
  salesMeeting: ['content', 'ownerUserId', 'contactId', 'scheduledAt', 'durationMinutes', 'attendees', 'meetingUrl'],
  inbox: ['content', 'connectionId', 'accountEmail', 'provider', 'filter', 'messages', 'unreadCount', 'fetchedAt', 'summary'],
  email: ['content', 'messageId', 'connectionId', 'accountEmail', 'from', 'fromName', 'to', 'subject', 'receivedAt', 'bodyText', 'unread', 'hasAttachments', 'webUrl', 'summary'],
  // `audienceId`/`audienceName` are the BINDING and the only audience fields here on purpose: size, suppression count and lawful basis
  // are read off the `audience` card at render time, so no patch can assert that nobody unsubscribed.
  emailCampaign: ['content', 'campaignId', 'audienceId', 'audienceName', 'templateId', 'subject', 'offer', 'bodyHtml', 'transport', 'senderIdentityId', 'mailboxConnectionId', 'connectorConnectionId', 'fromName', 'recipients', 'sent', 'failed', 'opened', 'clicked', 'blockers'],
  emailTemplate: ['content', 'templateId', 'subject', 'bodyHtml', 'mergeFields', 'assetId', 'logoUrl'],
  socialFeed: ['content', 'filter', 'posts', 'accounts', 'networks', 'engagement', 'topPost', 'postCount', 'fetchedAt', 'summary'],
  socialPost: ['content', 'postId', 'connectionId', 'network', 'accountName', 'authorName', 'text', 'permalink', 'publishedAt', 'metrics', 'mediaUrls', 'thumbnailUrl', 'summary'],
  socialCampaign: ['content', 'campaignId', 'body', 'linkUrl', 'mediaUrls', 'variants', 'targets', 'posts', 'scheduledAt', 'publishedCount', 'failedCount', 'blockers'],
  // `startDate`/`dueDate`/`storyPoints`/`sprintId` mirror `tasksApi.update`'s scheduling triple plus sprint assignment.
  task: ['content', 'role', 'assignee', 'agentName', 'agentRef', 'priority', 'acceptanceCriteria', 'taskKey', 'prdTitle', 'prdStatus', 'prdSummary', 'prdCount', 'startDate', 'dueDate', 'storyPoints', 'sprintId', 'investorMilestone'],
  prd: ['content', 'markdown', 'requirements', 'userStories'],
  release: ['content', 'items', 'milestones', 'releaseDate'],
  mockup: ['content', 'items', 'viewport', 'sources', 'deliveryProjectRef', 'deliveryProjectName', 'mockupAgentRef', 'mockupAgentName'],
  mockupSet: ['content', 'items', 'sources'],
  featureSummary: ['content', 'items', 'sources'],
  pitch: ['content', 'competitionId', 'beats', 'sources', 'summary'],
  pitchScorecard: ['content', 'competitionId', 'criteria', 'recommendations', 'sources', 'summary'],
  pitchQa: ['content', 'competitionId', 'questions', 'sources', 'summary'],
  pitchApplication: ['content', 'competitionId', 'answers', 'eligibility', 'category', 'sources', 'summary'],
  staff: ['content', 'role', 'focus', 'accent'],
  team: ['content', 'participants', 'summary'],
  // `loadedCost` (salary plus employer costs) and `startAt` are the SAME facts `headcountPlan` rolls up, held once on the role.
  role: ['content', 'role', 'responsibilities', 'currency', 'salary', 'loadedCost', 'startAt', 'level', 'team', 'headcountStatus'],
  standup: ['content', 'participants', 'summary'],
  agent: ['content', 'model', 'personality', 'instructions', 'tools', 'autonomy', 'testPrompt', 'testExpected', 'testResponse', 'testStatus', 'testHistory'],
  voice: ['content', 'transcript', 'voiceId', 'audioUrl'],
  // `serverRenderJobId` / `youtubeUploadId` keep a render or upload alive past the tab that started it; `captionsUrl` records WCAG 1.2.2
  // captions; `talktrack` holds a recording's timing and `transcript` the same narration as prose.
  video: ['content', 'prompt', 'videoUrl', 'duration', 'modelSlug', 'maxFrames', 'frameCount', 'videoWidth', 'videoHeight', 'generatedFrames', 'mediaKind', 'capabilityId', 'videoTimeline', 'videoSources', 'selectedVideoClipId', 'renderedVideoUrl', 'renderedVideoStorageKey', 'renderedVideoMimeType', 'youtubeVideoId', 'youtubeUrl', 'youtubePrivacyStatus', 'serverRenderJobId', 'youtubeUploadId', 'captionsUrl', 'talktrack', 'transcript'],
  // `imageEdit` is the non-destructive edit stack the image editor renders over `outputUrl`.
  image: ['content', 'prompt', 'mediaKind', 'capabilityId', 'provider', 'templateId', 'outputFormat', 'outputUrl', 'thumbnailUrl', 'imageEdit', 'imageWidth', 'imageHeight', 'outputFileName', 'outputMimeType', 'mcpServer', 'mcpTool', 'mcpArguments'],
  // The frame strip (`data.animation`) is deliberately NOT here: each frame is a PNG data URL and a patch truncates strings at 40k.
  animation: ['content', 'prompt', 'mediaKind', 'capabilityId', 'provider', 'templateId', 'outputFormat', 'outputUrl', 'thumbnailUrl', 'duration', 'mcpServer', 'mcpTool', 'mcpArguments'],
  podcast: ['content', 'prompt', 'mediaKind', 'capabilityId', 'provider', 'templateId', 'outputFormat', 'outputUrl', 'duration', 'transcript', 'podcastTimeline', 'podcastSources', 'podcastEpisode', 'podcastShow', 'mcpServer', 'mcpTool', 'mcpArguments'],
  comic: ['content', 'prompt', 'mediaKind', 'capabilityId', 'provider', 'templateId', 'outputFormat', 'outputUrl', 'thumbnailUrl', 'pages', 'comicPages', 'comicWidth', 'comicHeight', 'mcpServer', 'mcpTool', 'mcpArguments'],
  game: ['content', 'prompt', 'gamePlatform', 'mediaKind', 'capabilityId', 'provider', 'templateId', 'outputFormat', 'outputUrl', 'thumbnailUrl', 'mcpServer', 'mcpTool', 'mcpArguments'],
  cad: ['content', 'prompt', 'mediaKind', 'capabilityId', 'provider', 'templateId', 'outputFormat', 'outputUrl', 'thumbnailUrl', 'cadState', 'units', 'mcpServer', 'mcpTool', 'mcpArguments'],
  model3d: ['content', 'prompt', 'mediaKind', 'capabilityId', 'provider', 'templateId', 'outputFormat', 'outputUrl', 'thumbnailUrl', 'modelState', 'units', 'mcpServer', 'mcpTool', 'mcpArguments'],
  // `world` is the whole authored state, same as `website`/`document`.
  world: ['content', 'world'],
  // A preset by name, or the whole design; and when it was last chosen as the room.
  room: ['content', 'roomLayout', 'roomDesign', 'activatedAt'],
  // AI generation, not authoring: the whole `CanvasSceneSpec` lives under the one `scene` field.
  scene: ['content', 'scene'],
  // `tailoredFor` names the `job` this variant was cut for by that card's title — a REFERENCE, empty on the master résumé.
  resume: ['content', 'markdown', 'resumeDocument', 'tailoredFor', 'prompt', 'mediaKind', 'capabilityId', 'provider', 'templateId', 'outputFormat', 'outputUrl', 'thumbnailUrl', 'resumeId', 'fileName', 'mimeType', 'fileSize', 'mcpServer', 'mcpTool', 'mcpArguments'],
  template: ['content', 'prompt', 'mediaKind', 'capabilityId', 'provider', 'templateId', 'templateCategory', 'outputFormat', 'thumbnailUrl', 'mcpServer', 'mcpTool', 'mcpArguments'],
  document: ['content', 'markdown', 'sources'],
  slides: ['content', 'markdown', 'items', 'sources'],
  diagram: ['content', 'markdown', 'diagram', 'diagramXml', 'diagramFormat', 'sources', 'sourceImageIds', 'fileName', 'mimeType'],
  knowledge: ['content', 'markdown', 'sources'],
  file: ['content', 'fileName', 'mimeType', 'url', 'fileSize', 'summary'],
  url: ['content', 'url', 'sources', 'viewport', 'pageTitle'],
  // `presentationOrder` is authorable so a model can number a walkthrough's frames.
  frame: ['content', 'framePurpose', 'frameColor', 'frameBorder', 'presentationOrder', 'approvalMode', 'runTarget'],
  // `stickyShape` records what the object was on the board it was imported from.
  sticky: ['content', 'stickyColor', 'stickyShape'],
  drawing: ['content', 'points', 'drawingWidth', 'drawingHeight', 'stroke', 'strokeWidth'],
  comment: ['content', 'resolved', 'mentions'],
  // Liveness is `durationMs` + `startedAt` + `baseElapsedMs`, all authorable so a model can set the box AND start it.
  timer: ['content', 'durationMs', 'startedAt', 'baseElapsedMs'],
  stopwatch: ['content', 'startedAt', 'baseElapsedMs'],
  transclusion: ['content', 'documentId'],
  component: ['content', 'componentId'],
  mcp: ['content', 'toolName', 'operation', 'arguments'],
  evermind: ['content', 'model', 'instructions', 'teacherModel', 'inferenceEnabled', 'evermindVersion', 'evermindSeeded', 'contributions', 'pendingContributions', 'recentLearnings', 'trainingLoss', 'learningMode', 'lastLearnedAt', 'quarantinedAt', 'quarantineReason', 'evalPoint', 'stages', 'sources'],
  // `gateVerdict`, `passRate` and `lastRunAt` are absent from the QA objects on purpose: a model that could write its own gate verdict
  // could report a release as green that nothing ran. They are written by `planGateVerdict` from the runs on the board.
  testPlan: ['content', 'targetUrl', 'routes', 'exitCriteria', 'summary', 'sources', 'planSlug'],
  // `spec` IS authorable, but every canvas path that changes `steps` re-lowers it through `relowerCase`.
  testCase: ['content', 'targetUrl', 'route', 'steps', 'spec', 'priority', 'intent', 'caseId', 'summary', 'sources'],
  testRun: ['content', 'targetUrl', 'results', 'browser', 'commitSha', 'startedAt', 'finishedAt', 'summary', 'explorationId', 'planObjectId'],
  defect: ['content', 'severity', 'defectType', 'route', 'targetUrl', 'expected', 'actual', 'reproSteps', 'fingerprint', 'caseId', 'evidenceUrl', 'assignee', 'resolution', 'summary', 'journal'],
} as const satisfies Record<
  Exclude<
    CreationObjectKind,
    // Spec-driven families derive their fields from their own declaration; the data-architecture kinds do the same.
    FounderObjectKind | AcademicObjectKind | HiringObjectKind | PeopleObjectKind | SharedObjectKind | DataScienceObjectKind | OperationsObjectKind | LegalObjectKind | SellMotionObjectKind | CareerObjectKind | MarketingObjectKind | 'llm'
    | 'datasource' | 'erd' | 'dataContract' | 'dataQuality' | 'metric' | 'lineage'
  >,
  readonly string[]
>;

/** A kind's accepted authoring fields: the common identity fields, its own, and the brand binding for the kinds that compose branded artifacts. */
export function canvasKindMutableFields(kind: string, own: readonly string[]): readonly string[] {
  return [...CANVAS_COMMON_FIELDS, ...own, ...(isBrandBoundKind(kind) ? [BRAND_BINDING_FIELD] : [])];
}

/** The fields of a kind that carry the work: its own, minus identity and bookkeeping. */
export function canvasKindContentFields(own: readonly string[]): readonly string[] {
  return own.filter((field) => !CANVAS_NON_SUBSTANTIVE_FIELDS.has(field));
}

const SPEC_KINDS = CREATION_OBJECT_KINDS.filter((kind) => specKindMutableFields(kind));

/**
 * The vocabulary of EVERY kind: the hand-authored ones and every spec-driven one. Read by the API's canvas tools and (through
 * `HAND_KIND_FIELDS` and `specKindMutableFields`) by the browser registry. A spec kind's content fields drop the bookkeeping and
 * derived fields of its OWN row, so a name that is bookkeeping on one kind stays authored on another.
 */
export const CANVAS_FIELD_VOCABULARY: CanvasFieldVocabulary = Object.fromEntries([
  ...Object.entries(HAND_KIND_FIELDS as Record<string, readonly string[]>).map(([kind, own]) => [kind, { mutable: canvasKindMutableFields(kind, own), content: canvasKindContentFields(own) }]),
  ...SPEC_KINDS.map((kind) => {
    const own = specKindMutableFields(kind) ?? [];
    return [kind, { mutable: canvasKindMutableFields(kind, own), content: specKindContentFields(kind, canvasKindContentFields(own)) }];
  }),
]);
