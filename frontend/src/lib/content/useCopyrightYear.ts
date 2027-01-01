import { useSyncExternalStore } from 'react';
import { BRAND } from './brand';

/** A page can be built in one year and read in the next, so until it is live it says the year its content is from. */
const BUILT_YEAR = new Date(BRAND.dateModified).getUTCFullYear();
const subscribe = () => () => undefined;

/** The year of every copyright line: this year, from the person's own clock. */
export function useCopyrightYear(): number {
  return useSyncExternalStore(subscribe, () => new Date().getFullYear(), () => BUILT_YEAR);
}
