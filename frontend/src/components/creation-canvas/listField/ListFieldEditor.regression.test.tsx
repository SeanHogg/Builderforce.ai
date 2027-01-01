import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '@/i18n/messages/en.json';
import { ListFieldEditor } from './ListFieldEditor';
import type { ListEntry } from './listEntries';

vi.unmock('next-intl');

function open(start: unknown, disabled = false) {
  const onChange = vi.fn();
  function Field() {
    const [value, setValue] = useState(start);
    return <ListFieldEditor label="Stages" value={value} disabled={disabled} onChange={(next: readonly ListEntry[]) => { onChange(next); setValue(next); }} />;
  }
  render(<NextIntlClientProvider locale="en" messages={en}><Field /></NextIntlClientProvider>);
  return onChange;
}
const button = (name: string, at: number) => screen.getAllByRole('button', { name })[at]!;

describe('the editor of a list field', () => {
  it('regression: an entry is added, changed, moved and removed, each as one write', () => {
    const onChange = open(['New', 'Won']);
    fireEvent.change(screen.getByRole('textbox', { name: 'Add to Stages' }), { target: { value: ' Lost ' } });
    fireEvent.click(button('Add', 0));
    expect(onChange).toHaveBeenLastCalledWith(['New', 'Won', 'Lost']);
    fireEvent.change(screen.getByRole('textbox', { name: 'Stages, item 1' }), { target: { value: 'Lead' } });
    expect(onChange).toHaveBeenLastCalledWith(['Lead', 'Won', 'Lost']);
    fireEvent.click(button('Move up', 2));
    expect(onChange).toHaveBeenLastCalledWith(['Lead', 'Lost', 'Won']);
    fireEvent.click(button('Remove', 0));
    expect(onChange).toHaveBeenLastCalledWith(['Lost', 'Won']);
    expect(onChange).toHaveBeenCalledTimes(4);
  });

  it('regression: Alt with an arrow moves the line being typed in, keeps the focus on it and says where it went', () => {
    const onChange = open(['New', 'Won']);
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Stages, item 1' }), { key: 'ArrowDown', altKey: true });
    expect(onChange).toHaveBeenLastCalledWith(['Won', 'New']);
    expect(screen.getByRole('textbox', { name: 'Stages, item 2' })).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('New moved to 2 of 2');
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Stages, item 2' }), { key: 'ArrowDown', altKey: true });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('regression: an emptied line stays while the person is in the list, and is gone once they leave it', () => {
    const onChange = open(['New', 'Won']);
    const first = screen.getByRole('textbox', { name: 'Stages, item 1' });
    fireEvent.blur(first);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(first, { target: { value: '' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Stages, item 2' }), { target: { value: ' Won it ' } });
    fireEvent.blur(first, { relatedTarget: screen.getByRole('textbox', { name: 'Stages, item 2' }) });
    expect(onChange).toHaveBeenLastCalledWith(['', ' Won it ']);
    fireEvent.blur(screen.getByRole('textbox', { name: 'Stages, item 2' }));
    expect(onChange).toHaveBeenLastCalledWith(['Won it']);
    expect(screen.queryByRole('textbox', { name: 'Stages, item 2' })).toBeNull();
  });

  it('regression: leaving the list keeps a link whose name was cleared, and drops an entry with nothing in it', () => {
    const onChange = open([{ title: 'Spec', url: 'https://example.com' }, { title: 'x', detail: '' }]);
    fireEvent.change(screen.getByRole('textbox', { name: 'Stages, item 1' }), { target: { value: ' ' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Stages, item 2' }), { target: { value: '' } });
    fireEvent.blur(screen.getByRole('textbox', { name: 'Stages, item 2' }));
    expect(onChange).toHaveBeenLastCalledWith([{ title: '', url: 'https://example.com' }]);
  });

  it('regression: closing the editor on an emptied line, with no blur, tidies that object\'s list once and no other', () => {
    const writes = { a: vi.fn(), b: vi.fn() };
    const list = (id: 'a' | 'b', value: string[]) => <NextIntlClientProvider locale="en" messages={en}>
      <ListFieldEditor key={id} label="Stages" value={value} disabled={false} onChange={writes[id]} />
    </NextIntlClientProvider>;
    const { rerender, unmount } = render(list('a', ['New', 'Won']));
    fireEvent.change(screen.getByRole('textbox', { name: 'Stages, item 1' }), { target: { value: '' } });
    rerender(list('a', ['', 'Won']));
    rerender(list('b', ['Lead', ' kept as stored ']));
    expect(writes.a.mock.calls).toEqual([[['', 'Won']], [['Won']]]);
    unmount();
    expect(writes.a).toHaveBeenCalledTimes(2);
    expect(writes.b).not.toHaveBeenCalled();
  });

  it('regression: closing the editor after leaving the list, or with nothing to tidy, writes nothing more', () => {
    const onChange = vi.fn();
    const list = (value: string[]) => <NextIntlClientProvider locale="en" messages={en}><ListFieldEditor label="Stages" value={value} disabled={false} onChange={onChange} /></NextIntlClientProvider>;
    const { rerender, unmount } = render(list(['New']));
    fireEvent.change(screen.getByRole('textbox', { name: 'Stages, item 1' }), { target: { value: '' } });
    rerender(list(['']));
    fireEvent.blur(screen.getByRole('textbox', { name: 'Stages, item 1' }));
    rerender(list([]));
    unmount();
    expect(onChange.mock.calls).toEqual([[['']], [[]]]);
    onChange.mockClear();
    const again = render(list(['New']));
    fireEvent.change(screen.getByRole('textbox', { name: 'Stages, item 1' }), { target: { value: 'Newer' } });
    again.rerender(list(['Newer']));
    again.unmount();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('regression: taking out the last entry of a list with its own defaults says that those are back', () => {
    const list = (value: string[]) => <NextIntlClientProvider locale="en" messages={en}><ListFieldEditor label="Stages" value={value} disabled={false} onChange={vi.fn()} /></NextIntlClientProvider>;
    const { rerender } = render(list(['Demo']));
    fireEvent.click(button('Remove', 0));
    rerender(list(['New', 'Won']));
    expect(screen.getByRole('status')).toHaveTextContent('The list is back to its defaults.');
    fireEvent.click(button('Remove', 0));
    rerender(list(['Won']));
    expect(screen.getByRole('status')).toHaveTextContent('New removed');
  });

  it('regression: pressing a button of the list is not leaving it', () => {
    open(['New']);
    expect(fireEvent.mouseDown(button('Remove', 0))).toBe(false);
    expect(fireEvent.mouseDown(screen.getByRole('textbox', { name: 'Stages, item 1' }))).toBe(true);
  });

  it('regression: a move that was refused does not take the focus when somebody else changes the list later', () => {
    const list = (value: string[]) => <NextIntlClientProvider locale="en" messages={en}><ListFieldEditor label="Stages" value={value} disabled={false} onChange={vi.fn()} /></NextIntlClientProvider>;
    const { rerender } = render(list(['New', 'Won']));
    fireEvent.click(button('Move down', 0));
    rerender(list(['New', 'Won', 'Lost']));
    expect(document.body).toHaveFocus();
  });

  it('a titled entry keeps its other fields', () => {
    const onChange = open([{ title: 'Report', detail: 'PDF', weight: 3 }]);
    fireEvent.change(screen.getByRole('textbox', { name: 'Stages, item 1' }), { target: { value: 'Essay' } });
    expect(onChange).toHaveBeenLastCalledWith([{ title: 'Essay', detail: 'PDF', weight: 3 }]);
  });

  it('draws nothing for a value that is not a plain list, and offers a reader no way to change one', () => {
    open([{ id: 1 }]);
    expect(screen.queryByRole('group')).toBeNull();
    open(['New'], true);
    expect(screen.getByRole('textbox', { name: 'Stages, item 1' })).toBeDisabled();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
