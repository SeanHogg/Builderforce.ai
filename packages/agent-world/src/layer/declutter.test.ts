import { describe, expect, it } from "vitest";
import { firstWord, nextCompact, packPlates, type PackItem, type PackMemory } from "./declutter.js";

const stage = { width: 800, height: 600 };
const item = (id: string, extra: Partial<PackItem> = {}): PackItem => ({
  id, ax: 400, ay: 300, fy: 360, pw: 120, ph: 30, ew: 0, eh: 0, rank: 0, depth: 10, ...extra,
});
const pack = (items: PackItem[], occupied = [] as { x0: number; x1: number; y0: number; y1: number }[], memory = new Map<string, PackMemory>(), now = 10_000) =>
  new Map(packPlates(items, stage, occupied, memory, { now, ease: 1 }).map((plate) => [plate.id, plate]));

describe("plate packing", () => {
  it("stands a lone plate right above its figure, centred, with no leader line", () => {
    const plate = pack([item("a")]).get("a")!;
    expect(plate).toMatchObject({ left: 400, top: 300, flip: false, lead: 0, mode: "", extra: null });
  });

  it("stacks a second plate upward and draws a leader line down to its figure", () => {
    const plates = pack([item("a", { rank: 1 }), item("b")]);
    expect(plates.get("a")!.top).toBe(300);
    const b = plates.get("b")!;
    expect(b.top).toBeLessThan(300 - 30);
    expect(b.lead).toBeGreaterThan(0);
    expect(b.flip).toBe(false);
  });

  it("flips below the figure when the stack would leave the top of the stage", () => {
    const plate = pack([item("a", { ay: 20, fy: 60 })]).get("a")!;
    expect(plate.flip).toBe(true);
    expect(plate.top).toBeGreaterThan(60);
  });

  it("packs around the HUD chrome instead of under it", () => {
    const chrome = { x0: 300, x1: 500, y0: 250, y1: 305 };
    const plate = pack([item("a")], [chrome]).get("a")!;
    expect(plate.top).toBeLessThanOrEqual(chrome.y0);
  });

  it("puts the card above the plate with an arrow pointing down at it", () => {
    const plate = pack([item("a", { ew: 200, eh: 60 })]).get("a")!;
    expect(plate.extra).toMatchObject({ left: 400, top: 300 - 30 - 8, dir: "down", arrow: 100 });
  });

  it("keeps a plate inside the stage, 8px from the edge", () => {
    expect(pack([item("a", { ax: 2 })]).get("a")!.left).toBe(8 + 60);
    expect(pack([item("a", { ax: 799 })]).get("a")!.left).toBe(800 - 8 - 60);
  });

  it("draws the nearer plate on top", () => {
    const plates = pack([item("near", { depth: 5, ax: 100 }), item("far", { depth: 50, ax: 600 })]);
    expect(plates.get("near")!.zIndex).toBeGreaterThan(plates.get("far")!.zIndex);
  });

  it("turns plates past the limit into dots", () => {
    const plates = packPlates([item("a", { rank: 2, ax: 100 }), item("b", { rank: 1, ax: 600 })], stage, [], new Map(), { now: 0, ease: 1, limit: 1 });
    expect(plates.find((p) => p.id === "b")!.mode).toBe("dot");
    expect(plates.find((p) => p.id === "a")!.mode).toBe("");
  });

  it("eases toward the packed spot from where it was drawn", () => {
    const memory = new Map<string, PackMemory>([["a", { dy: -40, mode: "", modeAt: 0 }]]);
    const plate = packPlates([item("a")], stage, [], memory, { now: 0, ease: 0.5 })[0]!;
    expect(plate.memory.dy).toBe(-20);
    expect(plate.top).toBe(280);
  });
});

describe("compact hysteresis", () => {
  it("shrinks a step at a time when pushed far, and grows back only when well clear for a while", () => {
    expect(nextCompact("", 0, 200, 1000)).toBe("name");
    expect(nextCompact("name", 0, 200, 1000)).toBe("dot");
    expect(nextCompact("name", 900, 200, 1000)).toBe("name");
    expect(nextCompact("dot", 0, 30, 1000)).toBe("dot");
    expect(nextCompact("dot", 0, 30, 3000)).toBe("");
    expect(nextCompact("dot", 0, 80, 3000)).toBe("dot");
  });

  it("says the first word of the name beside a dot", () => {
    expect(firstWord("  Site builder ")).toBe("Site");
    expect(firstWord("")).toBe("");
  });
});
