import { describe, expect, it } from "vitest";
import { createPauseGate } from "./pauseGate.js";

/** Whether a promise has settled after the microtasks queued so far ran. */
async function settled(p: Promise<unknown>): Promise<boolean> {
  let done = false;
  void p.then(() => {
    done = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return done;
}

describe("createPauseGate", () => {
  it("starts open: wait resolves at once and nothing reads paused", async () => {
    const gate = createPauseGate();
    expect(gate.paused).toBe(false);
    expect(gate.pausedAt).toBeUndefined();
    expect(await settled(gate.wait())).toBe(true);
  });

  it("pause holds every waiter until resume, and records when it began", async () => {
    const gate = createPauseGate();
    expect(gate.pause(1234)).toBe(true);
    expect(gate.paused).toBe(true);
    expect(gate.pausedAt).toBe(1234);
    const first = gate.wait();
    const second = gate.wait();
    expect(await settled(first)).toBe(false);
    expect(gate.resume()).toBe(true);
    expect(await settled(first)).toBe(true);
    expect(await settled(second)).toBe(true);
    expect(gate.pausedAt).toBeUndefined();
  });

  it("a second pause or a resume while open changes nothing", () => {
    const gate = createPauseGate();
    expect(gate.resume()).toBe(false);
    gate.pause(1);
    expect(gate.pause(2)).toBe(false);
    expect(gate.pausedAt).toBe(1);
  });

  it("an aborted signal releases its waiter without a resume, and an already-aborted one never waits", async () => {
    const gate = createPauseGate();
    gate.pause();
    const ac = new AbortController();
    const held = gate.wait(ac.signal);
    expect(await settled(held)).toBe(false);
    ac.abort();
    expect(await settled(held)).toBe(true);
    expect(gate.paused).toBe(true);
    expect(await settled(gate.wait(ac.signal))).toBe(true);
  });

  it("subscribers hear each change, and stop hearing once unsubscribed", () => {
    const gate = createPauseGate();
    const heard: boolean[] = [];
    const off = gate.subscribe((paused) => heard.push(paused));
    gate.pause();
    gate.pause();
    gate.resume();
    off();
    gate.pause();
    expect(heard).toEqual([true, false]);
  });
});
