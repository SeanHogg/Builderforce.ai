/**
 * Object mode's ONE contract: what is open in the object panel (`ObjectPanel`) and the host's actions on it. The panel only
 * calls these; the host authorizes and runs them. Both hosts fill the same model: the editor hands its body in as a node,
 * the web Canvas as a host slot (`bodySlot`) its kept-alive page is laid over, so a running preview never reloads.
 */
import type { ReactNode } from 'react';

export const DEVICES = ['desktop', 'tablet', 'phone'] as const;
export type Device = (typeof DEVICES)[number];

/** The object's readings (Preview · Code · Data): the header's one small switch. The host owns which one is lit. */
export interface ObjectReadings {
    /** Tab panels use tab semantics and name their own tab list. Other readings toggle a view. */
    tabListLabel?: string;
    /** `icon`: a design-system icon name. Without one the reading always shows its label. */
    tabs: readonly { id: string; label: string; icon?: string }[];
    active?: string;
    onChange: (id: string) => void;
}

export interface ObjectViewModel {
    title: string;
    /** Renames the object (the host writes and authorizes it). Absent ⇒ the title is read-only. */
    onRename?: (title: string) => void;
    /** What it is (Website, App, Game, Document): the tag beside the title. */
    kind?: string;
    url?: string;
    updated?: string;
    running: boolean;
    /** Coming up: the run control waits and the address says Starting. */
    starting?: boolean;
    /** Whether it runs at all. Absent ⇒ it runs when the host can play or stop it; one that does not is Saved, with no veil. */
    runnable?: boolean;
    /** The element picked under Select to edit (`h1`), shown before the chip's hint. */
    selection?: string;
    /** Opens the picked element's file in the ONE Editor. Absent ⇒ the chip's button is disabled. */
    onOpenInEditor?: () => void;
    /** The page, as a node the panel renders. Ignored when the host fills `bodySlot` instead. */
    body?: ReactNode;
    /** Include the embedded stage's live review in this object's body. */
    graphReview?: boolean;
    /**
     * The page's frame as a host slot: the panel renders an empty frame and hands it here (null when it goes), and the host lays
     * its own kept-alive element over it. The element is never re-parented, so an <iframe> in it does not reload when the panel
     * opens, closes, resizes or goes full screen. A host-filled page draws its own run state, so the panel draws no veil over it.
     */
    bodySlot?: (frame: HTMLElement | null) => void;
    /** The readings switch in the header. Absent ⇒ none. */
    readings?: ObjectReadings;
    /** The host's own address row (its address, device size, Select to edit…). Absent ⇒ the panel's address bar. */
    toolbar?: ReactNode;
    /**
     * Not a page: a host surface that carries its own controls (Insights, Ideas, a document…). The panel draws its header (title,
     * Full screen, the X) and the body filling the rest, and no address row, device switch or foot — the design's object kinds
     * without `addr`, `devices` or `foot` (M:3390-3420). Its `toolbar` and `status`, when given, are a slim bar under the header.
     * Absent ⇒ a page.
     */
    chromeless?: boolean;
    /**
     * The class that carries the host's own CSS variables. Full screen is drawn on <body>, outside the host's tree, so without it
     * the host's body and controls lose their colours there. Absent ⇒ none.
     */
    themeClass?: string;
    /** The host's run status (its runner phase, a failure, a block), drawn at the end of the address row. Absent ⇒ none. */
    status?: ReactNode;
    /** The host's foot items (Problems (n), Terminal, Files…), before the note. Drawn beside the panel's own foot tabs. */
    foot?: ReactNode;
    problems?: ReactNode;
    problemCount?: number;
    terminal?: ReactNode;
    onRun?: () => void;
    onStop?: () => void;
    onPublish?: () => void;
    /** The host's publish flow is open now (Publish reads pressed). */
    publishActive?: boolean;
    onSelectToEdit?: (on: boolean) => void;
    /** Goes inside the object. Absent ⇒ it has no inside. */
    onEnter?: () => void;
    onClose: () => void;
}
