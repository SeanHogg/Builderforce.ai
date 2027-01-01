import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { CanvasTestValues } from './testing/CanvasTestValues';
import { useShownBoardName } from './useShownBoardName';

/* regression: a board nobody named was shown, and could be stored, under an English default whatever the person's language. */

const shown = (title: string) => renderHook(useShownBoardName, {
  wrapper: ({ children }: { children: ReactNode }) => <CanvasTestValues boardState={{ title } as never}>{children}</CanvasTestValues>,
}).result.current;

it.each(['Untitled session', 'Untitled board', ''])('regression: a board nobody named (%j) is shown under the default of the person\'s language', (title) => {
  expect(shown(title)).toBe('creationCanvas.untitledSession');
});

it('a name somebody gave is shown as it is', () => {
  expect(shown('Budget')).toBe('Budget');
});
