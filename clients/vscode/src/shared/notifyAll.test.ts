import { describe, expect, it, vi } from "vitest";
import { notifyAll } from "./notifyAll";

describe("notifyAll", () => {
  it("regression: a throwing listener is reported and never stops the listeners after it", () => {
    const seen: number[] = [];
    const onError = vi.fn();
    const boom = new Error("closed panel");
    notifyAll(new Set<(n: number) => void>([(n) => seen.push(n), () => { throw boom; }, (n) => seen.push(n * 2)]), 3, onError);
    expect(seen).toEqual([3, 6]);
    expect(onError).toHaveBeenCalledExactlyOnceWith(boom);
  });

  it("regression: a listener may unsubscribe itself while the walk runs", () => {
    const listeners = new Set<(n: number) => void>();
    const seen: string[] = [];
    const once = (): void => { seen.push("once"); listeners.delete(once); };
    listeners.add(once);
    listeners.add(() => seen.push("other"));
    notifyAll(listeners, 1, vi.fn());
    expect(seen).toEqual(["once", "other"]);
    expect(listeners.size).toBe(1);
  });
});
