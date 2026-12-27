import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalCatalogModel, LocalDeviceSupport } from "@seanhogg/builderforce-local-inference";
import { hostEmbedder } from "@builderforce/agent-tools/knowledge-index";
import { createEmbedderDownload, embedderOnlyRow } from "./embedderDownload";
import { installHostEmbedder } from "./embedderDownloadHost";
import { createModelProvisioner, hostModelProvisioner, type ProvisionEvent, type ProvisionOutcome } from "./provision";
import { provisionProgressReporter } from "./provisionProgress";

/** The knowledge index's default embedder when it is not a chat model: asked for, never fetched unasked. */
const BONSAI = "bonsai-4b-q1_0";
const QWEN = "qwen3-embedding-0.6b-q8_0";
const REF = `local/bfi/${QWEN}`;
const chain = vi.hoisted(() => ({ model: "" }));
const ui = vi.hoisted(() => ({
  answer: undefined as string | undefined,
  enabled: true,
  info: vi.fn(),
  warn: vi.fn(),
  titles: [] as string[],
}));

vi.mock("@builderforce/agent-tools/knowledge-index", async (original) => {
  const real = await original<typeof import("@builderforce/agent-tools/knowledge-index")>();
  return { ...real, defaultEmbedderLink: () => ({ ...real.defaultEmbedderLink(), model: chain.model }) };
});
vi.mock("vscode", () => ({
  l10n: { t: (text: string, ...args: unknown[]) => text.replace(/\{(\d)\}/g, (_, i: string) => String(args[Number(i)])) },
  ProgressLocation: { Notification: 15 },
  workspace: { getConfiguration: () => ({ get: () => ui.enabled }) },
  window: {
    showInformationMessage: async (...args: unknown[]) => { ui.info(...args); return ui.answer; },
    showWarningMessage: async (...args: unknown[]) => void ui.warn(...args),
    withProgress: (options: { title: string }, work: (p: unknown, t: unknown) => Promise<void>) => {
      ui.titles.push(options.title);
      return work({ report: vi.fn() }, { onCancellationRequested: vi.fn() });
    },
  },
}));

const GIB = 1024 ** 3;
const support = (ramGib: number): LocalDeviceSupport => ({
  supported: false, reason: "no adapter", f16: false, maxBufferBytes: 0,
  backends: { cpu: { supported: true, simd: true, threads: 8, kvBudgetBytes: GIB, maxMemoryBytes: (ramGib / 2) * GIB, deviceMemoryBytes: ramGib * GIB } },
});
const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

function setup(over: { allowed?: boolean; yes?: boolean; ram?: number; outcome?: ProvisionOutcome; revision?: () => Promise<string | undefined> } = {}) {
  const state = { allowed: over.allowed ?? true };
  const ask = vi.fn(async (_row: LocalCatalogModel) => over.yes ?? true);
  const provision = vi.fn(async (_ref: string): Promise<ProvisionOutcome> => over.outcome ?? "downloaded");
  const log = vi.fn((_line: string) => undefined);
  const download = createEmbedderDownload({ allowed: () => state.allowed, revision: over.revision ?? (async () => "r3"), support: async () => support(over.ram ?? 16), ask, provision, log });
  return { state, ask, provision, log, download };
}

beforeEach(() => {
  chain.model = QWEN;
  Object.assign(ui, { answer: undefined, enabled: true, titles: [] });
  ui.info.mockClear();
  ui.warn.mockClear();
});

describe("the default embedder's file in the editor", () => {
  it("regression: an old or incompatible engine never prompts for an unusable Qwen download", async () => {
    for (const revision of [async () => undefined, async () => "r3-web", async () => { throw new Error("unsupported"); }]) {
      const s = setup({ revision });
      s.download.missing();
      s.download.missing();
      await flush();
      expect(s.ask).not.toHaveBeenCalled();
      expect(s.provision).not.toHaveBeenCalled();
      expect(s.log.mock.calls.filter(([line]) => line.includes("exact + lexical"))).toHaveLength(1);
    }
  });
  it("regression: is never asked for while the default is a chat model", async () => {
    chain.model = BONSAI;
    const s = setup();
    s.download.missing();
    await flush();
    expect(embedderOnlyRow()).toBeUndefined();
    expect(s.ask).not.toHaveBeenCalled();
    expect(s.provision).not.toHaveBeenCalled();
    expect(s.log).not.toHaveBeenCalled();
  });

  it("regression: is downloaded after the person says yes, asked once however often the index looks", async () => {
    const s = setup();
    for (let i = 0; i < 3; i++) s.download.missing();
    expect(s.provision).not.toHaveBeenCalled();
    await flush();
    s.download.missing();
    await flush();
    expect(s.ask).toHaveBeenCalledTimes(1);
    expect(s.provision.mock.calls).toEqual([[REF]]);
  });

  it("regression: a no downloads nothing, and the log says why search has no vectors", async () => {
    const s = setup({ yes: false });
    s.download.missing();
    await flush();
    s.download.missing();
    await flush();
    expect(s.provision).not.toHaveBeenCalled();
    expect(s.log.mock.calls.map(([line]) => line)).toEqual([expect.stringMatching(/was declined; knowledge search serves exact \+ lexical only/)]);
  });

  it("regression: with on-device models off it does not ask and says so once; turned on, it asks", async () => {
    const s = setup({ allowed: false });
    s.download.missing();
    s.download.missing();
    await flush();
    expect(s.ask).not.toHaveBeenCalled();
    expect(s.log).toHaveBeenCalledTimes(1);
    expect(s.log.mock.calls[0]![0]).toMatch(/turned off \(builderforce\.localModels\.enabled\)/);
    s.state.allowed = true;
    s.download.missing();
    await flush();
    expect(s.ask).toHaveBeenCalledTimes(1);
  });

  it("regression: a machine too small for it is told so and not asked", async () => {
    const s = setup({ ram: 2 });
    s.download.missing();
    await flush();
    expect(s.ask).not.toHaveBeenCalled();
    expect(s.log.mock.calls[0]![0]).toMatch(/does not fit this machine/);
  });

  it("a failed or cancelled download is logged and not tried again", async () => {
    for (const outcome of ["failed", "cancelled"] as const) {
      const s = setup({ outcome });
      s.download.missing();
      await flush();
      s.download.missing();
      await flush();
      expect(s.provision).toHaveBeenCalledTimes(1);
      expect(s.log).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^\\[knowledge-index\\] .*\\(${outcome}\\)`)));
    }
  });
});

describe("the one provisioner", () => {
  const provisioner = (download: () => Promise<void>, events: ProvisionEvent[] = []) => {
    const store = { status: vi.fn(async () => "absent" as const), download: vi.fn(download) };
    const onReady = vi.fn();
    const made = createModelProvisioner({
      available: () => true, store, support: async () => support(16), onReady, rowOf: embedderOnlyRow,
      report: (event) => { events.push(event); provisionProgressReporter()(event); },
    });
    return { made, store, onReady, events };
  };

  it("regression: fetches the default embedder, and no other embedding model", async () => {
    const p = provisioner(async () => undefined);
    expect(await p.made.ensureModel(REF)).toBe("downloaded");
    expect(p.onReady).toHaveBeenCalledTimes(1);
    expect(ui.titles).toEqual(["Downloading Qwen3-Embedding 0.6B (Q8_0) for knowledge search…"]);
    chain.model = BONSAI;
    expect(await p.made.ensureModel(REF)).toBe("no-fit");
    expect(p.store.download).toHaveBeenCalledTimes(1);
  });

  it("regression: a failure (offline, disk full) is told in the words of the knowledge search", async () => {
    const p = provisioner(async () => { throw new Error("fetch failed"); });
    expect(await p.made.ensureModel(REF)).toBe("failed");
    expect(ui.warn).toHaveBeenCalledWith("Could not download Qwen3-Embedding 0.6B (Q8_0) for knowledge search: fetch failed");
  });
});

describe("the editor's embedder", () => {
  const install = () => {
    const log = vi.fn();
    installHostEmbedder({ embedder: () => ({ embed: vi.fn(), dispose: vi.fn() }) as never, embeddingModelStamp: () => undefined, embeddingRevision: async () => "r3", support: async () => support(16) }, log);
    return log;
  };

  it("regression: a search without the file goes on without vectors, and asks with the name and size", async () => {
    const ensureModel = vi.fn(async (): Promise<ProvisionOutcome> => "downloaded");
    const uninstall = hostModelProvisioner.install({ ensure: vi.fn(), ensureModel });
    try {
      ui.answer = "Download";
      const log = install();
      expect(await hostEmbedder()).toBeUndefined();
      await flush();
      expect(ui.info).toHaveBeenCalledWith("Download Qwen3-Embedding 0.6B (Q8_0) (609.5 MB) so that knowledge search on this machine also finds matches by meaning?", "Download");
      expect(ensureModel).toHaveBeenCalledWith(REF);
      expect(log).toHaveBeenCalledWith(expect.stringMatching(/not cached; knowledge search serves exact \+ lexical only/));
    } finally {
      uninstall();
    }
  });

  it("regression: a dismissed question, and today's Bonsai default, download nothing", async () => {
    const ensureModel = vi.fn(async (): Promise<ProvisionOutcome> => "downloaded");
    const uninstall = hostModelProvisioner.install({ ensure: vi.fn(), ensureModel });
    try {
      install();
      await hostEmbedder();
      await flush();
      expect(ui.info).toHaveBeenCalledTimes(1);
      chain.model = BONSAI;
      install();
      await hostEmbedder();
      await flush();
      expect(ui.info).toHaveBeenCalledTimes(1);
      expect(ensureModel).not.toHaveBeenCalled();
    } finally {
      uninstall();
    }
  });
});
