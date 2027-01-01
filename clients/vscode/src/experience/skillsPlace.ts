import { SKILLS_CALL, SKILLS_FRAME, type WorldPanelLink, type WorldPanelMessage, type WorldPanelPart } from "../panels/worldPanelPart";
import type { SkillsController } from "./skillsController";
import type { SkillsInbound, SkillsOutbound } from "./skillsViewProtocol";

/**
 * Procedures (teach once, run, schedule, history) in the World's Knowledge place. The page is `webview/src/skills/` and the
 * logic is the {@link SkillsController}, which lives for the whole session: a run or a recording goes on while the World is
 * shut. This class joins the two while the page is open. Their messages travel inside one envelope, because the World's chat
 * bridge already uses names such as `run.start`.
 */
export class SkillsPlace {
  private link: WorldPanelLink | undefined;
  private controller: SkillsController | undefined;

  /** Late-bound: the controller posts through this place, so it cannot exist first. */
  attach(controller: SkillsController): void {
    this.controller = controller;
  }

  /** The World panel's part: made when the panel opens. */
  readonly part = (link: WorldPanelLink): WorldPanelPart => ({
    handle: async (msg: WorldPanelMessage) => {
      if (msg.type !== SKILLS_CALL) return false;
      const call = msg.call as SkillsInbound | undefined;
      if (!call || typeof call !== "object" || typeof call.type !== "string") return true;
      // The page says it is listening (`ready`) before any state is sent to it.
      if (call.type === "ready") this.link = link;
      await this.controller?.handle(call);
      return true;
    },
    setVisible: (visible) => { if (visible && this.link === link) void this.controller?.push(); },
    dispose: () => { if (this.link === link) this.link = undefined; },
  });

  /** Re-send state (sign-in or a setting changed). No-op while the page is closed. */
  refresh(): void {
    if (this.link) void this.controller?.push();
  }

  /** Deliver one frame to the page; dropped when the page is not open. */
  post(frame: SkillsOutbound): void {
    this.link?.post({ type: SKILLS_FRAME, frame });
  }
}
