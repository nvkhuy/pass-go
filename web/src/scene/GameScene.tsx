import { useEffect, useState } from 'react';
import { Canvas, events as r3fEvents, useThree } from '@react-three/fiber';
import { Environment, Lightformer, PerformanceMonitor } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import { Board3D } from './Board3D';
import { Buildings3D } from './Buildings3D';
import { Characters3D, ResultsPodium3D } from './Characters3D';
import { Dice3D } from './Dice3D';
import { CardFlip3D } from './CardFlip3D';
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
        camera={{ position: [0, 13.8, 12.2], fov: 44, near: 0.1, far: 100 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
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
        <color attach="background" args={['#091422']} />
        <fog attach="fog" args={['#091422', 26, 48]} />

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

        {/* Lighting: one soft shadow-casting directional sun + warm/cool hemisphere fill */}
        <hemisphereLight args={['#e0f2fe', '#1e293b', 0.65]} />
        <ambientLight intensity={0.28} />
        <directionalLight
          position={[9, 16, 10]}
          intensity={1.9}
          castShadow
          shadow-mapSize={[shadowSize, shadowSize]}
          shadow-camera-left={-9}
          shadow-camera-right={9}
          shadow-camera-top={9}
          shadow-camera-bottom={-9}
          shadow-camera-near={2}
          shadow-camera-far={38}
          shadow-bias={-0.0004}
        />

        {qualityTier !== 'low' && (
          <Environment resolution={64} environmentIntensity={0.4}>
            <Lightformer
              form="ring"
              intensity={2}
              position={[0, 10, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              scale={16}
              color="#fef3c7"
            />
            <Lightformer
              form="rect"
              intensity={1.5}
              position={[10, 5, 10]}
              scale={[10, 6, 1]}
              color="#bae6fd"
            />
            <Lightformer
              form="rect"
              intensity={1.1}
              position={[-10, 4, -8]}
              scale={[10, 6, 1]}
              color="#fde68a"
            />
          </Environment>
        )}

        <Board3D />
        {screen !== 'results' && (
          <>
            <Buildings3D />
            <Characters3D />
            <Dice3D />
            <CardFlip3D />
          </>
        )}
        {screen === 'results' && <ResultsPodium3D />}

        <CameraRig />
        <BatterySaverDriver enabled={batterySaver && !tabHidden} />

        {qualityTier === 'high' && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur luminanceThreshold={1.1} intensity={0.35} />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  );
}
