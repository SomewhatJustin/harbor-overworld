// Hand-lettered so the cut-in and the in-world exclamation match on all
// browsers, including phones without a heavy display font.
export function naniCaption() {
  const image = document.createElement('canvas');
  image.width = 1024;
  image.height = 512;
  const ctx = image.getContext('2d');
  if (!ctx) return;
  const n =
    'M0 238 L4 5 L49 2 L88 125 L81 6 L129 0 L123 230 L78 237 L43 117 L48 231 Z';
  const a =
    'M0 239 L36 2 L104 0 L138 234 L88 236 L84 195 L52 196 L47 232 Z M58 150 L79 150 L69 56 Z';
  const i = 'M0 4 L55 0 L48 234 L4 238 Z';
  const q =
    'M1 77 L5 25 L30 2 L99 0 L128 26 L121 100 L78 132 L76 167 L31 172 L30 112 L79 74 L80 44 L50 44 L47 71 Z M29 191 L78 185 L75 235 L26 240 Z';
  const letters = new Path2D();
  for (const [shape, x, y, size, angle] of [
    [n, 0, 13, 1, -6],
    [a, 156, -6, 1.05, 0],
    [n, 325, 3, 1, 2],
    [i, 473, 5, 1, 4],
    [q, 537, -19, 1.09, -4],
    [q, 696, -5, 1.03, 2],
    [q, 844, 14, 0.92, 9],
  ] as const) {
    const mat = new DOMMatrix().translate(x, y).rotate(angle).scale(size);
    letters.addPath(new Path2D(shape), mat);
  }
  ctx.translate(512, 256);
  ctx.rotate(-0.087);
  ctx.transform(0.92, 0, -0.18, 1, -419, -126);
  ctx.lineJoin = 'round';
  const outline = (color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(letters);
  };
  ctx.translate(6, 17);
  outline('#140009', 57);
  ctx.translate(-6, -17);
  outline('#ffedbd', 52);
  outline('#190211', 44);
  outline('#d41124', 22);
  outline('#400514', 11);
  const fill = ctx.createLinearGradient(0, -10, 0, 235);
  fill.addColorStop(0, '#ffffff');
  fill.addColorStop(0.51, '#fffde8');
  fill.addColorStop(0.52, '#ffe261');
  fill.addColorStop(1, '#ff7f11');
  ctx.fillStyle = fill;
  ctx.fill(letters, 'evenodd');
  return image;
}

// Premultiplied overlay. The flare follows the projected pupils through
// the zoom, then a single pulse washes over the first-person lightning.
export const comicFragment = `
  precision highp float;
  varying vec2 screen;
  uniform sampler2D caption;
  uniform float age, strike, aspect, eyeX, motion;

  float hash(float v) { return fract(sin(v * 43.13) * 1195.67); }

  void main() {
    vec2 p = screen * vec2(aspect, 1.);
    vec2 center = vec2(p.x, p.y - .2156);
    float edge = length(screen);
    vec4 fx;
    if (eyeX > 0.) {
      float beat = exp(-max(0.,age-.11)*9.);
      float a = atan(center.y, center.x) * 51.;
      float radius = length(vec2(screen.x,center.y));
      float seed = hash(floor(a));
      float reach = .54 + seed * .64 + motion * .058 * sin(age*17. + seed*13.);
      float taper = smoothstep(reach,reach+.24,radius);
      float lines = (1. - smoothstep(0.,.08,abs(fract(a)-.5)-(.07+seed*.28)*taper)) * taper;
      float shade = smoothstep(.36,1.27,radius) * .78 + .09;
      fx = vec4(.14,.0,.052,1.) * shade;
      fx = mix(fx, vec4(.043,.002,.019,1.), lines * .87);
      fx.rgb += vec3(.48,.005,.008) * taper * (1.-lines) * seed;
      vec2 d = abs(vec2(abs(center.x) - eyeX, center.y)) / eyeX;
      float aura = exp(-length(d)*2.8);
      float streak = exp(-d.y*27.-d.x*.89);
      float star = exp(-d.x*45.-d.y*4.);
      fx.rgb += vec3(1.,.015,.018)*(aura*.88+streak*1.32+star);
      fx.rgb += vec3(1.,.57,.29)*(streak + star)*(.52+beat);
      fx.rgb += vec3(1.,.15,.08)*beat*.22;
      float pop = smoothstep(.236,.312,age);
      float bounce = motion * sin((age-.31)*29.) * exp(-max(0.,age-.31)*10.);
      float w = min(.94,1.035/aspect) * (1.+bounce*.11) * mix(.68,1.,pop);
      vec2 uv = vec2(.5 + screen.x/(2.*w), .5-(screen.y+.535)/(w*aspect));
      vec4 ink = texture2D(caption,uv);
      fx = mix(fx,vec4(ink.rgb,1.),ink.a*pop);
    } else {
      float build = smoothstep(-.2,0.,strike);
      float shock = step(0.,strike)*exp(-max(0.,strike)*9.);
      float fade = smoothstep(.44,.68,strike);
      float rim = smoothstep(.22,1.42,edge);
      fx = vec4(.025,.036,.17,1.) * (rim*.76+.09)*build;
      fx.rgb += vec3(.21,.48,1.) * (rim*rim*.74+.36*shock)*build;
      fx = mix(fx,vec4(.81,.97,1.,1.),shock*(.24+.49*motion));
      fx = mix(fx,vec4(.012,.012,.045,1.),fade);
    }
    gl_FragColor = fx;
  }
`;
