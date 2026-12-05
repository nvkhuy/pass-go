import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/gameStore';

function createCardFaceTexture(deck: 'FORTUNE' | 'TREASURY', title: string, text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  const accent = deck === 'FORTUNE' ? '#f59e0b' : '#2563eb';
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, 512, 320);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 512, 68);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 310);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText(deck === 'FORTUNE' ? '✦ FORTUNE' : '❖ TREASURY', 256, 36);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(title, 256, 118);

  // Word-wrap card body text
  ctx.fillStyle = '#334155';
  ctx.font = '20px system-ui, sans-serif';
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 430 && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.forEach((ln, i) => ctx.fillText(ln, 256, 170 + i * 28));

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function CardFlip3D() {
  const activeCard = useGameStore((s) => s.activeCardEvent);
  const meshRef = useRef<THREE.Mesh>(null);
  const progressRef = useRef(0);

  const faceTex = useMemo(() => {
    if (!activeCard) return null;
    return createCardFaceTexture(activeCard.deck, activeCard.title, activeCard.text);
  }, [activeCard]);

  useEffect(() => {
    progressRef.current = 0;
    return () => {
      faceTex?.dispose();
    };
  }, [faceTex]);

  useFrame((state, delta) => {
    if (!meshRef.current || !activeCard) return;
    progressRef.current = Math.min(1, progressRef.current + delta * 1.4);
    const p = progressRef.current;

    const startX = activeCard.deck === 'FORTUNE' ? -2.5 : 2.5;
    const startZ = activeCard.deck === 'FORTUNE' ? -2.5 : 2.5;
    const ease = 1 - Math.pow(1 - Math.min(1, p * 2.2), 3);

    meshRef.current.position.set(
      THREE.MathUtils.lerp(startX, 0, ease),
      THREE.MathUtils.lerp(0.5, 3.6, ease),
      THREE.MathUtils.lerp(startZ, 1.4, ease),
    );
    // Face the camera as it rises
    meshRef.current.lookAt(state.camera.position);
  });

  if (!activeCard || !faceTex) return null;

  return (
    <mesh ref={meshRef} castShadow>
      <boxGeometry args={[2.8, 1.75, 0.04]} />
      <meshStandardMaterial map={faceTex} roughness={0.35} />
    </mesh>
  );
}
