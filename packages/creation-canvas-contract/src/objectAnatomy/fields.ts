/**
 * Which of a kind's stored fields a person meets as parts, for every kind without an anatomy of its own.
 *
 * Two sources. A kind with a declared spec shows each field its own flags allow, in the spec's words. Every other kind shows the
 * fields named in {@link FIELD_ICONS}, in the anatomy's words. That table is an allow-list on purpose: most stored fields are
 * machinery (pixel sizes, upload keys, cached previews), and a field nobody has named in five languages must not reach a reader.
 */
import { CANVAS_FIELD_VOCABULARY, CANVAS_NON_SUBSTANTIVE_FIELDS } from '../canvasObjectFieldVocabulary.js';
import { isAuthored } from '../canvasAuthoringGates.js';
import { isSensitiveMutationKey } from '../canvasObjectFields.js';
import { SPEC_FAMILY_TABLES, specKindFlags } from '../canvasSpecVocabulary/index.js';
import { CREATION_OBJECT_KINDS, renameLegacyKind } from '../objectKinds.js';
import { literal, message, valueText } from './text.js';
import type { AnatomyIcon, AnatomyInput, AnatomyText, ObjectPart } from './types.js';

const names = (list: string): readonly string[] => list.trim().split(/\s+/);

const FIELDS_BY_ICON: Partial<Record<AnatomyIcon, readonly string[]>> = {
  text: names(`content summary markdown code prompt instructions personality transcript bodyText bodyHtml text notes definition
    sql spec diagram talktrack verdict conclusion result resolution resolved focus intent role level category priority severity
    defectType stage language dialect branch version model judgeModel teacherModel browser environmentName operation toolName
    scene gamePlatform gate trend unit subject company expected actual autonomy approvalMode learningMode quarantineReason
    testPrompt testExpected testResponse testStatus stepKind filter pageTitle path prdStatus prdSummary prdTitle headcountStatus
    currency eligibility investorMilestone tailoredFor websiteHeadline websiteBody websiteCta remediation`),
  list: names(`items requirements userStories milestones recommendations nextSteps actions responsibilities tools questions answers
    beats segments channels networks stages projects criteria gaps classifications issues findings auditFindings diagnostics
    violations reproSteps stepInputs stepOutputs highlightRules formulas journal tour recentLearnings staleDerivatives`),
  number: names(`value score qualityScore auditScore storyPoints number totalTasks completedCount openCount avgCycleTimeHours
    throughputPerWeek deploymentFrequencyPerDay leadTimeHours changeFailureRatePct mttrHours avgOkrProgress passRate
    baselinePassRate runCount latencyMs trainingLoss contributions pendingContributions progress duration durationMinutes
    durationMs engagement`),
  date: names(`startDate dueDate startAt startedAt finishedAt scheduledAt publishedAt receivedAt releaseDate deployedAt resolvedAt
    mergedAt lastRunAt lastTouchAt lastLearnedAt quarantinedAt dateRange`),
  link: names('url outputUrl meetingUrl environmentUrl postmortemUrl evidenceUrl permalink salesLink referralLink'),
  media: names(`videoUrl audioUrl mediaUrls imageEdit videoTimeline podcastTimeline podcastEpisode podcastShow points world roomLayout
    roomDesign`),
  data: names(`columns rows tables relationships dataModel dataContract chartValues widgets kpis mapPoints series metrics lineageNodes
    resumeDocument`),
  people: names(`participants attendees assignee owner author authorName agentName deployedBy team mentions accounts accountName email from
    to`),
  message: names('messages posts topPost'),
  page: names('pages comicPages route'),
  step: names('steps'),
  check: names('acceptanceCriteria checks results testResults testHistory slices'),
  money: names('salary revenueGoalCents costPerCase agentLlmCostUsd'),
  target: names('target targetUrl market network outreachTarget contactsTarget meetingsTarget'),
};

/** Every field the anatomy has its own words for (`objectAnatomy.field.<name>`), with the icon it wears. */
export const FIELD_ICONS: ReadonlyMap<string, AnatomyIcon> = new Map(
  Object.entries(FIELDS_BY_ICON).flatMap(([icon, fields]) => fields.map((field) => [field, icon as AnatomyIcon] as const)),
);

/** A field restricted on any kind is left out of every kind: the same name carries the same secret. */
const RESTRICTED_FIELDS: ReadonlySet<string> = new Set(CREATION_OBJECT_KINDS.flatMap((kind) =>
  Object.entries(specKindFlags(kind) ?? {}).filter(([, flags]) => flags.restricted).map(([name]) => name)));

/** `campaignId`, `sourceImageIds`: a reference the board holds, not something a person reads. */
const RECORD_REFERENCE = /[a-z]Ids?$/;

const isReadable = (field: string): boolean =>
  field !== 'content' && !CANVAS_NON_SUBSTANTIVE_FIELDS.has(field) && !RESTRICTED_FIELDS.has(field)
  && !isSensitiveMutationKey(field) && !RECORD_REFERENCE.test(field);

/** The fields that become parts of this kind, in declaration order. `content` is the caller's to add: every kind has it. */
export function anatomyFieldsOf(kind: string): readonly string[] {
  const flags = specKindFlags(kind);
  if (!flags) return (CANVAS_FIELD_VOCABULARY[kind]?.content ?? []).filter((field) => isReadable(field) && FIELD_ICONS.has(field));
  // These kinds have bespoke bodies and no spec labels, so the allow-list speaks for them.
  const curated = Object.hasOwn(SPEC_FAMILY_TABLES.dataArchitecture, kind);
  return Object.entries(flags)
    .filter(([field, own]) => !own.restricted && !own.bookkeeping && isReadable(field) && (!curated || FIELD_ICONS.has(field)))
    .map(([field]) => field);
}

function iconOf(kind: string, field: string, value: unknown): AnatomyIcon {
  const own = FIELD_ICONS.get(field);
  if (own) return own;
  if (specKindFlags(kind)?.[field]?.deadline) return 'date';
  if (Array.isArray(value)) return 'list';
  return typeof value === 'number' ? 'number' : 'text';
}

const nameOfField = (input: AnatomyInput, kind: string, field: string): AnatomyText =>
  input.describe?.label(kind, field)
  ?? (FIELD_ICONS.has(field) ? message(`field.${field}`) : message('part.field', { name: literal(field) }));

function fieldPart(input: AnatomyInput, kind: string, field: string): ObjectPart {
  const value = input.object.data[field];
  const described = input.describe?.value(input.object, field);
  const flags = specKindFlags(kind)?.[field];
  return {
    id: `field:${field}`,
    name: nameOfField(input, kind, field),
    icon: iconOf(kind, field, value),
    // Money is stored in cents and read in whole units.
    detail: described ?? valueText(typeof value === 'number' && field.endsWith('Cents') ? value / 100 : value),
    filled: described !== undefined || isAuthored(value),
    // A generator writes a derived or computed field, so there is nothing for a person to edit.
    ...(flags?.derived || flags?.computed ? {} : { edit: { field } }),
  };
}

/** The object's own fields as parts. Never empty: a kind with nothing else to show still has its content. */
export function fieldParts(input: AnatomyInput): ObjectPart[] {
  const kind = renameLegacyKind(input.object.kind);
  const fields = anatomyFieldsOf(kind);
  const withContent = !fields.length || isAuthored(input.object.data.content);
  return [...(withContent ? ['content'] : []), ...fields].map((field) => fieldPart(input, kind, field));
}
