# Knowledge host memory: an incremental plan (AE-G077)

Status: approved 2026-12-02; in implementation. Wave 1: Phases 0+1, 2 and 5. Wave 2: Phases 3 and 4. Code and tests are written, none of it is compiled or run, and it stops for the user's review.

## 1. What happened

On 2026-12-02 at 21:01:46 the user pressed **Review** in the Visualizer on `c:\code\agentic` (root `vscode:f-93e05ed08ccc007b`, 26,166 files). The review never finished, and VS Code restarted its extension host.

The evidence:

| Source | What it shows |
|---|---|
| Crashpad dump `a9c80cc6…` (crash keys) | `OOM error in V8: CALL_AND_RETRY_LAST Allocation failed - JavaScript heap out of memory` on the extension host's **main** thread (`node.CrUtilityMain`). 2.32 GB of heap was in use, 2.09 GB of it old space, against a 4.39 GB limit. The last-resort GC freed almost nothing (2217.5 → 2217.1 MB), so this was retained data, not a spike. |
| Crashpad dump `d3806e08…` (12:57 the same day) | The same failure after 6.2 hours of uptime, with 2.5 GB retained. The Visualizer was not open, so this is not a Review-only bug. |
| Run record `.builderforce/knowledge/runs/mx6wock3-xf9vzy.json` | The plan step covered 26,166 of 26,166 files with 0 changed. `analyse` then sat at 0/1 for 150 s. `hostLag.maxMs` was 26,105 and `saveMsMax` was 25,124 (25 s to save a 404-byte file), the signature of a GC-bound host. |
| workspaceState `l3InFlight.vscode:f-93e05ed08ccc007b` | Still set (`startedAt` 20:59:19, `sha: null`). The L3 worker was running when the host died, and its result never arrived. |
| Live host after the restart (pid 35504) | 3.87 GB private memory, idle and flat with no review running. A full-memory dump of it, analysed and then deleted, held about 4.5 million strings shaped like `src:vscode:f-93e05ed08ccc007b::<folder>/<path>`. The `<folder>` values are 15 repo clones that **no longer exist** (`bf-wc-green/`, `bf-clean/`, `bf-vsix-215/`, `wc-kernel-verification/`, …), about 40 MB of characters per clone before object overhead. |
| `.builderforce/cache/knowledge/index.sqlite` | 3.87 GB. `extracted` holds 85,978 rows and 3.5 GB of JSON, and is never collected. 1,678 of the first 3,000 rows reference the deleted clones. `fact_object` is 97 MB (about 190 MB once parsed). |
| `local-first-v4.journal` (chat store) | 126 MB in the main journal, about 200 MB once parsed. `usage` (34,536 rows) and `project-data-snapshot` (31 MB) sit in the main journal, with 355 MB more in partitions. It holds no knowledge keys. |

**Diagnosis.** The extension host keeps whole-repository state on one JavaScript heap: the chat store, the fact graph plus a second raw copy, the knowledge index, the view's graph payloads, and knowledge for folders that were deleted long ago. All of it is loaded in full and never released. A review of an unchanged 26k-file tree then adds more full-tree work on the same thread (the tree fingerprint for a root that is not a git repository, `full()` ports, the L3 result, a second view load). The heap crosses about 2.3 GB, one large allocation fails, and the host dies. The `analyse` stall is the AE-G074 symptom coming back: the root has no git sha, so no cached analysis is reused.

**Not yet attributed:** which in-memory structure holds the stale `src:` keys. They are not in the chat store, the `.idx`, `last-seen`, or the current SQLite manifests. The likely holder is the replicated store's read-through snapshot (facts and relations pulled from the platform: the local `fact` and `relation` tables are empty while the view shows 4,251 nodes) or the `knownKeys` cache. Phase 0 settles this by measurement before anything is changed for it.

## 2. End state: the rules every phase enforces

1. **Work proportional to the change, never to the repository.** An unchanged tree reviews in seconds. One saved file costs O(that file and its import neighbours).
2. **Nothing whole-tree stays on the host's main heap.** Repository-scale data stays on disk (SQLite) and is read by key or by a bounded page. Graph builds run in workers and stream bounded patches.
3. **Knowledge of a path that no longer exists is retired.** That covers a deleted folder or clone and a nested repository (a folder with its own `.git`, which is its own root).
4. **Caches are bounded and collected.** Every store has a size or reference rule and a sweep.
5. **The host is never the thing that dies.** Heavy work passes a heap-budget admission check. When over budget it waits or fails with a stated reason, the same `failed` path every review failure already takes.
6. **Every heavy operation reports its own cost.** The heap delta and the longest main-thread stall go to the persisted `knowledge.log` and Copy diagnostics, so the next regression names itself without anyone pasting a log.

## 3. Phases

Each phase lists its files, its seam, and its done-check. Tests follow the 2026-11-28 rule: unit tests for new helpers, one `regression:` test per changed behaviour, and existing tests unchanged. Opus reviews phases 2, 3 and 5 (storage formats and cross-package changes); Sonnet reviews the rest.

### Phase 0: measure (lands first; small)

- **Heap cost per operation.** A new `clients/vscode/src/diagnostics/heapCost.ts` exposes ONE wrapper, `withHeapCost(op, fn)`. It reads `v8.getHeapStatistics()` before and after and samples event-loop lag during the call. It logs `op heapUsed=… delta=… lagMax=…` to the rolling `knowledge.log` (`knowledge/knowledgeRollingLog.ts`) and to the journal (`knowledgeJournal.ts`). It wraps view `load`, review `plan`/`run`, each run phase, `FactIndex.restore`/`sync`, the replicated store load and `sharedAnalysis`. It replaces the ad-hoc `lagMax` fields in `knowledgeLoadTrace.ts` (DRY).
- **Heap snapshot on the way down.** Call `v8.setHeapSnapshotNearHeapLimit(1)` at activation, with snapshots written to global storage under `heap/`. Electron refuses an external inspector, so this is the only way to get retainers from a dying host. Add a command, `builderforce.diagnostics.writeHeapSnapshot`, for an on-demand snapshot, and list the newest snapshot path in Copy diagnostics.
- **A host heap line** in Copy diagnostics (`loadTrace` answer): used, limit, and the five largest `heapCost` deltas of the session.
- **Done-check:** after Phase 0 ships, one Review on this root produces a log that names which operation holds the `src:` keys. Phases 1 to 4 are confirmed or re-aimed against that log before they are coded.

### Phase 1: the host survives (admission and crash outcome)

- **Admission.** A new `knowledge/hostHeapBudget.ts` provides `admitHeavy(op): Admission`. It reads used heap against a budget of 1.6 GB (the observed failure point is about 2.3 GB, below the nominal limit). Callers are review `start`, the background indexer's passes (`indexScheduler.ts`), the L3 gate (`l3Gate.ts`) and view `load`. Over budget, a review fails through the existing `logReviewFailure` path with the code `host_memory_low` (wording through `vscode.l10n`, all locales). A background pass is deferred, not run. This is ONE gate: no caller computes its own threshold.
  - **As built (deviation):** the ordinary view load is not gated, because it now runs in the graph worker and only forwards bounded parts; gating it would block the Visualizer for no heap saving. Only the pack-load branch is gated (`assertHostMemoryResampled("pack.load")`, resampled after 250 ms, post-GC figure preferred). `review.start` keeps the single-sample `admitHeavy`. The budget is the setting `builderforce.knowledge.hostHeapBudgetMB` (default 1600). A deferred indexer or L3 pass shows `deferred: "memory"` in the index status.
- **Crash outcome.** At activation, a leftover `l3InFlight` sentinel is converted to a quarantine. Today the next `begin` overwrites it; `l3Quarantined` was `[]` after this crash. A run record that is still running and whose host died reads back as `interrupted` with the cause `host-stopped`, which comes from the same sentinel (`reviewRunStore.ts`), so the Run panel says why the review never finished.
- **Done-check:** with the budget lowered to 200 MB in a test, Review returns `host_memory_low` and the host stays up. A `regression:` test covers the sentinel to quarantine conversion and the interrupted cause.

### Phase 2: stop holding knowledge of deleted paths (Opus review: storage)

- **Retire on listing.** The plan already removes paths the fresh walk no longer lists, but only those in the manifest it diffs. Extend the plan's `removed` to every stored key under the root whose path is not in the listing: facts, relations, `knownKeys`, index entries, and the replicated store's pulled rows. Seam: `planKnowledgeReviewDetail` (`@builderforce/agent-tools/knowledge`) and memory's `retire`. No new pass.
- **Nested repositories.** The walk skips any folder that has its own `.git` below the root and reports it in `skippedFolders` as `nested-repo`, so a clone dropped into the workspace is never reviewed as part of its parent. Seam: the `FsDirectorySource` walk, which already owns `skippedFolders`.
- **Collect `extracted`.** Every extract row carries the content hash it was made from (its key). After a review, rows whose hash no listed file or kept analysis references are deleted in bounded batches (`sqliteRows.ts`, `writeChange` deletes plus a sweep entry point). The analysis keep-set is the analysis manifest's retained keys. Run once at activation and after each review. Expected: 3.5 GB down to the live set.
- **Done-check:** on this root, after one review, zero `src:` keys reference a missing folder (asserted by a census in Phase 0's diagnostics line), and `index.sqlite` shrinks after `VACUUM` runs in the idle scheduler. One `regression:` test each for deleted-folder retirement, the nested-`.git` skip, and the `extracted` sweep keep-set.

### Phase 3: incremental review of an unchanged tree (Opus review: cross-package)

- **Tree key without a full scan.** For a root git cannot name, `workspaceAnalysisKey` hashes the tree on the main thread (the 28 s before the L3 worker started). Use the plan's own manifest digest instead: the plan has already hashed every file, so the key is that digest plus the partitions. It costs O(1) after the plan. Seam: `l3SharedAnalysis.ts` passes `plan.digest` into `workspaceAnalysisKey`. Nothing else computes a tree identity (DRY with the plan).
- **0 changed files means no L3 run.** An unchanged digest is a cache hit on disk (the on-disk L3 cache, `indexerL3Binding`) even after a restart. The analysis row closes at once with `reused`. This closes the AE-G074 recurrence for non-git roots.
- **Analyzer output by delta.** `storeAnalysed` (`reviewAnalyse.ts`, memory) writes only extracts whose hash is new. Rows the plan already holds are not rewritten.
- **`full()` ports on demand.** The symbol index, judge and knowledge index are opened when the first changed file needs them, not at `plan()` (`reviewPortsFor.ts`). A 0-change review opens none of them.
- **Done-check:** a re-review of this unchanged root finishes in under 15 s, with a heap delta under 50 MB and no main-thread stall over 500 ms, read from the Phase 0 log. A memory `regression:` test asserts that a 0-change review calls no analyzer and no symbol or index port.

### Phase 4: incremental fact graph and view

- **One copy of facts.** `FactIndex` keeps the raw facts per path and derives the resolved form on demand, instead of holding the restored graph's resolved objects and a full `unresolveFileFacts` copy (`factIndex.ts`). `unsaved` holds paths and sequence numbers, not `FactChange` objects. Restore streams `fact_object` rows in pages, not one array (`factGraphStore.ts`).
- **A listing change re-resolves only what it can move.** When paths are added or removed, re-resolve the files whose unresolved imports could match them (an index of unresolved specifier to importers), not every file (`apply(…, reresolveAll)`).
- **View load is a patch, not a rebuild.** The graph worker keeps the built graph per root and answers a reopen with its version. The host forwards the worker's bounded parts straight to the webview and never assembles the 11 MB payload on its heap (`knowledgeLive.ts`, `livePatch.ts`, `graphWorker.ts`). `last-seen` is written by the worker as a delta (today it is a 9.3 MB full rewrite taking 3 to 20 s).
- **Done-check:** opening the Visualizer twice on this root costs under 50 MB of host heap and under 500 ms of main-thread stall the second time. Tests cover partial re-resolution (`regression:`), paged restore, and the worker version answer.

### Phase 5: chat store footprint (Opus review: storage format)

- **Move `usage` and `project-data-snapshot` into partitions** that load on demand (the v4 partition mechanism already exists: `localFirstPartitionedStorage.ts`, `localFirstPartitionNames.ts`). The main journal keeps chats, tickets and executions. Usage older than the retention window is folded into daily aggregates.
- **Done-check:** the main journal parses to under 60 MB of heap, measured by the Phase 0 activation line. Existing local-first tests run unchanged, and one migration `regression:` test is added.

## 4. Order and hand-off

Phase 0, then Phase 1 (together, one Sonnet pass), then a check of the Phase 0 log on this root. If the stale-key holder is not the replicated store, Phase 2 is re-aimed. Phases 2 and 3 follow in parallel (disjoint packages), then Phases 4 and 5. One combined review after all phases ([[one-review-after-all-items]]). No compile or test runs until the user calls for review (strategy of 2026-11-28).
