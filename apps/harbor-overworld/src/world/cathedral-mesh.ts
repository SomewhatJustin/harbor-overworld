import type { Color, Mesh, Obstacle } from './terrain.ts';

// Local coordinates are (across the nave, distance in from the doors, height).
// Visitors enter facing west. Width and depth are centered, height starts at y.
export type Point = [x: number, d: number, y: number];
export const stone: Color = [0.68, 0.62, 0.52];
export const trim: Color = [0.89, 0.81, 0.64];
export const shadow: Color = [0.35, 0.32, 0.32];
export const slate: Color = [0.145, 0.24, 0.29];
export const copper: Color = [0.27, 0.43, 0.43];
export const gold: Color = [1, 0.7, 0.24];
export const oak: Color = [0.36, 0.18, 0.1];
export const iron: Color = [0.14, 0.12, 0.13];
export const flame: Color = [1, 0.84, 0.45];

// Flames share the world's emissive material. Higher IDs on static
// geometry receive the cathedral's interior lighting.
export const surface = {
  flame: 3,
  plain: 4,
  ashlar: 5,
  marble: 6,
  carpet: 7,
} as const;
type Surface = (typeof surface)[keyof typeof surface];

// UV bounds in the stained glass atlas, in quarters of the texture.
export const panels = {
  rose: [0, 0, 2, 2],
  blue: [2, 0, 3, 2],
  red: [3, 0, 4, 2],
  banner: [0, 2, 1, 4],
  tracery: [1, 2, 2, 4],
  lancet: [2, 2, 3, 4],
  louvre: [3, 2, 4, 4],
} as const;
type Panel = keyof typeof panels;

export class Masonry {
  private mesh: Mesh;
  private obstacles: Obstacle[];
  private origin: { x: number; y: number; z: number };
  private panes: number[] = [];
  private lights: number[] = [];

  constructor(
    mesh: Mesh,
    obstacles: Obstacle[],
    origin: { x: number; y: number; z: number },
  ) {
    this.mesh = mesh;
    this.obstacles = obstacles;
    this.origin = origin;
  }

  finish() {
    return {
      glass: new Float32Array(this.panes),
      lights: new Float32Array(this.lights),
    };
  }

  private point([x, d, y]: Point): Point {
    return [this.origin.x - d, this.origin.y + y, this.origin.z - x];
  }

  face(a: Point, b: Point, c: Point, d: Point, color: Color, light = 1) {
    this.mesh.quad(
      this.point(a),
      this.point(b),
      this.point(c),
      this.point(d),
      color,
      surface.plain,
      light,
    );
  }

  block(
    x: number,
    d: number,
    y: number,
    w: number,
    l: number,
    h: number,
    color: Color,
    material: Surface = surface.plain,
  ) {
    const [px, py, pz] = this.point([x, d, y]);
    if (material === surface.flame)
      this.lights.push(px, py + h / 2, pz, w * 4.5);
    this.mesh.box(px - l / 2, py, pz - w / 2, l, h, w, color, material);
  }

  collision(x: number, d: number, y: number, w: number, l: number, h: number) {
    const [px, bottom, pz] = this.point([x, d, y]);
    this.obstacles.push({
      x: px,
      z: pz,
      bottom,
      top: bottom + h,
      halfWidth: l / 2,
      halfDepth: w / 2,
    });
  }

  solid(
    x: number,
    d: number,
    y: number,
    w: number,
    l: number,
    h: number,
    color: Color,
    material: Surface = surface.plain,
  ) {
    this.block(x, d, y, w, l, h, color, material);
    this.collision(x, d, y, w, l, h);
  }

  // A single atlas keeps all the leaded windows and banners in one draw call.
  panel(
    kind: Panel,
    x: number,
    d: number,
    y: number,
    w: number,
    h: number,
    side: number,
    sideways = false,
  ) {
    const [u0, v0, u1, v1] = panels[kind];
    for (const [u, v] of [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 1],
      [1, 0],
      [0, 0],
    ]) {
      const offset = (u - 0.5) * w * side;
      const p = this.point([
        x + (sideways ? 0 : offset),
        d + (sideways ? offset : 0),
        y + (1 - v) * h,
      ]);
      this.panes.push(...p, (u ? u1 : u0) / 4, (v ? v1 : v0) / 4);
    }
    if (
      kind === 'blue' ||
      kind === 'red' ||
      kind === 'lancet' ||
      kind === 'tracery'
    ) {
      // Project the jambs and drip mould beyond the glass. The lancets on
      // the sheet spring from just above three fifths of the window height.
      const radius = w * 0.454,
        band = w * 0.048;
      const sill = y + h * 0.027,
        spring = y + h * 0.626;
      const moulding = (
        u: number,
        bottom: number,
        width: number,
        height: number,
        depth: number,
        color: Color,
      ) => {
        if (sideways) this.block(x, d + u, bottom, depth, width, height, color);
        else this.block(x + u, d, bottom, width, depth, height, color);
      };
      this.arch(
        x,
        d,
        spring,
        radius,
        h * 0.345,
        band,
        band * 1.7,
        trim,
        sideways,
      );
      for (const s of [-1, 1])
        moulding(
          s * (radius + band / 2),
          sill,
          band,
          spring - sill,
          band * 1.7,
          stone,
        );
      moulding(0, sill - band, w * 1.09, band, band * 2.33, trim);
    }
  }

  // Extrude a pointed arch. The two halves meet at a cusp. A flat top
  // fills the spandrels above a doorway or between arcade piers.
  arch(
    x: number,
    d: number,
    spring: number,
    radius: number,
    rise: number,
    band: number,
    depth: number,
    color: Color,
    sideways = false,
    top?: number,
  ) {
    const at = (u: number, h: number, v: number): Point =>
      sideways ? [x + v, d + u, h] : [x + u, d - v, h];
    const edge = (i: number, outer: boolean, v: number) => {
      const t = 1 - Math.abs(i) / 5;
      const pad = outer && top === undefined ? band : 0;
      const u = Math.sign(i) * (radius + pad) * (1 - t ** 2);
      const h =
        outer && top !== undefined
          ? top
          : spring + (rise + pad * 1.35) * t * (1.25 - 0.25 * t);
      return at(u, h, (v * depth) / 2);
    };
    for (let i = -5; i < 5; i++) {
      const a = edge(i, false, 1),
        b = edge(i + 1, false, 1);
      const c = edge(i + 1, true, 1),
        e = edge(i, true, 1);
      const f = edge(i, false, -1),
        g = edge(i + 1, false, -1);
      const j = edge(i + 1, true, -1),
        k = edge(i, true, -1);
      const light = i % 2 ? 0.92 : 0.84;
      this.face(a, b, c, e, color, light);
      this.face(g, f, k, j, color, light * 0.83);
      this.face(a, f, g, b, color, 0.56);
      if (top === undefined) this.face(e, c, j, k, color, 1.05);
    }
  }

  // Polygonal shafts, bell skirts, and tapering slate roofs. Reducing the
  // radius at zero height makes a level rim or a solid cap.
  taper(
    x: number,
    d: number,
    y: number,
    lower: number,
    upper: number,
    height: number,
    color: Color,
    sides = 8,
  ) {
    const at = (i: number, r: number, h: number): Point => {
      const angle = ((i - 0.5) * Math.PI * 2) / sides;
      return [x + Math.sin(angle) * r, d - Math.cos(angle) * r, y + h];
    };
    for (let i = 0; i < sides; i++) {
      const angle = (i * Math.PI * 2) / sides;
      this.face(
        at(i, lower, 0),
        at(i + 1, lower, 0),
        at(i + 1, upper, height),
        at(i, upper, height),
        color,
        height === 0
          ? 1
          : 0.84 + 0.2 * Math.cos(angle) + 0.13 * Math.sin(angle),
      );
    }
  }

  // A sloping beam of constant horizontal width, with real side and soffit faces.
  beam(a: Point, b: Point, width: number, height: number, color: Color) {
    const dx = b[0] - a[0],
      dd = b[1] - a[1];
    const scale = width / (2 * Math.hypot(dx, dd));
    const edge = ([x, d, y]: Point, side: number, up = 0): Point => [
      x - dd * scale * side,
      d + dx * scale * side,
      y + up,
    ];
    const p = edge(a, -1),
      q = edge(b, -1),
      r = edge(b, 1),
      s = edge(a, 1);
    const t = edge(a, -1, height),
      u = edge(b, -1, height),
      v = edge(b, 1, height),
      w = edge(a, 1, height);
    this.face(p, q, u, t, color, 0.93);
    this.face(r, s, w, v, color, 0.72);
    this.face(s, r, q, p, color, 0.64);
    this.face(t, u, v, w, color, 1.12);
    this.face(p, t, w, s, color, 0.7);
    this.face(q, r, v, u, color, 0.82);
  }

  cross(x: number, d: number, y: number, height: number, sideways = false) {
    const bar = height * 0.115;
    const length = height * 0.61;
    this.block(x, d, y, bar, bar, height, gold);
    this.block(
      x,
      d,
      y + height * 0.62,
      sideways ? bar * 1.04 : length,
      sideways ? length : bar * 1.04,
      bar,
      gold,
    );
  }
}
