import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IconBar, nextIconBarIndex, type IconBarItem } from './IconBar';
import { IconBarDanger } from './IconBarDanger';

afterEach(cleanup);

const ITEMS: IconBarItem[] = [
  { id: 'a', label: 'Alpha', icon: 'home' },
  { id: 'b', label: 'Beta', icon: 'search' },
  { id: 'c', label: 'Gamma', icon: 'plus', disabled: true, title: 'Needs an account' },
];
const LINKS = ITEMS.map((item) => ({ ...item, href: `/${item.id}` }));

describe('nextIconBarIndex', () => {
  it('wraps at both ends and ignores other keys', () => {
    expect(nextIconBarIndex('ArrowRight', 2, 3)).toBe(0);
    expect(nextIconBarIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(nextIconBarIndex('Home', 2, 3)).toBe(0);
    expect(nextIconBarIndex('End', 0, 3)).toBe(2);
    expect(nextIconBarIndex('Enter', 0, 3)).toBeNull();
    expect(nextIconBarIndex('Home', 0, 0)).toBeNull();
  });
});

describe('<IconBar mode="tabs">', () => {
  it('is a tablist whose every tab is named, and shows the text of the selected one only', () => {
    render(<IconBar label="Views" items={ITEMS} value="a" />);
    expect(screen.getByRole('tablist', { name: 'Views' })).toBeTruthy();
    const alpha = screen.getByRole('tab', { name: 'Alpha' });
    const beta = screen.getByRole('tab', { name: 'Beta' });
    expect(alpha.getAttribute('aria-selected')).toBe('true');
    expect(alpha.getAttribute('data-shown')).toBe('true');
    expect(beta.getAttribute('data-shown')).toBeNull();
    expect(beta.getAttribute('title')).toBe('Beta');
  });

  it('keeps one tab stop, and an arrow key moves focus and selects', () => {
    const onPick = vi.fn();
    render(<IconBar label="Views" items={ITEMS} value="a" onPick={onPick} />);
    const [alpha, beta] = screen.getAllByRole('tab');
    expect([alpha!.tabIndex, beta!.tabIndex]).toEqual([0, -1]);
    alpha!.focus();
    fireEvent.keyDown(alpha!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(beta);
    expect(beta!.tabIndex).toBe(0);
    expect(onPick).toHaveBeenCalledWith('b');
  });

  it('reaches a disabled tab by keyboard without picking it', () => {
    const onPick = vi.fn();
    render(<IconBar label="Views" items={ITEMS} value="b" onPick={onPick} />);
    const beta = screen.getByRole('tab', { name: 'Beta' });
    beta.focus();
    fireEvent.keyDown(beta, { key: 'End' });
    const gamma = screen.getByRole('tab', { name: 'Gamma' });
    expect(document.activeElement).toBe(gamma);
    fireEvent.click(gamma);
    expect(onPick).not.toHaveBeenCalled();
    expect(gamma.getAttribute('title')).toBe('Needs an account');
  });

  it('draws links as a nav, through the link component it is given', () => {
    const Link = ({ href, ...rest }: { href: string }) => <a data-host-link="" href={href} {...rest} />;
    const onPick = vi.fn();
    render(<IconBar label="Views" items={LINKS} value="a" linkAs={Link} onPick={onPick} />);
    expect(screen.getByRole('navigation', { name: 'Views' })).toBeTruthy();
    const alpha = screen.getByRole('link', { name: 'Alpha' });
    expect(alpha.hasAttribute('data-host-link')).toBe(true);
    expect(alpha.getAttribute('aria-current')).toBe('page');
    alpha.focus();
    fireEvent.keyDown(alpha, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Beta' }));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('a disabled link is not an anchor', () => {
    render(<IconBar label="Views" items={LINKS} value="a" />);
    const gamma = screen.getByRole('link', { name: 'Gamma' });
    expect(gamma.tagName).toBe('SPAN');
    expect(gamma.getAttribute('aria-disabled')).toBe('true');
  });

  it('keeps the label of two items that draw the same glyph, so they can be told apart', () => {
    const items = [
      { id: '1', label: 'One', icon: '🧾' },
      { id: '2', label: 'Two', icon: '📜' },
      { id: '3', label: 'Three', icon: 'home' },
    ];
    render(<IconBar label="Views" items={items} value={null} />);
    expect(screen.getAllByRole('tab').map((tab) => tab.getAttribute('data-shown'))).toEqual(['true', 'true', null]);
  });

  it('always shows the label of an item with no icon, and captions each group once', () => {
    const items = [
      { id: '1', label: 'One', group: 'You' },
      { id: '2', label: 'Two', group: 'You' },
      { id: '3', label: 'Three', group: 'Workspace' },
    ];
    const { container } = render(<IconBar label="Views" items={items} value={null} />);
    expect(screen.getByRole('tab', { name: 'One' }).getAttribute('data-shown')).toBe('true');
    expect(Array.from(container.querySelectorAll('.bf-iconbar__caption')).map((n) => n.textContent)).toEqual(['You', 'Workspace']);
  });
});

describe('<IconBar> toggle and actions', () => {
  it('toggles carry aria-pressed and each keeps its own tab stop', () => {
    render(<IconBar mode="toggle" label="Layers" items={ITEMS} value="b" />);
    expect(screen.getByRole('group', { name: 'Layers' })).toBeTruthy();
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect(buttons.every((b) => b.tabIndex === 0)).toBe(true);
  });

  it('regression: a row of steps says which step is current, not that one is pressed', () => {
    render(<IconBar mode="toggle" steps label="Stages" items={ITEMS} value="b" />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-current'))).toEqual([null, 'step', null]);
    expect(buttons.some((b) => b.hasAttribute('aria-pressed'))).toBe(false);
  });

  it('actions are a toolbar, and only the one whose panel is open is expanded', () => {
    const onPick = vi.fn();
    render(<IconBar mode="actions" label="Tools" items={ITEMS} value="a" onPick={onPick} />);
    expect(screen.getByRole('toolbar', { name: 'Tools' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Alpha' }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Beta' }));
    expect(onPick).toHaveBeenCalledWith('b');
  });

  it('regression: an on/off action says so, shows its text while on, and is not announced as an open panel', () => {
    render(<IconBar mode="actions" label="Tools" items={[{ id: 'p', label: 'Publish', icon: 'globe', pressed: true }, { id: 'q', label: 'Quiet', icon: 'home', pressed: false }]} value={null} />);
    const publish = screen.getByRole('button', { name: 'Publish' });
    expect(publish.getAttribute('aria-pressed')).toBe('true');
    expect(publish.getAttribute('data-selected')).toBe('true');
    expect(publish.getAttribute('aria-expanded')).toBeNull();
    expect(screen.getByRole('button', { name: 'Quiet' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('regression: an action that opens something says it is closed too, and no other action speaks of opening', () => {
    const items: IconBarItem[] = [{ id: 'e', label: 'Export', icon: 'download', expands: true }, { id: 'p', label: 'Print', icon: 'printer' }];
    const expanded = () => screen.getAllByRole('button').map((button) => button.getAttribute('aria-expanded'));
    const { rerender } = render(<IconBar mode="actions" label="Tools" items={items} value={null} />);
    expect(expanded()).toEqual(['false', null]);
    rerender(<IconBar mode="actions" label="Tools" items={items} value="e" />);
    expect(expanded()).toEqual(['true', null]);
  });

  it('regression: several actions can have their panels open at once, each saying so and none as pressed', () => {
    const items: IconBarItem[] = [{ id: 'e', label: 'Export', icon: 'download', expands: true, open: true }, { id: 'p', label: 'Print', icon: 'printer', expands: true, open: true }, { id: 'q', label: 'Quiet', icon: 'home', expands: true, open: false }];
    render(<IconBar mode="actions" label="Tools" items={items} value={null} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-expanded'))).toEqual(['true', 'true', 'false']);
    expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual([null, null, null]);
  });

  it('regression: a dangerous action waits folded away at the end of its row, drawn as dangerous', () => {
    const run = vi.fn();
    const { container } = render(<IconBarDanger label="Danger zone" items={[{ id: 'x', label: 'Delete', icon: 'trash', run }]} />);
    const fold = container.querySelector('details')!;
    expect(fold.open).toBe(false);
    expect(fold.querySelector('summary')!.textContent).toBe('Danger zone');
    const remove = fold.querySelector<HTMLButtonElement>('[data-iconbar-item="x"]')!;
    expect(remove.dataset.tone).toBe('danger');
    fireEvent.click(remove);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('regression: a danger fold on its own under a form keeps every name in sight and says why its action is off', () => {
    const run = vi.fn();
    const { container } = render(<IconBarDanger block label="Danger zone" note="Three pieces stand on it." items={[{ id: 'x', label: 'Delete Attic', icon: 'trash', disabled: true, run }]} />);
    const remove = container.querySelector<HTMLButtonElement>('[data-iconbar-item="x"]')!;
    expect([container.querySelector('summary')!.dataset.shown, remove.dataset.shown, remove.dataset.tone]).toEqual(['true', 'true', 'danger']);
    const note = screen.getByText('Three pieces stand on it.');
    expect(note.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(remove.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(remove);
    expect(run).not.toHaveBeenCalled();
  });

  it('regression: an item whose words change while it is on looks on, and never also says it is pressed', () => {
    for (const mode of ['actions', 'toggle'] as const) {
      const row = (pressed: boolean) => <IconBar mode={mode} label="Tools" value={null} items={[{ id: 'l', label: 'Lock', onLabel: 'Unlock', icon: 'lock', pressed }]} />;
      const { rerender } = render(row(false));
      const button = screen.getByRole('button', { name: 'Lock' });
      expect([button.title, button.hasAttribute('aria-pressed'), button.dataset.selected]).toEqual(['Lock', false, undefined]);
      rerender(row(true));
      expect(screen.getByRole('button', { name: 'Unlock' })).toBe(button);
      expect([button.title, button.hasAttribute('aria-pressed'), button.dataset.selected]).toEqual(['Unlock', false, 'true']);
      cleanup();
    }
  });

  it('regression: an item with a fixed name still says it is pressed, even when its drawn words change', () => {
    render(<IconBar mode="actions" label="Tools" value={null} items={[{ id: 'l', label: 'Lock', onLabel: 'Unlock', name: 'Lock chair', icon: 'lock', pressed: true }]} />);
    expect(screen.getByRole('button', { name: 'Lock chair' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('regression: the danger fold says its name once: the row inside it is no second toolbar of that name', () => {
    const { container } = render(<IconBarDanger label="Danger zone" items={[{ id: 'x', label: 'Delete', icon: 'trash' }]} />);
    expect(container.querySelectorAll('[role="toolbar"], [aria-label="Danger zone"]')).toHaveLength(0);
    expect(screen.getAllByText('Danger zone')).toHaveLength(1);
  });

  it('regression: using a dangerous action folds it away, and focus is on the fold before the action runs', () => {
    let focused: Element | null = null;
    const run = vi.fn(() => { focused = document.activeElement; });
    const { container } = render(<IconBarDanger label="Danger zone" items={[{ id: 'x', label: 'Delete', icon: 'trash', run }, { id: 'y', label: 'Empty', icon: 'close', disabled: true, run }]} />);
    const fold = container.querySelector('details')!, summary = container.querySelector('summary')!;
    const item = (id: string) => container.querySelector<HTMLButtonElement>(`[data-iconbar-item="${id}"]`)!;
    fold.open = true;
    item('y').focus();
    fireEvent.click(item('y'));
    expect([fold.open, document.activeElement]).toEqual([true, item('y')]);
    item('x').focus();
    fireEvent.click(item('x'));
    expect(run).toHaveBeenCalledTimes(1);
    expect(fold.open).toBe(false);
    expect(focused).toBe(summary);
    expect(document.activeElement).toBe(summary);
  });

  it('regression: a fold used while focus is elsewhere leaves focus where it is', () => {
    const { container } = render(<><input /><IconBarDanger label="Danger zone" items={[{ id: 'x', label: 'Delete', icon: 'trash' }]} /></>);
    const input = container.querySelector('input')!;
    input.focus();
    fireEvent.click(container.querySelector('[data-iconbar-item="x"]')!);
    expect(document.activeElement).toBe(input);
  });

  it('regression: an item carries its host hooks, its own name and a live drawing', () => {
    const ref = { current: null as HTMLButtonElement | null };
    render(<IconBar mode="actions" label="Tools" value={null} data={{ 'data-testid': 'row' }} items={[
      { id: 'n', label: 'North', name: 'Face north', icon: <i data-testid="needle" />, data: { 'data-nav': 'north' }, domId: 'n1', controls: 'p1', tone: 'danger', shown: true, buttonRef: ref },
    ]} />);
    const north = screen.getByRole('button', { name: 'Face north' });
    expect(screen.getByTestId('row').getAttribute('role')).toBe('toolbar');
    expect(north.contains(screen.getByTestId('needle'))).toBe(true);
    expect([north.dataset.nav, north.id, north.getAttribute('aria-controls'), north.dataset.tone, north.dataset.shown]).toEqual(['north', 'n1', 'p1', 'danger', 'true']);
    expect(ref.current).toBe(north);
  });

  it('regression: a column moves with Up and Down, and leaves Left and Right to the page', () => {
    render(<IconBar mode="actions" orientation="vertical" label="Moves" items={ITEMS} value={null} />);
    const [alpha, beta] = screen.getAllByRole('button');
    expect(screen.getByRole('toolbar').getAttribute('aria-orientation')).toBe('vertical');
    alpha!.focus();
    fireEvent.keyDown(alpha!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(alpha);
    fireEvent.keyDown(alpha!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(beta);
  });
});

describe('<IconBar> items that do their own work', () => {
  it('regression: several toggles can be on at once, each showing its text', () => {
    render(<IconBar mode="toggle" label="Marks" value={null} items={[
      { id: 'b', label: 'Bold', icon: 'bold', pressed: true }, { id: 'i', label: 'Italic', icon: 'italic', pressed: true }, { id: 'u', label: 'Underline', icon: 'underline', pressed: false },
    ]} />);
    const marks = screen.getAllByRole('button');
    expect(marks.map((mark) => mark.getAttribute('aria-pressed'))).toEqual(['true', 'true', 'false']);
    expect(marks.map((mark) => mark.getAttribute('data-shown'))).toEqual(['true', 'true', null]);
  });

  it('regression: an item runs its own action once, and a disabled one does not', () => {
    const run = vi.fn();
    const off = vi.fn();
    render(<IconBar mode="actions" label="Tools" value={null} items={[{ id: 'a', label: 'Add', icon: 'plus', run }, { id: 'x', label: 'Off', icon: 'trash', disabled: true, run: off }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Off' }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(off).not.toHaveBeenCalled();
  });

  it.each(['tabs', 'toggle', 'actions'] as const)('regression: one press in a %s row runs the item once, then tells the row once', (mode) => {
    const calls: string[] = [];
    render(<IconBar mode={mode} label="Row" value={null} onPick={(id) => calls.push(`pick ${id}`)} items={[
      { id: 'a', label: 'Alpha', icon: 'home', run: () => calls.push('run a') }, { id: 'b', label: 'Beta', icon: 'search', run: () => calls.push('run b') },
    ]} />);
    fireEvent.click(screen.getByRole(mode === 'tabs' ? 'tab' : 'button', { name: 'Beta' }));
    expect(calls).toEqual(['run b', 'pick b']);
  });

  it('regression: an arrow key on tabs runs the tab it lands on once', () => {
    const run = vi.fn();
    render(<IconBar label="Views" value="a" items={[{ id: 'a', label: 'Alpha', icon: 'home' }, { id: 'b', label: 'Beta', icon: 'search', run }]} />);
    const [alpha] = screen.getAllByRole('tab');
    alpha!.focus();
    fireEvent.keyDown(alpha!, { key: 'ArrowRight' });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('regression: a manual tab row moves focus with the arrows and picks only when pressed', () => {
    const onPick = vi.fn();
    render(<IconBar label="Views" manual items={ITEMS} value="a" onPick={onPick} />);
    const [alpha, beta] = screen.getAllByRole('tab');
    alpha!.focus();
    fireEvent.keyDown(alpha!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(beta);
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(beta!);
    expect(onPick).toHaveBeenCalledWith('b');
  });
});

describe('nextIconBarIndex axes', () => {
  it('regression: a radio group answers all four arrows', () => {
    expect(['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].map((key) => nextIconBarIndex(key, 1, 3, 'both'))).toEqual([2, 2, 0, 0]);
  });
});
