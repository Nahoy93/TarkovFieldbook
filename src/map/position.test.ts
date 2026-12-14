import { describe, expect, it } from 'vitest';
import type { MapPosition } from '../data/types.ts';
import { headingOn, newestShot, parseShot, placeShot, toPicture, type Shot } from './position.ts';

/** A turn about the vertical axis (Unity: y), as the game writes it: x, y, z, w. */
const yaw = (degrees: number): Shot['q'] => {
  const half = (degrees * Math.PI) / 360;
  return [0, Math.sin(half), 0, Math.cos(half)];
};
const plain: MapPosition = { flip: false, a: 1, b: 0, tx: 0, ty: 0, error: 0 };

describe('parseShot', () => {
  it('reads the time, the position and the rotation from a screenshot’s name', () => {
    expect(parseShot('2026-12-14[20-15]_-123.45, 6.78, 90.12_0.0, 0.70711, 0.0, 0.70711_12.34 (0).png')).toEqual({
      name: '2026-12-14[20-15]_-123.45, 6.78, 90.12_0.0, 0.70711, 0.0, 0.70711_12.34 (0).png',
      at: new Date(2026, 11, 14, 20, 15),
      x: -123.45,
      y: 6.78,
      z: 90.12,
      q: [0, 0.70711, 0, 0.70711],
    });
    // Whole numbers, tiny numbers in exponent form, and a JPEG.
    expect(parseShot('2026-01-02[03-04]_5, -6, 7_1E-05, -0.5, 2.5e-7, 0.86603_1.00 (12).JPG')).toMatchObject({ x: 5, y: -6, z: 7, q: [0.00001, -0.5, 2.5e-7, 0.86603] });
    // Without spaces, and without anything after the rotation.
    expect(parseShot('2026-01-02[03-04]_1.5,2,3_0,0,0,1.png')).toMatchObject({ x: 1.5, y: 2, z: 3, q: [0, 0, 0, 1] });
  });

  it('leaves other files alone', () => {
    for (const name of ['desktop.ini', 'notes.txt', '2026-12-14[20-15]_photo.png', '2026-12-14[20-15]_1, 2, 3_0, 0, 0, 1_x.txt', 'Screenshot 2026-12-14 201500.png']) {
      expect(parseShot(name)).toBeNull();
    }
  });
});

describe('toPicture and headingOn', () => {
  it('turns, scales, mirrors and moves a position onto the picture', () => {
    expect(toPicture(plain, 10, 20)).toEqual([10, 20]);
    expect(toPicture({ ...plain, a: 2, tx: 100, ty: 50 }, 10, 20)).toEqual([120, 90]);
    // Mirrored, as most maps are: east in the game is west on the picture.
    expect(toPicture({ ...plain, flip: true }, 10, 20)).toEqual([-10, 20]);
    // A quarter turn (b alone): the game's x runs down the picture.
    expect(toPicture({ ...plain, a: 0, b: 1 }, 10, 20)).toEqual([-20, 10]);
  });

  it('says where the player looks, on the picture', () => {
    // Forward in the game is +z: down the picture with the plain transform; +x is right.
    expect(headingOn(plain, yaw(0))).toBeCloseTo(90);
    expect(headingOn(plain, yaw(90))).toBeCloseTo(0);
    expect(headingOn(plain, yaw(-90))).toBeCloseTo(180);
    // Mirrored, looking towards +x is looking left.
    expect(Math.abs(headingOn({ ...plain, flip: true }, yaw(90))!)).toBeCloseTo(180);
    // Looking up or down tells no direction; tilted, it is the direction on the ground that counts.
    expect(headingOn(plain, [Math.SQRT1_2, 0, 0, Math.SQRT1_2])).toBeUndefined();
    const tilt = Math.PI / 12;
    const down = [Math.sin(tilt / 2), 0, 0, Math.cos(tilt / 2)];
    const turn = yaw(90);
    // The turn, then the tilt (Unity: yaw · pitch).
    const q: Shot['q'] = [
      turn[3] * down[0] + turn[0] * down[3] + turn[1] * down[2] - turn[2] * down[1],
      turn[3] * down[1] - turn[0] * down[2] + turn[1] * down[3] + turn[2] * down[0],
      turn[3] * down[2] + turn[0] * down[1] - turn[1] * down[0] + turn[2] * down[3],
      turn[3] * down[3] - turn[0] * down[0] - turn[1] * down[1] - turn[2] * down[2],
    ];
    expect(headingOn(plain, q)).toBeCloseTo(0);
  });
});

describe('placeShot', () => {
  const shot = (x: number, z: number): Shot => ({ name: 's', at: new Date(2026, 11, 14), x, y: 0, z, q: yaw(90) });
  const plan = { width: 100, height: 50, position: plain };

  it('puts the player on the picture, or nowhere when the screenshot is from somewhere else', () => {
    expect(placeShot(plan, shot(40, 20))).toEqual({ x: 40, y: 20, heading: expect.closeTo(0) });
    expect(placeShot(plan, shot(140, 20))).toBeNull();
    expect(placeShot(plan, shot(40, -1))).toBeNull();
    expect(placeShot({ width: 100, height: 50 }, shot(40, 20))).toBeNull();
  });
});

describe('newestShot', () => {
  it('picks the newest screenshot by its time, then by its number', () => {
    const name = (time: string, n: number) => `2026-12-14[${time}]_1, 2, 3_0, 0, 0, 1_10.00 (${n}).png`;
    expect(newestShot([name('20-15', 0), name('20-16', 0), name('20-14', 3), 'notes.txt'])?.name).toBe(name('20-16', 0));
    expect(newestShot([name('20-16', 2), name('20-16', 10), name('20-16', 9)])?.name).toBe(name('20-16', 10));
    expect(newestShot(['notes.txt'])).toBeNull();
    expect(newestShot([])).toBeNull();
  });
});
