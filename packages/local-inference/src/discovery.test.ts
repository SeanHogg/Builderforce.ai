import { describe, expect, it } from 'vitest';
import { parseBfiAnnouncement, parseBfiDiscovery } from './discovery';

describe('parseBfiAnnouncement', () => {
  it('reads the port, token and pid `bfi serve` writes', () => {
    expect(parseBfiAnnouncement({ port: 11434, pid: 4242, token: ' abc ', version: '1.0.0' })).toEqual({
      endpoint: { baseUrl: 'http://127.0.0.1:11434', token: 'abc' },
      port: 11434,
      pid: 4242,
    });
  });

  it('leaves out a pid that is not a positive integer, and an empty token', () => {
    expect(parseBfiAnnouncement({ port: 11436, pid: 'x', token: '' })).toEqual({
      endpoint: { baseUrl: 'http://127.0.0.1:11436' },
      port: 11436,
    });
    expect(parseBfiAnnouncement({ port: 11436, pid: 0 })?.pid).toBeUndefined();
  });

  it('refuses a file that names no valid port', () => {
    for (const raw of [null, 'x', {}, { port: 0 }, { port: 70_000 }, { port: 1.5 }]) {
      expect(parseBfiAnnouncement(raw)).toBeNull();
    }
  });
});

describe('parseBfiDiscovery', () => {
  it('regression: is the endpoint view of the one announcement parser', () => {
    const raw = { port: 11434, pid: 7, token: 't' };
    expect(parseBfiDiscovery(raw)).toEqual(parseBfiAnnouncement(raw)?.endpoint);
    expect(parseBfiDiscovery({ port: -1 })).toBeNull();
  });
});
