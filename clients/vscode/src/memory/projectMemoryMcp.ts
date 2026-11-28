import {
  destinationKey, isProjectMemoryFactExpired, PROJECT_MEMORY_FACT_KIND, projectMemoryFactId, writeLocalProjectMemoryFacts,
  type EntityDestination, type LocalFirstStore, type LocalRecord, type ProjectMemoryFact,
} from "@builderforce/local-first";
import { stripReasoningScratchpad } from "@builderforce/agent-loop";
import type { WorkspaceMcpTool } from "@builderforce/workspace-mcp";
import { advertiseName, normalizeInputSchema } from "@seanhogg/builderforce-mcp";
import { createMemoryMcpCatalog, type MemoryBackend, type RecallHit } from "@seanhogg/builderforce-memory-mcp";
import { bm25Search } from "@seanhogg/builderforce-memory/retrieval";

type ProjectDestination = Extract<EntityDestination, { kind: "bound" }>;

function asHit(record: LocalRecord<ProjectMemoryFact> | undefined, scope: string): RecallHit | undefined {
  if (!record || record.deletedAt || destinationKey(record.destination) !== scope || !record.payload.statement || isProjectMemoryFactExpired(record.payload)) return undefined;
  return { key: record.payload.key, content: record.payload.statement, timestamp: Date.parse(record.updatedAt) };
}

/** The project MCP backend uses the durable journal shared with import, offline recall and sync. */
function projectMemoryBackend(store: LocalFirstStore, deviceId: string, destination: ProjectDestination): MemoryBackend {
  const scope = destinationKey(destination);
  const recall = (query: string, topK: number): Promise<RecallHit[]> => store.read(async (tx) => {
    const hits = new Map<string, RecallHit>();
    await tx.scan<ProjectMemoryFact>(PROJECT_MEMORY_FACT_KIND, (record) => {
      const hit = asHit(record, scope);
      if (hit) hits.set(record.id, hit);
    });
    return bm25Search(query, Array.from(hits, ([id, hit]) => ({ id, text: `${hit.key} ${hit.content}` })))
      .slice(0, topK).map(({ id, score }) => ({ ...hits.get(id)!, score }));
  });
  const write = (key: string, statement?: string) => writeLocalProjectMemoryFacts(store, {
    destination, deviceId, occurredAt: new Date().toISOString(), changes: [{ key, statement }],
  });
  return {
    recall,
    async recallRanked(query, topK) { return { method: "lexical", hits: await recall(query, topK) }; },
    get: (key) => store.read(async (tx) => asHit(await tx.get<ProjectMemoryFact>(PROJECT_MEMORY_FACT_KIND, projectMemoryFactId(destination, key)), scope)),
    async recallByTag() { return []; },
    remember: ({ key, content }) => write(key, stripReasoningScratchpad(content)),
    forget: (key) => write(key),
  };
}

const SUPPORTED_TOOLS = new Set(["memory_recall", "memory_get", "memory_remember", "memory_forget"]);
const UNSUPPORTED_PROPERTIES = new Set(["tags", "importance", "ttlMs"]);

/** Reuse the native MCP tool core and require callers to name the current project on every call. */
export function createProjectMemoryMcpTools(input: {
  store: LocalFirstStore;
  deviceId: string;
  activeProject(): ProjectDestination | undefined;
  mayWrite(): Promise<boolean>;
}): WorkspaceMcpTool[] {
  const { store, deviceId } = input;
  function requestedProject(projectId: unknown): ProjectDestination | undefined {
    const destination = input.activeProject();
    return destination?.projectId && Number.isSafeInteger(projectId) && String(projectId) === destination.projectId
      ? destination : undefined;
  }
  const base = createMemoryMcpCatalog(projectMemoryBackend(store, deviceId, { kind: "bound" }));
  return base.list().filter((entry) => SUPPORTED_TOOLS.has(entry.legacyName)).map((entry) => {
    const schema = normalizeInputSchema(entry.inputSchema);
    const properties = Object.fromEntries(Object.entries(schema.properties ?? {}).filter(([key]) => !UNSUPPORTED_PROPERTIES.has(key)));
    return {
      name: advertiseName("memory", entry.legacyName.slice("memory_".length)),
      legacyName: entry.legacyName,
      description: entry.effect === "write"
        ? `Write only durable facts intended for the selected project. Changes sync when enabled. ${entry.description}`
        : `Read facts in the selected project. ${entry.description}`,
      effect: entry.effect,
      surfaces: ["workspace"],
      inputSchema: normalizeInputSchema({
        ...schema, properties: { ...properties, projectId: { type: "integer", description: "The ID of the selected project." } },
        required: [...(schema.required ?? []), "projectId"], additionalProperties: false,
      }),
      available: async () => input.activeProject() !== undefined,
      ...(entry.effect === "write" ? { approveWrite: ({ projectId }: Record<string, unknown>) => requestedProject(projectId) !== undefined } : {}),
      async run({ projectId, ...args }) {
        const destination = requestedProject(projectId);
        if (!destination) {
          throw new Error("Select the requested project before calling its memory tools.");
        }
        if (Object.keys(args).some((key) => UNSUPPORTED_PROPERTIES.has(key))) {
          throw new Error("Project memory supports durable text facts by key.");
        }
        if (entry.effect === "write") {
          if (!await input.mayWrite() || destinationKey(input.activeProject() ?? { kind: "unbound" }) !== destinationKey(destination)) {
            throw new Error("Project memory writes require an active workspace manager.");
          }
        }
        const scoped = createMemoryMcpCatalog(projectMemoryBackend(store, deviceId, destination));
        const tool = scoped.resolve(scoped.list(), entry.legacyName);
        if (!tool) throw new Error("Unknown project memory tool.");
        const result = await scoped.callPrepared(tool, args);
        const content = result.content.map((block) => block.text).join("\n");
        if (result.isError) throw new Error(content);
        return content;
      },
    };
  });
}
