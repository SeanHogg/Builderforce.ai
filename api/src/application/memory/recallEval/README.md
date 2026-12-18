# Cloud memory recall eval (MEM-01)

`recallEval.test.ts` runs the production `memory_recall` path, `memoryService.recall`, over a
labeled fixture and gates it against a committed baseline. The path is scope chain → cache →
arms → `rankRecallCandidates` (hybrid fusion with BM25 lexical relevance, then
`dedupeBySpecificity`, then the relevance floor) → `cutRecall`.
Only the store reads are swapped: `inMemoryArmSource` re-states the Drizzle queries of
`dbRecallArmSource` over the fixture. Its header comment lists which production query (file:line)
each branch mirrors.

## Systems

| name | arms | embedder |
|---|---|---|
| `lexical` | the ILIKE arms only | `none` |
| `combined` | ILIKE arms + vector arms | `fixture-bow-v1` (hashed bag of words, 256 dims) |

The fixture embedder is a deterministic stand-in for the production embedder. It is not a model of
it. The eval needs no network, key or LLM.

## Fixture (`fixture.v1.json`)

Tenant 1 is the caller's tenant. It has project 10 (billing service, readable), project 11 (mobile
app, a sibling), agent 7 (readable), agent 8 (a sibling), ticket 500 (readable) and ticket 501 (not
readable). Tenant 2 provides distractors. Each doc's `metadata` holds `tenantId`, `key`,
`importance`, `ageDays` (counted back from 2026-01-01), `origin`, and optionally `expired`,
`superseded` and `qaCache`. `(scope.kind, key)` is unique, because recall returns only that pair.

Case tags:
- `answerable`: a doc that answers the question exists.
- `scope-distractor`: a better lexical match sits outside the caller's scopes.
- `no-answer` / `mem-g001`: the query's words appear in unrelated high-importance docs. Nothing
  should come back.
- `expired` / `superseded` / `qa-cache`: a lapsed, retired or replay-cache row matches the query.
  It must never be returned.

## Labels

Docs are labeled by meaning, never by what the ranker currently returns:
- `3`: the doc answers the question.
- `1`: the doc is related and useful context.
- Unlabelled: the doc is not relevant.

A label may only name a doc the caller can read. Expired, superseded and Q&A-cache docs are never
labeled. When a narrower override (a ticket-scope key) shadows a wider fact, only the override is
labeled.

Changing a label, a doc or a case changes the fixture digest, and the old baseline then refuses to
compare. To change the fixture, bump it to `fixture.v2.json` and `baseline.v2.json`.

## Baseline

```
RECALL_EVAL_WRITE_BASELINE=1 npx vitest run src/application/memory/recallEval/recallEval.test.ts
```

This writes `baseline.v1.json` with `toRecallBaseline(report)`. It holds per-system recall@5,
precision@5, MRR, nDCG@5, no-answer accuracy and mean context tokens. Without the variable, the
test compares against that file and fails on any regression beyond tolerance. Commit a refreshed
baseline only together with the ranking change that moved it.

Every system records its `versions`: the `ranker`, the `embedder` and the `fixture`. A baseline
is therefore attributable to what produced it.

`recall()` does not expose its fused score, so each hit's score is `1/(rank+1)`.

**MEM-G001.** The first v1 baseline (ranker `rankMemoryArms+dedupe+cutRecall`) had no-answer
accuracy 0 and lexical nDCG@5 0.0459: `queryTerms` kept stopwords such as "is" and "the", so
nearly every doc matched the lexical arm, a lexical hit scored its importance alone, and there was
no relevance floor. Ranker `rankMemoryArms+bm25+floor@v2` drops stopwords (`queryTerms`), scores a
lexical hit by normalised BM25 × weight, and keeps a candidate only above
`RECALL_RELEVANCE_FLOORS` (`recallRelevance.ts`, which records the tuning sweep). The committed
`baseline.v1.json` records:

| system | recall@5 | P@5 | MRR | nDCG@5 | no-answer | mean context tokens |
|---|---|---|---|---|---|---|
| `lexical` | 0.7949 | 0.2077 | 0.9038 | 0.8579 | 0.75 | 37.7 |
| `combined` | 0.8077 | 0.2154 | 0.859 | 0.8209 | 0.375 | 80.2 |

Combined no-answer accuracy is 0.375, not 0.75, because the vector floor is a deliberately
conservative 0.3. It is set low so that paraphrase hits from the production embedder are not
dropped. Here it runs against the bag-of-words fixture embedder, whose cosine lets unrelated
facts that share common words clear 0.3, so some no-answer questions get a vector hit back. The
floor stays at 0.3 until it is measured on the production embedder.
