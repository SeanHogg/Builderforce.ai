import {
  destinationKey, readLocalScopedMemoryFact, readLocalScopedMemoryFacts, writeLocalScopedMemoryFacts,
  type EntityDestination, type LocalFirstStore, type LocalScopedMemoryFact,
} from "@builderforce/local-first";
import { stripReasoningScratchpad } from "@builderforce/agent-loop";
import type { WorkspaceMcpTool } from "@builderforce/agent-tools/workspace-mcp";
import { advertiseName, normalizeInputSchema } from "@seanhogg/builderforce-mcp";
import { createMemoryMcpCatalog, type MemoryBackend, type RecallHit } from "@seanhogg/builderforce-memory-mcp";
import { bm25Search, contentTokens } from "@seanhogg/builderforce-memory/retrieval";

type BoundDestination = Extract<EntityDestination, { kind: "bound" }>;
type MemoryScopeArgs = { projectId?: unknown; tenantId?: unknown; ticketId?: unknown };

const asHit = (fact: LocalScopedMemoryFact): RecallHit => ({ key: fact.key, content: fact.statement, timestamp: Date.parse(fact.updatedAt) });

/** The journal and device a memory call reads and writes; read at CALL time, so a host may resolve them lazily. */
type MemoryHome = { readonly store: LocalFirstStore; readonly deviceId: string };

/** The scoped MCP backend uses the durable journal shared with import, offline recall and sync. */
function scopedMemoryBackend(home: MemoryHome, destination: BoundDestination): MemoryBackend {
  const recall = async (query: string, topK: number): Promise<RecallHit[]> => {
    const facts = await readLocalScopedMemoryFacts(home.store, destination);
    const hits = new Map(facts.map((fact) => [fact.id, asHit(fact)]));
    return bm25Search(query, facts.map((fact) => ({ id: fact.id, text: `${fact.key} ${fact.statement}` })), { tokenize: contentTokens })
      .slice(0, topK).map(({ id, score }) => ({ ...hits.get(id)!, score }));
  };
  const write = (key: string, statement?: string) => writeLocalScopedMemoryFacts(home.store, {
    destination, deviceId: home.deviceId, occurredAt: new Date().toISOString(), changes: [{ key, statement }],
  });
  return {
    recall,
    async recallRanked(query, topK) { return { method: "lexical", hits: await recall(query, topK) }; },
    async get(key) {
      const fact = await readLocalScopedMemoryFact(home.store, destination, key);
      return fact && asHit(fact);
    },
    async recallByTag() { return []; },
    remember: ({ key, content }) => write(key, stripReasoningScratchpad(content)),
    forget: (key) => write(key),
  };
}

const SUPPORTED_TOOLS = new Set(["memory_recall", "memory_get", "memory_remember", "memory_forget"]);
const UNSUPPORTED_PROPERTIES = new Set(["tags", "importance", "ttlMs"]);

/** Reuse the native MCP tool core with an explicit scope for every operation. */
export function createProjectMemoryMcpTools(input: MemoryHome & {
  activeProject(): BoundDestination | undefined;
  activeWorkspace?(): BoundDestination | undefined;
  synchronize?(destination: EntityDestination): Promise<boolean>;
  mayWrite(): Promise<boolean>;
}): WorkspaceMcpTool[] {
  function requestedScope({ projectId, tenantId, ticketId }: MemoryScopeArgs): BoundDestination | undefined {
    if ([projectId, tenantId, ticketId].filter((id) => id !== undefined).length !== 1) return undefined;
    if (projectId !== undefined) {
      const project = input.activeProject();
      return project?.projectId && Number.isSafeInteger(projectId) && String(projectId) === project.projectId ? project : undefined;
    }
    if (!input.synchronize) return undefined;
    const workspace = input.activeWorkspace?.();
    if (!workspace?.tenantId) return undefined;
    if (tenantId !== undefined) return Number.isSafeInteger(tenantId) && String(tenantId) === workspace.tenantId ? workspace : undefined;
    return typeof ticketId === "number" && Number.isSafeInteger(ticketId) && ticketId > 0 ? { ...workspace, ticketId: String(ticketId) } : undefined;
  }
  const scopeSchema = input.synchronize ? {
    tenantId: { type: "integer", description: "The ID of the active workspace, for workspace-wide memory." },
    ticketId: { type: "integer", description: "The ID of a ticket you are authorized to access, for ticket memory." },
  } : {};
  const base = createMemoryMcpCatalog(scopedMemoryBackend(input, { kind: "bound" }));
  return base.list().filter((entry) => SUPPORTED_TOOLS.has(entry.legacyName)).map((entry) => {
    const schema = normalizeInputSchema(entry.inputSchema);
    const properties = Object.fromEntries(Object.entries(schema.properties ?? {}).filter(([key]) => !UNSUPPORTED_PROPERTIES.has(key)));
    return {
      name: advertiseName("memory", entry.legacyName.slice("memory_".length)),
      legacyName: entry.legacyName,
      description: entry.effect === "write"
        ? `Write durable facts intended for the explicitly named scope. Changes sync when enabled. ${entry.description}`
        : `Read facts from the explicitly named scope. ${entry.description}`,
      effect: entry.effect,
      surfaces: ["workspace"],
      inputSchema: normalizeInputSchema({
        ...schema, properties: { ...properties, ...scopeSchema, projectId: { type: "integer", description: "The ID of the selected project." } },
        ...(input.synchronize ? { oneOf: ["projectId", "tenantId", "ticketId"].map((id) => ({ required: [id] })) }
          : { required: [...(schema.required ?? []), "projectId"] }),
        additionalProperties: false,
      }),
      available: async () => input.activeProject() !== undefined || Boolean(input.synchronize && input.activeWorkspace?.()),
      ...(entry.effect === "write" ? { approveWrite: (args: Record<string, unknown>) => requestedScope(args) !== undefined } : {}),
      async run({ projectId, tenantId, ticketId, ...args }) {
        const scope = { projectId, tenantId, ticketId };
        const destination = requestedScope(scope);
        if (!destination) {
          throw new Error("Specify the selected project, active workspace, or a ticket for memory.");
        }
        if (Object.keys(args).some((key) => UNSUPPORTED_PROPERTIES.has(key))) {
          throw new Error("Project memory supports durable text facts by key.");
        }
        const scopeIsActive = () => destinationKey(requestedScope(scope) ?? { kind: "unbound" }) === destinationKey(destination);
        if (entry.effect === "write" && (!await input.mayWrite() || !scopeIsActive())) {
          throw new Error("Memory writes require an active workspace manager.");
        }
        // A fresh authorized pull must precede tenant and ticket reads, including access to a cached row.
        if ((tenantId !== undefined || ticketId !== undefined) && (!await input.synchronize?.(destination) || !scopeIsActive())) {
          throw new Error("The requested memory scope is unavailable.");
        }
        const scoped = createMemoryMcpCatalog(scopedMemoryBackend(input, destination));
        const tool = scoped.resolve(scoped.list(), entry.legacyName);
        if (!tool) throw new Error("Unknown project memory tool.");
        const result = await scoped.callPrepared(tool, args);
        if (entry.effect === "read" && !scopeIsActive()) throw new Error("The requested memory scope changed.");
        const content = result.content.map((block) => block.text).join("\n");
        if (result.isError) throw new Error(content);
        return content;
      },
    };
  });
}
