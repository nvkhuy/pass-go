import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  BOARD_SIZE,
  BOARD_THICKNESS,
  TILE_TRANSFORMS,
} from './boardCoords';
import { createBoardAtlasTexture, tileUvRect } from './tileAtlas';
import { useGameStore } from '../store/gameStore';
import { characterById } from '../data/characters';

/**
 * Builds one merged BufferGeometry containing all 40 tile face quads mapped into
 * the single Veridian Bay tile atlas (1 draw call for all 40 tile faces!).
 */
function buildMergedTilesGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const y = BOARD_THICKNESS / 2 + 0.008;

  for (let i = 0; i < 40; i++) {
    const t = TILE_TRANSFORMS[i];
    const hw = t.width / 2 - 0.015;
    const hd = t.depth / 2 - 0.015;
    const { u0, v0, u1, v1 } = tileUvRect(i);

    // Local corners (x, z) before Y rotation:
    // Top of tile card (colour band) is at local -Z (faces center for bottom edge)
    const localPts: Array<[number, number, number, number]> = [
      [-hw, -hd, u0, v1], // top-left (near band)
      [hw, -hd, u1, v1],  // top-right (near band)
      [hw, hd, u1, v0],   // bottom-right (outer edge)
      [-hw, hd, u0, v0],  // bottom-left (outer edge)
    ];

    const cos = Math.cos(t.rotationY);
    const sin = Math.sin(t.rotationY);
    const baseVertex = i * 4;

    for (const [lx, lz, u, v] of localPts) {
      // Three.js Y-axis rotation: x' = x*cos + z*sin, z' = -x*sin + z*cos
      const wx = t.x + lx * cos + lz * sin;
      const wz = t.z - lx * sin + lz * cos;
      positions.push(wx, y, wz);
      normals.push(0, 1, 0);
      uvs.push(u, v);
    }

    // Two CCW triangles facing +Y
    indices.push(baseVertex, baseVertex + 3, baseVertex + 2);
    indices.push(baseVertex, baseVertex + 2, baseVertex + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createCenterEmblemTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Rich coastal emerald-slate tabletop center
  const grad = ctx.createRadialGradient(512, 512, 60, 512, 512, 512);
  grad.addColorStop(0, '#164e63');
  grad.addColorStop(0.65, '#0f293a');
  grad.addColorStop(1, '#0b1d2b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Decorative compass lines
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(512, 512, 420, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(512, 512, 396, 0, Math.PI * 2);
  ctx.stroke();

  // Title banner
  ctx.save();
  ctx.translate(512, 512);
  ctx.rotate(-Math.PI / 4);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(-320, -90, 640, 180);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 6;
  ctx.strokeRect(-320, -90, 640, 180);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 88px system-ui, sans-serif';
  ctx.fillText('PASS GO', 0, -18);

  ctx.fillStyle = '#bae6fd';
  ctx.font = '600 32px system-ui, sans-serif';
  ctx.fillText('VERIDIAN BAY', 0, 48);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function Board3D() {
  const boardData = useGameStore((s) => s.boardData);
  const publicState = useGameStore((s) => s.publicState);
  const setSelectedTile = useGameStore((s) => s.setSelectedTile);
  const sendAction = useGameStore((s) => s.sendAction);
  const legalActions = useGameStore((s) => s.legalActions);

  const tilesGeo = useMemo(() => buildMergedTilesGeometry(), []);
  const centerTex = useMemo(() => createCenterEmblemTexture(), []);

  const atlasTex = useMemo(() => {
    if (!boardData) return null;
    return createBoardAtlasTexture(boardData);
  }, [boardData]);

  useEffect(() => {
    return () => {
      tilesGeo.dispose();
      centerTex.dispose();
    };
  }, [tilesGeo, centerTex]);

  useEffect(() => {
    return () => {
      atlasTex?.dispose();
    };
  }, [atlasTex]);

  // InstancedMesh for ownership colour markers & mortgaged grey overlays (2 draw calls total)
  const ownerRimRef = useRef<THREE.InstancedMesh>(null);
  const mortgageSealRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorTmp = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const rimMesh = ownerRimRef.current;
    const mortMesh = mortgageSealRef.current;
    if (!rimMesh || !mortMesh) return;

    const tiles = publicState?.tiles ?? [];
    const players = publicState?.players ?? [];

    for (let i = 0; i < 40; i++) {
      const ts = tiles[i];
      const t = TILE_TRANSFORMS[i];
      if (ts && ts.owner !== null) {
        const owner = players.find((p) => p.id === ts.owner);
        const char = characterById(owner?.character ?? 'pip');
        // Small glowing ownership bar on outer edge of tile
        const edgeDist = t.depth * 0.45;
        const cos = Math.cos(t.rotationY);
        const sin = Math.sin(t.rotationY);
        const wx = t.x + edgeDist * sin;
        const wz = t.z + edgeDist * cos;

        dummy.position.set(wx, BOARD_THICKNESS / 2 + 0.04, wz);
        dummy.rotation.set(0, t.rotationY, 0);
        dummy.scale.set(t.width * 0.82, 0.06, 0.14);
        dummy.updateMatrix();
        rimMesh.setMatrixAt(i, dummy.matrix);
        rimMesh.setColorAt(i, colorTmp.set(char.rimColor));
      } else {
        dummy.position.set(0, -10, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        rimMesh.setMatrixAt(i, dummy.matrix);
        rimMesh.setColorAt(i, colorTmp.set('#000000'));
      }

      if (ts && ts.mortgaged) {
        dummy.position.set(t.x, BOARD_THICKNESS / 2 + 0.02, t.z);
        dummy.rotation.set(0, t.rotationY, 0);
        dummy.scale.set(t.width * 0.9, 0.02, t.depth * 0.9);
        dummy.updateMatrix();
        mortMesh.setMatrixAt(i, dummy.matrix);
      } else {
        dummy.position.set(0, -10, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        mortMesh.setMatrixAt(i, dummy.matrix);
      }
    }

    rimMesh.instanceMatrix.needsUpdate = true;
    if (rimMesh.instanceColor) rimMesh.instanceColor.needsUpdate = true;
    mortMesh.instanceMatrix.needsUpdate = true;
  }, [publicState, dummy, colorTmp]);

  // Track pointer swipe-up on dice tray to trigger RollDice on touch devices
  const trayPointerStart = useRef<number | null>(null);
  const canRoll = legalActions.some((a) => a.type === 'ROLL_DICE');

  const handleTileClick = (point: THREE.Vector3) => {
    // Determine which of the 40 tiles contains (point.x, point.z)
    let bestIdx = -1;
    let bestDist = Infinity;
    for (const t of TILE_TRANSFORMS) {
      const dx = Math.abs(point.x - t.x);
      const dz = Math.abs(point.z - t.z);
      const hw = t.edge === 'left' || t.edge === 'right' ? t.depth / 2 : t.width / 2;
      const hd = t.edge === 'left' || t.edge === 'right' ? t.width / 2 : t.depth / 2;
      if (dx <= hw + 0.04 && dz <= hd + 0.04) {
        const d = dx * dx + dz * dz;
        if (d < bestDist) {
          bestDist = d;
          bestIdx = t.index;
        }
      }
    }
    if (bestIdx >= 0) {
      setSelectedTile(bestIdx);
    }
  };

  const potAmount = publicState?.bank.freeParkingPot ?? 0;
  const potCoins = Math.min(10, Math.floor(potAmount / 50));

  return (
    <group>
      {/* Table surround under the board */}
      <mesh position={[0, -BOARD_THICKNESS / 2 - 0.16, 0]} receiveShadow>
        <boxGeometry args={[BOARD_SIZE + 1.1, 0.3, BOARD_SIZE + 1.1]} />
        <meshStandardMaterial color="#1e293b" roughness={0.75} metalness={0.15} />
      </mesh>

      {/* Main thick sculpted board slab */}
      <mesh position={[0, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[BOARD_SIZE + 0.28, BOARD_THICKNESS, BOARD_SIZE + 0.28]} />
        <meshStandardMaterial color="#3b281c" roughness={0.6} metalness={0.08} />
      </mesh>

      {/* Center Veridian Bay artwork panel */}
      <mesh
        position={[0, BOARD_THICKNESS / 2 + 0.005, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[BOARD_SIZE - 3.4, BOARD_SIZE - 3.4]} />
        <meshStandardMaterial map={centerTex} roughness={0.8} metalness={0.05} />
      </mesh>

      {/* Single merged 40-tile mesh with atlas texture (1 draw call!) */}
      {atlasTex && (
        <mesh
          geometry={tilesGeo}
          receiveShadow
          onClick={(e) => {
            e.stopPropagation();
            handleTileClick(e.point);
          }}
        >
          <meshStandardMaterial map={atlasTex} roughness={0.7} metalness={0.04} />
        </mesh>
      )}

      {/* Instanced ownership colour markers */}
      <instancedMesh ref={ownerRimRef} args={[undefined, undefined, 40]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.35} metalness={0.2} />
      </instancedMesh>

      {/* Instanced mortgaged translucent grey seals */}
      <instancedMesh ref={mortgageSealRef} args={[undefined, undefined, 40]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#475569" transparent opacity={0.62} roughness={0.9} />
      </instancedMesh>

      {/* Recessed dice tray in the board center (supports tap/swipe-up to roll!) */}
      <group
        position={[0, BOARD_THICKNESS / 2 + 0.02, 0]}
        onPointerDown={(e) => {
          trayPointerStart.current = e.clientY;
        }}
        onPointerUp={(e) => {
          if (trayPointerStart.current !== null && canRoll) {
            const dy = trayPointerStart.current - e.clientY;
            if (dy > 28) {
              sendAction({ type: 'ROLL_DICE' });
            }
          }
          trayPointerStart.current = null;
        }}
      >
        <mesh receiveShadow>
          <boxGeometry args={[3.1, 0.04, 3.1]} />
          <meshStandardMaterial color="#0b3b2c" roughness={0.95} />
        </mesh>
        {/* Tray wooden frame borders */}
        {[
          [0, 0.09, 1.56, 3.24, 0.18, 0.12],
          [0, 0.09, -1.56, 3.24, 0.18, 0.12],
          [1.56, 0.09, 0, 0.12, 0.18, 3.0],
          [-1.56, 0.09, 0, 0.12, 0.18, 3.0],
        ].map(([x, y, z, w, h, d], idx) => (
          <mesh key={idx} position={[x, y, z]} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color="#5c3d28" roughness={0.55} />
          </mesh>
        ))}
      </group>

      {/* Fortune Deck Stack (upper-left inside center) */}
      <group position={[-2.5, BOARD_THICKNESS / 2 + 0.12, -2.5]} rotation={[0, Math.PI / 4, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.45, 0.22, 0.95]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.115, 0]}>
          <boxGeometry args={[1.3, 0.02, 0.8]} />
          <meshStandardMaterial color="#fef3c7" roughness={0.5} />
        </mesh>
      </group>

      {/* Treasury Deck Stack (lower-right inside center) */}
      <group position={[2.5, BOARD_THICKNESS / 2 + 0.12, 2.5]} rotation={[0, Math.PI / 4, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.45, 0.22, 0.95]} />
          <meshStandardMaterial color="#2563eb" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.115, 0]}>
          <boxGeometry args={[1.3, 0.02, 0.8]} />
          <meshStandardMaterial color="#dbeafe" roughness={0.5} />
        </mesh>
      </group>

      {/* Civic Plaza Pot golden coin stack (appears when jackpot > $0) */}
      {potCoins > 0 && (
        <group position={[-2.6, BOARD_THICKNESS / 2 + 0.02, 2.6]}>
          {Array.from({ length: potCoins }).map((_, idx) => (
            <mesh key={idx} position={[0, 0.04 + idx * 0.07, 0]} castShadow>
              <cylinderGeometry args={[0.32, 0.32, 0.06, 16]} />
              <meshStandardMaterial color="#fbbf24" metalness={0.65} roughness={0.25} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}
