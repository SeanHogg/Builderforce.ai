/**
 * The run's PRE-APPROVAL tool ports, bound once for every host: `onToolsRequested` (the model's calls of a turn, all of them,
 * before any is approved or dispatched), `onToolAbandoned` (a call the person declined), `onToolDispatching` (the call that runs
 * next) and `onToolsSettled` (the step's calls are over, whether they ran or not). A host hands a lookup from a tool name to the thing
 * that declared the hooks (a `BrainAction`, the editor's `ToolDef`); a tool with no hook is skipped. A hook that throws is REPORTED
 * and never breaks the turn. Every hook is told the model's `tool_call` id, so a claim never depends on the arguments staying equal.
 */

/** What a tool may declare to hear its call before it is approved. */
export interface ToolRequestHooks {
  /** The model asked for this call (before the approval prompt and the dispatch of any call of the turn). Synchronous. `id`: the call's id. */
  onRequested?(args: Record<string, unknown>, id?: string): void;
  /** The call was declined and will never run. */
  onAbandoned?(args: Record<string, unknown>, id?: string): void;
  /** This call dispatches next: the tool's own `run` is the one that follows. */
  onDispatching?(id: string): void;
  /** The step's calls of this tool are over: settle every claim of these ids that no running call took. */
  onSettled?(ids: readonly string[]): void;
}

type Call = { id?: string; name: string; args: Record<string, unknown> };

export interface ToolRequestPorts {
  onToolsRequested(calls: ReadonlyArray<Call>): void;
  onToolAbandoned(call: Call): void;
  onToolDispatching(call: { id: string; name: string; args: Record<string, unknown> }): void;
  onToolsSettled(calls: ReadonlyArray<{ id: string; name: string }>): void;
}

/**
 * The tool a call names, found by its catalog name OR its provider (wire) name: a platform or scoped Memory tool is advertised under
 * `wireName`, so the model may call it by either. ONE finder both surfaces hand `toolRequestPorts`.
 */
export function toolNamed<T extends { name: string; wireName?: string }>(tools: Iterable<T>, name: string): T | undefined {
  for (const tool of tools) if (tool.name === name || tool.wireName === name) return tool;
  return undefined;
}

export function toolRequestPorts(
  find: (name: string) => ToolRequestHooks | undefined,
  report: (name: string, error: unknown) => void,
): ToolRequestPorts {
  const guarded = (name: string, invoke: (hooks: ToolRequestHooks) => void): void => {
    try {
      const hooks = find(name);
      if (hooks) invoke(hooks);
    } catch (error) {
      report(name, error);
    }
  };
  return {
    onToolsRequested: (calls) => { for (const call of calls) guarded(call.name, (hooks) => hooks.onRequested?.(call.args, call.id)); },
    onToolAbandoned: (call) => guarded(call.name, (hooks) => hooks.onAbandoned?.(call.args, call.id)),
    onToolDispatching: (call) => guarded(call.name, (hooks) => hooks.onDispatching?.(call.id)),
    onToolsSettled: (calls) => {
      const byName = new Map<string, string[]>();
      for (const call of calls) byName.set(call.name, [...(byName.get(call.name) ?? []), call.id]);
      for (const [name, ids] of byName) guarded(name, (hooks) => hooks.onSettled?.(ids));
    },
  };
}
