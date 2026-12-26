import { render } from "lit";
import { describe, expect, it, vi } from "vitest";
import { renderChannels } from "./channels.ts";
import type { ChannelsProps } from "./channels.types.ts";

function renderCard(channel: string, status: Record<string, unknown> | undefined) {
  const onRefresh = vi.fn();
  const props = {
    snapshot: { channelOrder: [channel], channels: { [channel]: status }, channelAccounts: {} },
    configUiHints: {},
    configForm: null,
    configSchema: null,
    onRefresh,
  } as unknown as ChannelsProps;
  const container = document.createElement("div");
  render(renderChannels(props), container);
  const card = container.querySelector(".card") as HTMLElement;
  const rows = [...card.querySelectorAll(".status-list > div")].map((entry) =>
    [...entry.querySelectorAll("span")].map((span) => span.textContent?.trim()).join(": "),
  );
  return { card, rows, onRefresh };
}

describe("channel probe cards", () => {
  it("regression: Signal keeps its base URL row between Running and Last start", () => {
    const { card, rows } = renderCard("signal", {
      configured: true,
      running: false,
      baseUrl: "http://localhost:8080",
      lastError: "boom",
      probe: { ok: false, status: 500, error: "down" },
    });

    expect(card.querySelector(".card-title")?.textContent).toBe("Signal");
    expect(rows).toEqual([
      "Configured: Yes",
      "Running: No",
      "Base URL: http://localhost:8080",
      "Last start: n/a",
      "Last probe: n/a",
    ]);
    const callouts = [...card.querySelectorAll(".callout")].map((entry) =>
      entry.textContent?.replace(/\s+/g, " ").trim(),
    );
    expect(callouts).toEqual(expect.arrayContaining(["boom", "Probe failed · 500 down"]));
  });

  it("regression: without a status Google Chat shows n/a and the others show No", () => {
    expect(renderCard("googlechat", undefined).rows).toEqual([
      "Configured: n/a",
      "Running: n/a",
      "Credential: n/a",
      "Audience: n/a",
      "Last start: n/a",
      "Last probe: n/a",
    ]);
    expect(renderCard("slack", undefined).rows.slice(0, 2)).toEqual([
      "Configured: No",
      "Running: No",
    ]);
  });

  it("probes from the card button", () => {
    const { card, onRefresh } = renderCard("discord", { configured: true, running: true });
    const button = [...card.querySelectorAll("button")].find(
      (entry) => entry.textContent?.trim() === "Probe",
    );
    button?.click();
    expect(onRefresh).toHaveBeenCalledWith(true);
  });
});
