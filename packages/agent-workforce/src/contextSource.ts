/**
 * contextSource — what a workforce agent's run knows before its first turn (`ContextSource.pack`, built with no model call): the
 * organisation's objectives as facts, and as recall the shared knowledge that matches the task plus the agent's own memory.
 * ONE definition: the workforce's host binds it (`workforce.ts`), and the pipeline bench's workforce driver binds the same one.
 */
import type { ContextSource } from "@builderforce/agent-run";
import { clipText } from "@builderforce/spend-contract";
import type { KnowledgeStore } from "./knowledge.js";
import type { WorkforceOrg } from "./org.js";

export interface WorkforceContextDeps {
  objectives: WorkforceOrg["objectives"];
  knowledge: Pick<KnowledgeStore, "search">;
  /** What an agent's own memory recalls for a task, as recall lines (`createWorkforceMemory`). */
  recallLines(agentId: string | undefined, query: string): Promise<string[]>;
}

export function workforceContextSource(deps: WorkforceContextDeps): ContextSource {
  return {
    pack: async (task) => ({
      focus: [],
      facts: deps.objectives.map((objective) => ({ key: `objective:${objective.id}`, content: objective.description })),
      recall: [
        ...deps.knowledge.search({ text: task.prompt, limit: 5 }).map((record) => `[${record.id}] ${record.kind}: ${record.title} — ${clipText(record.body, 400)}${record.fixture ? " (fixture data)" : ""}`),
        ...(await deps.recallLines(task.agentName, task.prompt)),
      ],
    }),
  };
}
