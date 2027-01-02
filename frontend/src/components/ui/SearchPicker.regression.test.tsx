// @vitest-environment jsdom
/** regression: the list of objects hung at the top of the page, far from its button, its rows cut off and its categories in a column. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { pickerPlace, SearchPicker } from './SearchPicker';

const names = { root: 'root', head: 'head', close: 'close', search: 'search', groups: 'groups', list: 'list', empty: 'empty', hint: 'hint' };
const item = (kind: string, locked = false) => ({ kind, label: kind, description: `about ${kind}`, ...(locked && { locked, lockedReason: 'Needs a plan' }) });
const sections = [{ key: 'build', label: 'Build', items: [item('Website'), item('Code', true)] }, { key: 'data', label: 'Data', items: [item('Chart')] }];
const show = (onPick = vi.fn()) => {
  render(<SearchPicker anchor={{ x: 10, y: 700 }} sections={sections} featured={{ label: 'Popular', kinds: ['Chart', 'Website', 'Gone'] }} classNames={names} heading="Add object" hint="Then click the ground."
    ariaLabel="Add" searchLabel="Search" searchPlaceholder="Objects and steps" categoriesLabel="Categories" allGroupsLabel="Everything" closeLabel="Close" noMatches={(query) => `No ${query}`} testIdPrefix="pick" onPick={onPick} onClose={vi.fn()} />);
  return onPick;
};
const listed = () => screen.getAllByTestId(/^pick-(?!group)/).map((one) => one.getAttribute('data-testid'));

it('regression: with no room under its button it stands on it, as tall as the room there', () => {
  expect(pickerPlace({ x: 10, y: 700 }, 800)).toEqual({ left: '10px', bottom: '108px', '--picker-room': '684px' });
  expect(pickerPlace({ x: 54, y: 54 }, 800)).toEqual({ left: '54px', top: '54px', '--picker-room': '738px' });
  // Nearly no room either way: the larger of the two.
  expect(pickerPlace({ x: 0, y: 100 }, 300)).toMatchObject({ top: '100px' });
});

it('regression: it is headed, opens on the popular ones, and says what comes after a choice', () => {
  const onPick = show();
  expect(screen.getByText('Add object')).toBeTruthy();
  expect(screen.getByText('Then click the ground.')).toBeTruthy();
  const chips = within(screen.getByRole('group', { name: 'Categories' })).getAllByRole('button');
  expect(chips.map((chip) => [chip.textContent, chip.getAttribute('aria-pressed')])).toEqual([['Popular', 'true'], ['Everything', 'false'], ['Build', 'false'], ['Data', 'false']]);
  expect(listed()).toEqual(['pick-Chart', 'pick-Website']);
  fireEvent.click(screen.getByRole('button', { name: 'Chart' }));
  expect(onPick).toHaveBeenCalledWith('Chart');
});

it('regression: each object is listed once in everything and in a search, with what it is as its description', () => {
  show();
  fireEvent.click(screen.getByTestId('pick-group-all'));
  expect(listed()).toEqual(['pick-Website', 'pick-Code', 'pick-Chart']);
  expect(screen.getByRole('button', { name: 'Chart' })).toHaveAccessibleDescription('about Chart');
  expect(screen.getByRole('button', { name: 'Code' })).toHaveAccessibleDescription('Needs a plan');
  const search = screen.getByRole('textbox', { name: 'Search' });
  expect(search).toHaveAttribute('placeholder', 'Objects and steps');
  fireEvent.change(search, { target: { value: 'chart' } });
  expect(listed()).toEqual(['pick-Chart']);
  // A category pressed while searching is that category, not what was searched for in it.
  fireEvent.click(screen.getByTestId('pick-group-build'));
  expect(search).toHaveValue('');
  expect(listed()).toEqual(['pick-Website', 'pick-Code']);
});
