import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IconBar, nextIconBarIndex, type IconBarItem } from './IconBar';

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

  it('actions are a toolbar, and only the one whose panel is open is expanded', () => {
    const onPick = vi.fn();
    render(<IconBar mode="actions" label="Tools" items={ITEMS} value="a" onPick={onPick} />);
    expect(screen.getByRole('toolbar', { name: 'Tools' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Alpha' }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Beta' }));
    expect(onPick).toHaveBeenCalledWith('b');
  });
});
