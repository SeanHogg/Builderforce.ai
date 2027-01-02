import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CANVAS_APPS_LIBRARY_PATH, CANVAS_INVITATION_PREFIXES, CANVAS_LIBRARY_PATH, CANVAS_LOCAL_SESSION_PREFIX, CANVAS_NEW_ROUTE, CANVAS_ROUTE,
  canvasAppPath, canvasBoardHref, canvasInvitationPath, canvasSegmentOf, canvasJoinPath, canvasLibraryPath, canvasNewPath, canvasSessionPath,
  boardPathUnder, isCanvasRoute, isDeviceBoardId, routeWithQuery,
} from './canvasHost';
import { canvasLensSessionPath } from '../canvasLens';

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8');

describe('canvas entry, library and invitation addresses', () => {
  it('spells the library, its apps filter and an extra query from the one base route', () => {
    expect(canvasLibraryPath()).toBe('/create');
    expect(CANVAS_APPS_LIBRARY_PATH).toBe('/create?filter=build');
    expect(canvasLibraryPath({ filter: 'build', project: '9' })).toBe('/create?filter=build&project=9');
    expect(canvasLibraryPath({ filter: 'workflow' })).toBe('/create?filter=workflow');
  });

  it('regression: the library open has one address, which is not the World\'s own', () => {
    expect(CANVAS_LIBRARY_PATH).toBe('/create?filter=all');
    expect(CANVAS_LIBRARY_PATH).not.toBe(CANVAS_ROUTE);
  });

  it('spells the new-board entry, bare and seeded', () => {
    expect(CANVAS_NEW_ROUTE).toBe('/create/new');
    expect(canvasNewPath()).toBe('/create/new');
    expect(canvasNewPath({ kit: 'saas starter' })).toBe('/create/new?kit=saas+starter');
  });

  it('spells the invitation and share-link landings and their prefixes', () => {
    expect(canvasInvitationPath('tok')).toBe('/create/invitations/tok');
    expect(canvasJoinPath('tok')).toBe('/create/join/tok');
    expect(CANVAS_INVITATION_PREFIXES).toEqual(['/create/invitations/', '/create/join/']);
    expect(CANVAS_LOCAL_SESSION_PREFIX).toBe('/create/local-');
  });

  it('reads the first segment under the canvas, or null off it', () => {
    expect(canvasSegmentOf('/create/abc')).toBe('abc');
    expect(canvasSegmentOf('/create/abc/extra')).toBe('abc');
    expect(canvasSegmentOf('/create')).toBeNull();
    expect(canvasSegmentOf('/create/')).toBeNull();
    expect(canvasSegmentOf('/media/abc')).toBeNull();
  });

  it('regression: isCanvasRoute is the library and everything under it — never a sibling that shares the prefix', () => {
    expect(isCanvasRoute('/create')).toBe(true);
    expect(isCanvasRoute('/create/abc')).toBe(true);
    expect(isCanvasRoute('/create/new')).toBe(true);
    expect(isCanvasRoute('/created')).toBe(false);
    expect(isCanvasRoute('/dashboard')).toBe(false);
    expect(isCanvasRoute(null)).toBe(false);
  });
});

describe('canvas addressing', () => {
  it('routes project links through the canvas resolver', () => {
    expect(canvasAppPath(42)).toBe('/create/build/42');
  });

  it('builds session paths for the canvas — guest and server ids alike', () => {
    expect(canvasSessionPath('local-abc')).toBe('/create/local-abc');
    expect(canvasSessionPath('2f1c0b7e-0000-4000-8000-000000000000')).toBe('/create/2f1c0b7e-0000-4000-8000-000000000000');
  });

  it('appends a query, dropping a record\'s empty entries', () => {
    expect(routeWithQuery('/x', { surface: 'app', prompt: null, chat: '' })).toBe('/x?surface=app');
    expect(routeWithQuery('/x', new URLSearchParams('a=1'))).toBe('/x?a=1');
    expect(routeWithQuery('/x')).toBe('/x');
  });

  describe('device board shell', () => {
    const ID = '2f1c0b7e-0000-4000-8000-000000000000';

    it('addresses a held board as a query on the static shell', () => {
      expect(canvasBoardHref(ID, false)).toBe(`/create/local?board=${ID}`);
      expect(canvasBoardHref(ID, false, new URLSearchParams('lens=run'))).toBe(`/create/local?lens=run&board=${ID}`);
    });

    it('opens the server page online and the device shell offline', () => {
      expect(canvasBoardHref(ID, true)).toBe(`/create/${ID}`);
      expect(canvasBoardHref(ID, false)).toBe(`/create/local?board=${ID}`);
    });

    it('never sends an id the shell cannot open (a legacy local-<uuid>) to the shell', () => {
      expect(canvasBoardHref('local-abc', false)).toBe('/create/local-abc');
    });

    it('accepts only plain board UUIDs', () => {
      expect(isDeviceBoardId(ID)).toBe(true);
      for (const bad of [null, undefined, '', 'local-abc', `${ID}/x`, '../etc']) expect(isDeviceBoardId(bad)).toBe(false);
    });
  });

  // The canvas's boards must reach middleware for their isolation headers.
  it('matches the canvas route in the middleware matcher', () => {
    // Up to the list's own closing `],` on its own line: a row's regex (`[A-Za-z0-9]`) holds a `]` too.
    const matcher = read('../../middleware.ts').match(/matcher:\s*\[([\s\S]*?)\n\s*\],?\s*\n/)?.[1];
    expect(matcher).toContain(`'${CANVAS_ROUTE}/:path*'`);
  });

  it('regression: a canvas-lens board path and canvasSessionPath are the same builder', () => {
    const query = new URLSearchParams([['objects', 'a'], ['objects', 'b']]);
    expect(canvasLensSessionPath('canvas', 'local abc', query)).toBe(canvasSessionPath('local abc', query));
    expect(canvasLensSessionPath('media', 'abc')).toBe(boardPathUnder('/media', 'abc'));
  });
});
