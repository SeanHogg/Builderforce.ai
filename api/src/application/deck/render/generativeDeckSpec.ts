/**
 * generativeDeckSpec — the Builderforce-branded deck as DATA. Pure: {@link DeckData} in, a `DeckSpec` out. The documents
 * service draws it (see `GenerativeRenderer.ts`); this module decides the layout. Two layouts keyed by archetype:
 *   - 'board'         → the 6-content-slide R&D board deck (Investment, Deliverables, Quality, Delivery & Ops, People, AI Impact).
 *   - 'cfo_devfinops' → a finance-lens deck (spend by category, AI program, ROI).
 *
 * The numbers reach a chart the same way they reach a table: through the `string[][]` matrices {@link DeckData} already
 * assembles, parsed back to numbers by the shared {@link parseNumericCell}. There is deliberately no second numeric shape
 * of the same data to keep in step with the tables beside it.
 *
 * Coordinates assume the default LAYOUT_16x9 (10in × 5.625in).
 */

import type { DeckSpec, SlideElement, SlideSpec } from '@builderforce/document-contract';
import type { DeckData, DeckArchetype } from '../types';
import { parseNumericCell } from '../bindingResolver';

const BRAND = {
  primary: '4F46E5',   // indigo
  ink: '111827',
  muted: '6B7280',
  panel: 'F3F4F6',
  white: 'FFFFFF',
  good: '059669',
  warn: 'D97706',
  font: 'Arial',
};

const fmt = (n: number | null | undefined, suffix = ''): string =>
  n == null || !Number.isFinite(n) ? '—' : `${n.toLocaleString('en-US')}${suffix}`;

/** A slide being built: its elements are appended in draw order. */
interface Slide { background: string; elements: SlideElement[] }

const newSlide = (background = BRAND.white): Slide => ({ background, elements: [] });

function text(slide: Slide, content: string, options: Record<string, unknown>): void {
  slide.elements.push({ type: 'text', content, options });
}

function header(slide: Slide, title: string, sub: string): void {
  text(slide, title, { x: 0.4, y: 0.3, w: 9.2, h: 0.6, fontSize: 26, bold: true, color: BRAND.ink, fontFace: BRAND.font });
  text(slide, sub, { x: 0.4, y: 0.92, w: 9.2, h: 0.3, fontSize: 12, color: BRAND.muted, fontFace: BRAND.font });
  slide.elements.push({ type: 'shape', shape: 'line', options: { x: 0.4, y: 1.28, w: 9.2, h: 0, line: { color: BRAND.primary, width: 2 } } });
}

/** A KPI stat card. */
function stat(slide: Slide, x: number, y: number, label: string, value: string): void {
  slide.elements.push({
    type: 'shape',
    shape: 'roundRect',
    options: { x, y, w: 2.15, h: 1.1, fill: { color: BRAND.panel }, line: { color: BRAND.panel, width: 1 }, rectRadius: 0.08 },
  });
  text(slide, value, { x, y: y + 0.12, w: 2.15, h: 0.55, fontSize: 22, bold: true, color: BRAND.primary, align: 'center', fontFace: BRAND.font });
  text(slide, label, { x, y: y + 0.66, w: 2.15, h: 0.36, fontSize: 10, color: BRAND.muted, align: 'center', fontFace: BRAND.font });
}

/** One plotted series drawn from a column of a {@link DeckData} matrix. */
interface SeriesSpec { name: string; column: number }

/**
 * A native chart over a `[label, …figures]` matrix.
 *
 * Draws NOTHING when no cell in the chosen columns parses to a number. An empty axis pair in a board deck reads as "we
 * measured zero", which is a different and much worse claim than the blank space that says the figure was not available —
 * the same reason `parseNumericCell` returns null instead of 0.
 */
function chart(
  slide: Slide,
  type: 'bar' | 'line',
  opts: { x: number; y: number; w: number; h: number; title: string; rows: string[][]; series: SeriesSpec[] },
): void {
  const labels = opts.rows.map((r) => String(r?.[0] ?? ''));
  const data = opts.series.map((s) => ({
    name: s.name,
    labels,
    values: opts.rows.map((r) => parseNumericCell(r?.[s.column]) ?? 0),
  }));

  const hasNumber = opts.rows.some((r) => opts.series.some((s) => parseNumericCell(r?.[s.column]) != null));
  if (!labels.length || !hasNumber) {
    text(slide, `${opts.title} — no data`, {
      x: opts.x, y: opts.y + opts.h / 2 - 0.2, w: opts.w, h: 0.4,
      fontSize: 11, color: BRAND.muted, align: 'center', fontFace: BRAND.font,
    });
    return;
  }

  slide.elements.push({
    type: 'chart',
    chartType: type,
    data,
    options: {
      x: opts.x, y: opts.y, w: opts.w, h: opts.h,
      title: opts.title,
      showTitle: true,
      titleColor: BRAND.ink,
      titleFontFace: BRAND.font,
      titleFontSize: 12,
      showLegend: data.length > 1,
      legendPos: 'b',
      legendColor: BRAND.muted,
      chartColors: [BRAND.primary, BRAND.warn, BRAND.good, BRAND.muted],
      catAxisLabelColor: BRAND.muted,
      valAxisLabelColor: BRAND.muted,
      catAxisLabelFontSize: 9,
      valAxisLabelFontSize: 9,
      dataBorder: { pt: 0, color: BRAND.white },
      barDir: 'col',
    },
  });
}

function table(slide: Slide, x: number, y: number, w: number, head: string[], rows: string[][]): void {
  const headerRow = head.map((h) => ({ text: h, options: { bold: true, color: BRAND.white, fill: { color: BRAND.primary }, fontSize: 10 } }));
  const body = (rows.length ? rows : [head.map(() => '—')]).slice(0, 10).map((r) =>
    r.map((c) => ({ text: String(c ?? ''), options: { color: BRAND.ink, fontSize: 10 } })),
  );
  slide.elements.push({
    type: 'table',
    rows: [headerRow, ...body],
    options: { x, y, w, border: { type: 'solid', color: 'E5E7EB', pt: 1 }, fontFace: BRAND.font, autoPage: false },
  });
}

const usd = (n: number | null | undefined): string => (n == null ? '—' : `$${Math.round(n).toLocaleString('en-US')}`);
const rawUsd = (n: number | null | undefined): string => (n == null ? '—' : `$${n}`);

function titleSlide(slides: Slide[], data: DeckData, subtitle: string): void {
  const slide = newSlide(BRAND.primary);
  text(slide, data.meta.tenantName ?? 'R&D Organization', { x: 0.5, y: 1.7, w: 9, h: 0.5, fontSize: 16, color: 'C7D2FE', fontFace: BRAND.font });
  text(slide, subtitle, { x: 0.5, y: 2.2, w: 9, h: 1.2, fontSize: 34, bold: true, color: BRAND.white, fontFace: BRAND.font });
  text(slide, `${data.meta.quarter}  ·  Generated ${data.meta.generatedAt.slice(0, 10)}`, { x: 0.5, y: 3.5, w: 9, h: 0.4, fontSize: 13, color: 'E0E7FF', fontFace: BRAND.font });
  slides.push(slide);
}

/** Start a content slide with its header and register it. */
function addSlide(slides: Slide[], title: string, sub: string): Slide {
  const s = newSlide();
  header(s, title, sub);
  slides.push(s);
  return s;
}

function renderBoard(slides: Slide[], data: DeckData): void {
  titleSlide(slides, data, 'R&D Quarterly Board Review');

  // 1 — Investment
  let s = addSlide(slides, 'Investment', 'R&D financials, FTE allocation & strategic initiatives');
  stat(s, 0.4, 1.5, 'Total R&D $ / Revenue', fmt(data.investment.rdToRevenuePct, '%'));
  stat(s, 2.7, 1.5, '% Growth R&D (QoQ)', fmt(data.investment.growthRdPct, '%'));
  stat(s, 5.0, 1.5, 'Total Actual', usd(data.investment.totalActualUsd));
  stat(s, 7.3, 1.5, 'Total Plan', usd(data.investment.totalPlanUsd));
  table(s, 0.4, 2.9, 5.1, ['Category', 'Actual', 'Plan', 'vs Plan'], data.investment.financialsByCategory);
  table(s, 5.7, 2.9, 3.9, ['Initiative', 'Objective'], data.investment.initiatives);

  // 1b — Investment, plotted. The table above answers "what did each category cost"; only the plot answers "which
  // category is off plan", which is the question the slide is in the deck to settle.
  s = addSlide(slides, 'Investment — Actual vs Plan', 'R&D spend by category against plan');
  chart(s, 'bar', {
    x: 0.4, y: 1.5, w: 9.2, h: 3.6,
    title: 'Spend by category',
    rows: data.investment.financialsByCategory,
    series: [{ name: 'Actual', column: 1 }, { name: 'Plan', column: 2 }],
  });

  // 2 — Deliverables
  s = addSlide(slides, 'Deliverables', 'Current-quarter deliverable breakdown');
  table(s, 0.4, 1.5, 9.2, ['Objective', 'Target', '% Complete', 'Status', 'Cost'], data.deliverables.rows);

  // 3 — Quality
  s = addSlide(slides, 'Quality', 'Reliability & customer-support health');
  stat(s, 0.4, 1.5, 'Uptime', fmt(data.quality.uptimePct, '%'));
  stat(s, 2.7, 1.5, 'MTTR (hrs)', fmt(data.quality.mttrHours));
  stat(s, 5.0, 1.5, 'Alerts', fmt(data.quality.alertsCount));
  stat(s, 7.3, 1.5, 'Support Tickets', fmt(data.quality.supportTickets));
  table(s, 0.4, 2.9, 4.5, ['Defect Age', 'Open'], data.quality.defectAging);
  // The right half of this slide was empty, and an aging profile is a shape: "12 defects" and "12 defects all older than
  // 90 days" are not the same news.
  chart(s, 'bar', {
    x: 5.2, y: 2.75, w: 4.4, h: 2.5,
    title: 'Open defects by age',
    rows: data.quality.defectAging,
    series: [{ name: 'Open', column: 1 }],
  });

  // 4 — Delivery & Operations
  s = addSlide(slides, 'Delivery & Operations', 'DORA four-keys & throughput');
  stat(s, 0.4, 1.5, 'Deploy Freq /day', fmt(data.delivery.deploymentFrequencyPerDay));
  stat(s, 2.7, 1.5, 'Lead Time (hrs)', fmt(data.delivery.leadTimeHours));
  stat(s, 5.0, 1.5, 'Change Failure', fmt(data.delivery.changeFailureRatePct, '%'));
  stat(s, 7.3, 1.5, 'MTTR (hrs)', fmt(data.delivery.mttrHours));
  stat(s, 0.4, 2.8, 'PRs Merged', fmt(data.delivery.totalPrsMerged));
  stat(s, 2.7, 2.8, 'Issues Resolved', fmt(data.delivery.totalIssuesResolved));

  // 5 — People
  s = addSlide(slides, 'People', 'Headcount, attrition & developer experience');
  stat(s, 0.4, 1.5, 'Attrition', fmt(data.people.attritionRatePct, '%'));
  stat(s, 2.7, 1.5, 'Dev Satisfaction', fmt(data.people.devSatisfactionScore));
  table(s, 0.4, 2.8, 4.7, ['Month', 'Hires', 'Leaves', 'Net', 'End'], data.people.waterfall);
  table(s, 5.3, 2.8, 4.3, ['Open Position', 'Priority', 'Days', 'Target'], data.people.openPositions);

  // 5b — Headcount movement. The waterfall table states each month; the line is what shows hires and departures
  // converging, which is the attrition story a single percentage on the previous slide cannot tell.
  s = addSlide(slides, 'People — Headcount Movement', 'Hires against departures, month by month');
  chart(s, 'line', {
    x: 0.4, y: 1.5, w: 9.2, h: 3.6,
    title: 'Hires vs departures',
    rows: data.people.waterfall,
    series: [{ name: 'Hires', column: 1 }, { name: 'Departures', column: 2 }],
  });

  // 6 — AI Impact
  s = addSlide(slides, 'AI Impact', 'AI productivity, adoption & program investment');
  stat(s, 0.4, 1.5, 'AI Productivity', fmt(data.ai.productivityScore));
  stat(s, 2.7, 1.5, 'Program Invested', usd(data.ai.programInvestedUsd));
  table(s, 0.4, 2.8, 5.0, ['AI Tool', 'Adoption', 'Hrs Saved', 'Cost'], data.ai.adoption);
  table(s, 5.6, 2.8, 4.0, ['Program', 'Objective', 'Invested'], data.ai.programs);
}

function renderCfo(slides: Slide[], data: DeckData): void {
  titleSlide(slides, data, 'CFO / DevFinOps Review');

  let s = addSlide(slides, 'R&D Financials', 'Spend by category — actual vs plan');
  stat(s, 0.4, 1.5, 'Total R&D $ / Revenue', fmt(data.investment.rdToRevenuePct, '%'));
  stat(s, 2.7, 1.5, 'Total Actual', usd(data.investment.totalActualUsd));
  stat(s, 5.0, 1.5, 'Total Plan', usd(data.investment.totalPlanUsd));
  stat(s, 7.3, 1.5, 'Cost / Merged PR', rawUsd(data.finance.costPerMergedPrUsd));
  table(s, 0.4, 2.9, 9.2, ['Category', 'Actual', 'Plan', 'vs Plan'], data.investment.financialsByCategory);

  // The CFO lens is a variance conversation, and variance is read off a plot far faster than off a column of "vs Plan"
  // percentages.
  s = addSlide(slides, 'Spend by Category', 'Actual against plan, by R&D category');
  chart(s, 'bar', {
    x: 0.4, y: 1.5, w: 9.2, h: 3.6,
    title: 'Actual vs plan',
    rows: data.investment.financialsByCategory,
    series: [{ name: 'Actual', column: 1 }, { name: 'Plan', column: 2 }],
  });

  s = addSlide(slides, 'FinOps & AI Program', 'LLM spend, forecast & AI program investment');
  stat(s, 0.4, 1.5, 'LLM Spend (MTD)', rawUsd(data.finance.spendUsd));
  stat(s, 2.7, 1.5, 'Forecast', rawUsd(data.finance.forecastUsd));
  stat(s, 5.0, 1.5, 'AI Program Invested', usd(data.ai.programInvestedUsd));
  table(s, 0.4, 2.9, 9.2, ['Program', 'Objective', 'Invested'], data.ai.programs);
}

/** The deck for an archetype, as data the documents service draws. */
export function buildGenerativeDeckSpec(data: DeckData, archetype: DeckArchetype): DeckSpec {
  const slides: Slide[] = [];
  if (archetype === 'cfo_devfinops') renderCfo(slides, data);
  else renderBoard(slides, data);
  return {
    layout: 'LAYOUT_16x9',
    author: 'Builderforce',
    company: data.meta.tenantName ?? 'Builderforce',
    slides: slides.map((s): SlideSpec => ({ background: s.background, elements: s.elements })),
  };
}
