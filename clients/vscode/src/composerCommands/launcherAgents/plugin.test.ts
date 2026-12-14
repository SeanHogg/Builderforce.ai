// @vitest-environment jsdom
/**
 * The `agents` launcher plugin against a fake launch page: it mounts the Agent World in its panel (first when the
 * application has no page), reaches the model only through the launch's relay, and refuses to run without one.
 */
import { describe, expect, it, vi } from "vitest";
import type { LauncherPluginContext } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { DEFAULT_WORLD_LABELS } from "@builderforce/agent-world";
import { activate, type AgentsPluginConfig } from "./plugin";

const CONFIG: AgentsPluginConfig = { tab: "Agents", openWorld: "Open Agent World", failed: "Failed: {message}", budgetFailed: "{message}: budget not applied", noModel: "No model relay.", labels: {} };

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
    onManifestChange: () => () => undefined,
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
    schedule: { bind: () => () => undefined },
    signal: abort.signal,
    ...overrides,
  } as unknown as LauncherPluginContext;
  return { context, panels, sent, report, abort };
}

describe("the agents launcher plugin", () => {
  it("opens the editor World from a keyboard-accessible launcher button alongside a preview", async () => {
    const { context, panels, report, abort } = page({ hasPreview: true });
    await activate(context);
    const button = panels[0]!.element.querySelector<HTMLButtonElement>("button")!;
    expect(button.textContent).toBe(CONFIG.openWorld);
    const open = { kind: "diagnostics", subject: "agentWorld.open", text: "" };
    expect(report).not.toHaveBeenCalledWith(open);
    button.click();
    expect(report).toHaveBeenCalledWith(open);
    abort.abort();
  });

  it("mounts the world as the first view, and runs the executive through the relay when a person starts it", async () => {
    const { context, panels, sent, report } = page();
    await activate(context);
    expect(report).toHaveBeenCalledWith({ kind: "diagnostics", subject: "agentWorld.open", text: "" });
    expect(panels).toHaveLength(1);
    expect(panels[0]).toMatchObject({ id: "world", primary: true });
    const world = panels[0]!.element;
    // AVR-16: the agents wait for the person to accept the grants; the start button opens once the workforce is active.
    world.querySelector<HTMLButtonElement>(".bfw-grant-accept")!.click();
    await vi.waitFor(() => expect(world.querySelector(".bfw-start")?.hasAttribute("hidden")).toBe(false));

    world.querySelector<HTMLButtonElement>(".bfw-start")!.click();
    await vi.waitFor(() => expect(world.querySelector(".bfw-feed")!.textContent).toContain(DEFAULT_WORLD_LABELS.feed.finished.replace("{agent}", "executive")));
    // One call to the manifest's ai resource, its allowlist carried, the kernel's routing role and the agent's brief on the wire, no model named.
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ resourceId: "brain", models: ["acme/model"], body: { role: expect.any(String), stream: false } });
    expect(sent[0]!.body).not.toHaveProperty("model");
    expect(JSON.stringify(sent[0]!.body)).toContain("Lead the growth team.");
  });

  it("sends the edited growth brief to the executive only after review and submission", async () => {
    const roles = { executive: "supervisor", research: "researcher", content: "writer", sales: "sales", knowledge: "librarian" };
    const agents = Object.fromEntries(Object.entries(roles).map(([id, role]) => [id, { ...MANIFEST.agents.executive, role }]));
    const { context, panels, sent } = page({ manifest: { ...MANIFEST, agents } as LauncherPluginContext["manifest"] });
    await activate(context);
    const world = panels[0]!.element;
    document.body.append(world);
    const form = world.querySelector<HTMLFormElement>(".bfw-brief")!;
    const review = world.querySelector<HTMLElement>(".bfw-grants")!;
    const submit = form.querySelector("button")!;
    expect(review.hidden).toBe(true);
    submit.click();
    expect(review.hidden).toBe(true);
    const purpose = form.querySelector("textarea")!;
    purpose.value = "Find emerging needs among small retailers.";
    const sales = [...form.querySelectorAll("label")].find(label => label.textContent === "sales")!;
    sales.querySelector("textarea")!.value = "Qualify independent stores only.";
    submit.click();
    expect(review.hidden).toBe(false);
    review.querySelector<HTMLButtonElement>(".bfw-grant-accept")!.click();
    await vi.waitFor(() => expect(submit.textContent).toBe(DEFAULT_WORLD_LABELS.sendBrief));
    expect(sent).toEqual([]);
    submit.click();
    submit.click();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const request = JSON.stringify(sent[0]!.body);
    expect(request).toContain("Find emerging needs among small retailers.");
    expect(request).toContain("sales: Qualify independent stores only.");
    expect(request).toContain("Lead the growth team.");
    world.remove();
  });

  it("regression: the plugin starts the workforce behind the grant gate (awaitGrantAcceptance): nothing runs before Accept", async () => {
    const { context, panels, sent } = page();
    await activate(context);
    const world = panels[0]!.element;
    expect(world.querySelector(".bfw-grants")).not.toBeNull();
    expect(world.querySelector<HTMLElement>(".bfw-start")!.hidden).toBe(true);
    expect(world.querySelector(".bfw-feed")!.textContent).not.toContain(DEFAULT_WORLD_LABELS.feed.started.replace("{name}", "growth"));
    expect(sent).toEqual([]);
  });

  it("regression: autostart waits for Accept, then kicks the workforce off once", async () => {
    const { context, panels, sent } = page({ config: { ...CONFIG, autostart: true } });
    await activate(context);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(sent).toEqual([]);
    panels[0]!.element.querySelector<HTMLButtonElement>(".bfw-grant-accept")!.click();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
  });

  it("regression: the world is formatted in the editor's language when the config carries one", async () => {
    const { context, panels } = page({ config: { ...CONFIG, locale: "de-DE" } });
    await activate(context);
    expect(panels[0]!.element.querySelector(".bfw-spend")!.textContent).toContain("0,00");
  });

  it("stays out of a launch with no agents, and says why it cannot run without a model relay", async () => {
    const quiet = page({ manifest: { version: 1, name: "site" } as never });
    await activate(quiet.context);
    expect(quiet.panels).toEqual([]);

    const noRelay = page({ hostRelay: undefined });
    await activate(noRelay.context);
    expect(noRelay.panels[0]!.element.querySelector(".bfw-notice")!.textContent).toBe(CONFIG.noModel);
    expect(noRelay.report).toHaveBeenCalledWith({ kind: "error", subject: "agents", text: CONFIG.noModel });
  });

  it("stops the workforce when the page goes away", async () => {
    const { context, panels, abort } = page();
    await activate(context);
    abort.abort();
    await vi.waitFor(() => expect(panels[0]!.element.querySelector(".bfw")).toBeNull());
  });
});
