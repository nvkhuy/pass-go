import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BOARD_THICKNESS } from './boardCoords';
import { quaternionForFaceUp } from './diceMath';
import { useGameStore } from '../store/gameStore';

const DIE_SIZE = 0.62;
const HALF = DIE_SIZE / 2;
const REST_Y = BOARD_THICKNESS / 2 + 0.02 + DIE_SIZE / 2;

/**
 * 2D pip offsets in [-1, 1] local face space for each die value 1..6.
 */
const PIP_LAYOUT: Record<number, Array<[number, number]>> = {
  1: [[0, 0]],
  2: [
    [-0.48, -0.48],
    [0.48, 0.48],
  ],
  3: [
    [-0.5, -0.5],
    [0, 0],
    [0.5, 0.5],
  ],
  4: [
    [-0.48, -0.48],
    [0.48, -0.48],
    [-0.48, 0.48],
    [0.48, 0.48],
  ],
  5: [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0, 0],
    [-0.5, 0.5],
    [0.5, 0.5],
  ],
  6: [
    [-0.46, -0.54],
    [0.46, -0.54],
    [-0.46, 0],
    [0.46, 0],
    [-0.46, 0.54],
    [0.46, 0.54],
  ],
};

/**
 * Face placement specs matching DIE_FACE_NORMALS in diceMath.ts identically:
 *   +Y = 1 (red pip), -Y = 6
 *   +Z = 2, -Z = 5
 *   +X = 3, -X = 4
 */
const FACE_SPECS: Array<{
  face: number;
  pos: (u: number, v: number) => [number, number, number];
  rot: [number, number, number];
}> = [
  { face: 1, pos: (u, v) => [u, HALF - 0.008, v], rot: [0, 0, 0] },
  { face: 6, pos: (u, v) => [u, -HALF + 0.008, v], rot: [Math.PI, 0, 0] },
  { face: 2, pos: (u, v) => [u, v, HALF - 0.008], rot: [Math.PI / 2, 0, 0] },
  { face: 5, pos: (u, v) => [u, v, -HALF + 0.008], rot: [-Math.PI / 2, 0, 0] },
  { face: 3, pos: (u, v) => [HALF - 0.008, v, u], rot: [0, 0, -Math.PI / 2] },
  { face: 4, pos: (u, v) => [-HALF + 0.008, v, u], rot: [0, 0, Math.PI / 2] },
];

function RoundedToyDie({
  bodyGeo,
  pipGeo,
  ivoryMat,
  darkPipMat,
  redPipMat,
}: {
  bodyGeo: THREE.BufferGeometry;
  pipGeo: THREE.BufferGeometry;
  ivoryMat: THREE.Material;
  darkPipMat: THREE.Material;
  redPipMat: THREE.Material;
}) {
  const spread = DIE_SIZE * 0.34;
  return (
    <group>
      <mesh geometry={bodyGeo} material={ivoryMat} castShadow receiveShadow />
      {FACE_SPECS.map((spec) =>
        PIP_LAYOUT[spec.face].map(([u, v], idx) => (
          <mesh
            key={`${spec.face}-${idx}`}
            geometry={pipGeo}
            material={spec.face === 1 ? redPipMat : darkPipMat}
            position={spec.pos(u * spread, v * spread)}
            rotation={spec.rot}
            scale={spec.face === 1 ? [1.28, 1, 1.28] : [1, 1, 1]}
          />
        )),
      )}
    </group>
  );
}

export function Dice3D() {
  const lastDiceRoll = useGameStore((s) => s.lastDiceRoll);
  const die1Ref = useRef<THREE.Group>(null);
  const die2Ref = useRef<THREE.Group>(null);

  const { bodyGeo, pipGeo, ivoryMat, darkPipMat, redPipMat } = useMemo(() => {
    const body = new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 4, 0.09);
    const pip = new THREE.CylinderGeometry(0.052, 0.052, 0.026, 14);
    const ivory = new THREE.MeshStandardMaterial({
      color: '#fffef9',
      roughness: 0.22,
      metalness: 0.05,
    });
    const darkPip = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.25,
      metalness: 0.1,
    });
    const redPip = new THREE.MeshStandardMaterial({
      color: '#e63946',
      roughness: 0.22,
      metalness: 0.08,
    });
    return { bodyGeo: body, pipGeo: pip, ivoryMat: ivory, darkPipMat: darkPip, redPipMat: redPip };
  }, []);

  useEffect(() => {
    return () => {
      bodyGeo.dispose();
      pipGeo.dispose();
      ivoryMat.dispose();
      darkPipMat.dispose();
      redPipMat.dispose();
    };
  }, [bodyGeo, pipGeo, ivoryMat, darkPipMat, redPipMat]);

  // Dice land cleanly on the sunlit green courtyard wing beside the PASS GO banner (never obscuring the logo!)
  const animRef = useRef({
    rollId: 0,
    elapsed: 1,
    duration: 0.76,
    startPos1: new THREE.Vector3(-1.8, REST_Y + 2.3, 2.5),
    endPos1: new THREE.Vector3(-2.85, REST_Y, 1.85),
    startPos2: new THREE.Vector3(-0.2, REST_Y + 2.5, 1.9),
    endPos2: new THREE.Vector3(-2.15, REST_Y, 2.65),
    targetQ1: quaternionForFaceUp(1, 0.35),
    targetQ2: quaternionForFaceUp(6, -0.45),
    spinAxis1: new THREE.Vector3(1, 0.7, 0.4).normalize(),
    spinAxis2: new THREE.Vector3(-0.6, 0.8, 1).normalize(),
  });

  useEffect(() => {
    if (!lastDiceRoll) return;
    const a = animRef.current;
    if (a.rollId === lastDiceRoll.rollId) return;
    a.rollId = lastDiceRoll.rollId;
    a.elapsed = 0;

    const seed = lastDiceRoll.rollId * 1.618;
    const yaw1 = (seed % 1.4) - 0.7;
    const yaw2 = ((seed * 2.3) % 1.4) - 0.7;

    a.targetQ1 = quaternionForFaceUp(lastDiceRoll.d1, yaw1);
    a.targetQ2 = quaternionForFaceUp(lastDiceRoll.d2, yaw2);
    a.endPos1.set(-2.8 + Math.sin(seed) * 0.2, REST_Y, 1.85 + Math.cos(seed) * 0.2);
    a.endPos2.set(-2.1 + Math.cos(seed) * 0.2, REST_Y, 2.65 - Math.sin(seed) * 0.2);
  }, [lastDiceRoll]);

  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  const spinQ = useMemo(() => new THREE.Quaternion(), []);

  useFrame((_, delta) => {
    const a = animRef.current;
    a.elapsed = Math.min(a.duration, a.elapsed + delta);
    const t = a.elapsed / a.duration;

    const bounce =
      t < 0.54
        ? Math.sin((t / 0.54) * Math.PI) * 1.85
        : t < 0.82
          ? Math.sin(((t - 0.54) / 0.28) * Math.PI) * 0.48
          : Math.sin(((t - 0.82) / 0.18) * Math.PI) * 0.12;

    const easeOut = 1 - Math.pow(1 - t, 3);
    const remainingSpin = Math.pow(1 - t, 2.2) * Math.PI * 5.2;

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
      <group ref={die1Ref} position={[-2.85, REST_Y, 1.85]}>
        <RoundedToyDie
          bodyGeo={bodyGeo}
          pipGeo={pipGeo}
          ivoryMat={ivoryMat}
          darkPipMat={darkPipMat}
          redPipMat={redPipMat}
        />
      </group>
      <group ref={die2Ref} position={[-2.15, REST_Y, 2.65]}>
        <RoundedToyDie
          bodyGeo={bodyGeo}
          pipGeo={pipGeo}
          ivoryMat={ivoryMat}
          darkPipMat={darkPipMat}
          redPipMat={redPipMat}
        />
      </group>
    </group>
  );
}
