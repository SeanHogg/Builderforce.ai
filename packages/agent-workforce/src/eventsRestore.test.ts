import { describe, expect, it, vi } from "vitest";
import { createEventLog } from "./events.js";

describe("event log restore notification", () => {
  it("regression: restore tells its onRestore listeners after the history is back, even when seq does not jump", () => {
    const log = createEventLog();
    log.emit({ type: "workforce.stopped", reason: "first" });
    const seen: number[] = [];
    log.onRestore(() => seen.push(log.history().length));
    log.restore([{ type: "workforce.stopped", reason: "saved", seq: 1, ts: 0 }]);
    expect(seen).toEqual([1]);
    expect(log.history()[0]).toMatchObject({ reason: "saved", seq: 1 });
  });

  it("regression: an unsubscribed or throwing restore listener never stops the restore", () => {
    const log = createEventLog();
    const off = vi.fn(() => undefined);
    const stop = log.onRestore(off);
    stop();
    log.onRestore(() => {
      throw new Error("view");
    });
    const after = vi.fn();
    log.onRestore(after);
    log.restore([]);
    expect(off).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
  });

  it("regression: a throwing restore or emit listener is reported through onError, not swallowed", () => {
    const errors: unknown[] = [];
    const log = createEventLog({ onError: (error) => errors.push(error) });
    log.onRestore(() => {
      throw new Error("restore view");
    });
    log.subscribe(() => {
      throw new Error("emit view");
    });
    log.restore([]);
    log.emit({ type: "workforce.stopped", reason: "x" });
    expect(errors.map((error) => (error as Error).message)).toEqual(["restore view", "emit view"]);
  });
});
