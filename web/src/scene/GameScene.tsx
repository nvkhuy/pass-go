import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { Canvas, events as r3fEvents, useThree } from '@react-three/fiber';
import { Environment, Lightformer, PerformanceMonitor } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import { Board3D } from './Board3D';
import { DioramaWorld3D } from './DioramaWorld3D';
import { Buildings3D } from './Buildings3D';
import { Characters3D, ResultsPodium3D } from './Characters3D';
import { Dice3D } from './Dice3D';
import { CardFlip3D } from './CardFlip3D';
import { Effects3D } from './Effects3D';
import { CameraRig } from './CameraRig';
import { computeCanvasPointerNdc } from './rotatedPointer';
import { useGameStore } from '../store/gameStore';

function BatterySaverDriver({ enabled }: { enabled: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => invalidate(), 33); // ~30 fps cap
    return () => clearInterval(id);
  }, [enabled, invalidate]);
  return null;
}

function detectWebGL2(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    return gl !== null;
  } catch {
    return false;
  }
}

export function GameScene() {
  const screen = useGameStore((s) => s.screen);
  const qualityTier = useGameStore((s) => s.qualityTier);
  const batterySaver = useGameStore((s) => s.batterySaver);
  const setQualityTier = useGameStore((s) => s.setQualityTier);
  const setWebglSupported = useGameStore((s) => s.setWebglSupported);
  const [tabHidden, setTabHidden] = useState(false);
  const [contextKey, setContextKey] = useState(0);

  useEffect(() => {
    setWebglSupported(detectWebGL2());
  }, [setWebglSupported]);

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const dpr: [number, number] =
    qualityTier === 'low' ? [1, 1] : qualityTier === 'medium' ? [1, 1.5] : [1, 2];
  const shadowSize = qualityTier === 'low' ? 1024 : 2048;

  return (
    <div className="h-full w-full">
      <Canvas
        key={contextKey}
        shadows="percentage"
        dpr={dpr}
        frameloop={tabHidden ? 'never' : batterySaver ? 'demand' : 'always'}
        camera={{ position: [12.2, 14.4, 12.2], fov: 38, near: 0.1, far: 140 }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
        }}
        events={(store) => ({
          ...r3fEvents(store),
          compute: (event, state) => {
            const rect = state.gl.domElement.getBoundingClientRect();
            const rotated = useGameStore.getState().viewRotated;
            const { x, y } = computeCanvasPointerNdc(event.clientX, event.clientY, rect, rotated);
            state.pointer.set(x, y);
            state.raycaster.setFromCamera(state.pointer, state.camera);
          },
        })}
        onCreated={({ gl }) => {
          const canvas = gl.domElement;
          const onLost = (e: Event) => {
            e.preventDefault();
          };
          const onRestored = () => {
            setContextKey((k) => k + 1);
          };
          canvas.addEventListener('webglcontextlost', onLost, false);
          canvas.addEventListener('webglcontextrestored', onRestored, false);
        }}
      >
        {/* Bright sunny coastal sky backdrop & soft distant turquoise horizon mist */}
        <color attach="background" args={['#5cc5f2']} />
        <fog attach="fog" args={['#8be0f7', 38, 92]} />

        <PerformanceMonitor
          onDecline={() => {
            if (qualityTier === 'high') setQualityTier('medium');
            else if (qualityTier === 'medium') setQualityTier('low');
          }}
          onIncline={() => {
            if (qualityTier === 'low' && !useGameStore.getState().isMobile) {
              setQualityTier('medium');
            }
          }}
        />

        {/* Sunlit miniature diorama lighting: warm golden sun + bright sky/terracotta bounce + crisp cool rim */}
        <hemisphereLight args={['#dff6ff', '#e0a978', 1.1]} />
        <ambientLight intensity={0.28} color="#fff7eb" />
        <directionalLight
          position={[14, 24, 9]}
          intensity={2.25}
          color="#fff6e0"
          castShadow
          shadow-mapSize={[shadowSize, shadowSize]}
          shadow-camera-left={-15}
          shadow-camera-right={15}
          shadow-camera-top={15}
          shadow-camera-bottom={-15}
          shadow-camera-near={4}
          shadow-camera-far={54}
          shadow-bias={-0.00025}
          shadow-normalBias={0.03}
        />
        <directionalLight position={[-12, 11, -10]} intensity={0.55} color="#a5e8ff" />

        {qualityTier !== 'low' && (
          <Environment resolution={64} environmentIntensity={0.62}>
            <Lightformer
              form="ring"
              intensity={2.4}
              position={[4, 12, 4]}
              rotation={[Math.PI / 2, 0, 0]}
              scale={18}
              color="#fff8dc"
            />
            <Lightformer
              form="rect"
              intensity={1.6}
              position={[12, 6, 12]}
              scale={[12, 8, 1]}
              color="#c8f0ff"
            />
            <Lightformer
              form="rect"
              intensity={1.2}
              position={[-12, 5, -10]}
              scale={[12, 8, 1]}
              color="#fde68a"
            />
          </Environment>
        )}

        <DioramaWorld3D />
        <Board3D />
        {screen !== 'results' && (
          <>
            <Buildings3D />
            <Characters3D />
            <Dice3D />
            <CardFlip3D />
            <Effects3D />
          </>
        )}
        {screen === 'results' && <ResultsPodium3D />}

        <CameraRig />
        <BatterySaverDriver enabled={batterySaver && !tabHidden} />

        {qualityTier === 'high' && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur luminanceThreshold={1.15} intensity={0.24} />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  );
}
