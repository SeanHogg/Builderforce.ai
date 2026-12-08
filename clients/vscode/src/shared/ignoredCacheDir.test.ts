import { describe, expect, it } from "vitest";
import { CACHE_DIR, excludeGlob, SCAN_EXCLUDED_FOLDERS } from "./ignoredCacheDir";

describe("excludeGlob", () => {
  it("skips dependencies, git data and our own cache root", () => {
    expect(SCAN_EXCLUDED_FOLDERS).toContain(CACHE_DIR[0]);
    expect(excludeGlob()).toBe("**/{node_modules,.git,.builderforce}/**");
  });
  it("regression: the bench extras produce the glob the dynamic tier always used", () => {
    expect(excludeGlob("dist", "out", "build", "coverage")).toBe("**/{node_modules,.git,.builderforce,dist,out,build,coverage}/**");
  });
});
