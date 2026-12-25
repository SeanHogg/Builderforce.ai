/** The split group of a Teach row is the recording it came from, through the real engine's documents. */
import { describe, expect, it } from "vitest";
import type { Episode, Skill } from "@seanhogg/builderforce-memory-engine";
import type { ExperienceHostProvider } from "./experienceHost";
import { teachDatasetRows } from "./teachDatasetRows";
import { loadTeachRows } from "./teachRowsSource";

const step = { action: { kind: "click", target: { role: "button", name: "Save" } } };
const skill = (id: string, sourceEpisode: string) =>
  ({ id, name: `Skill ${id}`, program: "Excel", description: "", sourceEpisode, params: [], steps: [], createdAt: 0, updatedAt: 0 }) as unknown as Skill;
const episode = (id: string) => ({ id, name: `Recording ${id}`, program: "Outlook", startedAt: 0, endedAt: 1, steps: [step] }) as unknown as Episode;

function providerOf(skills: Skill[], episodes: Episode[]): ExperienceHostProvider {
  const store = {
    listSkills: async () => skills,
    listEpisodes: async () => episodes.map(({ id }) => ({ id })),
    getEpisode: async (id: string) => episodes.find((e) => e.id === id),
  };
  return { get: async () => ({ store }) } as unknown as ExperienceHostProvider;
}

describe("the group of a Teach row", () => {
  it("regression: two skills compiled from one recording share its group; an uncompiled recording is its own", async () => {
    const rows = await loadTeachRows(providerOf([skill("sk-1", "ep-1"), skill("sk-2", "ep-1"), skill("sk-3", "ep-2")], [episode("ep-9")]));
    expect(rows.map((r) => [r.instruction, r.group])).toEqual([
      ["Skill sk-1", "ep-1"], ["Skill sk-2", "ep-1"], ["Skill sk-3", "ep-2"], ["Recording ep-9", "ep-9"],
    ]);
  });

  it("falls back to the item's id when a skill names no episode", () => {
    const item = { id: "sk-1", name: "File an expense", program: "Excel", sourceEpisode: "" };
    expect(teachDatasetRows([{ id: "sk-1", text: "a" }], [item])[0]?.group).toBe("sk-1");
  });
});
