/**
 * A place open in the World's one left panel: a town's building, or any other page of the host, over the still-visible world. The
 * page is the host's own: the panel gives it a slot and the host keeps it there, so a panel opened in front of it drops nothing.
 */
import type { ReactNode } from 'react';

export interface WorldPlaceView {
    /** What is open. A new one is brought in front of whatever the panel shows, and given the keyboard. */
    key: string;
    /** The host's id of its building (`WorldTownPlace.id`): lit on the ground, and named in the breadcrumb. Absent ⇒ it has none. */
    place?: string | undefined;
    title: string;
    /** A design-system icon name. */
    icon?: string | undefined;
    /** Where it belongs, in a few words under the title. */
    note?: ReactNode;
    /** What the host adds beside the title. */
    actions?: ReactNode;
    /** Gets the element the host keeps its page in, and null once that is gone. Keep it between renders. */
    pageSlot: (element: HTMLDivElement | null) => void;
    /** Takes the whole width of the World, or stands beside it again. Absent ⇒ there is no room to choose. */
    full?: { on: boolean; toggle(): void } | undefined;
    onClose(): void;
}
