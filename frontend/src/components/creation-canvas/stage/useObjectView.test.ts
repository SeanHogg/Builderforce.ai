import { describe, expect, it, vi } from 'vitest';
import { objectViewOf } from './useObjectView';

const frame = { title: 'Shop', onClose: vi.fn(), bodySlot: vi.fn() };

describe('objectViewOf — the World object panel\'s model from a site\'s contribution', () => {
  it('maps the site\'s run state to the ONE Play/Stop: Play while idle, Stop while live or starting', () => {
    const toggle = vi.fn();
    const idle = objectViewOf({ run: { phase: 'idle', active: false, toggle } }, frame);
    expect(idle).toMatchObject({ running: false, starting: false, runnable: true, onRun: toggle });
    expect(idle.onStop).toBeUndefined();
    const live = objectViewOf({ run: { phase: 'live', active: true, toggle } }, frame);
    expect(live).toMatchObject({ running: true, starting: false, onStop: toggle });
    expect(live.onRun).toBeUndefined();
    expect(objectViewOf({ run: { phase: 'starting', active: true, toggle } }, frame)).toMatchObject({ running: false, starting: true, onStop: toggle });
  });

  it('a viewer who may not run the site gets its state with no handler; a site with no run is Saved', () => {
    const watched = objectViewOf({ run: { phase: 'live', active: true } }, frame);
    expect(watched).toMatchObject({ running: true, runnable: true });
    expect(watched.onRun ?? watched.onStop).toBeUndefined();
    expect(objectViewOf({}, frame)).toMatchObject({ running: false, runnable: false });
  });

  it('carries the page frame, the publish flow, the address, the toolbar and the foot (else the bar controls)', () => {
    const run = vi.fn();
    const view = objectViewOf({ publish: { run, active: true }, kind: 'Website', liveUrl: 'https://shop.example', previewToolbar: 'row', controls: 'bar' }, frame);
    expect(view).toMatchObject({ title: 'Shop', bodySlot: frame.bodySlot, onClose: frame.onClose, onPublish: run, publishActive: true,
      kind: 'Website', url: 'https://shop.example', toolbar: 'row', foot: 'bar' });
    expect(objectViewOf({ foot: 'foot', controls: 'bar', liveUrl: null }, frame)).toMatchObject({ foot: 'foot' });
    expect(objectViewOf({ liveUrl: null }, frame).url).toBeUndefined();
  });

  it('regression: the site\'s run status (runner phase, a failure) reaches the panel, as the web panel drew it', () => {
    expect(objectViewOf({ status: 'Failed: port 3000 in use' }, frame).status).toBe('Failed: port 3000 in use');
    expect(objectViewOf({}, frame).status).toBeUndefined();
    // The workspace contributes `false` while its live preview shows: no empty status in the row.
    expect(objectViewOf({ status: false }, frame).status).toBeUndefined();
  });
});
