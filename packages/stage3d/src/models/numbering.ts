/** A list in which each thing is kept once, numbered by first use: a document written and read again is then equal to itself. */
export interface Numbering<K, T> {
  /** The number of a thing, which is made when it is first asked for. */
  of: (key: K) => number;
  list: T[];
}

export function numbering<K, T>(make: (key: K) => T): Numbering<K, T> {
  const places = new Map<K, number>();
  const list: T[] = [];
  return {
    list,
    of: (key) => {
      const known = places.get(key);
      if (known !== undefined) return known;
      const at = list.length;
      places.set(key, at);
      list.push(make(key));
      return at;
    },
  };
}
