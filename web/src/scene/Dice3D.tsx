import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BOARD_THICKNESS } from './boardCoords';
import { quaternionForFaceUp } from './diceMath';
import { useGameStore } from '../store/gameStore';

/**
 * Generates crisp canvas textures for pip faces 1..=6.
 * BoxGeometry material order in Three.js:
 *   0: +X (face 3), 1: -X (face 4),
 *   2: +Y (face 1), 3: -Y (face 6),
 *   4: +Z (face 2), 5: -Z (face 5)
 * Matches DIE_FACE_NORMALS in diceMath.ts identically!
 */
const PIP_COORDS: Record<number, Array<[number, number]>> = {
  1: [[0.5, 0.5]],
  2: [
    [0.28, 0.28],
    [0.72, 0.72],
  ],
  3: [
    [0.26, 0.26],
    [0.5, 0.5],
    [0.74, 0.74],
  ],
  4: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  5: [
    [0.26, 0.26],
    [0.74, 0.26],
    [0.5, 0.5],
    [0.26, 0.74],
    [0.74, 0.74],
  ],
  6: [
    [0.28, 0.24],
    [0.72, 0.24],
    [0.28, 0.5],
    [0.72, 0.5],
    [0.28, 0.76],
    [0.72, 0.76],
  ],
};

function createFaceMaterial(face: number): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 120, 120);

  ctx.fillStyle = face === 1 ? '#dc2626' : '#0f172a';
  for (const [px, py] of PIP_COORDS[face]) {
    ctx.beginPath();
    ctx.arc(px * 128, py * 128, face === 1 ? 15 : 11.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.35,
    metalness: 0.05,
  });
}

const DIE_SIZE = 0.56;
const REST_Y = BOARD_THICKNESS / 2 + 0.04 + DIE_SIZE / 2;

export function Dice3D() {
  const lastDiceRoll = useGameStore((s) => s.lastDiceRoll);
  const die1Ref = useRef<THREE.Mesh>(null);
  const die2Ref = useRef<THREE.Mesh>(null);

  // Order matches BoxGeometry faces: +X=3, -X=4, +Y=1, -Y=6, +Z=2, -Z=5
  const materials = useMemo(
    () => [3, 4, 1, 6, 2, 5].map((face) => createFaceMaterial(face)),
    [],
  );

  useEffect(() => {
    return () => {
      materials.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
    };
  }, [materials]);

  // Animation state for rigged-physics throw inside the dice tray
  const animRef = useRef({
    rollId: 0,
    elapsed: 1,
    duration: 0.72,
    startPos1: new THREE.Vector3(-0.9, REST_Y + 1.8, 0.8),
    endPos1: new THREE.Vector3(-0.48, REST_Y, 0.12),
    startPos2: new THREE.Vector3(0.9, REST_Y + 1.9, -0.7),
    endPos2: new THREE.Vector3(0.48, REST_Y, -0.16),
    targetQ1: quaternionForFaceUp(1, 0.25),
    targetQ2: quaternionForFaceUp(6, -0.35),
    spinAxis1: new THREE.Vector3(1, 0.7, 0.4).normalize(),
    spinAxis2: new THREE.Vector3(-0.6, 0.8, 1).normalize(),
  });

  useEffect(() => {
    if (!lastDiceRoll) return;
    const a = animRef.current;
    if (a.rollId === lastDiceRoll.rollId) return;
    a.rollId = lastDiceRoll.rollId;
    a.elapsed = 0;

    // Deterministic throw variation from rollId
    const seed = lastDiceRoll.rollId * 1.618;
    const yaw1 = (seed % 1.4) - 0.7;
    const yaw2 = ((seed * 2.3) % 1.4) - 0.7;

    a.targetQ1 = quaternionForFaceUp(lastDiceRoll.d1, yaw1);
    a.targetQ2 = quaternionForFaceUp(lastDiceRoll.d2, yaw2);
    a.endPos1.set(-0.48 + Math.sin(seed) * 0.18, REST_Y, Math.cos(seed) * 0.28);
    a.endPos2.set(0.48 + Math.cos(seed) * 0.18, REST_Y, -Math.sin(seed) * 0.28);
  }, [lastDiceRoll]);

  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  const spinQ = useMemo(() => new THREE.Quaternion(), []);

  useFrame((_, delta) => {
    const a = animRef.current;
    a.elapsed = Math.min(a.duration, a.elapsed + delta);
    const t = a.elapsed / a.duration;

    // Damped physical bounce curve (two bounces inside the tray)
    const bounce =
      t < 0.55
        ? Math.sin((t / 0.55) * Math.PI) * 1.6
        : t < 0.82
          ? Math.sin(((t - 0.55) / 0.27) * Math.PI) * 0.42
          : Math.sin(((t - 0.82) / 0.18) * Math.PI) * 0.1;

    const easeOut = 1 - Math.pow(1 - t, 3);
    const remainingSpin = Math.pow(1 - t, 2.2) * Math.PI * 5.0;

    if (die1Ref.current) {
      die1Ref.current.position.lerpVectors(a.startPos1, a.endPos1, easeOut);
      die1Ref.current.position.y = REST_Y + bounce;
      spinQ.setFromAxisAngle(a.spinAxis1, remainingSpin);
      tmpQ.copy(a.targetQ1).premultiply(spinQ);
      die1Ref.current.quaternion.copy(t >= 0.99 ? a.targetQ1 : tmpQ);
    }

    if (die2Ref.current) {
      die2Ref.current.position.lerpVectors(a.startPos2, a.endPos2, easeOut);
      die2Ref.current.position.y = REST_Y + bounce * 0.92;
      spinQ.setFromAxisAngle(a.spinAxis2, -remainingSpin * 1.15);
      tmpQ.copy(a.targetQ2).premultiply(spinQ);
      die2Ref.current.quaternion.copy(t >= 0.99 ? a.targetQ2 : tmpQ);
    }
  });

  return (
    <group>
      <mesh
        ref={die1Ref}
        position={[-0.48, REST_Y, 0.12]}
        material={materials}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[DIE_SIZE, DIE_SIZE, DIE_SIZE]} />
      </mesh>
      <mesh
        ref={die2Ref}
        position={[0.48, REST_Y, -0.16]}
        material={materials}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[DIE_SIZE, DIE_SIZE, DIE_SIZE]} />
      </mesh>
    </group>
  );
}
