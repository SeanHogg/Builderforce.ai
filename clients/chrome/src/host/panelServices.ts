/**
 * The side panel's COMPOSITION ROOT — the only place the run host meets `chrome`.
 * Everything here is a shared primitive bound to this browser: the local-first stream,
 * the device record, the durable step outbox, the browser tools behind the safety gate,
 * the action ledger, playbooks and the person's allow list. The React panel receives the
 * assembled services and renders them; it builds none of them.
 */
import { createLocalRuntimeProber, type LocalFirstAttemptRecord, type LocalRuntimeProbe } from '@seanhogg/builderforce-local-inference';
import { createOnlineSignal } from '@builderforce/write-outbox';
import { createLocalSuccessFederation, createModelFallbackChannel, createPageEngineSet, getGlobalRunState, installIndexedDbStepDurability, pageEngineCompletion, pageEnginesReady, pageOnDeviceTasks, stopRun, type BrainConfig, type ModelFallbackChannel, type OnDeviceTasks, type PageEngineSet } from '@seanhogg/builderforce-brain-embedded';
import { createProviderConnectionsClient, type GatewayRequest } from '@builderforce/provider-connect';
import type { ComposerConnections } from '@seanhogg/builderforce-brain-ui';
import { createApiClient, createAuthenticatedFetch, type ApiClient, type AuthenticatedFetch } from '../api/apiClient';
import { portRequest } from '../api/requestPorts';
import { bindPendingWordsOwner } from './pendingWordsOwner';
import { bindLastSeenOwner } from './lastSeenOwner';
import { createSession, reportSessionEvent, type Session } from '../auth/session';
import { scopedGatewayFetch } from '../auth/gatewayScope';
import { createCredentialVault } from '../auth/credentialVault';
import { t } from '../i18n/t';
import { BFI_WASM_FILE, BFI_WORKER_FILE, DEFAULT_BASE_URL, LOCAL_DB, STEP_OUTBOX_DB } from '../config';
import { KIMI_API_ORIGINS, createConnectedAccount, type ConnectedAccount } from '../inference/connectedAccount';
import { loopbackEndpoints, resolveLoopbackProbes } from '../inference/localRuntimes';
import { createRovrStream } from '../inference/route';
import { createLocalFirstPersistence } from '../persistence/localFirstPersistence';
import { broadcastMessageChanges, createRovrBrainPersistence } from '../persistence/rovrBrainPersistence';
import { chromeKeyValue } from '../platform/keyValue';
import { createRovrGuardedFetch } from '../platform/guardedFetch';
import { runNetworkDenialSelfCheck, type NetworkDenialAccount } from '../platform/networkDenialSelfCheck';
import { createRovrPlatformPolicy, type RovrPlatformPolicy } from '../platform/policy';
import { createSettings, type RovrSettings } from '../platform/settings';
import { createSitePermissions, type SitePermissions } from '../platform/sitePermissions';
import { createPlaybookStore, renderPlaybooks, type PlaybookStore } from '../playbooks/playbooks';
import { buildRovrSystemPrompt } from '../prompt/systemPrompt';
import { createIdbRecords } from '../store/idbRecords';
import type { LocalTask, RovrRecords } from '../store/records';
import { runtimeSyncSink, type RovrRuntimeMessage, type SyncSink } from '../sync/runtimeMessages';
import { errorEvent } from '../telemetry/errorEvents';
import { createBrowserTools, createRovrToolRegistry } from '../tools/browserTools';
import { createChromeTabPort } from '../tools/chromeTabPort';
import { createActionLedger, type ActionLedger } from '../tools/ledger';
import { createPlatformCatalog, withPlatformTools } from '../tools/platformTools';
import { browserNeedsConfirm, type SafetyContext } from '../tools/safety';
import { createElementCache, createWorkingTab, type TabPort, type WorkingTab } from '../tools/tabPort';
import { createRovrRunHost, type RovrRunHost } from './rovrRunHost';
import { rovrKnowledgePrefetch } from './rovrKnowledgePrefetch';
import { createRunOptions } from './runOptions';

/** `chrome.storage.local` key of Hybrid's local-success predictor (brain-embedded). */
const LOCAL_SUCCESS_KEY = 'ml.run.local-success';

export interface PanelServices {
  /** Rovr's run-time parts of a run (`prepareRun`) and the safety gate's answer. */
  host: RovrRunHost;
  /**
   * THE shared conversation's config (`BrainProvider` → `useBrainConversation`): Rovr's
   * local-first stream and device-record persistence. The side panel's chat runs the
   * same hook as the web Brain and the VS Code webview, with these injected.
   */
  brainConfig: BrainConfig;
  session: Session;
  /** The mode-derived platform policy — the `/` menu's Run models control reads and sets it. */
  policy: RovrPlatformPolicy;
  api: ApiClient;
  /** The same authenticated call answering the raw `Response` — the `fetch` a shared client
   *  that maps statuses itself takes (`@builderforce/knowledge-client`, the Knowledge view). */
  apiFetch: AuthenticatedFetch;
  records: RovrRecords;
  ledger: ActionLedger;
  playbooks: PlaybookStore;
  settings: RovrSettings;
  sites: SitePermissions;
  working: WorkingTab;
  tabs: TabPort;
  baseUrl: string;
  /** Allowed origins, kept current for the synchronous safety gate. */
  allowedOrigins(): ReadonlySet<string>;
  /** The safety context right now (the confirm card names the reasons from it). */
  safety(): SafetyContext;
  /** Add a task to a chat (the panel's own form and the agent's tool share this). */
  addTask(chatId: number, title: string, description: string): Promise<LocalTask>;
  switchWorkspace(tenantId: number): Promise<boolean>;
  listWorkspaces(): Promise<Array<{ id: number; name: string }>>;
  /** Probe the on-device runtimes now (Settings → Refresh). */
  probeLocal(): Promise<LocalRuntimeProbe[]>;
  /** Releases what the panel bound to the session (the last-seen owner's subscription). Called when the panel unmounts. */
  dispose(): void;
  /** The side panel's in-page engines and their model store (the picker's downloads). */
  pageEngines: PageEngineSet;
  /** The ONE on-device task port (PRD 42 · B): built-in browser APIs, then these page engines. */
  onDeviceTasks: OnDeviceTasks;
  /** The workspace's Kimi account, called from this browser (Settings → Model, the Connect card). */
  kimi: ConnectedAccount;
  /** The workspace's connected provider accounts — the composer's Status tab and the Kimi
   *  connect both list, test and reconnect through this ONE client (so they share one flow). */
  connections: ComposerConnections;
  /** Hybrid's pick failed and the turn was answered with Auto — the chat's one-line notice
   *  (brain-ui `ModelFallbackNotice`) reads this. */
  modelFallback: ModelFallbackChannel;
  sendRuntime(message: RovrRuntimeMessage): Promise<unknown>;
  reportError(error: unknown, operation: string): void;
}

export async function createPanelServices(): Promise<PanelServices> {
  const baseUrl = DEFAULT_BASE_URL;
  const local = chromeKeyValue('local');
  // Same gate the service worker uses. A raw fetch here would be a second, ungated
  // platform call — loopback and direct-provider URLs still pass through ungated.
  const rovrPolicy = createRovrPlatformPolicy(local);
  const requestAccount: NetworkDenialAccount = { attempted: 0, blocked: 0 };
  const fetchImpl = createRovrGuardedFetch({
    policy: rovrPolicy,
    onRequest: (record) => {
      requestAccount[record.outcome] += 1;
    },
  });
  // PACKAGED network-denial self-check (gap #6378): prove the guard just installed
  // refuses a denied platform request before the network and lets a non-platform URL
  // through. Non-blocking; the panel awaits `rovrPolicy.ready()` below first, so the
  // policy snapshot is in force by the time the self-check reads it.
  void runNetworkDenialSelfCheck({ fetchImpl, policy: rovrPolicy, account: requestAccount })
    .catch((error: unknown) => console.error('Rovr network-denial self-check: failed to run', error));
  await rovrPolicy.ready();
  const session = createSession({ storage: local, baseUrl, fetch: fetchImpl, now: Date.now, vault: createCredentialVault(self.indexedDB), report: reportSessionEvent });
  await session.ready();
  const settings = createSettings(local, session);
  const sites = createSitePermissions();
  const records = createIdbRecords(self.indexedDB, LOCAL_DB);
  let lastScope = session.scope();
  const unbindWorkspace = session.subscribe(() => {
    const scope = session.scope();
    if (lastScope === scope) return;
    const { running, awaiting } = getGlobalRunState();
    for (const chatId of [...running, ...awaiting]) stopRun(chatId);
    lastScope = scope;
  });
  const workspaceChanged = () => t('workspaceChanged');
  const gatewayFetch = () => scopedGatewayFetch(session, fetchImpl, workspaceChanged);
  const api = createApiClient({ session, baseUrl, fetch: fetchImpl });
  const apiFetch = createAuthenticatedFetch({ session, baseUrl, fetch: fetchImpl });
  const sendRuntime = (message: RovrRuntimeMessage) => chrome.runtime.sendMessage(message);
  const sink: SyncSink = runtimeSyncSink(sendRuntime);
  const persistence = createLocalFirstPersistence(records, sink);
  // THE conversation's port over the same device record — and the one every row is
  // written through, so each write is announced live (this panel and any other window's).
  const brainPersistence = createRovrBrainPersistence(records, persistence, broadcastMessageChanges());
  const ledger = createActionLedger(records);
  const playbooks = createPlaybookStore(chromeKeyValue('sync'));
  const tabs = createChromeTabPort();
  const working = createWorkingTab();
  const cache = createElementCache();
  const release = chrome.runtime.getManifest().version;

  const reportError = (error: unknown, operation: string): void => {
    // Never reported again (that would recurse): a failure to deliver goes to the console.
    void sendRuntime({ type: 'rovr.error.report', event: errorEvent(error, { operation, release }) })
      .catch((delivery: unknown) => console.warn(`Rovr: could not deliver error report for ${operation}`, delivery, error));
  };

  // The Brain loop's step rows: durable in IndexedDB, drained on open. Their sender is the
  // local-first record, which is always reachable — so the queue is always "online";
  // network connectivity gates the sync outbox (see `localFirstPersistence.ts`).
  installIndexedDbStepDurability({
    indexedDB: self.indexedDB,
    dbName: STEP_OUTBOX_DB,
    online: createOnlineSignal(true),
    scope: () => 'device',
    sendRows: (chatId, rows) => brainPersistence.sendMessages(chatId, rows),
  });

  // ── The allow list, mirrored for the synchronous gate ─────────────────────────
  let allowed = new Set<string>(await sites.list());
  sites.subscribe(() => {
    void sites.list().then((list) => {
      allowed = new Set(list);
    });
  });

  // ── The working tab: the active tab of this panel's window ────────────────────
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  const windowId = active?.windowId;
  if (active?.id !== undefined) working.set({ id: active.id, url: active.url ?? '' });
  chrome.tabs.onActivated.addListener(({ tabId, windowId: w }) => {
    if (w !== windowId) return;
    void chrome.tabs.get(tabId).then((t) => working.set({ id: tabId, url: t.url ?? '' }));
  });
  chrome.tabs.onUpdated.addListener((tabId, change) => {
    if (change.url === undefined) return;
    cache.clear(tabId); // its refs belonged to the page that is gone
    if (working.current()?.id === tabId) working.set({ id: tabId, url: change.url });
  });
  // A closed working tab is not a page Rovr can act on. (Closing usually activates a
  // sibling, which `onActivated` reports; the last tab of a window does not.)
  chrome.tabs.onRemoved.addListener((tabId) => {
    cache.clear(tabId);
    if (working.current()?.id === tabId) working.set(null);
  });

  const safety = (): SafetyContext => {
    const tab = working.current();
    return { url: tab?.url ?? null, allowedOrigins: allowed, factsFor: (ref) => (tab ? cache.factsFor(tab.id, ref) : undefined) };
  };

  const addTask = async (chatId: number, title: string, description: string): Promise<LocalTask> => {
    const chat = await records.getChat(chatId);
    const scope = session.scope();
    const projectId = chat?.scope && chat.scope !== scope ? null : await settings.taskProjectId();
    const accountId = session.userId();
    const task: LocalTask = {
      id: crypto.randomUUID(), chatId, title, description, createdAt: new Date().toISOString(),
      state: 'queued', projectId, replay: 'batch-v1',
      ...(accountId ? { accountId } : {}),
    };
    await records.putTask(task);
    sink.enqueue(chatId, [{ kind: 'task', taskId: task.id, projectId }]);
    return task;
  };

  // ── Local first, failover to the gateway ───────────────────────────────────────
  const prober = createLocalRuntimeProber(fetchImpl, { capabilities: true });
  // The engines inside the panel (it has the Prompt API and WebGPU): Gemini Nano, WebLLM
  // and `bfi` — in its own Web Worker (`bfiWorker.ts`, built beside the panel), so its CPU
  // backend never blocks the panel — whose binary `build.mjs` copies into the extension root.
  const pageEngines = createPageEngineSet({
    bfiWorker: {
      create: () => new Worker(chrome.runtime.getURL(BFI_WORKER_FILE), { type: 'module', name: 'bfi' }),
      wasmUrl: () => chrome.runtime.getURL(BFI_WASM_FILE),
      // No `threads`: single-threaded on purpose. The side panel is not cross-origin
      // isolated (no COEP in the manifest, so no SharedArrayBuffer), and MV3's extension
      // CSP admits no `blob:` workers, which the threaded build's pool spawns.
    },
  });
  // Beside the engines: the built-in APIs first (Summarizer, Translator, Prompt API…), then
  // these same engines through their fetch shim — local only, never `fetchImpl`.
  const onDeviceTasks = pageOnDeviceTasks({
    pageCompletion: pageEngineCompletion({ probe: () => pageEngines.probe(), fetch: pageEngines.fetch() }),
    pageAvailable: () => pageEnginesReady(() => pageEngines.probe()),
  });
  const endpoints = async () => loopbackEndpoints(await settings.synapseUrl());
  // The panel's ONE status-preserving gateway call — provider-connect decides on WHICH
  // refusal it got, so a non-2xx comes back as its status instead of throwing.
  const gateway: GatewayRequest = (path, init) => api.raw(path, {
    method: init?.method ?? 'GET',
    ...(init?.json !== undefined ? { json: init.json } : {}),
  });
  const connections: ComposerConnections = {
    client: createProviderConnectionsClient(gateway),
    openUrl: (url) => void chrome.tabs.create({ url }),
  };
  const kimi = createConnectedAccount({
    request: gateway,
    storage: local,
    originGranted: () => chrome.permissions.contains({ origins: KIMI_API_ORIGINS }),
    now: Date.now,
  });
  await kimi.store.hydrate();
  // The token belongs to the signed-in workspace; the next sign-in may be someone else's.
  session.subscribe(() => {
    if (!session.isSignedIn()) void kimi.store.clear();
  });
  // Words not yet saved are journaled on this device for the signed-in workspace only, and gone with the sign-in.
  bindPendingWordsOwner(session);
  // The knowledge view's in-memory last-seen graphs likewise belong to the signed-in workspace.
  const unbindLastSeen = bindLastSeenOwner(session);
  const modelFallback = createModelFallbackChannel();
  const createScopedStream = (gatewayFetchForStream: typeof gatewayFetch) => createRovrStream({
    baseUrl,
    fetch: fetchImpl,
    prober,
    endpoints,
    key: () => session.key(),
    gatewayFetch: gatewayFetchForStream,
    page: { probe: () => pageEngines.probe(), fetch: pageEngines.fetch(fetchImpl) },
    // The side panel's model picker persists its pin here (Settings → Model).
    pinned: () => settings.pinnedModel(),
    accountPin: (ref) => kimi.pinFor(ref),
    accounts: (query) => kimi.hybridAccounts(query),
    mode: () => rovrPolicy.inferenceMode().mode,
    gatewayAllowed: () => rovrPolicy.allows('gateway-inference'),
    onFallback: modelFallback.report,
    // Hybrid's local-success predictor, kept beside the panel's other local state.
    localSuccess: {
      load: () => local.get<unknown>(LOCAL_SUCCESS_KEY),
      save: (snapshot) => local.set(LOCAL_SUCCESS_KEY, snapshot),
    },
    // ...and its head shared with the fleet of the project memory stands behind (a Rovr
    // chat carries no project of its own), through the panel's one API client.
    localSuccessFederation: createLocalSuccessFederation(portRequest(api), { project: () => settings.taskProjectId() }),
    onAttempt: (record: LocalFirstAttemptRecord) => {
      if (record.outcome !== 'served' && record.attempt.kind === 'local') {
        console.warn(`Rovr local-first: ${record.attempt.ref} ${record.outcome}${record.detail ? ` (${record.detail})` : ''}`);
      }
    },
  });

  // Signed in, the tenant's gateway MCP catalog joins the browser tools — read once a
  // minute at most for the life of the panel, writes behind the same approval card.
  const stream = createScopedStream(gatewayFetch);
  const platform = createPlatformCatalog({
    baseUrl,
    key: () => session.key(),
    scope: () => session.scope(),
    gatewayFetch,
    onError: (error) => reportError(error, 'platform.catalog'),
  });

  const brainConfig: BrainConfig = {
    // The stream is Rovr's own (local first, then the gateway with the session's key,
    // which it reads per call); the transport is only the shared streamer's fallback,
    // which a config with its own `stream` never reaches.
    transport: { baseUrl, getToken: () => null },
    persistence: brainPersistence,
    stream,
    // Rovr's prompt is built per run from the working tab and playbooks (`prepareRun`).
    resolveSystemPrompt: () => '',
  };

  // A settled run's record, to the gateway's run-outcome door with the device key. Through the same guarded fetch as every platform call
  // (a device kept Local only sends nothing); signed out, there is no key and nothing is sent.
  const postRunOutcome = async (outcome: object, fetch: typeof fetchImpl): Promise<void> => {
    const key = await session.key();
    if (!key) return;
    await fetch(`${baseUrl}/llm/v1/run-outcome`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(outcome),
    });
  };

  const runHost = createRovrRunHost({
    async catalog(chatId) {
      const tools = createBrowserTools({
        chatId,
        tabs,
        working,
        cache,
        ledger,
        addTask: (title, description) => addTask(chatId, title, description),
      });
      const { specs, run } = createRovrToolRegistry(tools);
      return withPlatformTools({ specs, run, needsConfirm: browserNeedsConfirm(safety) }, await platform.actions());
    },
    // PRD 36: the platform chat the sync outbox created for this device chat, or none —
    // the device id (negative until then) never leaves the machine.
    serverChatId: async (chatId) => (await records.getChat(chatId))?.serverId ?? null,
    // `/review`, `/graph` and knowledge questions about the project Rovr files tasks in.
    prefetch: rovrKnowledgePrefetch({ signedIn: () => session.isSignedIn(), projectId: () => settings.taskProjectId(), fetch: apiFetch }),
    // The chat's `/` Work panel choices, read from its device record per run.
    runOptions: createRunOptions({
      getChat: (chatId) => records.getChat(chatId),
      api,
      signedIn: () => session.isSignedIn(),
      projectId: () => settings.taskProjectId(),
    }),
    async systemPrompt() {
      const tab = working.current();
      const title = tab ? ((await tabs.getTab(tab.id))?.title ?? '') : '';
      return buildRovrSystemPrompt({
        playbooks: renderPlaybooks(await playbooks.list(), tab?.url ?? null),
        tab: tab ? { url: tab.url, title } : null,
        allowedOrigins: [...allowed],
        now: new Date(),
      });
    },
    // A settled run's outcome record, to the gateway's run-outcome door with the device key. Through the same guarded fetch as every platform
    // call (a device kept Local only sends nothing); signed out, there is no key and nothing is sent.
    onDeviceTasks,
    onDeclined(chatId, call) {
      const tab = working.current();
      void ledger.record(chatId, {
        tool: call.name,
        target: describeTarget(call.args),
        tabId: tab?.id ?? null,
        url: tab?.url ?? '',
        outcome: 'declined',
        detail: '',
      });
    },
  });

  const host: RovrRunHost = {
    ...runHost,
    async prepareRun(chatId) {
      const scope = session.scope();
      const chat = await records.getChat(chatId);
      if (chat?.scope && chat.scope !== scope) throw new Error(workspaceChanged());
      const fetch = gatewayFetch();
      const pinnedStream = createScopedStream(() => fetch);
      const prepared = await runHost.prepareRun(chatId);
      if (session.scope() !== scope) throw new Error(workspaceChanged());
      return {
        ...prepared,
        stream: (options, handlers) => {
          if (session.scope() !== scope) throw new Error(workspaceChanged());
          return pinnedStream(options, handlers);
        },
        reportRunRecord: (record) => scope ? postRunOutcome(record, fetch) : Promise.resolve(),
      };
    },
  };

  return {
    host,
    brainConfig,
    session,
    policy: rovrPolicy,
    api,
    apiFetch,
    records,
    ledger,
    playbooks,
    settings,
    sites,
    working,
    tabs,
    baseUrl,
    allowedOrigins: () => allowed,
    safety,
    addTask,
    async listWorkspaces() {
      const jwt = await session.baseJwt();
      if (!jwt) return [];
      const response = await fetchImpl(`${baseUrl}/api/tenants`, { headers: { authorization: `Bearer ${jwt}` } });
      if (!response.ok) return [];
      const { tenants } = await response.json() as { tenants?: Array<{ id: number; name: string }> };
      return tenants ?? [];
    },
    async switchWorkspace(tenantId) {
      await session.jwt();
      const scope = session.scope();
      if (!scope) return false;
      if (session.tenantId() === tenantId) return true;
      const legacy = (await records.listChats()).filter((chat) => !chat.scope);
      await Promise.all(legacy.map((chat) => records.updateChat(chat.id, { scope })));
      await settings.taskProjectId();
      if (scope !== session.scope() || !(await session.switchWorkspace(tenantId))) return false;
      await kimi.store.clear();
      return true;
    },
    probeLocal: async () => {
      const [probes, page] = await Promise.all([
        prober.probe(await endpoints(), { fresh: true }),
        pageEngines.probe({ fresh: true }),
      ]);
      return [...resolveLoopbackProbes(probes), ...page];
    },
    pageEngines,
    onDeviceTasks,
    kimi,
    connections,
    modelFallback,
    sendRuntime,
    reportError,
    dispose: () => { unbindLastSeen(); unbindWorkspace(); },
  };
}

/** A short target for a declined call — the URL, the ref, or the tool's first argument. */
function describeTarget(args: unknown): string {
  if (!args || typeof args !== 'object') return '';
  const a = args as Record<string, unknown>;
  for (const key of ['url', 'ref', 'query', 'title']) if (typeof a[key] === 'string') return a[key] as string;
  return '';
}
