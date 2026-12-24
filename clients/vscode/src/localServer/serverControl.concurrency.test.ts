import { describe, expect, it, vi } from "vitest";
import type { BfiAnnouncement } from "@seanhogg/builderforce-local-inference";
import { createLocalServerControl, type LocalServerDeps, type ServerChild } from "./serverControl";

function fakeChild(pid: number) {
  let exited: { code: number | null } | undefined;
  const child: ServerChild & { kill: ReturnType<typeof vi.fn> } = {
    pid,
    kill: vi.fn(() => {
      exited ??= { code: null };
    }),
    exited: () => exited,
    stderrTail: () => "",
  };
  return child;
}

/** A server that never announces on its own: `announce()` makes it. */
function setup() {
  let file: BfiAnnouncement | null = null;
  let clock = 0;
  let releaseBinary: (() => void) | undefined;
  const binaryGate = new Promise<void>((resolve) => {
    releaseBinary = resolve;
  });
  const children: ReturnType<typeof fakeChild>[] = [];
  const deps: LocalServerDeps = {
    resolveBinary: async () => {
      await binaryGate;
      return "/usr/bin/bfi";
    },
    spawn: vi.fn(() => {
      const child = fakeChild(9100 + children.length);
      children.push(child);
      return child;
    }),
    readAnnouncement: () => file,
    isAlive: (pid) => children.some((c) => c.pid === pid && !c.exited()),
    sleep: async (ms) => {
      clock += ms;
      // A real (short) wait, so the test's own steps interleave with the poll.
      await new Promise((resolve) => setTimeout(resolve, 2));
    },
    now: () => clock,
    announceTimeoutMs: 100_000_000,
  };
  return {
    control: createLocalServerControl(deps),
    deps,
    children,
    releaseBinary: () => releaseBinary?.(),
    announce: (pid: number) => {
      file = { endpoint: { baseUrl: "http://127.0.0.1:11434" }, port: 11434, pid };
    },
  };
}

describe("local model server: one start at a time", () => {
  it("regression: two Start clicks while the binary is being found spawn exactly one server, and Stop kills it", async () => {
    const { control, deps, children, releaseBinary, announce } = setup();
    const first = control.start();
    const second = control.start();
    expect(second).toBe(first);
    releaseBinary();
    await vi.waitFor(() => expect(children).toHaveLength(1));
    announce(children[0]!.pid!);
    const [a, b] = await Promise.all([first, second]);
    expect(a).toEqual({ kind: "running", port: 11434, owned: true, started: true });
    expect(b).toEqual(a);
    expect(deps.spawn).toHaveBeenCalledTimes(1);
    expect(control.stop()).toEqual({ kind: "stopped" });
    expect(children[0]!.kill).toHaveBeenCalledTimes(1);
  });
});

describe("local model server: Stop during a pending Start", () => {
  it("ends the start as stopped, not as a failure, once the child was spawned", async () => {
    const { control, children, releaseBinary } = setup();
    const pending = control.start();
    releaseBinary();
    await vi.waitFor(() => expect(children).toHaveLength(1));
    expect(control.stop()).toEqual({ kind: "stopped" });
    expect(await pending).toEqual({ kind: "stopped" });
    expect(children[0]!.kill).toHaveBeenCalledTimes(1);
  });

  it("ends the start without spawning when Stop comes before the binary is found", async () => {
    const { control, deps, releaseBinary } = setup();
    const pending = control.start();
    expect(control.stop()).toEqual({ kind: "stopped" });
    releaseBinary();
    expect(await pending).toEqual({ kind: "stopped" });
    expect(deps.spawn).not.toHaveBeenCalled();
  });
});
