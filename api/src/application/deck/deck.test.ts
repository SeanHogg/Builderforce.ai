import { describe, it, expect } from 'vitest';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { resolveBindings, formatValue } from './bindingResolver';
import { fillSlideXml, fillTemplate } from './inPlaceFiller';
import type { DeckSpec, SlideElement } from '@builderforce/document-contract';
import { fakeDocumentsPort } from '../documents/fakeDocumentsPort.test-util';
import { renderGenerativeDeck } from './render/GenerativeRenderer';
import { buildGenerativeDeckSpec } from './render/generativeDeckSpec';
import type { DeckData, TokenManifest, ResolvedBindings } from './types';

function emptyData(): DeckData {
  return {
    meta: { quarter: '2026-Q2', tenantName: 'Acme', generatedAt: '2026-06-27T00:00:00.000Z' },
    investment: { rdToRevenuePct: 23, growthRdPct: null, totalActualUsd: 1000, totalPlanUsd: 1200, financialsByCategory: [], fteByCategory: [], initiatives: [['Init A', 'Grow']] },
    deliverables: { rows: [] },
    quality: { uptimePct: 99.9, mttrHours: null, alertsCount: 2, postProductionBugs: 1, supportTickets: 5, defectAging: [] },
    delivery: { deploymentFrequencyPerDay: 1.5, leadTimeHours: 12, changeFailureRatePct: 4, mttrHours: 3, totalPrsMerged: 40, totalIssuesResolved: 30 },
    people: { attritionRatePct: 5, devSatisfactionScore: null, waterfall: [], openPositions: [['UX Lead', 'high', '36', '2026-07-01']] },
    ai: { productivityScore: 72, programInvestedUsd: 50000, adoption: [], programs: [] },
    finance: { spendUsd: 200, forecastUsd: 400, costPerMergedPrUsd: 5 },
    market: { tamUsd: null, samUsd: null, somUsd: null, topDownSomUsd: null, triangulationGap: null, inconsistent: null },
  };
}

describe('bindingResolver', () => {
  it('resolves text, formats, and warns on missing data', () => {
    const manifest: TokenManifest = {
      version: 1,
      bindings: [
        { token: 'quarter', bindingKey: 'meta.quarter', kind: 'text' },
        { token: 'rd', bindingKey: 'investment.rdToRevenuePct', kind: 'text', format: 'percent' },
        { token: 'growth', bindingKey: 'investment.growthRdPct', kind: 'text', format: 'percent' },
        { token: 'table:inits', bindingKey: 'investment.initiatives', kind: 'table' },
      ],
    };
    const r = resolveBindings(manifest, emptyData());
    expect(r.byToken.get('quarter')).toEqual({ kind: 'text', value: '2026-Q2' });
    expect(r.byToken.get('rd')).toEqual({ kind: 'text', value: '23%' });
    // growthRdPct is null → fallback + warning
    expect(r.byToken.get('growth')).toEqual({ kind: 'text', value: '—' });
    expect(r.warnings.some((w) => w.includes('growth'))).toBe(true);
    // table resolves to rows
    expect(r.byToken.get('table:inits')).toEqual({ kind: 'table', rows: [['Init A', 'Grow']] });
  });

  it('formatValue handles currency/number/percent', () => {
    expect(formatValue(1234, 'currency')).toBe('$1,234');
    expect(formatValue(1234, 'number')).toBe('1,234');
    expect(formatValue(50, 'percent')).toBe('50%');
    expect(formatValue('', 'number')).toBe('');
  });
});

describe('inPlaceFiller.fillSlideXml', () => {
  const repl = new Map<string, string>([['quarter', '2026-Q2'], ['name', 'A & B']]);

  it('substitutes a simple token', () => {
    const xml = '<a:p><a:r><a:t>{{quarter}}</a:t></a:r></a:p>';
    expect(fillSlideXml(xml, repl)).toContain('2026-Q2');
  });

  it('resolves a token split across runs (the OOXML split-run case)', () => {
    const xml = '<a:p><a:r><a:t>{{quar</a:t></a:r><a:r><a:t>ter}}</a:t></a:r></a:p>';
    const out = fillSlideXml(xml, repl);
    expect(out).toContain('2026-Q2');
    expect(out).not.toContain('{{');
  });

  it('xml-escapes replacement values', () => {
    const xml = '<a:p><a:r><a:t>{{name}}</a:t></a:r></a:p>';
    expect(fillSlideXml(xml, repl)).toContain('A &amp; B');
  });

  it('leaves unknown tokens untouched', () => {
    const xml = '<a:p><a:r><a:t>{{unknown}}</a:t></a:r></a:p>';
    expect(fillSlideXml(xml, repl)).toContain('{{unknown}}');
  });

  it('is a no-op when there are no tokens', () => {
    const xml = '<a:p><a:r><a:t>plain text</a:t></a:r></a:p>';
    expect(fillSlideXml(xml, repl)).toBe(xml);
  });
});

describe('fillTemplate (fflate round-trip)', () => {
  it('fills tokens in a minimal .pptx-shaped package and re-zips', () => {
    const pkg = zipSync({
      '[Content_Types].xml': strToU8('<Types/>'),
      'ppt/slides/slide1.xml': strToU8('<a:p><a:r><a:t>Q: {{quarter}}</a:t></a:r></a:p>'),
      'ppt/media/image1.png': new Uint8Array([1, 2, 3]),
    });
    const resolved: ResolvedBindings = { byToken: new Map([['quarter', { kind: 'text', value: '2026-Q2' }]]), warnings: [] };
    const out = fillTemplate(pkg, resolved).bytes;
    const files = unzipSync(out);
    expect(strFromU8(files['ppt/slides/slide1.xml']!)).toContain('2026-Q2');
    // media is preserved untouched
    expect(Array.from(files['ppt/media/image1.png']!)).toEqual([1, 2, 3]);
  });
});

const elementsOf = (deck: DeckSpec) => deck.slides.flatMap((s) => s.elements);
const chartsOf = (deck: DeckSpec) =>
  elementsOf(deck).filter((e): e is Extract<SlideElement, { type: 'chart' }> => e.type === 'chart');
const textsOf = (deck: DeckSpec) =>
  elementsOf(deck).flatMap((e) => (e.type === 'text' && typeof e.content === 'string' ? [e.content] : []));

describe('buildGenerativeDeckSpec', () => {
  it('lays the board deck out as a 16x9 deck with the tenant as company', () => {
    const deck = buildGenerativeDeckSpec(emptyData(), 'board');
    expect(deck.layout).toBe('LAYOUT_16x9');
    expect(deck.author).toBe('Builderforce');
    expect(deck.company).toBe('Acme');
    // title + Investment, Investment plotted, Deliverables, Quality, Delivery, People, People plotted, AI Impact
    expect(deck.slides).toHaveLength(9);
    expect(deck.slides[0]!.background).toBe('4F46E5');
    expect(textsOf(deck)).toContain('R&D Quarterly Board Review');
  });

  it('lays the CFO deck out with its own title', () => {
    const deck = buildGenerativeDeckSpec(emptyData(), 'cfo_devfinops');
    expect(textsOf(deck)).toContain('CFO / DevFinOps Review');
    expect(deck.slides).toHaveLength(4);
  });

  /**
   * The module's own doc comment claimed native charts for a long time while
   * `addChart` was never called anywhere in it — a capability asserted in prose
   * and absent from the package. This asserts the chart elements exist, not the prose.
   */
  it('emits chart elements carrying the tenant numbers when the matrices carry numbers', () => {
    const data = emptyData();
    data.investment.financialsByCategory = [['Platform', '$120,000', '$100,000', '+20%'], ['Growth', '$60,000', '$80,000', '-25%']];
    data.quality.defectAging = [['0-30d', '4'], ['31-90d', '7'], ['90d+', '2']];
    data.people.waterfall = [['Apr', '3', '1', '2', '41'], ['May', '2', '4', '-2', '39']];

    const charts = chartsOf(buildGenerativeDeckSpec(data, 'board'));
    expect(charts).toHaveLength(3);
    const byTitle = (title: string) => charts.find((c) => c.options.title === title)!;

    const spend = byTitle('Spend by category');
    expect(spend.chartType).toBe('bar');
    expect(spend.data.map((s) => s.name)).toEqual(['Actual', 'Plan']);
    expect(spend.data[0]).toEqual({ name: 'Actual', labels: ['Platform', 'Growth'], values: [120000, 60000] });
    expect(spend.options.showLegend).toBe(true);
    expect(spend.options.barDir).toBe('col');

    const defects = byTitle('Open defects by age');
    expect(defects.chartType).toBe('bar');
    expect(defects.data).toEqual([{ name: 'Open', labels: ['0-30d', '31-90d', '90d+'], values: [4, 7, 2] }]);
    expect(defects.options.showLegend).toBe(false);

    const hires = byTitle('Hires vs departures');
    expect(hires.chartType).toBe('line');
    expect(hires.data.map((s) => s.name)).toEqual(['Hires', 'Departures']);
  });

  it('says "no data" instead of drawing an axis pair over nothing', () => {
    const deck = buildGenerativeDeckSpec(emptyData(), 'board');
    expect(chartsOf(deck)).toHaveLength(0);
    expect(textsOf(deck).some((t) => t.includes('no data'))).toBe(true);
    expect(textsOf(deck)).toContain('Spend by category — no data');
  });
});

describe('renderGenerativeDeck', () => {
  it('regression: the board deck is rendered through the documents port', async () => {
    const fake = fakeDocumentsPort({ render: async () => new Uint8Array([9, 8, 7]) });
    const data = emptyData();
    const bytes = await renderGenerativeDeck(data, 'board', fake);

    expect(Array.from(bytes)).toEqual([9, 8, 7]);
    expect(fake.renders).toHaveLength(1);
    expect(fake.renders[0]!.request).toEqual({ format: 'pptx', content: { slides: buildGenerativeDeckSpec(data, 'board') } });
  });
});
