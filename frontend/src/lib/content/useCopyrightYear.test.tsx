// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { BRAND } from './brand';
import { useCopyrightYear } from './useCopyrightYear';

const Year = () => <p>{useCopyrightYear()}</p>;

afterEach(() => { vi.useRealTimers(); });

it('regression: the copyright year is this year, not the one the brand file was written in', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2031, 5, 1));
  render(<Year />);
  expect(screen.getByText('2031')).toBeInTheDocument();
});

it('regression: a page built earlier says the same year on the server as when it goes live, so the two match', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2031, 5, 1));
  expect(renderToString(<Year />)).toBe(`<p>${BRAND.dateModified.slice(0, 4)}</p>`);
});
