// @vitest-environment jsdom
/**
 * The `agents` launcher plugin against a fake launch page: it mounts the Agent World in its panel (first when the
 * application has no page), reaches the model only through the launch's relay, and refuses to run without one.
 */
import { describe, expect, it, vi } from "vitest";
import type { LauncherPluginContext } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { DEFAULT_WORLD_LABELS } from "@builderforce/agent-world";
import { activate, aiResourceOf, type AgentsPluginConfig } from "./plugin";

const CONFIG: AgentsPluginConfig = { tab: "Agents", failed: "Failed: {message}", noModel: "No model relay.", labels: {} };

const MANIFEST = {
  version: 1,
  name: "growth",
  resources: { db: { type: "postgres" }, brain: { type: "ai", models: ["acme/model"] } },
  agents: { executive: { role: "supervisor", instructions: "agents/executive.md", tools: [] } },
  capabilities: { workforce: { executive: "executive", objectives: { leads: { description: "Find leads" } } } },
};

function page(overrides: Partial<LauncherPluginContext> = {}) {
  const panels: Array<{ id: string; element: HTMLElement; primary?: boolean }> = [];
  const sent: Array<Record<string, unknown>> = [];
  const report = vi.fn();
  const abort = new AbortController();
  const answer = { model: "acme/model", choices: [{ message: { content: "Read the objectives; nothing to hand off yet." } }], usage: { prompt_tokens: 10, completion_tokens: 5 } };
  const context = {
    manifest: MANIFEST,
    environment: "local",
    state: { durability: "ephemeral", source: "journal", transcripts: "none", checkpoints: "none", tempFiles: "ephemeral" },
    hasPreview: false,
    runtime: { fs: { readText: (path: string) => (path === "/agents/executive.md" ? "Lead the growth team." : undefined) } },
    application: { applicationId: "app-1" },
    environmentPort: () => ({ call: async (tool: string) => ({ ok: false, refusal: { code: "tool-not-allowed", tool, detail: "none" } }) }),
    hostRelay: {
      async *forwardAi(request: { resourceId: string; models?: string[]; body: Uint8Array }) {
        sent.push({ resourceId: request.resourceId, models: request.models, body: JSON.parse(new TextDecoder().decode(request.body)) });
        yield new TextEncoder().encode(JSON.stringify(answer));
      },
    },
    shield: { report: vi.fn() },
    config: CONFIG,
    panels: { add: (panel: { id: string; element: HTMLElement }, options?: { primary?: boolean }) => void panels.push({ ...panel, ...options }), show: () => undefined },
    report,
    signal: abort.signal,
    ...overrides,
  } as unknown as LauncherPluginContext;
  return { context, panels, sent, report, abort };
}

describe("the agents launcher plugin", () => {
  it("finds the manifest's ai resource", () => {
    expect(aiResourceOf(MANIFEST)).toEqual({ resourceId: "brain", models: ["acme/model"] });
    expect(aiResourceOf({ resources: { db: { type: "postgres" } } })).toBeUndefined();
  });

  it("mounts the world as the first view, and runs the executive through the relay when a person starts it", async () => {
    const { context, panels, sent } = page();
    await activate(context);
    expect(panels).toHaveLength(1);
    expect(panels[0]).toMatchObject({ id: "world", primary: true });
    const world = panels[0]!.element;
    await vi.waitFor(() => expect(world.querySelector(".bfw-start")?.hasAttribute("hidden")).toBe(false));

    world.querySelector<HTMLButtonElement>(".bfw-start")!.click();
    await vi.waitFor(() => expect(world.querySelector(".bfw-feed")!.textContent).toContain(DEFAULT_WORLD_LABELS.feed.finished.replace("{agent}", "executive")));
    // One call to the manifest's ai resource, its allowlist carried, the kernel's routing role and the agent's brief on the wire, no model named.
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ resourceId: "brain", models: ["acme/model"], body: { role: expect.any(String), stream: false } });
    expect(sent[0]!.body).not.toHaveProperty("model");
    expect(JSON.stringify(sent[0]!.body)).toContain("Lead the growth team.");
  });

  it("stays out of a launch with no agents, and says why it cannot run without a model relay", async () => {
    const quiet = page({ manifest: { version: 1, name: "site" } as never });
    await activate(quiet.context);
    expect(quiet.panels).toEqual([]);

    const noRelay = page({ hostRelay: undefined });
    await activate(noRelay.context);
    expect(noRelay.panels[0]!.element.textContent).toBe(CONFIG.noModel);
    expect(noRelay.report).toHaveBeenCalledWith({ kind: "error", subject: "agents", text: CONFIG.noModel });
  });

  it("stops the workforce when the page goes away", async () => {
    const { context, panels, abort } = page();
    await activate(context);
    abort.abort();
    await vi.waitFor(() => expect(panels[0]!.element.querySelector(".bfw")).toBeNull());
  });
});
