import { describe, expect, it } from 'vitest';
import {
  NAVIGATION_FEATURE_IDS,
  readNavigationFeatures,
  validateNavigationFeatures,
  writeNavigationFeatures,
} from './navigationFeatures';

describe('navigation features', () => {
  it('defaults existing workspaces to every module', () => {
    expect(readNavigationFeatures(null)).toEqual(NAVIGATION_FEATURE_IDS);
    expect(readNavigationFeatures('{"other":true}')).toEqual(NAVIGATION_FEATURE_IDS);
  });

  it('normalizes order, removes duplicates, and rejects unknown ids', () => {
    expect(validateNavigationFeatures(['knowledge', 'projects', 'knowledge'])).toEqual(['projects', 'knowledge']);
    expect(validateNavigationFeatures(['projects', 'unknown'])).toBeNull();
    expect(validateNavigationFeatures('projects')).toBeNull();
  });

  it('preserves unrelated tenant settings', () => {
    const raw = writeNavigationFeatures('{"embed":{"enabled":true}}', ['projects']);
    expect(JSON.parse(raw)).toEqual({ embed: { enabled: true }, navigationFeatures: ['projects'] });
    expect(readNavigationFeatures(raw)).toEqual(['projects']);
  });

  it('regression: a save that keeps the business modules on is accepted and read back', () => {
    // The API once knew none of these, so it refused every save from the settings page.
    const sent = ['projects', 'finance', 'revenue', 'people', 'hiring', 'investor', 'governance', 'support'];
    const accepted = validateNavigationFeatures(sent);
    expect(accepted).toEqual(sent);
    expect(readNavigationFeatures(writeNavigationFeatures(null, accepted!))).toEqual(sent);
  });

  it('drops a retired id from stored settings instead of failing on it', () => {
    expect(readNavigationFeatures('{"navigationFeatures":["seat","challenges","projects"]}')).toEqual(['projects']);
  });
});
