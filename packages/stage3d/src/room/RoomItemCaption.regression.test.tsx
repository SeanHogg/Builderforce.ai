// @vitest-environment jsdom
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

// Outside a scene drei's DOM overlay cannot mount: its words are drawn in place.
vi.mock('@react-three/drei', () => ({ Html: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import { RoomItemCaption } from './RoomItemCaption';

it('regression: a long reason goes on over several lines, no wider than a phone, and is never cut off', () => {
  const reason = 'This model has 7,120 parts. A model may have at most 5,000. Join some of them in the tool that made it.';
  const props = { position: [0, 0, 0] as [number, number, number], title: 'Tower', hint: reason, testId: 'caption' };
  render(<RoomItemCaption {...props} />);
  expect(screen.getByTestId('caption').textContent).toBe(`Tower${reason}`);
  // The style as it is written, as jsdom drops the values it does not know.
  const overlay = RoomItemCaption(props) as ReactElement<{ children: ReactElement<{ style: CSSProperties }> }>;
  const { style } = overlay.props.children.props;
  expect(style).toMatchObject({ whiteSpace: 'normal', overflowWrap: 'anywhere', maxWidth: 'min(300px, calc(100vw - 32px))' });
  for (const cut of ['textOverflow', 'overflow', 'height', 'maxHeight']) expect(style).not.toHaveProperty(cut);
});
