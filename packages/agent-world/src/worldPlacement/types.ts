export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];
export type DesignToken = `--${string}`;
export type WorldThemeName = "dark" | "light";

export interface WorldRoomInput {
  id: string;
  label: string;
}

export interface WorldLayerInput {
  id: string;
  label: string;
  rooms: readonly WorldRoomInput[];
}

export interface WorldBuildingInput {
  /** A height overlay scales each storey equally, preserving layer and room identities. */
  heightScale?: number;
  id: string;
  label: string;
  layers: readonly WorldLayerInput[];
}

export interface WorldDistrictInput {
  id: string;
  label: string;
  x: number;
  z: number;
  buildings: readonly WorldBuildingInput[];
}

export interface WorldModel {
  districts: readonly WorldDistrictInput[];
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
}

export interface WorldStoreyPlacement {
  id: string;
  buildingId: string;
  layerId: string;
  label: string;
  index: number;
  body: WorldBox;
  seam: WorldBox;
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
  labelAt: Vec3;
  rooms: readonly ExplodedRoomPlacement[];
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
}
