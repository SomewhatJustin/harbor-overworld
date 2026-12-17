import { CATHEDRAL } from './cathedral';
import { surface } from './cathedral-mesh';

// One depth-tested point per flame adds a soft halo in a single draw.
export const glowVertex = `
  attribute vec4 lamp;
  uniform vec3 eye, right, up, forward;
  uniform vec2 scale;
  uniform float height, time;
  varying float intensity;
  void main() {
    vec3 relative = lamp.xyz - eye;
    float depth = dot(relative,forward);
    gl_Position = vec4(dot(relative,right)*scale.x, dot(relative,up)*scale.y, depth*1.00008-.101, depth);
    gl_PointSize = clamp(height * scale.y * lamp.w / max(.1,depth), 1.0, 256.0);
    intensity = (.44 + .06*sin(time*5.7 + lamp.x*3. + lamp.z*7.)) * (1. - smoothstep(24.,60.,depth));
  }
`;

export const glowFragment = `
  precision highp float;
  varying float intensity;
  void main() {
    vec2 offset = gl_PointCoord*2.0 - 1.0;
    float r = dot(offset,offset);
    float halo = pow(max(0.,1.-r),3.) / (1.+8.*r);
    gl_FragColor = vec4(1.,.52,.13,halo*intensity);
  }
`;

// Positions in the masonry shader use the builder's (across, depth, height)
// coordinates. A single glass atlas provides both the windows and their light.
export const cathedralLight = `
  uniform sampler2D stainedGlass;

  float lamp(vec3 delta) {
    return 1.0 / (1.0 + dot(delta,delta));
  }

  vec3 cathedralShade(vec3 paint, inout float mist, float surface) {
    vec3 p = vec3(${CATHEDRAL.z.toFixed(1)} - position.z, ${CATHEDRAL.x.toFixed(1)} - position.x, position.y - ${CATHEDRAL.y.toFixed(1)});
    float x = abs(p.x), d = p.y, h = p.z;
    bool crossing = abs(d-27.0) < 4.05;
    bool stairs = d > -.93 && d <= .58 && x > 5.41 && x < 10.71 && h < 12.;
    bool interior = stairs || (d > .58 && d < 36.92 && h < 18.0 && (
      x < 5.41 || (crossing && x < 16.2) || (x < 10.7 && h < 11.98)
    ));
    if (!interior) {
      float shade = .77 + .23 * smoothstep(.0,2.7,h);
      return paint * shade;
    }

    mist *= .4;
    // Marble tiles, dark bands under the piers, and a braided gold selvedge.
    if (surface == ${surface.marble}.0) {
      vec2 uv = vec2(p.x+d, p.x-d) * .61;
      vec2 joint = abs(fract(uv) - .5);
      float alternate = mod(floor(uv.x)+floor(uv.y),2.0);
      paint *= mix(vec3(.54,.58,.64),vec3(.94,.94,.96),alternate);
      paint *= 1.0 - .23 * step(.482,max(joint.x,joint.y));
      float border = abs(x-5.4);
      if (border < .57) paint *= border > .45 ? vec3(1.2,.87,.51) : vec3(.51,.48,.6);
      float pier = abs(mod(d-2.0,6.0)-3.0);
      if (d>26.0) pier = abs(mod(d-28.0,6.0)-3.0);
      paint *= .58 + .42*smoothstep(.65,1.9,max(border,pier));
      if (x<4.92 && d>6.0 && d<21.8) {
        float row = abs(mod(d+.475,5.7)-2.85);
        paint *= .64 + .36*smoothstep(.2,.89,abs(row-1.075));
      }
    } else if (surface == ${surface.carpet}.0) {
      float border = abs(x-1.43);
      float stitch = abs(fract(d*1.7)-.5);
      float brocade = border + stitch*.5;
      if (abs(border-.164)<.022 || abs(brocade-.15)<.04)
        paint = vec3(.94,.62,.22);
      else if (border<.164) paint *= .52;
      else paint *= .92 + .08*cos(12.0*x);
      paint *= .54 + .46*smoothstep(.28,.79,length(p.xy-vec2(0.,30.)));
    }

    // Cool vaults, warm light from the porch, chandeliers and altar candles.
    vec3 q = vec3(x,d,h);
    float entry = lamp(q * vec3(.4,.17,.29));
    float nave = lamp((vec3(x,abs(d-15.2),h)-vec3(0.,4.8,12.3)) * vec3(.34,.37,.32));
    float choir = lamp((q - vec3(1.85,33.55,2.38)) * vec3(.55,.53,.63));
    float votive = lamp((p - vec3(14.5,27.0,1.65)) * .5);
    float organ = lamp((p - vec3(-13.9,27.0,2.56)) * vec3(.59,.42,.29));
    float lantern = lamp((q - vec3(0.,27.,13.86)) * .28);
    float stair = lamp((q - vec3(8.3,1.25,6.4))*.42);
    float glow = entry*.93 + nave*.96 + choir*1.21 + votive*1.47 + lantern*.92 + stair*.87 + organ*1.31;
    vec3 light = vec3(.32,.37,.51) + vec3(1.,.61,.22)*glow;
    light += vec3(.105,.12,.15)*smoothstep(1.0,5.0,h);
    light *= .83 + .17*smoothstep(.0,.8,h);

    // Oblique shafts through the lancets. Use the same colored panes and
    // lead pattern on the paving, pews, and piers without casting extra rays.
    float offset = 10.1 - x;
    float bay = mod(d - offset * .47 - 5.,6.) - 3.;
    vec2 uv = vec2(bay/4.3+.5, 1.0-(h + offset*.83 - 1.78)/6.55);
    if (d > 5. && d < 26. && offset > .0 && min(uv.x,uv.y) > .0 && max(uv.x,uv.y) < 1.) {
      float tile = abs(d - offset*.47 - 14.) < 3. ? 2. : 3.;
      vec4 pane = texture2D(stainedGlass, (uv+vec2(tile,0.))*vec2(.25,.5),3.25);
      light += pane.rgb*pane.a*(p.x>0. ? 1.13 : .68)*smoothstep(.0,2.3,offset);
    }
    return paint * light;
  }
`;
