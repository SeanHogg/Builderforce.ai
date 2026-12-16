import { Color, SRGBColorSpace, type Vector3 } from 'three';

/**
 * Writes resolved CSS colours into a shader's tone uniform as sRGB triples, in `order` (a ShaderMaterial does no
 * colour-space conversion, so the shader paints them as-is). An unresolved tone paints mid grey. The mark palette
 * (`writeShaderPalette`) and the floor plates' World tones (`planes/RoomLayer`) both write through this.
 */
export function writeShaderTones<T extends string>(order: readonly T[], colors: Readonly<Partial<Record<T, string>>>, into: Vector3[]): void {
    const c = new Color(), rgb = { r: 0, g: 0, b: 0 };
    order.forEach((tone, i) => {
        c.setStyle(colors[tone] ?? '#808080');
        c.getRGB(rgb, SRGBColorSpace);
        into[i]?.set(rgb.r, rgb.g, rgb.b);
    });
}
