import { describe, expect, it } from 'vitest';
import { capitalizationFlatTable, capitalizationTables, type ReportTable } from './capitalizationReport';
import { serializeExport } from '../export/exportSource';
import { fakeDocumentsPort } from '../documents/fakeDocumentsPort.test-util';
import type { AllocationHistory, AllocationInsights } from '../insights/allocationInsights';

/** Both renders go through the ONE export serialiser, exactly as the route does:
 *  CSV from the flat table, XLSX from the two report tables as sheets (written by the documents port). */
const render = (format: 'csv' | 'xlsx', h: AllocationHistory, c: AllocationInsights, documents = fakeDocumentsPort()) =>
  serializeExport({ filename: 'capitalization', table: capitalizationFlatTable(h, c), sheets: capitalizationTables(h, c) }, format, 0, documents);
const capitalizationToCsv = async (h: AllocationHistory, c: AllocationInsights) => await render('csv', h, c) as string;
/** The sheets the report asked the documents service to write. */
async function capitalizationSheets(h: AllocationHistory, c: AllocationInsights) {
  const fake = fakeDocumentsPort();
  await render('xlsx', h, c, fake);
  const request = fake.renders[0]!.request;
  if (request.format !== 'xlsx') throw new Error('expected an xlsx render request');
  return request.content.sheets;
}

const history: AllocationHistory = {
  dataAsOf: '2026-06-27T12:00:00.000Z',
  months: [
    {
      month: '2026-06', status: 'in_progress',
      capitalizedFteMonths: 1.25, totalFteMonths: 2.5,
      capitalizedUsd: 120.5, notCapitalizedUsd: 40, uncategorizedUsd: 0, totalUsd: 160.5,
      taskCount: 9, hours: 400, loggedHours: 300, measuredEffortPct: 75,
    },
    {
      month: '2026-05', status: 'ready',
      capitalizedFteMonths: 0.5, totalFteMonths: 1,
      capitalizedUsd: 10, notCapitalizedUsd: 5, uncategorizedUsd: 1, totalUsd: 16,
      taskCount: 4, hours: 160, loggedHours: 0, measuredEffortPct: 0,
    },
  ],
};

const current = {
  epics: [
    {
      epicId: 7, title: 'Payments, "v2"', status: 'capitalized', source: 'manual',
      hours: 210.44, fteMonths: 1.3153, costUsd: 12.345, laborUsd: 9800, ratedHours: 200,
      loggedHours: 180, taskCount: 12, projectName: 'Acme',
    },
  ],
} as unknown as AllocationInsights;

describe('capitalizationTables', () => {
  it('is the one definition both formats render', () => {
    const [months, epics] = capitalizationTables(history, current) as [ReportTable, ReportTable];
    expect(months.title).toBe('Historical months');
    expect(epics.title).toBe('Work capitalization');
    expect(months.rows).toHaveLength(2);
    expect(epics.rows).toHaveLength(1);
  });

  it('keeps cells NUMERIC so a workbook does not need re-parsing', () => {
    const [months] = capitalizationTables(history, current) as [ReportTable, ReportTable];
    const row = months.rows[0]!;
    // capitalized_fte_months, rounded but still a number.
    expect(row[months.columns.indexOf('capitalized_fte_months')]).toBe(1.25);
    expect(typeof row[months.columns.indexOf('total_ai_cost_usd')]).toBe('number');
  });

  it('carries the measured-effort share per month', () => {
    const [months] = capitalizationTables(history, current) as [ReportTable, ReportTable];
    const col = months.columns.indexOf('measured_effort_pct');
    expect(col).toBeGreaterThanOrEqual(0);
    expect(months.rows[0]![col]).toBe(75);
    // Zero, not blank: a month nobody logged time in is 0% measured, and that is
    // the fact the column exists to state.
    expect(months.rows[1]![col]).toBe(0);
  });
});

describe('capitalizationToCsv', () => {
  it('unions both tables behind a section column', async () => {
    const lines = (await capitalizationToCsv(history, current)).split('\n');
    expect(lines[0]).toContain('"section"');
    expect(lines[0]).toContain('"measured_effort_pct"');
    expect(lines[0]).toContain('"labor_usd"');
    expect(lines[1]).toContain('"month"');
    expect(lines.at(-1)).toContain('"epic"');
    expect(lines).toHaveLength(1 + 2 + 1);
  });

  it('escapes a quote in an epic title rather than breaking the row', async () => {
    const csv = await capitalizationToCsv(history, current);
    expect(csv).toContain('"Payments, ""v2"""');
  });

  it('leaves the other table’s columns empty on each row', async () => {
    const csv = (await capitalizationToCsv(history, current)).split('\n');
    const header = csv[0]!.split(',').map((h) => h.replace(/"/g, ''));
    const monthCells = csv[1]!.split(',');
    // A month row has no labour figure — that lives at epic grain.
    expect(monthCells[header.indexOf('labor_usd')]).toBe('""');
  });
});

// The workbook's bytes (parts, rIds, inline strings vs numbers) are asserted in packages/documents; the report's job
// is to send the right sheets.
describe('capitalization xlsx render request', () => {
  it('sends a two-sheet workbook named after the report’s two halves', async () => {
    const sheets = await capitalizationSheets(history, current);
    expect(sheets.map((s) => s.title)).toEqual(['Historical months', 'Work capitalization']);
  });

  it('sends numbers as numbers, not as strings', async () => {
    const [months] = await capitalizationSheets(history, current);
    expect(months!.rows[0]![months!.columns.indexOf('capitalized_fte_months')]).toBe(1.25);
  });

  it('regression: the sheets sent match the report tables column for column', async () => {
    const sheets = await capitalizationSheets(history, current);
    const tables = capitalizationTables(history, current);
    expect(sheets.map((s) => s.columns)).toEqual(tables.map((t) => [...t.columns]));
    expect(sheets.map((s) => s.rows.length)).toEqual(tables.map((t) => t.rows.length));
  });
});
