# MEM — Evermind and Knowledge

**Priority: P1.** Improve agent intelligence and efficiency. Evermind is the persistent intelligence layer; each execution should be faster, cheaper and more accurate than the last.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


The knowledge graph supports execution decisions and is not a separate product. Prioritize retrieval quality, runtime integration and measurable reductions in context consumption over visualization modes.


## Entries

### MEM-01 — Knowledge recall relevance evaluation

```yaml roadmap
id: MEM-01
program: evermind-knowledge
priority: P0
status: planned
arc: make
source: PRD-38
dependencies: []
objective: Knowledge recall relevance evaluation.
acceptance:
  - Run a versioned, labeled recall benchmark and report top-k relevance, scope leaks, p95 latency and context tokens for lexical and combined retrieval.
  - Fail the comparison when an unauthorized source appears. Publish the fixture, metric calculation and baseline revision so the same results can be reproduced.
evidence:
  - CI acceptance results
blocker: null
```

Evaluate production retrieval ports against a fixed set of questions with reviewed source IDs, scoped distractors and no-answer cases. Keep results attributable to the index and embedding versions.

### MEM-02 — Integrate knowledge index into `memory_recall`

```yaml roadmap
id: MEM-02
program: evermind-knowledge
priority: P0
status: in-progress
arc: make
source: PRD-38
dependencies:
  - MEM-01
objective: Integrate knowledge index into `memory_recall`.
acceptance:
  - On a labeled repository, memory_recall returns a relevant index result with its source and revision alongside an eligible memory fact.
  - Empty, stale and offline index paths produce bounded results or an explicit unavailable state. Private and cross-tenant records are filtered before ranking.
evidence:
  - API semantic memory and knowledge-pack tests passed 49 of 49. In-run recall also passed in the 120-test shared agent-run suite.
  - The labeled project recall fixture must still exercise memory_recall with both sources, stale candidates, private sources and budget together.
blocker: null
```

Resolve scope at the recall boundary. Reuse the canonical knowledge query, combine results with memory, deduplicate by source and enforce the caller's context budget.

### MEM-03 — Offline memory persistence

```yaml roadmap
id: MEM-03
program: evermind-knowledge
priority: P0
status: in-progress
arc: make
source: PRD-38
dependencies: []
objective: Offline memory persistence.
acceptance:
  - Write a memory fact with the network disabled, restart the IDE or browser, and recall the fact with the same project and owner scope.
  - On reconnect, retry the same queued write and retain one logical fact. Cover an interrupted write and migration from a prior format.
evidence:
  - VS Code memory journal, scope and compaction tests passed within a 36-test run. The cases include idempotent imports, journal reopen and interrupted journal rename.
  - A network-disabled fact written across browser and IDE restarts still needs an end-to-end reconnect test.
blocker: null
```

Use the platform-specific durable Evermind adapter and an idempotent journal keyed by memory ID. Persist scope and version before acknowledging an offline write.

### MEM-04 — Project and environment knowledge packs

```yaml roadmap
id: MEM-04
program: evermind-knowledge
priority: P1
status: in-progress
arc: make
source: PRD-38
dependencies: []
objective: Project and environment knowledge packs.
acceptance:
  - Create a pack from a project and environment fixture, install it in a permitted workspace and recall each source with provenance.
  - A repeated install updates the version without duplicating sources. Incompatible manifests, traversal paths and unauthorized sources fail validation and leave the active pack usable.
evidence:
  - The 49-test API suite passed scoped pack apply, root import and hardening coverage. The browser's pack recall and item tests passed 8 of 8.
  - An environment-generated pack installed and recalled through the real workspace remains unverified.
blocker: null
```

Describe pack identity, sources, fingerprints and compatibility in a versioned manifest. Stage validation before publishing a pack to the scoped repository index.

### MEM-05 — Shared workforce memory

```yaml roadmap
id: MEM-05
program: evermind-knowledge
priority: P1
status: planned
arc: make
source: PRD-38
dependencies: []
objective: Shared workforce memory.
acceptance:
  - Two workforce members recall one published shared fact after restart, with its original author and evidence intact.
  - A removed member and an unrelated tenant cannot read, write or export the fact. Concurrent retries preserve one logical update.
evidence:
  - CI acceptance results
blocker: null
```

Store shared facts in the workforce scope with explicit membership checks at ingestion, recall and export. Reuse the memory identity and revision controls.

### MEM-06 — Agent-specific private memory

```yaml roadmap
id: MEM-06
program: evermind-knowledge
priority: P1
status: planned
arc: make
source: PRD-38
dependencies: []
objective: Agent-specific private memory.
acceptance:
  - An agent writes and recalls a private fact across restart while a sibling agent and a workforce-level query cannot infer its contents or metadata.
  - Explicit sharing creates a distinct authorized fact with an audit record. Removing the original private fact invalidates its retrieval index entry.
evidence:
  - CI acceptance results
blocker: null
```

Use immutable agent owner IDs as the private store scope and require explicit publication into the workforce store. Apply scope before vector and lexical retrieval.

### MEM-07 — Execution outcome learning

```yaml roadmap
id: MEM-07
program: evermind-knowledge
priority: P1
status: in-progress
arc: make
source: PRD-38
dependencies: []
objective: Execution outcome learning.
acceptance:
  - A verified completion creates one attributable outcome linked to its execution evidence. Retries and low-confidence self-reported completion do not create additional learnings.
  - An authorized subsequent retrieval can cite the outcome after replay, and a different tenant cannot retrieve it.
evidence:
  - The API run outcome suites passed 44 tests in 7 files across validation, write and sync import. A verified outcome still needs a demonstrated Evermind recall with evidence and tenant scoping.
blocker: null
```

**Design.** Subscribe to the durable completion event, project evidence-backed facts with idempotent keys into Evermind, and preserve revision and retention policy metadata.

### MEM-08 — Failure and incident learning

```yaml roadmap
id: MEM-08
program: evermind-knowledge
priority: P1
status: planned
arc: make
source: PRD-38
dependencies: []
objective: Failure and incident learning.
acceptance:
  - A resolved failure creates one redacted learning linked to its incident and approved remediation. Replayed or unresolved incidents do not create new approved learnings.
  - A permitted follow-up search returns the learning with provenance, and redaction excludes credentials and tenant-private data.
evidence:
  - The incident workflow and Evermind indexing need an integration that only emits approved remediation. No replayed or tenant-scoped incident recall has been tested.
blocker: null
```

**Design.** Consume closed incident and execution-failure events into a review queue. Publish the approved record to a scoped Evermind index using the incident ID for deduplication.

### MEM-09 — Incremental knowledge extraction

```yaml roadmap
id: MEM-09
program: evermind-knowledge
priority: P1
status: in-progress
arc: make
source: PRD-38
dependencies: []
objective: Incremental knowledge extraction.
acceptance:
  - Index a reference repo, then edit, rename and delete files. The change refreshes affected rows and removes obsolete rows while unchanged rows keep their previous fingerprint.
  - A failed incremental refresh leaves the last complete revision queryable. A clean full rebuild produces equivalent results for the same tree.
evidence:
  - The agent-tools suite passed 87 of 87 including fingerprint changes, delta retries, tombstones and committed SQLite store behavior.
  - The host index passed 29 tests, including an edited export, renamed file and deleted file in one refresh. The result matched a clean build by digest and lookup. Mid-refresh failure isolation across multiple chunks still needs verification.
blocker: null
```

Drive extraction from path-level deltas and content hashes. Stage per-source changes and advance the index checkpoint only when the batch commits.

### MEM-10 — RepoMap and deterministic code intelligence

```yaml roadmap
id: MEM-10
program: evermind-knowledge
priority: P1
status: in-progress
arc: make
source: PRD-38
dependencies: []
objective: RepoMap and deterministic code intelligence.
acceptance:
  - Build RepoMap from the same fixture twice and compare symbols, links and ordering independent of file traversal order. Cover duplicate names and ignored paths.
  - Run lookup after a changed-file update and check exact symbol, path, revision and line evidence from both IDE and browser.
evidence:
  - The code package passed 209 of 209 and its typecheck passed after canonicalizing RepoGraphBuilder serialization. A duplicate-symbol fixture builds the same graph from forward and reverse listings.
  - Browser and IDE lookup parity after an incremental edit remains unverified.
blocker: null
```

Use the shared deterministic analyzer to normalize workspace paths, select symbols and build the graph. Have each host provide file access and delegate ranking to the shared code.

### MEM-11 — Context freshness and contradiction detection

```yaml roadmap
id: MEM-11
program: evermind-knowledge
priority: P1
status: in-progress
arc: make
source: PRD-38
dependencies: []
objective: Context freshness and contradiction detection.
acceptance:
  - Stale facts exceeding their source-specific freshness budget are flagged or excluded on recall. A newer authoritative revision supersedes its prior fact.
  - Two contradictory sources of equal authority produce a visible ambiguity with pointers to both sources on document and code fixtures.
evidence:
  - The gateway cache suites passed 44 tests and exercised project facts revision and file anchor invalidation. Recall-time freshness limits and contradiction handling on code facts remain open.
blocker: null
```

**Design.** Carry source revision, observation and authority in indexed facts. Run deterministic stale and conflict checks at recall and enqueue index refresh against the current source.

### MEM-12 — Incremental transcript summarization

```yaml roadmap
id: MEM-12
program: evermind-knowledge
priority: P1
status: in-progress
arc: make
source: PRD-38
dependencies: []
objective: Incremental transcript summarization.
acceptance:
  - With a bounded transcript budget, summarize old turns and preserve recent messages, tool-call/result pairs and the user's active objective.
  - On successive compaction and restart, retain one summary of each covered segment. A failed summary preserves the original transcript and resumes without losing or duplicating turns.
evidence:
  - The shared agent-run suite passed 120 of 120 including compaction, transcript packing and failed summary handling.
  - A real host restart after an interrupted compaction write and cursor reconciliation remains unverified.
blocker: null
```

Use shared compaction with a persisted transcript cursor, summary lineage and a bounded recent window. Commit the cursor only after the replacement is durable.

### MEM-13 — Knowledge portability between environments

```yaml roadmap
id: MEM-13
program: evermind-knowledge
priority: P1
status: in-progress
arc: make
source: PRD-38
dependencies: []
objective: Knowledge portability between environments.
acceptance:
  - Export an authorized pack from the IDE and import it in the browser, preserving IDs, revision, source links and retrieval results.
  - An incompatible format, bad checksum or undeclared destination scope fails before publishing any imported records.
evidence:
  - API pack import, root policy and hardening tests passed in the 49-test API suite. The agent-tools delta pack and commit suite passed within the 87-test group.
  - An IDE-exported pack imported and recalled in the browser end to end remains unverified.
blocker: null
```

Reuse the pack manifest and validate each source, checksum and visibility before staging import. Keep host credentials and filesystem paths outside the archive.

### MEM-14 — Knowledge graph visualization improvements

```yaml roadmap
id: MEM-14
program: evermind-knowledge
priority: P2
status: planned
arc: make
source: PRD-38
dependencies: []
objective: Knowledge graph visualization improvements.
acceptance:
  - For a fixture with cycles and shared dependencies, the graph can search, filter and inspect nodes with their source links and revisions.
  - Keyboard users can reach equivalent information in the node list. Missing and unauthorized nodes cannot be inspected and do not break rendering.
evidence:
  - CI acceptance results
blocker: null
```

Use the canonical knowledge graph projection for the graph and the list. Limit layout work to the visible bounded subset and reuse the selected-node inspector.
