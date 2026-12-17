import type { Color, Mesh, Obstacle } from './terrain.ts';
import {
  Masonry,
  type Point,
  surface,
  stone,
  trim,
  shadow,
  slate,
  copper,
  gold,
  oak,
  iron,
  flame,
} from './cathedral-mesh.ts';
import { furnishCathedral } from './cathedral-interior.ts';

// The east doors open directly onto the westbound trail from harbor spawn.
export const CATHEDRAL = { x: -40, z: 17.5, y: 7 };
export const POPE = { ...CATHEDRAL, x: CATHEDRAL.x - 30 };
// Leave some standing room around the staff. Shots use the figure's
// narrower silhouette instead of this walking boundary.
export const POPE_OBSTACLE = {
  x: POPE.x,
  z: POPE.z,
  bottom: POPE.y,
  top: POPE.y + 2.2,
  radius: 0.54,
};
const piers = [0, 5, 11, 17, 23, 31, 37];
const sides = [-1, 1];
const galleryHeight = 7;
const paving: Color = [0.58, 0.54, 0.45];
const darkPaving: Color = [0.37, 0.38, 0.34];

function precinctDistance(across: number, depth: number) {
  const nave = Math.max(across - 14, -depth - 4, depth - 39);
  const crossing = Math.max(across - 18, Math.abs(depth - 27) - 6);
  return Math.min(nave, crossing);
}

// Blend the platform back into the hillside. The broad steps use the same
// height map for rendering, walking, landing, and placing posts.
export function cathedralElevation(x: number, z: number, level: number) {
  const across = Math.abs(z - CATHEDRAL.z);
  const depth = CATHEDRAL.x - x;
  const distance =
    depth < -4
      ? Math.max(0, across - 11, -depth - 18)
      : Math.max(0, precinctDistance(across, depth));
  if (distance >= 10) return level;
  const steps = Math.min(8, Math.max(0, Math.ceil(-4 - depth)));
  const target = CATHEDRAL.y - steps / 4;
  return distance === 0
    ? target
    : Math.floor(target + ((level - target) * distance) / 10);
}

export function cathedralGrounds(x: number, z: number): Color | undefined {
  const across = Math.abs(z - CATHEDRAL.z);
  const depth = CATHEDRAL.x - x;
  if (depth < -12 && depth >= -18 && across <= 7)
    return across === 7 ? darkPaving : paving;
  if (depth < -4 && depth >= -12 && across <= 10) {
    return across === 6 || across === 10 ? darkPaving : paving;
  }
  if (precinctDistance(across, depth) <= 0)
    return across === 13 ? darkPaving : paving;
  return undefined;
}

function pinnacle(m: Masonry, x: number, d: number, y: number, size: number) {
  m.block(x, d, y, size, size, size * 0.7, stone, surface.ashlar);
  m.block(x, d, y + size * 0.7, size * 1.18, size * 1.18, size * 0.2, trim);
  m.taper(x, d, y + size * 0.9, size * 0.82, 0, size * 3.35, slate, 4);
  m.block(x, d, y + size * 3.88, size * 0.2, size * 0.2, size * 0.64, gold);
}

function approach(m: Masonry) {
  for (let i = 0; i < 8; i++)
    m.block(0, i - 11.95, -2 + i / 4, 10.96, 0.1, 0.034, trim);
  for (const s of sides) {
    const x = s * 5.92;
    for (const [d, y] of [
      [-13, -2],
      [-3, 0],
    ]) {
      m.solid(x, d, y, 1.22, 1.22, 1.48, stone, surface.ashlar);
      m.block(x, d, y, 1.39, 1.39, 0.24, shadow);
      m.block(x, d, y + 1.34, 1.45, 1.45, 0.19, trim);
      m.block(x, d, y + 1.53, 0.91, 0.91, 0.21, iron);
      m.block(x, d, y + 1.74, 0.62, 0.62, 0.96, flame, surface.flame);
      for (const a of sides)
        for (const b of sides)
          m.block(
            x + a * 0.32,
            d + b * 0.32,
            y + 1.74,
            0.085,
            0.085,
            0.96,
            iron,
          );
      m.block(x, d, y + 2.69, 0.91, 0.91, 0.13, iron);
      m.taper(x, d, y + 2.82, 0.77, 0, 0.52, slate, 4);
      m.block(x, d, y + 3.22, 0.14, 0.14, 0.26, gold);
      m.collision(x, d, y + 1.48, 0.77, 0.77, 1.86);
    }
    m.beam([x, -12.5, -1.79], [x, -3.5, 0.46], 0.89, 0.62, shadow);
    m.beam([x, -12.5, -1.17], [x, -3.5, 1.08], 1.04, 0.14, trim);
    for (let i = 0; i < 8; i++)
      m.collision(x, i - 11.5, -2 + i / 4, 0.94, 1, 1.17);
  }
}

function spire(
  m: Masonry,
  x: number,
  d: number,
  y: number,
  radius: number,
  h: number,
) {
  m.taper(x, d, y, radius, radius * 0.78, 1.3, copper);
  m.taper(x, d, y + 1.3, radius * 0.78, 0.12, h - 1.3, slate);
  m.taper(x, d, y + h * 0.55, radius * 0.44, radius * 0.4, 0.26, copper);
  m.taper(x, d, y + h - 1.1, 0.42, 0.12, 1.2, gold);
  m.cross(x, d, y + h, 1.45);
  m.collision(x, d, y, radius * 1.65, radius * 1.65, h * 0.38);
  m.collision(x, d, y + h * 0.38, radius * 0.86, radius * 0.86, h * 0.4);
  m.collision(x, d, y + h * 0.78, 0.62, 0.62, h * 0.22 + 1.45);
}

function tower(m: Masonry, side: number) {
  const x = side * 8.35;
  const d = 1.85;
  stairwell(m, side);
  m.solid(x, d, 12, 5.9, 6.3, 7, stone, surface.ashlar);
  for (const y of [0, 7.6]) {
    m.block(x, -1.3, y, 6.25, 0.52, 0.46, shadow);
    m.block(x, -1.3, y + 0.28, 6.48, 0.69, 0.24, trim);
    m.block(side * 11.3, d, y, 0.35, 6.65, 0.46, shadow);
    m.block(side * 11.3, d, y + 0.28, 0.56, 6.84, 0.24, trim);
  }
  for (const y of [17.5, 18.5, 23.6]) {
    m.block(x, d, y, 6.25, 6.65, 0.46, shadow);
    m.block(x, d, y + 0.28, 6.48, 6.84, 0.24, trim);
  }
  for (const s of sides) {
    const u = x + s * 2.43;
    for (const v of [-1.16, 5.08]) {
      m.solid(u, v, 0, 1.05, 1.28, 19, trim, surface.ashlar);
      m.block(u, v, 0, 1.36, 1.55, 1.1, shadow, surface.ashlar);
      for (const y of [1, 7.7, 14, 18.6])
        m.block(u, v, y, 1.2, 1.47, 0.3, stone);
      m.block(u, v, 19, 0.8, 0.86, 5.2, stone, surface.ashlar);
      pinnacle(m, u, v, 24.2, 0.96);
    }
    // Open belfry and the two pointed openings below it.
    m.arch(x, d + s * 2.97, 21.35, 2.04, 2, 0, 0.58, stone, false, 23.65);
    m.arch(x + s * 2.43, d, 21, 2.57, 2.35, 0, 0.58, stone, true, 23.65);
    m.panel('louvre', x + s * 0.91, -1.35, 13.2, 1.6, 3.95, 1);
    m.panel('louvre', x + side * 3, d + s * 1.12, 13.2, 1.86, 3.95, side, true);
    m.panel('red', x + side * 3, d + s * 1.22, 1.4, 2.08, 5.65, side, true);
  }
  m.panel('blue', x, -1.36, 1.24, 3.9, 6.14, 1);
  m.panel('banner', x, -1.55, 8.38, 2.22, 4.42, 1);
  m.block(x, -1.51, 12.77, 3.12, 0.15, 0.15, gold);
  m.block(x, d, 23.52, 5.94, 6.38, 0.63, slate);
  m.block(x, d, 22.64, 5.26, 0.42, 0.42, oak);
  m.taper(x, d, 20.76, 1.23, 0.72, 0.61, gold);
  m.taper(x, d, 21.37, 0.72, 0.46, 1.32, [0.7, 0.44, 0.17]);
  m.block(x, d, 20.36, 0.25, 0.25, 0.59, iron);
  m.collision(x, d, 19, 5.9, 6.3, 5.2);
  spire(m, x, d, 24.15, 3.15, 11.8);
}

// The outer flight climbs toward the facade, then returns along the inner
// wall to the gallery. Both the mesh and the walkable floor use these treads.
function stairRise(depth: number, outer: boolean) {
  const step = Math.floor(depth * 4) / 4;
  return outer
    ? Math.max(0, Math.min(4, 4.75 - step))
    : Math.max(4, Math.min(galleryHeight, 3.5 + step));
}

export function cathedralStairs(x: number, z: number) {
  const depth = CATHEDRAL.x - x;
  if (depth < -1 || depth >= 5) return;
  const across = Math.abs(z - CATHEDRAL.z);
  if (across < 5.5 || across >= 10.5) return;
  return CATHEDRAL.y + stairRise(depth, across >= 7.5);
}

function stairwell(m: Masonry, side: number) {
  const x = 8.35 * side;
  for (const outer of [true, false]) {
    const center = side * (outer ? 9 : 6.5);
    const width = outer ? 3 : 2;
    const down = outer ? 1 : -1;
    for (let d = -0.875; d < 5; d += 0.25) {
      const rise = stairRise(d, outer);
      if (!rise) continue;
      m.block(center, d, 0, width, 0.25, rise, stone);
      if (rise > stairRise(d + down * 0.25, outer)) {
        m.block(center, d + down * 0.1, rise - 0.05, width, 0.08, 0.06, trim);
      }
    }
  }
  // Front and outside walls, then the spine and handrails between flights.
  m.solid(x, -0.97, 0, 5.9, 0.66, 12, stone, surface.ashlar);
  m.solid(side * 10.9, 1.85, 0, 0.8, 6.3, 12, stone, surface.ashlar);
  const spine = side * 7.5;
  m.solid(spine, 2.92, 0, 0.26, 3.84, 4.85, stone, surface.ashlar);
  m.beam([spine, 1, 4.85], [spine, 4, 7.85], 0.33, 0.13, trim);
  m.block(spine, 4.42, 4.85, 0.26, 0.84, 3, stone, surface.ashlar);
  m.block(spine, 4.42, 7.85, 0.33, 0.84, 0.13, trim);
  for (const s of sides) {
    const edge = spine + s * 0.13;
    const a: Point = [edge, 1, 4.85],
      b: Point = [edge, 4, 4.85],
      c: Point = [edge, 4, 7.85];
    m.face(s > 0 ? a : b, s > 0 ? b : a, c, c, stone, 0.8);
  }
  m.collision(spine, 2.92, 4.85, 0.26, 3.84, 3.13);
  for (const offset of [7.72, 10.38]) {
    const rail = side * offset;
    m.beam([rail, 4.5, 1.25], [rail, 1, 4.75], 0.11, 0.14, oak);
    for (const d of [1, 2.75, 4.5])
      m.block(
        rail + side * (offset < 9 ? -0.05 : 0.07),
        d,
        5.61 - d,
        0.19,
        0.1,
        0.16,
        gold,
      );
  }
  m.panel('tracery', x, -0.6, 5.34, 3.54, 5.76, -1);
  for (const d of [0.69, 3.1])
    m.panel('lancet', side * 10.45, d, 4.77, 1.83, 5.74, -side, true);

  // Ground-floor entrance from the side aisle.
  // Keep the landing wall flush with the first nave pier so a visitor
  // walking along it can turn straight onto the gallery.
  m.solid(6.74 * side, 4.67, 0, 2.68, 0.78, 12, stone, surface.ashlar);
  m.solid(10.77 * side, 4.75, 0, 1.06, 0.5, 12, stone, surface.ashlar);
  m.arch(9.16 * side, 4.75, 3.08, 1.08, 1.54, 0, 0.5, stone, false, 12);
  m.arch(9.16 * side, 4.75, 3.08, 1.03, 1.48, 0.19, 0.76, trim);
  m.collision(9.16 * side, 4.75, 4.04, 2.16, 0.65, 7.96);
  m.panel('banner', 6.94 * side, 5.11, 1.23, 1.42, 3.64, -1);

  // The upper landing is level with the walkable floor over the entrance.
  const u = side * 5.67;
  m.solid(u, 1.85, 0, 0.54, 6.3, galleryHeight, stone, surface.ashlar);
  m.solid(u, 0.54, galleryHeight, 0.54, 3.68, 5, stone, surface.ashlar);
  m.arch(u, 3.68, 9.14, 1.3, 1.74, 0, 0.54, stone, true, 12);
  m.arch(u, 3.68, 9.14, 1.26, 1.67, 0.18, 0.86, trim, true);
  m.collision(u, 3.68, 10.33, 0.62, 2.6, 1.67);
}

function gallery(m: Masonry) {
  m.solid(0, 3.29, galleryHeight - 0.39, 11.15, 3.06, 0.39, stone);
  m.block(0, 3.29, galleryHeight - 0.44, 11.21, 3.24, 0.15, shadow);
  for (const d of [1.84, 4.77]) {
    m.collision(0, d, galleryHeight, 10.8, 0.24, 1.19);
    m.block(0, d, galleryHeight, 10.84, 0.31, 0.21, trim);
    m.block(0, d, galleryHeight + 1.06, 10.87, 0.31, 0.15, trim);
    for (let i = -10; i <= 10; i++) {
      m.block(i * 0.51, d, galleryHeight + 0.21, 0.15, 0.16, 0.84, stone);
      m.block(i * 0.51, d, galleryHeight + 0.89, 0.26, 0.26, 0.17, gold);
    }
  }
  for (const x of [-3.84, 3.84]) {
    m.panel('banner', x, 4.99, 4.17, 1.49, 3.98, -1);
    m.block(x, 5, 8.15, 1.7, 0.12, 0.14, gold);
  }
}

// The facade has a real opening from ground level through the arch.
function portal(m: Masonry) {
  for (const side of sides) {
    m.solid(side * 4.05, 0.45, 0, 2.7, 0.9, 17, stone, surface.ashlar);
    for (const [offset, width, depth, color] of [
      [2.82, 0.24, 1.64, shadow],
      [3.1, 0.32, 2.04, trim],
      [3.43, 0.34, 2.44, stone],
      [3.73, 0.26, 2.82, trim],
    ] as const) {
      m.solid(side * offset, 0.4, 0, width, depth, 3.35, color);
      m.block(side * offset, 0.4, 3.15, width + 0.1, depth + 0.12, 0.25, trim);
    }
    // The heavy oak leaves stand open against the jambs.
    const x = 2.48 * side;
    m.solid(x, 1.73, 0, 0.23, 2.7, 3.35, oak);
    for (const y of [0.34, 1.15, 2.78]) {
      m.block(x, 1.73, y, 0.28, 2.72, 0.16, iron);
      m.block(x - side * 0.15, 2.55, y + 0.02, 0.06, 0.13, 0.12, gold);
    }
    m.block(4.53 * side, 0.18, 0, 0.55, 1.72, 17, trim, surface.ashlar);
    pinnacle(m, 4.53 * side, 0.18, 17, 0.77);
  }
  m.arch(0, 0.45, 3.35, 2.76, 3.81, 0, 0.9, stone, false, 7.82);
  m.arch(0, 0.4, 3.35, 2.7, 3.72, 0.24, 1.64, shadow);
  m.arch(0, 0.4, 3.35, 2.94, 4.04, 0.32, 2.04, trim);
  m.arch(0, 0.4, 3.35, 3.26, 4.47, 0.34, 2.44, stone);
  m.arch(0, 0.4, 3.35, 3.6, 4.93, 0.26, 2.82, trim);
  m.collision(0, 0.45, 6.45, 5.4, 1.65, 1.4);
  for (const s of sides) {
    m.collision(2.37 * s, 0.45, 4.05, 0.66, 1.65, 2.4);
    m.collision(1.6 * s, 0.45, 5.35, 0.9, 1.65, 1.1);
  }
  m.solid(0, 0.45, 7.82, 5.4, 0.9, 9.18, stone, surface.ashlar);
  rose(m, 0, 0.45, 12.6, 3.74, false);
  m.block(0, 0.45, 16.65, 11.45, 1.48, 0.48, trim);
  for (const s of sides) {
    m.beam([s * 4.1, -0.16, 17.06], [0, -0.16, 21.38], 0.34, 0.39, stone);
    for (let i = 0; i < 4; i++)
      m.block(
        s * (1.26 + i * 0.65),
        -0.13,
        17.14,
        0.21,
        0.26,
        2.84 - 0.68 * i,
        trim,
      );
  }
  m.cross(0, -0.23, 17.66, 3.15);
}

function rose(
  m: Masonry,
  x: number,
  d: number,
  y: number,
  r: number,
  sideways: boolean,
) {
  for (const s of sides) {
    const offset = s * 0.515;
    m.panel(
      'rose',
      x + (sideways ? offset : 0),
      d - (sideways ? 0 : offset),
      y - r,
      2 * r,
      2 * r,
      s,
      sideways,
    );
    // Project the stone surround beyond both faces of the wall.
    const p = (angle: number, radius: number, depth: number): Point => {
      const a = radius * Math.cos(angle);
      return [
        x + (sideways ? depth : a),
        d + (sideways ? a : -depth),
        y + radius * Math.sin(angle),
      ];
    };
    for (let i = 0; i < 32; i++) {
      const a = (s * i * Math.PI) / 16,
        b = (s * (i + 1) * Math.PI) / 16;
      const inside = r * 0.965;
      const outside = r * 1.073;
      const t = s * 0.7;
      m.face(
        p(a, inside, t),
        p(a, outside, t),
        p(b, outside, t),
        p(b, inside, t),
        i % 2 ? trim : stone,
      );
      m.face(
        p(a, inside, t),
        p(b, inside, t),
        p(b, inside, 0),
        p(a, inside, 0),
        shadow,
      );
      m.face(
        p(a, outside, t),
        p(a, outside, 0),
        p(b, outside, 0),
        p(b, outside, t),
        stone,
        0.8,
      );
    }
  }
}

function column(m: Masonry, x: number, d: number) {
  m.collision(x, d, 0, 1.35, 1.35, 11.6);
  m.block(x, d, 0, 1.47, 1.47, 0.32, shadow);
  m.block(x, d, 0.32, 1.27, 1.27, 0.29, trim);
  m.block(x, d, 0.61, 1.02, 1.02, 10.5, stone, surface.ashlar);
  for (const s of sides) {
    m.block(x + s * 0.54, d, 0.61, 0.28, 0.42, 10.5, trim);
    m.block(x, d + s * 0.54, 0.61, 0.42, 0.28, 5.56, trim);
  }
  for (const y of [5.78, 10.79]) {
    m.block(x, d, y, 1.33, 1.33, 0.23, shadow);
    m.block(x, d, y + 0.22, 1.52, 1.52, 0.23, trim);
    m.block(x, d, y + 0.45, 1.39, 1.39, 0.09, gold);
  }
}

// Each quarter of the vault rises from a column to a diagonal rib.
// The webs between the ribs meet along the ridge over the windows.
function vault(
  m: Masonry,
  left: number,
  right: number,
  start: number,
  end: number,
) {
  const x = (left + right) / 2,
    d = (start + end) / 2;
  const corners = [
    [left, start],
    [right, start],
    [right, end],
    [left, end],
  ];
  const web: Color = [0.25, 0.28, 0.34];
  const rib: Color = [0.61, 0.55, 0.48];
  for (const [i, [u, v]] of corners.entries()) {
    const [a, b] = corners[(i + 1) % 4];
    const [c, e] = corners[(i + 3) % 4];
    const arc = (px: number, pd: number, t: number, rise: number): Point => [
      u + (px - u) * t * t,
      v + (pd - v) * t * t,
      11.08 + rise * t * (1.32 - 0.32 * t),
    ];
    for (let j = 0; j < 5; j++) {
      const t = j / 5,
        next = (j + 1) / 5;
      const middle = arc(x, d, t, 6.72),
        peak = arc(x, d, next, 6.72);
      const p = arc((u + a) / 2, (v + b) / 2, t, 5.52),
        q = arc((u + a) / 2, (v + b) / 2, next, 5.52);
      const r = arc((u + c) / 2, (v + e) / 2, t, 5.52),
        s = arc((u + c) / 2, (v + e) / 2, next, 5.52);
      m.face(p, middle, peak, q, web, 0.7 + next * 0.23);
      m.face(middle, r, s, peak, web, 0.59 + next * 0.23);
      middle[2] -= 0.23;
      peak[2] -= 0.23;
      m.beam(middle, peak, 0.2, 0.28, rib);
      // Transverse arches separate successive bays.
      if (v === start) {
        const from = b === v ? p : r,
          to = b === v ? q : s;
        from[2] -= 0.32;
        to[2] -= 0.32;
        m.beam(from, to, 0.42, 0.4, trim);
      }
    }
  }
  m.block(x, d, 17.27, 0.66, 0.66, 0.5, gold);
  m.block(x, d, 17.16, 0.34, 0.34, 0.28, shadow);
}

function buttress(m: Masonry, side: number, d: number) {
  const x = 12 * side;
  m.solid(x, d, 0, 1.26, 1.19, 11.45, stone, surface.ashlar);
  m.solid(side * 11.18, d, 0, 0.83, 1.1, 8.9, stone, surface.ashlar);
  m.block(x, d, 0, 1.72, 1.55, 1.24, shadow, surface.ashlar);
  for (const y of [1.2, 7.75, 10.6]) m.block(x, d, y, 1.59, 1.52, 0.34, trim);
  pinnacle(m, x, d, 11.45, 1.03);
  // The sloping cap carries the load over the side aisle. Leave daylight
  // between it and the curved arch below.
  const upper: Point = [side * 5.62, d, 14.58];
  m.beam([x, d, 10.52], upper, 0.84, 0.45, trim);
  m.beam([x, d, 10.3], [side * 9.4, d, 11.3], 0.61, 0.56, stone);
  m.beam([side * 9.4, d, 11.3], [side * 7.28, d, 11.6], 0.61, 0.56, stone);
  m.beam([side * 7.28, d, 11.6], [side * 5.62, d, 11.61], 0.61, 0.56, stone);
  m.block(side * 5.81, d, 10.5, 0.68, 0.76, 6.75, stone, surface.ashlar);
  pinnacle(m, side * 5.81, d, 17.25, 0.68);
}

function aisle(m: Masonry, side: number, start: number, end: number) {
  const length = end - start;
  const d = (start + end) / 2;
  const x = side * 5.4;
  const wall = side * 10.5;
  m.solid(wall, d, 0, 0.84, length, 9.08, stone, surface.ashlar);
  for (const y of [0, 1.25, 8.41])
    m.block(wall, d, y, 1.12, length, 0.39, shadow);
  m.beam([side * 11.3, d, 8.77], [x, d, 10.7], length, 0.38, slate);
  m.collision(side * 8.26, d, 8.82, 5.72, length, 1.97);
  // The side aisles remain walkable between the nave piers and outer wall.
  m.arch(x, d, 6.12, 2.56, 4.02, 0, 0.92, stone, true, 10.78);
  m.arch(x, d, 6.12, 2.52, 3.93, 0.27, 1.19, trim, true);
  m.collision(x, d, 9.74, 1.12, length, 1.1);
  m.solid(x, d, 10.54, 0.79, length, 6.6, stone, surface.ashlar);
  m.block(x, d, 10.31, 1.22, length, 0.29, shadow);
  m.block(x, d, 10.6, 1.48, length, 0.3, trim);
  for (const s of sides) {
    m.panel(
      start === 11 || start === 31 ? 'blue' : 'red',
      wall + s * 0.46,
      d,
      1.78,
      4.3,
      6.55,
      s,
      true,
    );
    m.panel('tracery', x + s * 0.43, d, 11.52, 4.18, 4.75, s, true);
  }
}

function transept(m: Masonry, side: number) {
  const x = side * 16.21;
  m.solid(x, 27, 0, 0.9, 8.88, 17, stone, surface.ashlar);
  rose(m, x, 27, 12.04, 3.25, true);
  for (const s of sides) {
    const d = 27 + s * 4;
    // Continue the side aisles through the transepts and behind the altar.
    const passage = side * 8.1;
    m.solid(side * 13.06, d, 0, 6.32, 0.86, 17, stone, surface.ashlar);
    m.solid(side * 5.84, d, 0, 0.92, 0.86, 17, stone, surface.ashlar);
    m.solid(passage, d, 6.31, 3.6, 0.86, 10.69, stone, surface.ashlar);
    m.arch(passage, d, 3.2, 1.8, 2.81, 0, 0.86, stone, false, 6.31);
    m.arch(passage, d, 3.2, 1.74, 2.72, 0.24, 1.12, trim);
    m.collision(passage, d, 5.35, 3.6, 1.12, 0.96);
    for (const sign of sides)
      m.solid(passage + sign * 1.86, d, 0, 0.24, 1.12, 3.2, trim);
    m.block(side * 13.06, d, 0, 6.32, 1.1, 0.76, shadow);
    m.solid(x, d, 0, 1.26, 1.26, 17.4, trim, surface.ashlar);
    pinnacle(m, x, d, 17.4, 0.93);
    m.beam(
      [side * 10.8, 27 + s * 4.5, 16.9],
      [side * 10.8, 27, 21.4],
      11.86,
      0.42,
      slate,
    );
    m.beam([x, 27 + s * 4.5, 16.9], [x, 27, 21.4], 1.23, 0.53, trim);
    for (const face of sides) {
      if (side > 0 || face === side)
        m.panel(
          'lancet',
          x + face * 0.49,
          27 + s * 1.66,
          1.54,
          2.85,
          6.72,
          face,
          true,
        );
      m.panel('blue', 13.3 * side, d - face * 0.47, 2.25, 3.46, 8.89, face);
      m.panel('red', passage, d - face * 0.47, 6.65, 3.06, 4.41, face);
      for (const u of [8.1, 13.3])
        m.panel('tracery', u * side, d - face * 0.47, 11.72, 3.14, 4.29, face);
    }
  }
  m.block(x, 27, 16.56, 1.22, 8.86, 0.62, trim);
  m.block(x, 27, 8.38, 1.08, 8.86, 0.36, trim);
  const a: Point = [x, 27 - side * 4.48, 17],
    b: Point = [x, 27 + side * 4.48, 17],
    c: Point = [x, 27, 21.46];
  m.face(a, b, c, c, stone);
  m.cross(x, 27, 21.7, 1.8, true);
  vault(m, Math.min(x, side * 5.4), Math.max(x, side * 5.4), 23, 31);
  m.collision(side * 10.8, 27, 16.76, 10.8, 8, 2.62);
}

function roof(m: Masonry) {
  for (const s of sides) {
    m.beam([s * 6.03, 18.5, 16.98], [0, 18.5, 22.57], 38.32, 0.42, slate);
    m.block(5.55 * s, 18.5, 16.64, 0.94, 37.46, 0.52, trim);
    for (const d of [0.04, 37]) {
      m.beam([s * 6.03, d, 16.9], [0, d, 22.49], 1.39, 0.63, trim);
      m.beam([s * 6.03, d, 17.53], [0, d, 23.12], 1.42, 0.17, copper);
    }
    m.collision(s * 4.28, 18.5, 16, 3.35, 37, 3.06);
  }
  m.block(0, 18.5, 22.6, 0.5, 38.47, 0.53, copper);
  m.cross(0, 0.04, 23.28, 2.26);
  m.collision(0, 18.5, 17.26, 5.32, 37, 4.98);
  for (const d of [0.04, 37]) {
    const left: Point = [-5.75, d, 16.89],
      right: Point = [5.75, d, 16.89],
      peak: Point = [0, d, 22.67];
    m.face(left, right, peak, peak, stone);
    m.face(right, left, peak, peak, stone);
  }
  // The crossing lantern rises above both roof ridges.
  m.taper(0, 27, 19.1, 3.58, 3.58, 6, stone);
  for (const s of sides) {
    for (const offset of [-0.64, 0.64]) {
      m.panel('louvre', offset, 27 - s * 3.34, 22.36, 1.17, 2.49, s);
      m.panel('louvre', s * 3.34, 27 + offset, 22.36, 1.17, 2.49, s, true);
    }
  }
  m.taper(0, 27, 24.89, 3.87, 3.87, 0.6, trim);
  m.collision(0, 27, 19.1, 6.65, 6.65, 6.4);
  spire(m, 0, 27, 25.48, 4.05, 14.75);
}

export function addCathedral(mesh: Mesh, obstacles: Obstacle[]) {
  const m = new Masonry(mesh, obstacles, CATHEDRAL);
  obstacles.push(POPE_OBSTACLE);
  approach(m);
  portal(m);
  gallery(m);
  roof(m);
  m.solid(0, 37, 0, 11.64, 0.88, 17, stone, surface.ashlar);
  rose(m, 0, 37, 12.55, 3.95, false);
  m.block(0, 37.48, 8.31, 11.52, 0.54, 0.25, trim);
  m.cross(0, 37.22, 17.76, 3.11);
  for (const s of sides) {
    m.solid(8.35 * s, 37, 0, 5.12, 0.88, 9.13, stone, surface.ashlar);
    m.block(s * 5.43, 37.51, 0, 1.15, 1.2, 17.21, stone, surface.ashlar);
    pinnacle(m, s * 5.43, 37.51, 17.21, 0.95);
    const a: Point = [s * 5.68, 37.37, 9],
      b: Point = [s * 11, 37.37, 9],
      c: Point = [s * 5.68, 37.37, 11.04];
    m.face(a, b, c, c, stone);
    m.face(b, a, c, c, stone);
    tower(m, s);
    transept(m, s);
    for (const d of piers.slice(1)) {
      column(m, 5.4 * s, d);
      if (d !== 23 && d !== 31) buttress(m, s, d);
    }
    for (const d of [23, 31]) {
      m.block(s * 10.8, d, 16.36, 11, 1.15, 0.72, trim);
    }
    for (const face of sides) {
      m.panel('red', 8.02 * s, 37 - face * 0.48, 1.5, 3.83, 6.97, face);
      m.panel('lancet', 3.1 * s, 37 - face * 0.48, 1.36, 2.89, 6.92, face);
    }
  }
  for (let i = 1; i < piers.length; i++) {
    const start = piers[i - 1],
      end = piers[i];
    vault(m, -5.4, 5.4, start, end);
    if (start !== 0 && start !== 23)
      for (const s of sides) aisle(m, s, start, end);
  }
  furnishCathedral(m);
  return m.finish();
}
