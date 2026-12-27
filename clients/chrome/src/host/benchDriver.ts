/**
 * Rovr's pipeline-bench driver (docs/specs/pipeline-bench.md §4): one bench prompt through Rovr's REAL send path, with only the
 * model replaced by the bench's (`BenchModel.decorateStream`):
 *
 *  - the turn is stored as the side panel stores it (the device records behind Rovr's local-first persistence, with no sync outbox);
 *  - the request is the conversation's own (`buildConversationRequest`, from the options `ChatView` hands `useBrainConversation`);
 *  - the launch is the conversation's own (`launchConversationRun`: Rovr's `prepareRun` laid over the request, the
 *    Stop-before-start answer, the chat's continuation, then the shared `startRun`);
 *  - the catalog and prompt are Rovr's PRODUCTION ones (`rovrRunCatalog`: the browser tools behind the safety gate, the playbook
 *    prompt), bound to a browser with no tabs open.
 *
 * The spans are read from the run's own cell (`getRunWorkflow`) by the ONE reader (D6). Measurement only.
 *
 * A prompt that seeds `memory` reaches the run through the conversation's own project-memory port (`evermind`, the
 * `EvermindRunHooks` `runOptions.ts` binds): the kit's in-memory recall of those facts (`benchMemoryRecall`).
 *
 * Still the bench's, and why: Chrome itself (the tab port answers "no tabs": the bench has no browser), and the signed-in parts
 * (platform MCP actions, the knowledge prefetch, the `/` Work options, run-outcome reporting): the bench runs signed out, as a
 * device kept local does. Attached fixtures use the shared read-only tools. The suite still excludes file edits here.
 */

import {
  bindConversationContinuation, buildConversationRequest, dropRun, getRunDeliveredTrace, getRunSnapshot, getRunWorkflow, launchConversationRun, releaseContinuation, stopRun,
  type BrainStreamFn,
} from '@seanhogg/builderforce-brain-embedded';
import type { BenchDriver } from '@builderforce/pipeline-bench/contract';
import { prepareBrowserWorkspace, captureAnswer, nextBenchKey, runBenchDriver } from '@builderforce/pipeline-bench/driver-kit';
import { createLocalFirstPersistence } from '../persistence/localFirstPersistence';
import { createRovrBrainPersistence } from '../persistence/rovrBrainPersistence';
import { createMemoryRecords, type LocalTask } from '../store/records';
import { createActionLedger } from '../tools/ledger';
import { createElementCache, createWorkingTab, type TabPort } from '../tools/tabPort';
import { rovrRunCatalog } from './rovrRunCatalog';
import { createRovrRunHost } from './rovrRunHost';

/** A browser with no tabs open: every tab read answers "none", every tab action fails as it would on a closed tab. */
const NO_TABS: TabPort = {
  listTabs: async () => [],
  getTab: async () => null,
  activate: async () => { throw new Error('No tab is open.'); },
  navigate: async () => { throw new Error('No browser window is open.'); },
  send: async () => { throw new Error('No tab is open.'); },
  screenshot: async () => { throw new Error('No tab is open.'); },
};

export const rovrBenchDriver: BenchDriver = {
  surface: 'rovr',
  start: (prompt, model, signal) => runBenchDriver('rovr', prompt, signal, ({ recorder, prepared: { memory, workspaceFiles } }) => {
    const records = createMemoryRecords();
    const { persistence, answer } = captureAnswer(createRovrBrainPersistence(records, createLocalFirstPersistence(records, { enqueue: () => undefined })));
    const working = createWorkingTab();
    const cache = createElementCache();
    const host = createRovrRunHost({
      ...rovrRunCatalog({
        tabs: NO_TABS,
        working,
        cache,
        ledger: createActionLedger(records),
        allowedOrigins: () => new Set(),
        safety: () => ({ url: null, allowedOrigins: new Set(), factsFor: () => undefined }),
        playbooks: { list: async () => [] },
        addTask: async (chatId, title, description) => {
          const task: LocalTask = { id: `bench-task-${chatId}-${title}`, chatId, title, description, createdAt: new Date().toISOString(), state: 'queued', projectId: null, replay: 'batch-v1' };
          await records.putTask(task);
          return task;
        },
        platformActions: async () => [],
      }),
      serverChatId: async () => null,
    });
    // Rovr's own run preparation, with the request's event seam bound: the calls are recorded off the run's own event stream,
    // each blocked from its own result (`BrainRunRequest.decorateEvents`; Rovr itself leaves it unset). ONE stream, no lane: Rovr
    // hands no spawn index to its run preparation, so any sub-agent call is recorded on `main` with the run's own calls.
    const prepareRun = async (chatId: number) => ({ ...(await host.prepareRun(chatId)), workspaceFiles, decorateEvents: recorder.events });
    const chatId = nextBenchKey();
    let continuation: ReturnType<typeof bindConversationContinuation>;
    return {
      stop: () => { stopRun(chatId); },
      async run() {
        const saved = await persistence.sendMessages(chatId, [{ role: 'user', content: prompt.prompt }]);
        const userTurnId = (saved as Array<{ id?: number }> | undefined)?.[0]?.id;
        const request = buildConversationRequest({
          entryPoint: 'rovr',
          // Rovr's config resolves no prompt of its own: `prepareRun` builds it per run (`panelServices.ts`).
          fullSystemPrompt: '',
          toolSpecs: undefined,
          stream: recorder.brainStream<BrainStreamFn>(model),
          persistence,
          onActivity: undefined,
          // The prompt's memory, through the conversation's own project-memory port (seeded off the clock, in `prepare`).
          ...(memory ? { evermind: memory } : {}),
        }, [], [], prompt.prompt, userTurnId);
        let refusal: string | undefined;
        await launchConversationRun(chatId, request, {
          persistence,
          prepareRun,
          cancelled: () => signal.aborted,
          refused: (message) => { refusal = message; },
          bindContinuation: (id) => { continuation = bindConversationContinuation(id, () => ({ persistence, prepareRun })); },
        });
        const error = refusal ?? getRunSnapshot(chatId).error;
        return { outcomeText: answer(), ...(error ? { error } : {}) };
      },
      readSpans: () => {
        // The cell's spans, and the kernel's settled trace for the efficiency rules.
        recorder.readBrainRun({ workflow: getRunWorkflow(chatId), trace: getRunDeliveredTrace(chatId) });
      },
      dispose: () => {
        if (continuation) releaseContinuation(chatId, continuation);
        dropRun(chatId);
      },
    };
  }, { prepare: prepareBrowserWorkspace, workdir: true }),
};
