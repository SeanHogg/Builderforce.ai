/**
 * The granted `canvas.*` tools as one run's `ToolExtension`: a workforce agent's (`tools.ts`) and a session-agent run's. The
 * host decides what a call may do; a refusal is data the model reads, and a call that throws fails that call, never the run.
 */
import type { ToolExtension } from "@builderforce/agent-run";

export function canvasToolExtension(
  schemas: ReturnType<ToolExtension["schemas"]>,
  call: (name: string, args: Record<string, unknown>) => Promise<unknown>,
): ToolExtension {
  const names = new Set(schemas.map((schema) => schema.function.name));
  return {
    schemas: () => schemas,
    handles: (name) => names.has(name),
    async dispatch(name, args) {
      try {
        const data = await call(name, args);
        return { data, ...((data as { ok?: unknown } | null | undefined)?.ok === false ? { isError: true } : {}) };
      } catch (error) {
        return { data: { ok: false, error: error instanceof Error ? error.message : String(error) }, isError: true };
      }
    },
  };
}
