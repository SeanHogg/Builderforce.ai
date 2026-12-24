import { describe, expect, it } from "vitest";
import { findDuplicateGroups } from "./group.js";
import { handFile, handSignature, handUnit } from "./handUnits.fixture.js";
import { isPlatformBound } from "./languages.js";
import { platformOf, platformSplitOf } from "./platforms.js";
import type { CodeUnit } from "./types.js";

const groupsOf = (...units: CodeUnit[]) => findDuplicateGroups(units.map((u) => handFile(u.path, [u])));
const matches = (...units: CodeUnit[]) => groupsOf(...units).map((g) => [g.match, g.platform]);
const OS_LINUX_MAC = { axis: "os", alternatives: ["linux", "mac"] };

describe("isPlatformBound", () => {
  it("is true for the OS-bound languages and false for JS/TS, Python, Ruby and PHP", () => {
    for (const language of ["c", "cpp", "rust", "go", "swift", "c_sharp"]) expect(isPlatformBound(language, "src/a.x")).toBe(true);
    for (const language of ["js", "python", "ruby", "php", "unknown"]) expect(isPlatformBound(language, "app/android/a.x")).toBe(false);
  });

  it("is true for Java and Kotlin only under a KMP source-set segment (androidMain), never a bare android/ directory", () => {
    expect(isPlatformBound("java", "app/android/src/Format.java")).toBe(false);
    expect(isPlatformBound("kotlin", "shared/src/androidMain/kotlin/Format.kt")).toBe(true);
    expect(isPlatformBound("kotlin", "shared\\src\\AndroidMain\\Format.kt")).toBe(false);
    expect(isPlatformBound("kotlin", "shared\\src\\androidMain\\Format.kt")).toBe(true);
    expect(isPlatformBound("java", "app/windows/Format.java")).toBe(false);
    // The file stem is not a source set: only directory segments are.
    expect(isPlatformBound("java", "app/src/android.java")).toBe(false);
  });

  it("regression: Kotlin Multiplatform source sets match only by the one source-set shape (iosMain), not by a bare OS directory or substring", () => {
    expect(isPlatformBound("kotlin", "shared/src/iosMain/kotlin/Fmt.kt")).toBe(true);
    expect(isPlatformBound("java", "app/ios/Fmt.java")).toBe(false);
    expect(isPlatformBound("kotlin", "shared/src/commonMain/kotlin/Fmt.kt")).toBe(false);
    expect(isPlatformBound("kotlin", "shared/src/androidx/Fmt.kt")).toBe(false);
    expect(isPlatformBound("kotlin", "shared/src/ANDROIDMAIN/Fmt.kt")).toBe(false);
  });
});

describe("the os axis applies only to OS-bound code", () => {
  it("regression: a JS / TS / Python ios/ + android/ near copy stays a failing near group", () => {
    expect(matches(handUnit("app/ios/format.ts", "format"), handUnit("app/android/format.ts", "format"))).toEqual([["near", undefined]]);
    expect(matches(handUnit("app/ios/fmt.py", "fmt"), handUnit("app/android/fmt.py", "fmt"))).toEqual([["near", undefined]]);
    expect(matches(handUnit("lib/win/io.rb", "io"), handUnit("lib/linux/io.rb", "io"))).toEqual([["near", undefined]]);
  });

  it("regression: a C ios/ + android/ pair and a Swift ios/ + linux/ pair are still platform alternatives", () => {
    expect(matches(handUnit("port/ios/format.c", "format"), handUnit("port/android/format.c", "format")))
      .toEqual([["platform-alternative", OS_LINUX_MAC]]);
    expect(matches(handUnit("Sources/ios/Format.swift", "format"), handUnit("Sources/linux/Format.swift", "format")))
      .toEqual([["platform-alternative", OS_LINUX_MAC]]);
  });

  it("regression: Java splits on the os axis only when EVERY member is in a KMP source set", () => {
    expect(matches(handUnit("app/android/Format.java", "format"), handUnit("app/windows/Format.java", "format"))).toEqual([["near", undefined]]);
    expect(matches(handUnit("app/linux/Format.java", "format"), handUnit("app/windows/Format.java", "format"))).toEqual([["near", undefined]]);
  });

  it("regression: app/android/Util.java + desktop/windows/Util.java (one member not OS-bound) stays a failing near group", () => {
    expect(matches(handUnit("app/android/Util.java", "util"), handUnit("desktop/windows/Util.java", "util"))).toEqual([["near", undefined]]);
    expect(platformSplitOf([{ path: "app/android/Util.java", name: "util" }, { path: "desktop/windows/Util.java", name: "util" }])).toBeUndefined();
  });

  it("regression: Java under bare push/android/ + push/ios/ directories (no source set) stays a failing near group", () => {
    const android = handUnit("server/src/main/java/push/android/Sender.java", "send");
    const ios = handUnit("server/src/main/java/push/ios/Sender.java", "send");
    expect(matches(android, ios)).toEqual([["near", undefined]]);
    expect(platformSplitOf([android, ios])).toBeUndefined();
  });

  it("regression: Java and Kotlin are OS-bound under any KMP source-set segment (androidTest, iosArm64Main), not a look-alike", () => {
    expect(isPlatformBound("kotlin", "shared/src/androidTest/kotlin/FmtTest.kt")).toBe(true);
    expect(isPlatformBound("kotlin", "shared/src/iosArm64Main/kotlin/Fmt.kt")).toBe(true);
    expect(isPlatformBound("java", "lib/src/linuxX64Main/Fmt.java")).toBe(true);
    expect(isPlatformBound("kotlin", "shared/src/jvmMain/kotlin/Fmt.kt")).toBe(false);
    expect(isPlatformBound("kotlin", "app/windowsHelpers/Fmt.kt")).toBe(false);
    expect(isPlatformBound("kotlin", "app/androidUtils/Fmt.kt")).toBe(false);
  });

  it("regression: a Kotlin androidMain/ + iosMain/ near pair is a platform alternative (os: linux, mac)", () => {
    expect(matches(handUnit("shared/src/androidMain/kotlin/Fmt.kt", "fmt"), handUnit("shared/src/iosMain/kotlin/Fmt.kt", "fmt")))
      .toEqual([["platform-alternative", OS_LINUX_MAC]]);
    expect(platformSplitOf([{ path: "shared/src/androidMain/kotlin/Fmt.kt", name: "fmt" }, { path: "shared/src/iosMain/kotlin/Fmt.kt", name: "fmt" }]))
      .toEqual(OS_LINUX_MAC);
  });

  it("regression: a source-set segment counts as a directory segment only (a camelCase look-alike or the file stem never does)", () => {
    expect(platformOf({ path: "src/iosMain/Fmt.kt", name: "fmt" }, "os")).toBe("mac");
    expect(platformOf({ path: "src/neonKernels/k.c", name: "k" }, "arch")).toBeUndefined();
    expect(platformOf({ path: "src/fmtAndroid.c", name: "fmt" }, "os")).toBeUndefined();
  });

  it("regression: a stamped language wins over the path's (a unit read as JS stays not OS-bound)", () => {
    expect(platformSplitOf([{ path: "a/win/x.c", name: "x", language: "js" }, { path: "a/linux/x.c", name: "x", language: "js" }])).toBeUndefined();
    expect(platformSplitOf([{ path: "a/win/x.c", name: "x" }, { path: "a/linux/x.c", name: "x" }])).toEqual({ axis: "os", alternatives: ["linux", "win"] });
  });

  it("regression: the arch axis is unchanged for JS (a neon/ + x86/ pair is still a platform alternative)", () => {
    expect(matches(handUnit("simd/neon/k.ts", "k"), handUnit("simd/x86/k.ts", "k")))
      .toEqual([["platform-alternative", { axis: "arch", alternatives: ["arm", "x86"] }]]);
  });
});

describe("nested pairs of a platform-alternative parent", () => {
  const cls = (path: string) => handUnit(path, "FileSystem", { kind: "class", startLine: 1, endLine: 50, hash: `c:${path}` });
  const method = (path: string, name: string, startLine: number) => handUnit(path, name, {
    kind: "method", startLine, endLine: startLine + 10, hash: `m:${path}:${name}`, signature: handSignature(5, 0),
  });

  it("regression: the near methods of two platform classes are listed, folded into the one class split (counted once)", () => {
    const files = ["win/FileSystem.cs", "linux/FileSystem.cs"].map((p) => handFile(p, [cls(p), method(p, "read", 10)]));
    const groups = findDuplicateGroups(files);
    const platform = groups.filter((g) => g.match === "platform-alternative");
    expect(platform).toHaveLength(2);
    const parent = platform.find((g) => g.members.every((m) => m.name === "FileSystem"))!;
    const nested = platform.find((g) => g.members.every((m) => m.name === "read"))!;
    expect(parent.foldedInto).toBeUndefined();
    expect(nested.foldedInto).toBe(parent.id);
    expect(platform.filter((g) => g.foldedInto === undefined)).toEqual([parent]);
  });

  it("regression: a near pair inside ONE platform class (no split of its own) stays a failing near group", () => {
    const win = handFile("win/FileSystem.cs", [cls("win/FileSystem.cs"), method("win/FileSystem.cs", "readA", 10), method("win/FileSystem.cs", "readB", 30)]);
    const linux = handFile("linux/FileSystem.cs", [cls("linux/FileSystem.cs")]);
    const groups = findDuplicateGroups([win, linux]);
    expect(groups.filter((g) => g.match === "platform-alternative")).toHaveLength(1);
    expect(groups.find((g) => g.match === "near")?.members.map((m) => m.name)).toEqual(["readA", "readB"]);
  });
});
