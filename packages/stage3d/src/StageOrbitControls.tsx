import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3, type Camera, type PerspectiveCamera } from 'three';
import { bindGestures } from './kit/rig/gestures';
import { RigController } from './kit/rig/rig';
import { positionCamera } from './kit/rig/aim';
import type { StageOrbitOptions } from './StageCameraRig';

const DEGREES = 180 / Math.PI;
const HOME = { cx: 0, cz: 0, zoom: 1 };

type OrbitInputProps = Required<StageOrbitOptions> & { camera: Camera; reducedMotion?: boolean };

function setOrbitHome(rig: RigController, camera: Camera, focus: Vector3) {
  const { x, y, z } = camera.position;
  const dx = x - focus.x, dy = y - focus.y, dz = z - focus.z;
  const yaw = Math.atan2(dx, dz) * DEGREES;
  const pitch = Math.atan2(dy, Math.hypot(dx, dz)) * DEGREES;
  const distance = Math.max(1e-6, Math.hypot(dx, dy, dz));
  const fov = (camera as PerspectiveCamera).fov ?? 50;
  rig.setHome(HOME, {
    home: { position: [x, y, z], target: [focus.x, focus.y, focus.z], up: [0, 1, 0] },
    depth: { tilt: [-90, 90], orbit: true },
    view: { yaw, pitch, distance, fov },
  }, rig.width, rig.height, 0, 0);
}

/** Connect room and model cameras to the same orbit geometry and gestures used by the graph. */
export default function StageOrbitControls({
  camera, target: [tx, ty, tz], minDistance, maxDistance, minPolarAngle, maxPolarAngle, enabled, reducedMotion,
}: OrbitInputProps) {
  const canvas = useThree((state) => state.gl.domElement);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const rig = useMemo(() => new RigController(), []);

  const destination = useMemo(() => camera.clone(), [camera]);
  const focus = useMemo(() => new Vector3(), []);
  const destinationFocus = useMemo(() => new Vector3(), []);
  const moving = useRef(false);
  const radius = useRef(0);

  // Smooth around the target on its sphere, preserving the orbit radius even on fast turns.
  useFrame((_, dt) => {
    if (!enabled || !moving.current) return;
    const orbit = rig.currentOrbit;
    const fraction = reducedMotion ? 1 : 1 - Math.pow(0.9, dt * 60);
    focus.lerp(destinationFocus, fraction);
    radius.current += (orbit.distance - radius.current) * fraction;
    camera.quaternion.slerp(destination.quaternion, fraction);
    camera.position.set(0, 0, radius.current).applyQuaternion(camera.quaternion).add(focus);
    if (camera.position.distanceToSquared(destination.position) > 1e-12 ||
        camera.quaternion.angleTo(destination.quaternion) > 1e-6) {
      invalidate();
    } else {
      camera.position.copy(destination.position);
      camera.quaternion.copy(destination.quaternion);
      moving.current = false;
    }
  }, -1);

  useLayoutEffect(() => {
    if (moving.current) setOrbitHome(rig, camera, focus);
    rig.setOrbitLimits([minDistance, maxDistance], [90 - maxPolarAngle * DEGREES, 90 - minPolarAngle * DEGREES]);
    if (rig.orbiting) {
      // Clamp the parked pose too: a room can be resized while in walk or design mode.
      const pose = rig.pose();
      focus.fromArray(pose.target);
      radius.current = rig.currentOrbit.distance;
      positionCamera(camera, pose);
      moving.current = false;
      invalidate();
    }
  }, [rig, minDistance, maxDistance, minPolarAngle, maxPolarAngle, camera, focus, invalidate]);

  useLayoutEffect(() => {
    focus.set(tx, ty, tz);
    setOrbitHome(rig, camera, focus);
    radius.current = rig.currentOrbit.distance;
    positionCamera(camera, rig.pose());
    moving.current = false;
    invalidate();
  }, [camera, rig, tx, ty, tz, invalidate, focus]);

  useLayoutEffect(() => {
    if (!enabled) return;
    const unsubscribe = rig.subscribe(() => {
      const pose = rig.pose();
      destinationFocus.fromArray(pose.target);
      positionCamera(destination, pose);
      moving.current = true;
      invalidate();
    });
    return () => {
      unsubscribe();
      if (moving.current) {
        // A walk or furniture drag can interrupt a turn or pan between frames.
        // Keep both the visible pose and the next gesture's origin at that instant.
        setOrbitHome(rig, camera, focus);
        radius.current = rig.currentOrbit.distance;
        moving.current = false;
      }
    };
  }, [enabled, camera, rig, invalidate, focus, destination, destinationFocus]);

  useLayoutEffect(() => {
    rig.resize(HOME, size.width, size.height);
  }, [rig, size.width, size.height]);

  useLayoutEffect(() => {
    if (!enabled) return;
    const previousTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';
    const unbind = bindGestures(canvas, rig, () => 'fill', invalidate);
    return () => {
      unbind();
      canvas.style.touchAction = previousTouchAction;
    };
  }, [canvas, enabled, rig, invalidate]);

  return null;
}
