import { POPE } from './cathedral';
import { type Color, Mesh } from './terrain';

// An original character in the same proportions and block style as the crew.
// The mitre and face turn together, independently of the blessing hand and staff.
export function popeMesh() {
  const body = new Mesh();
  const head = new Mesh();
  const fury = new Mesh();
  const ivory: Color = [1, 0.97, 0.86];
  const brocade: Color = [0.91, 0.83, 0.63];
  const gold: Color = [1, 0.73, 0.21];
  const red: Color = [0.78, 0.095, 0.13];
  const skin: Color = [0.92, 0.66, 0.46];
  const ink: Color = [0.2, 0.12, 0.09];
  const hair: Color = [0.8, 0.76, 0.71];

  // Layer the hem, cassock, short shoulder cape and two embroidered stole ends.
  body.box(-0.33, 0.07, -0.23, 0.66, 0.49, 0.46, ivory);
  body.box(-0.34, 0.13, -0.24, 0.68, 0.053, 0.48, gold);
  body.box(-0.29, 0.55, -0.2, 0.58, 0.65, 0.4, ivory);
  body.box(-0.347, 0.95, -0.233, 0.694, 0.29, 0.466, brocade);
  body.box(-0.36, 1.02, -0.24, 0.72, 0.22, 0.48, ivory);
  for (const s of [-1, 1]) {
    const x = s * 0.175;
    body.box(x - 0.095, 0, -0.286, 0.19, 0.11, 0.36, red);
    body.box(x - 0.065, 0.21, -0.252, 0.13, 1.035, 0.053, gold);
    body.box(x - 0.052, 0.26, -0.26, 0.104, 0.97, 0.055, red);
    for (const y of [0.33, 0.75, 1.08]) {
      body.box(x - 0.011, y, -0.267, 0.022, 0.106, 0.015, ivory);
      body.box(x - 0.039, y + 0.06, -0.268, 0.078, 0.022, 0.015, ivory);
    }
    body.box(s * 0.355 - 0.101, 0.78, -0.17, 0.202, 0.416, 0.35, ivory);
  }
  body.box(-0.019, 0.98, -0.249, 0.038, 0.29, 0.02, gold);
  body.box(-0.031, 0.79, -0.27, 0.062, 0.24, 0.036, gold);
  body.box(-0.09, 0.91, -0.273, 0.18, 0.055, 0.04, gold);

  // Left hand around the ferula. The three bars identify a papal cross.
  body.box(-0.472, 0.79, -0.37, 0.22, 0.25, 0.31, ivory);
  body.box(-0.48, 0.79, -0.398, 0.235, 0.25, 0.056, gold);
  body.box(-0.454, 0.86, -0.516, 0.16, 0.14, 0.16, skin);
  body.box(-0.409, 0, -0.483, 0.053, 2.08, 0.053, gold);
  for (let i = 0; i < 3; i++) {
    const w = 0.34 - 0.064 * i;
    body.box(-0.382 - w / 2, 1.64 + i * 0.139, -0.487, w, 0.046, 0.06, gold);
  }
  body.box(-0.4335, 1.47, -0.51, 0.103, 0.125, 0.103, gold);
  body.box(-0.412, 1.49, -0.52, 0.06, 0.079, 0.042, red);

  // The raised right hand and ring.
  body.box(0.307, 0.83, -0.38, 0.22, 0.343, 0.235, ivory);
  body.box(0.296, 1.14, -0.39, 0.239, 0.059, 0.25, gold);
  body.box(0.333, 1.195, -0.356, 0.16, 0.143, 0.16, skin);
  body.box(0.332, 1.32, -0.348, 0.061, 0.132, 0.119, skin);
  body.box(0.409, 1.32, -0.347, 0.057, 0.097, 0.116, skin);
  body.box(0.297, 1.23, -0.359, 0.062, 0.079, 0.085, skin);
  body.box(0.441, 1.276, -0.369, 0.053, 0.04, 0.048, gold);

  head.box(-0.191, 1.226, -0.188, 0.382, 0.39, 0.376, skin);
  head.box(-0.205, 1.33, 0.112, 0.41, 0.31, 0.096, hair);
  for (const s of [-1, 1]) {
    head.box(s * 0.191 - 0.025, 1.393, -0.15, 0.05, 0.214, 0.322, hair);
    head.box(s * 0.202 - 0.022, 1.339, -0.081, 0.044, 0.09, 0.079, skin);
    head.box(s * 0.091 - 0.026, 1.397, -0.198, 0.052, 0.055, 0.017, ink);
    head.box(s * 0.091 - 0.046, 1.474, -0.202, 0.092, 0.026, 0.021, ivory);
    head.box(s * 0.09 - 0.04, 1.07, 0.205, 0.08, 0.525, 0.02, ivory);
  }
  head.box(-0.034, 1.35, -0.215, 0.068, 0.07, 0.048, [0.85, 0.56, 0.39]);
  head.box(-0.051, 1.298, -0.194, 0.102, 0.014, 0.012, ink);
  head.box(-0.227, 1.554, -0.217, 0.454, 0.298, 0.43, ivory);
  head.box(-0.232, 1.555, -0.222, 0.464, 0.065, 0.44, gold);
  for (const s of [-1, 1]) {
    const z = -s * 0.217;
    head.quad(
      [s * 0.227, 1.85, z],
      [-s * 0.227, 1.85, z],
      [0, 2.15, z],
      [0, 2.15, z],
      ivory,
    );
    head.quad(
      [s * 0.227, 1.85, -z],
      [s * 0.227, 1.85, z],
      [0, 2.15, z],
      [0, 2.15, -z],
      brocade,
    );
  }
  head.box(-0.029, 1.592, -0.224, 0.058, 0.517, 0.025, gold);
  head.box(-0.143, 1.817, -0.227, 0.286, 0.055, 0.03, gold);
  head.box(-0.036, 1.808, -0.239, 0.072, 0.074, 0.025, red);

  // Mirror the slanted lids and hot, cross-shaped pupils on the face.
  // Keep them on the head itself so bystanders see the same expression.
  const black: Color = [0.065, 0.008, 0.035];
  for (const s of [-1, 1]) {
    function slash(
      depth: number,
      color: Color,
      inner: number,
      low: number,
      high: number,
      outer: number,
      bottom: number,
      top: number,
    ) {
      const a = [s * inner, low, -depth] as const;
      const b = [s * inner, high, -depth] as const;
      const c = [s * outer, top, -depth] as const;
      const d = [s * outer, bottom, -depth] as const;
      if (s > 0) fury.quad(a, b, c, d, color, 3);
      else fury.quad(d, c, b, a, color, 3);
    }
    slash(0.203, black, 0.013, 1.444, 1.494, 0.189, 1.482, 1.546);
    slash(0.205, black, 0.023, 1.386, 1.454, 0.172, 1.405, 1.5);
    slash(0.207, [0.9, 0, 0.045], 0.033, 1.396, 1.44, 0.162, 1.416, 1.482);
    slash(0.209, [1, 0.24, 0.04], 0.067, 1.403, 1.45, 0.119, 1.408, 1.465);
    slash(0.211, ivory, 0.084, 1.396, 1.461, 0.1, 1.399, 1.466);
    slash(0.213, ivory, 0.05, 1.418, 1.427, 0.14, 1.434, 1.441);
  }
  fury.box(-0.056, 1.264, -0.2, 0.112, 0.068, 0.014, black, 3);
  fury.box(-0.041, 1.265, -0.201, 0.082, 0.017, 0.01, red, 3);
  fury.box(-0.045, 1.32, -0.201, 0.09, 0.012, 0.01, ivory, 3);
  return {
    body: new Float32Array(body.vertices),
    head: new Float32Array(head.vertices),
    fury: new Float32Array(fury.vertices),
  };
}

export function popeHeadYaw(view: { x: number; z: number }) {
  const dx = view.x - POPE.x;
  const dz = view.z - POPE.z;
  const attention = Math.max(0, Math.min(1, 10 - Math.hypot(dx, dz), dx + 0.5));
  return (
    Math.PI / 2 +
    Math.max(-0.94, Math.min(0.94, Math.atan2(dz, dx))) * attention
  );
}
