/**
 * The ONE tool catalog an editor-hosted Brain run advertises and executes: the local
 * workspace tools (file edits, search, shell, git), Evermind's write-through
 * cognition tools, delegation to sub-agents, and the SHARED server-side platform
 * catalog (projects, tasks, OKRs, specs, …) fetched from the gateway MCP relay.
 *
 * Shared by the native `@builderforce` chat participant and the host-owned webview
 * run (`brainRunHost.ts`), so the two chat surfaces cannot drift apart in what the
 * model may call. Each group is gated on what it actually requires: file tools need
 * a workspace, `remember_fact` needs only a project (works chat-only), delegation
 * needs a workspace and a host that can run a child, the platform catalog needs an account (the
 * fetch returns nothing signed out).
 *
 * This file reads the account-bound groups (they need the editor's secrets); the assembly itself is `runToolCatalog.ts`, which a
 * host with no extension (the pipeline bench) binds too.
 */

import type * as vscode from "vscode";
import type { ToolDef } from "../tools/fileTools";
import { cognitionToolDefs } from "../memory/cognition";
import type { PlatformChatIdentity } from "../platform/platformTools";
import { listPlatformTools, runServerChatId } from "../platform/platformTools";
import type { ChildControls } from "../child/childRunContract";
import type { AgentFlowRun, LocalAgentOption } from "@seanhogg/builderforce-brain-embedded";
import { ticketBranchReviewToolDef } from "../tickets/ticketBranchTool";
import { readOrDegrade, START_READ_BUDGET_MS } from "../shared/degradedRead";
import { runToolCatalog } from "./runToolCatalog";

export async function brainToolCatalog(
  secrets: vscode.SecretStorage,
  root: string | undefined,
  projectId: number | undefined,
  /** This run's handle on its sub-agents (`childRunSpawner.ts`). Omitted ⇒ no delegation
   *  tools: a child is an ordinary run, and a surface that cannot start one must not
   *  advertise a call that is certain to fail. */
  children?: ChildControls,
  /** This run's Stop, read when a `wait_agents` call starts and when a platform execution is dispatched. */
  signal?: () => AbortSignal | undefined,
  /** `memory: false` — the chat's Memory switch is off: no `recall_facts` /
   *  `remember_fact`, so the run neither reads nor writes project memory. Default on. */
  opts: {
    memory?: boolean;
    onCatalogCache?: (hit: boolean) => void;
    chatIdentity?: PlatformChatIdentity;
    /** The model the owner run was started on (`RunSpec.model`): a signed-out Auto Flow role on a local model uses it. */
    ownerModel?: string;
    /** The installed local ACP agents (Codex, Gemini CLI, ...) a child may run ON. Omitted ⇒ delegation names workspace agents only. */
    localAgents?: () => Promise<readonly LocalAgentOption[]>;
    /** The person's Agent Flow for this run (`agentFlowRuntime/`, brain-embedded): the roster delegation enforces and the model each role runs on. Omitted ⇒ every ready agent may be named. */
    agentFlow?: () => Promise<AgentFlowRun | undefined>;
  } = {},
): Promise<ToolDef[]> {
  const identity = opts.chatIdentity;
  let platformCacheHit: boolean | undefined = false;
  return runToolCatalog({
    onCatalogCache: opts.onCatalogCache,
    root,
    projectId,
    ...(children ? { children } : {}),
    ...(signal ? { signal } : {}),
    ...(opts.ownerModel ? { ownerModel: opts.ownerModel } : {}),
    ...(opts.localAgents ? { localAgents: opts.localAgents } : {}),
    ...(opts.agentFlow ? { agentFlow: opts.agentFlow } : {}),
    accountTools: async () => ({
      cognitionTools: projectId != null && opts.memory !== false
        ? cognitionToolDefs(secrets, projectId, identity ? async () => (await runServerChatId(identity)) ?? undefined : undefined)
        : [],
      // The identity this chat's platform calls translate through: a `chatId` argument equal
      // to `chatIdentity.localChatId` is sent as the bound server chat id, so the relay never
      // sees a local chat id (an unbound chat is a named error instead of a 502 round trip).
      // No identity (a surface that never bound one) keeps the old verbatim pass-through.
      // Offline (or a platform that never answers) the platform tools are left out, the reason is logged,
      // and the local tools still make the catalog: the turn starts within the budget.
      platformTools: await readOrDegrade<ToolDef[]>(
        "platform tool catalog",
        // The run's Stop also cancels any platform execution the run dispatched (`cloudExecutionStop.ts`).
        () => listPlatformTools(secrets, identity, signal, (hit) => { platformCacheHit = hit; }),
        START_READ_BUDGET_MS,
        [],
        "the run gets the local tools only",
      ),
      ...(platformCacheHit === undefined ? {} : { platformCacheHit }),
      // The ticket branch review needs both halves: the project's tickets AND a checkout to compare their branches in.
      projectWorkspaceTools: projectId != null ? [ticketBranchReviewToolDef(secrets, projectId)] : [],
    }),
  });
}
