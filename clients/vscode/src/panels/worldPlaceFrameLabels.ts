import { connectionsPlaceLabels } from "../auth/connectionsPlaceLabels";
import { buildEvermindLabels } from "./evermindLabels";
import { buildProject360Labels } from "./project360Labels";
import { buildProjectPageLabels } from "./projectPageLabels";
import type { WorldPlace } from "./worldPlaceProtocol";

/** The place bodies with strings of their own; every other place draws from the project-page bundle. */
const PLACE_LABELS: Partial<Record<WorldPlace["kind"], () => Record<string, string>>> = {
  health: buildProject360Labels,
  knowledge: buildEvermindLabels,
  connections: connectionsPlaceLabels,
};

/** The strings a place's body needs, sent with the place so the World's own `init` does not carry them. */
export function worldPlaceFrameLabels(place: WorldPlace): Record<string, string> {
  return (PLACE_LABELS[place.kind] ?? buildProjectPageLabels)();
}
