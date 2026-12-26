import { describe, expect, it } from "vitest";
import {
  DEFAULT_MEDIA_AUTH_HOST_ALLOWLIST,
  DEFAULT_MEDIA_HOST_ALLOWLIST,
  resolveAllowedHosts,
} from "./shared.js";

describe("resolveAllowedHosts", () => {
  it("regression: media and auth hosts each fall back to their own defaults", () => {
    const media = resolveAllowedHosts(undefined, DEFAULT_MEDIA_HOST_ALLOWLIST);
    const auth = resolveAllowedHosts([], DEFAULT_MEDIA_AUTH_HOST_ALLOWLIST);
    expect(media).toEqual([...DEFAULT_MEDIA_HOST_ALLOWLIST]);
    expect(auth).toEqual([...DEFAULT_MEDIA_AUTH_HOST_ALLOWLIST]);
    expect(auth).not.toContain("sharepoint.com");
  });

  it("normalizes configured hosts and collapses to a wildcard", () => {
    expect(resolveAllowedHosts([" *.Example.com ", ""], ["default.com"])).toEqual(["example.com"]);
    expect(resolveAllowedHosts(["example.com", "*"], ["default.com"])).toEqual(["*"]);
  });

  it("does not fall back when every configured host is blank", () => {
    expect(resolveAllowedHosts([" "], ["default.com"])).toEqual([]);
  });
});
