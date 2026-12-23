/**
 * The few React test helpers the World suites need (this package does not depend on @testing-library/react): mount a tree or a
 * hook into the document, the queries the cases use, and the events they fire. Everything mounted is unmounted by `cleanup`.
 */
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

export { act };

// Tell React this is a test environment, so `act` flushes without warning (what @testing-library/react sets).
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Array<{ root: Root; container: HTMLElement }> = [];

/** Mount `element` into a fresh container in the document. */
export function render(element: ReactElement): { container: HTMLElement; unmount(): void } {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const entry = { root, container };
  mounted.push(entry);
  act(() => root.render(element));
  return {
    container,
    unmount: () => {
      const at = mounted.indexOf(entry);
      if (at < 0) return;
      mounted.splice(at, 1);
      act(() => root.unmount());
      container.remove();
    },
  };
}

/** Run `hook` in a component; `result.current` is its latest value. */
export function renderHook<T>(hook: () => T): { result: { current: T }; unmount(): void } {
  const result = { current: undefined as unknown as T };
  const Probe = () => { result.current = hook(); return null; };
  const { unmount } = render(createElement(Probe));
  return { result, unmount };
}

/** Unmount everything `render` / `renderHook` mounted. */
export function cleanup(): void {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
}

function only<E extends Element>(found: E[], what: string): E {
  if (found.length !== 1) throw new Error(`expected one ${what}, found ${found.length}`);
  return found[0]!;
}

/** The queries the cases use, over the whole document. A button's name is its `aria-label`, else its text. */
export const screen = {
  getByTestId: (id: string): HTMLElement => only([...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)], `[data-testid="${id}"]`),
  getByRole: (role: 'button', { name }: { name: string }): HTMLElement =>
    only([...document.querySelectorAll<HTMLElement>(`button, [role="${role}"]`)]
      .filter((el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim() === name), `${role} "${name}"`),
  getByLabelText: (label: string, { selector }: { selector: string }): HTMLElement =>
    only([...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.getAttribute('aria-label') === label), `${selector} "${label}"`),
};

/** The events the cases fire, each inside `act`. */
export const fireEvent = {
  click: (el: HTMLElement): void => { act(() => { el.click(); }); },
  change: (el: HTMLInputElement | HTMLElement, { target }: { target: { files: File[] } }): void => {
    Object.defineProperty(el, 'files', { configurable: true, value: target.files });
    act(() => { el.dispatchEvent(new Event('change', { bubbles: true })); });
  },
};
