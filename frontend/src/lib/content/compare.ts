/**
 * The comparison's STRUCTURE — which arenas exist, which vendor columns each
 * one has, in what order, and which URL each vendor's leaf page lives at.
 *
 * Every visible string is catalog copy under `compare.*`: the tab label and
 * blurb (`compare.arenas.<key>.{label,blurb}`), the categories and cells, each
 * arena's FAQ, the page's SEO/hero/pillars, and each vendor's leaf narrative
 * (`compare.competitors.<key>`). Vendor names are proper nouns and stay here.
 */


export interface CompetitorCol {
  /** Stable column key — the key a comparison row's `values` map is written under. */
  key: string;
  /** Vendor name — a proper noun, shown untranslated. */
  label: string;
  /**
   * Priced columns only: the matrix column whose catalog cells this vendor shares.
   * Cursor and Windsurf were one "Cursor / Windsurf" column until their prices
   * diverged; their capability cells still describe both, so the split column
   * reads them rather than carrying a second copy.
   */
  cellsFrom?: string;
}

/**
 * A comparison ARENA — one market Builderforce.ai is measured in, and the rival
 * columns that belong to it.
 *
 * `/compare` used to be a single table of AI coding agents, which described one
 * of the products this platform actually competes with. A tracker buyer, a
 * canvas buyer, a gateway buyer and a marketplace buyer all land on the same
 * URL, and each of them was shown Copilot and Aider. The arena is the second
 * axis: the page renders one tab per arena, each with its own columns and its
 * own capability categories.
 *
 * This registry owns the stable KEY and ORDER only. Adding an arena is a row
 * here plus a catalog block; it is never a new component or a new branch.
 */
export interface CompareArena {
  /** Stable key — resolves `compare.arenas.<key>.{label,blurb,categories,faq}`. */
  key: string;
  /** Rival columns for this arena, in display order. Every one has capability cells in every category row. */
  competitors: CompetitorCol[];
  /**
   * Vendors compared on PRICE and given a leaf page, with no capability cells of
   * their own (a column that shares another's cells names it in `cellsFrom`).
   * A vendor moves into `competitors` when its capability rows are authored.
   */
  priced?: CompetitorCol[];
}

/** Every vendor column of an arena: the capability columns, then the priced-only ones. */
export function arenaColumns(arena: CompareArena): CompetitorCol[] {
  return [...arena.competitors, ...(arena.priced ?? [])];
}

/** The columns the capability matrix shows: `competitors` plus priced columns that share another column's cells. */
export function matrixColumns(arena: CompareArena): CompetitorCol[] {
  return [...arena.competitors, ...(arena.priced ?? []).filter((c) => c.cellsFrom)];
}

/** Every arena in tab order. The first is the default tab. */
export const COMPARE_ARENAS: CompareArena[] = [
  {
    key: 'agentic',
    competitors: [
      { key: 'copilot', label: 'GitHub Copilot' },
      { key: 'cursor', label: 'Cursor' },
      { key: 'claudeCode', label: 'Claude Code' },
      { key: 'devin', label: 'Devin' },
      { key: 'openhands', label: 'OpenHands' },
      { key: 'aider', label: 'Aider' },
      { key: 'continueDev', label: 'Continue.dev' },
    ],
    priced: [{ key: 'windsurf', label: 'Windsurf', cellsFrom: 'cursor' }],
  },
  {
    key: 'builders',
    competitors: [
      { key: 'lovable', label: 'Lovable' },
      { key: 'replit', label: 'Replit' },
      { key: 'v0', label: 'v0' },
      { key: 'bolt', label: 'Bolt' },
      { key: 'base44', label: 'Base44' },
    ],
  },
  {
    key: 'delivery',
    competitors: [
      { key: 'jira', label: 'Jira' },
      { key: 'linear', label: 'Linear' },
      { key: 'asana', label: 'Asana' },
      { key: 'monday', label: 'Monday.com' },
      { key: 'azureBoards', label: 'Azure Boards' },
    ],
  },
  {
    key: 'canvas',
    competitors: [
      { key: 'figma', label: 'Figma' },
      { key: 'canva', label: 'Canva' },
      { key: 'miro', label: 'Miro' },
      { key: 'notion', label: 'Notion' },
    ],
  },
  {
    key: 'automation',
    competitors: [
      { key: 'zapier', label: 'Zapier' },
      { key: 'n8n', label: 'n8n' },
      { key: 'make', label: 'Make' },
      { key: 'copilotStudio', label: 'Copilot Studio' },
      { key: 'langgraph', label: 'LangGraph / CrewAI' },
    ],
  },
  {
    key: 'gateway',
    competitors: [
      { key: 'openrouter', label: 'OpenRouter' },
      { key: 'litellm', label: 'LiteLLM' },
      { key: 'portkey', label: 'Portkey' },
      { key: 'bedrock', label: 'Amazon Bedrock' },
      { key: 'helicone', label: 'Helicone' },
    ],
    priced: [
      { key: 'requesty', label: 'Requesty' },
      { key: 'vercelAiGateway', label: 'Vercel AI Gateway' },
      { key: 'cloudflareAiGateway', label: 'Cloudflare AI Gateway' },
      { key: 'notDiamond', label: 'Not Diamond' },
    ],
  },
  {
    key: 'talent',
    competitors: [
      { key: 'upwork', label: 'Upwork' },
      { key: 'fiverr', label: 'Fiverr' },
      { key: 'toptal', label: 'Toptal' },
      { key: 'agencies', label: 'Dev agencies' },
    ],
  },
];

/** The default arena's key — the tab `/compare` opens on. */
export const DEFAULT_COMPARE_ARENA = COMPARE_ARENAS[0].key;

/**
 * The arena a competitor column belongs to, or `undefined` for an unknown key.
 * `/compare/{slug}` leaf pages use it to render the right arena's categories
 * against that one vendor, so a leaf never has to know which tab it came from.
 */
export function arenaForCompetitor(key: string): CompareArena | undefined {
  return COMPARE_ARENAS.find((arena) => arenaColumns(arena).some((c) => c.key === key));
}

/**
 * The `/compare` pillar ICONS. They pair by index with the localized
 * `compare.pillars` array — the page renders both, `compareSchema()` emits the
 * text — so the two stay the same length and order.
 */
export const COMPARE_PILLAR_ICONS = ['🛡️', '🔀', '🎛️', '✅'] as const;

/* ════════════════════ PROGRAMMATIC SEO — COMPETITOR LEAF PAGES ════════════════════ */

/**
 * A statically-addressed `/compare/{slug}` leaf page, keyed by the competitor
 * column key. The page's narrative (tagline, summary, verdict) is the localized
 * `compare.competitors.<key>` block; this record owns only the URL and the
 * vendor's marketing name, which is a proper noun and may differ from the short
 * matrix label ("LangGraph & CrewAI" vs "LangGraph / CrewAI").
 */
export interface CompetitorSeo {
  /** URL segment, e.g. 'github-copilot'. */
  slug: string;
  /** Marketing name for the rival — untranslated. */
  name: string;
}

export const COMPETITOR_SEO: Record<string, CompetitorSeo> = {
  copilot: { slug: 'github-copilot', name: 'GitHub Copilot' },
  cursor: { slug: 'cursor', name: 'Cursor' },
  windsurf: { slug: 'windsurf', name: 'Windsurf' },
  lovable: { slug: 'lovable', name: 'Lovable' },
  replit: { slug: 'replit', name: 'Replit' },
  v0: { slug: 'v0', name: 'v0' },
  bolt: { slug: 'bolt', name: 'Bolt' },
  base44: { slug: 'base44', name: 'Base44' },
  requesty: { slug: 'requesty', name: 'Requesty' },
  vercelAiGateway: { slug: 'vercel-ai-gateway', name: 'Vercel AI Gateway' },
  cloudflareAiGateway: { slug: 'cloudflare-ai-gateway', name: 'Cloudflare AI Gateway' },
  notDiamond: { slug: 'not-diamond', name: 'Not Diamond' },
  claudeCode: { slug: 'claude-code', name: 'Claude Code' },
  devin: { slug: 'devin', name: 'Devin' },
  openhands: { slug: 'openhands', name: 'OpenHands' },
  aider: { slug: 'aider', name: 'Aider' },
  continueDev: { slug: 'continue-dev', name: 'Continue.dev' },
  jira: { slug: 'jira', name: 'Jira' },
  linear: { slug: 'linear', name: 'Linear' },
  asana: { slug: 'asana', name: 'Asana' },
  monday: { slug: 'monday-com', name: 'Monday.com' },
  azureBoards: { slug: 'azure-boards', name: 'Azure Boards' },
  figma: { slug: 'figma', name: 'Figma' },
  canva: { slug: 'canva', name: 'Canva' },
  miro: { slug: 'miro', name: 'Miro' },
  notion: { slug: 'notion', name: 'Notion' },
  zapier: { slug: 'zapier', name: 'Zapier' },
  n8n: { slug: 'n8n', name: 'n8n' },
  make: { slug: 'make', name: 'Make' },
  copilotStudio: { slug: 'copilot-studio', name: 'Copilot Studio' },
  langgraph: { slug: 'langgraph-crewai', name: 'LangGraph & CrewAI' },
  openrouter: { slug: 'openrouter', name: 'OpenRouter' },
  litellm: { slug: 'litellm', name: 'LiteLLM' },
  portkey: { slug: 'portkey', name: 'Portkey' },
  bedrock: { slug: 'amazon-bedrock', name: 'Amazon Bedrock' },
  helicone: { slug: 'helicone', name: 'Helicone' },
  upwork: { slug: 'upwork', name: 'Upwork' },
  fiverr: { slug: 'fiverr', name: 'Fiverr' },
  toptal: { slug: 'toptal', name: 'Toptal' },
  agencies: { slug: 'dev-agencies', name: 'Dev agencies' },
};

/**
 * Every vendor column in COMPARE_ARENAS has a leaf page. A column added without
 * a COMPETITOR_SEO row (or a row with no column, or a duplicate slug) is
 * reported here; `messages.test.ts` asserts the list is empty, so the registry
 * and the matrix cannot drift apart. (Not thrown at module load: edge routes
 * import this module.)
 */
export function compareLeafGaps(): string[] {
  const columns = COMPARE_ARENAS.flatMap((arena) => arenaColumns(arena).map((c) => c.key));
  const slugs = Object.values(COMPETITOR_SEO).map((v) => v.slug);
  return [
    ...columns.filter((key) => !COMPETITOR_SEO[key]).map((key) => `column without leaf: ${key}`),
    ...Object.keys(COMPETITOR_SEO).filter((key) => !columns.includes(key)).map((key) => `leaf without column: ${key}`),
    ...slugs.filter((slug, i) => slugs.indexOf(slug) !== i).map((slug) => `duplicate slug: ${slug}`),
  ];
}

/*
 * Vendor-fact sources are DATA only: `compareVendorFactSources.json` (records of key, source,
 * observed, reviewer, reviewBy) is read by `scripts/check-compare-vendor-facts.mjs`; the app never
 * reads it at runtime.
 *
 * Vendor PRICES are different data: `competitorPricing.json` ships in the bundle and is rendered by
 * `ComparePriceTable` (lib/comparePricing); the same script enforces its `reviewBy`.
 */

/** Slug -> competitor column key, for `/compare/{slug}` route resolution. */
export const COMPETITOR_SLUG_TO_KEY: Record<string, string> = Object.fromEntries(
  Object.entries(COMPETITOR_SEO).map(([key, v]) => [v.slug, key]),
);
