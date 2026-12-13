/**
 * Tell every listener `value`. A listener that throws is reported through `onError` and never stops the others (a closed
 * panel's post must not starve the panels after it); the set is walked from a copy, so a listener may unsubscribe itself.
 */
export function notifyAll<T>(listeners: Iterable<(value: T) => void>, value: T, onError: (error: unknown) => void): void {
  for (const listener of [...listeners]) {
    try {
      listener(value);
    } catch (error) {
      onError(error);
    }
  }
}
