import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ModelItem } from '@seanhogg/builderforce-brain-embedded';
import { DEFAULT_LOCAL_MODEL_LABELS, LOCAL_UNSUPPORTED_LABEL } from '../localModels/labels';
import { ModelOption } from './ModelGroupList';
import { DEFAULT_PROMPT_OPTIONS_LABELS } from './types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
});

function button(item: ModelItem, onPick: (item: ModelItem) => void): HTMLButtonElement {
  const el = document.body.appendChild(document.createElement('div'));
  act(() => {
    root = createRoot(el);
    root.render(<ModelOption item={item} active={false} labels={DEFAULT_PROMPT_OPTIONS_LABELS} onPick={onPick} />);
  });
  return el.querySelector('button')!;
}

const REASON = DEFAULT_LOCAL_MODEL_LABELS[LOCAL_UNSUPPORTED_LABEL.architecture_unsupported];
const ITEM: ModelItem = {
  key: 'model:local/bfi/tenant-a', label: 'Bot', detail: REASON, category: 'local', selection: { mode: 'model', model: 'local/bfi/tenant-a' },
};

describe('ModelOption', () => {
  it('regression: a model the engine cannot load shows the reason and cannot be picked', () => {
    const onPick = vi.fn();
    const el = button({ ...ITEM, unavailable: true }, onPick);
    act(() => el.click());
    expect(el.textContent).toContain("This model's type isn't supported by the local engine yet.");
    expect(el.getAttribute('aria-disabled')).toBe('true');
    expect(el.className).toContain('is-locked');
    expect(onPick).not.toHaveBeenCalled();
  });

  it('any other row is picked as before', () => {
    const onPick = vi.fn();
    const el = button(ITEM, onPick);
    act(() => el.click());
    expect(el.disabled).toBe(false);
    expect(onPick).toHaveBeenCalledWith(ITEM);
  });
});
