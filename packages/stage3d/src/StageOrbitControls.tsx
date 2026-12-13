import { OrbitControls } from '@react-three/drei';

/** The rig's orbit input, in its own module so the rig can load drei lazily (`StageCameraRig`). */
export default OrbitControls;
