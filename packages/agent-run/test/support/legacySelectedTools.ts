/**
 * The tools policy's selection as it was BEFORE the per-turn reuse (origin/main 6e9d1810d, `src/policy/tools/index.ts`
 * `selectedTools` with its `pinnedNames` / `catalogCaps`): a frozen copy, the oracle the regression tests hold the reused
 * selection to. Never edit it to match the source; it is what the source must keep answering.
 */
import type { Capability, ToolSchema } from "@builderforce/agent-tools";
import type { PolicyContext } from "../../src/policy/hooks.js";
import { selectCatalog } from "../../src/policy/tools/catalog.js";
import { declaredBy, isToolWithheld } from "../../src/policy/tools/gates.js";
import { selectPlatformCatalog } from "../../src/policy/tools/platform.js";
import { selectToolsForTurn } from "../../src/policy/tools/selectTools.js";
import { UPDATE_TASK_STATE_SCHEMA } from "../../src/policy/tools/taskState.js";
import { CHAT_REPLY_SCOPED_TOOLS, isChatReplyScope } from "../../src/policy/tools/toolset.js";

const SIGNOFF_TOOL = "builtin_kanban_signoff";

export function legacySelectedTools(ctx: PolicyContext, offered: readonly ToolSchema[]): ToolSchema[] {
    const { policy, task } = ctx;
    const tools = offered.filter((t) => !isToolWithheld(policy.approvalGates, t.function?.name ?? "", declaredBy(ctx.ports, t.function?.name)));

    if (isChatReplyScope(policy.toolScope)) {
      const allowed = new Set(CHAT_REPLY_SCOPED_TOOLS);
      const extension = ctx.ports.extensions;
      return tools.filter((t) => {
        const name = t.function?.name;
        return name ? allowed.has(name) || Boolean(extension?.handles(name)) : false;
      });
    }

    const required = policy.signoff ? [SIGNOFF_TOOL] : [];
    const pinned = [...legacyPinnedNames(ctx), ...required];

    const own = selectPlatformCatalog(ctx, pinned);
    if (own) return own.filter((t) => !isToolWithheld(policy.approvalGates, t.function?.name ?? "", declaredBy(ctx.ports, t.function?.name)));

    const prompt = [task.persona, task.prompt].filter(Boolean).join("\n");
    const catalog = selectCatalog(tools, policy.role, legacyCatalogCaps(ctx), { pinned, required, prompt });
    const selected = selectToolsForTurn(catalog, { query: task.prompt, pinned });
    return policy.levers.includes("c3_task_state") ? [...selected.tools, UPDATE_TASK_STATE_SCHEMA] : selected.tools;
}

function legacyCatalogCaps(ctx: PolicyContext): ReadonlySet<Capability> {
  return ctx.ports.capabilities?.capabilities ?? new Set<Capability>();
}

/** The old full walk: the loaded tools, then every called name of every row. */
export function legacyPinnedNames(ctx: PolicyContext): readonly string[] {
  const names = new Set<string>(ctx.state.loadedTools ?? []);
  for (const message of ctx.messages) {
    for (const call of message.toolCalls ?? []) if (call.name) names.add(call.name);
  }
  return [...names];
}
