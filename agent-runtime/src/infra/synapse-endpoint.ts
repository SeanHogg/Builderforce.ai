import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createSubsystemLogger } from "../logging/subsystem.js";
import {
  BFI_DISCOVERY_ENV,
  BFI_DISCOVERY_RELATIVE_PATH,
  parseBfiDiscovery,
} from "@seanhogg/builderforce-local-inference";

export const SYNAPSE_PROVIDER = "bfi-serve";

export async function readSynapseEndpoint() {
  const discoveryPath =
    process.env[BFI_DISCOVERY_ENV]?.trim() || join(homedir(), BFI_DISCOVERY_RELATIVE_PATH);
  return readFile(discoveryPath, "utf8")
    .then((raw) => parseBfiDiscovery(JSON.parse(raw)))
    .catch((error: unknown) => {
      createSubsystemLogger("synapse/discovery").debug(`Cannot read Synapse discovery: ${String(error)}`);
      return null;
    });
}
