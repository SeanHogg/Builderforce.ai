import { Color, SRGBColorSpace, type Vector3 } from 'three';

/** An unresolved tone's sRGB channel: mid grey, a "no colour" marker rather than a theme colour. */
export const UNRESOLVED_GREY = 128 / 255;

/**
 * Writes resolved CSS colours into a shader's tone uniform as sRGB triples, in `order` (a ShaderMaterial does no
 * colour-space conversion, so the shader paints them as-is). An unresolved tone paints mid grey. The mark palette
 * (`writeShaderPalette`) and the floor plates' World tones (`planes/RoomLayer`) both write through this.
 */
export function writeShaderTones<T extends string>(order: readonly T[], colors: Readonly<Partial<Record<T, string>>>, into: Vector3[]): void {
    const c = new Color(), rgb = { r: 0, g: 0, b: 0 };
    order.forEach((tone, i) => {
        const resolved = colors[tone];
        if (resolved === undefined) { into[i]?.set(UNRESOLVED_GREY, UNRESOLVED_GREY, UNRESOLVED_GREY); return; }
        c.setStyle(resolved);
        c.getRGB(rgb, SRGBColorSpace);
        into[i]?.set(rgb.r, rgb.g, rgb.b);
    });
}
