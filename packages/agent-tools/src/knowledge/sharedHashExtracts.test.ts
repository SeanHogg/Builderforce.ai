import { expect, it } from "vitest";
import { localSnapshotStore, type Extracted } from "@seanhogg/builderforce-memory/knowledge";

import { sameBody } from "./replicatedStore.js";

it("regression: replica comparisons of growing hash buckets do not read prior bodies", () => {
    let reads = 0;
    const entry = { get nodes() { reads++; return []; } };
    expect(sameBody([entry], [entry, {}])).toBe(false);
    expect(sameBody([entry], [entry])).toBe(true);
    expect(reads).toBe(0);
});

const extract = (sourceRef: Extracted["sourceRef"], sourceHash: string): Extracted => ({ sourceRef, sourceHash, nodes: [], edges: [], keys: [] });

it("regression: batched scans of identical files preserve every source without repeatedly serializing the prior extracts", async () => {
    const store = localSnapshotStore(undefined, { rows: { load: async () => undefined, apply: async () => ({ generation: 1 }) } });
    let keysRead = 0;
    const count = 128;
    await store.batched(async () => {
        for (let n = 0; n < count; n++) {
            const entry = extract(`src:r::file${n}.ts`, "same");
            Object.defineProperty(entry, "keys", { enumerable: true, get: () => { keysRead++; return []; } });
            const prior = await store.getExtracted("same") ?? [];
            await store.putExtracted("same", [...prior, entry]);
        }
    });
    expect((await store.getExtracted("same"))?.length).toBe(count);
    expect(await store.hasExtracted("same", "src:r::file0.ts")).toBe("current");
    expect(keysRead).toBeLessThan(count * 4);
});

it("regression: adding a sibling or re-putting reordered equivalent data cannot reclaim the previous hash of a changed source", async () => {
    const store = localSnapshotStore(undefined, { rows: { load: async () => undefined, apply: async () => ({ generation: 1 }) } });
    const a = "src:r::a.ts";
    const original = extract(a, "shared");
    await store.putExtracted("shared", [original]);
    await store.putExtracted("new", [extract(a, "new")]);
    const sibling = extract("src:r::b.ts", "shared");
    await store.putExtracted("shared", [original, sibling]);
    await store.putExtracted("shared", [{ keys: [], edges: [], nodes: [], sourceHash: "shared", sourceRef: a }, { ...sibling }]);
    expect(await store.hasExtracted("shared", a)).toBe("held");
    expect(await store.hasExtracted("new", a)).toBe("current");
    expect(await store.hasExtracted("shared", sibling.sourceRef)).toBe("current");
    await store.putExtracted("shared", [{ ...original, keys: [{ ref: a, key: "new-key" }] }, sibling]);
    expect(await store.hasExtracted("shared", a)).toBe("current");
});
