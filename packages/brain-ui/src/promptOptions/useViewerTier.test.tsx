import { describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import type { ModelIdentityContext, ViewerTier } from '@seanhogg/builderforce-brain-embedded';
import { useViewerTier } from './useViewerTier';

function tierOf(signedIn: boolean, identity?: ModelIdentityContext): ViewerTier {
  let seen: ViewerTier | undefined;
  function Probe() {
    seen = useViewerTier(signedIn, identity);
    return null;
  }
  const el = document.createElement('div');
  const root = createRoot(el);
  act(() => root.render(<Probe />));
  act(() => root.unmount());
  return seen!;
}

describe('useViewerTier', () => {
  it('is paid for a signed-in viewer on the PRO product', () => {
    expect(tierOf(true, { product: 'pro', canChoose: true })).toBe('paid');
  });

  it('is free for a signed-in viewer on the free product, or with no identity yet', () => {
    expect(tierOf(true, { product: 'free', canChoose: false })).toBe('free');
    expect(tierOf(true)).toBe('free');
  });

  it('is signed out whatever the plan says', () => {
    expect(tierOf(false, { product: 'pro', canChoose: true })).toBe('signedOut');
  });
});
