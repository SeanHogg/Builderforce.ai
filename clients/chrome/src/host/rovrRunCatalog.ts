/**
 * rovrRunCatalog — Rovr's per-run tool catalog and system prompt, the two `RovrRunHostPorts` the side panel binds
 * (`panelServices.ts`): the browser tools over the working tab (`createBrowserTools` → `createRovrToolRegistry`), gated by the
 * page-safety rules (`browserNeedsConfirm`), plus the platform's MCP actions; and the prompt built per run from the working tab and
 * the playbooks. ONE definition: the panel binds it to Chrome's tab port and stores, and the pipeline bench's Rovr driver binds the
 * same function to a tab port with no tabs.
 */
import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';
import { renderPlaybooks, type PlaybookStore } from '../playbooks/playbooks';
import { buildRovrSystemPrompt } from '../prompt/systemPrompt';
import type { LocalTask } from '../store/records';
import { createBrowserTools, createRovrToolRegistry } from '../tools/browserTools';
import type { ActionLedger } from '../tools/ledger';
import { withPlatformTools } from '../tools/platformTools';
import { browserNeedsConfirm, type SafetyContext } from '../tools/safety';
import type { ElementCache, TabPort, WorkingTab } from '../tools/tabPort';
import type { RovrRunHostPorts } from './rovrRunHost';

export interface RovrRunCatalogDeps {
  tabs: TabPort;
  working: WorkingTab;
  cache: ElementCache;
  ledger: ActionLedger;
  /** Origins the person has allowed, as they are now (the prompt names them). */
  allowedOrigins(): ReadonlySet<string>;
  /** The safety context right now: what the gate judges a browser call by. */
  safety(): SafetyContext;
  playbooks: Pick<PlaybookStore, 'list'>;
  /** File a task in the chat's project (the `add_task` tool). */
  addTask(chatId: number, title: string, description: string): Promise<LocalTask>;
  /** The platform's MCP actions for this run (none when signed out). */
  platformActions(): Promise<readonly BrainAction[]>;
}

export function rovrRunCatalog(deps: RovrRunCatalogDeps): Pick<RovrRunHostPorts, 'catalog' | 'systemPrompt'> {
  return {
    async catalog(chatId) {
      const tools = createBrowserTools({
        chatId,
        tabs: deps.tabs,
        working: deps.working,
        cache: deps.cache,
        ledger: deps.ledger,
        addTask: (title, description) => deps.addTask(chatId, title, description),
      });
      const { specs, run } = createRovrToolRegistry(tools);
      return withPlatformTools({ specs, run, needsConfirm: browserNeedsConfirm(deps.safety) }, await deps.platformActions());
    },
    async systemPrompt() {
      const tab = deps.working.current();
      const title = tab ? ((await deps.tabs.getTab(tab.id))?.title ?? '') : '';
      return buildRovrSystemPrompt({
        playbooks: renderPlaybooks(await deps.playbooks.list(), tab?.url ?? null),
        tab: tab ? { url: tab.url, title } : null,
        allowedOrigins: [...deps.allowedOrigins()],
        now: new Date(),
      });
    },
  };
}
