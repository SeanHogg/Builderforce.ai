import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { PromptStarters, promptSuggestions } from './StarterTiles';

describe('prompt starters', () => {
  it('seeds the same editable draft from the empty tile and the in-thread chip', () => {
    const items = [{ id: 'review', label: 'Review', prompt: 'Review my changes' }];
    const pick = vi.fn();
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
      act(() => root.render(<PromptStarters heading="Start" items={items} onPick={pick} />));
      const tile = host.querySelector('button')!;
      expect(tile.type).toBe('button');
      expect(tile.title).toBe(items[0]!.prompt);
      act(() => tile.click());
      const [chip] = promptSuggestions(items, pick);
      expect(chip!.label).toBe(items[0]!.label);
      chip!.onSelect();
      expect(pick.mock.calls).toEqual([[items[0]!.prompt], [items[0]!.prompt]]);
    } finally {
      act(() => root.unmount());
    }
  });
});
