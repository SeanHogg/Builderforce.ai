import type { Object3D } from 'three';

/** The text object the label layer drives (troika `Text`'s fields it uses). */
export interface LabelText {
    text: string;
    font: string | null;
    fontSize: number;
    anchorX: number | string;
    color: number | string | null;
    outlineWidth: number | string;
    outlineColor: number | string;
    fillOpacity: number;
    outlineOpacity: number;
    position: { set(x: number, y: number, z: number): unknown };
    dispose(): void;
}

/** What a label layer needs from a text renderer: the troika port draws in WebGL, a test's fake draws nothing. */
export interface TextPort {
    /** The ONE batched object to mount (null: nothing draws, e.g. a test). */
    object: Object3D | null;
    create(): LabelText;
    add(t: LabelText): void;
    remove(t: LabelText): void;
    dispose(): void;
}
