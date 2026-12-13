// @vitest-environment jsdom
import { useState, type ReactNode } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createGroupContext, shallowEqualGroup } from './canvasSliceContext';

afterEach(cleanup);

type Value = { g: Record<string, number> };
const { Provider, useGroup } = createGroupContext<Value>()('useG', 'GProvider', ['g']);

describe('group slice identity', () => {
  it('regression: a key added to a group makes a new group object, and an identical rebuild keeps the previous one', () => {
    const seen: Array<Record<string, number>> = [];
    function Reader() {
      seen.push(useGroup('g'));
      return null;
    }
    let setGroup: (next: Record<string, number>) => void = () => undefined;
    function Host({ children }: { children: ReactNode }) {
      const [group, set] = useState<Record<string, number>>({ a: 1 });
      setGroup = set;
      return <Provider value={{ g: { ...group } }}>{children}</Provider>;
    }
    render(<Host><Reader /></Host>);
    const first = seen.at(-1)!;
    // Same keys and values, fresh object: the previous group is reused.
    act(() => setGroup({ a: 1 }));
    expect(seen.at(-1)).toBe(first);
    // A key ADDED (the dependency list used to change length here): a new group, with both keys.
    act(() => setGroup({ a: 1, b: 2 }));
    expect(seen.at(-1)).not.toBe(first);
    expect(seen.at(-1)).toEqual({ a: 1, b: 2 });
    // A value changed, and a key removed, each produce a new one.
    const withB = seen.at(-1)!;
    act(() => setGroup({ a: 5, b: 2 }));
    expect(seen.at(-1)).not.toBe(withB);
    const changed = seen.at(-1)!;
    act(() => setGroup({ a: 5 }));
    expect(seen.at(-1)).not.toBe(changed);
    expect(seen.at(-1)).toEqual({ a: 5 });
  });

  it('shallowEqualGroup compares keys and values, not identity of the group', () => {
    expect(shallowEqualGroup({ a: 1 }, { a: 1 })).toBe(true);
    expect(shallowEqualGroup({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(shallowEqualGroup({ a: undefined }, { b: undefined })).toBe(false);
    expect(shallowEqualGroup(undefined, undefined)).toBe(true);
    expect(shallowEqualGroup(undefined, {})).toBe(false);
  });
});
