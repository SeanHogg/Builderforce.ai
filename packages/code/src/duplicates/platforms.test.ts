import { describe, expect, it } from "vitest";
import { findDuplicateGroups } from "./group.js";
import { handFile, handSignature, handUnit } from "./handUnits.js";
import { platformOf, platformSplitOf, platformTokens } from "./platforms.js";
import type { CodeUnit } from "./types.js";

const groupsOf = (...units: CodeUnit[]) => findDuplicateGroups(units.map((u) => handFile(u.path, [u])));

describe("platformOf", () => {
  it("regression: resolves from a directory segment, a file-stem token and a unit-name token", () => {
    expect(platformOf({ path: "simd/neon/float.rs", name: "axpy" }, "arch")).toBe("arm");
    expect(platformOf({ path: "src/axpy_avx2.c", name: "axpy" }, "arch")).toBe("x86");
    expect(platformOf({ path: "src/foo-arm64.c", name: "foo" }, "arch")).toBe("arm");
    expect(platformOf({ path: "sys/stat_amd64.go", name: "stat" }, "arch")).toBe("x86");
    expect(platformOf({ path: "sys/stat_linux.go", name: "stat" }, "os")).toBe("linux");
    expect(platformOf({ path: "src/kernels.rs", name: "axpy_neon" }, "arch")).toBe("arm");
    expect(platformOf({ path: "src/kernels.ts", name: "axpyNeon" }, "arch")).toBe("arm");
    expect(platformOf({ path: "src/kernels.ts", name: "sumWasm32Fast" }, "arch")).toBe("wasm");
    expect(platformOf({ path: "src/x86_64/k.rs", name: "k" }, "arch")).toBe("x86");
  });

  it("regression: matches whole tokens only, never a substring", () => {
    expect(platformOf({ path: "src/warm.c", name: "warm" }, "arch")).toBeUndefined();
    expect(platformOf({ path: "src/swing.c", name: "swing" }, "os")).toBeUndefined();
    expect(platformOf({ path: "src/swing.c", name: "swing" }, "arch")).toBeUndefined();
    expect(platformOf({ path: "src/charm.c", name: "sparse" }, "arch")).toBeUndefined();
    expect(platformTokens({ path: "src/warm.c", name: "warm" })).toEqual(new Set(["src", "warm"]));
  });

  it("regression: two different alternatives on one axis resolve to none; two tokens of one alternative resolve to it", () => {
    expect(platformOf({ path: "simd/neon/float.rs", name: "axpy_avx2" }, "arch")).toBeUndefined();
    expect(platformOf({ path: "simd/aarch64/float.rs", name: "axpy_neon" }, "arch")).toBe("arm");
  });

  it("regression: an unknown axis resolves to nothing", () => {
    expect(platformOf({ path: "simd/neon/float.rs", name: "axpy" }, "gpu")).toBeUndefined();
  });
});

describe("platformSplitOf", () => {
  it("regression: one distinct alternative per member is a split, alternatives sorted", () => {
    expect(platformSplitOf([
      { path: "simd/x86/float.rs", name: "axpy_avx2" }, { path: "simd/neon/float.rs", name: "axpy_neon" },
      { path: "simd/wasm/float.rs", name: "axpy" },
    ])).toEqual({ axis: "arch", alternatives: ["arm", "wasm", "x86"] });
    expect(platformSplitOf([{ path: "x_linux.go", name: "X" }, { path: "x_darwin.go", name: "X" }]))
      .toEqual({ axis: "os", alternatives: ["linux", "mac"] });
  });

  it("regression: two members in one alternative, a member with none, or one member is no split", () => {
    expect(platformSplitOf([{ path: "a.c", name: "f_avx2" }, { path: "b.c", name: "f_sse" }])).toBeUndefined();
    expect(platformSplitOf([{ path: "a.c", name: "f_neon" }, { path: "b.c", name: "f" }])).toBeUndefined();
    expect(platformSplitOf([{ path: "a.c", name: "f_neon" }])).toBeUndefined();
  });

  it("regression: the second axis is tried when the first does not split", () => {
    expect(platformSplitOf([{ path: "x86/io_linux.c", name: "f" }, { path: "x86/io_win32.c", name: "f" }]))
      .toEqual({ axis: "os", alternatives: ["linux", "win"] });
  });
});

describe("findDuplicateGroups platform alternatives", () => {
  it("regression: a near pair, one per architecture, is a platform-alternative group with the near anchor", () => {
    const neon = handUnit("simd/neon/float.rs", "axpy_neon");
    const avx = handUnit("simd/x86/float.rs", "axpy_avx2");
    const groups = groupsOf(neon, avx);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      match: "platform-alternative", anchor: neon.hash, id: `platform-alternative:${neon.hash}`,
      platform: { axis: "arch", alternatives: ["arm", "x86"] },
    });
    expect(groups[0]!.members.map((m) => m.name)).toEqual(["axpy_neon", "axpy_avx2"]);
  });

  it("regression: a same-name pair, one per OS, is a platform-alternative group with the os split", () => {
    const linux = handUnit("sys/x_linux.go", "Stat", { signature: handSignature(2, 32) });
    const darwin = handUnit("sys/x_darwin.go", "Stat", { signature: handSignature(3, 32) });
    const groups = groupsOf(linux, darwin);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      match: "platform-alternative", anchor: "name:Stat", id: "platform-alternative:name:Stat", name: "Stat",
      platform: { axis: "os", alternatives: ["linux", "mac"] },
    });
  });

  it("regression: an exact pair across neon and x86 stays exact", () => {
    const groups = groupsOf(handUnit("simd/neon/float.rs", "axpy_neon", { hash: "same" }),
      handUnit("simd/x86/float.rs", "axpy_avx2", { hash: "same" }));
    expect(groups.map((g) => [g.match, g.platform])).toEqual([["exact", undefined]]);
  });

  it("regression: two members of one alternative (avx2 + sse) stay near", () => {
    const groups = groupsOf(handUnit("simd/a.rs", "axpy_avx2"), handUnit("simd/b.rs", "axpy_sse"));
    expect(groups.map((g) => g.match)).toEqual(["near"]);
    expect(groups[0]!.platform).toBeUndefined();
  });

  it("regression: a member with no platform keeps the group near", () => {
    const groups = groupsOf(handUnit("simd/neon/float.rs", "axpy_neon"), handUnit("simd/generic/float.rs", "axpy"));
    expect(groups.map((g) => g.match)).toEqual(["near"]);
  });

  it("regression: warm.c and swing.c are not arm and win, so their near pair stays near", () => {
    const groups = groupsOf(handUnit("src/warm.c", "warm"), handUnit("src/swing.c", "swing"));
    expect(groups.map((g) => g.match)).toEqual(["near"]);
  });
});
