import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { tokenPositionOnTile, TILE_TRANSFORMS, BOARD_THICKNESS } from './boardCoords';
import { emitLandingDust } from './vfxBus';
import { useGameStore } from '../store/gameStore';
import { characterById, type CharacterDef } from '../data/characters';
import type { Player } from '../generated';

type ClipName = 'idle' | 'hop' | 'land' | 'pay' | 'celebrate' | 'sad' | 'jailed';

class ModelErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

let cachedShadowTex: THREE.CanvasTexture | null = null;
function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.44)');
  grad.addColorStop(0.6, 'rgba(15, 23, 42, 0.18)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  cachedShadowTex = new THREE.CanvasTexture(canvas);
  cachedShadowTex.colorSpace = THREE.SRGBColorSpace;
  return cachedShadowTex;
}

function lerpAngle(current: number, target: number, t: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function FallbackCharacterMesh({ charDef }: { charDef: CharacterDef }) {
  return (
    <group>
      <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.25, 0.27, 0.08, 18]} />
        <meshStandardMaterial color={charDef.rimColor} roughness={0.28} metalness={0.18} />
      </mesh>
      <mesh position={[0, 0.26, 0]} castShadow>
        <capsuleGeometry args={[0.16, 0.14, 8, 14]} />
        <meshStandardMaterial color={charDef.primary} roughness={0.34} />
      </mesh>
      <mesh position={[0, 0.54, 0]} castShadow>
        <sphereGeometry args={[0.2, 16, 14]} />
        <meshStandardMaterial color={charDef.accent} roughness={0.36} />
      </mesh>
      <mesh position={[-0.07, 0.56, 0.17]}>
        <sphereGeometry args={[0.032, 8, 8]} />
        <meshStandardMaterial color="#111827" roughness={0.12} />
      </mesh>
      <mesh position={[0.07, 0.56, 0.17]}>
        <sphereGeometry args={[0.032, 8, 8]} />
        <meshStandardMaterial color="#111827" roughness={0.12} />
      </mesh>
    </group>
  );
}

function GlbCharacterMesh({
  charDef,
  clip,
}: {
  charDef: CharacterDef;
  clip: ClipName;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(charDef.modelUrl);
  const cloned = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    return c;
  }, [scene]);
  const { actions } = useAnimations(animations, groupRef);

  useEffect(() => {
    const target = actions[clip] ?? actions['idle'];
    if (!target) return;
    Object.values(actions).forEach((a) => {
      if (a && a !== target) a.fadeOut(0.14);
    });
    target.reset().fadeIn(0.14).play();
    return () => {
      target.fadeOut(0.14);
    };
  }, [actions, clip]);

  return (
    <group ref={groupRef}>
      <primitive object={cloned} />
    </group>
  );
}

export function CharacterModel({
  characterId,
  clip = 'idle',
  scale = 1,
}: {
  characterId: string;
  clip?: ClipName;
  scale?: number;
}) {
  const charDef = characterById(characterId);
  return (
    <group scale={scale}>
      <ModelErrorBoundary fallback={<FallbackCharacterMesh charDef={charDef} />}>
        <Suspense fallback={<FallbackCharacterMesh charDef={charDef} />}>
          <GlbCharacterMesh charDef={charDef} clip={clip} />
        </Suspense>
      </ModelErrorBoundary>
    </group>
  );
}

/**
 * Cute stylized miniature 3D detention bars surrounding a jailed character.
 */
function DetentionBars3D() {
  const posts = [
    [-0.3, 0.3],
    [-0.1, 0.3],
    [0.1, 0.3],
    [0.3, 0.3],
    [-0.3, -0.3],
    [0.3, -0.3],
  ];
  return (
    <group position={[0, 0.02, 0]}>
      {posts.map(([px, pz], idx) => (
        <mesh key={idx} position={[px, 0.45, pz]} castShadow>
          <cylinderGeometry args={[0.024, 0.024, 0.9, 8]} />
          <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.3} />
        </mesh>
      ))}
      {/* Top frame bar */}
      <mesh position={[0, 0.9, 0.3]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.026, 0.026, 0.64, 8]} />
        <meshStandardMaterial color="#ea580c" metalness={0.35} roughness={0.35} />
      </mesh>
    </group>
  );
}

function PlayerToken({
  player,
  slot,
  totalOnTile,
  isCurrentTurn,
}: {
  player: Player;
  slot: number;
  totalOnTile: number;
  isCurrentTurn: boolean;
}) {
  const activeAnim = useGameStore((s) => s.activeAnim);
  const setSelectedPlayer = useGameStore((s) => s.setSelectedPlayer);
  const groupRef = useRef<THREE.Group>(null);
  const bodyRigRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const markerRef = useRef<THREE.Mesh>(null);
  const shadowTex = useMemo(() => getContactShadowTexture(), []);

  const [targetX, baseY, targetZ] = tokenPositionOnTile(
    player.position,
    slot,
    totalOnTile,
    player.jail.inJail,
  );

  // Disney-principle motion states
  const hopState = useRef({
    active: false,
    path: [] as number[],
    elapsed: 0,
    stepDuration: 0.22,
    lastDustSeg: -1,
    settleTimer: 0,
  });

  const reactState = useRef<{
    kind: 'none' | 'celebrate' | 'pay' | 'jail';
    elapsed: number;
    fromX: number;
    fromZ: number;
  }>({
    kind: 'none',
    elapsed: 0,
    fromX: targetX,
    fromZ: targetZ,
  });

  const isMovingMe =
    activeAnim?.event.type === 'TOKEN_MOVED' && activeAnim.event.player === player.id;
  const isCelebratingMe =
    (activeAnim?.event.type === 'PROPERTY_BOUGHT' && activeAnim.event.player === player.id) ||
    (activeAnim?.event.type === 'AUCTION_WON' && activeAnim.event.winner === player.id) ||
    (activeAnim?.event.type === 'BUILDING_BUILT' && activeAnim.event.player === player.id) ||
    (activeAnim?.event.type === 'PASSED_GO' && activeAnim.event.player === player.id);
  const isPayingMe =
    (activeAnim?.event.type === 'RENT_PAID' && activeAnim.event.from === player.id) ||
    (activeAnim?.event.type === 'TAX_PAID' && activeAnim.event.player === player.id);
  const isJailedNow =
    activeAnim?.event.type === 'SENT_TO_JAIL' && activeAnim.event.player === player.id;

  useEffect(() => {
    if (activeAnim?.event.type === 'TOKEN_MOVED' && activeAnim.event.player === player.id) {
      const path = [activeAnim.event.from, ...activeAnim.event.path];
      hopState.current = {
        active: true,
        path,
        elapsed: 0,
        stepDuration: Math.max(0.11, (activeAnim.durationMs / 1000) / Math.max(1, path.length - 1)),
        lastDustSeg: -1,
        settleTimer: 0,
      };
    } else if (hopState.current.active) {
      hopState.current.active = false;
      hopState.current.settleTimer = 0.45;
    }

    if (isCelebratingMe) {
      reactState.current = { kind: 'celebrate', elapsed: 0, fromX: targetX, fromZ: targetZ };
    } else if (isPayingMe) {
      reactState.current = { kind: 'pay', elapsed: 0, fromX: targetX, fromZ: targetZ };
    } else if (isJailedNow) {
      const curPos = groupRef.current?.position;
      reactState.current = {
        kind: 'jail',
        elapsed: 0,
        fromX: curPos?.x ?? targetX,
        fromZ: curPos?.z ?? targetZ,
      };
    } else {
      reactState.current.kind = 'none';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAnim, player.id]);

  let clip: ClipName = 'idle';
  if (isMovingMe) clip = 'hop';
  else if (isCelebratingMe) clip = 'celebrate';
  else if (isPayingMe) clip = 'pay';
  else if (isJailedNow) clip = 'sad';
  else if (player.jail.inJail) clip = 'jailed';

  // Unique per-character personality phase so idle characters never move in robotic unison
  const phase = player.id * 1.93 + 0.4;

  useFrame((state, rawDelta) => {
    const delta = Math.min(0.05, rawDelta);
    const g = groupRef.current;
    const rig = bodyRigRef.current;
    if (!g || !rig) return;

    const tNow = state.clock.elapsedTime;
    let hopHeight = 0;
    let scaleY = 1;
    let scaleXZ = 1;
    let pitchX = 0;
    let rollZ = 0;

    if (hopState.current.active && hopState.current.path.length >= 2) {
      // --- DISNEY HOP: Anticipation -> Parabolic Arc + Stretch -> Landing Squash + Dust ---
      hopState.current.elapsed += delta;
      const totalSegs = hopState.current.path.length - 1;
      const segFloat = hopState.current.elapsed / hopState.current.stepDuration;
      const segIdx = Math.min(totalSegs - 1, Math.floor(segFloat));
      const frac = Math.min(1, Math.max(0, segFloat - segIdx));

      const fromTile = TILE_TRANSFORMS[hopState.current.path[segIdx]];
      const toTile = TILE_TRANSFORMS[hopState.current.path[segIdx + 1]];

      // 1. Anticipation crouch (0..0.18), 2. Airborne arc (0.18..0.85), 3. Impact squash (0.85..1.0)
      let moveT = 0;
      if (frac < 0.18) {
        const p = frac / 0.18;
        const crouch = Math.sin(p * Math.PI * 0.5);
        scaleY = 1 - crouch * 0.28;
        scaleXZ = 1 / Math.sqrt(scaleY);
        pitchX = -0.14 * crouch;
        moveT = 0;
        hopHeight = 0;
      } else if (frac < 0.85) {
        const airT = (frac - 0.18) / 0.67;
        moveT = easeInOutQuad(airT);
        // True parabolic ballistic arc
        hopHeight = 4 * airT * (1 - airT) * 0.68;
        // Stretch during takeoff & descent, plump roundness at apex
        const verticalSpeed = Math.abs(1 - 2 * airT);
        scaleY = 1.02 + verticalSpeed * 0.22;
        scaleXZ = 1 / Math.sqrt(scaleY);
        // Forward lean at launch, slight pull-back before landing + playful waddle roll
        pitchX = (1 - 2 * airT) * 0.24;
        rollZ = Math.sin(airT * Math.PI) * (segIdx % 2 === 0 ? 0.14 : -0.14);
      } else {
        const landT = (frac - 0.85) / 0.15;
        moveT = 1;
        hopHeight = 0;
        const squash = Math.sin(landT * Math.PI);
        scaleY = 1 - squash * 0.26;
        scaleXZ = 1 / Math.sqrt(scaleY);
        pitchX = 0.08 * squash;

        // Fire landing dust puff once per tile landing
        if (hopState.current.lastDustSeg !== segIdx) {
          hopState.current.lastDustSeg = segIdx;
          emitLandingDust(toTile.x, BOARD_THICKNESS / 2, toTile.z);
        }
      }

      const x = THREE.MathUtils.lerp(fromTile.x, toTile.x, moveT);
      const z = THREE.MathUtils.lerp(fromTile.z, toTile.z, moveT);
      g.position.set(x, BOARD_THICKNESS / 2 + 0.015 + hopHeight, z);

      // Smooth organic turning around board corners (never snapping!)
      const desiredYaw = Math.atan2(toTile.x - fromTile.x, toTile.z - fromTile.z);
      g.rotation.y = lerpAngle(g.rotation.y, desiredYaw, Math.min(1, delta * 16));
    } else if (reactState.current.kind === 'jail') {
      // --- EXAGGERATED ARC FLIGHT TO DETENTION ---
      reactState.current.elapsed += delta;
      const jailTile = TILE_TRANSFORMS[10];
      const jailX = jailTile.x + 0.22;
      const jailZ = jailTile.z - 0.22;
      const p = Math.min(1, reactState.current.elapsed / 0.62);
      const ease = easeInOutQuad(p);
      hopHeight = 4 * p * (1 - p) * 2.2;
      g.position.set(
        THREE.MathUtils.lerp(reactState.current.fromX, jailX, ease),
        BOARD_THICKNESS / 2 + 0.015 + hopHeight,
        THREE.MathUtils.lerp(reactState.current.fromZ, jailZ, ease),
      );
      g.rotation.y += delta * (p < 0.9 ? 14 : 0);
      if (p < 0.85) {
        scaleY = 1.18;
        scaleXZ = 0.92;
        pitchX = 0.28;
      } else {
        const land = (p - 0.85) / 0.15;
        scaleY = 1 - Math.sin(land * Math.PI) * 0.34;
        scaleXZ = 1 / Math.sqrt(scaleY);
      }
    } else if (reactState.current.kind === 'celebrate') {
      // --- JOYFUL DOUBLE CELEBRATION JUMP-SPIN (Anticipation + Squash & Stretch) ---
      reactState.current.elapsed += delta;
      const loopT = (reactState.current.elapsed % 0.85) / 0.85;
      g.position.x = THREE.MathUtils.lerp(g.position.x, targetX, Math.min(1, delta * 10));
      g.position.z = THREE.MathUtils.lerp(g.position.z, targetZ, Math.min(1, delta * 10));

      if (loopT < 0.18) {
        const c = Math.sin((loopT / 0.18) * Math.PI * 0.5);
        scaleY = 1 - c * 0.26;
        scaleXZ = 1 / Math.sqrt(scaleY);
        hopHeight = 0;
      } else if (loopT < 0.82) {
        const air = (loopT - 0.18) / 0.64;
        hopHeight = 4 * air * (1 - air) * 0.78;
        scaleY = 1 + Math.abs(1 - 2 * air) * 0.24;
        scaleXZ = 1 / Math.sqrt(scaleY);
        g.rotation.y += delta * 9.5;
      } else {
        const sq = Math.sin(((loopT - 0.82) / 0.18) * Math.PI);
        scaleY = 1 - sq * 0.24;
        scaleXZ = 1 / Math.sqrt(scaleY);
        hopHeight = 0;
      }
      g.position.y = BOARD_THICKNESS / 2 + 0.015 + hopHeight;
    } else if (reactState.current.kind === 'pay') {
      // --- DISMAYED RECOIL & SHIVER ON PAYING RENT/TAX ---
      reactState.current.elapsed += delta;
      const p = reactState.current.elapsed;
      const damp = Math.exp(-p * 4.5);
      scaleY = 1 - damp * 0.22;
      scaleXZ = 1 / Math.sqrt(scaleY);
      rollZ = Math.sin(p * 34) * 0.22 * damp;
      pitchX = 0.18 * damp;
      g.position.set(targetX, BOARD_THICKNESS / 2 + 0.015, targetZ);
    } else {
      // --- LIVING IDLE PERSONALITY (Breathing, Curious Look-Around, Follow-Through Spring) ---
      g.position.x = THREE.MathUtils.lerp(g.position.x, targetX, Math.min(1, delta * 10));
      g.position.z = THREE.MathUtils.lerp(g.position.z, targetZ, Math.min(1, delta * 10));

      // Post-hop damped follow-through settle
      if (hopState.current.settleTimer > 0) {
        hopState.current.settleTimer = Math.max(0, hopState.current.settleTimer - delta);
        const st = 0.45 - hopState.current.settleTimer;
        const osc = Math.exp(-st * 9) * Math.cos(st * 26) * 0.16;
        scaleY = 1 + osc;
        scaleXZ = 1 / Math.sqrt(scaleY);
      } else if (isCurrentTurn) {
        // Active turn character: eager playful anticipation bounce!
        const bounceCycle = (tNow * 1.45 + phase) % 1;
        if (bounceCycle < 0.2) {
          const c = Math.sin((bounceCycle / 0.2) * Math.PI);
          scaleY = 1 - c * 0.12;
          scaleXZ = 1 / Math.sqrt(scaleY);
          hopHeight = 0;
        } else if (bounceCycle < 0.65) {
          const a = (bounceCycle - 0.2) / 0.45;
          hopHeight = 4 * a * (1 - a) * 0.16;
          scaleY = 1 + Math.abs(1 - 2 * a) * 0.09;
          scaleXZ = 1 / Math.sqrt(scaleY);
        } else {
          const breath = Math.sin(tNow * 3.0 + phase) * 0.03;
          scaleY = 1 + breath;
          scaleXZ = 1 / Math.sqrt(scaleY);
        }
        rollZ = Math.sin(tNow * 2.6 + phase) * 0.06;
      } else {
        // Waiting players: organic breathing + gentle weight sway + curious glance around
        const breath = Math.sin(tNow * 2.3 + phase) * 0.035;
        scaleY = 1 + breath;
        scaleXZ = 1 / Math.sqrt(scaleY);
        rollZ = Math.sin(tNow * 1.4 + phase) * 0.045;
      }

      // Face subtly toward the center courtyard / isometric camera with playful periodic glance
      const tileT = TILE_TRANSFORMS[player.position % 40];
      const faceCenterYaw = Math.atan2(-tileT.x, -tileT.z);
      const glanceWave = Math.sin(tNow * 0.7 + phase) * Math.sin(tNow * 0.31 + phase * 0.7);
      const glanceOffset = Math.max(-0.55, Math.min(0.55, glanceWave * 0.9));
      g.rotation.y = lerpAngle(g.rotation.y, faceCenterYaw + glanceOffset, Math.min(1, delta * 3.5));

      g.position.y = THREE.MathUtils.lerp(
        g.position.y,
        baseY + 0.015 + hopHeight,
        Math.min(1, delta * 14),
      );
    }

    // Apply volume-preserving Disney squash-and-stretch + expressive tilt to inner rig
    rig.scale.set(scaleXZ, scaleY, scaleXZ);
    rig.rotation.x = THREE.MathUtils.lerp(rig.rotation.x, pitchX, Math.min(1, delta * 16));
    rig.rotation.z = THREE.MathUtils.lerp(rig.rotation.z, rollZ, Math.min(1, delta * 16));

    if (shadowRef.current) {
      const s = Math.max(0.45, 1 - hopHeight * 0.42);
      shadowRef.current.position.y = -hopHeight + 0.005;
      shadowRef.current.scale.set(s * scaleXZ, s * scaleXZ, 1);
    }
    if (markerRef.current) {
      markerRef.current.position.y = 1.24 + Math.sin(tNow * 4.5) * 0.09;
      markerRef.current.rotation.y = tNow * 2.6;
    }
  });

  if (player.bankrupt) return null;

  const charDef = characterById(player.character);

  return (
    <group
      ref={groupRef}
      position={[targetX, baseY + 0.015, targetZ]}
      onClick={(e) => {
        e.stopPropagation();
        setSelectedPlayer(player.id);
      }}
    >
      <group ref={bodyRigRef}>
        <CharacterModel characterId={player.character} clip={clip} scale={1.18} />
      </group>

      {/* Miniature 3D Detention cage bars when jailed */}
      {player.jail.inJail && <DetentionBars3D />}

      {/* Grounded contact shadow scaling dynamically with hop height */}
      <mesh ref={shadowRef} position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.74, 0.74]} />
        <meshBasicMaterial map={shadowTex} transparent depthWrite={false} />
      </mesh>

      {/* Active turn glowing halo + bobbing golden pointer diamond */}
      {isCurrentTurn && (
        <>
          <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.34, 0.45, 28]} />
            <meshBasicMaterial color={charDef.rimColor} transparent opacity={0.95} />
          </mesh>
          <mesh ref={markerRef} position={[0, 1.24, 0]}>
            <octahedronGeometry args={[0.12, 0]} />
            <meshStandardMaterial
              color="#fde047"
              emissive="#f59e0b"
              emissiveIntensity={0.85}
              roughness={0.2}
            />
          </mesh>
        </>
      )}
    </group>
  );
}

export function Characters3D() {
  const publicState = useGameStore((s) => s.publicState);
  if (!publicState) return null;

  const tileGroups = new Map<string, Player[]>();
  for (const p of publicState.players) {
    if (p.bankrupt) continue;
    const key = `${p.position}-${p.jail.inJail ? 'j' : 'f'}`;
    const list = tileGroups.get(key) ?? [];
    list.push(p);
    tileGroups.set(key, list);
  }

  return (
    <group>
      {publicState.players.map((p) => {
        if (p.bankrupt) return null;
        const key = `${p.position}-${p.jail.inJail ? 'j' : 'f'}`;
        const list = tileGroups.get(key) ?? [p];
        const slot = list.findIndex((item) => item.id === p.id);
        return (
          <PlayerToken
            key={p.id}
            player={p}
            slot={slot}
            totalOnTile={list.length}
            isCurrentTurn={publicState.turn.current === p.id}
          />
        );
      })}
    </group>
  );
}

export function ResultsPodium3D() {
  const publicState = useGameStore((s) => s.publicState);
  if (!publicState) return null;

  const sorted = [...publicState.players].sort((a, b) => {
    if (a.id === publicState.winner) return -1;
    if (b.id === publicState.winner) return 1;
    if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
    return b.cash - a.cash;
  });

  const spots: Array<{ x: number; h: number; color: string; trim: string }> = [
    { x: 0, h: 1.55, color: '#fbbf24', trim: '#fef08a' },
    { x: -1.85, h: 1.05, color: '#cbd5e1', trim: '#f8fafc' },
    { x: 1.85, h: 0.72, color: '#d97706', trim: '#fed7aa' },
  ];

  return (
    <group position={[0, 0.25, 0]} rotation={[0, Math.PI / 4, 0]}>
      <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[3.1, 3.3, 0.18, 28]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.4} />
      </mesh>
      {sorted.slice(0, 3).map((p, idx) => {
        const spot = spots[idx];
        return (
          <group key={p.id} position={[spot.x, 0.16, 0]}>
            <mesh position={[0, spot.h / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.45, spot.h, 1.45]} />
              <meshStandardMaterial color={spot.color} roughness={0.28} metalness={0.32} />
            </mesh>
            <mesh position={[0, spot.h + 0.04, 0]} castShadow>
              <boxGeometry args={[1.56, 0.08, 1.56]} />
              <meshStandardMaterial color={spot.trim} roughness={0.25} />
            </mesh>
            <group position={[0, spot.h + 0.08, 0]}>
              <CharacterModel
                characterId={p.character}
                clip={idx === 0 ? 'celebrate' : 'idle'}
                scale={1.55}
              />
            </group>
          </group>
        );
      })}
    </group>
  );
}
