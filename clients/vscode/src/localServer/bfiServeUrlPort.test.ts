import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BFI_DEFAULT_PORT } from "./localServerUrls";

const CATALOGS = ["package.nls.json", "package.nls.de.json", "package.nls.es.json", "package.nls.fr.json", "package.nls.zh-cn.json"];
const KEYS = ["config.localModels.bfiServeUrl.desc", "config.localModels.synapseUrl.desc"];

describe("the bfi serve URL setting", () => {
  it("regression_bfiServeUrl_port_example: its example names bfi's default port 11434, never 11435", () => {
    for (const catalog of CATALOGS) {
      const nls = JSON.parse(readFileSync(new URL(`../../${catalog}`, import.meta.url), "utf8")) as Record<string, string>;
      for (const key of KEYS) {
        const text = nls[key]!;
        expect(text, `${catalog} ${key}`).toContain(`http://127.0.0.1:${BFI_DEFAULT_PORT}`);
        expect(text, `${catalog} ${key}`).not.toContain("11435");
      }
    }
  });
});
