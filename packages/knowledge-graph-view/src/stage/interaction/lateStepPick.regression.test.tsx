// @vitest-environment jsdom
/** regression: what a later step brought was not on the roster until some other frame, so on a still World it could not be pointed at or opened. */
import type { ReactElement } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, OrthographicCamera, Scene } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { bindRig, type Projector, type RigController } from '@builderforce/stage3d/kit';
import { StageBusContext, stageBus } from '../anchor/stageBus';
import { BuiltContext, GROUND_STEP, TOWN_STEP, type Built } from '../world/buildSteps';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../world/hq/siteContext';
import type { WorldLayerProps } from '../world/worldLayers';
import { handleTag } from './affordances';
import type { InteractionDomProps } from './InteractionDom';

const stage = vi.hoisted(() => ({ three: null as unknown, frame: null as null | ((state: unknown) => void), dom: null as unknown, beside: vi.fn() }));
vi.mock('@react-three/fiber', async (original) => ({
    ...(await original<Record<string, unknown>>()),
    useFrame: (run: (state: unknown) => void) => { stage.frame = run; },
    useThree: (pick?: (state: unknown) => unknown) => (pick ? pick(stage.three) : stage.three),
}));
vi.mock('./overlayRoot', () => ({ useOverlayRoot: (_host: unknown, content: ReactElement) => { stage.dom = content.props; return null; } }));
vi.mock('./frameBeside', () => ({ frameBeside: stage.beside }));
vi.mock('./HoverRim', async (original) => ({ ...(await original<Record<string, unknown>>()), HoverRim: () => null }));
vi.mock('./SelectionRing', () => ({ SelectionRing: () => null }));
vi.mock('./StageHalos', () => ({ StageHalos: () => null }));
vi.mock('./DesignGrips', async (original) => ({ ...(await original<Record<string, unknown>>()), DesignGizmo: () => null }));

const { InteractionLayer } = await import('./InteractionLayer');
afterEach(() => { cleanup(); document.body.replaceChildren(); });

it('regression: an object is on the roster, and the one opened from a link is framed, in the first frame its step is on show', () => {
    const host = document.createElement('div'), canvas = document.createElement('canvas'), scene = new Scene(), towns = new Group(), shop = new Group();
    host.append(canvas);
    document.body.append(host);
    shop.userData = handleTag({ key: 'town:shop', kind: 'door', name: 'Shop' });
    shop.add(new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial()));
    scene.add(towns.add(shop));
    stage.three = { scene, camera: new OrthographicCamera(), gl: { domElement: canvas }, invalidate: () => undefined };

    const bus = stageBus({}), invalidate = vi.fn();
    bus.invalidate = invalidate;
    bus.projector = { width: 800, height: 600, key: 'k', pxPerWorld: 1, project: () => false } as unknown as Projector;
    const unbind = bindRig(bus, { following: null } as unknown as RigController);
    const site = { places: [], openId: 'town:shop' } as unknown as WorkspaceSiteValue;
    const at = (built: Built) => <StageBusContext.Provider value={bus}><WorkspaceSiteContext.Provider value={site}><BuiltContext.Provider value={built}>
        <InteractionLayer {...{ colors: {}, world: null, crowd: null, reducedMotion: true } as unknown as WorldLayerProps} />
    </BuiltContext.Provider></WorkspaceSiteContext.Provider></StageBusContext.Provider>;
    // The clock stands still: no scan is due by itself.
    const frame = () => act(() => stage.frame!({ clock: { elapsedTime: 1 } }));
    const roster = () => (stage.dom as InteractionDomProps).roster.map(({ key }) => key);

    towns.visible = false;
    const { rerender } = render(at({ mounted: TOWN_STEP, shown: GROUND_STEP }));
    frame();
    expect(roster()).toEqual([]);

    towns.visible = true;
    invalidate.mockClear();
    frame();
    expect(roster()).toEqual([]);
    rerender(at({ mounted: TOWN_STEP, shown: TOWN_STEP }));
    expect(invalidate).toHaveBeenCalled();
    frame();
    // The roster is what the keyboard's badges are made of; `live` is what the pointer picks from.
    expect(roster()).toEqual(['town:shop']);
    expect((stage.dom as InteractionDomProps).live().map(({ key }) => key)).toEqual(['town:shop']);
    expect(stage.beside).toHaveBeenCalledTimes(1);
    unbind();
});
