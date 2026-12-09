import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/gameStore';

function createCardFrontTexture(deck: 'FORTUNE' | 'TREASURY', title: string, text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 400;
  const ctx = canvas.getContext('2d')!;

  const isFortune = deck === 'FORTUNE';
  const accent = isFortune ? '#f97316' : '#0284c7';
  const accentDark = isFortune ? '#ea580c' : '#0369a1';
  const fontFamily = '"Fredoka", "Nunito", system-ui, sans-serif';

  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, 640, 400);

  // Outer colorful card frame
  ctx.strokeStyle = accent;
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, 622, 382);

  // Top header ribbon
  const grad = ctx.createLinearGradient(0, 0, 0, 94);
  grad.addColorStop(0, accent);
  grad.addColorStop(1, accentDark);
  ctx.fillStyle = grad;
  ctx.fillRect(16, 16, 608, 82);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 36px ${fontFamily}`;
  ctx.fillText(isFortune ? '?  FORTUNE' : 'TREASURY VAULT', 320, 58);

  // Card title
  ctx.fillStyle = '#0f172a';
  ctx.font = `900 34px ${fontFamily}`;
  ctx.fillText(title, 320, 152);

  // Divider accent bar
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(240, 182, 160, 6, 3);
  ctx.fill();

  // Word-wrapped card body
  ctx.fillStyle = '#334155';
  ctx.font = `700 26px ${fontFamily}`;
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 540 && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.forEach((ln, i) => ctx.fillText(ln, 320, 234 + i * 36));

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCardBackTexture(deck: 'FORTUNE' | 'TREASURY') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  const isFortune = deck === 'FORTUNE';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 320);

  ctx.fillStyle = isFortune ? '#f97316' : '#0284c7';
  ctx.beginPath();
  ctx.roundRect(16, 16, 480, 288, 22);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(32, 32, 448, 256, 14);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 156px "Fredoka", "Nunito", system-ui, sans-serif';
  ctx.fillText(isFortune ? '?' : '$', 256, 168);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function CardFlip3D() {
  const activeCard = useGameStore((s) => s.activeCardEvent);
  const groupRef = useRef<THREE.Group>(null);
  const flipRef = useRef<THREE.Group>(null);
  const progressRef = useRef(0);

  const materials = useMemo(() => {
    if (!activeCard) return null;
    const frontTex = createCardFrontTexture(activeCard.deck, activeCard.title, activeCard.text);
    const backTex = createCardBackTexture(activeCard.deck);
    const edgeMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 });
    const frontMat = new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.28 });
    const backMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.28 });
    // BoxGeometry faces: +X, -X, +Y, -Y, +Z (front), -Z (back)
    return {
      list: [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, backMat],
      dispose: () => {
        frontTex.dispose();
        backTex.dispose();
        edgeMat.dispose();
        frontMat.dispose();
        backMat.dispose();
      },
    };
  }, [activeCard]);

  useEffect(() => {
    progressRef.current = 0;
    return () => {
      materials?.dispose();
    };
  }, [materials]);

  useFrame((state, delta) => {
    if (!groupRef.current || !flipRef.current || !activeCard) return;
    progressRef.current = Math.min(1, progressRef.current + delta * 1.45);
    const p = progressRef.current;

    // Fortune launches from bottom plaza (+2.35, +2.35); Treasury from top plaza (-2.35, -2.35)
    const startX = activeCard.deck === 'FORTUNE' ? 2.35 : -2.35;
    const startZ = activeCard.deck === 'FORTUNE' ? 2.35 : -2.35;
    const ease = 1 - Math.pow(1 - Math.min(1, p * 2.1), 3);

    groupRef.current.position.set(
      THREE.MathUtils.lerp(startX, 1.4, ease),
      THREE.MathUtils.lerp(0.6, 4.2, ease),
      THREE.MathUtils.lerp(startZ, 1.4, ease),
    );
    groupRef.current.lookAt(state.camera.position);

    // Smooth 180° reveal flip from back to front as card rises
    const flipProgress = Math.min(1, p * 2.4);
    const flipEase = 1 - Math.pow(1 - flipProgress, 3);
    flipRef.current.rotation.y = (1 - flipEase) * Math.PI;
  });

  if (!activeCard || !materials) return null;

  return (
    <group ref={groupRef}>
      <group ref={flipRef}>
        <mesh material={materials.list} castShadow>
          <boxGeometry args={[3.2, 2.0, 0.06]} />
        </mesh>
      </group>
    </group>
  );
}
