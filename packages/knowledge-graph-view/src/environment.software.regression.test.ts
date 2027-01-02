// @vitest-environment jsdom
/** regression: with no graphics card behind it a World that stood still went on drawing, with shadows, and kept the page busy. */
import { afterEach, expect, it, vi } from 'vitest';
import { drawsInSoftware, hasWebGL, prefersReducedMotion } from './environment';
import { STAGE_GL, readWorldDevice, stageCanvas, worldQuality } from './stage/world/worldQuality';
import { sceneryLevel } from './stage/world/terrain/sceneryLayout';

const UNMASKED = 0x9246;
/** A page whose 3D is drawn by `name`. */
function drawnBy(name: string) {
    const context = {
        getExtension: (asked: string) => (asked === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: UNMASKED } : null),
        getParameter: (of: number) => (of === UNMASKED ? name : 'WebKit WebGL'),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    expect(hasWebGL()).toBe(true);
}
afterEach(() => { vi.restoreAllMocks(); });

it.each([
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
    'llvmpipe (LLVM 15.0.7, 256 bits)',
    'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
])('regression: drawn by %s, the World takes its weak-device path and stands still', (name) => {
    drawnBy(name);
    expect(drawsInSoftware()).toBe(true);
    expect(prefersReducedMotion()).toBe(true);
    const device = { ...readWorldDevice(false), cores: 16, memoryGb: 16 };
    expect(worldQuality(device).shadows).toBe(false);
    expect(sceneryLevel(device)).toBe('off');
    expect(stageCanvas(device)).toEqual({ gl: { ...STAGE_GL, antialias: false }, dpr: 1 });
});

it.each(['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Apple GPU', 'Mali-G78'])('regression: drawn by %s, nothing changes', (name) => {
    drawnBy(name);
    expect(drawsInSoftware()).toBe(false);
    expect(prefersReducedMotion()).toBe(false);
    const device = { ...readWorldDevice(false), cores: 16, memoryGb: 16 };
    expect(worldQuality(device)).toEqual({ shadows: true, shadowMapSize: 2048 });
    expect(stageCanvas(device)).toEqual({ gl: STAGE_GL });
});
