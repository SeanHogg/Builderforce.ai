/**
 * THE RULE for whose run a run is. A card copied on a board has the same project as the card it was copied from, and each
 * runs as an app of its own; a surface that is no card (Studio, a plain preview) names none.
 */
export interface OfCard {
  projectId: string;
  /** The board's card that runs it, when one does. */
  siteId?: string;
}

/** What tells one run from another: the project, and the card that runs it. */
export const cardKey = ({ projectId, siteId }: OfCard): string => (siteId === undefined ? projectId : `${projectId}:${siteId}`);

/**
 * The project's entry in `list`, the latest one first. With a card: that card's, or one that names no card; never
 * another card's.
 */
export function ofCard<T extends OfCard>(list: Iterable<T>, projectId: string, siteId?: string | null): T | undefined {
  const ofProject = [...list].filter((entry) => entry.projectId === projectId);
  if (siteId === undefined || siteId === null) return ofProject.at(-1);
  return ofProject.find((entry) => entry.siteId === siteId) ?? ofProject.find((entry) => entry.siteId === undefined);
}
