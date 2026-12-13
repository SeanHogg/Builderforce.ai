import { createContext, useContext, useRef, type Context, type ReactNode } from 'react';

/*
 * GROUPED CONTEXTS — how the canvas publishes a large value (the board, the runtime, the session's state, the actions, the chat)
 * WITHOUT re-rendering every reader on every change.
 *
 * A grab-bag context that publishes ONE object re-renders every consumer whenever any of its 40–110 fields changes. A grouped
 * context is published as `{ group: { ...its fields } }`: each group has its own context and is kept the SAME object while none of its
 * own fields changed, so a reader of the selection is not touched by a menu opening. The producer names each field ONCE, inside its
 * group; a reader takes the NARROW hook for the group it uses — there is no merged read.
 */

/** A context that must have a provider above it: `[Provider, use]`, where `use` throws, naming the hook and the provider, outside one. */
export function createRequiredContext<T>(hook: string, provider: string) {
  const context = createContext<T | null>(null);
  function use(): T {
    const value = useContext(context);
    if (!value) throw new Error(`${hook} must be read inside ${provider}`);
    return value;
  }
  return [context.Provider, use] as const;
}

/** A context that MAY have no provider above it: `[Provider, use]`, where `use` is null outside one (a preview, an embed, a test). */
export function createOptionalContext<T>() {
  const context = createContext<T | null>(null);
  return [context.Provider, (): T | null => useContext(context)] as const;
}

/** "No provider above" — distinct from a group that is legitimately `undefined` in a partial test value. */
const NO_PROVIDER = Symbol('no-provider');

/** True when both are plain objects with the same keys and Object.is-equal values (non-objects compare with Object.is). */
export function shallowEqualGroup(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => Object.prototype.hasOwnProperty.call(right, key) && Object.is(left[key], right[key]));
}

/** A group slice: the group object itself, kept the same object while every key and value is unchanged (keys added or removed make a new one). */
function GroupSliceProvider({ context, group, children }: { context: Context<unknown>; group: unknown; children: ReactNode }) {
  const ref = useRef(group);
  if (!shallowEqualGroup(ref.current, group)) ref.current = group;
  return <context.Provider value={ref.current}>{children}</context.Provider>;
}

/**
 * Publishes a value whose top-level fields are already GROUPS (`editing`, `turns`, …): each group is a slice, kept the same object
 * while none of its own fields changed. `useGroup('turns')` reads one.
 */
export function createGroupContext<T extends object>() {
  return function create(hook: string, provider: string, groups: readonly (keyof T & string)[]) {
  const contexts: Record<string, Context<unknown>> = Object.fromEntries(groups.map((name) => [name, createContext<unknown>(NO_PROVIDER)]));

  function Provider({ value, children }: { value: T; children: ReactNode }) {
    const record = value as unknown as Record<string, unknown>;
    let tree = children;
    for (let index = groups.length - 1; index >= 0; index -= 1) {
      const name = groups[index]!;
      tree = <GroupSliceProvider key={name} context={contexts[name]!} group={record[name]}>{tree}</GroupSliceProvider>;
    }
    return <>{tree}</>;
  }

  function useGroup<K extends keyof T & string>(name: K): T[K] {
    const value = useContext(contexts[name]!);
    if (value === NO_PROVIDER) throw new Error(`${hook} must be read inside ${provider}`);
    return value as T[K];
  }

  return { Provider, useGroup };
  };
}
