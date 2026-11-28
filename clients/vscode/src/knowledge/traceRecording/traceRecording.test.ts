import { describe, expect, it, vi } from "vitest";
import type { KnowledgeSyncStatus } from "../knowledgeProtocol";
import { traceCommandFor } from "./traceCommand";
import { TraceRecording, withRecordingState, type RecordingPorts, type RunningRecording, type TaskSpec } from "./traceRecording";
import type { TraceTarget } from "./traceTargets";

const target = (rel: string, over: Partial<TraceTarget> = {}): TraceTarget => ({
  dir: `/repo/${rel}`, rel, runner: "node", packageManager: "npm", vitestConfig: null, testScript: "node --test", ...over,
});

const FILES = { preload: "/ext/out/traceRecorderPreload.mjs", vitestPlugin: "/ext/out/traceRecorderVitest.mjs", setup: "/ext/out/traceRecorderSetup.mjs" };
const flush = async (): Promise<void> => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

function harness(targets: TraceTarget[], over: Partial<RecordingPorts> = {}, running: RunningRecording[] = []) {
  const started: TaskSpec[] = [];
  const written: { path: string; text: string }[] = [];
  const reported: unknown[] = [];
  const stopped: string[] = [];
  const prepared: string[] = [];
  const finished: string[] = [];
  const memory = new Map<string, string>();
  let end: (rootId: string, exitCode: number | undefined) => void = () => undefined;
  let start: (run: RunningRecording) => void = () => undefined;
  const removed: string[] = [];
  const claimed: string[] = [];
  let stopResult: () => boolean = () => true;
  const ports: RecordingPorts = {
    findTargets: async () => targets,
    pick: vi.fn(async (list: TraceTarget[]) => list.find((t) => t.rel === "b") ?? list[0]),
    remembered: { get: (id) => memory.get(id), set: async (id, rel) => { memory.set(id, rel); } },
    resolveVitestConfig: () => "/repo/node_modules/vitest/dist/config.js",
    start: async (spec) => { started.push(spec); },
    stop: (id) => { stopped.push(id); return stopResult(); },
    running: () => running,
    onEnd: (cb) => { end = cb; return () => undefined; },
    onStart: (cb) => { start = cb; return () => undefined; },
    removeFile: async (path) => { removed.push(path); },
    writeFile: async (path, text) => { written.push({ path, text }); },
    report: (_what, error) => { reported.push(error); },
    store: { prepare: async (root) => { prepared.push(root); }, claim: async (root, run) => { claimed.push(`${root}:${run}`); }, finish: async (root, run) => { finished.push(`${root}:${run}`); return { runs: 1, lines: 1, droppedRuns: 0 }; } },
    files: FILES,
    nodeOptions: () => "--max-old-space-size=512",
    now: () => new Date("2026-11-28T10:20:30.456Z"),
    ...over,
  };
  const recording = new TraceRecording(ports);
  const posted: string[] = [];
  recording.onChange((id) => posted.push(id));
  return { recording, ports, started, posted, removed, claimed, startAsync: (run: RunningRecording) => start(run), setStop: (fn: () => boolean) => { stopResult = fn; }, written, reported, memory, stopped, prepared, finished, endAsync: async (id: string, code: number | undefined) => { end(id, code); await flush(); } };
}

describe("TraceRecording", () => {
  it("answers no-tests when the root has no runnable test script, and the row says so", async () => {
    const h = harness([]);
    expect(await h.recording.record("r", "/repo")).toEqual({ started: false, reason: "no-tests" });
    expect(h.recording.stateOf("r").lastRecording).toMatchObject({ problem: "no-tests" });
    expect(h.posted).toEqual(["r"]);
    expect(h.started).toEqual([]);
  });

  it("answers unsupported-runner when only Jest projects exist", async () => {
    const h = harness([target("a", { runner: "jest" })]);
    expect(await h.recording.record("r", "/repo")).toEqual({ started: false, reason: "unsupported-runner", runner: "jest" });
    expect(h.recording.stateOf("r").lastRecording).toMatchObject({ problem: "unsupported-runner", runner: "jest" });
  });

  it("starts the one runnable package without asking, prepares the files, marks the root recording and tells listeners", async () => {
    const h = harness([target("a", { runner: "jest" }), target("b")]);
    expect(await h.recording.record("r", "/repo")).toEqual({ started: true, runner: "node" });
    expect(h.ports.pick).not.toHaveBeenCalled();
    expect(h.prepared).toEqual(["/repo"]);
    expect(h.started[0]).toMatchObject({ rootId: "r", cwd: "/repo/b", command: expect.stringMatching(/^npm(.cmd)?$/), args: ["test"] });
    expect(h.recording.stateOf("r")).toEqual({ recording: true });
    expect(h.posted).toEqual(["r"]);
  });

  it("is busy while a recording runs", async () => {
    const h = harness([target("a")]);
    await h.recording.record("r", "/repo");
    expect(await h.recording.record("r", "/repo")).toEqual({ started: false, reason: "busy" });
    expect(h.started).toHaveLength(1);
  });

  it("is busy while the picker is open", async () => {
    let choose!: (t: TraceTarget) => void;
    const h = harness([target("a"), target("b")], { pick: () => new Promise((resolve) => { choose = resolve; }) });
    const first = h.recording.record("r", "/repo");
    await flush();
    expect(await h.recording.record("r", "/repo")).toEqual({ started: false, reason: "busy" });
    choose(target("b"));
    expect((await first).started).toBe(true);
  });

  it("asks which package whenever there are several, lists the remembered one first and remembers a changed pick", async () => {
    const h = harness([target("a"), target("b")]);
    expect(await h.recording.record("r", "/repo")).toMatchObject({ started: true });
    expect(h.ports.pick).toHaveBeenCalledTimes(1);
    expect(h.memory.get("r")).toBe("b");
    expect(h.started[0]?.cwd).toBe("/repo/b");
    await h.endAsync("r", 0);
    await h.recording.record("r", "/repo");
    expect(h.ports.pick).toHaveBeenCalledTimes(2);
    const [list, remembered] = (h.ports.pick as ReturnType<typeof vi.fn>).mock.calls[1] as [TraceTarget[], string | undefined];
    expect(list.map((t) => t.rel)).toEqual(["b", "a"]);
    expect(remembered).toBe("b");
  });

  it("does not ask when there is one package", async () => {
    const h = harness([target("a")]);
    await h.recording.record("r", "/repo");
    expect(h.ports.pick).not.toHaveBeenCalled();
  });

  it("reports a remembered-package write that rejects, and still records", async () => {
    const boom = new Error("state full");
    const h = harness([target("a"), target("b")], { remembered: { get: () => undefined, set: async () => { throw boom; } } });
    expect(await h.recording.record("r", "/repo")).toMatchObject({ started: true });
    expect(h.reported).toEqual([boom]);
  });

  it("answers cancelled when the picker is dismissed, and starts nothing", async () => {
    const h = harness([target("a"), target("b")], { pick: async () => undefined });
    expect(await h.recording.record("r", "/repo")).toEqual({ started: false, reason: "cancelled" });
    expect(h.started).toEqual([]);
    expect(h.recording.stateOf("r")).toEqual({});
    expect((await h.recording.record("r", "/repo")).reason).toBe("cancelled");
  });

  it("merges the run's files when it ends, stores how it ended and tells listeners, then records again", async () => {
    const h = harness([target("a")]);
    await h.recording.record("r", "/repo");
    const runId = h.started[0]!.runId;
    await h.endAsync("r", 1);
    expect(h.finished).toEqual([`/repo:${runId}`]);
    expect(h.recording.stateOf("r")).toEqual({ lastRecording: { at: "2026-11-28T10:20:30.456Z", exitCode: 1 } });
    expect(h.posted).toEqual(["r", "r"]);
    expect(await h.recording.record("r", "/repo")).toMatchObject({ started: true });
    expect(h.recording.stateOf("r")).toEqual({ recording: true });
  });

  it("merges once when a task reports its exit and then its end", async () => {
    const h = harness([target("a")]);
    await h.recording.record("r", "/repo");
    await h.endAsync("r", 0);
    await h.endAsync("r", undefined);
    expect(h.finished).toHaveLength(1);
    expect(h.recording.stateOf("r").lastRecording?.exitCode).toBe(0);
  });

  it("reports a merge that fails, never swallows it, and still ends the recording", async () => {
    const boom = new Error("disk");
    const h = harness([target("a")], { store: { prepare: async () => undefined, claim: async () => undefined, finish: async () => { throw boom; } } });
    await h.recording.record("r", "/repo");
    await h.endAsync("r", 0);
    expect(h.reported).toEqual([boom]);
    expect(h.recording.stateOf("r").recording).toBeUndefined();
  });

  it("ignores an end for a root that is not recording, and keeps roots apart", async () => {
    const h = harness([target("a")]);
    await h.endAsync("other", 0);
    expect(h.posted).toEqual([]);
    await h.recording.record("r1", "/repo");
    await h.recording.record("r2", "/repo");
    await h.endAsync("r1", 0);
    expect(h.recording.stateOf("r1").recording).toBeUndefined();
    expect(h.recording.stateOf("r2").recording).toBe(true);
  });

  it("clears the recording of a run that ends before its task start resolves (fast exit)", async () => {
    let fire: () => void = () => undefined;
    const h = harness([target("a")], {
      start: async () => { fire(); },
    });
    fire = () => { void h.endAsync("r", 0); };
    expect(await h.recording.record("r", "/repo")).toMatchObject({ started: true });
    await flush();
    expect(h.finished).toHaveLength(1);
    expect(h.recording.stateOf("r")).toEqual({ lastRecording: expect.objectContaining({ exitCode: 0 }) });
  });

  it("clears the recording mark when the task fails to start, reports it, and the row says so", async () => {
    const boom = new Error("no shell");
    const h = harness([target("a")], { start: async () => { throw boom; } });
    expect(await h.recording.record("r", "/repo")).toEqual({ started: false, reason: "failed-to-start", runner: "node" });
    expect(h.reported).toEqual([boom]);
    expect(h.recording.stateOf("r")).toEqual({ lastRecording: expect.objectContaining({ problem: "failed-to-start" }) });
    expect(await h.recording.record("r", "/repo")).toMatchObject({ reason: "failed-to-start" });
  });

  it("reports a project that cannot be read, and the row says the start failed", async () => {
    const boom = new Error("EACCES");
    const h = harness([], { findTargets: async () => { throw boom; } });
    expect(await h.recording.record("r", "/repo")).toEqual({ started: false, reason: "failed-to-start" });
    expect(h.reported).toEqual([boom]);
  });

  it("stops the root's run through the port, and says when there is nothing to stop", async () => {
    const h = harness([target("a")]);
    expect(h.recording.stop("r")).toBe(false);
    await h.recording.record("r", "/repo");
    expect(h.recording.stop("r")).toBe(true);
    expect(h.stopped).toEqual(["r"]);
  });

  it("ends a recording whose task is gone when Stop finds nothing to terminate, so the row cannot stick on Recording", async () => {
    const h = harness([target("a")]);
    await h.recording.record("r", "/repo");
    h.setStop(() => false);
    expect(h.recording.stop("r")).toBe(true);
    await flush();
    expect(h.finished).toHaveLength(1);
    expect(h.recording.stateOf("r").recording).toBeUndefined();
  });

  it("reports and throws when the task cannot be terminated (the view then says it could not be stopped), and stays recording", async () => {
    const boom = new Error("terminate failed");
    const h = harness([target("a")]);
    await h.recording.record("r", "/repo");
    h.setStop(() => { throw boom; });
    expect(() => h.recording.stop("r")).toThrow("terminate failed");
    expect(h.reported).toEqual([boom]);
    expect(h.recording.stateOf("r").recording).toBe(true);
  });

  it("claims the run's parts folder for this process before the task starts", async () => {
    const h = harness([target("a")]);
    await h.recording.record("r", "/repo");
    expect(h.claimed).toEqual([`/repo:${h.started[0]!.runId}`]);
  });

  it("adopts a recording task that starts later (another path than this one's own click)", async () => {
    const h = harness([target("a")]);
    h.startAsync({ rootId: "r", rootPath: "/repo", runId: "LATE" });
    expect(h.recording.stateOf("r")).toEqual({ recording: true });
    expect(h.posted).toEqual(["r"]);
    await h.endAsync("r", 0);
    expect(h.finished).toEqual(["/repo:LATE"]);
  });

  it("deletes the generated wrapper config when the run ends, and when it fails to start", async () => {
    const vitest = target("a", { runner: "vitest", testScript: "vitest run" });
    const h = harness([vitest]);
    await h.recording.record("r", "/repo");
    expect(h.removed).toEqual([]);
    await h.endAsync("r", 0);
    expect(h.removed).toEqual([h.written[0]!.path]);
    const failing = harness([vitest], { start: async () => { throw new Error("no shell"); } });
    await failing.recording.record("r", "/repo");
    expect(failing.removed).toEqual([failing.written[0]!.path]);
  });

  it("keeps an exit code that arrives after the task's end, while merging or after it", async () => {
    let release!: () => void;
    const slow = harness([target("a")], { store: { prepare: async () => undefined, claim: async () => undefined, finish: () => new Promise((resolve) => { release = () => resolve({ runs: 0, lines: 0, droppedRuns: 0 }); }) } });
    await slow.recording.record("r", "/repo");
    await slow.endAsync("r", undefined);
    await slow.endAsync("r", 3);
    release();
    await flush();
    expect(slow.recording.stateOf("r").lastRecording).toMatchObject({ exitCode: 3 });
    const late = harness([target("a")]);
    await late.recording.record("r", "/repo");
    await late.endAsync("r", undefined);
    expect(late.recording.stateOf("r").lastRecording?.exitCode).toBeUndefined();
    await late.endAsync("r", 2);
    expect(late.recording.stateOf("r").lastRecording).toMatchObject({ exitCode: 2 });
  });

  it("adopts a recording task that is already running, so a second one is refused and its end is merged", async () => {
    const h = harness([target("a")], {}, [{ rootId: "r", rootPath: "/repo", runId: "RUN1" }]);
    expect(h.recording.stateOf("r")).toEqual({ recording: true });
    expect(await h.recording.record("r", "/repo")).toEqual({ started: false, reason: "busy" });
    await h.endAsync("r", 0);
    expect(h.finished).toEqual(["/repo:RUN1"]);
  });

  it("runs the vitest wrapper through the package's own test script, with the wrapper written before", async () => {
    const h = harness([target("a", { runner: "vitest", packageManager: "pnpm", vitestConfig: "/repo/a/vitest.config.ts", testScript: "vitest run" })]);
    await h.recording.record("r", "/repo");
    expect(h.written).toHaveLength(1);
    const wrapper = h.written[0]!.path.replace(/\\/g, "/");
    expect(wrapper).toMatch(/^\/repo\/\.builderforce\/traces\/\.recorder\/[0-9a-f]{12}\.vitest\.config\.mjs$/);
    expect(h.started[0]).toMatchObject({ command: expect.stringMatching(/^pnpm(.cmd)?$/), args: ["test", "--config", h.written[0]?.path] });
    expect(h.written[0]!.text).toContain("/repo/node_modules/vitest/dist/config.js");
  });

  it("refuses a vitest package whose dependencies are not installed", async () => {
    const h = harness([target("a", { runner: "vitest", testScript: "vitest" })], { resolveVitestConfig: () => null });
    expect(await h.recording.record("r", "/repo")).toEqual({ started: false, reason: "dependencies-missing", runner: "vitest" });
    expect(h.recording.stateOf("r").lastRecording).toMatchObject({ problem: "dependencies-missing" });
    expect(h.started).toEqual([]);
  });

  it("tells every listener, and stops telling one that unsubscribed", async () => {
    const h = harness([target("a")]);
    const other: string[] = [];
    const off = h.recording.onChange((id) => other.push(id));
    await h.recording.record("r", "/repo");
    off();
    await h.endAsync("r", 0);
    expect(other).toEqual(["r"]);
    expect(h.posted).toEqual(["r", "r"]);
  });
});

describe("traceCommandFor", () => {
  const base = { rootPath: "/repo", runId: "20261128T102030456Z", files: FILES, platform: "linux" as const };
  it("runs <pm> test with the recorder preloaded after the environment's own NODE_OPTIONS, into a parts folder, in CI mode", () => {
    const cmd = traceCommandFor({ ...base, target: target("a", { packageManager: "bun" }), nodeOptions: "--x" });
    expect(cmd.command).toBe("bun");
    expect(cmd.args).toEqual(["run", "test"]);
    expect(cmd.env.NODE_OPTIONS).toMatch(/^--x --import=file:\/\/.*traceRecorderPreload\.mjs$/);
    expect(cmd.env).toMatchObject({ BUILDERFORCE_TRACE_ROOT: "/repo", BUILDERFORCE_TRACE_RUN: "20261128T102030456Z", CI: "1", FORCE_COLOR: "0" });
    expect((cmd.env.BUILDERFORCE_TRACE_DIR ?? "").replace(/\\/g, "/")).toBe("/repo/.builderforce/traces/.parts/20261128T102030456Z");
    expect(cmd.writes).toBeUndefined();
    expect(traceCommandFor({ ...base, target: target("a", { packageManager: "yarn" }) }).env.NODE_OPTIONS).toMatch(/^--import=/);
  });

  it("appends our --config last for vitest, forwarded the way each package manager forwards, and wraps the script's own config", () => {
    const vitest = (packageManager: TraceTarget["packageManager"], testScript = "cross-env X=1 vitest run") =>
      traceCommandFor({ ...base, target: target("a", { runner: "vitest", packageManager, testScript, vitestConfig: "/repo/a/vitest.config.ts" }), vitestConfigModule: "/repo/node_modules/vitest/dist/config.js" });
    expect(vitest("npm").args.slice(0, 2)).toEqual(["test", "--"]);
    expect(vitest("pnpm").args.slice(0, 1)).toEqual(["test"]);
    expect(vitest("pnpm").args).not.toContain("--");
    expect(vitest("bun").args.slice(0, 2)).toEqual(["run", "test"]);
  });

  it("never passes vitest two --config: a script's own is replaced by the wrapper (which wraps it) and run through the package manager's exec", () => {
    const vitest = (packageManager: TraceTarget["packageManager"], testScript: string, platform: NodeJS.Platform = "linux") =>
      traceCommandFor({ ...base, platform, target: target("a", { runner: "vitest", packageManager, testScript, vitestConfig: "/repo/a/vitest.config.ts" }), vitestConfigModule: "/repo/node_modules/vitest/dist/config.js" });
    const own = vitest("yarn", "vitest run --config ci/vitest.ci.ts");
    const wrapper = own.writes!.path;
    expect(own.shellLine).toBe(`yarn exec vitest run --config "${wrapper}"`);
    expect(own.shellLine?.match(/--config/g)).toHaveLength(1);
    expect(own.writes?.text.replace(/\\/g, "/")).toContain("/repo/a/ci/vitest.ci.ts");
    expect(own.writes?.text).not.toContain("vitest.config.ts");
    expect(vitest("npm", "cross-env X=1 vitest run -c=ci/v.ts --coverage").shellLine).toBe(`npm exec -- cross-env X=1 vitest run -c="${wrapper}" --coverage`);
    expect(vitest("pnpm", "NODE_ENV=test vitest run --config ci/v.ts").shellLine).toBe(`NODE_ENV=test pnpm exec vitest run --config "${wrapper}"`);
    expect(vitest("bun", "vitest --config ci/v.ts").shellLine).toBe(`bunx vitest --config "${wrapper}"`);
    expect(vitest("npm", "vitest run --config ci/v.ts", "win32").shellLine).toBe(`npm.cmd exec -- vitest run --config "${wrapper}"`);
  });

  it("launches the package managers' .cmd shims on Windows (so `--` and --config reach the script), the plain names elsewhere", () => {
    const vitest = (platform: NodeJS.Platform, packageManager: TraceTarget["packageManager"]) =>
      traceCommandFor({ ...base, platform, target: target("a", { runner: "vitest", packageManager, testScript: "vitest run" }), vitestConfigModule: "/repo/node_modules/vitest/dist/config.js" });
    expect(vitest("win32", "npm")).toMatchObject({ command: "npm.cmd", args: ["test", "--", "--config", expect.any(String)] });
    expect(vitest("win32", "pnpm").command).toBe("pnpm.cmd");
    expect(vitest("win32", "yarn").command).toBe("yarn.cmd");
    expect(vitest("win32", "bun").command).toBe("bun");
    expect(vitest("linux", "npm")).toMatchObject({ command: "npm", args: ["test", "--", "--config", expect.any(String)] });
    expect(traceCommandFor({ ...base, platform: "win32", target: target("a", { packageManager: "npm" }) }).command).toBe("npm.cmd");
  });

  it("refuses vitest without a resolved config module", () => {
    expect(() => traceCommandFor({ ...base, target: target("a", { runner: "vitest" }) })).toThrow();
  });
});

describe("withRecordingState", () => {
  const status = { local: { files: 1, docs: 0 }, sources: [{ id: "coverage", state: "absent" }, { id: "traces", state: "absent" }] } as KnowledgeSyncStatus;
  it("puts the recording state on the traces row only, and leaves the status alone when there is none", () => {
    expect(withRecordingState(status, {})).toBe(status);
    const merged = withRecordingState(status, { recording: true });
    expect(merged.sources).toEqual([{ id: "coverage", state: "absent" }, { id: "traces", state: "absent", recording: true }]);
  });
});
