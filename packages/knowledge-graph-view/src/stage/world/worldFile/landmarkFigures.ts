/**
 * Every landmark as data, for a 3D file: the solids its builder merges and the parts it draws beside them, each at rest. The same
 * lists and measures the builders draw from (`../landmarks`); a landmark without an entry here fails to compile. Design units. Pure.
 */

import { ARM_BANDS, GATE_ARM_RAISED, SOLIDS as gate } from '../landmarks/CityGate';
import { LAMPS, LAMP_GLOW, SOLIDS as billboard } from '../landmarks/Billboard';
import { RING, RING_FLAT, SIGNAL, SOLIDS as tower, TOWER } from '../landmarks/BroadcastTower';
import { SOLIDS as data, TANK } from '../landmarks/DataTank';
import { LIGHTS, SOLIDS as environments, STAGES } from '../landmarks/EnvironmentStages';
import { FILE_CABINET_SIZES, SHEETS, SOLIDS as files } from '../landmarks/FileCabinet';
import type { FigurePart } from '../landmarks/figurePart';
import { PORTAL, SOLIDS as game } from '../landmarks/GamePortal';
import { SOLIDS as gateway } from '../landmarks/Gateway';
import { GLOBE, GLOBE_AT } from '../landmarks/GlobePlinth';
import { BRAIN, KNOWLEDGE_IDLE, ORB, orbAt } from '../landmarks/Knowledge';
import type { LandmarkPart } from '../landmarks/landmarkKit';
import type { LandmarkKind, LandmarkRoad, Triple } from '../landmarks/landmarkSites';
import { SOLIDS as launch } from '../landmarks/LaunchPad';
import { DRONE, DRONE_IDLE } from '../landmarks/ModelPlinth';
import { SOLIDS as ops } from '../landmarks/OpsYard';
import { DISC_TURN, OUTLINE_DISC, OUTLINE_GLOW, SOLIDS as outline } from '../landmarks/OutlineMap';
import { PLINTHS } from '../landmarks/parts';
import { SOLIDS as scene } from '../landmarks/ScenePlinth';
import { SOLIDS as depot } from '../landmarks/ServerDepot';
import { SOLIDS as office } from '../landmarks/SiteOffice';
import { SOLIDS as sources, SOURCES_GLOW } from '../landmarks/SourcesMast';
import { DOME, SOLIDS as testlab } from '../landmarks/TestLab';
import { BOARD, SOLIDS as easel } from '../landmarks/WhiteboardEasel';
import { SOLIDS as workshop } from '../landmarks/Workshop';
import { boxShape } from '../worldShapes';

export interface LandmarkFigure {
    readonly solids: readonly LandmarkPart[];
    readonly parts?: readonly FigurePart[];
}

const disc = OUTLINE_DISC.radius;
const orbs = (odd: number): Triple[] => Array.from({ length: KNOWLEDGE_IDLE.orbCount }, (_, i) => i).filter((i) => i % 2 === odd).map((i) => orbAt(0, i));

/** The barrier's hinge, and a point of its raised arm. */
const HINGE: Triple = [-2.6, 1.1, 0.5];
const onArm = (along: number): Triple => [HINGE[0] + Math.cos(GATE_ARM_RAISED) * along, HINGE[1] + Math.sin(GATE_ARM_RAISED) * along, HINGE[2]];

export const LANDMARK_FIGURES: Readonly<Record<LandmarkKind, LandmarkFigure>> = {
    gate: { solids: gate, parts: [
        { shape: ['box', 5.2, 0.2, 0.2], tone: 'red', at: [onArm(2.6)], rotation: [0, 0, GATE_ARM_RAISED] },
        { shape: ['box', 0.4, 0.21, 0.21], tone: 'white', at: ARM_BANDS.map(([x]) => onArm(x)), rotation: [0, 0, GATE_ARM_RAISED] },
    ] },
    office: { solids: office },
    sources: { solids: sources, parts: [{ shape: ['sphere', 0.2, 12, 8], tone: 'green', at: [[0, 5.2, 0]], glow: SOURCES_GLOW.dim }] },
    depot: { solids: depot },
    testlab: { solids: testlab, parts: DOME },
    gateway: { solids: gateway },
    workshop: { solids: workshop },
    data: { solids: data, parts: TANK },
    knowledge: { solids: PLINTHS.teal, parts: [
        { shape: BRAIN, tone: 'blue', at: [[0, KNOWLEDGE_IDLE.brainY, 0]], glow: 0.45, roughness: 0.35 },
        { shape: ORB, tone: 'violet', at: orbs(0), glow: 0.15 }, { shape: ORB, tone: 'teal', at: orbs(1), glow: 0.15 },
    ] },
    ops: { solids: ops },
    launch: { solids: launch },
    model: { solids: PLINTHS.yellow, parts: DRONE.map((part): FigurePart => ({ ...part, at: part.at.map(([x, y, z]): Triple => [x, y + DRONE_IDLE.droneY, z]) })) },
    game: { solids: game, parts: PORTAL },
    scene: { solids: [...PLINTHS.teal, ...scene] },
    world3d: { solids: PLINTHS.green, parts: [{ shape: GLOBE, tone: 'green', at: [GLOBE_AT] }] },
    files: { solids: files, parts: [{ shape: boxShape(FILE_CABINET_SIZES.sheet), tone: 'white', at: SHEETS }] },
    outline: { solids: outline, parts: [{ shape: ['cyl', disc, disc, OUTLINE_DISC.depth, 24], tone: 'blue', at: [OUTLINE_DISC.at], rotation: DISC_TURN, glow: OUTLINE_GLOW.idle }] },
    environments: { solids: environments, parts: STAGES.map(({ light }, i): FigurePart => ({ shape: ['box', 0.55, 0.1, 0.05], tone: light, at: [LIGHTS[i]!], glow: 0.7 })) },
    miro: { solids: easel, parts: [{ shape: ['box', BOARD.faceWidth, BOARD.faceHeight, 0.04], tone: 'white', at: [[0, BOARD.y, BOARD.faceZ]] }] },
    social: { solids: tower, parts: [
        { shape: ['sphere', TOWER.beaconRadius, 16, 12], tone: 'violet', at: [[0, TOWER.beaconY, 0]], glow: 0.45 },
        { shape: RING, tone: 'teal', at: SIGNAL.restY.map((y): Triple => [0, y, 0]), rotation: RING_FLAT, glow: 0.5 },
    ] },
    ads: { solids: billboard, parts: [{ shape: LAMPS.shape, tone: 'yellow', at: LAMPS.at, glow: LAMP_GLOW.idle }] },
};

/** The gate's road back to the plaza, in the gate's own turn. */
export const roadPart = ({ length }: LandmarkRoad): FigurePart => ({ shape: ['box', 2, 0.05, length], tone: 'road', at: [[0, 0.03, -length / 2]] });
