import { describe, expect, it } from "vitest";
import { commitUrlOnGithub } from "./commitOnGithub";

const git = { host: "github.com", owner: "acme", repo: "shop" };

describe("commitUrlOnGithub", () => {
  it("builds the commit page from the workspace remote", () => {
    expect(commitUrlOnGithub(git, "ABC1234")).toBe("https://github.com/acme/shop/commit/abc1234");
  });
  it("refuses anything that is not a sha", () => {
    expect(commitUrlOnGithub(git, "abc1234/../../evil")).toBeNull();
    expect(commitUrlOnGithub(git, "https://evil.example")).toBeNull();
    expect(commitUrlOnGithub(git, 42)).toBeNull();
  });
  it("refuses a remote that is not GitHub", () => {
    expect(commitUrlOnGithub({ ...git, host: "gitlab.com" }, "abc1234")).toBeNull();
  });
});
