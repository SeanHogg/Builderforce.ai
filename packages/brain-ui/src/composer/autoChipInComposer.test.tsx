import { describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, type ReactElement } from 'react';
import { BrainComposer } from './BrainComposer';

function mount(ui: ReactElement): { el: HTMLDivElement; unmount: () => void } {
  const el = document.createElement('div');
  document.body.appendChild(el);
  let root: Root;
  act(() => {
    root = createRoot(el);
    root.render(ui);
  });
  return {
    el,
    unmount: () => {
      act(() => root.unmount());
      el.remove();
    },
  };
}

const noop = () => undefined;

describe('<BrainComposer> Auto chip', () => {
  it('regression: shows the Auto chip beside Send when the surface has an Auto switch, pressed while it is on', () => {
    const { el, unmount } = mount(
      <BrainComposer value="" onChange={noop} onSubmit={noop} options={{ autoMode: { enabled: true, onChange: noop } }} />,
    );
    const chip = el.querySelector('.bf-cmp-autochip') as HTMLButtonElement | null;
    expect(chip).not.toBeNull();
    expect(chip?.getAttribute('aria-pressed')).toBe('true');
    expect(chip?.textContent).toBe('Auto');
    unmount();
  });

  it('regression: a press on the chip asks the surface for the opposite state', () => {
    const onChange = vi.fn();
    const { el, unmount } = mount(
      <BrainComposer value="" onChange={noop} onSubmit={noop} options={{ autoMode: { enabled: false, onChange } }} />,
    );
    const chip = el.querySelector('.bf-cmp-autochip') as HTMLButtonElement;
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    act(() => chip.click());
    expect(onChange).toHaveBeenCalledWith(true);
    unmount();
  });

  it('regression: the chip takes its words from the composer labels (a localized surface)', () => {
    const { el, unmount } = mount(
      <BrainComposer
        value=""
        onChange={noop}
        onSubmit={noop}
        options={{ autoMode: { enabled: true, onChange: noop } }}
        labels={{ composer: { autoChip: 'Automatisch' } }}
      />,
    );
    expect(el.querySelector('.bf-cmp-autochip')?.textContent).toBe('Automatisch');
    unmount();
  });

  it('shows no chip on a surface with no Auto switch', () => {
    const { el, unmount } = mount(<BrainComposer value="" onChange={noop} onSubmit={noop} options={{}} />);
    expect(el.querySelector('.bf-cmp-autochip')).toBeNull();
    unmount();
  });
});
