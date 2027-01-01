/**
 * The Skills page's messages. They travel in one envelope each way (`skills.call` / `skills.frame`), because the World panel
 * this page lives in already uses names such as `run.start` for chats.
 */
import { onHostMessage, post } from '../bridge/bridgeTransport';
import type { SkillsInbound, SkillsOutbound } from '../../../src/experience/skillsViewProtocol';
import { SKILLS_CALL, SKILLS_FRAME } from '../../../src/panels/worldPanelPart';

export function callSkills(call: SkillsInbound): void {
  post(SKILLS_CALL, { call });
}

/** Listen to the host's frames, then say so: the host sends no state before `ready`. */
export function listenToSkills(onFrame: (frame: SkillsOutbound) => void): () => void {
  const off = onHostMessage<{ frame: SkillsOutbound }>(SKILLS_FRAME, ({ frame }) => onFrame(frame));
  callSkills({ type: 'ready' });
  return off;
}
