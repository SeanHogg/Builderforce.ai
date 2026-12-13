/**
 * The words a code surface shows itself. The package has no i18n of its own (and never imports next-intl or l10n): a host
 * passes the strings in its own catalogs, so the same surface reads in every locale the host ships.
 */
export interface CodeSurfaceLabels {
    /** Shown while Monaco loads. */
    loading: string;
    /** Shown when Monaco could not be loaded (a failed chunk). */
    loadFailed: string;
    /** The button that loads it again. */
    retry: string;
}
