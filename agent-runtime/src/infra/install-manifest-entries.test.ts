import { describe, expect, it, vi } from "vitest";
import { MANIFEST_KEY } from "../compat/legacy-names.js";
import { readManifestEntryList } from "./install-manifest-entries.js";

const LEGACY_KEY = "legacy-builderforce";

// The real legacy key equals the current one, so the fallback needs a distinct key to be tested.
vi.mock("../compat/legacy-names.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../compat/legacy-names.js")>()),
  LEGACY_MANIFEST_KEYS: ["legacy-builderforce"],
}));

describe("readManifestEntryList", () => {
  it("trims entries and drops non-strings and blanks", () => {
    const manifest = { [MANIFEST_KEY]: { hooks: [" ./a ", "", 4, "./b"] } };
    expect(readManifestEntryList(manifest, "hooks")).toEqual(["./a", "./b"]);
  });

  it("reads a legacy key when the current key is absent", () => {
    expect(MANIFEST_KEY).not.toBe(LEGACY_KEY);
    expect(
      readManifestEntryList({ [LEGACY_KEY]: { extensions: ["./legacy.ts"] } }, "extensions"),
    ).toEqual(["./legacy.ts"]);
  });

  it("prefers the current key when both exist", () => {
    const manifest = {
      [LEGACY_KEY]: { extensions: ["./legacy.ts"] },
      [MANIFEST_KEY]: { extensions: ["./current.ts"] },
    };
    expect(readManifestEntryList(manifest, "extensions")).toEqual(["./current.ts"]);
  });

  it("names the field when the list is missing or empty", () => {
    expect(() => readManifestEntryList({}, "extensions")).toThrow(
      "package.json missing builderforce.extensions",
    );
    expect(() => readManifestEntryList({ [MANIFEST_KEY]: { hooks: [" "] } }, "hooks")).toThrow(
      "package.json builderforce.hooks is empty",
    );
  });
});
