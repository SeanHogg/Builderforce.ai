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
 * Still the bench's, and why: Chrome itself (the tab port answers "no tabs": the bench has no browser), and the signed-in parts
 * (platform MCP actions, the knowledge prefetch, the `/` Work options, run-outcome reporting): the bench runs signed out, as a
 * device kept local does. Rovr has no file tools, so the suite's file prompts do not run here (`surfaces`).
 */

import {
  bindConversationContinuation, buildConversationRequest, getRunSnapshot, getRunWorkflow, launchConversationRun, releaseContinuation, stopRun,
  type BrainRunPersistence, type BrainStreamFn,
} from '@seanhogg/builderforce-brain-embedded';
import type { BenchDriver } from '@builderforce/pipeline-bench/contract';
import { runBenchDriver } from '@builderforce/pipeline-bench/driver-kit';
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

/** Each bench run gets its own device chat id, below the range the panel mints. */
let nextChat = -8_000_000;

export const rovrBenchDriver: BenchDriver = {
  surface: 'rovr',
  start: (prompt, model, signal) => runBenchDriver('rovr', prompt, signal, ({ recorder }) => {
    const records = createMemoryRecords();
    const stored = createRovrBrainPersistence(records, createLocalFirstPersistence(records, { enqueue: () => undefined }));
    let answer = '';
    const persistence: BrainRunPersistence = {
      ...stored,
      sendMessages: async (id, rows) => {
        for (const row of rows) if (row.role === 'assistant' && row.content) answer = row.content;
        return stored.sendMessages(id, rows);
      },
    };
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
    // The runTool wrapper records each call in the order the run makes it, then runs Rovr's own dispatcher.
    const prepareRun = async (chatId: number) => {
      const prepared = await host.prepareRun(chatId);
      const runTool = prepared.runTool;
      return runTool ? { ...prepared, runTool: ((name: string, args: unknown, ...rest: unknown[]) => { recorder.tool(name); return (runTool as (...a: unknown[]) => unknown)(name, args, ...rest); }) as typeof runTool } : prepared;
    };
    const chatId = (nextChat -= 1);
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
          stream: recorder.stream(model.decorateStream() as unknown as BrainStreamFn),
          persistence,
          onActivity: undefined,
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
        return { outcomeText: answer, ...(error ? { error } : {}) };
      },
      readSpans: () => { recorder.reader.readTrace(getRunWorkflow(chatId)); },
      dispose: () => { if (continuation) releaseContinuation(chatId, continuation); },
    };
  }),
};
