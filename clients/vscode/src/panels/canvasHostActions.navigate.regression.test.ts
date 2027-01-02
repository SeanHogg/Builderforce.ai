import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ openExternal: vi.fn(async (_uri: unknown) => true), command: vi.fn() }));
vi.mock("vscode", () => ({
  env: { openExternal: h.openExternal }, commands: { executeCommand: h.command }, Uri: { parse: (value: string) => value },
}));
vi.mock("../gateway/gateway", () => ({ getWebBaseUrl: () => "https://web.test" }));

import { navigateFromCanvas } from "./canvasHostActions";
import { isAllSessions, queryOfPath, sessionOfPath } from "./canvasPath";

beforeEach(() => vi.clearAllMocks());

it.each([
  ["/create/s1", "s1"], ["/create/s1?focus=a", "s1"], ["/create/s1/", "s1"],
  // Without a network the canvas names the session in the query.
  ["/create/local?board=d1", "d1"], ["/create/local?x=1&board=d1", "d1"],
  ["/create", undefined], ["/create/new?prompt=a", undefined], ["/create/build/7", undefined], ["/create/join/code", undefined],
  ["/create/local", undefined], ["/marketplace", undefined],
])("regression: the session an address opens: %s", (path, id) => {
  expect(sessionOfPath(path)).toBe(id);
});

it.each([
  ["/create/s1?focus=a&share=1", "focus=a&share=1"], ["/create/s1?focus=a#top", "focus=a"], ["/create/s1", ""], ["/create/s1#a?b", ""],
])("regression: what an address asks for besides its page: %s", (path, query) => {
  expect(queryOfPath(path)).toBe(query);
});

it.each([["/create", true], ["/create/", true], ["/create?status=archived", true], ["/create/s1", false], ["/created", false]])(
  "regression: the canvas's own page is all the sessions: %s", (path, all) => { expect(isAllSessions(path)).toBe(all); });

it("regression: a page of the product opens in the browser, and a session in the editor", () => {
  const openSession = vi.fn();
  navigateFromCanvas("/create/s1", openSession);
  expect(openSession).toHaveBeenCalledExactlyOnceWith("s1");
  expect(h.openExternal).not.toHaveBeenCalled();
  navigateFromCanvas("/marketplace", openSession);
  expect(h.openExternal).toHaveBeenCalledExactlyOnceWith("https://web.test/marketplace");
  navigateFromCanvas("/login", openSession);
  expect(h.command).toHaveBeenCalledExactlyOnceWith("builderforce.signIn");
  expect(openSession).toHaveBeenCalledOnce();
});
