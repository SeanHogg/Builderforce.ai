import { describe, expect, it } from "vitest";
import { findDuplicateGroups } from "./group.js";
import { handFile, handUnit } from "./handUnits.fixture.js";
import { COMPOUND_PLATFORM_WORDS, PLATFORM_AXES, platformOf, platformTokens, segmentTokens, TARGET_TRIPLE_QUALIFIERS } from "./platforms.js";
import { KMP_SOURCE_SET, OS_ALIASES } from "./sourceSets.js";
import type { CodeUnit } from "./types.js";

const matches = (...units: CodeUnit[]) =>
  findDuplicateGroups(units.map((u) => handFile(u.path, [u]))).map((g) => [g.match, g.platform]);
const OS_LINUX_WIN = { axis: "os", alternatives: ["linux", "win"] };

describe("compound platform words and target-triple qualifiers (data)", () => {
  it("declares x86_64 and x86-64 as compound words, and i686 / i386 as x86 words", () => {
    expect([...COMPOUND_PLATFORM_WORDS].sort()).toEqual(["x86-64", "x86_64"]);
    const arch = PLATFORM_AXES.find((a) => a.axis === "arch")!;
    for (const word of ["x86_64", "x86-64", "i686", "i386"]) expect(arch.alternatives.x86, word).toContain(word);
  });

  it("declares the Rust / GNU target-triple vendor and ABI words as qualifiers", () => {
    expect(TARGET_TRIPLE_QUALIFIERS).toEqual(["unknown", "pc", "gnu", "musl", "msvc", "eabi", "eabihf", "none"]);
  });
});

describe("segmentTokens keeps a compound word whole", () => {
  it("rejoins adjacent parts into a declared compound word, longest first", () => {
    expect(segmentTokens("linux_x86_64")).toEqual(["linux_x86_64", "linux", "x86_64"]);
    expect(segmentTokens("Windows-x86-64")).toEqual(["windows-x86-64", "windows", "x86-64"]);
    expect(segmentTokens("x86_64-unknown-linux-gnu")).toEqual(["x86_64-unknown-linux-gnu", "x86_64", "unknown", "linux", "gnu"]);
    expect(segmentTokens("i686-pc-windows-msvc")).toEqual(["i686-pc-windows-msvc", "i686", "pc", "windows", "msvc"]);
  });

  it("a compound with a non-platform part still names nothing", () => {
    expect(segmentTokens("x86_64_helpers")).toEqual(["x86_64_helpers"]);
    expect(segmentTokens("x86_65")).toEqual(["x86_65"]);
  });

  it("regression: linux_x86_64 names linux on os and x86 on arch; x86_64-unknown-linux-gnu likewise", () => {
    expect(platformOf({ path: "a/linux_x86_64/io.c", name: "io" }, "os")).toBe("linux");
    expect(platformOf({ path: "a/linux_x86_64/io.c", name: "io" }, "arch")).toBe("x86");
    expect(platformOf({ path: "t/x86_64-unknown-linux-gnu/io.c", name: "io" }, "os")).toBe("linux");
    expect(platformOf({ path: "t/x86_64-unknown-linux-gnu/io.c", name: "io" }, "arch")).toBe("x86");
  });

  it("regression: a/linux_x86_64/io.c + a/windows_x86_64/io.c is an os platform alternative", () => {
    expect(matches(handUnit("a/linux_x86_64/io.c", "io"), handUnit("a/windows_x86_64/io.c", "io")))
      .toEqual([["platform-alternative", OS_LINUX_WIN]]);
  });

  it("regression: x86_64-unknown-linux-gnu/ + x86_64-pc-windows-msvc/ is an os platform alternative", () => {
    expect(matches(handUnit("t/x86_64-unknown-linux-gnu/io.c", "io"), handUnit("t/x86_64-pc-windows-msvc/io.c", "io")))
      .toEqual([["platform-alternative", OS_LINUX_WIN]]);
  });

  it("regression: aarch64-unknown-linux-gnu/ + x86_64-unknown-linux-gnu/ is an arch platform alternative", () => {
    expect(matches(handUnit("t/aarch64-unknown-linux-gnu/io.c", "io"), handUnit("t/x86_64-unknown-linux-gnu/io.c", "io")))
      .toEqual([["platform-alternative", { axis: "arch", alternatives: ["arm", "x86"] }]]);
  });
});

describe("a segment of qualifiers only names nothing", () => {
  it("segmentTokens adds no part for a qualifier-only segment", () => {
    expect(segmentTokens("os_impl")).toEqual(["os_impl"]);
    expect(segmentTokens("gnu_impl")).toEqual(["gnu_impl"]);
    expect(segmentTokens("arch-target")).toEqual(["arch-target"]);
  });

  it("platformOf for a/os_impl/io.c is undefined on both axes", () => {
    expect(platformOf({ path: "a/os_impl/io.c", name: "io" }, "os")).toBeUndefined();
    expect(platformOf({ path: "a/os_impl/io.c", name: "io" }, "arch")).toBeUndefined();
  });

  it("regression: a/os_impl/io.c + a/arch_target/io.c stays near", () => {
    expect(matches(handUnit("a/os_impl/io.c", "io"), handUnit("a/arch_target/io.c", "io"))).toEqual([["near", undefined]]);
  });

  it("regression: a/gnu_impl/io.c + a/musl_impl/io.c stays near", () => {
    expect(matches(handUnit("a/gnu_impl/io.c", "io"), handUnit("a/musl_impl/io.c", "io"))).toEqual([["near", undefined]]);
  });
});

describe("a source-set segment's arch value applies only to platform-bound code", () => {
  it("regression: a JS s/iosArm64Main/f.js + s/iosX64Main/f.js pair stays near", () => {
    expect(platformOf({ path: "s/iosArm64Main/f.js", name: "f" }, "arch")).toBeUndefined();
    expect(matches(handUnit("s/iosArm64Main/f.js", "f"), handUnit("s/iosX64Main/f.js", "f"))).toEqual([["near", undefined]]);
  });

  it("regression: the Kotlin s/iosArm64Main/F.kt + s/iosX64Main/F.kt pair is still an arch platform alternative", () => {
    expect(matches(handUnit("s/iosArm64Main/F.kt", "f"), handUnit("s/iosX64Main/F.kt", "f")))
      .toEqual([["platform-alternative", { axis: "arch", alternatives: ["arm", "x86"] }]]);
  });

  it("regression: whole-segment and split arch words still apply to every language (JS arm64/ + linux_x64/)", () => {
    expect(platformOf({ path: "s/arm64/f.js", name: "f" }, "arch")).toBe("arm");
    expect(platformOf({ path: "s/linux_x64/f.js", name: "f" }, "arch")).toBe("x86");
    expect(matches(handUnit("s/arm64/f.js", "f"), handUnit("s/linux_x64/f.js", "f")))
      .toEqual([["platform-alternative", { axis: "arch", alternatives: ["arm", "x86"] }]]);
  });
});

describe("OS_ALIASES is the os axis's one alias table", () => {
  it("declares mingw / tvos / watchos, and both the os axis and the KMP shape reference it", () => {
    expect(OS_ALIASES).toEqual({ mingw: "win", tvos: "mac", watchos: "mac" });
    expect(KMP_SOURCE_SET.aliases).toBe(OS_ALIASES);
    expect(PLATFORM_AXES.find((a) => a.axis === "os")!.aliases).toBe(OS_ALIASES);
  });

  it("a plain mingw/ directory names win", () => {
    expect(platformOf({ path: "src/mingw/io.c", name: "io" }, "os")).toBe("win");
  });

  it("a foo_mingw.c stem names win (stem tokens: foo_mingw, foo, mingw)", () => {
    expect([...platformTokens({ path: "src/foo_mingw.c", name: "io" }, false)]).toEqual(["src", "foo_mingw", "foo", "mingw"]);
    expect(platformOf({ path: "src/foo_mingw.c", name: "io" }, "os")).toBe("win");
  });
});
