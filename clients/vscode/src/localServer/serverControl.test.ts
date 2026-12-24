import { describe, expect, it, vi } from "vitest";
import type { BfiAnnouncement } from "@seanhogg/builderforce-local-inference";
import { createLocalServerControl, SERVE_ARGS, type LocalServerDeps, type ServerChild } from "./serverControl";

function announcement(port: number, pid?: number): BfiAnnouncement {
  return { endpoint: { baseUrl: `http://127.0.0.1:${port}` }, port, ...(pid !== undefined ? { pid } : {}) };
}

function fakeChild(pid: number): ServerChild & { kill: ReturnType<typeof vi.fn>; exit: (code: number | null, error?: string) => void } {
  let exited: { code: number | null; error?: string } | undefined;
  const kill = vi.fn(() => {
    exited ??= { code: null };
  });
  return {
    pid,
    kill,
    exited: () => exited,
    stderrTail: () => "port in use\n",
    exit: (code, error) => {
      exited = { code, ...(error ? { error } : {}) };
    },
  };
}

function setup(overrides: Partial<LocalServerDeps> = {}) {
  let file: BfiAnnouncement | null = null;
  let clock = 0;
  const alive = new Set<number>();
  const children: ReturnType<typeof fakeChild>[] = [];
  const deps: LocalServerDeps = {
    resolveBinary: async () => "/usr/bin/bfi",
    spawn: vi.fn((_binary: string, _args: readonly string[]) => {
      const child = fakeChild(9000 + children.length);
      children.push(child);
      alive.add(child.pid!);
      // The server announces on its first poll.
      file = announcement(11434, child.pid);
      return child;
    }),
    readAnnouncement: () => file,
    isAlive: (pid) => alive.has(pid),
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
    announceTimeoutMs: 1_000,
    ...overrides,
  };
  return {
    deps,
    control: createLocalServerControl(deps),
    children,
    alive,
    setFile: (next: BfiAnnouncement | null) => {
      file = next;
    },
  };
}

describe("local model server: start", () => {
  it("spawns `bfi serve` and reports the port the server announced", async () => {
    const { control, deps } = setup();
    expect(await control.start()).toEqual({ kind: "running", port: 11434, owned: true, started: true });
    expect(deps.spawn).toHaveBeenCalledWith("/usr/bin/bfi", SERVE_ARGS);
    expect(SERVE_ARGS).toEqual(["serve"]);
  });

  it("reuses a server the person started, without spawning", async () => {
    const { control, deps, alive, setFile } = setup();
    alive.add(1234);
    setFile(announcement(11436, 1234));
    expect(await control.start()).toEqual({ kind: "running", port: 11436, owned: false, started: false });
    expect(deps.spawn).not.toHaveBeenCalled();
  });

  it("ignores a stale announcement whose process is gone", async () => {
    const { control, deps, setFile } = setup();
    setFile(announcement(11436, 4321));
    expect((await control.start()).kind).toBe("running");
    expect(deps.spawn).toHaveBeenCalledTimes(1);
  });

  it("says when there is no bfi on the machine", async () => {
    const { control, deps } = setup({ resolveBinary: async () => undefined });
    expect(await control.start()).toEqual({ kind: "no-binary" });
    expect(deps.spawn).not.toHaveBeenCalled();
  });

  it("reports the child's stderr when it exits before announcing", async () => {
    const child = fakeChild(77);
    const { control } = setup({
      spawn: () => {
        child.exit(1);
        return child;
      },
    });
    expect(await control.start()).toEqual({ kind: "failed", error: "port in use" });
  });

  it("reports a spawn that throws", async () => {
    const { control } = setup({
      spawn: () => {
        throw new Error("EACCES");
      },
    });
    expect(await control.start()).toEqual({ kind: "failed", error: "EACCES" });
  });

  it("stops its own child when it never announces in time", async () => {
    const child = fakeChild(55);
    const { control } = setup({ spawn: () => child });
    const result = await control.start();
    expect(result.kind).toBe("failed");
    expect(child.kill).toHaveBeenCalledTimes(1);
  });
});

describe("local model server: stop and ownership", () => {
  it("stops the server this window started", async () => {
    const { control, children } = setup();
    await control.start();
    expect(control.stop()).toEqual({ kind: "stopped" });
    expect(children[0]!.kill).toHaveBeenCalledTimes(1);
  });

  it("never kills a server it did not start — it reports it instead", async () => {
    const kill = vi.spyOn(process, "kill");
    const { control, alive, setFile } = setup();
    alive.add(1234);
    setFile(announcement(11434, 1234));
    expect(control.stop()).toEqual({ kind: "foreign", pid: 1234 });
    expect(kill).not.toHaveBeenCalled();
    kill.mockRestore();
  });

  it("leaves a reused foreign server running on dispose", async () => {
    const { control, alive, setFile, deps } = setup();
    alive.add(1234);
    setFile(announcement(11434, 1234));
    await control.start();
    control.dispose();
    expect(deps.spawn).not.toHaveBeenCalled();
    expect(control.stop()).toEqual({ kind: "foreign", pid: 1234 });
  });

  it("stops its own server on dispose, once", async () => {
    const { control, children } = setup();
    await control.start();
    control.dispose();
    control.dispose();
    expect(children[0]!.kill).toHaveBeenCalledTimes(1);
  });

  it("says nothing is running when no server is announced", () => {
    expect(setup().control.stop()).toEqual({ kind: "not-running" });
  });
});
