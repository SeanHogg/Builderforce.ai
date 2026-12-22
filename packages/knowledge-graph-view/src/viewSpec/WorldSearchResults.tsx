/**
 * The header search's hits (mockup `runSearch`, M:3276-3288): the places whose title matches, then the files the graph
 * search found (each named, its path under it). A place opens it and clears the search; a file lights its room through
 * the graph's focus path and closes the list, keeping the words in the field, as the mockup's pick does. Typing again
 * reopens it.
 */
import { useState } from 'react';
import type { SearchFileRow } from './searchFiles';

export interface WorldSearchResultsProps {
    /** The trimmed, lower-cased query; empty ⇒ nothing is listed. */
    needle: string;
    places: readonly { id: string; title: string }[];
    files: readonly SearchFileRow[] | undefined;
    onPickPlace(id: string): void;
    onPickFile: ((ref: string) => void) | undefined;
}

export function WorldSearchResults({ needle, places, files, onPickPlace, onPickFile }: WorldSearchResultsProps) {
    // The query a file pick closed the list on: the list stays shut until the words change.
    const [shut, setShut] = useState<string | null>(null);
    if (!needle || needle === shut) return null;
    const hitPlaces = places.filter(row => row.title.toLocaleLowerCase().includes(needle));
    const hitFiles = onPickFile ? files ?? [] : [];
    return (
        <span className="aw-search-results">
            {hitPlaces.map(row => <button key={row.id} type="button" onClick={() => onPickPlace(row.id)}>{row.title}</button>)}
            {hitFiles.map(row => (
                <button key={row.ref} type="button" className="aw-search-file" data-testid="agent-world-search-file" title={row.hint}
                    onClick={() => { setShut(needle); onPickFile?.(row.ref); }}>
                    {row.label}<small>{row.hint}</small>
                </button>
            ))}
        </span>
    );
}
