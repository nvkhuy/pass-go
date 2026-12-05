import { useEffect, useRef, type ComponentRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { TILE_TRANSFORMS } from './boardCoords';
import { useGameStore } from '../store/gameStore';

const OVERVIEW_POS = new THREE.Vector3(0, 13.8, 12.2);
const MOBILE_OVERVIEW_POS = new THREE.Vector3(0, 15.6, 8.6);
const TOP_DOWN_POS = new THREE.Vector3(0, 19.5, 0.01);
const CENTER_TARGET = new THREE.Vector3(0, 0, 0);

export function CameraRig() {
  const screen = useGameStore((s) => s.screen);
  const topDownCamera = useGameStore((s) => s.topDownCamera);
  const isMobile = useGameStore((s) => s.isMobile);
  const activeAnim = useGameStore((s) => s.activeAnim);

  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera, gl } = useThree();
  const desiredTarget = useRef(new THREE.Vector3(0, 0, 0));
  const desiredPos = useRef(OVERVIEW_POS.clone());
  const userInteracting = useRef(false);

  // Keyboard arrow keys orbit the camera
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        !controlsRef.current
      ) {
        return;
      }
      const ctrl = controlsRef.current;
      const step = 0.14;
      if (e.key === 'ArrowLeft') {
        ctrl.setAzimuthalAngle(ctrl.getAzimuthalAngle() - step);
      } else if (e.key === 'ArrowRight') {
        ctrl.setAzimuthalAngle(ctrl.getAzimuthalAngle() + step);
      } else if (e.key === 'ArrowUp') {
        ctrl.setPolarAngle(Math.max(0.15, ctrl.getPolarAngle() - step));
      } else if (e.key === 'ArrowDown') {
        ctrl.setPolarAngle(Math.min(1.25, ctrl.getPolarAngle() + step));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Double-tap / double-click resets camera smoothly
  useEffect(() => {
    const dom = gl.domElement;
    const onDblClick = () => {
      userInteracting.current = false;
      desiredTarget.current.copy(CENTER_TARGET);
      desiredPos.current.copy(
        topDownCamera ? TOP_DOWN_POS : isMobile ? MOBILE_OVERVIEW_POS : OVERVIEW_POS,
      );
    };
    dom.addEventListener('dblclick', onDblClick);
    return () => dom.removeEventListener('dblclick', onDblClick);
  }, [gl, topDownCamera, isMobile]);

  useFrame((state, delta) => {
    const ctrl = controlsRef.current;

    // Home / Lobby screen: gentle showcase turntable around the 3D board
    if (screen === 'home' || screen === 'lobby') {
      const t = state.clock.elapsedTime * 0.16;
      camera.position.set(Math.sin(t) * 14.5, 11.5, Math.cos(t) * 14.5);
      camera.lookAt(0, 0, 0);
      if (ctrl) {
        ctrl.target.set(0, 0, 0);
        ctrl.update();
      }
      return;
    }

    if (screen === 'results') {
      const t = state.clock.elapsedTime * 0.25;
      camera.position.lerp(
        new THREE.Vector3(Math.sin(t) * 2.2, 3.8, 7.2),
        Math.min(1, delta * 3),
      );
      if (ctrl) {
        ctrl.target.lerp(new THREE.Vector3(0, 1.4, 0), Math.min(1, delta * 4));
        ctrl.update();
      }
      return;
    }

    // Active game camera: follow moving token, else ease back to chosen overview/top-down
    if (activeAnim?.event.type === 'TOKEN_MOVED') {
      const dest = TILE_TRANSFORMS[activeAnim.event.to];
      desiredTarget.current.set(dest.x * 0.45, 0.2, dest.z * 0.45);
      if (!topDownCamera) {
        desiredPos.current.set(dest.x * 0.55, 10.6, dest.z * 0.55 + 8.8);
      }
    } else {
      desiredTarget.current.copy(CENTER_TARGET);
      desiredPos.current.copy(
        topDownCamera ? TOP_DOWN_POS : isMobile ? MOBILE_OVERVIEW_POS : OVERVIEW_POS,
      );
    }

    if (!userInteracting.current) {
      camera.position.lerp(desiredPos.current, Math.min(1, delta * 2.8));
      if (ctrl) {
        ctrl.target.lerp(desiredTarget.current, Math.min(1, delta * 3.5));
      }
    }
    ctrl?.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={6.5}
      maxDistance={25}
      minPolarAngle={0.05}
      maxPolarAngle={1.25}
      onStart={() => {
        userInteracting.current = true;
      }}
      onEnd={() => {
        // Keep user's custom orbit until a move or double-tap resets
      }}
    />
  );
}
