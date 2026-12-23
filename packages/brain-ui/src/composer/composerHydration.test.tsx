import { act } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { BrainComposer } from './BrainComposer';

it('accepts input only once the shared composer can handle edits', async () => {
  const onChange = vi.fn();
  const ui = <BrainComposer value="" onChange={onChange} onSubmit={vi.fn()} options={{}} />;
  const host = document.createElement('div');
  host.innerHTML = renderToString(ui);
  const input = host.querySelector('textarea')!;
  expect(input.disabled).toBe(true);
  let root: Root | undefined;
  try {
    await act(async () => { root = hydrateRoot(host, ui); });
    expect(host.querySelector('textarea')).toBe(input);
    expect(input.disabled).toBe(false);
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'hello');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('hello');
  } finally {
    act(() => root?.unmount());
  }
});
