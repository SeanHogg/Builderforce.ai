import * as engine from "@seanhogg/builderforce-memory-engine";
import type { Episode } from "@seanhogg/builderforce-memory-engine";
import type { DatasetRow } from "@builderforce/model-artifact";
import type { ExperienceHostProvider } from "./experienceHost";
import { teachDatasetRows } from "./teachDatasetRows";

/**
 * Read every Teach recording from the experience host and turn it into dataset rows: the
 * Model Studio's `teach-recordings` source (answered over `modelStudio.teachRows`). The engine
 * writes each skill or uncompiled demonstration as a procedure (`experienceDocuments`), the one
 * writer the old private-model training used too.
 */
export async function loadTeachRows(provider: ExperienceHostProvider): Promise<DatasetRow[]> {
  const host = await provider.get();
  const [skills, summaries] = await Promise.all([host.store.listSkills(), host.store.listEpisodes()]);
  const episodes = (await Promise.all(summaries.map((s) => host.store.getEpisode(s.id)))).filter((e): e is Episode => !!e);
  const documents = engine.experienceDocuments(episodes, skills);
  const items = [
    ...skills.map(({ id, name, program, sourceEpisode }) => ({ id, name, program, sourceEpisode })),
    ...episodes.map(({ id, name, program }) => ({ id, name, program })),
  ];
  return teachDatasetRows(documents, items);
}
