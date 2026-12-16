/**
 * DEFER-G023: `spawnBlobReader`'s `git cat-file --batch` starts through the git start gate, lazily on the first read, instead
 * of spawning in the same tick the reader is built.
 */

import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { spawnBlobReader, type BatchProcess } from "./gitBlobReader";

function fakeBatch() {
  const stdout = new EventEmitter();
  const stdin = Object.assign(new EventEmitter(), { write: vi.fn(), end: vi.fn() });
  const proc = Object.assign(new EventEmitter(), { stdout, stdin });
  return proc as typeof proc & BatchProcess;
}

function manualGate() {
  const releases: Array<() => void> = [];
  const startTurn = vi.fn(() => new Promise<void>((resolve) => releases.push(resolve)));
  return { startTurn, releaseNext: () => releases.shift()!() };
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("spawnBlobReader: the git start gate", () => {
  it("regression: building the reader spawns nothing; the first read spawns only after its gate turn", async () => {
    const gate = manualGate();
    const proc = fakeBatch();
    const spawnBatch = vi.fn(() => proc);
    const reader = spawnBlobReader("/repo", "abc123", vi.fn(), { startTurn: gate.startTurn, spawnBatch });
    expect(spawnBatch).not.toHaveBeenCalled();

    const answer = reader.read("src/a.ts");
    await settle();
    expect(gate.startTurn).toHaveBeenCalledTimes(1);
    expect(spawnBatch).not.toHaveBeenCalled();

    gate.releaseNext();
    await settle();
    expect(spawnBatch).toHaveBeenCalledWith("/repo");
    expect(proc.stdin.write).toHaveBeenCalledWith("abc123:src/a.ts\n");

    proc.stdout.emit("data", Buffer.from("0123abcd blob 5\nhello\n"));
    await expect(answer).resolves.toBe("hello");
  });

  it("regression: later reads reuse the one process and keep request order (one gate turn in all)", async () => {
    const gate = manualGate();
    const proc = fakeBatch();
    const reader = spawnBlobReader("/repo", "c1", vi.fn(), { startTurn: gate.startTurn, spawnBatch: () => proc });
    const first = reader.read("a");
    const second = reader.read("b");
    gate.releaseNext();
    await settle();
    expect(gate.startTurn).toHaveBeenCalledTimes(1);
    expect(proc.stdin.write.mock.calls.map((c) => c[0])).toEqual(["c1:a\n", "c1:b\n"]);
    proc.stdout.emit("data", Buffer.from("aa blob 1\nA\nb missing\n"));
    await expect(first).resolves.toBe("A");
    await expect(second).resolves.toBeUndefined();
  });

  it("regression: a reader closed before any read never takes a turn or starts git", async () => {
    const gate = manualGate();
    const spawnBatch = vi.fn(() => fakeBatch());
    const reader = spawnBlobReader("/repo", "c1", vi.fn(), { startTurn: gate.startTurn, spawnBatch });
    reader.close();
    await expect(reader.read("a")).resolves.toBeUndefined();
    expect(gate.startTurn).not.toHaveBeenCalled();
    expect(spawnBatch).not.toHaveBeenCalled();
  });

  it("regression: close after a read ends stdin only after that read's request was written", async () => {
    const gate = manualGate();
    const proc = fakeBatch();
    const reader = spawnBlobReader("/repo", "c1", vi.fn(), { startTurn: gate.startTurn, spawnBatch: () => proc });
    void reader.read("a");
    reader.close();
    gate.releaseNext();
    await settle();
    expect(proc.stdin.write).toHaveBeenCalledWith("c1:a\n");
    expect(proc.stdin.end).toHaveBeenCalledTimes(1);
    expect(proc.stdin.write.mock.invocationCallOrder[0]).toBeLessThan(proc.stdin.end.mock.invocationCallOrder[0]!);
  });

  it("regression: a spawn that throws is reported and the waiting read resolves absent", async () => {
    const gate = manualGate();
    const onError = vi.fn();
    const failure = new Error("spawn EPERM");
    const reader = spawnBlobReader("/repo", "c1", onError, { startTurn: gate.startTurn, spawnBatch: () => { throw failure; } });
    const answer = reader.read("a");
    gate.releaseNext();
    await expect(answer).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith(failure);
  });

  it("regression: after a spawn that throws, a read issued LATER resolves absent instead of hanging", async () => {
    const gate = manualGate();
    const reader = spawnBlobReader("/repo", "c1", vi.fn(), { startTurn: gate.startTurn, spawnBatch: () => { throw new Error("spawn EPERM"); } });
    const first = reader.read("a");
    gate.releaseNext();
    await withinGuard(first);
    await expect(withinGuard(reader.read("b"))).resolves.toBeUndefined();
  });

  it("regression: after the child emits 'error', a later read resolves absent instead of hanging", async () => {
    const gate = manualGate();
    const proc = fakeBatch();
    const onError = vi.fn();
    const reader = spawnBlobReader("/repo", "c1", onError, { startTurn: gate.startTurn, spawnBatch: () => proc });
    const first = reader.read("a");
    gate.releaseNext();
    await settle();
    const failure = new Error("git died");
    proc.emit("error", failure);
    await expect(withinGuard(first)).resolves.toBeUndefined();
    await expect(withinGuard(reader.read("b"))).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith(failure);
    expect(proc.stdin.write).toHaveBeenCalledTimes(1);
  });
});

const GUARD_MS = 1_000;
/** Races a guard timer, so a read that never settles fails the test instead of hanging it. */
function withinGuard<T>(p: Promise<T>): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`did not settle within ${GUARD_MS} ms`)), GUARD_MS))]);
}
