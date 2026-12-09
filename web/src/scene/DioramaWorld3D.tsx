import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BOARD_SIZE, BOARD_THICKNESS } from './boardCoords';

/**
 * Stylized turquoise-and-terracotta coastal pavilion.
 */
function CoastalPavilion({
  position,
  rotationY = 0,
  scale = 1,
}: {
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={scale}>
      <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.5, 0.4, 2.5]} />
        <meshStandardMaterial color="#e7d3b7" roughness={0.65} />
      </mesh>
      <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.35, 0.12, 2.35]} />
        <meshStandardMaterial color="#e09f3e" roughness={0.42} metalness={0.18} />
      </mesh>
      <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.1, 0.72, 2.1]} />
        <meshStandardMaterial color="#1ca7a0" roughness={0.48} />
      </mesh>
      <mesh position={[0, 1.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.28, 0.14, 2.28]} />
        <meshStandardMaterial color="#eab308" roughness={0.38} metalness={0.22} />
      </mesh>
      <mesh position={[0, 1.66, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.78, 1.02, 0.72, 4]} />
        <meshStandardMaterial color="#c86b58" roughness={0.55} />
      </mesh>
      <mesh position={[0, 2.08, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <boxGeometry args={[1.18, 0.18, 1.18]} />
        <meshStandardMaterial color="#2dd4bf" roughness={0.35} />
      </mesh>
      {[
        [-0.95, 1.38, -0.95],
        [0.95, 1.38, -0.95],
        [-0.95, 1.38, 0.95],
        [0.95, 1.38, 0.95],
      ].map(([x, y, z], idx) => (
        <mesh key={idx} position={[x, y, z]} castShadow>
          <boxGeometry args={[0.2, 0.2, 0.2]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.35} metalness={0.25} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Striped coastal harbor lighthouse overlooking Veridian Bay.
 */
function HarborLighthouse({ position }: { position: [number, number, number] }) {
  const beaconRef = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (beaconRef.current) {
      beaconRef.current.rotation.y = state.clock.elapsedTime * 1.4;
    }
  });

  return (
    <group position={position}>
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.0, 1.2, 0.7, 8]} />
        <meshStandardMaterial color="#e5ceb0" roughness={0.65} />
      </mesh>
      <mesh position={[0, 1.15, 0]} castShadow>
        <cylinderGeometry args={[0.78, 0.92, 0.9, 12]} />
        <meshStandardMaterial color="#fffaf0" roughness={0.45} />
      </mesh>
      <mesh position={[0, 1.95, 0]} castShadow>
        <cylinderGeometry args={[0.66, 0.78, 0.72, 12]} />
        <meshStandardMaterial color="#e63946" roughness={0.42} />
      </mesh>
      <mesh position={[0, 2.6, 0]} castShadow>
        <cylinderGeometry args={[0.56, 0.66, 0.6, 12]} />
        <meshStandardMaterial color="#fffaf0" roughness={0.45} />
      </mesh>
      <mesh position={[0, 2.96, 0]} castShadow>
        <cylinderGeometry args={[0.74, 0.68, 0.14, 12]} />
        <meshStandardMaterial color="#1ca7a0" roughness={0.4} />
      </mesh>
      <mesh ref={beaconRef} position={[0, 3.3, 0]}>
        <cylinderGeometry args={[0.42, 0.42, 0.52, 10]} />
        <meshStandardMaterial
          color="#fef08a"
          emissive="#fbbf24"
          emissiveIntensity={1.35}
          roughness={0.2}
        />
      </mesh>
      <mesh position={[0, 3.74, 0]} castShadow>
        <coneGeometry args={[0.56, 0.55, 10]} />
        <meshStandardMaterial color="#e63946" roughness={0.38} />
      </mesh>
    </group>
  );
}

/**
 * Stepped grand stone staircase descending from the board terrace.
 */
function GrandStaircase({
  position,
  rotationY = 0,
  steps = 7,
}: {
  position: [number, number, number];
  rotationY?: number;
  steps?: number;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[-1.35, -0.58, 1.15]} rotation={[0.42, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.36, 0.65, 3.05]} />
        <meshStandardMaterial color="#d49a6a" roughness={0.62} />
      </mesh>
      <mesh position={[1.35, -0.58, 1.15]} rotation={[0.42, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.36, 0.65, 3.05]} />
        <meshStandardMaterial color="#d49a6a" roughness={0.62} />
      </mesh>
      {Array.from({ length: steps }).map((_, i) => (
        <mesh
          key={i}
          position={[0, -0.14 - i * 0.18, 0.22 + i * 0.36]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[2.4, 0.22, 0.44]} />
          <meshStandardMaterial color={i % 2 === 0 ? '#f0dec4' : '#e6cfb0'} roughness={0.65} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Cheerful miniature Veridian Bay villa with terracotta/teal roof & sunny walls.
 */
function CoastalVilla({
  position,
  rotationY = 0,
  wallColor = '#fde8cd',
  roofColor = '#e76f51',
}: {
  position: [number, number, number];
  rotationY?: number;
  wallColor?: string;
  roofColor?: string;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.65, 1.1, 1.4]} />
        <meshStandardMaterial color={wallColor} roughness={0.55} />
      </mesh>
      <mesh position={[0, 1.38, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[1.38, 0.72, 4]} />
        <meshStandardMaterial color={roofColor} roughness={0.48} />
      </mesh>
      <mesh position={[0, 0.32, 0.71]}>
        <boxGeometry args={[0.34, 0.56, 0.04]} />
        <meshStandardMaterial color="#7c3f12" roughness={0.6} />
      </mesh>
      <mesh position={[-0.48, 0.68, 0.71]}>
        <boxGeometry args={[0.26, 0.26, 0.04]} />
        <meshStandardMaterial color="#38bdf8" roughness={0.25} metalness={0.2} />
      </mesh>
      <mesh position={[0.48, 0.68, 0.71]}>
        <boxGeometry args={[0.26, 0.26, 0.04]} />
        <meshStandardMaterial color="#38bdf8" roughness={0.25} metalness={0.2} />
      </mesh>
    </group>
  );
}

/**
 * Stylized rounded toy tree (lollipop foliage + warm trunk).
 */
function ToyTree({
  position,
  scale = 1,
  foliageColor = '#46b823',
}: {
  position: [number, number, number];
  scale?: number;
  foliageColor?: string;
}) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.42, 0]} castShadow>
        <cylinderGeometry args={[0.11, 0.16, 0.84, 8]} />
        <meshStandardMaterial color="#9c6644" roughness={0.75} />
      </mesh>
      <mesh position={[0, 1.12, 0]} castShadow>
        <dodecahedronGeometry args={[0.56, 1]} />
        <meshStandardMaterial color={foliageColor} roughness={0.52} />
      </mesh>
      <mesh position={[0.26, 0.92, 0.18]} castShadow>
        <dodecahedronGeometry args={[0.34, 1]} />
        <meshStandardMaterial color="#65d42c" roughness={0.52} />
      </mesh>
    </group>
  );
}

/**
 * Stone-block masonry texture for the sandstone retaining cliff walls.
 */
function createStoneWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#cf8f6b';
  ctx.fillRect(0, 0, 512, 256);

  const rows = 4;
  const rowH = 256 / rows;
  const shades = ['#d99d7a', '#c98560', '#e0aa87', '#be7955'];

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 64;
    for (let c = -1; c < 5; c++) {
      const x = c * 128 + offset;
      const y = r * rowH;
      ctx.fillStyle = shades[(r * 3 + c + 4) % shades.length];
      ctx.fillRect(x + 4, y + 4, 120, rowH - 8);
      ctx.strokeStyle = 'rgba(110, 56, 32, 0.35)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 4, y + 4, 120, rowH - 8);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  return tex;
}

/**
 * Lush terraced sunny diorama surrounding the 13x13 Veridian Bay board.
 */
export function DioramaWorld3D() {
  const stoneTex = useMemo(() => createStoneWallTexture(), []);
  const waterRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (waterRef.current) {
      waterRef.current.position.y = -2.28 + Math.sin(state.clock.elapsedTime * 0.9) * 0.04;
    }
  });

  const boardBaseY = -BOARD_THICKNESS / 2;
  const terraceHalf = BOARD_SIZE / 2 + 0.65; // 7.15

  const trees: Array<{ pos: [number, number, number]; scale: number; color: string }> = [
    { pos: [-9.2, -1.5, -5.2], scale: 1.05, color: '#46b823' },
    { pos: [-10.8, -1.5, -3.2], scale: 0.85, color: '#58c928' },
    { pos: [-4.6, -1.5, -9.8], scale: 1.1, color: '#3ea81e' },
    { pos: [5.4, -1.5, -10.0], scale: 0.95, color: '#58c928' },
    { pos: [10.0, -1.5, -4.8], scale: 1.0, color: '#46b823' },
    { pos: [10.6, -1.5, 4.6], scale: 0.9, color: '#58c928' },
    { pos: [4.8, -1.5, 10.2], scale: 1.05, color: '#3ea81e' },
    { pos: [-5.4, -1.5, 9.8], scale: 0.92, color: '#46b823' },
    { pos: [-10.4, -1.5, 4.8], scale: 1.15, color: '#58c928' },
    { pos: [-12.5, -1.5, 1.2], scale: 1.0, color: '#3ea81e' },
    { pos: [12.4, -1.5, -1.4], scale: 1.05, color: '#46b823' },
    { pos: [1.5, -1.5, -12.6], scale: 0.88, color: '#58c928' },
    { pos: [-1.4, -1.5, 12.8], scale: 0.96, color: '#46b823' },
    { pos: [-6.8, -1.5, -12.2], scale: 1.0, color: '#46b823' },
    { pos: [7.6, -1.5, -12.0], scale: 0.9, color: '#58c928' },
  ];

  return (
    <group>
      {/* Upper sandstone retaining cliff directly under the board */}
      <mesh position={[0, boardBaseY - 0.65, 0]} receiveShadow castShadow>
        <boxGeometry args={[terraceHalf * 2, 1.3, terraceHalf * 2]} />
        <meshStandardMaterial map={stoneTex} roughness={0.78} />
      </mesh>

      {/* Clean lower sandstone step plinth under the board cliff */}
      <mesh position={[0, boardBaseY - 1.12, 0]} receiveShadow>
        <boxGeometry args={[terraceHalf * 2 + 0.9, 0.36, terraceHalf * 2 + 0.9]} />
        <meshStandardMaterial color="#e0b58d" roughness={0.76} />
      </mesh>

      {/* Grand stepped stone staircases descending from all 4 board flanks */}
      <GrandStaircase position={[0, boardBaseY - 0.04, terraceHalf]} rotationY={0} />
      <GrandStaircase position={[0, boardBaseY - 0.04, -terraceHalf]} rotationY={Math.PI} />
      <GrandStaircase position={[terraceHalf, boardBaseY - 0.04, 0]} rotationY={Math.PI / 2} />
      <GrandStaircase position={[-terraceHalf, boardBaseY - 0.04, 0]} rotationY={-Math.PI / 2} />

      {/* Main lush sunny island grass plateau */}
      <mesh position={[0, -1.78, 0]} receiveShadow>
        <boxGeometry args={[30, 0.55, 30]} />
        <meshStandardMaterial color="#76cc24" roughness={0.78} />
      </mesh>

      {/* Sandy coastal terrace & beach rim below the grass island */}
      <mesh position={[0, -2.22, 0]} receiveShadow>
        <boxGeometry args={[32.6, 0.5, 32.6]} />
        <meshStandardMaterial color="#f0c896" roughness={0.82} />
      </mesh>

      {/* Sparkling turquoise Veridian Bay ocean extending to the horizon */}
      <mesh ref={waterRef} position={[0, -2.28, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[120, 120]} />
        <meshStandardMaterial color="#2ec4e6" roughness={0.22} metalness={0.08} />
      </mesh>

      {/* Crisp white coastal surf foam border around the island */}
      <mesh position={[0, -2.24, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[23.0, 23.9, 4]} />
        <meshBasicMaterial color="#e0f7ff" transparent opacity={0.75} />
      </mesh>

      {/* 4 Iconic Corner Coastal Pavilions */}
      <CoastalPavilion position={[-9.5, -1.5, -9.5]} rotationY={0} scale={1.16} />
      <CoastalPavilion position={[9.6, -1.5, -9.4]} rotationY={Math.PI / 2} scale={1.08} />
      <CoastalPavilion position={[-9.5, -1.5, 9.5]} rotationY={-Math.PI / 2} scale={1.12} />
      <CoastalPavilion position={[9.8, -1.5, 9.6]} rotationY={Math.PI} scale={1.02} />

      {/* Veridian Bay Harbor Lighthouse on the scenic right headland (unobstructed silhouette!) */}
      <HarborLighthouse position={[12.8, -1.5, -12.6]} />

      {/* Sunny Veridian Bay miniature villas along the flanks */}
      <CoastalVilla
        position={[9.5, -1.5, -4.6]}
        rotationY={-Math.PI / 2}
        wallColor="#fff3d6"
        roofColor="#e76f51"
      />
      <CoastalVilla
        position={[9.6, -1.5, 4.8]}
        rotationY={-Math.PI / 2}
        wallColor="#fde8cd"
        roofColor="#2a9d8f"
      />
      <CoastalVilla
        position={[-4.6, -1.5, 9.6]}
        rotationY={0}
        wallColor="#fff3d6"
        roofColor="#e76f51"
      />
      <CoastalVilla
        position={[4.8, -1.5, 9.8]}
        rotationY={0}
        wallColor="#fef0d5"
        roofColor="#f4a261"
      />
      <CoastalVilla
        position={[-9.6, -1.5, 4.6]}
        rotationY={Math.PI / 2}
        wallColor="#fff3d6"
        roofColor="#2a9d8f"
      />
      <CoastalVilla
        position={[-4.8, -1.5, -9.6]}
        rotationY={Math.PI}
        wallColor="#fde8cd"
        roofColor="#e76f51"
      />
      <CoastalVilla
        position={[4.6, -1.5, -9.8]}
        rotationY={Math.PI}
        wallColor="#fff3d6"
        roofColor="#2a9d8f"
      />

      {/* Lush stylized toy trees scattered around the terraced lawns */}
      {trees.map((t, i) => (
        <ToyTree key={i} position={t.pos} scale={t.scale} foliageColor={t.color} />
      ))}
    </group>
  );
}
