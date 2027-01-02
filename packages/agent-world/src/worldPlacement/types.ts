export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];
export type DesignToken = `--${string}`;
export type WorldThemeName = "dark" | "light";

/** Lines added and removed (the mockup's `+12 −3`). */
export interface WorldChanges {
  add: number;
  del: number;
}

export interface WorldRoomInput {
  id: string;
  label: string;
  /** The colour token of whoever changed this file last: its room cap takes it. Absent = the site colour. */
  editedBy?: DesignToken;
}

export interface WorldLayerInput {
  id: string;
  label: string;
  rooms: readonly WorldRoomInput[];
  /** The colour token of whoever changed this storey last: the storey glows in it (mockup `paintFloor`). */
  editedBy?: DesignToken;
  /** An agent is editing a file on this storey now: the glow pulses. */
  editing?: boolean;
  /** A review finding sits on this storey: it glows in the danger tone and pulses. */
  finding?: boolean;
}

export interface WorldBuildingInput {
  /** A height overlay scales each storey equally, preserving layer and room identities. */
  heightScale?: number;
  id: string;
  label: string;
  layers: readonly WorldLayerInput[];
  /** The colour token of whoever changed the building last: its roof cap takes it over the site colour. */
  editedBy?: DesignToken;
  /** Lines added and removed across the building; the caption shows them (`orders +12 −3`). */
  changes?: WorldChanges;
  /** Stale or not yet read (the site's blueprint and ghost states): every storey takes the blueprint tint. */
  blueprint?: boolean;
  /** The per-site colour index (`--stage-site-N`, from 0, wrapping). Absent = the district's index. */
  site?: number;
  /** Where a person put it: x, z. Absent = its own lot in the district, which stays kept for it. */
  at?: readonly [number, number];
}

export interface WorldDistrictInput {
  id: string;
  label: string;
  x: number;
  z: number;
  /** How many buildings stand side by side; absent = `districtColumns`. */
  columns?: number;
  buildings: readonly WorldBuildingInput[];
}

export interface WorldModel {
  districts: readonly WorldDistrictInput[];
  /** The size each district is drawn at, round its own middle, with what stands on it; absent = 1. */
  scale?: number;
}

export interface WorldViewportInput {
  width: number;
  height: number;
}

export interface WorldViewport extends WorldViewportInput {
  stageWidth: number;
  stageHeight: number;
  compact: boolean;
  controlSize: number;
}

export interface WorldBox {
  center: Vec3;
  size: Vec3;
  tone: DesignToken;
}

export interface WorldRoomSlot {
  id: string;
  label: string;
  buildingId: string;
  layerId: string;
  floor: number;
  position: Vec3;
  scale: number;
  /** Who changed the file last (its `WorldRoomInput.editedBy`); absent = never edited. */
  editedBy?: DesignToken;
}

/** A storey's tint: who changed it, a finding, or the blueprint state. `strength` mixes `tone` into the lit body. */
export interface StoreyTint {
  tone: DesignToken;
  strength: number;
  /** Pulses while it lasts (an edit in progress, a finding); reduced motion holds it still. */
  pulse: boolean;
}

/** A building's caption: its name and, when it has any, its change counts. */
export interface WorldCaption {
  label: string;
  add: number;
  del: number;
  /** `orders`, or `orders +12 −3` when it has changes. */
  text: string;
}

export interface WorldStoreyPlacement {
  id: string;
  buildingId: string;
  layerId: string;
  label: string;
  index: number;
  body: WorldBox;
  seam: WorldBox;
  /** The body's edge outline (mockup `EdgesGeometry`, `--stage-border`). */
  outline: DesignToken;
  tint?: StoreyTint;
  rooms: readonly WorldRoomSlot[];
}

export interface WorldBuildingPlacement {
  id: string;
  districtId: string;
  label: string;
  position: Vec3;
  footprint: number;
  direction: Vec2;
  door: Vec3;
  storeys: readonly WorldStoreyPlacement[];
  top: number;
  cap: WorldBox;
  caption: WorldCaption;
  labelAt: Vec3;
}

export interface WorldRoadPlacement {
  districtId: string;
  center: Vec3;
  length: number;
  width: number;
  height: number;
  yaw: number;
  tone: DesignToken;
}

export interface WorldDistrictPlacement {
  id: string;
  label: string;
  plate: WorldBox;
  road: WorldRoadPlacement;
  labelAt: Vec3;
  buildingIds: readonly string[];
}

export interface WorldBounds {
  min: Vec3;
  max: Vec3;
}

export interface WorldCamera {
  mode: "world";
  projection: "perspective";
  fov: number;
  target: Vec3;
  position: Vec3;
  distance: number;
  theta: number;
  phi: number;
  tilt: number;
  flatness: number;
  heightFactor: number;
  viewport: WorldViewport;
}

export interface WorldPlacement {
  mode: "world";
  theme: WorldThemeName;
  viewport: WorldViewport;
  palette: WorldPalette;
  districts: readonly WorldDistrictPlacement[];
  buildings: readonly WorldBuildingPlacement[];
  rooms: ReadonlyMap<string, WorldRoomSlot>;
  bounds: WorldBounds;
  camera: WorldCamera;
  fitCamera: WorldCamera;
}

export interface WorldPlacementOptions {
  viewport?: WorldViewportInput;
  theme?: WorldThemeName;
  distance?: number;
  theta?: number;
  tilt?: number;
}

export interface WorldColorTokens {
  background: DesignToken;
  ground: DesignToken;
  district: DesignToken;
  envelope: DesignToken;
  grid: DesignToken;
  border: DesignToken;
  road: DesignToken;
  plaza: DesignToken;
  roomFloor: DesignToken;
  wall: DesignToken;
  fog: DesignToken;
  text: DesignToken;
  muted: DesignToken;
  accent: DesignToken;
  success: DesignToken;
  warning: DesignToken;
  danger: DesignToken;
  glass: DesignToken;
  focus: DesignToken;
  shadow: DesignToken;
  control: DesignToken;
}

export interface WorldPalette {
  theme: WorldThemeName;
  colors: WorldColorTokens;
  hemisphereIntensity: number;
  sunIntensity: number;
}

export interface ExplodedRoomPlacement {
  id: string;
  label: string;
  floor: number;
  room: WorldBox;
  door: WorldBox;
  cap: WorldBox;
  /** 1, or the dim of a floor that is not the selected one (mockup .12). */
  opacity: number;
  labelAt: Vec3;
  agentAnchor: Vec3;
}

export interface ExplodedFloorPlacement {
  id: string;
  label: string;
  index: number;
  y: number;
  width: number;
  depth: number;
  plate: WorldBox;
  glass: WorldBox;
  /** 1, or the dim of a floor that is not the selected one (mockup .12). */
  opacity: number;
  labelAt: Vec3;
  rooms: readonly ExplodedRoomPlacement[];
}

export interface ExplodeOptions {
  /** The selected floor: every other floor dims. Absent or null = none selected, every floor at full opacity. */
  selectedFloor?: number | null;
  /** How far the floors have stacked apart: 0 = the building's own storeys, 1 = fully apart (the default). */
  spread?: number;
}

export interface ExplodedInteriorPlacement {
  buildingId: string;
  floors: readonly ExplodedFloorPlacement[];
  rooms: readonly ExplodedRoomPlacement[];
  cameraTarget: Vec3;
  cameraDistance: number;
}

export interface ElevatorOccupant {
  id: string;
  label: string;
  tone: DesignToken;
}

export interface ElevatorFloor {
  buildingId: string;
  layerId: string;
  floor: number;
  number: number;
  label: string;
  selected: boolean;
  occupants: readonly ElevatorOccupant[];
  /** The room ids (files) on this floor. */
  files: readonly string[];
  /** Lines added plus removed on this floor (the mockup's `±N`); 0 = none. */
  changes: number;
}

export interface ElevatorPlacement {
  buildingId: string;
  visible: boolean;
  left: number;
  top: number;
  width: number;
  floors: readonly ElevatorFloor[];
  exitAction: "world";
}

export interface ElevatorOptions {
  viewport: WorldViewportInput;
  selectedFloor?: number | null;
  occupants?: ReadonlyMap<string, readonly ElevatorOccupant[]>;
  /** Change counts by room id. */
  changes?: ReadonlyMap<string, WorldChanges>;
}
