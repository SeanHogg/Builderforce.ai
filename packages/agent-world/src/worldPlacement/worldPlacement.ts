import { fitWorldCamera, worldCameraAtDistance } from "./camera.js";
import { WORLD_CAMERA, WORLD_CAMERA_MODE } from "./constants.js";
import { layoutWorldGeometry } from "./layout.js";
import { worldPalette, worldViewport } from "./theme.js";
import type { WorldModel, WorldPlacement, WorldPlacementOptions, WorldViewportInput } from "./types.js";

const DEFAULT_VIEWPORT: WorldViewportInput = { width: 1600, height: 900 };

export function worldPlacement(model: WorldModel, options: WorldPlacementOptions = {}): WorldPlacement {
  const viewportInput = options.viewport ?? DEFAULT_VIEWPORT;
  const viewport = worldViewport(viewportInput);
  const camera = worldCameraAtDistance(options.distance ?? WORLD_CAMERA.initialDistance, {
    viewport: viewportInput,
    theta: options.theta,
    tilt: options.tilt,
  });
  const geometry = layoutWorldGeometry(model, camera.heightFactor);
  const theme = options.theme ?? "dark";
  return {
    mode: WORLD_CAMERA_MODE,
    theme,
    viewport,
    palette: worldPalette(theme),
    ...geometry,
    camera,
    fitCamera: fitWorldCamera(viewportInput),
  };
}
