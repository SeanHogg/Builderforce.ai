import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MANIFEST_PATH } from "@builderforce/app-detect/manifest";
import { manifestRefusal } from "./manifestGate";

const REPO_ROOT = resolve(__dirname, "../../../..");
const text = readFileSync(resolve(REPO_ROOT, MANIFEST_PATH), "utf8");

interface ManifestService {
  root: string;
  role?: string;
  uses?: string[];
  dependsOn?: string[];
  env?: Record<string, string>;
}
const manifest = JSON.parse(text) as { resources: Record<string, unknown>; services: Record<string, ManifestService> };

/** The variables the runtime generates for a service (`serviceEnv`): the database's URLs, and the `<ID>_URL` of each service. */
const GENERATED = new Set(["DATABASE_URL", "DATABASE_HTTP_URL", ...Object.keys(manifest.services).map((id) => `${id.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_URL`)]);

describe("Builderforce's own app manifest", () => {
  it("is a manifest the runtime accepts", () => {
    expect(manifestRefusal(MANIFEST_PATH, text)).toBeNull();
  });
  it("points every service at a folder in the repo", () => {
    for (const { root } of Object.values(manifest.services)) expect(existsSync(resolve(REPO_ROOT, `.${root}`))).toBe(true);
  });
  it("gives migrate and api the local database, and never the frontend", () => {
    for (const id of ["migrate", "api"]) {
      expect(manifest.services[id]!.uses).toContain("db");
      expect(manifest.services[id]!.role).toBe("backend");
    }
    const web = manifest.services.web!;
    expect(web.role).toBe("frontend");
    expect(web.uses ?? []).toEqual([]);
    expect(Object.entries(web.env ?? {}).filter(([name, value]) => /DATABASE/.test(name) || /DATABASE/.test(value))).toEqual([]);
  });
  it("starts the api only after the migrations, and reaches the API from the frontend over the declared edge", () => {
    expect(manifest.services.api!.dependsOn).toContain("migrate");
    expect(manifest.services.web!.dependsOn).toContain("api");
  });
  it("references only variables the runtime generates", () => {
    const references = Object.values(manifest.services).flatMap((service) => Object.values(service.env ?? {}).flatMap((value) => [...value.matchAll(/\$\{([A-Z0-9_]+)\}/g)].map((match) => match[1]!)));
    expect(references.length).toBeGreaterThan(0);
    for (const name of references) expect(GENERATED.has(name)).toBe(true);
  });
});
