/** The ONE string comparator every pure model and the pick tie-break use, so ordering agrees byte for byte. */

export const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
