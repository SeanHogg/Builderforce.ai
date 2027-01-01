import { describe, expect, it } from 'vitest';
import { createTranslator } from 'next-intl';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import {
  ANATOMY_NAMESPACE, anatomyDiagram, CREATION_CONNECTION_KINDS, CREATION_OBJECT_KINDS, resolveAnatomyText, WEBSITE_SECTION_KINDS,
  type AnatomyText, type AnatomyTranslate, type CreationObjectKind, type JourneyItemReason, type ObjectAnatomyReading, type ObjectPart,
} from '@builderforce/creation-canvas-contract';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { I18N_NODE_KIND_SLUG } from '@/domains/workflow/domain/stepCatalog';
import { CAMPAIGN_BLOCKERS } from '@/lib/growthApi';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { readCanvasAnatomy, type AnatomyLiveReadings } from '.';

const CATALOGS = { en, zh, es, fr, de } as const;
const LOCALES = Object.keys(CATALOGS) as (keyof typeof CATALOGS)[];

const keysOf = (value: unknown, path = ''): string[] =>
  (value && typeof value === 'object' ? Object.entries(value).flatMap(([key, entry]) => keysOf(entry, path ? `${path}.${key}` : key)) : [path]);

const node = (kind: CreationObjectKind, data: Record<string, unknown> = {}, id = 'it'): CanvasObject =>
  ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind, title: '', ...data } });
const connections: Edge[] = CREATION_CONNECTION_KINDS.map((connectionKind, index) => ({ id: connectionKind, source: 'it', target: `n${index}`, data: { connectionKind } }));
const neighbours = CREATION_CONNECTION_KINDS.map((_, index) => node('note', {}, `n${index}`));

const read = (object: CanvasObject, live?: AnatomyLiveReadings) =>
  readCanvasAnatomy({ nodes: [object, ...neighbours], edges: connections }, 'it', live)!;

/** Every code a server record can answer with, so each word it leads to is looked up once. */
const LIVE_READINGS: readonly ObjectAnatomyReading[] = [
  read(node('emailCampaign'), { live: { startedAt: 'x', sent: 1, failed: 2, opened: 1, clicked: 1, blockers: [...CAMPAIGN_BLOCKERS] } }),
  read(node('socialCampaign'), { live: {
    posts: ['queued', 'uploading', 'published', 'pending', 'failed', 'skipped'].map((status, id) =>
      ({ id, network: 'x', accountName: '', status, uploadPercent: 5, error: null })),
    blockers: ['noCopy', 'noAccounts', 'needsMedia', 'cannotPublish', 'accountNotReady', 'accountMissing'].map((code) => ({ code })),
  } }),
  read(node('workflow'), { live: { definition: {
    nodes: Object.values(I18N_NODE_KIND_SLUG).map((slug) => ({ id: slug, label: '', kindName: { key: `evermindBuild.nodeKind.${slug}.label` } })),
    edges: [{ id: 'a', source: 'agent', target: 'llm' }, { id: 'b', source: 'llm', target: 'agent' }],
  } } }),
  read(node('workflow'), { live: { definition: { nodes: [{ id: 'a', label: '', kindName: { literal: 'x' } }], edges: [{ id: 'a', source: 'a', target: 'gone' }] } } }),
  read(node('dataset', { columns: ['a'] }), {
    contract: { columns: ['number', 'text', 'boolean', 'date', 'empty'].map((type) => ({ name: type, type, required: true })) },
    violations: ['missing-column', 'unexpected-column', 'type-drift', 'required-empty', 'not-unique', 'out-of-range', 'disallowed-value', 'row-count', 'stale', 'primary-key-empty', 'primary-key-duplicate']
      .map((rule) => ({ severity: 'error' as const, rule })),
  }),
  read(node('chart', { metricId: 'm' }), { metric: { name: 'M', computed: false }, series: [{ id: 's', name: '', points: 0 }] }),
  read(node('chart', { metricId: 'm' })),
  read(node('salesPipeline', { cards: [{ title: 'A', stage: 'new' }, { title: 'B', stage: 'won', valueCents: 1 }] })),
  read(node('salesCampaign', { sent: 2, replies: 1 })),
  read(node('course', { course: { modules: [{}, { lessons: [{}] }] } })),
  read(node('website', { pages: [{ name: 'Home', sections: WEBSITE_SECTION_KINDS.map((kind) => ({ kind, eyebrow: 'x', cta: 'Go' })) }] })),
  read(node('testPlan', { exitCriteria: { minPassRate: 1, maxOpenDefects: 1, maxSevereDefects: 1, requireAccessibility: true, signOffs: ['Sam'] } }),
    { gate: { checks: ['passRate', 'hasRun', 'openDefects', 'severeDefects', 'accessibility', 'signOff'].map((rule) =>
      ({ rule, ok: false, detail: { actual: 1, required: 2, allowed: 0, audits: 1, owner: 'Sam' } })) },
    live: { runs: ['passed', 'failed', 'error', 'skipped', 'running'].map((status) => ({ id: status, testName: null, status })) } }),
];

const REASONS: Record<Exclude<JourneyItemReason, 'ok'>, true> = {
  no_brand: true, voice_missing: true, do_not_say_missing: true, no_audience: true, no_consent_basis: true, consent_not_affirmative: true,
  no_sender: true, no_offer: true, copy_empty: true, copy_forbidden_claim: true,
};

const partTexts = (part: ObjectPart): AnatomyText[] => [part.name, ...(part.detail ? [part.detail] : []), ...(part.children ?? []).flatMap(partTexts)];
const textsOf = ({ parts, checks }: ObjectAnatomyReading): AnatomyText[] =>
  [...parts.flatMap(partTexts), ...checks.flatMap(({ label, detail }) => [label, ...(detail ? [detail] : [])])];

describe('the anatomy’s words', () => {
  it('has the same keys in every language', () => {
    const expected = keysOf(en.objectAnatomy).sort();
    for (const locale of LOCALES) expect({ locale, keys: keysOf(CATALOGS[locale][ANATOMY_NAMESPACE as 'objectAnatomy']).sort() }).toEqual({ locale, keys: expected });
  });

  it.each(LOCALES)('%s has every message any reading asks for, with its values', (locale) => {
    const failures = new Set<string>();
    const root = createTranslator({ locale, messages: CATALOGS[locale] as never, onError: (error) => { failures.add(error.message); } });
    const t = root as unknown as AnatomyTranslate;
    const readings = [...CREATION_OBJECT_KINDS.map((kind) => read(node(kind))), ...LIVE_READINGS];
    for (const reading of readings) {
      for (const text of textsOf(reading)) expect(resolveAnatomyText(text, t, locale)).not.toBe('');
      anatomyDiagram(reading.flow, t, locale);
    }
    for (const reason of Object.keys(REASONS)) resolveAnatomyText({ key: `${ANATOMY_NAMESPACE}.detail.${reason}` }, t, locale);
    expect([...failures]).toEqual([]);
  });
});
