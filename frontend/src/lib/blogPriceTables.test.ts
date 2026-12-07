import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOCALES } from '@/i18n/config';
import { COMPETITOR_SEO } from '@/lib/content/compare';
import { BLOG_CONTENT_DIR } from '@/test/blogCorpus';

/**
 * Every `bf-price-table` block in the blog is DATA, never copy: a post names an
 * arena or a competitor and the table reads its prices from the sourced pricing
 * file, so an article cannot go stale. A block that does not parse, or names
 * nothing the table can resolve, renders as an empty box on a published page.
 */

const ARENAS = ['agentic', 'builders', 'gateway'];
/** Leaf pages the comparison spec adds (docs/specs/zero-cost-platform.md §9.2); a
 *  post may link a table for them before their columns exist in `COMPETITOR_SEO`. */
const PLANNED_COMPETITORS = [
  'windsurf', 'lovable', 'replit', 'v0', 'bolt', 'base44',
  'requesty', 'vercel-ai-gateway', 'cloudflare-ai-gateway', 'not-diamond',
];
const COMPETITORS = new Set([...Object.values(COMPETITOR_SEO).map((entry) => entry.slug), ...PLANNED_COMPETITORS]);

interface PriceTableBlock { file: string; raw: string }

/** The body of every ```bf-price-table fence in a markdown source. */
function priceTableBlocks(file: string, markdown: string): PriceTableBlock[] {
  const blocks: PriceTableBlock[] = [];
  let body: string[] | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    const fence = line.match(/^\s*```(\S*)/);
    if (fence && body === null && fence[1] === 'bf-price-table') { body = []; continue; }
    if (fence && body !== null) { blocks.push({ file, raw: body.join('\n') }); body = null; continue; }
    if (body !== null) body.push(line);
  }
  return blocks;
}

const FILES = readdirSync(BLOG_CONTENT_DIR).filter((file) => file.endsWith('.md'));
const BLOCKS = FILES.flatMap((file) => priceTableBlocks(file, readFileSync(resolve(BLOG_CONTENT_DIR, file), 'utf8')));

describe('priceTableBlocks', () => {
  it('extracts only bf-price-table fences', () => {
    const md = ['# T', '```bf-figure', '{"kind":"flow"}', '```', '```bf-price-table', '{"arena":"gateway"}', '```'].join('\n');
    expect(priceTableBlocks('x.md', md).map((block) => block.raw)).toEqual(['{"arena":"gateway"}']);
  });

  it('returns nothing for a post without a table', () => {
    expect(priceTableBlocks('x.md', '# T\n\nBody.')).toEqual([]);
  });
});

describe('bf-price-table blocks in the blog corpus', () => {
  it('exist (the comparison posts embed them)', () => {
    expect(BLOCKS.length).toBeGreaterThan(0);
  });

  it('regression: every block parses as JSON with a valid arena or competitor', () => {
    const problems: string[] = [];
    for (const { file, raw } of BLOCKS) {
      let spec: { arena?: unknown; competitor?: unknown };
      try { spec = JSON.parse(raw); } catch { problems.push(`${file}: invalid JSON`); continue; }
      if (!spec || typeof spec !== 'object') { problems.push(`${file}: not an object`); continue; }
      const { arena, competitor } = spec;
      if (arena === undefined && competitor === undefined) problems.push(`${file}: names neither arena nor competitor`);
      if (arena !== undefined && !ARENAS.includes(arena as string)) problems.push(`${file}: unknown arena ${String(arena)}`);
      // `competitor` names one vendor or a non-empty list of them.
      const named = competitor === undefined ? [] : Array.isArray(competitor) ? competitor : [competitor];
      if (Array.isArray(competitor) && competitor.length === 0) problems.push(`${file}: empty competitor list`);
      for (const name of named) {
        if (!COMPETITORS.has(name as string)) problems.push(`${file}: unknown competitor ${String(name)}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('regression: a translated post embeds the same table as its English original', () => {
    const problems: string[] = [];
    for (const locale of LOCALES.filter((l) => l !== 'en')) {
      for (const file of FILES.filter((f) => f.endsWith(`.${locale}.md`))) {
        const english = file.replace(`.${locale}.md`, '.md');
        if (!existsSync(resolve(BLOG_CONTENT_DIR, english))) continue;
        const parse = (name: string) => priceTableBlocks(name, readFileSync(resolve(BLOG_CONTENT_DIR, name), 'utf8')).map((b) => JSON.stringify(JSON.parse(b.raw)));
        if (JSON.stringify(parse(file)) !== JSON.stringify(parse(english))) problems.push(file);
      }
    }
    expect(problems).toEqual([]);
  });
});
