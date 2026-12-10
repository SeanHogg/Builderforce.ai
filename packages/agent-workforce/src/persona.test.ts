/**
 * A workforce agent's persona is the same lowered spec `createEnvAgentHost` renders for the same agent: the instructions
 * file's front matter is its personality, the body its instructions, the organisation's brief the host's context.
 * And each agent's own memory: the host-backed port keeps it in the agent's namespace, and only there.
 */
import { describe, expect, it } from "vitest";
import { envAgentPersona } from "@builderforce/agent-env";
import { lowerAgentSpec, manifestAgentSpec, PERSONA_BLOCK_HEADER } from "@builderforce/agent-tools";
import { createHostAgentMemory, createKnowledgeStore, ORG_NAMESPACE } from "./knowledge.js";
import { readWorkforce, type WorkforceManifest } from "./org.js";
import { organisationBrief, workforcePersona } from "./persona.js";

const MANIFEST: WorkforceManifest = {
  name: "Growth Workforce",
  agents: {
    research: { role: "researcher", tools: ["knowledge.search"], memory: "research-notes" },
    writer: { role: "writer", tools: ["knowledge.search"] },
  },
  capabilities: { workforce: { autonomy: "supervised", objectives: { leads: { description: "Find qualified leads" } } } },
};

const BRIEF = [
  "---",
  "name: Rhea",
  "title: Head of Research",
  "psychometric:",
  "  enneagramType: 5",
  "  vector:",
  "    hexaco.openness: 80",
  "---",
  "You research the market.",
].join("\n");

const org = () => readWorkforce(MANIFEST);

describe("workforcePersona", () => {
  it("is the prompt createEnvAgentHost lowers for the same agent, and the one shared builder's", () => {
    const workforce = org();
    const agent = workforce.agents.find((entry) => entry.id === "research")!;
    const context = organisationBrief(workforce, agent);
    const persona = workforcePersona(agent, BRIEF, workforce);
    expect(persona).toEqual(envAgentPersona({ id: agent.id, role: agent.role, tools: agent.tools, instructions: BRIEF, context }));
    expect(persona).toEqual(lowerAgentSpec(manifestAgentSpec({ name: agent.id, instructions: BRIEF, context: [context] })));
    expect(persona.systemPrompt.startsWith("You are Rhea, Head of Research.")).toBe(true);
    expect(persona.systemPrompt).toContain(PERSONA_BLOCK_HEADER);
    // Who the agent is, then its instructions, then the organisation's context.
    expect(persona.systemPrompt.indexOf("You research the market.")).toBeLessThan(persona.systemPrompt.indexOf("Objectives: Find qualified leads."));
    expect(persona.systemPrompt).not.toContain("---");
  });

  it("is the organisation's brief under the agent's id when there is no instructions file", () => {
    const workforce = org();
    const agent = workforce.agents.find((entry) => entry.id === "writer")!;
    expect(workforcePersona(agent, undefined, workforce).systemPrompt).toBe(`You are writer.\n\n${organisationBrief(workforce, agent)}`);
  });
});

describe("createHostAgentMemory", () => {
  const namespaces: Record<string, string> = { research: "research-notes" };

  it("remembers into the agent's own namespace and recalls only from it", async () => {
    const store = createKnowledgeStore();
    const memory = createHostAgentMemory(store, (agentId) => namespaces[agentId]);
    store.write({ namespace: ORG_NAMESPACE, kind: "note", title: "Pricing page", body: "Shared pricing note.", author: "writer", sources: [], confidence: 1, commercial: true, train: true, fixture: false });
    const { id } = await memory.remember("research", { title: "Pricing interviews", body: "Buyers compare pricing first." });
    expect(store.get(id)).toMatchObject({ namespace: "research-notes", author: "research", kind: "note" });
    expect((await memory.recall("research", "pricing")).map((entry) => entry.id)).toEqual([id]);
  });

  it("recalls nothing for, and refuses to write as, an agent with no memory namespace", async () => {
    const memory = createHostAgentMemory(createKnowledgeStore(), (agentId) => namespaces[agentId]);
    expect(await memory.recall("writer", "pricing")).toEqual([]);
    await expect(memory.remember("writer", { title: "x", body: "y" })).rejects.toThrow('Agent "writer" declares no memory namespace.');
  });
});
