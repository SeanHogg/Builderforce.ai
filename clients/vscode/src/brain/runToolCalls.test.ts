import { beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.fn();
const createNativeRunTool = vi.fn(() => native);
vi.mock("../native/nativeRunTool", () => ({
  argsRecord: (a: unknown) => (a && typeof a === "object" ? a : {}),
  createNativeRunTool: (...a: unknown[]) => (createNativeRunTool as (...x: unknown[]) => unknown)(...a),
  toolLabel: (_defs: unknown, name: string) => `label:${name}`,
}));
vi.mock("@seanhogg/builderforce-brain-embedded", async (importOriginal) => ({
  toolObjectIds: (await importOriginal<typeof import("@seanhogg/builderforce-brain-embedded")>()).toolObjectIds,
  isFailedToolResult: (out: unknown) => !!out && typeof out === "object" && (out as { error?: unknown }).error !== undefined,
  runAbortSignal: (key: number) => ({ runStop: key }),
}));

import { createHostRunTool } from "./runToolCalls";

const defs = [
  { name: "write_file", mutating: true, remote: false },
  { name: "web", mutating: false, remote: true },
] as never;

function setup() {
  const onToolRun = vi.fn();
  const broadcast = vi.fn();
  const run = createHostRunTool({ ports: { onToolRun }, native: {} as never, defs, repoReady: Promise.resolve(), key: 3, chatId: 9, broadcast });
  return { run, onToolRun, broadcast };
}

beforeEach(() => native.mockReset());

describe("createHostRunTool", () => {
  it("a finished call is reported to the host's knowledge port and broadcast to the panel", async () => {
    native.mockResolvedValue("ok");
    const { run, onToolRun, broadcast } = setup();
    expect(await run("write_file", { path: "a" })).toBe("ok");
    expect(onToolRun).toHaveBeenCalledWith({ chatId: 9, name: "write_file", args: { path: "a" }, mutating: true, remote: false, ok: true });
    expect(broadcast).toHaveBeenCalledWith({ type: "run.tool", chatId: 9, name: "write_file", mutating: true, remote: false, ok: true, label: "label:write_file", path: "a" });
  });

  it("regression: the World is told which board objects a call names, and nothing else of its arguments", async () => {
    native.mockResolvedValue("ok");
    const { run, broadcast } = setup();
    await run("web", { objectId: " prd ", sourceId: "plan", secret: "s3cret" });
    expect(broadcast.mock.calls.at(-1)![0]).toMatchObject({ objects: ["prd", "plan"] });
    expect(JSON.stringify(broadcast.mock.calls.at(-1)![0])).not.toContain("s3cret");
    await run("web", { url: "x" });
    expect(broadcast.mock.calls.at(-1)![0]).not.toHaveProperty("objects");
  });

  it("regression: a read-only call never carries a path; a mutating call without a path string omits it", async () => {
    native.mockResolvedValue("ok");
    const { run, broadcast } = setup();
    await run("web", { path: "x" });
    expect(broadcast.mock.calls.at(-1)![0]).not.toHaveProperty("path");
    await run("write_file", { command: "ls" });
    expect(broadcast.mock.calls.at(-1)![0]).not.toHaveProperty("path");
  });

  it("a failed result is recorded as ok:false", async () => {
    native.mockResolvedValue({ error: "boom" });
    const { run, onToolRun } = setup();
    await run("web", {});
    expect(onToolRun).toHaveBeenCalledWith(expect.objectContaining({ name: "web", remote: true, ok: false }));
  });

  it("regression: every call is lent the run's Stop unless the step supplies its own", async () => {
    native.mockResolvedValue("ok");
    const { run } = setup();
    await run("write_file", {});
    expect(native).toHaveBeenLastCalledWith("write_file", {}, { runStop: 3 });
    const own = new AbortController().signal;
    await run("write_file", {}, own);
    expect(native).toHaveBeenLastCalledWith("write_file", {}, own);
  });

  it("a call the catalog does not define still runs and is not recorded", async () => {
    native.mockResolvedValue("ok");
    const { run, onToolRun, broadcast } = setup();
    await run("mystery", {});
    expect(onToolRun).not.toHaveBeenCalled();
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("the call waits for the repository to be ready", async () => {
    let ready!: () => void;
    const repoReady = new Promise<void>((r) => { ready = r; });
    native.mockResolvedValue("ok");
    const run = createHostRunTool({ ports: {}, native: {} as never, defs, repoReady, key: 1, chatId: 1, broadcast: vi.fn() });
    const pending = run("write_file", {});
    await Promise.resolve();
    expect(native).not.toHaveBeenCalled();
    ready();
    await pending;
    expect(native).toHaveBeenCalled();
  });
});
