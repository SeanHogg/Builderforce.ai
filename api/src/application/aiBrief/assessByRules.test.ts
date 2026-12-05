import { describe, expect, it } from 'vitest';
import type { Candidate } from './briefPorts';
import {
  assessByRules,
  assessEvidence,
  assessMaturity,
  classifyCategory,
  compiledMatcherCount,
  extractBenchmark,
  extractLicense,
  extractRepoUrl,
  extractSummary,
  plainText,
  relevanceScore,
} from './assessByRules';
import { WHY_IT_MATTERS } from './radarKeywords';

const NOW = new Date('2026-12-05T10:00:00Z');

const candidate = (overrides: Partial<Candidate> = {}): Candidate => ({
  sourceKey: 'hf-blog',
  fingerprint: 'fp1',
  url: 'https://example.test/post',
  title: 'A post',
  publishedAt: '2026-12-05T06:00:00.000Z',
  summary: 'Plain text.',
  ...overrides,
});

describe('precompiled keyword matchers', () => {
  it('regression: every rule term is compiled at load, so assessing candidates compiles no regex', () => {
    const atLoad = compiledMatcherCount();
    expect(atLoad).toBeGreaterThan(0);
    for (let i = 0; i < 25; i += 1) {
      assessByRules(candidate({ title: `MCP servers and GGUF benchmark ${i}`, summary: 'fine-tuning with LoRA, SWE-bench results' }), { now: NOW });
    }
    expect(compiledMatcherCount()).toBe(atLoad);
  });
});

describe('classifyCategory', () => {
  it('picks the category with the highest weighted keyword score, case-insensitively', () => {
    expect(classifyCategory('Running GGUF models with llama.cpp', 'on-device inference')).toBe('local-inference');
    expect(classifyCategory('LORA adapters', 'fine-tuning at scale')).toBe('ai-training');
    expect(classifyCategory('Prompt injection defences', 'red teaming results')).toBe('ai-security');
  });

  it('weighs a title match more than a summary match', () => {
    // 'MCP' (agentic, 3) in the title beats 'GGUF' (local, 3) in the summary: 6 vs 3.
    expect(classifyCategory('MCP servers', 'about GGUF')).toBe('agentic-ai');
  });

  it('matches whole words only', () => {
    // "moe" inside "homoerotic" or "ragged" must not hit MoE / RAG.
    expect(classifyCategory('A ragged edge', 'nothing relevant')).toBe('llm-innovation');
    expect(classifyCategory('MoE routing', '')).toBe('llm-innovation');
  });

  it('breaks ties by radar order and falls back to llm-innovation when nothing matches', () => {
    // 'MoE' (llm-innovation, 3) vs 'MCP' (agentic-ai, 3) in the title: radar order puts llm-innovation first.
    expect(classifyCategory('MoE MCP', '')).toBe('llm-innovation');
    expect(classifyCategory('Quarterly update', 'nothing here')).toBe('llm-innovation');
  });
});

describe('extractSummary / plainText', () => {
  it('strips HTML and entities and keeps the first two sentences', () => {
    const raw = '<p>First &amp; best.</p> <p>Second one.</p> Third sentence.';
    expect(plainText(raw)).toBe('First & best. Second one. Third sentence.');
    expect(extractSummary(raw, 'T')).toBe('First & best. Second one.');
  });

  it('caps a long summary and falls back to the title when the description is empty', () => {
    expect(extractSummary('x'.repeat(900), 'T').length).toBeLessThanOrEqual(420);
    expect(extractSummary('  <br/> ', 'The title')).toBe('The title');
  });
});

describe('evidence', () => {
  it('is verified with a benchmark score, a results table or "reproduc"', () => {
    expect(assessEvidence('we hit 62.3% on SWE-bench', 'rss', extractBenchmark('we hit 62.3% on SWE-bench'))).toBe('verified');
    expect(assessEvidence('see the results table', 'rss', null)).toBe('verified');
    expect(assessEvidence('fully reproducible', 'rss', null)).toBe('verified');
  });

  it('is claim for paper sources without signals, unknown otherwise', () => {
    expect(assessEvidence('we study things', 'arxiv', null)).toBe('claim');
    expect(assessEvidence('a paper', 'hf-daily-papers', null)).toBe('claim');
    expect(assessEvidence('a blog post', 'rss', null)).toBe('unknown');
  });
});

describe('maturity', () => {
  it('is research for arXiv/HF papers and production for OpenRouter models', () => {
    expect(assessMaturity('x', 'arxiv', 'research', null)).toBe('research');
    expect(assessMaturity('x', 'hf-daily-papers', 'research', null)).toBe('research');
    expect(assessMaturity('x', 'openrouter-models', 'models-benchmarks', null)).toBe('production');
  });

  it('judges a GitHub repo by licence and stars', () => {
    expect(assessMaturity('1,200 stars, licence MIT', 'github-search', 'agentic', 'MIT')).toBe('production');
    expect(assessMaturity('150 stars', 'github-search', 'agentic', 'MIT')).toBe('beta');
    expect(assessMaturity('5000 stars', 'github-search', 'agentic', null)).toBe('prototype');
  });

  it('reads vendor-blog wording: GA is production, preview is beta, otherwise beta', () => {
    expect(assessMaturity('Now generally available', 'rss', 'frontier', null)).toBe('production');
    expect(assessMaturity('Rolling out GA today', 'rss', 'frontier', null)).toBe('production');
    expect(assessMaturity('Public preview', 'rss', 'frontier', null)).toBe('beta');
    expect(assessMaturity('A post', 'rss', 'frontier', null)).toBe('beta');
    expect(assessMaturity('A post', 'rss', 'research', null)).toBe('research');
  });
});

describe('relevance', () => {
  it('normalises the weighted focus-keyword sum to 0-5', () => {
    expect(relevanceScore('Quarterly update', 'nothing')).toBe(0);
    expect(relevanceScore('Autonomous coding agent in WebContainers', 'runs a local inference sandbox with MCP')).toBe(5);
    const mid = relevanceScore('Notes', 'a workflow with a runtime');
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(5);
  });
});

describe('extraction', () => {
  it('quotes a benchmark name next to a score, in either order, and never invents one', () => {
    expect(extractBenchmark('It scores 62.3% on SWE-bench Verified today')).toContain('62.3%');
    expect(extractBenchmark('SWE-bench: 48%')).toBe('SWE-bench: 48%');
    expect(extractBenchmark('A SWE-bench style problem set without numbers')).toBeNull();
    expect(extractBenchmark('no benchmark at all 99%')).toBeNull();
  });

  it('extracts a GitHub repo from the url or the text, and none when absent', () => {
    expect(extractRepoUrl('https://github.com/acme/tool', '')).toBe('https://github.com/acme/tool');
    expect(extractRepoUrl('https://x.test', 'Code: https://github.com/acme/tool.git.')).toBe('https://github.com/acme/tool');
    expect(extractRepoUrl('https://x.test', 'no repo')).toBeNull();
  });

  it('extracts a known licence only', () => {
    expect(extractLicense('1,200 stars, licence MIT')).toBe('MIT');
    expect(extractLicense('Released under the Apache 2.0 licence')).toBe('Apache 2.0');
    expect(extractLicense('Apache-2.0 licensed')).toBe('Apache-2.0');
    expect(extractLicense('license is whatever')).toBeNull();
  });
});

describe('assessByRules', () => {
  it('always returns a complete, valid item from the candidate\'s own text', () => {
    const item = assessByRules(
      candidate({
        sourceKey: 'github-new-ai-repos',
        url: 'https://github.com/acme/agentd',
        title: 'acme/agentd',
        summary: 'Autonomous agent runtime for the browser. (1,500 stars, Rust, licence MIT)',
      }),
      { now: NOW },
    );
    expect(item).toMatchObject({
      category: 'agentic-ai',
      maturity: 'production',
      license: 'MIT',
      repoUrl: 'https://github.com/acme/agentd',
      whyItMatters: WHY_IT_MATTERS['agentic-ai'],
      corroborations: 0,
    });
    expect(item.relevance).toBeGreaterThanOrEqual(3);
    expect(item.novelty).toBeGreaterThanOrEqual(0);
    expect(item.novelty).toBeLessThanOrEqual(5);
    expect(item.score).toBeGreaterThan(0);
  });

  it('is deterministic: the same input gives the same output', () => {
    const c = candidate({ title: 'Speculative decoding on-device', summary: 'We hit 3.2% on MMLU. More text.' });
    expect(assessByRules(c, { now: NOW })).toEqual(assessByRules(c, { now: NOW }));
  });

  it('falls back to llm-innovation for text that matches nothing', () => {
    expect(assessByRules(candidate({ title: 'Hello', summary: 'World.' }), { now: NOW }).category).toBe('llm-innovation');
  });

  it('raises novelty with corroboration and carries the count', () => {
    const base = assessByRules(candidate(), { now: NOW });
    const corroborated = assessByRules(candidate(), { now: NOW, corroborations: 2 });
    expect(corroborated.corroborations).toBe(2);
    expect(corroborated.novelty).toBeGreaterThan(base.novelty);
  });
});
