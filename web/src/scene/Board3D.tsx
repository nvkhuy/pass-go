import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  BOARD_SIZE,
  BOARD_THICKNESS,
  SIDE_DEPTH,
  TILE_TRANSFORMS,
} from './boardCoords';
import { createBoardAtlasTexture, tileUvRect } from './tileAtlas';
import { useGameStore } from '../store/gameStore';
import { characterById } from '../data/characters';

/**
 * Builds one merged BufferGeometry containing all 40 tile face quads mapped into
 * the single Veridian Bay tile atlas (1 draw call for all 40 tile faces).
 */
function buildMergedTilesGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const y = BOARD_THICKNESS / 2 + 0.01;

  for (let i = 0; i < 40; i++) {
    const t = TILE_TRANSFORMS[i];
    const hw = t.width / 2 - 0.012;
    const hd = t.depth / 2 - 0.012;
    const { u0, v0, u1, v1 } = tileUvRect(i);

    const localPts: Array<[number, number, number, number]> = [
      [-hw, -hd, u0, v1],
      [hw, -hd, u1, v1],
      [hw, hd, u1, v0],
      [-hw, hd, u0, v0],
    ];

    const cos = Math.cos(t.rotationY);
    const sin = Math.sin(t.rotationY);
    const baseVertex = i * 4;

    for (const [lx, lz, u, v] of localPts) {
      const wx = t.x + lx * cos + lz * sin;
      const wz = t.z - lx * sin + lz * cos;
      positions.push(wx, y, wz);
      normals.push(0, 1, 0);
      uvs.push(u, v);
    }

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

/**
 * Sunlit Veridian Bay center courtyard texture:
 * Vibrant chartreuse-emerald manicured lawn, two semicircular sandy-terracotta
 * plazas with curved brick trim, and a bold horizontal PASS GO center banner.
 */
function createCenterCourtyardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Vibrant sunlit toy-lawn green gradient
  const grassGrad = ctx.createRadialGradient(512, 512, 40, 512, 512, 680);
  grassGrad.addColorStop(0, '#95e62e');
  grassGrad.addColorStop(0.55, '#7dd622');
  grassGrad.addColorStop(1, '#64be1c');
  ctx.fillStyle = grassGrad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle manicured lawn stripes (rotated -45deg to align horizontally with isometric view)
  ctx.save();
  ctx.translate(512, 512);
  ctx.rotate(-Math.PI / 4);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
  for (let sy = -720; sy < 720; sy += 96) {
    ctx.fillRect(-720, sy, 1440, 48);
  }

  // Top semicircular sandy plaza (Treasury Vault zone — toward Civic Plaza corner)
  const drawSandPlaza = (centerY: number, isTop: boolean) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, centerY, 345, isTop ? 0 : Math.PI, isTop ? Math.PI : Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = '#e5aa7d';
    ctx.fill();

    // Inner subtle sunlit sand highlight
    ctx.beginPath();
    ctx.arc(0, centerY, 315, isTop ? 0 : Math.PI, isTop ? Math.PI : Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = '#edb78c';
    ctx.fill();

    // Decorative little sand pebbles
    ctx.fillStyle = 'rgba(166, 92, 56, 0.45)';
    const pebbleOffsets = [
      [-175, isTop ? 195 : -195, 10],
      [-120, isTop ? 245 : -245, 7],
      [165, isTop ? 210 : -210, 11],
      [110, isTop ? 250 : -250, 6],
      [-220, isTop ? 120 : -120, 8],
      [215, isTop ? 130 : -130, 9],
    ];
    for (const [px, py, pr] of pebbleOffsets) {
      ctx.beginPath();
      ctx.ellipse(px, centerY + py, pr * 1.4, pr * 0.85, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Terracotta curved brick curb along semicircle edge
    ctx.strokeStyle = '#b9593e';
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.arc(0, centerY, 345, isTop ? 0 : Math.PI, isTop ? Math.PI : Math.PI * 2);
    ctx.stroke();

    // Brick joints
    ctx.strokeStyle = '#8f3f2a';
    ctx.lineWidth = 4;
    const brickCount = 16;
    for (let i = 0; i <= brickCount; i++) {
      const a = (isTop ? 0 : Math.PI) + (i / brickCount) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 328, centerY + Math.sin(a) * 328);
      ctx.lineTo(Math.cos(a) * 362, centerY + Math.sin(a) * 362);
      ctx.stroke();
    }
    ctx.restore();
  };

  drawSandPlaza(-580, true);
  drawSandPlaza(580, false);

  // Crisp green inner border framing the banner
  ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
  ctx.beginPath();
  ctx.roundRect(-344, -84, 688, 178, 18);
  ctx.fill();

  // White outer banner frame
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(-348, -94, 696, 176, 16);
  ctx.fill();

  // Vibrant coral-red center banner (bold, joyful board-game focal point!)
  const redGrad = ctx.createLinearGradient(0, -82, 0, 72);
  redGrad.addColorStop(0, '#f2444d');
  redGrad.addColorStop(1, '#d62839');
  ctx.fillStyle = redGrad;
  ctx.beginPath();
  ctx.roundRect(-334, -80, 668, 148, 10);
  ctx.fill();

  // Crisp PASS GO lettering
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 108px "Fredoka", "Nunito", system-ui, sans-serif';
  ctx.fillText('PASS GO', 0, -14);

  // Sleek Veridian Bay coastal pill ribbon underneath
  ctx.fillStyle = '#0f293a';
  ctx.beginPath();
  ctx.roundRect(-156, 46, 312, 42, 21);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#fde047';
  ctx.font = '800 22px "Fredoka", "Nunito", system-ui, sans-serif';
  ctx.fillText('VERIDIAN BAY', 0, 68);

  ctx.restore();

  // Crisp inner courtyard frame edge
  ctx.strokeStyle = '#38761d';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 1014, 1014);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Crisp orange Fortune `?` card-back texture for the center deck stack.
 */
function createFortuneDeckTopTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 320);

  const grad = ctx.createLinearGradient(0, 18, 0, 302);
  grad.addColorStop(0, '#fb923c');
  grad.addColorStop(1, '#ea580c');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(18, 18, 476, 284, 24);
  ctx.fill();

  ctx.strokeStyle = '#fed7aa';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(34, 34, 444, 252, 16);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 184px "Fredoka", "Nunito", system-ui, sans-serif';
  ctx.fillText('?', 256, 170);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sculpted 3D Treasury Vault Chest sitting on the top sandy courtyard plaza.
 */
function TreasuryVaultProp({ position }: { position: [number, number, number] }) {
  const chestRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (chestRef.current) {
      const s = 1 + Math.sin(state.clock.elapsedTime * 2.2) * 0.015;
      chestRef.current.scale.set(s, s, s);
    }
  });

  return (
    <group position={position} rotation={[0, Math.PI / 4, 0]}>
      {/* Raised crisp white marble plinth */}
      <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.65, 0.08, 1.45]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.09, 0]} receiveShadow>
        <boxGeometry args={[1.45, 0.04, 1.25]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
      </mesh>

      <group ref={chestRef} position={[0, 0.11, 0]}>
        {/* Metallic silver-slate vault body */}
        <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.18, 0.72, 0.96]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.32} metalness={0.38} />
        </mesh>
        {/* Glowing cyan inlay panels on top & sides */}
        <mesh position={[0, 0.75, 0]}>
          <boxGeometry args={[0.92, 0.04, 0.7]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0ea5e9"
            emissiveIntensity={0.45}
            roughness={0.22}
          />
        </mesh>
        <mesh position={[0, 0.42, 0.49]}>
          <boxGeometry args={[0.88, 0.36, 0.03]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0ea5e9"
            emissiveIntensity={0.35}
            roughness={0.25}
          />
        </mesh>
        <mesh position={[0, 0.42, -0.49]}>
          <boxGeometry args={[0.88, 0.36, 0.03]} />
          <meshStandardMaterial color="#38bdf8" roughness={0.25} />
        </mesh>
        {/* Horizontal silver chest lid seam band */}
        <mesh position={[0, 0.56, 0]} castShadow>
          <boxGeometry args={[1.24, 0.1, 1.02]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.28} metalness={0.5} />
        </mesh>
        {/* Chunky metallic corner bumpers */}
        {[
          [-0.58, 0.38, 0.47],
          [0.58, 0.38, 0.47],
          [-0.58, 0.38, -0.47],
          [0.58, 0.38, -0.47],
        ].map(([x, y, z], idx) => (
          <mesh key={idx} position={[x, y, z]} castShadow>
            <boxGeometry args={[0.12, 0.76, 0.12]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.25} metalness={0.55} />
          </mesh>
        ))}
        {/* Padlock clasp on front */}
        <mesh position={[0, 0.42, 0.54]} castShadow>
          <boxGeometry args={[0.24, 0.28, 0.1]} />
          <meshStandardMaterial color="#64748b" roughness={0.25} metalness={0.65} />
        </mesh>
        <mesh position={[0, 0.59, 0.53]} castShadow>
          <torusGeometry args={[0.08, 0.028, 8, 14, Math.PI]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.22} metalness={0.7} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Chunky 3D Fortune Card Stack sitting on the bottom sandy courtyard plaza.
 */
function FortuneDeckProp({
  position,
  topTex,
}: {
  position: [number, number, number];
  topTex: THREE.CanvasTexture;
}) {
  return (
    <group position={position} rotation={[0, Math.PI / 4, 0]}>
      {/* Raised crisp white marble plinth */}
      <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.0, 0.08, 1.4]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.45} />
      </mesh>
      {/* Thick stacked cream card layers */}
      <mesh position={[0, 0.15, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.68, 0.16, 1.08]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.5} />
      </mesh>
      <mesh position={[0.02, 0.24, -0.01]} rotation={[0, 0.03, 0]} castShadow>
        <boxGeometry args={[1.68, 0.06, 1.08]} />
        <meshStandardMaterial color="#ffffff" roughness={0.4} />
      </mesh>
      {/* Top glossy orange ? card face */}
      <mesh position={[0.02, 0.275, -0.01]} rotation={[-Math.PI / 2, 0, 0.03]}>
        <planeGeometry args={[1.64, 1.04]} />
        <meshStandardMaterial map={topTex} roughness={0.32} />
      </mesh>
    </group>
  );
}

/**
 * Chunky alternating sandstone perimeter blocks wrapping all 4 edges of the board.
 */
function BoardPerimeterCurb() {
  const curbRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorTmp = useMemo(() => new THREE.Color(), []);

  const blocks = useMemo(() => {
    const out: Array<{ x: number; z: number; sx: number; sz: number; shade: string }> = [];
    const half = BOARD_SIZE / 2 + 0.22;
    const segs = 14;
    const step = (half * 2) / segs;
    const shades = ['#e7d6be', '#dac4a8', '#efe1cc', '#d4bc9c'];
    let idx = 0;

    for (let i = 0; i < segs; i++) {
      const p = -half + (i + 0.5) * step;
      // Bottom (+Z) & Top (-Z)
      out.push({ x: p, z: half, sx: step - 0.05, sz: 0.36, shade: shades[idx++ % shades.length] });
      out.push({ x: p, z: -half, sx: step - 0.05, sz: 0.36, shade: shades[idx++ % shades.length] });
    }
    for (let i = 1; i < segs - 1; i++) {
      const p = -half + (i + 0.5) * step;
      // Right (+X) & Left (-X)
      out.push({ x: half, z: p, sx: 0.36, sz: step - 0.05, shade: shades[idx++ % shades.length] });
      out.push({ x: -half, z: p, sx: 0.36, sz: step - 0.05, shade: shades[idx++ % shades.length] });
    }
    return out;
  }, []);

  useEffect(() => {
    const mesh = curbRef.current;
    if (!mesh) return;
    blocks.forEach((b, i) => {
      dummy.position.set(b.x, BOARD_THICKNESS / 2 - 0.02, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.sx, 0.24, b.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, colorTmp.set(b.shade));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [blocks, dummy, colorTmp]);

  return (
    <instancedMesh ref={curbRef} args={[undefined, undefined, blocks.length]} castShadow receiveShadow>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.62} metalness={0.04} />
    </instancedMesh>
  );
}

export function Board3D() {
  const boardData = useGameStore((s) => s.boardData);
  const publicState = useGameStore((s) => s.publicState);
  const selectedTile = useGameStore((s) => s.selectedTile);
  const setSelectedTile = useGameStore((s) => s.setSelectedTile);
  const sendAction = useGameStore((s) => s.sendAction);
  const legalActions = useGameStore((s) => s.legalActions);

  const [hoveredTile, setHoveredTile] = useState<number | null>(null);

  const tilesGeo = useMemo(() => buildMergedTilesGeometry(), []);
  const centerTex = useMemo(() => createCenterCourtyardTexture(), []);
  const fortuneTopTex = useMemo(() => createFortuneDeckTopTexture(), []);

  const atlasTex = useMemo(() => {
    if (!boardData) return null;
    return createBoardAtlasTexture(boardData);
  }, [boardData]);

  useEffect(() => {
    return () => {
      tilesGeo.dispose();
      centerTex.dispose();
      fortuneTopTex.dispose();
    };
  }, [tilesGeo, centerTex, fortuneTopTex]);

  useEffect(() => {
    return () => {
      atlasTex?.dispose();
    };
  }, [atlasTex]);

  // Instanced meshes for raised 3D street color bars, ownership ribbons, and mortgaged seals
  const streetBarRef = useRef<THREE.InstancedMesh>(null);
  const ownerRimRef = useRef<THREE.InstancedMesh>(null);
  const mortgageSealRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorTmp = useMemo(() => new THREE.Color(), []);

  // Raised 3D glossy color bars along all 22 street tiles
  useEffect(() => {
    const barMesh = streetBarRef.current;
    if (!barMesh || !boardData) return;

    let count = 0;
    for (const tile of boardData.tiles) {
      if (tile.kind.kind !== 'STREET') continue;
      const group = boardData.groups.find((g) => g.id === (tile.kind as { group: number }).group);
      const t = TILE_TRANSFORMS[tile.index];
      const cos = Math.cos(t.rotationY);
      const sin = Math.sin(t.rotationY);
      // Local -Z faces the center courtyard (where the color band sits)
      const bandOffset = -(SIDE_DEPTH / 2 - 0.19);
      const wx = t.x + bandOffset * sin;
      const wz = t.z + bandOffset * cos;

      dummy.position.set(wx, BOARD_THICKNESS / 2 + 0.032, wz);
      dummy.rotation.set(0, t.rotationY, 0);
      dummy.scale.set(t.width - 0.06, 0.055, 0.34);
      dummy.updateMatrix();
      barMesh.setMatrixAt(count, dummy.matrix);
      barMesh.setColorAt(count, colorTmp.set(group?.hex ?? '#64748b'));
      count++;
    }
    barMesh.count = count;
    barMesh.instanceMatrix.needsUpdate = true;
    if (barMesh.instanceColor) barMesh.instanceColor.needsUpdate = true;
  }, [boardData, dummy, colorTmp]);

  // Ownership markers & mortgaged overlays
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
        const edgeDist = t.depth * 0.45;
        const cos = Math.cos(t.rotationY);
        const sin = Math.sin(t.rotationY);
        const wx = t.x + edgeDist * sin;
        const wz = t.z + edgeDist * cos;

        dummy.position.set(wx, BOARD_THICKNESS / 2 + 0.055, wz);
        dummy.rotation.set(0, t.rotationY, 0);
        dummy.scale.set(t.width * 0.84, 0.09, 0.16);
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
        dummy.position.set(t.x, BOARD_THICKNESS / 2 + 0.025, t.z);
        dummy.rotation.set(0, t.rotationY, 0);
        dummy.scale.set(t.width * 0.9, 0.022, t.depth * 0.9);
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

  const trayPointerStart = useRef<number | null>(null);
  const canRoll = legalActions.some((a) => a.type === 'ROLL_DICE');

  const findTileAtPoint = (point: THREE.Vector3): number => {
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
    return bestIdx;
  };

  const highlightTile = selectedTile ?? hoveredTile;
  const highlightTransform = highlightTile !== null ? TILE_TRANSFORMS[highlightTile] : null;

  const potAmount = publicState?.bank.freeParkingPot ?? 0;
  const potCoins = Math.min(12, Math.floor(potAmount / 50));

  return (
    <group>
      {/* Main solid sunlit cream-stone board slab */}
      <mesh position={[0, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[BOARD_SIZE + 0.24, BOARD_THICKNESS, BOARD_SIZE + 0.24]} />
        <meshStandardMaterial color="#d8c3a5" roughness={0.62} metalness={0.04} />
      </mesh>

      {/* Chunky alternating stone perimeter blocks wrapping the board */}
      <BoardPerimeterCurb />

      {/* Center sunlit courtyard lawn + semicircular terracotta plazas + PASS GO emblem */}
      <mesh
        position={[0, BOARD_THICKNESS / 2 + 0.008, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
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
        <planeGeometry args={[BOARD_SIZE - 3.38, BOARD_SIZE - 3.38]} />
        <meshStandardMaterial map={centerTex} roughness={0.78} metalness={0.02} />
      </mesh>

      {/* Single merged 40-tile mesh with sunlit mint-cream vector atlas */}
      {atlasTex && (
        <mesh
          geometry={tilesGeo}
          receiveShadow
          onPointerMove={(e) => {
            e.stopPropagation();
            const idx = findTileAtPoint(e.point);
            setHoveredTile(idx >= 0 ? idx : null);
          }}
          onPointerOut={() => setHoveredTile(null)}
          onClick={(e) => {
            e.stopPropagation();
            const idx = findTileAtPoint(e.point);
            if (idx >= 0) setSelectedTile(idx);
          }}
        >
          <meshStandardMaterial map={atlasTex} roughness={0.52} metalness={0.03} />
        </mesh>
      )}

      {/* Raised 3D glossy street color bars along all 22 street tiles */}
      <instancedMesh ref={streetBarRef} args={[undefined, undefined, 24]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.28} metalness={0.06} />
      </instancedMesh>

      {/* Instanced glossy ownership colour ribbons */}
      <instancedMesh ref={ownerRimRef} args={[undefined, undefined, 40]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.26} metalness={0.18} />
      </instancedMesh>

      {/* Instanced mortgaged translucent seals */}
      <instancedMesh ref={mortgageSealRef} args={[undefined, undefined, 40]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#64748b" transparent opacity={0.55} roughness={0.8} />
      </instancedMesh>

      {/* Interactive hover / selection highlight glow */}
      {highlightTransform && (
        <mesh
          position={[highlightTransform.x, BOARD_THICKNESS / 2 + 0.025, highlightTransform.z]}
          rotation={[0, highlightTransform.rotationY, 0]}
        >
          <boxGeometry args={[highlightTransform.width + 0.04, 0.03, highlightTransform.depth + 0.04]} />
          <meshStandardMaterial
            color={selectedTile !== null ? '#fbbf24' : '#ffffff'}
            emissive={selectedTile !== null ? '#f59e0b' : '#38bdf8'}
            emissiveIntensity={0.75}
            transparent
            opacity={0.42}
          />
        </mesh>
      )}

      {/* Top Semicircular Plaza: 3D Treasury Vault Chest (toward Civic Plaza corner) */}
      <TreasuryVaultProp position={[-2.35, BOARD_THICKNESS / 2 + 0.01, -2.35]} />

      {/* Bottom Semicircular Plaza: 3D Fortune Card Stack (toward Pass Go corner) */}
      <FortuneDeckProp
        position={[2.35, BOARD_THICKNESS / 2 + 0.01, 2.35]}
        topTex={fortuneTopTex}
      />

      {/* Civic Plaza Pot golden coin stack (appears when jackpot > $0) */}
      {potCoins > 0 && (
        <group position={[-2.8, BOARD_THICKNESS / 2 + 0.02, 2.8]}>
          {Array.from({ length: potCoins }).map((_, idx) => (
            <mesh
              key={idx}
              position={[Math.sin(idx * 1.4) * 0.04, 0.04 + idx * 0.075, Math.cos(idx * 1.4) * 0.04]}
              castShadow
            >
              <cylinderGeometry args={[0.32, 0.32, 0.065, 18]} />
              <meshStandardMaterial color="#fbbf24" metalness={0.68} roughness={0.22} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}
