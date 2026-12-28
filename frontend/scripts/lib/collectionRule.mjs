import { stripComments } from '../../../packages/agent-tools/src/scan/stripComments.mjs';
import { sourceRule } from '../../../packages/agent-tools/src/scan/sourceRule.mjs';

// ═══════════════════════════════════════════════════════════════════════════════
// PERMANENT EXCLUSIONS — PRD 47 §2 "Out of scope (named, with reason)".
// These are not debt and never shrink. `rules` narrows an exclusion to the rules
// it is about; absent = every rule. A pattern ending in `/**` covers a directory.
// Every pattern must still match a file: an exclusion for a deleted surface is
// stale and fails the check, so this list cannot rot into a blanket waiver.
// ═══════════════════════════════════════════════════════════════════════════════
export const PERMANENT_EXCLUSIONS = [
  {
    path: 'components/ceremony/CeremonyHistoryPanel.tsx',
    rules: ['view-toggle'],
    reason: 'ViewToggle picks a ceremony kind (a filter), not a layout — an `options` mode-picker.',
  },
  {
    path: 'components/ceremony/CeremonyStage.tsx',
    rules: ['view-toggle'],
    reason: 'ViewToggle picks a stage mode, not a layout — an `options` mode-picker.',
  },
  {
    path: 'components/pm/PmVisualizersContent.tsx',
    rules: ['view-toggle'],
    reason: 'ViewToggles pick a section / tree-vs-timeline mode, not a layout — `options` mode-pickers.',
  },
  {
    path: 'components/task/TaskPrdTab.tsx',
    rules: ['view-toggle'],
    reason: 'ViewToggle picks preview vs raw, not a layout — an `options` mode-picker.',
  },
  {
    path: 'components/insights/**',
    reason: 'Lens/widget tables are chart companions inside a widget, sized by the widget — not a collection.',
  },
  {
    path: 'components/admin/panels/PermissionsPanel.tsx',
    reason: 'The role × permission matrix is an editable matrix, not rows of records.',
  },
  {
    path: 'app/import/BulkDryRunReport.tsx',
    reason: 'Import wizard dry-run report: local, transient wizard state, not a persisted collection.',
  },
  {
    path: 'app/import/BulkMappingTable.tsx',
    reason: 'Import wizard column mapping: local, transient wizard state, not a persisted collection.',
  },
  {
    // Also covers the canvas's prose renderers: SpecObjectBody renders spec/markdown
    // tables and DocumentEditor inserts a `<table>` into the user's rich-text document.
    // No markdown/prose renderer outside the canvas emits a `<table>` (checked 2026-11-20).
    path: 'components/creation-canvas/**',
    reason: 'Canvas internals: canvas object selection is a different model; its tables are document/widget content.',
  },
  {
    path: 'domains/canvas/**',
    reason: 'Canvas internals: canvas object selection is a different model.',
  },
  // ── Documents and comparison matrices (triaged 2026-11-20) ──────────────────
  // A fixed-shape grid whose rows are features/plans/lines of ONE document, read
  // across columns, is not a browsable set of records: Card mode would destroy the
  // comparison it exists to make, and it has nothing to page or sort.
  {
    path: 'components/pricing/PlanComparisonTable.tsx',
    rules: ['table'],
    reason: 'Plan × feature comparison matrix on the marketing pricing page (extracted from PricingPageClient).',
  },
  {
    path: 'app/features/page.tsx',
    rules: ['table'],
    reason: 'Feature comparison matrix on a marketing page.',
  },
  {
    path: 'app/product/page.tsx',
    rules: ['table'],
    reason: 'Integration × capability matrix on a marketing page.',
  },
  {
    path: 'components/marketing/CompetitorMatrix.tsx',
    rules: ['table', 'data-table-class'],
    reason: 'Competitor × capability comparison matrix (marketing).',
  },
  {
    path: 'components/comparePricing/ComparePriceTable.tsx',
    rules: ['table'],
    reason: 'Competitor × price-model comparison matrix (marketing): rows are read across columns, nothing to page or sort.',
  },
  {
    path: 'components/marketplace/landing/landingSections.tsx',
    rules: ['table'],
    reason: 'Comparison table inside the marketplace landing copy.',
  },
  {
    path: 'app/legal/subprocessors/page.tsx',
    rules: ['table'],
    reason: 'Legal disclosure document: a fixed, published list that must read as the document.',
  },
  {
    path: 'components/invoice/PublicInvoice.tsx',
    rules: ['table'],
    reason: 'Invoice line items are part of ONE document (an invoice), not a browsable collection.',
  },
  {
    path: 'components/prompts/PromptVersionDiff.tsx',
    rules: ['table'],
    reason: 'Unified/split text-diff renderer: rows are diff lines, not records.',
  },
  {
    path: 'components/salary/SalaryTables.tsx',
    rules: ['table'],
    reason: 'Salary band chart rendered as a table (range bars against a shared ceiling) — a chart companion.',
  },
  {
    path: 'components/PermissionDebuggerPanel.tsx',
    rules: ['table'],
    reason: 'Permission × role evaluation matrix, like PermissionsPanel.',
  },
  {
    path: 'components/integrations/MigrationWizard.tsx',
    rules: ['table'],
    reason: 'Migration wizard review step: local, transient wizard state (same as app/import).',
  },
];

/** The Collection's own home: the one place these primitives belong. */
export const COLLECTION_HOME = 'components/collection/';

export const RULES = ['table', 'data-table-styles', 'data-table-class', 'view-toggle', 'pagination'];

export const RULE_HELP = {
  table: 'a hand-rolled `<table>`',
  'data-table-styles': '`dataTableStyles` (the pre-Collection table styling)',
  'data-table-class': 'the `.data-table` class',
  'view-toggle': 'a card/table `<ViewToggle>` flag pair (no `options=`)',
  pagination: 'a hand-wired `<Pagination>`',
};

// ── Scanning ─────────────────────────────────────────────────────────────────

export const productionTsx = (name) => name.endsWith('.tsx') && !/\.(test|spec)\.tsx$/.test(name);

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

/** The opening tag starting at `start` (`<ViewToggle …>`), braces and quotes respected. */
function openingTag(text, start) {
  let depth = 0;
  let quote = null;
  for (let i = start + 1; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote && text[i - 1] !== '\\') quote = null;
    } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
}

/** Every offence in one file's text, as `{ rule, line }`. Pure. */
export function scanText(raw) {
  const text = stripComments(raw);
  const hits = [];
  const each = (rule, re, keep = () => true) => {
    for (const m of text.matchAll(re)) if (keep(m)) hits.push({ rule, line: lineAt(text, m.index) });
  };
  each('table', /<table\b/g);
  each('data-table-styles', /\bdataTableStyles\b/g);
  // `data-table` as a class token inside a className string/template (not `data-table-x`).
  each('data-table-class', /className=\{?\s*["'`][^"'`]*(?<![\w-])data-table(?![\w-])[^"'`]*["'`]/g);
  each('view-toggle', /<ViewToggle\b/g, (m) => !/\boptions\s*=/.test(openingTag(text, m.index)));
  each('pagination', /<Pagination\b/g);
  each('pagination', /from\s+['"][^'"]*components\/Pagination['"]/g);
  return hits;
}

function globToRegExp(pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + escaped.replace(/\/\*\*$/, '/.*').replace(/\*\*/g, '.*').replace(/(?<!\.)\*/g, '[^/]*') + '$');
}

export const EXCLUSIONS = PERMANENT_EXCLUSIONS.map((ex) => ({ ...ex, re: globToRegExp(ex.path) }));

export function excluded(rel, rule) {
  return EXCLUSIONS.some((ex) => ex.re.test(rel) && (!ex.rules || ex.rules.includes(rule)));
}

/** Measure the tree: `{ counts: Map<file, {rule: n}>, sites: Map<"file|rule", line[]>, files: string[] }`. */

const accepts = path => path.startsWith('frontend/src/') && productionTsx(path);
const rule = sourceRule('check:collection-surfaces', ['frontend/src'], accepts, (file, text, report) => {
  const rel = file.slice('frontend/src/'.length);
  if (rel.startsWith(COLLECTION_HOME)) return;
  for (const hit of scanText(text)) {
    if (!excluded(rel, hit.rule)) report(hit.line, 'Use Collection instead of ' + RULE_HELP[hit.rule], rel + '|' + hit.rule);
  }
});

export const collectionRule = {
  ...rule, countFile: 'frontend/scripts/collection-surfaces.allowlist.json',
  counts: ({ entries }) => Object.fromEntries(Object.entries(entries).flatMap(([file, values]) =>
    RULES.filter(id => values[id]).map(id => [file + '|' + id, values[id]]))),
  requiredPaths: EXCLUSIONS.map(ex => 'frontend/src/' + ex.path.replace(/\/\*\*$/, '')),
};
