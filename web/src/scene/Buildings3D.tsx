import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { buildingSlotPositions } from './boardCoords';
import { useGameStore } from '../store/gameStore';

const MAX_HOUSES = 32;
const MAX_HOTELS = 12;

function createRoofGeometry(): THREE.BufferGeometry {
  const rOut = 0.58;
  const hd = 0.52;
  const y1 = 0.68;
  const peak = y1 + 0.46;

  const verts: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[]) => verts.push(...a, ...b, ...c);
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };

  pushQuad([-rOut, y1, hd], [0, peak, hd], [0, peak, -hd], [-rOut, y1, -hd]);
  pushQuad([0, peak, hd], [rOut, y1, hd], [rOut, y1, -hd], [0, peak, -hd]);
  pushTri([-rOut, y1, hd], [rOut, y1, hd], [0, peak, hd]);
  pushTri([rOut, y1, -hd], [-rOut, y1, -hd], [0, peak, -hd]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

function createHotelBodyGeometry(): THREE.BufferGeometry {
  const verts: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[]) => verts.push(...a, ...b, ...c);
  const pushBox = (w: number, h: number, d: number, yBase: number) => {
    const hw = w / 2;
    const hd = d / 2;
    const y0 = yBase;
    const y1 = yBase + h;
    const q = (a: number[], b: number[], c: number[], dd: number[]) => {
      pushTri(a, b, c);
      pushTri(a, c, dd);
    };
    q([-hw, y0, hd], [hw, y0, hd], [hw, y1, hd], [-hw, y1, hd]);
    q([hw, y0, -hd], [-hw, y0, -hd], [-hw, y1, -hd], [hw, y1, -hd]);
    q([hw, y0, hd], [hw, y0, -hd], [hw, y1, -hd], [hw, y1, hd]);
    q([-hw, y0, -hd], [-hw, y0, hd], [-hw, y1, hd], [-hw, y1, -hd]);
    q([-hw, y1, hd], [hw, y1, hd], [hw, y1, -hd], [-hw, y1, -hd]);
  };

  pushBox(1.0, 0.72, 0.72, 0);
  pushBox(0.76, 0.34, 0.56, 0.72);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Disney elastic overshoot + squash-and-stretch curve for popping buildings out of the board.
 */
function elasticBuildingScale(age: number): { sxz: number; sy: number } {
  if (age >= 0.75) return { sxz: 1, sy: 1 };
  const t = Math.max(0, age);
  // Elastic vertical overshoot (shoots up to ~1.3x then settles cleanly to 1.0)
  const sy = Math.max(0.05, 1 - Math.exp(-7.5 * t) * Math.cos(15 * t));
  // Subtle volume-preserving counter-squash on XZ
  const sxz = Math.max(0.1, 1 + Math.exp(-8.5 * t) * Math.sin(15 * t) * 0.28);
  return { sxz, sy };
}

export function Buildings3D() {
  const publicState = useGameStore((s) => s.publicState);
  const activeAnim = useGameStore((s) => s.activeAnim);

  const houseWallRef = useRef<THREE.InstancedMesh>(null);
  const houseRoofRef = useRef<THREE.InstancedMesh>(null);
  const houseWindowRef = useRef<THREE.InstancedMesh>(null);
  const hotelBodyRef = useRef<THREE.InstancedMesh>(null);
  const hotelCrownRef = useRef<THREE.InstancedMesh>(null);

  const roofGeo = useMemo(() => createRoofGeometry(), []);
  const hotelBodyGeo = useMemo(() => createHotelBodyGeometry(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tileAgeRef = useRef<Float32Array>(new Float32Array(40).fill(1));
  const prevCountsRef = useRef<Uint8Array>(new Uint8Array(40));

  useEffect(() => {
    return () => {
      roofGeo.dispose();
      hotelBodyGeo.dispose();
    };
  }, [roofGeo, hotelBodyGeo]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(0.05, rawDelta);
    const hWall = houseWallRef.current;
    const hRoof = houseRoofRef.current;
    const hWin = houseWindowRef.current;
    const tBody = hotelBodyRef.current;
    const tCrown = hotelCrownRef.current;
    if (!hWall || !hRoof || !hWin || !tBody || !tCrown) return;

    const tiles = publicState?.tiles ?? [];
    const builtEv = activeAnim?.event.type === 'BUILDING_BUILT' ? activeAnim.event : null;
    let houseIdx = 0;
    let hotelIdx = 0;

    for (let i = 0; i < 40; i++) {
      // Immediately preview the newly constructed building while its celebration announcement plays!
      const b =
        builtEv && builtEv.tile === i
          ? Math.max(tiles[i]?.buildings ?? 0, builtEv.level)
          : (tiles[i]?.buildings ?? 0);

      const prev = prevCountsRef.current[i];
      if (b > prev) {
        tileAgeRef.current[i] = 0;
      }
      prevCountsRef.current[i] = b;

      tileAgeRef.current[i] = Math.min(1, tileAgeRef.current[i] + delta);
      const { sxz, sy } = b > 0 ? elasticBuildingScale(tileAgeRef.current[i]) : { sxz: 0, sy: 0 };

      if (b >= 1 && b <= 4) {
        const slots = buildingSlotPositions(i, b);
        for (const slot of slots) {
          if (houseIdx >= MAX_HOUSES) break;
          const sx = 0.24 * sxz;
          const sY = 0.28 * sy;
          const sz = 0.24 * sxz;
          const baseY = slot.y + 0.045;

          dummy.position.set(slot.x, baseY + 0.34 * sY, slot.z);
          dummy.rotation.set(0, slot.rotationY, 0);
          dummy.scale.set(sx, 0.68 * sY, sz);
          dummy.updateMatrix();
          hWall.setMatrixAt(houseIdx, dummy.matrix);

          dummy.position.set(slot.x, baseY, slot.z);
          dummy.rotation.set(0, slot.rotationY, 0);
          dummy.scale.set(sx, sY, sz);
          dummy.updateMatrix();
          hRoof.setMatrixAt(houseIdx, dummy.matrix);

          dummy.position.set(slot.x, baseY + 0.36 * sY, slot.z);
          dummy.rotation.set(0, slot.rotationY, 0);
          dummy.scale.set(1.04 * sx, 0.22 * sY, 0.56 * sz);
          dummy.updateMatrix();
          hWin.setMatrixAt(houseIdx, dummy.matrix);

          houseIdx++;
        }
      } else if (b === 5 && hotelIdx < MAX_HOTELS) {
        const [slot] = buildingSlotPositions(i, 1);
        const sx = 0.48 * sxz;
        const sY = 0.56 * sy;
        const sz = 0.42 * sxz;
        const baseY = slot.y + 0.045;

        dummy.position.set(slot.x, baseY, slot.z);
        dummy.rotation.set(0, slot.rotationY, 0);
        dummy.scale.set(sx, sY, sz);
        dummy.updateMatrix();
        tBody.setMatrixAt(hotelIdx, dummy.matrix);

        dummy.position.set(slot.x, baseY + 1.14 * sY, slot.z);
        dummy.rotation.set(0, slot.rotationY, 0);
        dummy.scale.set(0.56 * sx, 0.22 * sY, 0.44 * sz);
        dummy.updateMatrix();
        tCrown.setMatrixAt(hotelIdx, dummy.matrix);

        hotelIdx++;
      }
    }

    dummy.position.set(0, -10, 0);
    dummy.scale.set(0.001, 0.001, 0.001);
    dummy.updateMatrix();
    for (let h = houseIdx; h < MAX_HOUSES; h++) {
      hWall.setMatrixAt(h, dummy.matrix);
      hRoof.setMatrixAt(h, dummy.matrix);
      hWin.setMatrixAt(h, dummy.matrix);
    }
    for (let t = hotelIdx; t < MAX_HOTELS; t++) {
      tBody.setMatrixAt(t, dummy.matrix);
      tCrown.setMatrixAt(t, dummy.matrix);
    }

    hWall.instanceMatrix.needsUpdate = true;
    hRoof.instanceMatrix.needsUpdate = true;
    hWin.instanceMatrix.needsUpdate = true;
    tBody.instanceMatrix.needsUpdate = true;
    tCrown.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={houseWallRef} args={[undefined, undefined, MAX_HOUSES]} castShadow receiveShadow>
        <boxGeometry args={[0.96, 1, 0.92]} />
        <meshStandardMaterial color="#fff9eb" roughness={0.45} />
      </instancedMesh>
      <instancedMesh ref={houseRoofRef} args={[roofGeo, undefined, MAX_HOUSES]} castShadow receiveShadow>
        <meshStandardMaterial color="#16a34a" roughness={0.35} />
      </instancedMesh>
      <instancedMesh ref={houseWindowRef} args={[undefined, undefined, MAX_HOUSES]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#38bdf8" roughness={0.2} metalness={0.2} />
      </instancedMesh>

      <instancedMesh ref={hotelBodyRef} args={[hotelBodyGeo, undefined, MAX_HOTELS]} castShadow receiveShadow>
        <meshStandardMaterial color="#e63946" roughness={0.32} metalness={0.08} />
      </instancedMesh>
      <instancedMesh ref={hotelCrownRef} args={[undefined, undefined, MAX_HOTELS]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#fbbf24" roughness={0.24} metalness={0.45} />
      </instancedMesh>
    </group>
  );
}
