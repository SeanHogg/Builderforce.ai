import type { WorldPlace } from "./worldPlaceProtocol";
import type { SelectedProject } from "../project/projectState";

/** A workspace switch clears the old board immediately. Carry just the destination through the two pickers. */
export async function pickWorldWorkspace(
  previous: WorldPlace | undefined,
  port: { pickWorkspace(): Promise<SelectedProject | undefined> },
  resume: (place: WorldPlace) => void,
): Promise<void> {
  const kind = previous && "project" in previous ? previous.kind : undefined;
  const project = await port.pickWorkspace();
  if (kind && project) resume({ kind, project });
}
