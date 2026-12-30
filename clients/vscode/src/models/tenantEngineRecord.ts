/**
 * What the bfi engine says of this machine, for the listing of the tenant's models. Asking it loads the native addon and
 * probes the GPU, so a listing only asks when told to, waits a short while, and never has two questions open at once
 * (a driver that hangs then holds one thread, however often the models are listed). Free of `vscode`.
 */
import type { TenantCatalogSnapshot } from "@builderforce/agent-tools/node-bfi-host";
import type { LocalDeviceSupport } from "@seanhogg/builderforce-local-inference";
import { readOrDegrade, START_READ_BUDGET_MS } from "../shared/degradedRead";

export interface TenantEngineRecord {
  /** The last answer, whichever listing it was for; undefined until there is one. Asks nothing. */
  known(): LocalDeviceSupport | undefined;
  /** Ask for the models of `snapshot`. {@link known} where the engine is late or cannot say (reported once): a late
   *  answer is kept for the next listing. Never rejects. */
  ask(snapshot: TenantCatalogSnapshot): Promise<LocalDeviceSupport | undefined>;
}

export function createTenantEngineRecord(
  support: (snapshot: TenantCatalogSnapshot) => Promise<LocalDeviceSupport>,
  report: (line: string) => void,
): TenantEngineRecord {
  let said: LocalDeviceSupport | undefined;
  let open: Promise<unknown> | undefined;
  let latest: TenantCatalogSnapshot | undefined;
  /** The problem last reported, so a listing that meets it again does not repeat it. */
  let told: string | undefined;

  const answerFor = async (snapshot: TenantCatalogSnapshot): Promise<LocalDeviceSupport | undefined> => {
    latest = snapshot;
    const until = Date.now() + START_READ_BUDGET_MS;
    // An earlier question's failure was reported to the listing that asked it.
    while (open) await open.catch(() => undefined);
    // A newer listing asks for itself, and one that waited too long went on without the answer.
    if (latest !== snapshot || Date.now() >= until) return said;
    const asked = support(snapshot);
    open = asked;
    try {
      said = await asked;
      told = undefined;
      return said;
    } finally {
      open = undefined;
    }
  };

  return {
    known: () => said,
    ask: (snapshot) =>
      readOrDegrade("the local engine's record", () => answerFor(snapshot), START_READ_BUDGET_MS, said, "the tenant's models are listed by what it said before, if anything", (line) => {
        if (told === line) return;
        told = line;
        report(line);
      }),
  };
}
