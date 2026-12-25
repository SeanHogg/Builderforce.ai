import { describe, expect, it, vi } from "vitest";
import type { OwnModelSpan } from "@builderforce/model-artifact";
import { installOwnModelSpanPoster, postOwnModelSpan } from "./ownModelSpanSink";

const SPAN = { kind: "own_model.route" } as unknown as OwnModelSpan;

describe("the Own Model span sink", () => {
  it("posts through the installed poster, and is a no-op before one is installed and after its uninstall", () => {
    const poster = vi.fn();
    postOwnModelSpan(SPAN);
    const uninstall = installOwnModelSpanPoster(poster);
    postOwnModelSpan(SPAN);
    uninstall();
    postOwnModelSpan(SPAN);
    expect(poster).toHaveBeenCalledTimes(1);
    expect(poster).toHaveBeenCalledWith(SPAN);
  });

  it("an older poster's uninstall leaves a newer install in place", () => {
    const older = vi.fn();
    const newer = vi.fn();
    const uninstallOlder = installOwnModelSpanPoster(older);
    const uninstallNewer = installOwnModelSpanPoster(newer);
    uninstallOlder();
    postOwnModelSpan(SPAN);
    uninstallNewer();
    expect(older).not.toHaveBeenCalled();
    expect(newer).toHaveBeenCalledTimes(1);
  });

  it("regression: the route decisions load without the extension host (no `vscode`, no authenticated transport)", async () => {
    // Release 2026-12-24: tenantRoleModels imported the live poster, so modelState and modelRouting
    // loaded `vscode` and bfApi/transport at import time and four suites failed to load. No mock here:
    // `vscode` does not resolve under vitest, so this import fails if that edge comes back.
    const decisions = await import("../models/tenantRoleModels");
    expect(typeof decisions.decideTenantStageModel).toBe("function");
  });
});
