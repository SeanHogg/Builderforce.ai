import { act, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { CREATION_LIBRARY_VIEW_KEY, useCreationLibraryView, writeCreationLibraryView } from './libraryViewPreference';

function Layout() {
  const [view] = useCreationLibraryView();
  return view;
}

it('hydrates from the server default, follows stored choices and rereads after the last view unmounts', () => {
  writeCreationLibraryView('table');
  const container = document.createElement('div');
  container.textContent = renderToString(<Layout />);
  expect(container.textContent).toBe('card');
  const onRecoverableError = vi.fn();
  const view = render(<Layout />, { container, hydrate: true, onRecoverableError });
  expect(onRecoverableError).not.toHaveBeenCalled();
  expect(container.textContent).toBe('table');
  act(() => writeCreationLibraryView('card'));
  expect(container.textContent).toBe('card');
  view.unmount();

  window.localStorage.setItem(CREATION_LIBRARY_VIEW_KEY, 'list');
  const reopened = render(<Layout />);
  expect(reopened.container.textContent).toBe('table');
  window.localStorage.removeItem(CREATION_LIBRARY_VIEW_KEY);
  act(() => { window.dispatchEvent(new StorageEvent('storage', { key: null })); });
  expect(reopened.container.textContent).toBe('card');
});
