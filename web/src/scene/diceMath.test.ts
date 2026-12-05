import { describe, expect, it } from 'vitest';
import { quaternionForFaceUp, topFaceForQuaternion } from './diceMath';

describe('diceMath rigged orientation', () => {
  it('lands every face from 1 to 6 strictly face up across yaw rotations', () => {
    const yaws = [0, 0.35, Math.PI / 2, Math.PI, 4.7, 5.9];
    for (let face = 1; face <= 6; face++) {
      for (const yaw of yaws) {
        const q = quaternionForFaceUp(face, yaw);
        expect(topFaceForQuaternion(q)).toBe(face);
      }
    }
  });
});
