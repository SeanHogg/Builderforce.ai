import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Avatar } from './ParticipantBadge';

describe('Avatar', () => {
  it("regression: an agent wears its area's colour, whatever it is called", () => {
    const named = (name: string) => renderToStaticMarkup(<Avatar name={name} agentRef="cto-t12" />);
    expect(named('CTO')).toContain('--stage-make');
    expect(named('Ada')).toContain('--stage-make');
  });

  it('leaves a person the colour of their name', () => {
    expect(renderToStaticMarkup(<Avatar name="Ada" kind="human" agentRef="cto-t12" />)).not.toContain('--stage-');
  });
});
