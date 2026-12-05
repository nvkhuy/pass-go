/**
 * Maps DOM client pointer coordinates into Normalized Device Coordinates [-1, 1]
 * for the R3F canvas, accounting for the 90-degree forced-landscape CSS rotation
 * used on portrait mobile browsers (such as iPhone Safari).
 *
 * When `viewRotated` is true:
 * - The app root is sized to width = viewportHeight, height = viewportWidth,
 *   rotated +90deg clockwise so the top of the game sits on the phone's left edge
 *   (or -90deg CCW? Let's make the exact CSS transform match!).
 *
 * Specifically, with CSS:
 *   width: 100dvh; height: 100dvw;
 *   transform-origin: top left;
 *   transform: rotate(90deg) translateY(-100%);
 *
 * Under that CSS transform, for a portrait viewport of width W (visual height)
 * and height H (visual width):
 *   - Physical screen point (clientX, clientY) where x in [0, W], y in [0, H]:
 *     - Game-local X (left -> right across game width H) = clientY
 *     - Game-local Y (top -> bottom across game height W) = W - clientX
 *   - Therefore in WebGL NDC (ndcX in [-1, +1] left->right, ndcY in [+1, -1] top->bottom):
 *     - ndcX = (clientY / H) * 2 - 1
 *     - ndcY = ((clientX / W) * 2 - 1)   (Wait: gameTop is clientX = W => ndcY = +1; gameBottom is clientX = 0 => ndcY = -1!)
 *
 * Let's verify all 4 corners:
 * - Physical top-right (clientX = W, clientY = 0) = Game top-left -> ndcX = -1, ndcY = +1
 * - Physical bottom-right (clientX = W, clientY = H) = Game top-right -> ndcX = +1, ndcY = +1
 * - Physical top-left (clientX = 0, clientY = 0) = Game bottom-left -> ndcX = -1, ndcY = -1
 * - Physical bottom-left (clientX = 0, clientY = H) = Game bottom-right -> ndcX = +1, ndcY = -1
 * - Center (clientX = W/2, clientY = H/2) = Game center -> ndcX = 0, ndcY = 0
 */
export function computeCanvasPointerNdc(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  viewRotated: boolean,
): { x: number; y: number } {
  const w = Math.max(rect.width, 1);
  const h = Math.max(rect.height, 1);
  const relX = clientX - rect.left;
  const relY = clientY - rect.top;

  if (!viewRotated) {
    return {
      x: (relX / w) * 2 - 1,
      y: -(relY / h) * 2 + 1,
    };
  }

  return {
    x: (relY / h) * 2 - 1,
    y: (relX / w) * 2 - 1,
  };
}
