import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AgentAreasProvider, Avatar } from './ParticipantBadge';

describe('Avatar', () => {
  it("regression: an agent wears its area's colour, whatever it is called", () => {
    const named = (name: string) => renderToStaticMarkup(<Avatar name={name} agentRef="cto-t12" />);
    expect(named('CTO')).toContain('--stage-make');
    expect(named('Ada')).toContain('--stage-make');
  });

  it("regression: an agent the workspace made wears the area it was given, told by the caller or by the host", () => {
    expect(renderToStaticMarkup(<Avatar name="Ada" agentRef="w-1" />)).toContain('--stage-agent-');
    expect(renderToStaticMarkup(<Avatar name="Ada" agentRef="w-1" area="reach" />)).toContain('--stage-reach');
    const told = renderToStaticMarkup(<AgentAreasProvider areas={new Map([['w-1', 'idea']])}><Avatar name="Ada" agentRef="w-1" /></AgentAreasProvider>);
    expect(told).toContain('--stage-idea');
  });

  it("regression: an agent's head is its area's colour, without letters in sight; a person never has one", () => {
    const head = renderToStaticMarkup(<Avatar name="Ada" agentRef="cto-t12" size={20} head />);
    expect(head).toContain('--stage-make');
    expect(head).toContain('font-size:0');
    expect(head).toContain('height:18px');
    expect(renderToStaticMarkup(<Avatar name="Ada" kind="human" head />)).toBe(renderToStaticMarkup(<Avatar name="Ada" kind="human" />));
  });

  it('leaves a person the colour of their name', () => {
    expect(renderToStaticMarkup(<Avatar name="Ada" kind="human" agentRef="cto-t12" />)).not.toContain('--stage-');
  });
});
