import type { Dom } from "./dom.js";
import type { WorldLabels } from "./workforceLabels.js";
import type { WorldAgent } from "./worldModel.js";

export type BriefResult = { ok: true } | { ok: false; error: string };

/** Role defaults describe the growth starter's event-driven departments. */
export function createGrowthBrief(
  { el }: Dom, labels: WorldLabels, agents: WorldAgent[],
  assign: (id: string, task: string) => BriefResult | void,
  ready: () => boolean, review: () => void,
) {
  const duties = new Map([
    ["supervisor", labels.managerDuty], ["researcher", labels.researchDuty],
    ["writer", labels.contentDuty], ["sales", labels.salesDuty], ["librarian", labels.knowledgeDuty],
  ]);
  const manager = agents.find(agent => agent.executive);
  if (!manager || ![...duties.keys()].every(role => agents.some(agent => agent.role === role))) return;

  const purpose = el("textarea", "bfw-input", [], { rows: "3", required: "", placeholder: labels.example });
  const fields = agents.map(agent => {
    const input = el("textarea", "bfw-input", [], { rows: "2", required: "" });
    input.value = duties.get(agent.role) ?? agent.role;
    return { agent, input };
  });
  const send = el("button", "bfw-button bfw-primary", [], { type: "submit" });
  const feedback = el("p", "bfw-brief-feedback", [], { role: "status" });
  const element = el("form", "bfw-panel bfw-brief", [
    el("h3", undefined, [labels.briefTitle]),
    el("p", "bfw-brief-intro", [labels.briefIntro]),
    el("label", undefined, [labels.purpose, purpose]),
    el("details", "bfw-duties", [
      el("summary", undefined, [labels.responsibilities]),
      el("div", "bfw-duty-grid", fields.map(({ agent, input }) => el("label", undefined, [agent.id, input]))),
    ], { open: "" }),
    send, feedback,
  ]);
  let sent = false;
  let pending = false;
  const update = (grantsPending: boolean) => {
    pending = grantsPending;
    send.textContent = pending ? labels.reviewBrief : labels.sendBrief;
    send.disabled = sent || (!pending && !ready());
  };
  element.addEventListener("input", () => {
    sent = false;
    feedback.textContent = "";
    update(pending);
  });
  element.addEventListener("submit", event => {
    event.preventDefault();
    const missing = [purpose, ...fields.map(field => field.input)].find(input => !input.value.trim());
    if (missing) {
      missing.closest("details")?.setAttribute("open", "");
      missing.focus();
      return;
    }
    if (!ready()) { review(); return; }
    if (sent) return;
    const dutiesText = fields.map(({ agent, input }) => `${agent.id}: ${input.value.trim()}`).join("\n");
    const result = assign(manager.id, `${purpose.value.trim()}\n\n${dutiesText}\n\nDelegate through the team's configured events. Include the business goal and the recipients' responsibilities in each handoff.`);
    sent = !result || result.ok;
    feedback.textContent = result && !result.ok ? result.error : labels.briefSent;
    if (sent) element.querySelector("details")!.open = false;
    update(false);
  });
  return { element, update, focus: () => send.focus() };
}
