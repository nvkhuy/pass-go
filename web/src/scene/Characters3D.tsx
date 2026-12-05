import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { tokenPositionOnTile, TILE_TRANSFORMS, BOARD_THICKNESS } from './boardCoords';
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

/**
 * Stylized original low-poly silhouette fallback (used while GLB loads or if GLB unavailable).
 */
function FallbackCharacterMesh({ charDef }: { charDef: CharacterDef }) {
  return (
    <group>
      {/* Pedestal base */}
      <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.26, 0.3, 0.1, 14]} />
        <meshStandardMaterial color={charDef.rimColor} roughness={0.35} metalness={0.25} />
      </mesh>
      {/* Torso */}
      <mesh position={[0, 0.28, 0]} castShadow>
        <capsuleGeometry args={[0.17, 0.18, 6, 12]} />
        <meshStandardMaterial color={charDef.primary} roughness={0.45} />
      </mesh>
      {/* Head */}
      <mesh position={[0, 0.56, 0]} castShadow>
        <dodecahedronGeometry args={[0.16, 1]} />
        <meshStandardMaterial color={charDef.accent} roughness={0.4} />
      </mesh>
      {/* Eyes */}
      <mesh position={[-0.055, 0.58, 0.135]}>
        <sphereGeometry args={[0.025, 8, 8]} />
        <meshStandardMaterial color="#0f172a" roughness={0.2} />
      </mesh>
      <mesh position={[0.055, 0.58, 0.135]}>
        <sphereGeometry args={[0.025, 8, 8]} />
        <meshStandardMaterial color="#0f172a" roughness={0.2} />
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
  const cloned = useMemo(() => scene.clone(true), [scene]);
  const { actions } = useAnimations(animations, groupRef);

  useEffect(() => {
    const target = actions[clip] ?? actions['idle'];
    if (!target) return;
    Object.values(actions).forEach((a) => {
      if (a && a !== target) a.fadeOut(0.15);
    });
    target.reset().fadeIn(0.15).play();
    return () => {
      target.fadeOut(0.15);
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

  const [targetX, baseY, targetZ] = tokenPositionOnTile(
    player.position,
    slot,
    totalOnTile,
    player.jail.inJail,
  );

  // Track tile-by-tile hop trajectory when TOKEN_MOVED plays for this player
  const hopState = useRef({
    active: false,
    path: [] as number[],
    elapsed: 0,
    stepDuration: 0.16,
  });

  const isMovingMe =
    activeAnim?.event.type === 'TOKEN_MOVED' && activeAnim.event.player === player.id;

  useEffect(() => {
    if (activeAnim?.event.type === 'TOKEN_MOVED' && activeAnim.event.player === player.id) {
      const path = [activeAnim.event.from, ...activeAnim.event.path];
      hopState.current = {
        active: true,
        path,
        elapsed: 0,
        stepDuration: Math.max(0.08, (activeAnim.durationMs / 1000) / Math.max(1, path.length - 1)),
      };
    } else {
      hopState.current.active = false;
    }
  }, [activeAnim, player.id]);

  // Determine animation clip
  let clip: ClipName = 'idle';
  if (isMovingMe) {
    clip = 'hop';
  } else if (player.jail.inJail) {
    clip = 'jailed';
  } else if (activeAnim?.event.type === 'PROPERTY_BOUGHT' && activeAnim.event.player === player.id) {
    clip = 'celebrate';
  } else if (activeAnim?.event.type === 'RENT_PAID' && activeAnim.event.from === player.id) {
    clip = 'pay';
  } else if (activeAnim?.event.type === 'SENT_TO_JAIL' && activeAnim.event.player === player.id) {
    clip = 'sad';
  }

  useFrame((state, delta) => {
    const g = groupRef.current;
    if (!g) return;

    if (hopState.current.active && hopState.current.path.length >= 2) {
      hopState.current.elapsed += delta;
      const totalSegs = hopState.current.path.length - 1;
      const segFloat = hopState.current.elapsed / hopState.current.stepDuration;
      const segIdx = Math.min(totalSegs - 1, Math.floor(segFloat));
      const frac = Math.min(1, Math.max(0, segFloat - segIdx));

      const fromTile = TILE_TRANSFORMS[hopState.current.path[segIdx]];
      const toTile = TILE_TRANSFORMS[hopState.current.path[segIdx + 1]];

      const x = THREE.MathUtils.lerp(fromTile.x, toTile.x, frac);
      const z = THREE.MathUtils.lerp(fromTile.z, toTile.z, frac);
      const hopArc = Math.sin(frac * Math.PI) * 0.52;

      g.position.set(x, BOARD_THICKNESS / 2 + hopArc, z);
      const angle = Math.atan2(toTile.x - fromTile.x, toTile.z - fromTile.z);
      g.rotation.y = angle;
    } else {
      g.position.x = THREE.MathUtils.lerp(g.position.x, targetX, Math.min(1, delta * 10));
      g.position.z = THREE.MathUtils.lerp(g.position.z, targetZ, Math.min(1, delta * 10));
      const bob = isCurrentTurn ? Math.sin(state.clock.elapsedTime * 3.5) * 0.04 : 0;
      g.position.y = THREE.MathUtils.lerp(g.position.y, baseY + bob, Math.min(1, delta * 12));
    }
  });

  if (player.bankrupt) return null;

  const charDef = characterById(player.character);

  return (
    <group
      ref={groupRef}
      position={[targetX, baseY, targetZ]}
      onClick={(e) => {
        e.stopPropagation();
        setSelectedPlayer(player.id);
      }}
    >
      <CharacterModel characterId={player.character} clip={clip} scale={0.92} />
      {isCurrentTurn && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.31, 0.39, 24]} />
          <meshBasicMaterial color={charDef.rimColor} transparent opacity={0.9} />
        </mesh>
      )}
    </group>
  );
}

export function Characters3D() {
  const publicState = useGameStore((s) => s.publicState);
  if (!publicState) return null;

  // Group non-bankrupt players by tile so multiple tokens on one tile form a clean ring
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

/**
 * 3D Victory Podium rendered on the Results screen.
 */
export function ResultsPodium3D() {
  const publicState = useGameStore((s) => s.publicState);
  if (!publicState) return null;

  const sorted = [...publicState.players].sort((a, b) => {
    if (a.id === publicState.winner) return -1;
    if (b.id === publicState.winner) return 1;
    if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
    return b.cash - a.cash;
  });

  const spots: Array<{ x: number; h: number; color: string }> = [
    { x: 0, h: 1.4, color: '#f59e0b' },
    { x: -1.8, h: 0.95, color: '#94a3b8' },
    { x: 1.8, h: 0.65, color: '#b45309' },
  ];

  return (
    <group position={[0, 0.25, 0]}>
      {sorted.slice(0, 3).map((p, idx) => {
        const spot = spots[idx];
        return (
          <group key={p.id} position={[spot.x, 0, 0]}>
            <mesh position={[0, spot.h / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.4, spot.h, 1.4]} />
              <meshStandardMaterial color={spot.color} roughness={0.35} metalness={0.35} />
            </mesh>
            <group position={[0, spot.h, 0]}>
              <CharacterModel
                characterId={p.character}
                clip={idx === 0 ? 'celebrate' : 'sad'}
                scale={1.45}
              />
            </group>
          </group>
        );
      })}
    </group>
  );
}
