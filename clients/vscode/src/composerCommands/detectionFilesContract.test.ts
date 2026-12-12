import { describe, expect, it } from "vitest";
import { EXCLUDED_DIRECTORIES, PROJECT_LIMITS } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { DETECTION_EXCLUDED_DIRECTORIES, DETECTION_FILE_LIMITS } from "@builderforce/composer-commands";

describe("detection file selection", () => {
  it("regression: the web's defaults are the launcher's own limits and exclusions, so both hosts see the tree the launcher serves", () => {
    expect(DETECTION_FILE_LIMITS).toEqual(PROJECT_LIMITS);
    expect([...DETECTION_EXCLUDED_DIRECTORIES].sort()).toEqual([...EXCLUDED_DIRECTORIES].sort());
  });
});
