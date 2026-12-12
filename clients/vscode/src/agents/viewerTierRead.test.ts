import { describe, expect, it } from "vitest";
import { createViewerTierReader } from "./viewerTierRead";

function harness(initialKey: string | undefined = "k1") {
  const state = { key: initialKey as string | undefined, paid: true as boolean | Error };
  const logs: string[] = [];
  const read = createViewerTierReader<void>({
    apiKey: async () => state.key,
    isPaid: async () => {
      if (state.paid instanceof Error) throw state.paid;
      return state.paid;
    },
    log: (m) => logs.push(m),
    describe: (e) => String(e),
  });
  return { state, logs, read };
}

describe("readViewerTier", () => {
  it("regression: a failed tier read keeps the last known paid tier", async () => {
    const { state, logs, read } = harness();
    expect(await read()).toBe("paid");
    state.paid = new Error("timed out");
    expect(await read()).toBe("paid");
    expect(logs.join("\n")).toContain("keeping the last known paid tier");
  });

  it("a failed read with nothing read yet counts as free, and says so", async () => {
    const { state, logs, read } = harness();
    state.paid = new Error("down");
    expect(await read()).toBe("free");
    expect(logs).toHaveLength(1);
  });

  it("signing out forgets the tier, and another account does not inherit it", async () => {
    const { state, read } = harness();
    await read();
    state.paid = new Error("down");
    state.key = undefined;
    expect(await read()).toBe("signedOut");
    state.key = "k1";
    expect(await read()).toBe("free");
    state.paid = true;
    await read();
    state.key = "k2";
    state.paid = new Error("down");
    expect(await read()).toBe("free");
  });

  it("a successful read refreshes the tier (paid to free)", async () => {
    const { state, read } = harness();
    await read();
    state.paid = false;
    expect(await read()).toBe("free");
    state.paid = new Error("down");
    expect(await read()).toBe("free");
  });
});
