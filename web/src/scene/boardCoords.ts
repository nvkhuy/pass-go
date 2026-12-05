/**
 * World-space layout for the 40-tile Veridian Bay board.
 *
 * Board sits in the XZ plane centered at (0, 0, 0).
 * Total board footprint: 13.0 x 13.0 units (corner tiles 1.7 x 1.7, side tiles 1.066 x 1.7).
 * Tile 0 (Pass Go) is bottom-right (+X, +Z), going clockwise around the board:
 *   0..10  : Bottom edge (+Z), right to left (+X -> -X)
 *   10..20 : Left edge (-X), bottom to top (+Z -> -Z)
 *   20..30 : Top edge (-Z), left to right (-X -> +X)
 *   30..40 : Right edge (+X), top to bottom (-Z -> +Z)
 */
export const BOARD_SIZE = 13.0;
export const BOARD_THICKNESS = 0.45;
export const CORNER_SIZE = 1.7;
export const SIDE_WIDTH = (BOARD_SIZE - 2 * CORNER_SIZE) / 9; // ~1.0667
export const SIDE_DEPTH = CORNER_SIZE;

export interface TileTransform {
  index: number;
  x: number;
  z: number;
  width: number;
  depth: number;
  /** Y rotation (radians) so the colour band faces toward the board center */
  rotationY: number;
  isCorner: boolean;
  edge: 'bottom' | 'left' | 'top' | 'right';
}

const HALF = BOARD_SIZE / 2;
const INNER_EDGE = HALF - CORNER_SIZE / 2;

export const TILE_TRANSFORMS: TileTransform[] = Array.from({ length: 40 }, (_, i) => {
  if (i === 0) {
    return {
      index: 0,
      x: INNER_EDGE,
      z: INNER_EDGE,
      width: CORNER_SIZE,
      depth: CORNER_SIZE,
      rotationY: 0,
      isCorner: true,
      edge: 'bottom',
    };
  }
  if (i < 10) {
    const step = i - 1;
    const x = HALF - CORNER_SIZE - (step + 0.5) * SIDE_WIDTH;
    return {
      index: i,
      x,
      z: INNER_EDGE,
      width: SIDE_WIDTH,
      depth: SIDE_DEPTH,
      rotationY: 0,
      isCorner: false,
      edge: 'bottom',
    };
  }
  if (i === 10) {
    return {
      index: 10,
      x: -INNER_EDGE,
      z: INNER_EDGE,
      width: CORNER_SIZE,
      depth: CORNER_SIZE,
      rotationY: Math.PI / 2,
      isCorner: true,
      edge: 'left',
    };
  }
  if (i < 20) {
    const step = i - 11;
    const z = HALF - CORNER_SIZE - (step + 0.5) * SIDE_WIDTH;
    return {
      index: i,
      x: -INNER_EDGE,
      z,
      width: SIDE_WIDTH,
      depth: SIDE_DEPTH,
      rotationY: -Math.PI / 2,
      isCorner: false,
      edge: 'left',
    };
  }
  if (i === 20) {
    return {
      index: 20,
      x: -INNER_EDGE,
      z: -INNER_EDGE,
      width: CORNER_SIZE,
      depth: CORNER_SIZE,
      rotationY: Math.PI,
      isCorner: true,
      edge: 'top',
    };
  }
  if (i < 30) {
    const step = i - 21;
    const x = -HALF + CORNER_SIZE + (step + 0.5) * SIDE_WIDTH;
    return {
      index: i,
      x,
      z: -INNER_EDGE,
      width: SIDE_WIDTH,
      depth: SIDE_DEPTH,
      rotationY: Math.PI,
      isCorner: false,
      edge: 'top',
    };
  }
  if (i === 30) {
    return {
      index: 30,
      x: INNER_EDGE,
      z: -INNER_EDGE,
      width: CORNER_SIZE,
      depth: CORNER_SIZE,
      rotationY: -Math.PI / 2,
      isCorner: true,
      edge: 'right',
    };
  }
  const step = i - 31;
  const z = -HALF + CORNER_SIZE + (step + 0.5) * SIDE_WIDTH;
  return {
    index: i,
    x: INNER_EDGE,
    z,
    width: SIDE_WIDTH,
    depth: SIDE_DEPTH,
    rotationY: Math.PI / 2,
    isCorner: false,
    edge: 'right',
  };
});

/**
 * Computes a clean token standing position on `tileIndex` for `slot` of `totalOnTile`
 * players (up to 6 players fit in a tidy ring without clipping).
 */
export function tokenPositionOnTile(
  tileIndex: number,
  slot: number,
  totalOnTile: number,
  inJail = false,
): [number, number, number] {
  const t = TILE_TRANSFORMS[tileIndex % 40];
  const y = BOARD_THICKNESS / 2;

  if (tileIndex === 10 && inJail) {
    // Inside Detention cell (inner quadrant of tile 10)
    const angle = (slot / Math.max(totalOnTile, 1)) * Math.PI * 2;
    const r = totalOnTile > 1 ? 0.24 : 0;
    return [t.x + 0.22 + Math.cos(angle) * r, y, t.z - 0.22 + Math.sin(angle) * r];
  }

  if (totalOnTile <= 1) {
    return [t.x, y, t.z];
  }

  const radius = t.isCorner ? 0.42 : 0.3;
  const angle = (slot / totalOnTile) * Math.PI * 2 + Math.PI / 6;
  return [t.x + Math.cos(angle) * radius, y, t.z + Math.sin(angle) * radius];
}

/**
 * Computes world positions for buildings (1..4 houses or 1 hotel) along the inner
 * colour band of a street tile.
 */
export function buildingSlotPositions(
  tileIndex: number,
  count: number,
): Array<{ x: number; y: number; z: number; rotationY: number }> {
  const t = TILE_TRANSFORMS[tileIndex % 40];
  const y = BOARD_THICKNESS / 2;
  const bandOffset = SIDE_DEPTH * 0.34;
  const spread = count === 1 ? [0] : Array.from({ length: count }, (_, idx) => {
    const frac = idx / (count - 1) - 0.5;
    return frac * (SIDE_WIDTH * 0.68);
  });

  return spread.map((along) => {
    switch (t.edge) {
      case 'bottom':
        return { x: t.x + along, y, z: t.z - bandOffset, rotationY: 0 };
      case 'top':
        return { x: t.x - along, y, z: t.z + bandOffset, rotationY: Math.PI };
      case 'left':
        return { x: t.x + bandOffset, y, z: t.z + along, rotationY: -Math.PI / 2 };
      case 'right':
        return { x: t.x - bandOffset, y, z: t.z - along, rotationY: Math.PI / 2 };
    }
  });
}
