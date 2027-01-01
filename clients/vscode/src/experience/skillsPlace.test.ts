import { describe, expect, it, vi } from "vitest";
import { SkillsPlace } from "./skillsPlace";

const call = (body: unknown) => ({ type: "skills.call", call: body }) as never;

function setup() {
  const place = new SkillsPlace();
  const controller = { handle: vi.fn(async () => undefined), push: vi.fn(async () => undefined) };
  place.attach(controller as never);
  const link = { post: vi.fn(), respond: vi.fn() };
  return { place, controller, link, part: place.part(link) };
}

describe("Procedures in the World", () => {
  it("regression: answers only its own envelope, so a chat's run.start and run.stop never reach it", async () => {
    const { controller, part } = setup();
    await expect(part.handle({ type: "run.stop" } as never)).resolves.toBe(false);
    await expect(part.handle(call({ type: "run.stop" }))).resolves.toBe(true);
    expect(controller.handle).toHaveBeenCalledWith({ type: "run.stop" });
    await expect(part.handle(call(undefined))).resolves.toBe(true);
    await expect(part.handle(call({ type: 4 }))).resolves.toBe(true);
    expect(controller.handle).toHaveBeenCalledTimes(1);
  });

  it("sends state only to a page that said it is listening, and refreshes it when the World is shown again", async () => {
    const { place, controller, link, part } = setup();
    place.post({ type: "recording.count", count: 1 });
    place.refresh();
    expect(link.post).not.toHaveBeenCalled();
    expect(controller.push).not.toHaveBeenCalled();
    await part.handle(call({ type: "ready" }));
    place.post({ type: "recording.count", count: 2 });
    expect(link.post).toHaveBeenCalledWith({ type: "skills.frame", frame: { type: "recording.count", count: 2 } });
    part.setVisible!(true);
    expect(controller.push).toHaveBeenCalledOnce();
    part.dispose!();
    place.post({ type: "recording.count", count: 3 });
    expect(link.post).toHaveBeenCalledOnce();
  });
});
