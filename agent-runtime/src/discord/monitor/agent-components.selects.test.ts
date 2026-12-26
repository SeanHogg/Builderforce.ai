import type { ComponentData, UserSelectMenuInteraction } from "@buape/carbon";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BuilderForceAgentsConfig } from "../../config/config.js";
import {
  createAgentComponentButton,
  createAgentSelectMenu,
  createDiscordComponentChannelSelect,
  createDiscordComponentMentionableSelect,
  createDiscordComponentRoleSelect,
  createDiscordComponentStringSelect,
  createDiscordComponentUserSelect,
} from "./agent-components.js";

const logErrorMock = vi.hoisted(() => vi.fn());

vi.mock("../../logger.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../logger.js")>();
  return { ...actual, logError: (message: string) => logErrorMock(message) };
});

const ctx = { cfg: {} as BuilderForceAgentsConfig, accountId: "default" };

async function runWithoutComponentId(component: {
  run: (interaction: never, data: ComponentData) => unknown;
}) {
  const reply = vi.fn().mockResolvedValue(undefined);
  const interaction = { rawData: {}, values: ["1"], reply } as unknown as UserSelectMenuInteraction;
  await component.run(interaction as never, {} as ComponentData);
  return reply.mock.calls[0]?.[0]?.content as string | undefined;
}

describe("regression: discord component handlers keep their own labels", () => {
  beforeEach(() => {
    logErrorMock.mockReset();
  });

  it.each([
    [createDiscordComponentStringSelect(ctx), "discord component select"],
    [createDiscordComponentUserSelect(ctx), "discord component user select"],
    [createDiscordComponentRoleSelect(ctx), "discord component role select"],
    [createDiscordComponentMentionableSelect(ctx), "discord component mentionable select"],
    [createDiscordComponentChannelSelect(ctx), "discord component channel select"],
  ])("wildcard select %#", async (select, label) => {
    expect(select.customId).toBe("*");
    expect(await runWithoutComponentId(select)).toBe("This component is no longer valid.");
    expect(logErrorMock).toHaveBeenCalledWith(`${label}: failed to parse component data`);
  });

  it.each([
    [createAgentComponentButton(ctx), "agent button", "This button is no longer valid."],
    [createAgentSelectMenu(ctx), "agent select", "This select menu is no longer valid."],
  ])("agent component %#", async (component, label, content) => {
    expect(await runWithoutComponentId(component)).toBe(content);
    expect(logErrorMock).toHaveBeenCalledWith(`${label}: failed to parse component data`);
  });
});
