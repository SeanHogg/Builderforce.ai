import { describe, expect, it } from 'vitest';
import { CANVAS_FIELD_VOCABULARY, CANVAS_NON_SUBSTANTIVE_FIELDS, HAND_KIND_FIELDS } from '../canvasObjectFieldVocabulary.js';
import { SPEC_FAMILY_TABLES, specKindFlags } from '../canvasSpecVocabulary/index.js';
import { CREATION_OBJECT_KINDS } from '../objectKinds.js';
import { anatomyFieldsOf, FIELD_ICONS } from './fields.js';
import { hasOwnAnatomy } from './registry.js';
import { allParts, connect, faultsOf, objectOf, partOf, read, states } from './testSupport.js';

const KINDS: readonly string[] = CREATION_OBJECT_KINDS;

/**
 * Stored fields that are machinery, decided one by one. A field added to a hand-authored kind fails the test below until somebody
 * either names it in `FIELD_ICONS` (and in five languages) or adds it here.
 */
const MACHINERY = new Set(`stepConfig modality template fileCount previewUrl subdomain siteUrl pathUrl aiResponse trace rowCount sampleRows
  lineage producedAt basis mapTitle mapValueLabel mapRegion mapRegionName mapOutline mapAttribution ciLow ciHigh sampleSize chartLabels
  chartTitle xAxisLabel yAxisLabel judgeVersion websiteAccent websiteTheme viewport abTestKey variantKey baseBranch commitSha scopeKind
  environmentKind range qualityLabel qualityHeadline diagnosticCount gapCount auditPassed auditTarget exitCode port projectLens
  qualityUpdatedAt accountEmail provider unreadCount fromName unread hasAttachments webUrl mergeFields logoUrl postCount thumbnailUrl agentRef
  taskKey prdCount deliveryProjectRef deliveryProjectName mockupAgentRef mockupAgentName accent loadedCost modelSlug maxFrames frameCount
  videoWidth videoHeight generatedFrames mediaKind videoSources renderedVideoUrl renderedVideoStorageKey renderedVideoMimeType youtubeUrl
  youtubePrivacyStatus captionsUrl outputFormat imageWidth imageHeight outputFileName outputMimeType mcpServer mcpTool mcpArguments
  podcastSources comicWidth comicHeight cadState units modelState activatedAt fileName mimeType fileSize templateCategory diagramXml
  diagramFormat framePurpose frameColor frameBorder presentationOrder runTarget stickyColor stickyShape drawingWidth drawingHeight stroke
  strokeWidth baseElapsedMs arguments inferenceEnabled evermindVersion evermindSeeded evalPoint fingerprint
  scanned providerLabel ddl mermaid lineageEdges`.split(/\s+/));

describe('the anatomy of every kind', () => {
  it('has at least one part and one check, and points only at parts and nodes that exist, empty or connected', () => {
    const faults = KINDS.flatMap((kind) => {
      const object = objectOf(kind);
      const note = objectOf('note', { content: 'x' }, 'note');
      const connected = { others: [note], connections: [connect('it', 'note'), connect('note', 'it', 'data')] };
      return [read(object), read(object, connected)].flatMap((reading) => faultsOf(reading).map((fault) => `${kind} ${fault}`));
    });
    expect(faults).toEqual([]);
  });

  it('never shows a restricted or a bookkeeping field, by name or by value', () => {
    const shown = KINDS.flatMap((kind) => {
      const hidden = Object.entries(specKindFlags(kind) ?? {}).filter(([, flags]) => flags.restricted || flags.bookkeeping).map(([name]) => name);
      const reading = JSON.stringify(read(objectOf(kind, Object.fromEntries(hidden.map((name) => [name, `HIDDEN-${name}`])))));
      return hidden.filter((name) => reading.includes(`HIDDEN-${name}`) || reading.includes(`"field:${name}"`)).map((name) => `${kind}.${name}`);
    });
    expect(shown).toEqual([]);
  });

  it('covers a restricted field that really exists, so the rule above is not empty', () => {
    const restricted = KINDS.flatMap((kind) => Object.entries(specKindFlags(kind) ?? {}).filter(([, flags]) => flags.restricted).map(([name]) => `${kind}.${name}`));
    expect(restricted).toContain('candidate.selfIdentification');
  });

  it('shows every field of a hand-authored kind, or records that it is machinery', () => {
    const undecided = Object.entries(HAND_KIND_FIELDS as Record<string, readonly string[]>).filter(([kind]) => !hasOwnAnatomy(kind))
      .concat(Object.entries(SPEC_FAMILY_TABLES.dataArchitecture).map(([kind, flags]) => [kind, Object.keys(flags)]))
      .flatMap(([kind, fields]) => fields
        .filter((field) => !CANVAS_NON_SUBSTANTIVE_FIELDS.has(field) && !/[a-z]Ids?$/.test(field) && !FIELD_ICONS.has(field) && !MACHINERY.has(field))
        .map((field) => `${kind}.${field}`));
    expect(undecided).toEqual([]);
  });

  it('marks what was written and offers an editor only for a field a person may write', () => {
    const reading = read(objectOf('task', { assignee: 'Sam', acceptanceCriteria: [] }));
    expect(partOf(reading, 'field:assignee')).toMatchObject({ filled: true, detail: { literal: 'Sam' }, edit: { field: 'assignee' } });
    expect(partOf(reading, 'field:acceptanceCriteria')).toMatchObject({ filled: false });
    const offered = KINDS.filter((kind) => !hasOwnAnatomy(kind)).flatMap((kind) => allParts(read(objectOf(kind)).parts)
      .filter((part) => part.edit && 'field' in part.edit && !CANVAS_FIELD_VOCABULARY[kind]?.mutable.includes(part.edit.field))
      .map((part) => `${kind}: ${part.id}`));
    expect(offered).toEqual([]);
  });

  it('reads a renamed kind as the kind it became, and still opens a kind it has never heard of', () => {
    const parts = (kind: string) => read(objectOf(kind)).parts.map(({ id }) => id);
    expect(anatomyFieldsOf('customerInterview').length).toBeGreaterThan(0);
    expect(parts('interview')).toEqual(parts('customerInterview'));
    expect(parts('aKindNobodyKnows')).toEqual(['field:content']);
  });

  it('fails an empty document and leaves an empty frame unknown', () => {
    expect(states(read(objectOf('document')))).toEqual({ has_content: 'fail' });
    expect(states(read(objectOf('document', { markdown: '# Plan' })))).toEqual({ has_content: 'pass' });
    expect(states(read(objectOf('frame')))).toEqual({ has_content: 'unknown' });
    expect(states(read(objectOf('sticky')))).toEqual({ has_content: 'pass' });
  });

  it('draws the default flow from the connections, none of them counted', () => {
    const reading = read(objectOf('task'), { others: [objectOf('prd', {}, 'prd')], connections: [connect('prd', 'it', 'blocks')] });
    expect(reading.flow.nodes.map(({ id, objectId }) => [id, objectId])).toEqual([['it', 'it'], ['prd', 'prd']]);
    expect(reading.flow.edges).toEqual([{
      from: 'prd', to: 'it', kind: 'blocks', measure: { state: 'not_measured' }, label: { key: 'objectAnatomy.connection.blocks' },
    }]);
    expect(partOf(reading, 'object:prd')).toMatchObject({ objectId: 'prd', edit: { objectId: 'prd' } });
  });
});
