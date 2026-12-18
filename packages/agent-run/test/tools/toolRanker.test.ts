import { describe, expect, it } from 'vitest';
import { relevantTools } from '../../src/policy/tools/toolRanker.js';
import { selectToolsForTurn, type ToolSchemaLike } from '../../src/policy/tools/selectTools.js';

const tool = (name: string, description = ''): ToolSchemaLike => ({ type: 'function', function: { name, description, parameters: {} } });
const names = (tools: readonly ToolSchemaLike[]) => tools.map((t) => t.function!.name!);

describe('relevantTools — the one tool ranker', () => {
  it('ranks an exact NAME hit above a synonym NAME hit, and both above a description hit', () => {
    const tools = [
      tool('builtin_notes_list', 'list the tasks in a note'), // description hit only
      tool('builtin_tickets_list', 'list items'), // name reached by synonym ("ticket" ~ "task")
      tool('builtin_tasks_list', 'list items'), // exact name hit
    ];
    expect(names(relevantTools(tools, 'tasks'))).toEqual(['builtin_tasks_list', 'builtin_tickets_list', 'builtin_notes_list']);
  });

  it('leaves out a tool that does not match at all', () => {
    const tools = [tool('builtin_tasks_list', 'list tasks'), tool('builtin_billing_export', 'export invoices')];
    expect(names(relevantTools(tools, 'tasks'))).toEqual(['builtin_tasks_list']);
  });

  it('returns nothing for a query with no meaningful words', () => {
    expect(relevantTools([tool('builtin_tasks_list', 'list tasks')], 'please show me the')).toEqual([]);
  });

  it('breaks a tie in catalog order, not by name', () => {
    const tools = [tool('builtin_zebra', 'tasks'), tool('builtin_apple', 'tasks')];
    expect(names(relevantTools(tools, 'tasks'))).toEqual(['builtin_zebra', 'builtin_apple']);
  });
});

describe('regression: every surface ranks with the one ranker (no per-surface `rank` override)', () => {
  /** Padding that never matches the queries below, so the cut is decided by the ranker and the backfill alone. */
  const padding = Array.from({ length: 10 }, (_, i) => tool(`builtin_pad_${i}`, 'unrelated padding'));

  it('regression: a default (non-Brain) selection breaks a score tie in catalog order, as the Brain did', () => {
    // The old default scorer broke the tie alphabetically and so advertised `builtin_apple`; the one ranker keeps the catalog's first.
    const catalog = [tool('builtin_zebra', 'tasks'), tool('builtin_apple', 'tasks'), ...padding];
    const sel = selectToolsForTurn(catalog, { query: 'tasks', limit: 1, backfill: false });
    expect(names(sel.tools)).toEqual(['builtin_zebra']);
  });

  it('regression: a default selection backfills in CATALOG order, not with non-matching tools sorted by name', () => {
    // The old default scorer ranked every zero-score tool alphabetically ahead of the backfill, so `builtin_alpha` took the free
    // slot; the one ranker leaves the non-matching tools to the catalog-order backfill, which takes the catalog's first.
    const catalog = [tool('builtin_tasks_list', 'list tasks'), tool('builtin_zulu', 'other'), tool('builtin_alpha', 'other'), ...padding];
    const sel = selectToolsForTurn(catalog, { query: 'tasks', limit: 2 });
    expect(names(sel.tools)).toEqual(['builtin_tasks_list', 'builtin_zulu']);
  });

  it('regression: a synonym name hit ADDS to an exact name hit (the old scorer counted a name stem once)', () => {
    // "tasks issue reports": `builtin_tasks_list` hits "task" exactly (10) and "issue" through its name's synonyms (7) = 17; the old scorer
    // gave it 10, tied with `builtin_reports_list` ("report", 10), and broke the tie by name, advertising the reports tool.
    const catalog = [tool('builtin_reports_list'), tool('builtin_tasks_list'), ...padding];
    const sel = selectToolsForTurn(catalog, { query: 'tasks issue reports', limit: 1, backfill: false });
    expect(names(sel.tools)).toEqual(['builtin_tasks_list']);
  });

  it('regression: a description exact hit and a description synonym hit add up', () => {
    // "tasks issue reports": the description "tasks" hits "task" (1) and "issue" through its synonyms (1) = 2, above a description that
    // hits "reports" once (1). The old scorer gave both 1 and kept the catalog's (and the alphabet's) first, `builtin_aa`.
    const catalog = [tool('builtin_aa', 'reports'), tool('builtin_zz', 'tasks'), ...padding];
    const sel = selectToolsForTurn(catalog, { query: 'tasks issue reports', limit: 1, backfill: false });
    expect(names(sel.tools)).toEqual(['builtin_zz']);
  });

  it('re-emits the selected tools in catalog order whatever their rank', () => {
    // The best match sits LAST in the catalog and the weakest first; the advertised list is still the catalog's own order, so the
    // vendor's cached prompt prefix does not churn between turns.
    const catalog = [tool('builtin_notes_list', 'tasks'), ...padding, tool('builtin_tickets_list', 'items'), tool('builtin_tasks_list', 'tasks')];
    const sel = selectToolsForTurn(catalog, { query: 'tasks', limit: 3, backfill: false });
    expect(names(relevantTools(catalog, 'tasks'))[0]).toBe('builtin_tasks_list');
    expect(names(sel.tools)).toEqual(['builtin_notes_list', 'builtin_tickets_list', 'builtin_tasks_list']);
  });
});
