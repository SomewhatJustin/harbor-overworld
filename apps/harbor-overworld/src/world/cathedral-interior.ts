import {
  type Masonry,
  surface,
  stone,
  trim,
  shadow,
  gold,
  oak,
  iron,
  flame,
} from './cathedral-mesh.ts';
import type { Color } from './terrain.ts';

const burgundy: Color = [0.56, 0.07, 0.12];
const wax: Color = [1, 0.9, 0.71];
const walnut: Color = [0.24, 0.11, 0.08];
const brass: Color = [0.76, 0.46, 0.14];

function candle(m: Masonry, x: number, d: number, y: number, h: number) {
  m.block(x, d, y, 0.18, 0.18, 0.09, brass);
  m.block(x, d, y + 0.09, 0.11, 0.11, h, wax);
  m.block(x, d, y + 0.09 + h, 0.08, 0.08, 0.15, flame, surface.flame);
}

function pew(m: Masonry, x: number, d: number) {
  m.collision(x, d, 0, 2.82, 0.86, 1.02);
  m.block(x, d, 0.36, 2.72, 0.77, 0.15, oak);
  m.block(x, d - 0.34, 0.14, 2.71, 0.12, 0.8, walnut);
  m.block(x, d - 0.34, 0.87, 2.75, 0.16, 0.13, oak);
  m.block(x, d + 0.06, 0.5, 2.44, 0.55, 0.07, burgundy);
  for (const s of [-1, 1]) {
    const u = x + s * 1.32;
    m.block(u, d, 0, 0.16, 0.85, 0.76, oak);
    m.block(u, d - 0.23, 0.76, 0.16, 0.39, 0.32, oak);
    m.block(u, d - 0.24, 1.08, 0.2, 0.24, 0.13, brass);
    m.block(u, d, 0.04, 0.24, 0.98, 0.13, walnut);
  }
}

function chandelier(m: Masonry, d: number, y: number, r: number) {
  m.collision(0, d, y - 0.43, r * 1.85, r * 1.85, 1.27);
  m.collision(0, d, y - 1.08, 0.34, 0.34, 18.53 - y);
  m.block(0, d, y + 0.35, 0.08, 0.08, 17.1 - y, iron);
  m.block(0, d, y - 0.4, 0.35, 0.35, 1.21, brass);
  m.taper(0, d, y - 1.08, 0, 0.28, 0.84, gold);
  const count = r > 2 ? 16 : 10;
  const step = (2 * Math.PI) / count;
  for (let i = 0; i < count; i++) {
    const x = r * Math.cos(i * step),
      v = r * Math.sin(i * step);
    m.beam(
      [x, d + v, y],
      [r * Math.cos((i + 1) * step), d + r * Math.sin((i + 1) * step), y],
      0.16,
      0.19,
      brass,
    );
    if (i % 2 === 0) {
      m.beam([x, d + v, y], [0, d, y + r * 1.28], 0.055, 0.06, iron);
      m.beam([x, d + v, y], [0, d, y - 0.32], 0.09, 0.11, gold);
    }
    candle(m, x, d + v, y + 0.18, 0.41);
  }
}

function sanctuary(m: Masonry) {
  m.solid(0, 33.48, 0, 4.48, 1.54, 1.33, trim);
  m.block(0, 33.48, 0, 4.72, 1.66, 0.23, shadow);
  m.block(0, 33.48, 1.15, 4.83, 1.76, 0.23, stone);
  m.block(0, 33.48, 1.38, 4.92, 1.84, 0.09, wax);
  m.block(0, 32.54, 0.18, 1.42, 0.1, 1.3, burgundy);
  m.cross(0, 32.46, 0.32, 1);
  m.solid(0, 35.15, 0, 1.55, 1.12, 1.91, stone, surface.ashlar);
  m.block(0, 35.15, 1.91, 1.8, 1.36, 0.23, brass);
  m.cross(0, 35.15, 2.12, 5.7);
  m.collision(0, 35.15, 1.91, 0.66, 0.66, 5.91);
  m.collision(0, 35.15, 5.59, 3.55, 0.84, 0.94);
  m.block(0, 34.75, 5.58, 0.95, 0.18, 0.95, brass);
  m.block(0, 34.62, 5.74, 0.63, 0.13, 0.63, gold);
  m.block(0, 34.53, 5.87, 0.37, 0.09, 0.37, burgundy);
  m.block(0, 35.15, 7.42, 0.94, 0.84, 0.31, brass);
  for (const s of [-1, 1]) {
    m.block(s * 1.62, 35.15, 5.59, 0.31, 0.84, 0.94, brass);
    for (let i = 0; i < 3; i++)
      candle(m, s * (1.06 + i * 0.46), 33.63, 1.47, 0.48 + i * 0.24);
    const x = s * 3.45;
    m.solid(x, 31.8, 0, 0.79, 0.79, 0.29, shadow);
    m.block(x, 31.8, 0.29, 0.22, 0.22, 1.57, brass);
    m.block(x, 31.8, 1.77, 1.42, 0.21, 0.17, gold);
    m.collision(x, 31.8, 0.29, 0.24, 0.24, 1.65);
    for (const k of [-1, 0, 1])
      candle(m, x + k * 0.6, 31.8, 1.93, k ? 0.54 : 0.96);
  }
}

function pipeOrgan(m: Masonry) {
  const x = -14.82;
  m.solid(x, 27, 0, 1.65, 6.54, 2.56, walnut);
  m.solid(x + 1, 27, 0, 1.14, 3.59, 1.06, oak);
  for (const s of [-1, 1]) {
    const d = 27 + s * 2.89;
    m.block(x + 0.8, d, 0, 0.39, 0.49, 2.47, oak);
    m.block(x + 0.8, d, 0.24, 0.42, 0.52, 0.12, brass);
    m.block(x + 0.8, d, 2.17, 0.42, 0.52, 0.12, brass);
    candle(m, x + 0.95, 27 + s * 1.64, 1.06, 0.61);
    // The open score sits just beyond the keys.
    const page = 27 + s * 0.42;
    m.block(x + 0.888, page, 1.24, 0.1, 0.82, 0.84, wax);
    for (let line = 0; line < 5; line++) {
      m.block(x + 0.944, page, 1.37 + line * 0.125, 0.015, 0.63, 0.025, walnut);
      m.block(
        x + 0.956,
        page + 0.22 * Math.sin(line * 2 + s),
        1.35 + line * 0.125,
        0.016,
        0.065,
        0.072,
        walnut,
      );
    }
  }
  for (let i = 0; i < 30; i++) {
    m.block(x + 1.27, 25.55 + 0.1 * i, 1.06, 0.6, 0.092, 0.08, wax);
    if (i % 7 !== 2 && i % 7 !== 6)
      m.block(x + 1.14, 25.6 + 0.1 * i, 1.14, 0.39, 0.058, 0.07, iron);
  }
  for (let i = -11; i <= 11; i++) {
    const d = 27 + i * 0.265;
    const h = 2.36 + Math.abs(Math.abs(i) - 5) * 0.51;
    m.block(x, d, 2.56, 0.48, 0.228, h, [0.78, 0.77, 0.72]);
    m.block(x + 0.246, d - 0.047, 2.56, 0.015, 0.048, h, trim);
    m.block(x, d, 2.56 + h, 0.52, 0.25, 0.14, gold);
    m.block(x + 0.244, d, 3.04, 0.02, 0.18, 0.28, iron);
    m.block(x + 0.244, d, 3.32, 0.02, 0.18, 0.065, gold);
  }
  m.block(x, 27, 2.45, 1.85, 6.7, 0.18, brass);
  m.collision(x, 27, 2.56, 0.56, 6.2, 4.9);
  m.solid(x + 2.43, 27, 0, 0.71, 2.35, 0.52, walnut);
}

function chapel(m: Masonry) {
  for (const s of [-1, 1]) {
    const d = 27 + s * 1.63;
    for (let i = 0; i < 3; i++) {
      const h = 0.74 + i * 0.29;
      const x = 13.71 + i * 0.53;
      m.solid(x, d, 0, 0.55, 2.72, h, shadow);
      m.block(x, d, h, 0.6, 2.85, 0.08, brass);
      for (let j = -3; j < 4; j++) {
        candle(m, x, d + j * 0.36, h + 0.08, 0.15 + 0.08 * ((j + 3 + i) % 3));
      }
    }
  }
  m.solid(12.27, 27, 0, 0.93, 0.93, 0.95, stone, surface.ashlar);
  m.block(12.27, 27, 0, 1.39, 1.39, 0.23, shadow);
  m.block(12.27, 27, 0.23, 1.12, 1.12, 0.11, trim);
  m.taper(12.27, 27, 0.82, 0.56, 0.95, 0.47, trim);
  m.taper(12.27, 27, 1.29, 0.95, 0.95, 0.09, gold);
  m.taper(12.27, 27, 1.38, 0.95, 0.8, 0, gold);
  m.taper(12.27, 27, 1.38, 0.8, 0.8, -0.08, brass);
  m.taper(12.27, 27, 1.3, 0.8, 0, 0, [0.32, 0.64, 0.75]);
  m.collision(12.27, 27, 0.82, 1.74, 1.74, 0.56);
}

export function furnishCathedral(m: Masonry) {
  m.block(0, 18.5, -0.08, 21, 37, 0.11, stone, surface.marble);
  m.block(0, 16.6, 0.03, 3.35, 33.48, 0.019, burgundy, surface.carpet);
  for (const s of [-1, 1]) {
    m.block(s * 13.36, 27, -0.08, 5.72, 8, 0.11, stone, surface.marble);
    for (const d of [7, 9.15, 12.45, 14.6, 18.45, 20.6]) pew(m, 3.38 * s, d);
  }
  chandelier(m, 10.4, 11.79, 1.71);
  chandelier(m, 20, 12.83, 1.71);
  chandelier(m, 27, 13.86, 2.54);
  sanctuary(m);
  pipeOrgan(m);
  chapel(m);
}
