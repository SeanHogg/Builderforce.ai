import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Icon } from './Icon';
import { IconBar } from './IconBar';

describe('regression: a press on a drawing ends on the same drawing', () => {
  it('regression: rendering again keeps the nodes, so a button that renders on focus still gets its click', () => {
    const { container, rerender } = render(<Icon name="plus" />);
    const pressed = container.querySelector('svg')!.firstElementChild!;
    rerender(<Icon name="plus" />);
    expect(container.querySelector('svg')!.firstElementChild).toBe(pressed);
    expect(pressed.isConnected).toBe(true);
    rerender(<Icon name="home" />);
    expect(pressed.isConnected).toBe(false);
  });

  it('regression: an icon row takes focus between press and release without replacing the pressed glyph', () => {
    const { container } = render(<IconBar mode="actions" label="Levels" value={null} items={[{ id: 'above', label: 'Add a level', icon: 'plus' }]} />);
    const button = container.querySelector('button')!;
    const pressed = button.querySelector('svg')!.firstElementChild!;
    act(() => button.focus());
    expect(pressed.isConnected).toBe(true);
  });
});
