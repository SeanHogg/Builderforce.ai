import { describe, expect, it, vi } from "vitest";
import type { ProvisionOutcome } from "../hostBfi/provision";
import { createTenantModelOffer } from "./tenantModelOffer";

const REF = "local/bfi/tenant-a1";
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function setup(answer: boolean, outcome: ProvisionOutcome = "downloaded") {
  const notify = vi.fn(async (_name: string, _stage: string) => answer);
  const provision = vi.fn(async (_ref: string) => outcome);
  const onDownloaded = vi.fn();
  const log = vi.fn();
  return { notify, provision, onDownloaded, log, offer: createTenantModelOffer({ notify, provision, onDownloaded, log }) };
}

describe("createTenantModelOffer", () => {
  it("regression: nothing downloads until the person chooses Download; Download provisions the model", async () => {
    const s = setup(true);
    s.offer.offer(REF, "Support bot", "code");
    expect(s.provision).not.toHaveBeenCalled();
    await flush();
    expect(s.notify).toHaveBeenCalledWith("Support bot", "code");
    expect(s.provision).toHaveBeenCalledWith(REF);
    expect(s.onDownloaded).toHaveBeenCalledWith(REF);
  });

  it("regression: the offer is shown ONCE per model per session, however many runs ask", async () => {
    const s = setup(true);
    for (let run = 0; run < 3; run++) s.offer.offer(REF, "Support bot", "code");
    await flush();
    s.offer.offer(REF, "Support bot", "plan");
    await flush();
    expect(s.notify).toHaveBeenCalledTimes(1);
    expect(s.provision).toHaveBeenCalledTimes(1);
    s.offer.offer("local/bfi/tenant-a2", "Other", "code");
    await flush();
    expect(s.notify).toHaveBeenCalledTimes(2);
  });

  it("regression: a declined offer is never downloaded and never offered again", async () => {
    const s = setup(false);
    s.offer.offer(REF, "Support bot", "code");
    await flush();
    s.offer.offer(REF, "Support bot", "code");
    await flush();
    expect(s.notify).toHaveBeenCalledTimes(1);
    expect(s.provision).not.toHaveBeenCalled();
  });

  it("regression: a failed or cancelled download is reported, not retried or re-offered", async () => {
    for (const outcome of ["failed", "cancelled"] as const) {
      const s = setup(true, outcome);
      s.offer.offer(REF, "Support bot", "code");
      await flush();
      s.offer.offer(REF, "Support bot", "code");
      await flush();
      expect(s.provision).toHaveBeenCalledTimes(1);
      expect(s.notify).toHaveBeenCalledTimes(1);
      expect(s.onDownloaded).not.toHaveBeenCalled();
      expect(s.log).toHaveBeenCalledWith(expect.stringContaining(outcome));
    }
  });

  it("an error in the prompt or provisioner is reported, never thrown", async () => {
    const log = vi.fn();
    const offer = createTenantModelOffer({ notify: async () => { throw new Error("boom"); }, provision: async () => "downloaded", log });
    expect(() => offer.offer(REF, "Support bot", "code")).not.toThrow();
    await flush();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("boom"));
  });
});
