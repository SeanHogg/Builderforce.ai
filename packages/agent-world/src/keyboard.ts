/** Arrow keys and Home/End move through the workforce roster. Escape restores focus to the selected agent. */
export interface KeyboardOptions {
  root: HTMLElement;
  selected(): string | undefined;
  /** Open the agent, or close it when it is the one already open. */
  toggle(agentId: string): void;
  /** Close the inspector. */
  close(): void;
}

const NEXT = new Set(["ArrowRight", "ArrowDown"]);
const PREVIOUS = new Set(["ArrowLeft", "ArrowUp"]);

/** The named agent buttons, in table order. */
export const workforceAgentButtons = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("button[data-agent]")];

/** Where an arrow key goes from `from` among `count` agents; `undefined` when the key is not a move. */
export function nextAgentIndex(key: string, from: number, count: number): number | undefined {
  if (count === 0) return undefined;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (NEXT.has(key)) return from < 0 ? 0 : (from + 1) % count;
  if (PREVIOUS.has(key)) return from < 0 ? count - 1 : (from - 1 + count) % count;
  return undefined;
}

export function installKeyboard(options: KeyboardOptions): () => void {
  const { root } = options;
  const onKeydown = (event: KeyboardEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const agent = target?.closest("button[data-agent]") ?? null;

    if (event.key === "Escape" && options.selected()) {
      const opener = options.selected()!;
      options.close();
      // The inspector closed: focus returns to the agent button, so the person keeps their place.
      workforceAgentButtons(root).find((node) => node.getAttribute("data-agent") === opener)?.focus();
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && agent) {
      event.preventDefault();
      options.toggle(agent.getAttribute("data-agent")!);
      return;
    }
    if (agent) {
      const agents = workforceAgentButtons(root);
      const to = nextAgentIndex(event.key, agents.indexOf(agent as HTMLElement), agents.length);
      if (to !== undefined) {
        event.preventDefault();
        agents[to]!.focus();
      }
    }
  };
  root.addEventListener("keydown", onKeydown);
  return () => root.removeEventListener("keydown", onKeydown);
}
