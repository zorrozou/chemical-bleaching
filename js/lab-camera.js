import { Box3, MathUtils, Vector3 } from 'three';

const DEFAULT_AZIMUTH = 0.10;
const DEFAULT_TILT = 0.13;
const UP = new Vector3(0, 1, 0);

export function cameraShots(reaction) {
  if (reaction.visual?.shots?.length) return reaction.visual.shots;

  const end = reaction.steps.length;
  const step = reaction.guide?.step;
  if (!reaction.steps[step]?.flows?.length) return [{ at: 0 }, { at: end }];

  return [
    { at: 0, zoom: 0.90 },
    { at: step - 0.15, zoom: 1.04 },
    { at: step + 0.20, flow: [step, 0, 0], tilt: 0.20 },
    { at: step + 0.78, flow: [step, 0, 'bead'], azimuth: -0.15, tilt: 0.23 },
    { at: end, zoom: 0.92 },
  ];
}

function directionOf(azimuth, tilt) {
  const flat = Math.cos(tilt);
  return new Vector3(flat * Math.sin(azimuth), Math.sin(tilt), flat * Math.cos(azimuth));
}

function fitDistance(box, target, direction, verticalScale, horizontalScale) {
  const right = new Vector3().crossVectors(UP, direction).normalize();
  const up = new Vector3().crossVectors(direction, right);
  const corner = new Vector3();
  let distance = 0;

  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        corner.set(x, y, z).sub(target);
        const offset = Math.max(Math.abs(corner.dot(right)) / horizontalScale, Math.abs(corner.dot(up)) / verticalScale);
        distance = Math.max(distance, offset + corner.dot(direction));
      }
    }
  }
  return distance;
}

function shotPose(shot, options) {
  const { box, camera, atomPoint, flowPoint } = options;
  const azimuth = shot.azimuth ?? DEFAULT_AZIMUTH;
  const tilt = shot.tilt ?? DEFAULT_TILT;
  const direction = directionOf(azimuth, tilt);
  const verticalScale = Math.tan(MathUtils.degToRad(camera.fov * 0.5));
  const horizontalScale = verticalScale * camera.aspect;
  const wideTarget = box.getCenter(new Vector3());
  const wideDistance = fitDistance(box, wideTarget, direction, verticalScale, horizontalScale) * 1.10;
  const focus = new Box3();
  for (const id of shot.atoms ?? []) {
    const point = atomPoint(id);
    if (point) focus.expandByPoint(point);
  }
  if (shot.flow) {
    const point = flowPoint(...shot.flow);
    if (point) focus.expandByPoint(point);
  }

  const zoom = MathUtils.clamp(shot.zoom ?? 1, 0.65, 1.24);
  if (focus.isEmpty()) return { target: wideTarget, azimuth, tilt, distance: wideDistance / zoom };

  const target = focus.getCenter(new Vector3());
  focus.expandByScalar(0.53);
  const distance = fitDistance(focus, target, direction, verticalScale, horizontalScale) * 1.12;
  return {
    target,
    azimuth,
    tilt,
    distance: MathUtils.clamp(distance / zoom, wideDistance * 0.39, wideDistance * 1.10),
  };
}

export function cameraPose(shots, time, options) {
  const right = shots.findIndex(shot => shot.at > time);
  if (right === 0 || right === -1) {
    const sample = shotPose(shots[right === 0 ? 0 : shots.length - 1], options);
    return { target: sample.target, offset: directionOf(sample.azimuth, sample.tilt).multiplyScalar(sample.distance) };
  }

  const before = shots[right - 1];
  const after = shots[right];
  const fraction = MathUtils.smootherstep(time, before.at, after.at);
  const a = shotPose(before, options);
  const b = shotPose(after, options);
  const azimuth = MathUtils.lerp(a.azimuth, b.azimuth, fraction);
  const tilt = MathUtils.lerp(a.tilt, b.tilt, fraction);
  const distance = MathUtils.lerp(a.distance, b.distance, fraction);
  return {
    target: a.target.lerp(b.target, fraction),
    offset: directionOf(azimuth, tilt).multiplyScalar(distance),
  };
}
