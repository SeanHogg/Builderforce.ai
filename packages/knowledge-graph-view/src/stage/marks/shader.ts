/**
 * The ONE mark shader (PRD 43 B3, Marks). Vertex: the A/B placement pair mixed by `uT` (ping-ponged by `uFlip`, so a
 * camera switch writes only the stale set), scale 0 culled, the extruded walls raised by `extrude × uDepth` (the depth
 * control: 0 is the flat home view), and the cap quad padded in device pixels for the rings. Fragment: the cap is the
 * shape's exact polygon SDF (the `shapes.ts` outline as a uniform), anti-aliased with `fwidth` (no MSAA), drawing every
 * paint flag (`FLAG`, one float per slot) the way `StationMark` drew it in SVG, each band an offset of the OUTLINE:
 *
 * - body: the type colour; DOC draws it as a page (a pale fill inside a full-tone border);
 * - backing: the background ring under every mark; INTERCHANGE adds the text-tone backing outside it;
 * - coverage: the arc in `tone2` from 12 o'clock for `fill` of the way round; SHELL (measured zero coverage) dashes it;
 * - OUTLINE: the dashed violation ring;
 * - PULSE: the changed-tone ring breathing out and back over 2 s (`uTime`; static when `uMotion` is 0 — reduced motion);
 * - DIM blends every colour toward the background colour, never alpha.
 *
 * Under the world's fog (`scene.fog`, the world level only) walls and caps fade toward the fog colour by depth.
 *
 * Colours are tone indices into one palette uniform (sRGB, written as-is), read in the VERTEX stage only; the few fixed theme
 * colours the fragment needs are `vec3` uniforms resolved on the CPU (`fixedColours.ts`). A theme flip is one palette write.
 */

import { GLSL3, DoubleSide, LessEqualDepth, ShaderMaterial, Vector2, Vector3, type IUniform } from 'three';
import { SHAPE_EXTENT } from '../../shapes';
import { fixedColourUniforms, type FixedColourUniforms } from '../fixedColours';
import { FOG_FRAGMENT_GLSL, FOG_VERTEX_GLSL, LIGHT_GLSL, fogUniforms } from '../lighting';
import { PALETTE_SIZE, toneIndex } from '../tones';
import { STAGGER_MS, STAGGER_STEPS } from '@builderforce/stage3d/kit';
import { ASPECT_GLSL } from './aspect';
import { CAP_BAND, CAP_TOWARD_TOP, DRUM_LID, FORM_CODE, IFACE_ALPHA, type MarkForm } from './forms';
import { FLAG } from '../types';

/** Outline points the cap SDF accepts (the circle has 32). */
export const MAX_OUTLINE = 40;

/** CSS-px offsets of the cap's bands from the outline, at DPR 1 (the shader multiplies by `uDpr`); `StationMark`'s radii. */
export const CAP_PX = {
    backing: 4, interchange: 3, ringIn: 2.5, ringOut: 5.5, shell: 1.5, docBorder: 1.5,
    outline: 9, outlineWidth: 1.5, pulseFrom: 4, pulseReach: 9, pulseWidth: 2.5,
} as const;
/** The cap quad's padding past the unit outline: the farthest band (the pulse at full reach) plus AA. */
export const CAP_PAD_PX = CAP_PX.pulseFrom + CAP_PX.pulseReach + CAP_PX.pulseWidth;
/** One breath of the pulse ring, as `StationMark`'s `<animate dur="2s">`. */
export const PULSE_PERIOD_MS = 2000;

/** The flag bits as GLSL constants, generated from `FLAG` so the worker's paint and the shader cannot drift apart. */
export const FLAG_GLSL = Object.entries(FLAG).map(([name, bit]) => `const float F_${name} = ${bit.toFixed(1)};`).join('\n');

const f1 = (n: number): string => n.toFixed(2);

// Packed so a mark costs 4 instanced attribute slots beside InstancedMesh's own instanceMatrix (4): D3D11 ANGLE caps a
// program at 16 vertex attributes, and twelve separate ones did not link there (P1a, measured).
const VERTEX = /* glsl */ `
in float aPart;
in vec4 placeA;      // posA.xyz, scaleA
in vec4 placeB;      // posB.xyz, scaleB
in vec4 extrudeAB;   // extrudeA, extrudeB, entry order (shown marks counted across every batch: the stagger's index), footprint aspects A/B packed
in vec4 paint;       // tone, tone2, fill, flags
uniform float uForm; uniform float uHoverInst;
uniform float uT; uniform float uLin; uniform float uSpan; uniform float uDur; uniform float uFlip; uniform float uPxPerWorld; uniform float uDpr; uniform float uDepth; uniform vec2 uMinMarkPx; uniform vec2 uLiftDepth;
uniform vec3 uPalette[${PALETTE_SIZE}];
out vec2 vUv; out float vPart; out vec3 vColor; out vec3 vColor2; out float vFill; flat out float vFlags; out float vPx; out float vAsp;
out float vLight; out float vY; out float vHover; out float vFade;
${FLAG_GLSL}
${LIGHT_GLSL}
${FOG_VERTEX_GLSL}
${ASPECT_GLSL}
void main() {
    vec4 from = mix(placeA, placeB, uFlip), to = mix(placeB, placeA, uFlip);
    // Each mark runs its own cubic in-out, started STAGGER_MS after the one before it in the WHOLE placement (\`extrudeAB.z\`: shown
    // marks counted across every type batch, so the shapes enter one after another, never batch by batch); a mark leaving
    // shrinks and fades. \`staggerAt\` (tween.ts) is the same clock on the CPU (a mid-tween bake).
    float lt = clamp((uLin * uSpan - min(extrudeAB.z, ${STAGGER_STEPS.toFixed(1)}) * ${STAGGER_MS.toFixed(1)}) / max(uDur, 1.0), 0.0, 1.0);
    float tt = uLin >= 1.0 ? 1.0 : (lt < 0.5 ? 4.0 * lt * lt * lt : 1.0 - pow(-2.0 * lt + 2.0, 3.0) / 2.0);
    vFade = (from.w > 0.0 && to.w <= 0.0) ? 1.0 - tt : 1.0;
    float s = mix(from.w, to.w, tt);
    if (s <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    // Each placement SET carries its own drawn floor (markSize.ts drawnHalfPx; A in x, B in y), applied only where that
    // set shows the mark and blended with uT: a mark shrinking to hidden or growing from it never pops to the floor.
    float floorFrom = mix(uMinMarkPx.x, uMinMarkPx.y, uFlip) * step(1e-9, from.w), floorTo = mix(uMinMarkPx.y, uMinMarkPx.x, uFlip) * step(1e-9, to.w);
    s = max(s, mix(floorFrom, floorTo, tt) * 0.5 / max(uPxPerWorld, 1e-6));
    // A placement that lifts with the depth (\`Placement.liftWithDepth\`, per set like the floor: A in x, B in y) lowers its
    // heights with the extrude — a roof miniature stands on its parent's roof, which Flat collapses. Other placements' y
    // is a coordinate (the mind map's sink, a sequence's planes) and stays put.
    float liftFrom = mix(uLiftDepth.x, uLiftDepth.y, uFlip), liftTo = mix(uLiftDepth.y, uLiftDepth.x, uFlip);
    vec3 p = mix(from.xyz, to.xyz, tt);
    p.y = mix(from.y * mix(1.0, uDepth, liftFrom), to.y * mix(1.0, uDepth, liftTo), tt);
    float e = mix(mix(extrudeAB.x, extrudeAB.y, uFlip), mix(extrudeAB.y, extrudeAB.x, uFlip), tt) * uDepth;
    // The footprint's depth ÷ width (Placement.aspect), tweened like the extrude: a rectangle is the outline with z scaled.
    vec2 asp2 = aspectsOf(extrudeAB.w);
    float asp = mix(mix(asp2.x, asp2.y, uFlip), mix(asp2.y, asp2.x, uFlip), tt);
    float tone = paint.x, tone2 = paint.y, fillv = paint.z, flags = paint.w;
    float px = s * uPxPerWorld * uDpr;
    // The quad is padded in uv by the farthest ring: along the shorter side of a rectangle a uv step is fewer px.
    float padPx = max(px * min(1.0, asp), 0.001);
    vec3 local;
    vLight = stageLight(vec3(0.0, 1.0, 0.0)); vY = 1.0;
    if (aPart > 1.5) {
        // The contact shadow: the cap's quad on the ground under the mark, thrown away from the sun by its height, soft-edged.
        float extent = ${f1(SHAPE_EXTENT)} + max(0.9, (${f1(CAP_PAD_PX)} + 1.5) * uDpr / padPx);
        vUv = position.xz * extent;
        bool caged = mod(floor(flags / F_CAGE), 2.0) > 0.5;
        vec2 off = caged ? vec2(0.0) : -SUN.xz / SUN.y * e * 0.45;
        local = vec3(vUv.x * s + off.x, s * 0.01, vUv.y * s * asp + off.y);
    } else if (aPart > 0.5) {
        float extent = ${f1(SHAPE_EXTENT)} + (${f1(CAP_PAD_PX)} + 1.5) * uDpr / padPx;
        vUv = position.xz * extent;
        local = vec3(vUv.x * s, e + 0.01, vUv.y * s * asp);
    } else {
        vUv = position.xz;
        local = vec3(position.x * s, (position.y + 0.5) * e, position.z * s * asp);
        // A drum and a puck are round: their walls take the radial normal, so the light rolls round them smoothly.
        vec3 n = (uForm > 2.5 && uForm < 4.5) ? normalize(vec3(position.x, 0.0, position.z)) : normal;
        vLight = stageLight(n); vY = position.y + 0.5;
    }
    vHover = float(gl_InstanceID) == uHoverInst ? 1.0 : 0.0;
    // Dashes and the shadow's falloff are measured along the outline: on a rectangle take the geometric mean of its two scales.
    // The distance to the outline itself is exact (the fragment SDF is taken in the stretched space, see vAsp).
    vPart = aPart; vPx = px * sqrt(asp); vAsp = asp; vFill = fillv; vFlags = flags;
    vColor = uPalette[int(tone + 0.5)]; vColor2 = uPalette[int(tone2 + 0.5)];
    vec4 mv = modelViewMatrix * vec4(p + local, 1.0);
    gl_Position = projectionMatrix * mv;
    stageFogDepth(mv);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
${FLAG_GLSL}
uniform vec2 uOutline[${MAX_OUTLINE}];
uniform int uCount; uniform float uDashed; uniform vec3 uBg; uniform float uDpr;
uniform float uTime; uniform float uMotion;
// The theme colours the fragment reads are resolved on the CPU (fixedColours.ts): NO palette array and no uniform-indexed lookup here.
uniform vec3 uText; uniform vec3 uViolation; uniform vec3 uChanged; uniform vec3 uHover; uniform vec3 uEdge; uniform vec3 uNodeTop; uniform vec3 uStoreTop;
uniform float uForm;
${FOG_FRAGMENT_GLSL}
in float vFade;
in float vLight; in float vY; in float vHover;
in vec2 vUv; in float vPart; in vec3 vColor; in vec3 vColor2; in float vFill; flat in float vFlags; in float vPx; in float vAsp;
out vec4 fragColor;
const float PI = 3.14159265;
bool bit(float flags, float b) { return mod(floor(flags / b), 2.0) > 0.5; }
// A cap is the lighter top of its body, toward the theme's top tone (the design's --s-node-top / --s-store-top): a box and
// a drum a clear step, a prism a hint, a slab, a puck and an interface none (their edges, not a cap, are the lighter tone).
vec3 capOf(vec3 b) {
    bool drum = uForm > 2.5 && uForm < 3.5;
    float k = (uForm > 0.5 && uForm < 1.5) || drum ? ${CAP_TOWARD_TOP.toFixed(2)} : (uForm < 0.5 ? 0.15 : 0.0);
    return mix(b, drum ? uStoreTop : uNodeTop, k);
}
// 1 on a 1 px line along a wall's top and bottom edges (a slab's outline, an interface's dashed edges).
float wallEdge() {
    float fy = max(fwidth(vY), 1e-4);
    return 1.0 - smoothstep(0.5, 1.5, min(vY, 1.0 - vY) / fy);
}
// The hover tint: the lit accent as emissive, on top of the lighting.
vec3 shaded(vec3 base) { return mix(clamp(base * vLight, 0.0, 1.0), uHover, 0.4 * vHover); }
// Exact signed distance to the outline polygon with its y scaled by sc.y (a rectangle's depth ÷ width; negative inside).
float sdPolygon(vec2 p, vec2 sc) {
    float d = dot(p - uOutline[0] * sc, p - uOutline[0] * sc);
    float sgn = 1.0;
    for (int i = 0; i < ${MAX_OUTLINE}; i++) {
        if (i >= uCount) break;
        int j = i == 0 ? uCount - 1 : i - 1;
        vec2 vi = uOutline[i] * sc, vj = uOutline[j] * sc;
        vec2 e = vj - vi, w = p - vi;
        vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
        d = min(d, dot(b, b));
        bvec3 c = bvec3(p.y >= vi.y, p.y < vj.y, e.x * w.y > e.y * w.x);
        if (all(c) || all(not(c))) sgn = -sgn;
    }
    return sgn * sqrt(d);
}
// Coverage of a band of half-width h centred at distance c from the outline (device px).
float band(float d, float c, float h, float aa) { return 1.0 - smoothstep(h - aa, h + aa, abs(d - c)); }
// 1 on the "on" part of an (on, off) CSS-px dash pattern run round the mark at distance c from the outline.
float dashAt(float c, vec2 pattern) {
    float a = atan(vUv.x, -vUv.y) + PI;
    float s = a * (vPx + c) / uDpr;
    return step(mod(s, pattern.x + pattern.y), pattern.x);
}
void main() {
    bool dim = bit(vFlags, F_DIM);
    // The polygon SDF (a 40-iteration loop) is computed ONCE per fragment, here, for the shadow and the cap alike; a wall needs none.
    float d = vPart > 0.5 ? sdPolygon(vec2(vUv.x, vUv.y * vAsp), vec2(1.0, vAsp)) * (vPx / sqrt(vAsp)) : 0.0;     // device px from the outline
    if (vPart > 1.5) {
        float sd = d;
        float a = (1.0 - smoothstep(-0.15 * vPx, 0.5 * vPx, sd)) * (dim ? 0.12 : 0.32);
        vec4 o = vec4(0.0, 0.0, 0.0, a);
        if (bit(vFlags, F_CAGE)) {
            // The cage's foot: a dashed red ring on the floor round the mark (its top ring is the cap's).
            float aa2 = max(fwidth(sd), 0.0001) * 0.5;
            float ring = band(sd, ${f1(CAP_PX.outline)} * uDpr, ${f1(CAP_PX.outlineWidth / 2)} * uDpr, aa2) * dashAt(${f1(CAP_PX.outline)} * uDpr, vec2(2.0, 3.0));
            if (ring > a) o = vec4(uViolation, ring);
        }
        if (o.a <= 0.004) discard;
        fragColor = vec4(o.rgb, o.a * vFade);
        return;
    }
    if (vPart < 0.5) {
        // The wall is the body, lit (darker than the cap by the light's angle); a box's top band and a drum's lid are the lighter cap.
        bool boxBand = uForm > 0.5 && uForm < 1.5 && vY > ${(1 - CAP_BAND).toFixed(2)};
        bool drumLid = uForm > 2.5 && uForm < 3.5 && vY > ${(1 - DRUM_LID).toFixed(2)};
        vec3 wall = shaded(boxBand || drumLid ? capOf(vColor) : vColor);
        float wallA = (uForm > 4.5 ? ${IFACE_ALPHA.toFixed(2)} : 1.0);   // an interface is see-through
        if (uForm > 1.5 && uForm < 2.5) wall = mix(wall, shaded(uEdge), 0.85 * wallEdge());   // a slab: its edges outlined
        if (uForm > 4.5) {
            // An interface: dashed edges in the lighter tone along the top and bottom of its walls.
            float line = wallEdge() * dashAt(0.0, vec2(4.0, 3.0));
            wall = mix(wall, shaded(uNodeTop), line);
            wallA = max(wallA, line);
        }
        wallA *= (bit(vFlags, F_GHOST) ? 0.62 : 1.0) * vFade;   // a ghost is a neighbour
        fragColor = vec4(stageFog(dim ? mix(wall, uBg, 0.7) : wall), wallA);
        return;
    }
    float dpr = uDpr;
    float aa = max(fwidth(d), 0.0001) * 0.5;
    bool inter = bit(vFlags, F_INTERCHANGE), shellFlag = bit(vFlags, F_SHELL), outlined = bit(vFlags, F_OUTLINE) || bit(vFlags, F_CAGE), pulse = bit(vFlags, F_PULSE);
    bool ring = vFill > 0.0 || shellFlag;
    float back = ${f1(CAP_PX.backing)} * dpr;
    float outer = back;
    if (inter) outer = back + ${f1(CAP_PX.interchange)} * dpr;
    if (ring) outer = max(outer, ${f1(CAP_PX.ringOut)} * dpr);
    float pulseAt = 0.0, pulseA = 0.0;
    if (pulse) {
        float phase = uMotion > 0.5 ? 1.0 - abs(fract(uTime / ${f1(PULSE_PERIOD_MS)}) * 2.0 - 1.0) : 0.0;
        pulseAt = (${f1(CAP_PX.pulseFrom)} + ${f1(CAP_PX.pulseReach)} * phase) * dpr;
        pulseA = mix(1.0, 0.2, phase);
    }
    float edge = 1.0 - smoothstep(outer - aa, outer + aa, d);
    float outlineA = outlined ? band(d, ${f1(CAP_PX.outline)} * dpr, ${f1(CAP_PX.outlineWidth / 2)} * dpr, aa) * dashAt(${f1(CAP_PX.outline)} * dpr, vec2(2.0, 3.0)) : 0.0;
    float pulseBand = pulse ? band(d, pulseAt, ${f1(CAP_PX.pulseWidth / 2)} * dpr, aa) * pulseA : 0.0;
    float alpha = max(edge, max(outlineA, pulseBand));
    float dashed = 0.0;
    if (uForm > 4.5) {
        // An interface: a see-through box whose top edge is a DASHED outline.
        dashed = band(d, -1.0 * dpr, 1.0 * dpr, aa) * dashAt(0.0, vec2(4.0, 3.0));
        alpha = max(max(${IFACE_ALPHA.toFixed(2)} * edge, dashed), max(outlineA, pulseBand));
    }
    alpha *= (bit(vFlags, F_GHOST) ? 0.62 : 1.0) * vFade;
    if (alpha <= 0.002) discard;

    vec3 body = capOf(vColor);
    if (bit(vFlags, F_DOC)) {
        // A document reads as a page: a pale fill inside a full-tone border.
        body = mix(mix(vColor, uBg, 0.55), vColor, smoothstep(-${f1(CAP_PX.docBorder)} * dpr - aa, -${f1(CAP_PX.docBorder)} * dpr + aa, d));
    }
    if (uDashed > 0.5) {
        // A dashed outline on the backing: the outside of the folder (missing / external).
        float on = dashAt(0.0, vec2(3.0, 3.0));
        float b = band(d, -0.75 * dpr, ${f1(CAP_PX.shell)} * dpr, aa);
        body = mix(uBg, vColor, b * on);
    }
    if (uForm > 1.5 && uForm < 2.5) body = mix(body, uEdge, 0.85 * band(d, -1.0 * dpr, 1.0 * dpr, aa)); // a slab: its edges outlined
    if (uForm > 4.5) body = mix(body, uNodeTop, dashed);   // the dashed edges are the lighter tone, the fill the body's
    body = shaded(body);
    vec3 c = mix(body, uBg, smoothstep(-aa, aa, d));
    if (inter) c = mix(c, uText, smoothstep(back - aa, back + aa, d));
    if (ring) {
        float inBand = smoothstep(${f1(CAP_PX.ringIn)} * dpr - aa, ${f1(CAP_PX.ringIn)} * dpr + aa, d) * (1.0 - smoothstep(${f1(CAP_PX.ringOut)} * dpr - aa, ${f1(CAP_PX.ringOut)} * dpr + aa, d));
        float a = atan(vUv.x, -vUv.y) / (2.0 * PI);
        float f = a < 0.0 ? a + 1.0 : a;
        float on = vFill > 0.0 ? step(f, vFill) : dashAt(4.0 * dpr, vec2(3.0, 3.0));
        c = mix(c, vColor2, inBand * on);
    }
    c = mix(c, uViolation, outlineA * (1.0 - edge));
    c = mix(c, uChanged, pulseBand);
    fragColor = vec4(stageFog(dim ? mix(c, uBg, 0.7) : c), alpha);
}`;

/** Uniforms every mark material shares (one object each, so a write reaches every batch). */
export interface SharedMarkUniforms extends FixedColourUniforms {
    uT: IUniform<number>;
    /** The tween's LINEAR progress (0..1 over `uSpan`), the per-mark stagger clock; `uDur` is one mark's run, ms. */
    uLin: IUniform<number>;
    uSpan: IUniform<number>;
    uDur: IUniform<number>;
    uFlip: IUniform<number>;
    uPxPerWorld: IUniform<number>;
    uDpr: IUniform<number>;
    uPalette: IUniform<Vector3[]>;
    uBg: IUniform<Vector3>;
    /** The depth control, 0..1: multiplies every extrude (0 = the flat home view; Map's tilt raises the towers). */
    uDepth: IUniform<number>;
    /** Decorative-motion clock (ms), advanced at ≤ 30 fps only while a PULSE mark is visible. */
    uTime: IUniform<number>;
    /** 0 under reduced motion: the pulse ring stays still. */
    uMotion: IUniform<number>;
    /** An extruded mark's side walls: the `towerSide` token. */
    uWallTone: IUniform<number>;
    /** 1 where a placement set's heights lower with the depth (`Placement.liftWithDepth`; set A in x, B in y). */
    uLiftDepth: IUniform<Vector2>;
    /** The least drawn mark size, CSS px across, per placement set (`Placement.minMarkPx`; set A in x, B in y; 0 = world size). */
    uMinMarkPx: IUniform<Vector2>;
}

export function sharedMarkUniforms(): SharedMarkUniforms {
    return {
        uT: { value: 1 }, uLin: { value: 1 }, uSpan: { value: 1 }, uDur: { value: 1 }, uFlip: { value: 0 }, uPxPerWorld: { value: 1 }, uDpr: { value: 1 },
        uPalette: { value: Array.from({ length: PALETTE_SIZE }, () => new Vector3(0.5, 0.5, 0.5)) },
        uBg: { value: new Vector3(1, 1, 1) },
        uDepth: { value: 0 }, uTime: { value: 0 }, uMotion: { value: 1 }, uMinMarkPx: { value: new Vector2(0, 0) },
        uWallTone: { value: toneIndex('towerSide') }, uLiftDepth: { value: new Vector2(0, 0) },
        ...fixedColourUniforms(),
    };
}

/** One batch's material: the shared uniforms plus its shape's outline. */
export function markMaterial(shared: SharedMarkUniforms, outline: ReadonlyArray<readonly [number, number]>, dashed: boolean, form: MarkForm = 'prism'): ShaderMaterial {
    if (outline.length > MAX_OUTLINE) throw new Error(`stage: outline of ${outline.length} points exceeds ${MAX_OUTLINE}`);
    const points = Array.from({ length: MAX_OUTLINE }, (_, i) => new Vector2(outline[i]?.[0] ?? 0, outline[i]?.[1] ?? 0));
    return new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: { ...shared, uOutline: { value: points }, uCount: { value: outline.length }, uDashed: { value: dashed ? 1 : 0 }, uForm: { value: FORM_CODE[form] }, uHoverInst: { value: -1 }, ...fogUniforms() },
        transparent: true,
        // The world fog (lighting.ts): three defines USE_FOG and refreshes the fog uniforms only while the scene has fog.
        fog: true,
        depthWrite: true,
        side: DoubleSide,
        // The contact shadow lies on the plate's top face: equal depth must pass.
        depthFunc: LessEqualDepth,
    });
}
