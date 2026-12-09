import { useEffect, useState, type ReactNode } from 'react';
import { useGameStore } from '../store/gameStore';
import { en } from '../i18n/en';
import { requestLandscapeLock } from './orientation';

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isStandalone =
    typeof window !== 'undefined' &&
    window.matchMedia('(display-mode: standalone)').matches;
  return isIos && !isStandalone;
}

export function MobileShell({ children }: { children: ReactNode }) {
  const viewRotated = useGameStore((s) => s.viewRotated);
  const showRotateHint = useGameStore((s) => s.showRotateHint);
  const dismissRotateHint = useGameStore((s) => s.dismissRotateHint);
  const isFullscreen = useGameStore((s) => s.isFullscreen);
  const isMobile = useGameStore((s) => s.isMobile);
  const screen = useGameStore((s) => s.screen);
  const webglSupported = useGameStore((s) => s.webglSupported);
  const setViewportFlags = useGameStore((s) => s.setViewportFlags);

  const [showIosA2hs, setShowIosA2hs] = useState(
    () =>
      isIosSafari() &&
      typeof localStorage !== 'undefined' &&
      !localStorage.getItem('pass-go-a2hs-dismissed'),
  );

  useEffect(() => {
    const update = () => {
      const portrait = window.matchMedia('(orientation: portrait)').matches;
      const coarse = window.matchMedia('(pointer: coarse)').matches;
      const small = Math.min(window.innerWidth, window.innerHeight) <= 500;
      const mobile = coarse || small;
      const fs = Boolean(document.fullscreenElement);
      setViewportFlags({
        viewRotated: portrait && coarse,
        isFullscreen: fs,
        isMobile: mobile,
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    document.addEventListener('fullscreenchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      document.removeEventListener('fullscreenchange', update);
    };
  }, [setViewportFlags]);

  useEffect(() => {
    if (screen !== 'game') return;
    let sentinel: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    const acquire = async () => {
      try {
        if (nav.wakeLock) {
          sentinel = await nav.wakeLock.request('screen');
        }
      } catch {
        // ignore if denied or unsupported
      }
    };
    void acquire();
    return () => {
      void sentinel?.release();
    };
  }, [screen]);

  if (!webglSupported) {
    return (
      <div className="flex h-dvh w-dvw items-center justify-center bg-sky-400 p-6 text-center text-slate-800">
        <div className="toy-panel max-w-md rounded-3xl p-6">
          <h1 className="font-display text-2xl font-black text-rose-600">
            {en.webglUnsupported.title}
          </h1>
          <p className="mt-3 text-sm font-bold text-slate-600">{en.webglUnsupported.body}</p>
        </div>
      </div>
    );
  }

  const rootStyle: React.CSSProperties = viewRotated
    ? {
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100dvh',
        height: '100dvw',
        transformOrigin: 'top left',
        transform: 'rotate(90deg) translateY(-100%)',
        overflow: 'hidden',
      }
    : {
        position: 'relative',
        width: '100dvw',
        height: '100dvh',
        overflow: 'hidden',
      };

  return (
    <div style={rootStyle} data-view-rotated={viewRotated ? 'true' : 'false'}>
      {children}

      {showRotateHint && (
        <div className="toy-pill fixed top-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-1.5 text-xs font-extrabold text-amber-800">
          <span>{en.mobile.turnPhone}</span>
          <button type="button" onClick={dismissRotateHint} className="font-black text-slate-400">
            ✕
          </button>
        </div>
      )}

      {isMobile && !isFullscreen && screen === 'game' && !isIosSafari() && (
        <button
          type="button"
          onClick={() => void requestLandscapeLock()}
          className="toy-pill fixed bottom-3 left-1/2 z-40 -translate-x-1/2 rounded-full px-3.5 py-1 text-[11px] font-extrabold text-sky-700"
        >
          {en.mobile.tapFullscreen}
        </button>
      )}

      {showIosA2hs && screen === 'home' && (
        <div className="toy-pill fixed bottom-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-2xl px-3.5 py-2 text-[11px] font-bold text-sky-800">
          <span>{en.mobile.addToHome}</span>
          <button
            type="button"
            onClick={() => {
              localStorage.setItem('pass-go-a2hs-dismissed', '1');
              setShowIosA2hs(false);
            }}
            className="font-black text-slate-400"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
