/**
 * Attempts Android fullscreen + true landscape orientation lock on a user gesture.
 * Gracefully falls back (no error thrown) on iPhone Safari or desktop browsers.
 */
export async function requestLandscapeLock(): Promise<boolean> {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  if (!coarse) return false;

  try {
    const el = document.documentElement;
    if (el.requestFullscreen) {
      await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
    }
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (o: string) => Promise<void>;
    };
    if (orientation?.lock) {
      await orientation.lock('landscape');
      return true;
    }
  } catch {
    // Expected on iPhone Safari where orientation.lock is unsupported -> CSS fallback takes over
  }
  return false;
}
