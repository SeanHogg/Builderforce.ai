/**
 * The World's editing port: how a host lets a person arrange its objects on the ground (select, move, resize, connect, draw,
 * add, lock, hide, duplicate, delete). The World draws and points; the HOST owns every rule and every write, so its undo,
 * offline store and collaboration keep working. Absent ⇒ the World only shows and opens its places.
 *
 * Ground points and sizes are DESIGN units (`GroundRect` is centre and size); `boardGround.ts` is the one mapping a board host
 * turns its stored pixels through. Objects are named by their place id (`AgentWorldRow.id`).
 */

/** A rectangle on the ground: its centre and its size, design units. */
export interface GroundRect { x: number; z: number; width: number; depth: number }

/** One pen mark of an ink drawing: its points relative to the drawing's centre, design units. */
export interface GroundStroke {
    points: readonly { x: number; z: number }[];
    /** A resolved CSS colour. */
    colour: string;
    /** Design units. */
    width: number;
    opacity: number;
    /** A text mark: these words, their first letter's foot at the first point. `height` is the letters' size, design units. Absent ⇒ a line. */
    text?: { words: string; height: number };
}

/** Where a place row stands because a person put it there, and how it may be changed. Absent ⇒ the layer's own slot. */
export interface WorldObjectPlacement extends GroundRect {
    /** What it is (a `CreationObjectKind`): the model and the colour it is drawn in. Absent or unknown ⇒ a plain one. */
    kind?: string;
    /** It can be selected, copied and unlocked, but not moved, resized or deleted. */
    locked?: boolean;
    /** It is hidden, and on show only because hidden objects are being shown: drawn faint, and its Hide chip says Show. */
    hidden?: boolean;
    /** It can be resized, down to this size. */
    resizable?: { width: number; depth: number; /** From every edge and corner. Absent ⇒ from the near right corner only. */ allSides?: boolean };
    /** It is put away as a chip: its resize grip first opens it (`WorldEditing.expand`), and then it can be resized. */
    collapsed?: boolean;
    /** What an open question about this object says, shown on it until it is answered. Opening the object shows the question. */
    waiting?: string;
    /** The named ways out of a step that decides: one connect handle each. Absent ⇒ one unnamed handle. */
    outlets?: readonly { id: string; name: string }[];
    /** Landmark `ink`: its marks. */
    ink?: readonly GroundStroke[];
    /** The name people gave the System it is in, when this object carries it (`systemNameOf`). */
    systemName?: string;
}

/** A connection, drawn as a labelled path on the ground. */
export interface WorldObjectEdge {
    id: string;
    from: string;
    to: string;
    label: string;
    /** On the critical path: drawn heavier. */
    strong?: boolean;
    /** Not what is being read now: drawn receding. */
    faint?: boolean;
    /** Absent ⇒ one unbroken line. */
    dash?: 'dashed' | 'dotted';
    /** Absent ⇒ one filled head at the far end. */
    ends?: 'open' | 'both' | 'none';
    /** Runs the shortest way, without the bow that keeps there and back apart. */
    straight?: boolean;
}

/** Somebody else at work on the ground: where they point, and what they have selected. */
export interface WorldPerson {
    id: string;
    name: string;
    /** A resolved CSS colour, the same wherever this person is shown. */
    colour: string;
    at: { x: number; z: number } | null;
    selected: readonly string[];
}

/** The others at work, told outside React's render of the World: a pointer moves many times a second. */
export interface WorldPeople {
    read(): readonly WorldPerson[];
    subscribe(fn: () => void): () => void;
}

/** A spot where a card of the host's stands on the ground without being an object: the host draws into the slot. */
export interface WorldSign {
    x: number;
    z: number;
    /** Design units. Too small on the screen to read ⇒ it is not shown. */
    width: number;
    /** Told the element the card is drawn in, and null when it goes. Keep it stable. */
    slot(el: HTMLElement | null): void;
}

/** What the object bar offers on a selected object, beside its kind's own chips. */
export const OBJECT_ACTIONS = ['lock', 'hide', 'duplicate', 'copy', 'delete'] as const;
export type ObjectAction = (typeof OBJECT_ACTIONS)[number];

/** An object waiting for the spot it is put on: an outline of its size follows the pointer until the ground is clicked. */
export interface WorldPlacing {
    name: string;
    width: number;
    depth: number;
    at(x: number, z: number): void;
    cancel(): void;
}

/** Connect in hand: the next picks are the two objects to connect. */
export interface WorldConnecting {
    /** The first object. Null ⇒ it is still to be chosen. */
    from: string | null;
    /** Something was picked. What cannot be an end of this connection leaves the tool as it was. */
    pick(id: string): void;
    cancel(): void;
}

/** The pen in hand: a press and drag over the ground draws. */
export interface WorldPen {
    colour: string;
    /** Design units. */
    width: number;
    opacity: number;
    /** A finished mark's ground points, in the order they were drawn. */
    stroke(points: readonly { x: number; z: number }[]): void;
}

/** The World's camera over the ground, for a host that frames, zooms or reads points. Flights honour reduced motion. */
export interface WorldCamera {
    /** The ground point under a screen point (client px); null off the stage or over the sky. */
    groundAt(clientX: number, clientY: number): { x: number; z: number } | null;
    /** Flies so the rectangle fits. `width` and `depth` also bound how near it comes; `y` is the height looked at (absent ⇒ the ground). */
    focus(rect: GroundRect & { y?: number }): void;
    /** Flies to look over an area as a person enters it: from its front, leaning, from as far out as it needs. Absent ⇒ `focus` does. */
    enter?(rect: GroundRect): void;
    /** The person came to this session in the World, from all of it or from another one: it is entered, not reopened as it was left. */
    readonly arriving?: boolean;
    /** What is in view: the centre and the ground width across the middle of the stage. */
    view(): { x: number; z: number; width: number };
    /** Flies to a centre and a ground width. */
    look(view: { x: number; z: number; width: number }): void;
    zoom(factor: number): void;
    /** From straight above, where a drawing and a layout read true. */
    fromAbove(): void;
}

export interface WorldEditing {
    /** False ⇒ selecting and copying only. */
    editable: boolean;
    selected: readonly string[];
    /** `only` replaces the selection, `toggle` adds or removes, `add` adds. */
    select(ids: readonly string[], how: 'only' | 'toggle' | 'add'): void;
    edges: readonly WorldObjectEdge[];
    /** Puts objects down at new centres: one step of the host's undo. What they carry comes along by the host's own rule. */
    move(moves: readonly { id: string; x: number; z: number }[]): void;
    /** What moves along with these objects (a frame's members, a card's annotations), for the drag's preview. */
    carried(ids: readonly string[]): readonly string[];
    /** `x` and `z` are the new centre, given when a far or left side moved; absent ⇒ the far left corner stays where it is. */
    resize(id: string, size: { width: number; depth: number; x?: number; z?: number }): void;
    /** Opens an object that is put away (`WorldObjectPlacement.collapsed`): what its resize grip does first. */
    expand?(id: string): void;
    /** Keeps the name of a System on this object of it (`systemNameOf`), and answers false when it was refused. Absent ⇒ this person cannot rename one. */
    nameSystem?(carrier: string, name: string): boolean;
    /** False ⇒ nothing can be connected now, so no object has a connect grip. Absent ⇒ it can. */
    connectable?: boolean;
    canConnect(from: string, to: string): boolean;
    connect(from: string, to: string, outlet?: string): void;
    /** Absent or null ⇒ the host's Connect is not in hand. Keep it between renders. */
    connecting?: WorldConnecting | null;
    /** What the object bar offers on this object; an absent action has no chip. */
    actions(id: string): Partial<Record<ObjectAction, () => void>>;
    /** What a plain drag over the ground does: turn the camera, or draw the selecting box. */
    gesture: 'pan' | 'select';
    placing: WorldPlacing | null;
    pen: WorldPen | null;
    /** Told the camera while the ground is on show, and null when it is not (inside a building, no WebGL, unmounted). */
    onCamera(camera: WorldCamera | null): void;
    /** Told when a move of the camera has come to rest, so the host can keep where the person left it. */
    onView?(): void;
    /** Objects ringed because they are what is being read now, selected or not. */
    marked?: readonly string[];
    people?: WorldPeople;
    sign?: WorldSign | null;
}
