import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BOARD_THICKNESS, TILE_TRANSFORMS } from './boardCoords';
import { subscribeLandingDust, type DustListener } from './vfxBus';
import { useGameStore } from '../store/gameStore';

interface Particle {
  active: boolean;
  age: number;
  life: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  scale: number;
  gravity: number;
  color: THREE.Color;
}

interface FlyingCoin {
  active: boolean;
  age: number;
  delay: number;
  duration: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  arcHeight: number;
}

const MAX_PARTICLES = 96;
const MAX_COINS = 12;

const CONFETTI_COLORS = [
  '#fbbf24',
  '#f43f5e',
  '#22c55e',
  '#38bdf8',
  '#a855f7',
  '#fb923c',
  '#ffffff',
];

export function Effects3D() {
  const activeAnim = useGameStore((s) => s.activeAnim);
  const publicState = useGameStore((s) => s.publicState);

  const particleMeshRef = useRef<THREE.InstancedMesh>(null);
  const coinMeshRef = useRef<THREE.InstancedMesh>(null);
  const shockRingRef = useRef<THREE.Mesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const lastEventRef = useRef<object | null>(null);
  const shockState = useRef({ active: false, age: 0, x: 0, z: 0, color: '#fbbf24' });

  const particles = useMemo<Particle[]>(
    () =>
      Array.from({ length: MAX_PARTICLES }, () => ({
        active: false,
        age: 0,
        life: 1,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        scale: 0.1,
        gravity: 7,
        color: new THREE.Color('#ffffff'),
      })),
    [],
  );

  const coins = useMemo<FlyingCoin[]>(
    () =>
      Array.from({ length: MAX_COINS }, () => ({
        active: false,
        age: 0,
        delay: 0,
        duration: 0.65,
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        arcHeight: 2.2,
      })),
    [],
  );

  const spawnBurst = (
    x: number,
    y: number,
    z: number,
    count: number,
    palette: string[],
    speed = 3.2,
    upBias = 4.2,
    size = 0.13,
  ) => {
    let spawned = 0;
    for (const p of particles) {
      if (p.active) continue;
      const angle = (spawned / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5;
      const spd = speed * (0.45 + Math.random() * 0.75);
      p.active = true;
      p.age = 0;
      p.life = 0.65 + Math.random() * 0.55;
      p.pos.set(x + (Math.random() - 0.5) * 0.25, y, z + (Math.random() - 0.5) * 0.25);
      p.vel.set(Math.cos(angle) * spd, upBias * (0.65 + Math.random() * 0.6), Math.sin(angle) * spd);
      p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.rotVel.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
      p.scale = size * (0.7 + Math.random() * 0.6);
      p.gravity = 8.5;
      p.color.set(palette[spawned % palette.length]);
      spawned++;
      if (spawned >= count) break;
    }
  };

  // Subscribe to character hop landing dust puffs
  useEffect(() => {
    const onDust: DustListener = (x, y, z, color = '#fffdf5') => {
      spawnBurst(x, y + 0.04, z, 6, [color, '#fef3c7', '#e2e8f0'], 1.35, 1.4, 0.09);
    };
    return subscribeLandingDust(onDust);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Trigger joyful 3D VFX whenever a major game event plays
  useEffect(() => {
    if (!activeAnim || activeAnim.event === lastEventRef.current) return;
    lastEventRef.current = activeAnim.event;
    const ev = activeAnim.event;
    const baseY = BOARD_THICKNESS / 2 + 0.15;

    if (ev.type === 'PROPERTY_BOUGHT' || ev.type === 'AUCTION_WON') {
      const t = TILE_TRANSFORMS[ev.tile];
      spawnBurst(t.x, baseY + 0.2, t.z, 26, CONFETTI_COLORS, 3.0, 5.0, 0.14);
      shockState.current = { active: true, age: 0, x: t.x, z: t.z, color: '#fbbf24' };
    } else if (ev.type === 'BUILDING_BUILT') {
      const t = TILE_TRANSFORMS[ev.tile];
      const pal = ev.level === 5 ? ['#fbbf24', '#ef4444', '#ffffff', '#fde047'] : ['#22c55e', '#fbbf24', '#ffffff', '#86efac'];
      spawnBurst(t.x, baseY + 0.25, t.z, 28, pal, 2.8, 5.2, 0.14);
      shockState.current = { active: true, age: 0, x: t.x, z: t.z, color: ev.level === 5 ? '#ef4444' : '#22c55e' };
    } else if (ev.type === 'PASSED_GO' || ev.type === 'POT_COLLECTED') {
      const t = TILE_TRANSFORMS[ev.type === 'PASSED_GO' ? 0 : 20];
      spawnBurst(t.x, baseY + 0.3, t.z, 24, ['#fbbf24', '#fde047', '#ffffff', '#22c55e'], 3.2, 5.4, 0.14);
      shockState.current = { active: true, age: 0, x: t.x, z: t.z, color: '#fbbf24' };
    } else if (ev.type === 'SENT_TO_JAIL') {
      const t = TILE_TRANSFORMS[10];
      spawnBurst(t.x, baseY + 0.2, t.z, 22, ['#f97316', '#ef4444', '#fde68a', '#ffffff'], 2.8, 4.2, 0.15);
      shockState.current = { active: true, age: 0, x: t.x, z: t.z, color: '#f97316' };
    } else if (ev.type === 'RENT_PAID' && publicState) {
      const payer = publicState.players.find((p) => p.id === ev.from);
      const receiver = publicState.players.find((p) => p.id === ev.to);
      if (payer && receiver) {
        const fromT = TILE_TRANSFORMS[payer.position];
        const toT = TILE_TRANSFORMS[receiver.position];
        const count = Math.min(8, Math.max(4, Math.ceil(ev.amount / 40)));
        let idx = 0;
        for (const c of coins) {
          if (idx >= count) break;
          c.active = true;
          c.age = 0;
          c.delay = idx * 0.055;
          c.duration = 0.56;
          c.from.set(fromT.x, baseY + 0.45, fromT.z);
          c.to.set(toT.x, baseY + 0.45, toT.z);
          c.arcHeight = 2.0 + (idx % 3) * 0.45;
          idx++;
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAnim, publicState]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(0.05, rawDelta);

    // Update burst particles
    const pMesh = particleMeshRef.current;
    if (pMesh) {
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = particles[i];
        if (!p.active) {
          dummy.position.set(0, -20, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          pMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        p.age += delta;
        if (p.age >= p.life) {
          p.active = false;
          dummy.position.set(0, -20, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          pMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        p.vel.y -= p.gravity * delta;
        p.pos.addScaledVector(p.vel, delta);
        if (p.pos.y < BOARD_THICKNESS / 2 + 0.05) {
          p.pos.y = BOARD_THICKNESS / 2 + 0.05;
          p.vel.y *= -0.35;
          p.vel.x *= 0.72;
          p.vel.z *= 0.72;
        }
        p.rot.x += p.rotVel.x * delta;
        p.rot.y += p.rotVel.y * delta;
        p.rot.z += p.rotVel.z * delta;

        const lifeFrac = p.age / p.life;
        // Ease-out pop in, smooth shrink out
        const s =
          lifeFrac < 0.15
            ? p.scale * (lifeFrac / 0.15)
            : p.scale * Math.max(0.001, 1 - Math.pow((lifeFrac - 0.15) / 0.85, 2));

        dummy.position.copy(p.pos);
        dummy.rotation.copy(p.rot);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        pMesh.setMatrixAt(i, dummy.matrix);
        pMesh.setColorAt(i, p.color);
      }
      pMesh.instanceMatrix.needsUpdate = true;
      if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
    }

    // Update parabolic flying rent coins
    const cMesh = coinMeshRef.current;
    if (cMesh) {
      for (let i = 0; i < MAX_COINS; i++) {
        const c = coins[i];
        if (!c.active) {
          dummy.position.set(0, -20, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          cMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        c.age += delta;
        const tRaw = (c.age - c.delay) / c.duration;
        if (tRaw < 0) {
          dummy.position.set(0, -20, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          cMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        if (tRaw >= 1) {
          c.active = false;
          dummy.position.set(0, -20, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          cMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        // Smooth ease-in-out along XZ + pure parabolic vertical arc
        const t = tRaw < 0.5 ? 2 * tRaw * tRaw : 1 - Math.pow(-2 * tRaw + 2, 2) / 2;
        const arcY = 4 * tRaw * (1 - tRaw) * c.arcHeight;
        dummy.position.set(
          THREE.MathUtils.lerp(c.from.x, c.to.x, t),
          THREE.MathUtils.lerp(c.from.y, c.to.y, t) + arcY,
          THREE.MathUtils.lerp(c.from.z, c.to.z, t),
        );
        dummy.rotation.set(Math.PI / 2, tRaw * Math.PI * 5, 0);
        const s = 0.24 * (1 - Math.abs(tRaw - 0.5) * 0.4);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        cMesh.setMatrixAt(i, dummy.matrix);
      }
      cMesh.instanceMatrix.needsUpdate = true;
    }

    // Expanding celebratory shockwave ring on tile
    const ring = shockRingRef.current;
    if (ring) {
      if (shockState.current.active) {
        shockState.current.age += delta;
        const frac = shockState.current.age / 0.65;
        if (frac >= 1) {
          shockState.current.active = false;
          ring.visible = false;
        } else {
          ring.visible = true;
          const ease = 1 - Math.pow(1 - frac, 3);
          const sc = 0.4 + ease * 1.45;
          ring.position.set(shockState.current.x, BOARD_THICKNESS / 2 + 0.035, shockState.current.z);
          ring.scale.set(sc, sc, 1);
          const mat = ring.material as THREE.MeshBasicMaterial;
          mat.color.set(shockState.current.color);
          mat.opacity = (1 - frac) * 0.85;
        }
      } else {
        ring.visible = false;
      }
    }
  });

  return (
    <group>
      {/* Instanced confetti & dust puffs */}
      <instancedMesh ref={particleMeshRef} args={[undefined, undefined, MAX_PARTICLES]} castShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial roughness={0.3} metalness={0.1} />
      </instancedMesh>

      {/* Instanced spinning golden rent coins */}
      <instancedMesh ref={coinMeshRef} args={[undefined, undefined, MAX_COINS]} castShadow>
        <cylinderGeometry args={[1, 1, 0.28, 16]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#f59e0b"
          emissiveIntensity={0.3}
          metalness={0.7}
          roughness={0.22}
        />
      </instancedMesh>

      {/* Celebratory tile ripple ring */}
      <mesh ref={shockRingRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.45, 0.65, 28]} />
        <meshBasicMaterial color="#fbbf24" transparent opacity={0.8} depthWrite={false} />
      </mesh>
    </group>
  );
}
