import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SectionTour } from './SectionTour';

const STEPS = [
  { title: 'First stop', body: 'First body', target: '#first' },
  { title: 'Second stop', body: 'Second body', target: '#second' },
];

function renderTour(overrides: Partial<React.ComponentProps<typeof SectionTour>> = {}) {
  const handlers = { onStart: vi.fn(), onCancel: vi.fn(), onNext: vi.fn(), onBack: vi.fn() };
  render(
    <div>
      <button type="button">behind</button>
      <SectionTour
        phase="offer" step={0} steps={STEPS} label="Tour" offerTitle="Offer title" offerBody="Offer body"
        startLabel="Show me round" cancelLabel="Not now" closeLabel="Close" backLabel="Back" nextLabel="Next" finishLabel="Done"
        stepLabel={(current, total) => `Stop ${current} of ${total}`}
        {...handlers}
        {...overrides}
      />
    </div>,
  );
  return handlers;
}

/** jsdom lays nothing out: what is on show says so itself. */
function laidOut(shown: (element: HTMLElement) => boolean) {
  const parent = vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) { return shown(this) ? document.body : null; });
  const scrolled = vi.fn();
  const scroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: function (this: Element) { scrolled(this.id); } });
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 0, left: 0, right: 40, bottom: 40, width: 40, height: 40, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
  return { scrolled, restore: () => {
    parent.mockRestore(); rect.mockRestore();
    if (scroll) Object.defineProperty(Element.prototype, 'scrollIntoView', scroll); else delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  } };
}

describe('a stop whose target a phone has put away', () => {
  it.each([['the control itself', true, 'share'], ['the menu it stands in', false, 'menu']])('regression: points at %s', async (_name, onShow, pointedAt) => {
    const { scrolled, restore } = laidOut((element) => element.id === 'menu' || (onShow && element.id === 'share'));
    try {
      render(<><button type="button" id="menu" /><button type="button" id="share" /></>);
      renderTour({ phase: 'active', steps: [{ title: 'Share', body: 'Body', target: '#share', fallback: '#menu' }] });
      await vi.waitFor(() => expect(scrolled).toHaveBeenCalledWith(pointedAt));
    } finally { restore(); }
  });
});

describe('SectionTour — a non-modal card', () => {
  it('regression: renders a labelled region, not a modal dialog, and blocks nothing', () => {
    renderTour();
    const card = screen.getByRole('region', { name: 'Tour' });
    expect(card).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('[aria-modal]')).toBeNull();
    // No scrim: the portal root passes pointer events through (only the card takes them),
    // so the surface behind stays clickable.
    const root = card.parentElement as HTMLElement;
    expect(root.className).toMatch(/root/);
    expect(root.querySelectorAll('[class*="veil"]')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'behind' })).toBeEnabled();
  });

  it('offers Not now and Show me round', () => {
    const handlers = renderTour();
    expect(screen.getByText('Offer title')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(handlers.onCancel).toHaveBeenCalledWith('cancel');
    fireEvent.click(screen.getByRole('button', { name: 'Show me round' }));
    expect(handlers.onStart).toHaveBeenCalled();
  });

  it('steps with Close / Next, and Done on the last stop', () => {
    const handlers = renderTour({ phase: 'active', step: 0 });
    expect(screen.getByText('Stop 1 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(handlers.onNext).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(handlers.onCancel).toHaveBeenCalledWith('close');
  });

  it('shows Done on the final stop', () => {
    renderTour({ phase: 'active', step: 1 });
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
  });

  it('dismisses on Escape', () => {
    const handlers = renderTour();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(handlers.onCancel).toHaveBeenCalledWith('escape');
  });

  it('regression: re-measures its host when the host resizes, not only on window resize', () => {
    let notify: () => void = () => {};
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { notify = callback; }
      observe() {}
      disconnect() {}
    });
    let left = 40;
    const { container } = render(
      <div data-testid="host">
        <SectionTour
          phase="offer" step={0} steps={STEPS} label="Tour" offerTitle="t" offerBody="b"
          startLabel="Go" cancelLabel="No" closeLabel="Close" backLabel="Back" nextLabel="Next" finishLabel="Done"
          stepLabel={(c, n) => `${c}/${n}`} onStart={vi.fn()} onCancel={vi.fn()} onNext={vi.fn()} onBack={vi.fn()}
        />
      </div>,
    );
    const host = container.querySelector('[data-testid="host"]') as HTMLElement;
    host.getBoundingClientRect = () => ({ left, right: left + 300, top: 0, bottom: window.innerHeight, width: 300, height: window.innerHeight }) as DOMRect;
    act(() => notify());
    const card = screen.getByRole('region', { name: 'Tour' });
    expect(card.style.left).toBe(`${left + 16}px`);
    left = 200; // the rail collapsed or the dock was dragged
    act(() => notify());
    expect(card.style.left).toBe(`${left + 16}px`);
    vi.unstubAllGlobals();
  });

  it('regression: stands above the control it is to keep clear of, and follows it as it appears, is dragged and goes', async () => {
    vi.useFakeTimers();
    let promptTop = window.innerHeight - 120;
    /** Lets what watches the page speak, and a frame pass. */
    const settle = () => act(async () => { await Promise.resolve(); await vi.advanceTimersByTimeAsync(50); });
    const rects = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
      if (this.id === 'prompt') return box(200, promptTop, 600, 110);
      if (this.getAttribute('role') === 'region') return box(0, 0, 360, 180);
      return box(0, 0, window.innerWidth, window.innerHeight);
    });
    const shown = vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body);
    const prompt = document.createElement('div');
    prompt.id = 'prompt';
    try {
      renderTour({ keepClearOf: '#prompt' });
      const card = screen.getByRole('region', { name: 'Tour' });
      expect(card.style.bottom).toBe('16px');
      screen.getByRole('button', { name: 'behind' }).parentElement!.appendChild(prompt);
      await settle();
      expect(card.style.bottom).toBe('136px');
      // What a phone's rule stands it by.
      expect(card.style.getPropertyValue('--tour-bottom')).toBe('136px');
      promptTop -= 40;
      prompt.style.top = '-40px';
      await settle();
      expect(card.style.bottom).toBe('176px');
      prompt.remove();
      await settle();
      expect(card.style.bottom).toBe('16px');
    } finally {
      prompt.remove();
      rects.mockRestore();
      shown.mockRestore();
      vi.useRealTimers();
    }
  });

  it('regression: stands above every control it is to keep clear of, not only the first', async () => {
    vi.useFakeTimers();
    const box = (top: number, width: number, height: number) => ({ left: 0, top, width, height, right: width, bottom: top + height }) as DOMRect;
    const rects = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.id === 'bar') return box(window.innerHeight - 180, 600, 50);
      if (this.id === 'prompt') return box(window.innerHeight - 120, 600, 110);
      if (this.getAttribute('role') === 'region') return box(0, 360, 180);
      return box(0, window.innerWidth, window.innerHeight);
    });
    const shown = vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body);
    const controls = ['prompt', 'bar'].map((id) => Object.assign(document.createElement('div'), { id }));
    try {
      renderTour({ keepClearOf: '#prompt, #bar' });
      screen.getByRole('button', { name: 'behind' }).parentElement!.append(...controls);
      await act(async () => { await Promise.resolve(); await vi.advanceTimersByTimeAsync(50); });
      expect(screen.getByRole('region', { name: 'Tour' }).style.bottom).toBe('196px');
    } finally {
      controls.forEach((control) => control.remove());
      rects.mockRestore();
      shown.mockRestore();
      vi.useRealTimers();
    }
  });

  it('marks the decorative spotlight aria-hidden', async () => {
    const target = document.createElement('div');
    target.id = 'first';
    target.getBoundingClientRect = () => ({ top: 10, left: 10, width: 50, height: 20, right: 60, bottom: 30 }) as DOMRect;
    Object.defineProperty(target, 'offsetParent', { value: document.body });
    target.scrollIntoView = () => {};
    document.body.appendChild(target);
    renderTour({ phase: 'active', step: 0 });
    const spot = await screen.findByTestId('section-tour-highlight');
    expect(spot).toHaveAttribute('aria-hidden', 'true');
    target.remove();
  });

  it('renders no card while idle', () => {
    renderTour({ phase: 'idle' });
    expect(screen.queryByRole('region')).toBeNull();
  });
});
