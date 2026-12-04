import { describe, expect, it, vi } from "vitest";
import { consolidationMarkerContent, consolidationMetadata } from "@seanhogg/builderforce-memory/working";
import { promoteOnConsolidationMarker } from "./promoteOnConsolidation";

const marker = {
  role: "assistant",
  content: consolidationMarkerContent("a note"),
  metadata: consolidationMetadata({ keepFromId: 3, folded: 4 }),
};

function adapter() {
  const sendMessages = vi.fn(async () => [{ id: 1 }]);
  return { sendMessages } as unknown as Parameters<typeof promoteOnConsolidationMarker>[0];
}

describe("promoteOnConsolidationMarker", () => {
  it("regression: saving a consolidation marker (auto fold or manual) promotes once and returns the saved rows", async () => {
    const onMarker = vi.fn(async () => undefined);
    const p = promoteOnConsolidationMarker(adapter(), onMarker, () => undefined);
    const saved = await p.sendMessages(7, [marker] as never, undefined);
    expect(saved).toEqual([{ id: 1 }]);
    expect(onMarker).toHaveBeenCalledTimes(1);
  });

  it("does not promote for an ordinary message", async () => {
    const onMarker = vi.fn(async () => undefined);
    const p = promoteOnConsolidationMarker(adapter(), onMarker, () => undefined);
    await p.sendMessages(7, [{ role: "user", content: "hi" }] as never, undefined);
    expect(onMarker).not.toHaveBeenCalled();
  });

  it("reports a failed promotion and still resolves the save", async () => {
    const report = vi.fn();
    const p = promoteOnConsolidationMarker(adapter(), async () => { throw new Error("disk"); }, report);
    await expect(p.sendMessages(7, [marker] as never, undefined)).resolves.toEqual([{ id: 1 }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(report).toHaveBeenCalledWith(expect.stringContaining("disk"));
  });
});
