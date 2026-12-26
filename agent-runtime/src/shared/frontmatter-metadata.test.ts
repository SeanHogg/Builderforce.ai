import { describe, expect, it } from "vitest";
import { resolveBuilderForceAgentsMetadata as resolveSkillMetadata } from "../agents/skills/frontmatter.js";
import { resolveBuilderForceAgentsMetadata as resolveHookMetadata } from "../hooks/frontmatter.js";
import { resolveBuilderForceAgentsManifestMetadata } from "./frontmatter.js";

const parseId = (input: unknown) => (input as { id?: string }).id;

describe("resolveBuilderForceAgentsManifestMetadata", () => {
  it("is empty without author fields or a metadata block", () => {
    expect(resolveBuilderForceAgentsManifestMetadata({}, parseId)).toEqual({});
  });

  it("reads the shared fields and drops wrongly typed ones", () => {
    const { attribution, manifest } = resolveBuilderForceAgentsManifestMetadata(
      {
        license: "MIT",
        metadata: JSON.stringify({
          builderforce: {
            always: "yes",
            emoji: "🧪",
            homepage: 7,
            os: "linux, darwin",
            requires: { bins: ["git"] },
            install: [{ id: "a" }, {}],
            extra: 1,
          },
        }),
      },
      parseId,
    );
    expect(attribution).toEqual({ license: "MIT" });
    expect(manifest?.common).toEqual({
      license: "MIT",
      emoji: "🧪",
      os: ["linux", "darwin"],
      requires: { bins: ["git"], anyBins: [], env: [], config: [], skills: [] },
      install: ["a"],
    });
    expect(manifest?.block.extra).toBe(1);
  });
});

describe("skill and hook metadata over the shared reader", () => {
  const metadata = (fields: Record<string, unknown>) =>
    JSON.stringify({ builderforce: fields });

  it("keeps attribution-only metadata; a hook also gets empty events", () => {
    const frontmatter = { author: "Ada" };
    expect(resolveSkillMetadata(frontmatter)).toEqual({ author: "Ada" });
    expect(resolveHookMetadata(frontmatter)).toEqual({ author: "Ada", events: [] });
    expect(resolveSkillMetadata({})).toBeUndefined();
    expect(resolveHookMetadata({})).toBeUndefined();
  });

  it("keeps the fields only one of them has", () => {
    expect(
      resolveSkillMetadata({
        author: "Ada",
        metadata: metadata({ skillKey: "s", primaryEnv: "KEY", always: true }),
      }),
    ).toEqual({ author: "Ada", skillKey: "s", primaryEnv: "KEY", always: true });
    expect(
      resolveHookMetadata({
        metadata: metadata({ hookKey: "h", export: "run", events: ["command:new"] }),
      }),
    ).toEqual({ hookKey: "h", export: "run", events: ["command:new"] });
  });
});
