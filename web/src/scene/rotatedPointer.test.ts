import { describe, expect, it } from 'vitest';
import { computeCanvasPointerNdc } from './rotatedPointer';

describe('computeCanvasPointerNdc', () => {
  const rect = { left: 0, top: 0, width: 400, height: 800 };

  it('maps normal unrotated corners and center accurately', () => {
    expect(computeCanvasPointerNdc(0, 0, rect, false)).toEqual({ x: -1, y: 1 });
    expect(computeCanvasPointerNdc(400, 0, rect, false)).toEqual({ x: 1, y: 1 });
    expect(computeCanvasPointerNdc(0, 800, rect, false)).toEqual({ x: -1, y: -1 });
    expect(computeCanvasPointerNdc(400, 800, rect, false)).toEqual({ x: 1, y: -1 });
    expect(computeCanvasPointerNdc(200, 400, rect, false)).toEqual({ x: 0, y: 0 });
  });

  it('maps rotated 90-degree mobile fallback for all four corners and center', () => {
    // Physical top-right (W, 0) -> game top-left (-1, +1)
    expect(computeCanvasPointerNdc(400, 0, rect, true)).toEqual({ x: -1, y: 1 });
    // Physical bottom-right (W, H) -> game top-right (+1, +1)
    expect(computeCanvasPointerNdc(400, 800, rect, true)).toEqual({ x: 1, y: 1 });
    // Physical top-left (0, 0) -> game bottom-left (-1, -1)
    expect(computeCanvasPointerNdc(0, 0, rect, true)).toEqual({ x: -1, y: -1 });
    // Physical bottom-left (0, H) -> game bottom-right (+1, -1)
    expect(computeCanvasPointerNdc(0, 800, rect, true)).toEqual({ x: 1, y: -1 });
    // Center -> (0, 0)
    expect(computeCanvasPointerNdc(200, 400, rect, true)).toEqual({ x: 0, y: 0 });
  });
});
