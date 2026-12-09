export type DustListener = (x: number, y: number, z: number, color?: string) => void;

const dustListeners = new Set<DustListener>();

export function subscribeLandingDust(fn: DustListener): () => void {
  dustListeners.add(fn);
  return () => {
    dustListeners.delete(fn);
  };
}

export function emitLandingDust(x: number, y: number, z: number, color = '#fffbeb') {
  dustListeners.forEach((fn) => fn(x, y, z, color));
}
