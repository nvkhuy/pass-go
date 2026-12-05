import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { buildingSlotPositions } from './boardCoords';
import { useGameStore } from '../store/gameStore';

const MAX_HOUSES = 32;
const MAX_HOTELS = 12;

/**
 * Stylized low-poly cottage geometry (walls + pitched gable roof) in one merged BufferGeometry
 * so all 32 houses render in 1 single InstancedMesh draw call.
 */
function createCottageGeometry(): THREE.BufferGeometry {
  const hw = 0.5;
  const hh = 0.35;
  const hd = 0.48;
  const peak = 0.72;

  const verts: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[]) => {
    verts.push(...a, ...b, ...c);
  };
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };

  // Walls (base y=0 to y=hh*2)
  const y0 = 0;
  const y1 = hh * 2;
  pushQuad([-hw, y0, hd], [hw, y0, hd], [hw, y1, hd], [-hw, y1, hd]); // front
  pushQuad([hw, y0, -hd], [-hw, y0, -hd], [-hw, y1, -hd], [hw, y1, -hd]); // back
  pushQuad([hw, y0, hd], [hw, y0, -hd], [hw, y1, -hd], [hw, y1, hd]); // right
  pushQuad([-hw, y0, -hd], [-hw, y0, hd], [-hw, y1, hd], [-hw, y1, -hd]); // left

  // Pitched roof slopes + gable ends
  const rOut = 0.58;
  pushQuad([-rOut, y1, hd + 0.04], [0, y1 + peak * 0.65, hd + 0.04], [0, y1 + peak * 0.65, -hd - 0.04], [-rOut, y1, -hd - 0.04]);
  pushQuad([0, y1 + peak * 0.65, hd + 0.04], [rOut, y1, hd + 0.04], [rOut, y1, -hd - 0.04], [0, y1 + peak * 0.65, -hd - 0.04]);
  pushTri([-hw, y1, hd], [hw, y1, hd], [0, y1 + peak * 0.65, hd]);
  pushTri([hw, y1, -hd], [-hw, y1, -hd], [0, y1 + peak * 0.65, -hd]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Stylized low-poly grand hotel geometry (stepped bayfront tower + penthouse crown)
 * in one merged BufferGeometry (1 single InstancedMesh draw call for all 12 hotels).
 */
function createHotelGeometry(): THREE.BufferGeometry {
  const verts: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[]) => {
    verts.push(...a, ...b, ...c);
  };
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

  pushBox(1.0, 0.72, 0.7, 0);
  pushBox(0.76, 0.28, 0.54, 0.72);
  pushBox(0.42, 0.16, 0.36, 1.0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

export function Buildings3D() {
  const publicState = useGameStore((s) => s.publicState);
  const houseMeshRef = useRef<THREE.InstancedMesh>(null);
  const hotelMeshRef = useRef<THREE.InstancedMesh>(null);

  const cottageGeo = useMemo(() => createCottageGeometry(), []);
  const hotelGeo = useMemo(() => createHotelGeometry(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tileScaleRef = useRef<Float32Array>(new Float32Array(40));
  const prevCountsRef = useRef<Uint8Array>(new Uint8Array(40));

  useEffect(() => {
    return () => {
      cottageGeo.dispose();
      hotelGeo.dispose();
    };
  }, [cottageGeo, hotelGeo]);

  useFrame((_, delta) => {
    const houseMesh = houseMeshRef.current;
    const hotelMesh = hotelMeshRef.current;
    if (!houseMesh || !hotelMesh) return;

    const tiles = publicState?.tiles ?? [];
    let houseIdx = 0;
    let hotelIdx = 0;

    for (let i = 0; i < 40; i++) {
      const b = tiles[i]?.buildings ?? 0;
      const prev = prevCountsRef.current[i];
      if (b > prev) {
        tileScaleRef.current[i] = 0.12;
      }
      prevCountsRef.current[i] = b;

      const curScale = tileScaleRef.current[i];
      const targetScale = b > 0 ? 1 : 0;
      const nextScale = THREE.MathUtils.lerp(curScale, targetScale, Math.min(1, delta * 9));
      tileScaleRef.current[i] = nextScale;

      if (b >= 1 && b <= 4) {
        const slots = buildingSlotPositions(i, b);
        for (const slot of slots) {
          if (houseIdx >= MAX_HOUSES) break;
          dummy.position.set(slot.x, slot.y, slot.z);
          dummy.rotation.set(0, slot.rotationY, 0);
          dummy.scale.set(0.24 * nextScale, 0.28 * nextScale, 0.24 * nextScale);
          dummy.updateMatrix();
          houseMesh.setMatrixAt(houseIdx++, dummy.matrix);
        }
      } else if (b === 5 && hotelIdx < MAX_HOTELS) {
        const [slot] = buildingSlotPositions(i, 1);
        dummy.position.set(slot.x, slot.y, slot.z);
        dummy.rotation.set(0, slot.rotationY, 0);
        dummy.scale.set(0.46 * nextScale, 0.52 * nextScale, 0.42 * nextScale);
        dummy.updateMatrix();
        hotelMesh.setMatrixAt(hotelIdx++, dummy.matrix);
      }
    }

    dummy.position.set(0, -10, 0);
    dummy.scale.set(0.001, 0.001, 0.001);
    dummy.updateMatrix();
    for (let h = houseIdx; h < MAX_HOUSES; h++) {
      houseMesh.setMatrixAt(h, dummy.matrix);
    }
    for (let t = hotelIdx; t < MAX_HOTELS; t++) {
      hotelMesh.setMatrixAt(t, dummy.matrix);
    }

    houseMesh.instanceMatrix.needsUpdate = true;
    hotelMesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh
        ref={houseMeshRef}
        args={[cottageGeo, undefined, MAX_HOUSES]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#10b981" roughness={0.42} metalness={0.08} />
      </instancedMesh>

      <instancedMesh
        ref={hotelMeshRef}
        args={[hotelGeo, undefined, MAX_HOTELS]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#dc2626" roughness={0.34} metalness={0.18} />
      </instancedMesh>
    </group>
  );
}
