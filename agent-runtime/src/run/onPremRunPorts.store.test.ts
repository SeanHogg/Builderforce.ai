/**
 * regression: the on-prem one-invocation store declares that it keeps nothing (`durable: false`) only when the surface names no
 * `save` of its own. The on-prem session and its sub-agents discard every state, so the kernel skips their yielded-tick
 * checkpoints. A surface that names its own `save` reads what it is handed, so its store stays durable and every settle still saves
 * to it. (The on-prem owner run, `onPremAdapter`, names none: it reads its record off the outcome's state.)
 */
import { describe, expect, it, vi } from "vitest";
import { inMemoryStore } from "./onPremRunPorts.js";

describe("inMemoryStore", () => {
  it("regression: with no save of the surface's own it keeps nothing and says so", () => {
    const store = inMemoryStore();
    expect(store.durable).toBe(false);
    expect(store.load()).toBeUndefined();
    expect(store.save({} as never)).toBeUndefined();
  });

  it("regression: a surface that only observes rows still keeps no state", () => {
    const appended = vi.fn();
    const store = inMemoryStore({ appended });
    expect(store.durable).toBe(false);
    expect(store.appended).toBe(appended);
  });

  it("regression: a surface that names its own save is durable, and that save is the one called", () => {
    const save = vi.fn();
    const store = inMemoryStore({ save });
    expect(store.durable).toBeUndefined();
    store.save({ step: 3 } as never);
    expect(save).toHaveBeenCalledWith({ step: 3 });
  });
});
