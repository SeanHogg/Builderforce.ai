// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { codeFixture } from "./testing";
import type { KnowledgeGraphSource } from "./types";
import { useKnowledgeGraph } from "./useKnowledgeGraph";

it("regression: viewing and reloading a stored graph never plans a scan, while pressing Run scans its selected root", async () => {
    const graph = codeFixture("manual");
    const review = vi.fn(async function* () { yield { type: "cancelled" } as const; });
    const source: KnowledgeGraphSource = {
        runGated: true, scanOnRun: true, review,
        scopes: async () => [{ rootId: "manual", title: "manual", packs: graph.scope.packs }],
        load: async () => graph,
    };
    const { result } = renderHook(() => useKnowledgeGraph(source));
    await waitFor(() => expect(result.current.rootId).toBe("manual"));
    act(() => result.current.reload());
    expect(review).not.toHaveBeenCalled();
    act(() => result.current.run());
    await waitFor(() => expect(review).toHaveBeenCalledWith({ rootId: "manual" }, expect.anything()));
});
