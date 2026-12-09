import { useEffect, useRef, type ComponentRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { TILE_TRANSFORMS } from './boardCoords';
import { useGameStore } from '../store/gameStore';

// Isometric 45° corner framing shifted slightly upward so Pass Go & bottom tokens clear the HUD dock cleanly.
const OVERVIEW_POS = new THREE.Vector3(12.2, 14.4, 12.2);
const MOBILE_OVERVIEW_POS = new THREE.Vector3(13.2, 16.0, 13.2);
const TOP_DOWN_POS = new THREE.Vector3(1.15, 22.8, 1.15);
const CENTER_TARGET = new THREE.Vector3(0.55, 0, 0.55);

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
        ctrl.setPolarAngle(Math.min(1.18, ctrl.getPolarAngle() + step));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Reset manual orbit lock whenever the user toggles Top-Down / Orbit mode
  useEffect(() => {
    userInteracting.current = false;
  }, [topDownCamera]);

  // Double-tap / double-click resets camera smoothly to isometric corner view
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

    // Home / Lobby screen: gentle sunny showcase orbit around the Veridian Bay diorama
    if (screen === 'home' || screen === 'lobby') {
      const t = Math.PI / 4 + Math.sin(state.clock.elapsedTime * 0.18) * 0.42;
      camera.position.set(Math.sin(t) * 16.5, 13.0, Math.cos(t) * 16.5);
      camera.lookAt(0, -0.3, 0);
      if (ctrl) {
        ctrl.target.set(0, -0.3, 0);
        ctrl.update();
      }
      return;
    }

    if (screen === 'results') {
      const t = Math.PI / 4 + Math.sin(state.clock.elapsedTime * 0.35) * 0.3;
      camera.position.lerp(
        new THREE.Vector3(Math.sin(t) * 7.8, 4.4, Math.cos(t) * 7.8),
        Math.min(1, delta * 3),
      );
      if (ctrl) {
        ctrl.target.lerp(new THREE.Vector3(0, 1.45, 0), Math.min(1, delta * 4));
        ctrl.update();
      }
      return;
    }

    // Active game camera: Disney staging — frame moving tokens & celebratory tile events gently
    const ev = activeAnim?.event;
    if (ev?.type === 'TOKEN_MOVED') {
      const dest = TILE_TRANSFORMS[ev.to];
      desiredTarget.current.set(dest.x * 0.36 + 0.3, 0.15, dest.z * 0.36 + 0.3);
      if (!topDownCamera) {
        desiredPos.current.set(dest.x * 0.4 + 10.2, 11.8, dest.z * 0.4 + 10.2);
      }
    } else if (
      ev?.type === 'PROPERTY_BOUGHT' ||
      ev?.type === 'BUILDING_BUILT' ||
      ev?.type === 'AUCTION_WON' ||
      ev?.type === 'SENT_TO_JAIL'
    ) {
      const tileIdx = ev.type === 'SENT_TO_JAIL' ? 10 : ev.tile;
      const dest = TILE_TRANSFORMS[tileIdx];
      desiredTarget.current.set(dest.x * 0.42 + 0.25, 0.2, dest.z * 0.42 + 0.25);
      if (!topDownCamera) {
        desiredPos.current.set(dest.x * 0.45 + 9.6, 11.0, dest.z * 0.45 + 9.6);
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
      minDistance={7.5}
      maxDistance={28}
      minPolarAngle={0.08}
      maxPolarAngle={1.18}
      onStart={() => {
        userInteracting.current = true;
      }}
      onEnd={() => {
        // Keep user's custom orbit until double-click resets
      }}
    />
  );
}
