import { agentHeadPaint } from '../avatar';

/** An agent's face beside its name: the head of its figure, in the colour the caller's one colour rule gives it. */
export function AgentHead({ colour, size = 22 }: { colour: string; size?: number }) {
  return <span aria-hidden="true" data-agent-head="" style={{ display: 'inline-block', flex: `0 0 ${size}px`, width: size, ...agentHeadPaint(colour, size) }} />;
}
