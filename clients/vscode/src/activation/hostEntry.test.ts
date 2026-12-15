import { setImmediate } from "node:timers";
import { describe, expect, it } from "vitest";
import { loadActivationHost } from "./hostEntry";

describe("loadActivationHost", () => {
  it("regression: cold modules leave the host event loop between groups and activation returns the real entry", async () => {
    const events: string[] = [];
    const runtime = { activate() {}, deactivate() {} };
    const loaded = await loadActivationHost(["store.js", "commands.js", "runtime.js"], file => {
      events.push(file);
      return file === "runtime.js" ? runtime : {};
    }, async () => { events.push("pause"); });
    expect(events).toEqual(["store.js", "pause", "commands.js", "pause", "runtime.js"]);
    expect(loaded).toBe(runtime);
  });

  it("lets a queued immediate run before loading the next group by default", async () => {
    const events: string[] = [];
    await loadActivationHost(["store.js", "commands.js", "runtime.js"], file => {
      events.push(file);
      if (file === "store.js") setImmediate(() => { events.push("immediate"); });
    });
    expect(events).toEqual(["store.js", "immediate", "commands.js", "runtime.js"]);
  });

  it("loads a runtime-only manifest without pausing", async () => {
    const runtime = { activate() {}, deactivate() {} };
    const events: string[] = [];
    const loaded = await loadActivationHost(["runtime.js"], file => {
      events.push(file);
      return runtime;
    }, async () => { events.push("pause"); });
    expect(events).toEqual(["runtime.js"]);
    expect(loaded).toBe(runtime);
  });

  it("rejects an empty manifest and propagates a dependency failure", async () => {
    await expect(loadActivationHost([], () => undefined)).rejects.toThrow("manifest is empty");
    const failure = new Error("startup module unavailable");
    const loaded: string[] = [];
    await expect(loadActivationHost(["broken.js", "runtime.js"], file => {
      loaded.push(file);
      throw failure;
    })).rejects.toBe(failure);
    expect(loaded).toEqual(["broken.js"]);
  });
});
