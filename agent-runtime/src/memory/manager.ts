import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import {
  findSqliteMemoryChunkFileHash,
  listChunks,
} from "@builderforce/agent-tools/node-code-index/sqlite-memory";
import { bm25Search } from "@seanhogg/builderforce-memory/retrieval";
import { type FSWatcher } from "chokidar";
import {
  resolveAgentConfig,
  resolveAgentDir,
  resolveAgentWorkspaceDir,
} from "../agents/agent-scope.js";
import type { ResolvedMemorySearchConfig } from "../agents/memory-search.js";
import { resolveMemorySearchConfig } from "../agents/memory-search.js";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import { logCaughtError, logRejection } from "../logger.js";
import { createSubsystemLogger } from "../logging/subsystem.js";
import { queryComparable } from "./embedding-revision.js";
import {
  createEmbeddingProvider,
  type EmbeddingProvider,
  type EmbeddingProviderResult,
  type GeminiEmbeddingClient,
  type BearerEmbeddingClient,
} from "./embeddings.js";
import { bm25RankToScore, buildFtsQuery, mergeHybridResults } from "./hybrid.js";
import { hashText, normalizeExtraMemoryPaths, readWorkspaceMemoryFile } from "./internal.js";
import { MemoryManagerEmbeddingOps } from "./manager-embedding-ops.js";
import { searchKeyword, searchVector } from "./manager-search.js";
import { modelStorePath, startFromEarlierStore } from "./model-store.js";
import { extractKeywords } from "./query-expansion.js";
import {
  buildSessionEntry,
  listSessionFilesForAgent,
  sessionPathForFile,
} from "./session-files.js";
import type {
  MemoryEmbeddingProbeResult,
  MemoryProviderStatus,
  MemorySearchManager,
  MemorySearchResult,
  MemorySource,
  MemorySyncProgressUpdate,
} from "./types.js";
const SNIPPET_MAX_CHARS = 700;
const VECTOR_TABLE = "chunks_vec";
const FTS_TABLE = "chunks_fts";
const EMBEDDING_CACHE_TABLE = "embedding_cache";
const BATCH_FAILURE_LIMIT = 2;
const LEXICAL_WARMUP_BUDGET_MS = 200;

const log = createSubsystemLogger("memory");

const INDEX_CACHE = new Map<string, MemoryIndexManager>();

/** Isolate derived note corpora from one another in the runtime's existing private state directory. */
function lexicalNotesPath(storePath: string, workspaceDir: string, extraPaths: string[], sessionAgent?: string): string {
  const { dir, name, ext } = path.parse(storePath);
  const grantedRoots = normalizeExtraMemoryPaths(workspaceDir, extraPaths).sort();
  const roots = sessionAgent ? [workspaceDir, grantedRoots, sessionAgent] : [workspaceDir, grantedRoots];
  const scope = hashText(JSON.stringify(roots)).slice(0, 24);
  return path.join(dir, `${name}.notes-${scope}${ext || ".sqlite"}`);
}

export class MemoryIndexManager extends MemoryManagerEmbeddingOps implements MemorySearchManager {
  private readonly cacheKey: string;
  protected readonly cfg: BuilderForceAgentsConfig;
  protected readonly agentId: string;
  protected readonly workspaceDir: string;
  protected readonly settings: ResolvedMemorySearchConfig;
  protected readonly scopeKey: string;
  private readonly verifySharedStore: boolean;
  protected provider: EmbeddingProvider | null;
  private readonly requestedProvider: "openai" | "local" | "gemini" | "voyage" | "auto";
  protected fallbackFrom?: "openai" | "local" | "gemini" | "voyage";
  protected fallbackReason?: string;
  private readonly providerUnavailableReason?: string;
  protected openAi?: BearerEmbeddingClient;
  protected gemini?: GeminiEmbeddingClient;
  protected voyage?: BearerEmbeddingClient;
  protected batch: {
    enabled: boolean;
    wait: boolean;
    concurrency: number;
    pollIntervalMs: number;
    timeoutMs: number;
  };
  protected batchFailureCount = 0;
  protected batchFailureLastError?: string;
  protected batchFailureLastProvider?: string;
  protected batchFailureLock: Promise<void> = Promise.resolve();
  protected db: DatabaseSync;
  protected readonly sources: Set<MemorySource>;
  protected providerKey: string;
  protected readonly cache: { enabled: boolean; maxEntries?: number };
  protected readonly vector: {
    enabled: boolean;
    available: boolean | null;
    extensionPath?: string;
    loadError?: string;
    dims?: number;
  };
  protected readonly fts: {
    enabled: boolean;
    available: boolean;
    loadError?: string;
  };
  protected vectorReady: Promise<boolean> | null = null;
  protected watcher: FSWatcher | null = null;
  protected watchTimer: NodeJS.Timeout | null = null;
  protected sessionWatchTimer: NodeJS.Timeout | null = null;
  protected sessionUnsubscribe: (() => void) | null = null;
  protected intervalTimer: NodeJS.Timeout | null = null;
  protected closed = false;
  protected dirty = false;
  protected sessionsDirty = false;
  protected sessionsDirtyFiles = new Set<string>();
  protected sessionPendingFiles = new Set<string>();
  protected sessionDeltas = new Map<
    string,
    { lastSize: number; pendingBytes: number; pendingMessages: number }
  >();
  private sessionWarm = new Set<string>();
  private syncing: Promise<void> | null = null;
  private syncProgress: {
    listeners: Set<(value: MemorySyncProgressUpdate) => void>;
    latest: MemorySyncProgressUpdate | undefined;
    forced: boolean;
  } | undefined;

  static async get(params: {
    cfg: BuilderForceAgentsConfig;
    agentId: string;
    purpose?: "default" | "status";
  }): Promise<MemorySearchManager | null> {
    const { cfg, agentId } = params;
    const settings = resolveMemorySearchConfig(cfg, agentId);
    if (!settings) {
      return null;
    }
    const workspaceDir = resolveAgentWorkspaceDir(cfg, agentId);
    const key = `${agentId}:${workspaceDir}:${JSON.stringify(settings)}`;
    const existing = INDEX_CACHE.get(key);
    if (existing) {
      return existing;
    }
    const providerResult = await createEmbeddingProvider({
      config: cfg,
      agentDir: resolveAgentDir(cfg, agentId),
      provider: settings.provider,
      remote: settings.remote,
      model: settings.model,
      fallback: settings.fallback,
      local: settings.local,
    });
    const opened = INDEX_CACHE.get(key);
    if (opened) return opened;
    const configured = [
      cfg.agents?.defaults?.memorySearch,
      resolveAgentConfig(cfg, agentId)?.memorySearch,
    ];
    const verifySharedStore = configured.some((setting) => setting?.store?.path);
    // A missing provider cannot identify its model database. Keep opted-in transcript
    // search in an agent-scoped lexical store without modifying that database.
    const sessions = settings.sources.includes("sessions");
    const isolatedNotes =
      !providerResult.provider &&
      (sessions || (settings.query.hybrid.enabled && !verifySharedStore));
    const configuredPath = settings.store.path;
    const storePath = isolatedNotes
      ? lexicalNotesPath(configuredPath, workspaceDir, settings.extraPaths, sessions ? agentId : undefined)
      : modelStorePath(configuredPath, providerResult.provider);
    if (!isolatedNotes) startFromEarlierStore(configuredPath, storePath);
    const effectiveSettings = { ...settings, store: { ...settings.store, path: storePath } };
    const manager = new MemoryIndexManager({
      cacheKey: key,
      cfg,
      agentId,
      workspaceDir,
      settings: effectiveSettings,
      verifySharedStore,
      providerResult,
      purpose: params.purpose,
    });
    INDEX_CACHE.set(key, manager);
    return manager;
  }

  private constructor(params: {
    cacheKey: string;
    cfg: BuilderForceAgentsConfig;
    agentId: string;
    workspaceDir: string;
    settings: ResolvedMemorySearchConfig;
    verifySharedStore: boolean;
    providerResult: EmbeddingProviderResult;
    purpose?: "default" | "status";
  }) {
    super();
    this.cacheKey = params.cacheKey;
    this.cfg = params.cfg;
    this.agentId = params.agentId;
    this.workspaceDir = params.workspaceDir;
    this.settings = params.settings;
    this.verifySharedStore = params.verifySharedStore;
    this.scopeKey = hashText(
      JSON.stringify([
        params.agentId,
        params.workspaceDir,
        normalizeExtraMemoryPaths(params.workspaceDir, params.settings.extraPaths).sort(),
        [...params.settings.sources].sort(),
      ]),
    );
    this.provider = params.providerResult.provider;
    this.requestedProvider = params.providerResult.requestedProvider;
    this.fallbackFrom = params.providerResult.fallbackFrom;
    this.fallbackReason = params.providerResult.fallbackReason;
    this.providerUnavailableReason = params.providerResult.providerUnavailableReason;
    this.openAi = params.providerResult.openAi;
    this.gemini = params.providerResult.gemini;
    this.voyage = params.providerResult.voyage;
    this.sources = new Set(params.settings.sources);
    this.db = this.openDatabase();
    this.providerKey = this.computeProviderKey();
    this.cache = {
      enabled: params.settings.cache.enabled,
      maxEntries: params.settings.cache.maxEntries,
    };
    this.fts = { enabled: params.settings.query.hybrid.enabled, available: false };
    this.ensureSchema();
    this.vector = {
      enabled: params.settings.store.vector.enabled,
      available: null,
      extensionPath: params.settings.store.vector.extensionPath,
    };
    const meta = this.readMeta();
    if (meta?.vectorDims) {
      this.vector.dims = meta.vectorDims;
    }
    this.ensureWatcher();
    this.ensureSessionListener();
    this.ensureIntervalSync();
    const statusOnly = params.purpose === "status";
    this.dirty = this.sources.has("memory") && (!statusOnly || meta?.scopeKey !== this.scopeKey);
    this.sessionsDirty = !this.provider && this.sources.has("sessions");
    this.batch = this.resolveBatchConfig();
  }

  async warmSession(sessionKey?: string): Promise<void> {
    if (!this.settings.sync.onSessionStart) {
      return;
    }
    const key = sessionKey?.trim() || "";
    if (key && this.sessionWarm.has(key)) {
      return;
    }
    void this.sync({ reason: "session-start" }).catch((err) => {
      log.warn(`memory sync failed (session-start): ${String(err)}`);
    });
    if (key) {
      this.sessionWarm.add(key);
    }
  }

  async search(
    query: string,
    opts?: {
      maxResults?: number;
      minScore?: number;
      sessionKey?: string;
    },
  ): Promise<MemorySearchResult[]> {
    void this.warmSession(opts?.sessionKey);
    if (this.settings.sync.onSearch && (this.dirty || this.sessionsDirty)) {
      void this.sync({ reason: "search" }).catch((err) => {
        log.warn(`memory sync failed (search): ${String(err)}`);
      });
    }
    const cleaned = query.trim();
    if (!cleaned) {
      return [];
    }
    const minScore = opts?.minScore ?? this.settings.query.minScore;
    const maxResults = opts?.maxResults ?? this.settings.query.maxResults;
    const hybrid = this.settings.query.hybrid;
    const candidates = Math.min(
      200,
      Math.max(1, Math.floor(maxResults * hybrid.candidateMultiplier)),
    );

    // FTS-only mode: no embedding provider available
    if (!this.provider) {
      if (!this.fts.enabled) {
        return [];
      }

      await this.waitForLexicalWarmup();
      const scopeAtSearch = this.readMeta()?.scopeKey;

      const matches = await this.searchText(cleaned, candidates);
      const merged = (await this.scopedMatches(matches, scopeAtSearch))
        .toSorted((a, b) => b.score - a.score)
        .filter((entry) => entry.score >= minScore)
        .slice(0, maxResults);

      return merged;
    }

    const scopeAtSearch = this.readMeta()?.scopeKey;
    // Vectors of another embedding revision wait for the sync that replaces them; until then the text matches answer.
    // A sync can replace either side while a query is awaiting its vector.
    const { provider, db } = this;
    const unchanged = () => this.provider === provider && this.db === db;
    const stored = this.readMeta();
    let comparable = stored?.provider !== "none" && await queryComparable(
      this.provider.engine,
      (revision) => this.computeProviderKey(revision),
      stored?.providerKey,
    );
    const keywordResults = hybrid.enabled && comparable && unchanged()
      ? await this.searchKeyword(cleaned, candidates).catch(() => [])
      : [];
    let queryVec: number[] = [];
    if (comparable && unchanged()) {
      try {
        queryVec = await this.embedQueryWithTimeout(cleaned);
      } catch (error) {
        if (!provider.engine || provider.id !== "local") throw error;
        log.warn("local query embedding unavailable, using keyword search", { reason: String(error) });
        comparable = false;
      }
    }
    comparable = comparable && unchanged();
    const hasVector = comparable && queryVec.some((v) => v !== 0);
    const vectorResults = hasVector
      ? await this.searchVector(queryVec, candidates).catch(() => [])
      : [];

    comparable = comparable && unchanged();
    if (!hybrid.enabled || !comparable) {
      // Texts alone are ranked as they are without a provider: the hybrid weights would push them under the minimum score.
      const found = comparable ? vectorResults : await this.searchText(cleaned, candidates);
      const scoped = await this.scopedMatches(found, scopeAtSearch);
      return scoped
        .toSorted((a, b) => b.score - a.score)
        .filter((entry) => entry.score >= minScore)
        .slice(0, maxResults);
    }

    const allowedIds = new Set(
      (await this.scopedMatches([...vectorResults, ...keywordResults], scopeAtSearch)).map(
        (entry) => entry.id,
      ),
    );
    const merged = await this.mergeHybridResults({
      vector: vectorResults.filter((entry) => allowedIds.has(entry.id)),
      keyword: keywordResults.filter((entry) => allowedIds.has(entry.id)),
      vectorWeight: hybrid.vectorWeight,
      textWeight: hybrid.textWeight,
      mmr: hybrid.mmr,
      temporalDecay: hybrid.temporalDecay,
    });

    return merged.filter((entry) => entry.score >= minScore).slice(0, maxResults);
  }

  /** The text matches of `query`'s keywords, each chunk once with its best score. */
  private async searchText(
    query: string,
    candidates: number,
  ): Promise<Array<MemorySearchResult & { id: string }>> {
    // Extract keywords for better FTS matching on conversational queries
    // e.g., "that thing we discussed about the API" → ["discussed", "API"]
    const keywords = extractKeywords(query);
    const searchTerms = keywords.length > 0 ? keywords : [query];

    // Search with each keyword and merge results. Without FTS, every term ranks the same
    // stored rows, so the table is read (and each embedding parsed) once per search.
    const stored = this.fts.available
      ? undefined
      : listChunks({ db: this.db, sourceFilter: this.buildSourceFilter() });
    const resultSets = await Promise.all(
      searchTerms.map((term) =>
        stored
          ? this.searchStoredText(term, candidates, stored)
          : this.searchKeyword(term, candidates).catch(() => []),
      ),
    );

    // Merge and deduplicate results, keeping highest score for each chunk
    const seenIds = new Map<string, (typeof resultSets)[0][0]>();
    for (const results of resultSets) {
      for (const result of results) {
        const existing = seenIds.get(result.id);
        if (!existing || result.score > existing.score) {
          seenIds.set(result.id, result);
        }
      }
    }
    return [...seenIds.values()];
  }

  /** Legacy rows and explicit shared stores are authorized against their current source text. */
  private async scopedMatches<T extends MemorySearchResult & { id: string }>(
    hits: T[],
    scopeAtSearch: string | undefined,
  ): Promise<T[]> {
    const verifyAll =
      this.verifySharedStore ||
      scopeAtSearch !== this.scopeKey ||
      this.readMeta()?.scopeKey !== this.scopeKey;
    const verifySessions = !this.provider && this.sources.has("sessions");
    if (!verifyAll && !verifySessions) return hits;
    const validated = new Map<string, Promise<string | undefined>>();
    let sessions: Promise<Map<string, string>> | undefined;
    const getHash = async ({ path, source }: T): Promise<string | undefined> => {
      if (source === "memory") {
        const note = await readWorkspaceMemoryFile(this.workspaceDir, this.settings.extraPaths, {
          relPath: path,
        });
        return hashText(note.text);
      }
      sessions ??= listSessionFilesForAgent(this.agentId).then(
        (files) => new Map(files.map((file) => [sessionPathForFile(file), file])),
      );
      const transcript = (await sessions).get(path);
      return transcript ? (await buildSessionEntry(transcript))?.hash : undefined;
    };
    const grants = await Promise.all(
      hits.map(async (hit) => {
        if (!verifyAll && hit.source !== "sessions") return true;
        const source = `${hit.source}:${hit.path}`;
        let hash = validated.get(source);
        if (!hash) {
          hash = getHash(hit).catch((err) => {
            logCaughtError("memory", err, "debug", "hash source for hit validation");
            return undefined;
          });
          validated.set(source, hash);
        }
        const actual = await hash;
        try {
          return Boolean(actual && findSqliteMemoryChunkFileHash(this.db, hit.id) === actual);
        } catch {
          return false;
        }
      }),
    );
    return hits.filter((_hit, index) => grants[index]);
  }

  private searchStoredText(
    query: string,
    limit: number,
    chunks: ReturnType<typeof listChunks>,
  ): Array<MemorySearchResult & { id: string; textScore: number }> {
    const byId = new Map(chunks.map((chunk) => [chunk.id, chunk]));
    const hits = bm25Search(
      query,
      chunks.map(({ id, text }) => ({ id, text })),
    );
    const best = hits[0]?.score;
    if (!best) return [];
    return hits.slice(0, limit).map(({ id, score }) => {
      const chunk = byId.get(id)!;
      const relativeScore = score / best;
      return {
        id,
        path: chunk.path,
        startLine: chunk.startLine,
        endLine: chunk.endLine,
        snippet: chunk.text.slice(0, SNIPPET_MAX_CHARS),
        score: relativeScore,
        textScore: relativeScore,
        source: chunk.source as MemorySource,
      };
    });
  }

  private async waitForLexicalWarmup(): Promise<void> {
    if (!this.syncing) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.syncing.catch(logRejection("memory", "await sync during lexical warmup")),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, LEXICAL_WARMUP_BUDGET_MS);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async searchVector(
    queryVec: number[],
    limit: number,
  ): Promise<Array<MemorySearchResult & { id: string }>> {
    // This method should never be called without a provider
    if (!this.provider) {
      return [];
    }
    const results = await searchVector({
      db: this.db,
      vectorTable: VECTOR_TABLE,
      providerModel: this.provider.model,
      queryVec,
      limit,
      snippetMaxChars: SNIPPET_MAX_CHARS,
      ensureVectorReady: async (dimensions) => await this.ensureVectorReady(dimensions),
      sourceFilterVec: this.buildSourceFilter("c"),
      sourceFilterChunks: this.buildSourceFilter(),
    });
    return results.map((entry) => entry as MemorySearchResult & { id: string });
  }

  private buildFtsQuery(raw: string): string | null {
    return buildFtsQuery(raw);
  }

  private async searchKeyword(
    query: string,
    limit: number,
  ): Promise<Array<MemorySearchResult & { id: string; textScore: number }>> {
    if (!this.fts.enabled || !this.fts.available) {
      return [];
    }
    const sourceFilter = this.buildSourceFilter();
    // FTS-only mode (no provider) searches all models. Otherwise the texts are the stored index's, which may be another
    // model's until this one's vectors are made.
    const providerModel = this.provider ? (this.readMeta()?.model ?? this.provider.model) : undefined;
    const results = await searchKeyword({
      db: this.db,
      ftsTable: FTS_TABLE,
      providerModel,
      query,
      limit,
      snippetMaxChars: SNIPPET_MAX_CHARS,
      sourceFilter,
      buildFtsQuery: (raw) => this.buildFtsQuery(raw),
      bm25RankToScore,
    });
    return results.map((entry) => entry as MemorySearchResult & { id: string; textScore: number });
  }

  private mergeHybridResults(params: {
    vector: Array<MemorySearchResult & { id: string }>;
    keyword: Array<MemorySearchResult & { id: string; textScore: number }>;
    vectorWeight: number;
    textWeight: number;
    mmr?: { enabled: boolean; lambda: number };
    temporalDecay?: { enabled: boolean; halfLifeDays: number };
  }): Promise<MemorySearchResult[]> {
    return mergeHybridResults({
      vector: params.vector.map((r) => ({
        id: r.id,
        path: r.path,
        startLine: r.startLine,
        endLine: r.endLine,
        source: r.source,
        snippet: r.snippet,
        vectorScore: r.score,
      })),
      keyword: params.keyword.map((r) => ({
        id: r.id,
        path: r.path,
        startLine: r.startLine,
        endLine: r.endLine,
        source: r.source,
        snippet: r.snippet,
        textScore: r.textScore,
      })),
      vectorWeight: params.vectorWeight,
      textWeight: params.textWeight,
      mmr: params.mmr,
      temporalDecay: params.temporalDecay,
      workspaceDir: this.workspaceDir,
    }).then((entries) => entries.map((entry) => entry as MemorySearchResult));
  }

  async sync(params?: {
    reason?: string;
    force?: boolean;
    progress?: (update: MemorySyncProgressUpdate) => void;
  }): Promise<void> {
    const notify = (listener: (value: MemorySyncProgressUpdate) => void, value: MemorySyncProgressUpdate) => {
      try {
        listener({ ...value });
      } catch (error) {
        log.warn(`memory sync progress failed: ${String(error)}`);
      }
    };
    if (this.syncing) {
      if (params?.reason === "session-delta") {
        await this.syncing;
        if (!this.closed && this.sessionsDirty) return this.sync(params);
        return;
      }
      if (params?.force && !this.syncProgress?.forced) {
        await this.syncing;
        return this.sync(params);
      }
      const listener = params?.progress;
      if (listener && this.syncProgress && !this.syncProgress.listeners.has(listener)) {
        this.syncProgress.listeners.add(listener);
        if (this.syncProgress.latest) notify(listener, this.syncProgress.latest);
      }
      return this.syncing;
    }
    const listeners = new Set<(value: MemorySyncProgressUpdate) => void>();
    if (params?.progress) listeners.add(params.progress);
    const state = this.syncProgress = { listeners, forced: !!params?.force, latest: undefined as MemorySyncProgressUpdate | undefined };
    this.syncing = Promise.resolve().then(() => this.runSync({
      ...params,
      progress: (value) => {
        state.latest = value;
        for (const listener of [...listeners]) notify(listener, value);
      },
    })).finally(() => {
      this.syncing = null;
      this.syncProgress = undefined;
    });
    return this.syncing;
  }

  async readFile(params: {
    relPath: string;
    from?: number;
    lines?: number;
  }): Promise<{ text: string; path: string }> {
    return readWorkspaceMemoryFile(this.workspaceDir, this.settings.extraPaths, params);
  }

  status(): MemoryProviderStatus {
    const sourceFilter = this.buildSourceFilter();
    const files = this.db
      .prepare(`SELECT COUNT(*) as c FROM files WHERE 1=1${sourceFilter.sql}`)
      .get(...sourceFilter.params) as {
      c: number;
    };
    const chunks = this.db
      .prepare(`SELECT COUNT(*) as c FROM chunks WHERE 1=1${sourceFilter.sql}`)
      .get(...sourceFilter.params) as {
      c: number;
    };
    const sourceCounts = (() => {
      const sources = Array.from(this.sources);
      if (sources.length === 0) {
        return [];
      }
      const bySource = new Map<MemorySource, { files: number; chunks: number }>();
      for (const source of sources) {
        bySource.set(source, { files: 0, chunks: 0 });
      }
      const fileRows = this.db
        .prepare(
          `SELECT source, COUNT(*) as c FROM files WHERE 1=1${sourceFilter.sql} GROUP BY source`,
        )
        .all(...sourceFilter.params) as Array<{ source: MemorySource; c: number }>;
      for (const row of fileRows) {
        const entry = bySource.get(row.source) ?? { files: 0, chunks: 0 };
        entry.files = row.c ?? 0;
        bySource.set(row.source, entry);
      }
      const chunkRows = this.db
        .prepare(
          `SELECT source, COUNT(*) as c FROM chunks WHERE 1=1${sourceFilter.sql} GROUP BY source`,
        )
        .all(...sourceFilter.params) as Array<{ source: MemorySource; c: number }>;
      for (const row of chunkRows) {
        const entry = bySource.get(row.source) ?? { files: 0, chunks: 0 };
        entry.chunks = row.c ?? 0;
        bySource.set(row.source, entry);
      }
      return sources.map((source) => Object.assign({ source }, bySource.get(source)!));
    })();

    // Determine search mode: "fts-only" if no provider, "hybrid" otherwise
    const searchMode = this.provider ? "hybrid" : "fts-only";
    const providerInfo = this.provider
      ? { provider: this.provider.id, model: this.provider.model }
      : { provider: "none", model: undefined };

    return {
      backend: "builtin",
      files: files?.c ?? 0,
      chunks: chunks?.c ?? 0,
      dirty: this.dirty || this.sessionsDirty,
      workspaceDir: this.workspaceDir,
      dbPath: this.settings.store.path,
      provider: providerInfo.provider,
      model: providerInfo.model,
      requestedProvider: this.requestedProvider,
      sources: Array.from(this.sources),
      extraPaths: this.settings.extraPaths,
      sourceCounts,
      cache: this.cache.enabled
        ? {
            enabled: true,
            entries:
              (
                this.db.prepare(`SELECT COUNT(*) as c FROM ${EMBEDDING_CACHE_TABLE}`).get() as
                  | { c: number }
                  | undefined
              )?.c ?? 0,
            maxEntries: this.cache.maxEntries,
          }
        : { enabled: false, maxEntries: this.cache.maxEntries },
      fts: {
        enabled: this.fts.enabled,
        available: this.fts.available,
        error: this.fts.loadError,
      },
      fallback: this.fallbackReason
        ? { from: this.fallbackFrom ?? "local", reason: this.fallbackReason }
        : undefined,
      vector: {
        enabled: this.vector.enabled,
        available: this.vector.available ?? undefined,
        extensionPath: this.vector.extensionPath,
        loadError: this.vector.loadError,
        dims: this.vector.dims,
      },
      batch: {
        enabled: this.batch.enabled,
        failures: this.batchFailureCount,
        limit: BATCH_FAILURE_LIMIT,
        wait: this.batch.wait,
        concurrency: this.batch.concurrency,
        pollIntervalMs: this.batch.pollIntervalMs,
        timeoutMs: this.batch.timeoutMs,
        lastError: this.batchFailureLastError,
        lastProvider: this.batchFailureLastProvider,
      },
      custom: {
        searchMode,
        providerUnavailableReason: this.providerUnavailableReason,
      },
    };
  }

  async probeVectorAvailability(): Promise<boolean> {
    // FTS-only mode: vector search not available
    if (!this.provider) {
      return false;
    }
    if (!this.vector.enabled) {
      return false;
    }
    return this.ensureVectorReady();
  }

  async probeEmbeddingAvailability(): Promise<MemoryEmbeddingProbeResult> {
    // FTS-only mode: embeddings not available but search still works
    if (!this.provider) {
      return {
        ok: false,
        error: this.providerUnavailableReason ?? "No embedding provider available (FTS-only mode)",
      };
    }
    try {
      await this.embedBatchWithRetry(["ping"]);
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: message };
    }
  }

  async close(): Promise<void> {
    if (this.closed) {
      return;
    }
    this.closed = true;
    if (this.watchTimer) {
      clearTimeout(this.watchTimer);
      this.watchTimer = null;
    }
    if (this.sessionWatchTimer) {
      clearTimeout(this.sessionWatchTimer);
      this.sessionWatchTimer = null;
    }
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
    }
    if (this.sessionUnsubscribe) {
      this.sessionUnsubscribe();
      this.sessionUnsubscribe = null;
    }
    this.db.close();
    if (INDEX_CACHE.get(this.cacheKey) === this) INDEX_CACHE.delete(this.cacheKey);
  }
}
