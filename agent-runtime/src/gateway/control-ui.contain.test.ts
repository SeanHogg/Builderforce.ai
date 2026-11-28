import fs from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleControlUiHttpRequest } from "./control-ui.js";
import { makeMockHttpResponse } from "./test-http-response.js";

describe("handleControlUiHttpRequest: static file containment", () => {
  let base: string;
  let root: string;
  beforeEach(async () => {
    base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-ui-contain-")));
    root = path.join(base, "ui");
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(path.join(root, "index.html"), "<html>INDEX</html>\n");
    await fs.writeFile(path.join(root, "app.js"), "INSIDE_ASSET");
    await fs.writeFile(path.join(base, "secret.txt"), "OUTSIDE_SECRET");
    await fs.mkdir(path.join(base, "uic"), { recursive: true });
    await fs.writeFile(path.join(base, "uic", "secret.txt"), "SIBLING_SECRET");
  });
  afterEach(() => fs.rm(base, { recursive: true, force: true }));

  const request = (url: string) => {
    const { res, end } = makeMockHttpResponse();
    const handled = handleControlUiHttpRequest({ url, method: "GET" } as IncomingMessage, res, {
      root: { kind: "resolved", path: root },
    });
    return { handled, res, served: () => end.mock.calls.map((call) => String(call[0] ?? "")).join("") };
  };

  it("regression: a file inside the root is served", () => {
    const asset = request("/app.js");
    expect(asset.handled).toBe(true);
    expect(asset.served()).toBe("INSIDE_ASSET");
    expect(request("/").served()).toContain("INDEX");
  });

  it("regression: a ../ escape and a prefix-sibling traversal (ui vs uic) never serve a file outside the root", () => {
    for (const url of ["/../secret.txt", "/%2e%2e/secret.txt", "/../uic/secret.txt", "/assets/../../uic/secret.txt"]) {
      const { served } = request(url);
      expect(served(), url).not.toContain("OUTSIDE_SECRET");
      expect(served(), url).not.toContain("SIBLING_SECRET");
    }
  });
});
