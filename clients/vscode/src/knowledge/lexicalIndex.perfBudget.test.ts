/**
 * PERF BUDGET (deterministic): the memory engine's lexical index builds its postings LAZILY. 2026-12-13: the lexical index rebuilt
 * eagerly (every `set` tokenized), so loading or typing into a large index stalled the host's CPU. Work is counted through a
 * spy on the injectable tokenizer, never timed.
 *
 * Not covered here: the tokenizer's own regex handling (`codeTokenize`) is not exported from `@seanhogg/builderforce-memory`'s
 * public entry points, so a spy cannot reach it from this package; that stays a gap until the engine exports it.
 */

import { describe, expect, it, vi } from "vitest";
import { LexicalIndex } from "@seanhogg/builderforce-memory/retrieval";

const DOCS = 500;

function countingIndex(): { index: LexicalIndex; tokenize: ReturnType<typeof vi.fn> } {
  const tokenize = vi.fn((text: string) => text.toLowerCase().split(/\W+/).filter(Boolean));
  return { index: new LexicalIndex({ tokenize }), tokenize };
}

const fill = (index: LexicalIndex, from = 0, count = DOCS): void => {
  for (let i = from; i < from + count; i++) index.set(`doc-${i}`, `retry policy handler number ${i} for stripe webhook`);
};

describe("regression: the lexical index does not tokenize until the first query", () => {
  it(`adding ${DOCS} documents costs 0 tokenizer calls`, () => {
    const { index, tokenize } = countingIndex();
    fill(index);
    expect(index.size).toBe(DOCS);
    expect(tokenize).not.toHaveBeenCalled();
  });

  it("re-setting and deleting pending documents still costs 0 tokenizer calls", () => {
    const { index, tokenize } = countingIndex();
    fill(index);
    fill(index, 0, 100);
    for (let i = 0; i < 50; i++) index.delete(`doc-${i}`);
    expect(tokenize).not.toHaveBeenCalled();
  });

  it("the first query builds every pending document once (plus the query), and a second query rebuilds nothing", () => {
    const { index, tokenize } = countingIndex();
    fill(index);
    expect(index.search("stripe webhook", 5).length).toBeGreaterThan(0);
    expect(tokenize).toHaveBeenCalledTimes(DOCS + 1);
    tokenize.mockClear();
    index.search("retry policy", 5);
    expect(tokenize).toHaveBeenCalledTimes(1);
  });

  it("after the first build a new document costs exactly one tokenizer call, at the next query", () => {
    const { index, tokenize } = countingIndex();
    fill(index);
    index.search("stripe", 1);
    tokenize.mockClear();
    fill(index, DOCS, 1);
    expect(tokenize).not.toHaveBeenCalled();
    index.search("stripe", 1);
    expect(tokenize).toHaveBeenCalledTimes(2);
  });

  it("the default (code-aware) tokenizer still finds a camelCase identifier by its parts", () => {
    const index = new LexicalIndex();
    index.set("a", "retryPolicy.ts");
    index.set("b", "unrelated.ts");
    expect(index.search("retry policy").map((hit) => hit.id)).toEqual(["a"]);
  });
});
