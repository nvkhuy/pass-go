import * as THREE from 'three';

/**
 * Standard right-handed Western die face normals in local die space:
 *   +Y = 1, -Y = 6
 *   +Z = 2, -Z = 5
 *   +X = 3, -X = 4
 * (Opposite faces always sum to 7.)
 */
export const DIE_FACE_NORMALS: Record<number, THREE.Vector3> = {
  1: new THREE.Vector3(0, 1, 0),
  2: new THREE.Vector3(0, 0, 1),
  3: new THREE.Vector3(1, 0, 0),
  4: new THREE.Vector3(-1, 0, 0),
  5: new THREE.Vector3(0, 0, -1),
  6: new THREE.Vector3(0, -1, 0),
};

const WORLD_UP = new THREE.Vector3(0, 1, 0);

/**
 * Returns a unit Quaternion that rotates a die from identity so that `face` (1..=6)
 * points strictly along world +Y (up), with an optional yaw around world +Y.
 */
export function quaternionForFaceUp(face: number, yawRadians = 0): THREE.Quaternion {
  const clamped = Math.max(1, Math.min(6, Math.round(face)));
  const localNormal = DIE_FACE_NORMALS[clamped];
  const align = new THREE.Quaternion();

  if (localNormal.y > 0.999) {
    align.identity();
  } else if (localNormal.y < -0.999) {
    // 180-degree flip around X axis so -Y (6) points to +Y
    align.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  } else {
    align.setFromUnitVectors(localNormal, WORLD_UP);
  }

  if (yawRadians !== 0) {
    const yaw = new THREE.Quaternion().setFromAxisAngle(WORLD_UP, yawRadians);
    align.premultiply(yaw);
  }

  return align.normalize();
}

/**
 * Given a die quaternion, determines which face (1..=6) is currently pointing most upwards.
 */
export function topFaceForQuaternion(q: THREE.Quaternion): number {
  let bestFace = 1;
  let bestDot = -Infinity;
  const tmp = new THREE.Vector3();

  for (let face = 1; face <= 6; face++) {
    tmp.copy(DIE_FACE_NORMALS[face]).applyQuaternion(q);
    if (tmp.y > bestDot) {
      bestDot = tmp.y;
      bestFace = face;
    }
  }
  return bestFace;
}
