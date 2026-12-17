import {
  DROP_BASE,
  DROP_DURATION,
  DROP_HALF_WIDTH,
  DROP_HEIGHT,
  MARKS_PER_FACE,
  type PostMark,
  type FallingPost,
  visibleDrop,
} from './post-marks';
import {
  avatarMesh,
  robotMesh,
  coatIndex,
  COATS,
  crownMesh,
  gunMesh,
  nameplate,
} from './avatar';
import { boatMesh, type BoatPose } from './boat';
import { POPE } from './cathedral';
import { cathedralGlass } from './cathedral-glass';
import { cathedralLight, glowVertex, glowFragment } from './cathedral-light';
import { surface as cathedralSurface } from './cathedral-mesh';
import { landSharkMesh, type SharkPose } from './land-shark';
import type { deliveryPose } from './lighthouse-delivery';
import { ROBOT_KINDS, type RobotPose } from './robots';
import type { PlanePose } from './flight';
import type { View } from './movement';
import { popeHeadYaw, popeMesh } from './pope';
import { comicFragment, naniCaption } from './pope-comic';
import {
  lightningFragment,
  lightningMesh,
  reactionFrame,
  type PopeReaction,
} from './pope-reaction';
import type { Avatar } from './presence';
import { type CrownLocation, DEFAULT_KING_SCALE } from './presence-protocol';
import { seaplaneMesh } from './seaplane';
import {
  firstPersonFlare,
  MUZZLE_DURATION,
  type ShotEffect,
  shotEffectsMesh,
} from './shot-effects';
import {
  ground,
  Mesh,
  makeNoticeFaces,
  makeStations,
  makeTerrain,
  NOTICE,
  NOTICE_VERTICES,
  STATIONS,
  WATER,
} from './terrain';

const MAX_FRAMEBUFFER_PIXELS = 3_000_000;

const sky = `
  vec3 horizon(vec3 ray) {
    float light = pow(max(0.0, dot(normalize(vec3(ray.x, 0.0, ray.z)), vec3(.58, 0.0, -.815))), 4.0);
    return mix(vec3(.57,.63,.60), vec3(.99,.67,.40), .28 + light * .72);
  }
  vec3 skyTint(vec3 ray) {
    float h = max(0.0, ray.y);
    vec3 color = mix(horizon(ray), vec3(.155,.30,.33), smoothstep(0.0,.70,h));
    color += vec3(.12,.025,.02) * exp(-abs(h-.15) * 6.0);
    vec3 sun = normalize(vec3(.52,.159,-.84));
    vec2 sunPos = vec2(dot(ray-sun,vec3(.85,0.0,.53)), ray.y-sun.y);
    return color + vec3(.19,.125,.055) * exp(-length(sunPos)*7.0);
  }
`;

const skyVertex = `
  attribute vec2 pos;
  varying vec2 screen;
  void main() { screen = pos; gl_Position = vec4(pos, .9999, 1.0); }
`;
const skyFragment = `
  precision highp float;
  varying vec2 screen;
  uniform vec3 right, up, forward;
  uniform vec2 scale;
  ${sky}
  float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  void main() {
    vec3 ray = normalize(forward + right * screen.x / scale.x + up * screen.y / scale.y);
    float h = max(0.0, ray.y);
    vec3 color = skyTint(ray);
    vec3 sun = normalize(vec3(.52,.159,-.84));
    vec2 sunPos = vec2(dot(ray-sun,vec3(.85,0.0,.53)), ray.y-sun.y);
    if (dot(ray,sun) > .0) {
      vec2 sunPixel = floor(sunPos * 183.0 + .5) / 183.0;
      color = mix(color, vec3(1.0,.91,.66), step(length(sunPixel), .052));
    }
    if (h > .018) {
      vec2 cloud = floor(ray.xz / h * vec2(17.0,44.0));
      vec2 cell = floor(cloud / vec2(24.0,7.0));
      vec2 detail = mod(cloud,vec2(24.0,7.0));
      float seed = hash(cell);
      float cloudlet = step(abs(detail.x - (7.0 + seed * 8.0)), (9.0 - detail.y * 1.15) * seed);
      float opacity = cloudlet * step(.58, seed) * smoothstep(.03,.095,h) * (1.0 - smoothstep(.43,.76,h));
      vec3 shade = mix(vec3(.53,.49,.46), vec3(1.0,.75,.53), 1.0 - detail.y / 7.0);
      color = mix(color, shade, opacity * .47);
    }
    gl_FragColor = vec4(color,1.0);
  }
`;

const worldVertex = `
  attribute vec3 point, rgb;
  attribute float surface;
  uniform vec3 eye, right, up, forward;
  uniform vec2 scale;
  varying vec3 color, position;
  varying float material;
  #ifdef AVATAR
    uniform vec3 avatarOrigin;
    uniform vec2 avatarRotation;
    uniform vec2 avatarPitch;
    uniform float avatarStep;
    uniform float avatarScale;
  #endif
  void main() {
    vec3 p = point;
    #ifdef AVATAR
      if (surface >= 6.0) {
        float swing = avatarStep * (surface == 6.0 ? -1.0 : 1.0);
        p.z += swing * max(0.0, (1.05 - p.y) * 2.5);
      } else if (surface >= 4.0) {
        float leg = avatarStep * (surface == 4.0 ? 1.0 : -1.0) * max(0.0, 1.0 - p.y / .6);
        p.z += leg;
        p.y += max(0.0, leg * .42);
      }
      p.yz = vec2(avatarPitch.x * p.y - avatarPitch.y * p.z,
                  avatarPitch.y * p.y + avatarPitch.x * p.z);
      p.xz = vec2(avatarRotation.x * p.x - avatarRotation.y * p.z,
                  avatarRotation.y * p.x + avatarRotation.x * p.z);
      p = p * avatarScale + avatarOrigin;
    #endif
    vec3 relative = p - eye;
    float depth = dot(relative, forward);
    gl_Position = vec4(dot(relative,right)*scale.x, dot(relative,up)*scale.y, depth * 1.00008 - .101, depth);
    color = rgb;
    position = p;
    #ifdef AVATAR
      material = surface < 4.0 ? surface : 0.0;
    #else
      material = surface;
    #endif
  }
`;
const worldFragment = `
  precision highp float;
  uniform vec3 eye;
  uniform float time;
  varying vec3 color, position;
  varying float material;
  ${sky}
  ${cathedralLight}
  float hash(vec3 p) { return fract(sin(dot(p,vec3(41.43,37.93,69.15)))*43758.5453); }
  void main() {
    // Perspective interpolation can leave the surface ID just below its
    // integer value, especially across long walls and floors.
    float surface = floor(material + .5);
    vec3 relative = position-eye;
    float distance = length(relative);
    vec3 ray = relative/max(.001,distance);
    vec3 fog = mix(horizon(ray),vec3(.38,.53,.52),.42);
    float mist = 1.0 - exp(-distance * .0105);
    vec3 paint = color;
    if (surface == 1.0) {
      vec2 tile = floor(position.xz * 9.0) / 9.0;
      vec2 ripple = vec2(floor(tile.x*1.28 + sin(tile.y*.54)*1.72), floor(tile.y*2.9+time*.67));
      float fleck = hash(vec3(ripple,0.0));
      float band = fract((tile.y + sin(tile.x*.85)*.12 + time*.22)*3.6);
      float glint = step(.77,fleck)*step(.79,band);
      float sunPath = exp(-abs(ray.x-.53)*7.0) * smoothstep(-.5,-.03,ray.y);
      paint = mix(vec3(.20,.36,.36), vec3(.50,.56,.46), sunPath * .78);
      paint += glint*mix(vec3(.10,.16,.14), vec3(.43,.33,.13), sunPath);
      paint += .049 * step(.74,band);
      float seaMist = (1.0 - exp(-distance * .0075)) * .84;
      vec3 sea = mix(paint, fog, seaMist);
      gl_FragColor = vec4(mix(sea, skyTint(ray), smoothstep(260.0, 900.0, distance)), 1.0);
      return;
    } else if (surface != 3.0) {
      vec3 pixel = floor(position * 12.0 + .001);
      paint *= .88 + hash(pixel) * .23;
      if (surface == 2.0 || surface == ${cathedralSurface.ashlar}.0) {
        float layer = fract(position.y);
        paint *= (.78 + step(.09,layer)*.22) * (1.0 + step(.9,layer)*.14);
      }
      if (surface >= ${cathedralSurface.plain}.0) paint = cathedralShade(paint, mist, surface);
    } else {
      mist *= .45;
      paint *= .99 + .035 * sin(time*2.8 + position.x + position.z);
    }
    gl_FragColor = vec4(mix(paint,fog,mist*.84),1.0);
  }
`;

const noticeVertex = `
  attribute vec3 point;
  attribute vec2 paperUv;
  uniform vec3 eye, right, up, forward;
  uniform vec2 scale;
  varying vec2 uv;
  varying vec3 relative;
  void main() {
    relative = point - eye;
    float depth = dot(relative, forward);
    gl_Position = vec4(dot(relative,right)*scale.x, dot(relative,up)*scale.y, depth * 1.00008 - .101, depth);
    uv = paperUv;
  }
`;

const noticeFragment = `
  precision highp float;
  uniform sampler2D paper;
  uniform int markCount;
  uniform vec2 marks[${MARKS_PER_FACE}];
  varying vec2 uv;
  varying vec3 relative;
  ${sky}
  void main() {
    float distance = length(relative);
    vec3 fog = mix(horizon(relative), vec3(.38,.53,.52), .42);
    float mist = (1.0 - exp(-distance * .0105)) * .84;
    vec4 ink = texture2D(paper, uv);
    if (ink.a < .5) discard;
    for (int i = 0; i < ${MARKS_PER_FACE}; i++) {
      if (i >= markCount) break;
      vec2 offset = (uv - marks[i]) * vec2(1.0, .72);
      float radius = length(offset) + .0016 * sin(atan(offset.y, offset.x) * 7.0);
      float tear = 1.0 - smoothstep(.013, .020, radius);
      float puncture = 1.0 - smoothstep(.007, .011, radius);
      ink.rgb = mix(ink.rgb, vec3(.29,.16,.092), tear * .76);
      ink.rgb = mix(ink.rgb, vec3(.065,.046,.036), puncture);
    }
    gl_FragColor = vec4(mix(ink.rgb, fog, mist), 1.0);
  }
`;

const beaconFragment = `
  precision highp float;
  varying vec2 uv;
  uniform float time;
  void main() {
    float height = 1.0 - uv.y;
    float edge = abs(uv.x * 2.0 - 1.0) / mix(1.0, .68, height);
    float core = 1.0 - smoothstep(.04, .23, edge);
    float halo = 1.0 - smoothstep(.05, 1.0, edge);
    float pulse = pow(.5 + .5 * sin(height * 55.0 - time * 6.0), 4.0);
    float fade = 1.0 - smoothstep(.69, 1.0, height);
    vec3 light = mix(vec3(1.0, .55, .14), vec3(1.0, .97, .73), core);
    gl_FragColor = vec4(light, (halo * .34 + core * (.51 + pulse * .12)) * fade);
  }
`;

function compile(gl: WebGLRenderingContext, vertex: string, fragment: string) {
  function shader(type: number, source: string) {
    const result = gl.createShader(type);
    if (!result) throw new Error('Could not initialize WebGL.');
    gl.shaderSource(result, source);
    gl.compileShader(result);
    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) {
      throw new Error(
        gl.getShaderInfoLog(result) ?? 'Shader compilation failed.',
      );
    }
    return result;
  }
  const program = gl.createProgram();
  if (!program) throw new Error('Could not initialize WebGL.');
  const vs = shader(gl.VERTEX_SHADER, vertex);
  const fs = shader(gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'Shader linking failed.');
  }
  return program;
}

function avatarScaleFor(avatar: Avatar) {
  return avatar.king ? (avatar.kingScale ?? DEFAULT_KING_SCALE) : 1;
}

export function createRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) throw new Error('WebGL is unavailable in this browser.');
  const context = gl;
  const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
  const maxAnisotropy = anisotropy
    ? Math.min(8, gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT))
    : 1;
  const skyProgram = compile(gl, skyVertex, skyFragment);
  const comicProgram = compile(gl, skyVertex, comicFragment);
  const comicPosition = gl.getAttribLocation(comicProgram, 'pos');
  const comicAge = gl.getUniformLocation(comicProgram, 'age');
  const comicStrike = gl.getUniformLocation(comicProgram, 'strike');
  const comicAspect = gl.getUniformLocation(comicProgram, 'aspect');
  const comicEyeX = gl.getUniformLocation(comicProgram, 'eyeX');
  const comicMotion = gl.getUniformLocation(comicProgram, 'motion');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let caption: WebGLTexture | null = null;
  const worldProgram = compile(gl, worldVertex, worldFragment);
  const boltProgram = compile(gl, worldVertex, lightningFragment);
  const avatarProgram = compile(
    gl,
    `#define AVATAR\n${worldVertex}`,
    worldFragment,
  );
  const noticeProgram = compile(gl, noticeVertex, noticeFragment);
  const beaconProgram = compile(gl, noticeVertex, beaconFragment);
  const glowProgram = compile(gl, glowVertex, glowFragment);
  const { vertices, obstacles, glass, lights } = makeTerrain();
  const glowBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, glowBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, lights, gl.STATIC_DRAW);
  const screen = gl.createBuffer();
  const terrain = gl.createBuffer();
  const stations = gl.createBuffer();
  const noticeFaces = gl.createBuffer();
  const glassFaces = gl.createBuffer();
  const glassImage = cathedralGlass();
  const glassTexture = glassImage && createTexture(true);
  if (glassTexture && glassImage) uploadTexture(glassTexture, glassImage, true);
  gl.bindBuffer(gl.ARRAY_BUFFER, glassFaces);
  gl.bufferData(gl.ARRAY_BUFFER, glass, gl.STATIC_DRAW);
  const nameplateFace = gl.createBuffer();
  const dropTextures = new Map<string, WebGLTexture>();
  const nameTextures = new Map<
    string,
    { name: string; texture: WebGLTexture; halfWidth: number }
  >();
  function uploadMesh(data: Float32Array) {
    const buffer = context.createBuffer();
    context.bindBuffer(context.ARRAY_BUFFER, buffer);
    context.bufferData(context.ARRAY_BUFFER, data, context.STATIC_DRAW);
    return { buffer, count: data.length / 7 };
  }
  const avatarMeshes = COATS.map((_, index) => uploadMesh(avatarMesh(index)));
  const pope = popeMesh();
  const vestments = uploadMesh(pope.body);
  const mitre = uploadMesh(pope.head);
  const fury = uploadMesh(pope.fury);
  const robotMeshes = new Map(
    ([...ROBOT_KINDS, 'lighthouse'] as const).map((kind) => {
      const model = robotMesh(kind);
      return [
        kind,
        { body: uploadMesh(model.body), head: uploadMesh(model.head) },
      ];
    }),
  );
  const towBuffer = gl.createBuffer();
  const crown = uploadMesh(crownMesh());
  const crownPickup = uploadMesh(crownMesh(0));
  const harborBoat = uploadMesh(boatMesh());
  const sharkMesh = landSharkMesh();
  const landShark = uploadMesh(sharkMesh.body);
  const sharkLegs = uploadMesh(sharkMesh.legs);
  const harborSeaplane = uploadMesh(seaplaneMesh());
  const heldGun = uploadMesh(gunMesh());
  const firstPersonGun = uploadMesh(gunMesh(true));
  const firstPersonFlash = uploadMesh(firstPersonFlare());
  const shotBuffer = gl.createBuffer();
  const noticeTextures: WebGLTexture[] = [];
  let stationVertices = 0;
  gl.bindBuffer(gl.ARRAY_BUFFER, screen);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  gl.bindBuffer(gl.ARRAY_BUFFER, terrain);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  gl.enable(gl.CULL_FACE);

  function uniformLocations(program: WebGLProgram) {
    return {
      eye: context.getUniformLocation(program, 'eye'),
      right: context.getUniformLocation(program, 'right'),
      up: context.getUniformLocation(program, 'up'),
      forward: context.getUniformLocation(program, 'forward'),
      scale: context.getUniformLocation(program, 'scale'),
    };
  }
  const skyUniforms = uniformLocations(skyProgram);
  const worldUniforms = uniformLocations(worldProgram);
  const boltUniforms = uniformLocations(boltProgram);
  const avatarUniforms = uniformLocations(avatarProgram);
  const avatarOrigin = gl.getUniformLocation(avatarProgram, 'avatarOrigin');
  const avatarRotation = gl.getUniformLocation(avatarProgram, 'avatarRotation');
  const avatarPitch = gl.getUniformLocation(avatarProgram, 'avatarPitch');
  const avatarStep = gl.getUniformLocation(avatarProgram, 'avatarStep');
  const avatarScale = gl.getUniformLocation(avatarProgram, 'avatarScale');
  const avatarTime = gl.getUniformLocation(avatarProgram, 'time');
  const noticeUniforms = uniformLocations(noticeProgram);
  const markCount = gl.getUniformLocation(noticeProgram, 'markCount');
  const markPositions = gl.getUniformLocation(noticeProgram, 'marks[0]');
  const paperMarks = new Map<string, Float32Array>();
  const beaconUniforms = uniformLocations(beaconProgram);
  const glowUniforms = uniformLocations(glowProgram);
  const glowHeight = gl.getUniformLocation(glowProgram, 'height');
  const glowTime = gl.getUniformLocation(glowProgram, 'time');
  const glowLamp = gl.getAttribLocation(glowProgram, 'lamp');
  const beaconTime = gl.getUniformLocation(beaconProgram, 'time');
  const beaconPoint = gl.getAttribLocation(beaconProgram, 'point');
  const beaconUv = gl.getAttribLocation(beaconProgram, 'paperUv');
  const timeUniform = gl.getUniformLocation(worldProgram, 'time');
  const screenPosition = gl.getAttribLocation(skyProgram, 'pos');
  function meshAttributes(program: WebGLProgram) {
    return [
      context.getAttribLocation(program, 'point'),
      context.getAttribLocation(program, 'rgb'),
      context.getAttribLocation(program, 'surface'),
    ] as const;
  }
  const worldAttributes = meshAttributes(worldProgram);
  const boltAttributes = meshAttributes(boltProgram);
  const avatarAttributes = meshAttributes(avatarProgram);
  const noticePoint = gl.getAttribLocation(noticeProgram, 'point');
  const paperUv = gl.getAttribLocation(noticeProgram, 'paperUv');

  function uploadTexture(
    texture: WebGLTexture,
    image: HTMLCanvasElement,
    mipmapped = false,
  ) {
    context.bindTexture(context.TEXTURE_2D, texture);
    context.texImage2D(
      context.TEXTURE_2D,
      0,
      context.RGBA,
      context.RGBA,
      context.UNSIGNED_BYTE,
      image,
    );
    if (mipmapped) context.generateMipmap(context.TEXTURE_2D);
  }

  function createTexture(mipmapped = false) {
    const texture = context.createTexture();
    if (!texture) return null;
    context.bindTexture(context.TEXTURE_2D, texture);
    context.texParameteri(
      context.TEXTURE_2D,
      context.TEXTURE_MIN_FILTER,
      mipmapped ? context.LINEAR_MIPMAP_LINEAR : context.LINEAR,
    );
    context.texParameteri(
      context.TEXTURE_2D,
      context.TEXTURE_MAG_FILTER,
      context.LINEAR,
    );
    context.texParameteri(
      context.TEXTURE_2D,
      context.TEXTURE_WRAP_S,
      context.CLAMP_TO_EDGE,
    );
    context.texParameteri(
      context.TEXTURE_2D,
      context.TEXTURE_WRAP_T,
      context.CLAMP_TO_EDGE,
    );
    if (mipmapped && anisotropy)
      context.texParameterf(
        context.TEXTURE_2D,
        anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,
        maxAnisotropy,
      );
    return texture;
  }

  function setNotice(index: number, image: HTMLCanvasElement) {
    const texture = noticeTextures[index];
    if (texture) uploadTexture(texture, image, true);
  }

  function nameTexture(key: string, id: number, name: string) {
    const cached = nameTextures.get(key);
    if (cached?.name === name) return cached;
    const image = nameplate(id, name);
    const texture = image && (cached?.texture ?? createTexture());
    if (!image || !texture) return undefined;
    uploadTexture(texture, image);
    const label = { name, texture, halfWidth: (image.width * 0.45) / 128 };
    nameTextures.set(key, label);
    return label;
  }

  return {
    obstacles,
    setNotice,
    setDrop(id: string, image: HTMLCanvasElement) {
      const texture = dropTextures.get(id);
      if (texture) uploadTexture(texture, image, true);
    },
    setPostMarks(marks: readonly PostMark[], day: string) {
      paperMarks.clear();
      const grouped = new Map<string, number[]>();
      for (const mark of marks) {
        if (mark.kind === 'board' && mark.day !== day) continue;
        const key =
          mark.kind === 'board'
            ? `board:${mark.station}:${mark.side}`
            : `drop:${mark.id}`;
        const points = grouped.get(key) ?? [];
        points.push(mark.u, mark.v);
        grouped.set(key, points);
      }
      for (const [key, points] of grouped) {
        paperMarks.set(
          key,
          new Float32Array(points.slice(-2 * MARKS_PER_FACE)),
        );
      }
    },
    setStations(pages: readonly HTMLCanvasElement[]) {
      const mesh = makeStations(pages.length);
      stationVertices = mesh.length / 7;
      context.bindBuffer(context.ARRAY_BUFFER, stations);
      context.bufferData(context.ARRAY_BUFFER, mesh, context.STATIC_DRAW);
      context.bindBuffer(context.ARRAY_BUFFER, noticeFaces);
      context.bufferData(
        context.ARRAY_BUFFER,
        makeNoticeFaces(pages.length),
        context.STATIC_DRAW,
      );
      while (noticeTextures.length > pages.length)
        context.deleteTexture(noticeTextures.pop() ?? null);
      for (const [index, page] of pages.entries()) {
        if (!noticeTextures[index]) {
          const texture = createTexture(true);
          if (!texture) break;
          noticeTextures.push(texture);
        }
        setNotice(index, page);
      }
    },
    contextLost: () => context.isContextLost(),
    draw(
      playerView: View,
      time: number,
      avatars: readonly Avatar[],
      drops: readonly FallingPost[],
      crownLocation: CrownLocation | undefined,
      showHeldGun: boolean,
      boat: BoatPose,
      plane: PlanePose,
      shark: SharkPose | undefined,
      robots: readonly RobotPose[],
      shots: readonly ShotEffect[],
      delivery: ReturnType<typeof deliveryPose> | undefined,
      photographing = false,
      reaction?: PopeReaction,
    ) {
      const gl = context;
      const cssWidth = Math.max(1, canvas.clientWidth);
      const cssHeight = Math.max(1, canvas.clientHeight);
      const aspect = cssWidth / cssHeight;
      const frame =
        reaction && !photographing
          ? reactionFrame(
              reaction,
              time,
              playerView,
              avatars,
              aspect,
              reducedMotion.matches,
            )
          : undefined;
      const view = frame?.camera ?? playerView;
      if (frame && !caption) {
        const image = naniCaption();
        if (image) {
          caption = createTexture(true);
          if (caption) uploadTexture(caption, image, true);
        }
      }
      const pixelRatio = Math.min(
        devicePixelRatio,
        2,
        Math.sqrt(MAX_FRAMEBUFFER_PIXELS / (cssWidth * cssHeight)),
      );
      const width = Math.max(1, Math.round(cssWidth * pixelRatio));
      const height = Math.max(1, Math.round(cssHeight * pixelRatio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      const sy = Math.sin(view.yaw);
      const cy = Math.cos(view.yaw);
      const sp = Math.sin(view.pitch);
      const cp = Math.cos(view.pitch);
      const verticalScale = 1.54;
      function camera(locations: ReturnType<typeof uniformLocations>) {
        gl.uniform3f(locations.eye, view.x, view.y, view.z);
        gl.uniform3f(locations.right, cy, 0, sy);
        gl.uniform3f(locations.up, -sy * sp, cp, cy * sp);
        gl.uniform3f(locations.forward, sy * cp, sp, -cy * cp);
        gl.uniform2f(locations.scale, verticalScale / aspect, verticalScale);
      }
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(skyProgram);
      camera(skyUniforms);
      gl.bindBuffer(gl.ARRAY_BUFFER, screen);
      gl.enableVertexAttribArray(screenPosition);
      gl.vertexAttribPointer(screenPosition, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disableVertexAttribArray(screenPosition);

      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(worldProgram);
      camera(worldUniforms);
      gl.uniform1f(timeUniform, time);
      gl.bindTexture(gl.TEXTURE_2D, glassTexture);
      function mesh(
        buffer: WebGLBuffer | null,
        count: number,
        [point, rgb, surface]: typeof worldAttributes,
      ) {
        if (!count) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.vertexAttribPointer(point, 3, gl.FLOAT, false, 28, 0);
        gl.vertexAttribPointer(rgb, 3, gl.FLOAT, false, 28, 12);
        gl.vertexAttribPointer(surface, 1, gl.FLOAT, false, 28, 24);
        gl.drawArrays(gl.TRIANGLES, 0, count);
      }
      for (const attr of worldAttributes) gl.enableVertexAttribArray(attr);
      mesh(terrain, vertices.length / 7, worldAttributes);
      mesh(stations, stationVertices, worldAttributes);
      if (delivery?.tow) {
        const cable = new Mesh();
        const { from: a, to: b } = delivery.tow;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const halfWidth = 0.038;
        const crossX = (-dz * halfWidth) / Math.hypot(dx, dz);
        const crossZ = (dx * halfWidth) / Math.hypot(dx, dz);
        const color = [0.9, 0.76, 0.43] as const;
        cable.quad(
          [a.x + crossX, a.y, a.z + crossZ],
          [a.x - crossX, a.y, a.z - crossZ],
          [b.x - crossX, b.y, b.z - crossZ],
          [b.x + crossX, b.y, b.z + crossZ],
          color,
          3,
        );
        cable.quad(
          [a.x, a.y - halfWidth, a.z],
          [a.x, a.y + halfWidth, a.z],
          [b.x, b.y + halfWidth, b.z],
          [b.x, b.y - halfWidth, b.z],
          color,
          3,
        );
        gl.bindBuffer(gl.ARRAY_BUFFER, towBuffer);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array(cable.vertices),
          gl.DYNAMIC_DRAW,
        );
        gl.disable(gl.CULL_FACE);
        mesh(towBuffer, cable.vertices.length / 7, worldAttributes);
        gl.enable(gl.CULL_FACE);
      }
      for (const attr of worldAttributes) gl.disableVertexAttribArray(attr);

      const pickupY = crownLocation
        ? ground(crownLocation.x, crownLocation.z) +
          0.55 +
          Math.sin(time * 2.5) * 0.12
        : 0;
      const visible = frame?.closeup
        ? []
        : avatars.filter((avatar) => {
            const scale = avatarScaleFor(avatar);
            return (
              Math.hypot(avatar.x - view.x, avatar.z - view.z) >=
                0.55 * scale ||
              view.y < avatar.y ||
              view.y > avatar.y + 1.75 * scale
            );
          });
      gl.useProgram(avatarProgram);
      camera(avatarUniforms);
      gl.uniform1f(avatarTime, time);
      for (const attr of avatarAttributes) gl.enableVertexAttribArray(attr);
      gl.uniform1f(avatarScale, 1);
      gl.uniform1f(avatarStep, 0);
      gl.uniform3f(avatarOrigin, plane.x, plane.y, plane.z);
      gl.uniform2f(avatarRotation, Math.cos(plane.yaw), Math.sin(plane.yaw));
      gl.uniform2f(avatarPitch, Math.cos(plane.pitch), Math.sin(plane.pitch));
      mesh(harborSeaplane.buffer, harborSeaplane.count, avatarAttributes);
      gl.uniform2f(avatarPitch, 1, 0);
      gl.uniform3f(avatarOrigin, POPE.x, POPE.y + 0.049, POPE.z);
      const facing = frame?.furious ? frame.facing : popeHeadYaw(view);
      if (frame?.furious)
        gl.uniform2f(avatarRotation, Math.cos(facing), Math.sin(facing));
      else gl.uniform2f(avatarRotation, 0, 1);
      mesh(vestments.buffer, vestments.count, avatarAttributes);
      gl.uniform2f(avatarRotation, Math.cos(facing), Math.sin(facing));
      mesh(mitre.buffer, mitre.count, avatarAttributes);
      if (frame?.furious) mesh(fury.buffer, fury.count, avatarAttributes);
      gl.uniform3f(avatarOrigin, boat.x, WATER, boat.z);
      gl.uniform2f(avatarRotation, Math.cos(boat.yaw), Math.sin(boat.yaw));
      mesh(harborBoat.buffer, harborBoat.count, avatarAttributes);
      if (shark) {
        gl.uniform3f(avatarOrigin, shark.x, shark.y, shark.z);
        gl.uniform2f(avatarRotation, Math.cos(shark.yaw), Math.sin(shark.yaw));
        gl.uniform1f(
          avatarStep,
          shark.walking ? Math.sin(time * 17) * 0.27 : 0,
        );
        mesh(landShark.buffer, landShark.count, avatarAttributes);
        if (!shark.inWater)
          mesh(sharkLegs.buffer, sharkLegs.count, avatarAttributes);
      }
      if (crownLocation) {
        const { x, z } = crownLocation;
        gl.uniform3f(avatarOrigin, x, pickupY, z);
        gl.uniform1f(avatarScale, 2);
        gl.uniform2f(
          avatarRotation,
          Math.cos(time * 1.4),
          Math.sin(time * 1.4),
        );
        gl.uniform1f(avatarStep, 0);
        mesh(crownPickup.buffer, crownPickup.count, avatarAttributes);
      }
      for (const avatar of visible) {
        const model = avatarMeshes[coatIndex(avatar.id)];
        gl.uniform3f(avatarOrigin, avatar.x, avatar.y, avatar.z);
        gl.uniform1f(avatarScale, avatarScaleFor(avatar));
        gl.uniform2f(
          avatarRotation,
          Math.cos(avatar.yaw),
          Math.sin(avatar.yaw),
        );
        gl.uniform1f(
          avatarStep,
          avatar.walking ? Math.sin(time * 14 + avatar.id) * 0.18 : 0,
        );
        mesh(model.buffer, model.count, avatarAttributes);
        if (avatar.king) {
          mesh(crown.buffer, crown.count, avatarAttributes);
          mesh(heldGun.buffer, heldGun.count, avatarAttributes);
        }
      }
      gl.uniform1f(avatarScale, 1);
      for (const robot of robots) {
        if (
          Math.hypot(robot.x - view.x, robot.z - view.z) < 0.55 &&
          view.y >= robot.y &&
          view.y <= robot.y + 1.75
        )
          continue;
        const model = robotMeshes.get(robot.kind);
        if (!model) continue;
        const sprinting = robot.action === 'sprinting';
        const walking = robot.action === 'walking' || sprinting;
        const lean =
          robot.action === 'sinking'
            ? (1.25 - robot.y) * 0.8
            : robot.action === 'disabled'
              ? 1.25
              : sprinting || robot.action === 'greeting'
                ? -0.08
                : robot.kind === 'dockhand' && robot.action === 'working'
                  ? 0.11 + Math.sin(time * 3) * 0.06
                  : 0;
        gl.uniform2f(avatarPitch, Math.cos(lean), Math.sin(lean));
        gl.uniform3f(avatarOrigin, robot.x, robot.y, robot.z);
        gl.uniform2f(avatarRotation, Math.cos(robot.yaw), Math.sin(robot.yaw));
        const cadence = sprinting ? 27 : robot.kind === 'courier' ? 16 : 10;
        gl.uniform1f(
          avatarStep,
          walking ? Math.sin(time * cadence) * (sprinting ? 0.25 : 0.15) : 0,
        );
        mesh(model.body.buffer, model.body.count, avatarAttributes);
        const headYaw =
          robot.action === 'sinking' || robot.action === 'disabled'
            ? robot.yaw
            : robot.headYaw;
        gl.uniform2f(avatarRotation, Math.cos(headYaw), Math.sin(headYaw));
        mesh(model.head.buffer, model.head.count, avatarAttributes);
      }
      gl.uniform2f(avatarPitch, 1, 0);
      if (delivery) {
        const model = robotMeshes.get('lighthouse');
        if (model) {
          const { x, y, z, yaw } = delivery.robot;
          gl.uniform3f(avatarOrigin, x, y, z);
          gl.uniform2f(avatarRotation, Math.cos(yaw), Math.sin(yaw));
          gl.uniform1f(avatarStep, 0);
          mesh(model.body.buffer, model.body.count, avatarAttributes);
          mesh(model.head.buffer, model.head.count, avatarAttributes);
        }
      }
      for (const attr of avatarAttributes) gl.disableVertexAttribArray(attr);

      const activeNames = new Set<string>();
      const popeDistance = Math.hypot(
        view.x - POPE.x,
        view.y - POPE.y - 1.5,
        view.z - POPE.z,
      );
      const nearPope =
        !photographing && !frame?.ownShot && popeDistance < (frame ? 24 : 9);
      if (nearPope) activeNames.add('pope');
      for (const avatar of avatars) {
        activeNames.add(String(avatar.id));
        if (avatar.chat?.text) activeNames.add(`chat:${avatar.id}`);
      }
      for (const [key, { texture }] of nameTextures) {
        if (!activeNames.has(key)) {
          gl.deleteTexture(texture);
          nameTextures.delete(key);
        }
      }
      const visibleDrops = drops.filter((drop) =>
        visibleDrop(drop, view, time),
      );
      const activeDrops = new Set(visibleDrops.map((drop) => drop.id));
      for (const [key, texture] of dropTextures) {
        if (!activeDrops.has(key)) {
          gl.deleteTexture(texture);
          dropTextures.delete(key);
        }
      }
      const nearby = visible.filter(
        ({ x, z }) => Math.hypot(x - view.x, z - view.z) < 17,
      );
      function drawBillboard(
        x: number,
        z: number,
        bottom: number,
        halfWidth: number,
        height: number,
      ) {
        const leftX = x - cy * halfWidth;
        const leftZ = z - sy * halfWidth;
        const rightX = x + cy * halfWidth;
        const rightZ = z + sy * halfWidth;
        const top = bottom + height;
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([
            leftX,
            bottom,
            leftZ,
            0,
            1,
            rightX,
            bottom,
            rightZ,
            1,
            1,
            rightX,
            top,
            rightZ,
            1,
            0,
            leftX,
            bottom,
            leftZ,
            0,
            1,
            rightX,
            top,
            rightZ,
            1,
            0,
            leftX,
            top,
            leftZ,
            0,
            0,
          ]),
          gl.DYNAMIC_DRAW,
        );
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      if (
        glassTexture ||
        nearPope ||
        noticeTextures.length ||
        nearby.length ||
        visibleDrops.length
      ) {
        gl.useProgram(noticeProgram);
        camera(noticeUniforms);
        gl.enableVertexAttribArray(noticePoint);
        gl.enableVertexAttribArray(paperUv);
        function bindFaces(buffer: WebGLBuffer | null) {
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.vertexAttribPointer(noticePoint, 3, gl.FLOAT, false, 20, 0);
          gl.vertexAttribPointer(paperUv, 2, gl.FLOAT, false, 20, 12);
        }
        if (glassTexture) {
          bindFaces(glassFaces);
          gl.bindTexture(gl.TEXTURE_2D, glassTexture);
          gl.uniform1i(markCount, 0);
          gl.drawArrays(gl.TRIANGLES, 0, glass.length / 5);
        }
        bindFaces(noticeFaces);
        function showDamage(points?: Float32Array) {
          gl.uniform1i(markCount, (points?.length ?? 0) / 2);
          if (points) gl.uniform2fv(markPositions, points);
        }
        for (const [index, texture] of noticeTextures.entries()) {
          gl.bindTexture(gl.TEXTURE_2D, texture);
          const front = paperMarks.get(`board:${index}:1`);
          const back = paperMarks.get(`board:${index}:-1`);
          const offset = index * NOTICE_VERTICES;
          if (front || back) {
            showDamage(front);
            gl.drawArrays(gl.TRIANGLES, offset, 6);
            showDamage(back);
            gl.drawArrays(gl.TRIANGLES, offset + 6, 6);
          } else {
            showDamage();
            gl.drawArrays(gl.TRIANGLES, offset, NOTICE_VERTICES);
          }
        }
        showDamage();
        bindFaces(nameplateFace);

        function billboard(
          texture: WebGLTexture,
          x: number,
          z: number,
          bottom: number,
          halfWidth: number,
          height: number,
        ) {
          gl.bindTexture(gl.TEXTURE_2D, texture);
          drawBillboard(x, z, bottom, halfWidth, height);
        }

        if (
          nearPope &&
          frame &&
          caption &&
          frame.age >= 0.24 &&
          frame.strike < 0.12
        ) {
          const size = Math.min(1.5, popeDistance * aspect * 0.42);
          billboard(caption, POPE.x, POPE.z, POPE.y + 2.14, size, size);
        } else if (nearPope && !frame) {
          const label = nameTexture('pope', 4, 'The Pope');
          const size = Math.min(1, popeDistance * aspect * 0.31);
          if (label)
            billboard(
              label.texture,
              POPE.x,
              POPE.z,
              POPE.y + 2.3,
              label.halfWidth * size,
              0.225 * size,
            );
        }
        for (const avatar of photographing ? [] : nearby) {
          const labelY =
            avatar.y + (avatar.king ? 1.82 * avatarScaleFor(avatar) : 1.63);
          const label = nameTexture(
            String(avatar.id),
            avatar.id,
            avatar.name ?? `Guest ${avatar.id}`,
          );
          if (label)
            billboard(
              label.texture,
              avatar.x,
              avatar.z,
              labelY,
              label.halfWidth,
              0.225,
            );
          if (avatar.chat?.text) {
            const chat = nameTexture(
              `chat:${avatar.id}`,
              avatar.id,
              avatar.chat.text,
            );
            if (chat)
              billboard(
                chat.texture,
                avatar.x,
                avatar.z,
                labelY + 0.3,
                Math.max(chat.halfWidth, 0.72),
                0.29,
              );
          }
        }
        for (const drop of visibleDrops) {
          let texture = dropTextures.get(drop.id);
          if (!texture) {
            texture = createTexture(true) ?? undefined;
            if (!texture) continue;
            uploadTexture(texture, drop.paper, true);
            dropTextures.set(drop.id, texture);
          }
          const progress = Math.min(1, (time - drop.start) / DROP_DURATION);
          const elevation = 12 * (1 - progress * progress);
          showDamage(paperMarks.get(`drop:${drop.id}`));
          billboard(
            texture,
            drop.x,
            drop.z,
            drop.y + DROP_BASE + elevation,
            DROP_HALF_WIDTH * drop.scale,
            DROP_HEIGHT * drop.scale,
          );
        }
        gl.disableVertexAttribArray(noticePoint);
        gl.disableVertexAttribArray(paperUv);
      }
      // Halos fade out at 60 units. The front lanterns are 44 from the Pope.
      if (popeDistance < 104) {
        gl.useProgram(glowProgram);
        camera(glowUniforms);
        gl.uniform1f(glowHeight, height);
        gl.uniform1f(glowTime, time);
        gl.bindBuffer(gl.ARRAY_BUFFER, glowBuffer);
        gl.enableVertexAttribArray(glowLamp);
        gl.vertexAttribPointer(glowLamp, 4, gl.FLOAT, false, 16, 0);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.drawArrays(gl.POINTS, 0, lights.length / 4);
        gl.disable(gl.BLEND);
        gl.depthMask(true);
        gl.disableVertexAttribArray(glowLamp);
      }
      if (crownLocation && !photographing) {
        gl.useProgram(beaconProgram);
        camera(beaconUniforms);
        gl.uniform1f(beaconTime, time);
        gl.bindBuffer(gl.ARRAY_BUFFER, nameplateFace);
        gl.enableVertexAttribArray(beaconPoint);
        gl.enableVertexAttribArray(beaconUv);
        gl.vertexAttribPointer(beaconPoint, 3, gl.FLOAT, false, 20, 0);
        gl.vertexAttribPointer(beaconUv, 2, gl.FLOAT, false, 20, 12);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        drawBillboard(
          crownLocation.x,
          crownLocation.z,
          pickupY + 0.45,
          1.75,
          85,
        );
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.disableVertexAttribArray(beaconPoint);
        gl.disableVertexAttribArray(beaconUv);
      }
      const drawEffect = (
        data: Float32Array,
        program: WebGLProgram,
        attributes: typeof worldAttributes,
      ) => {
        gl.useProgram(program);
        camera(program === boltProgram ? boltUniforms : worldUniforms);
        gl.bindBuffer(gl.ARRAY_BUFFER, shotBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        gl.disable(gl.CULL_FACE);
        for (const attr of attributes) gl.enableVertexAttribArray(attr);
        mesh(shotBuffer, data.length / 7, attributes);
        for (const attr of attributes) gl.disableVertexAttribArray(attr);
        gl.enable(gl.CULL_FACE);
      };
      if (!frame?.closeup && shots.some(({ path }) => path)) {
        drawEffect(
          shotEffectsMesh(shots, view, time),
          worldProgram,
          worldAttributes,
        );
      }
      if (frame && !frame.closeup && frame.strike > -0.5) {
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        drawEffect(lightningMesh(frame, aspect), boltProgram, boltAttributes);
        gl.disable(gl.BLEND);
        gl.depthMask(true);
      }
      if (showHeldGun && !photographing && !(frame?.ownShot && frame.furious)) {
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(worldProgram);
        gl.uniform3f(worldUniforms.eye, 0, 0, 0);
        gl.uniform3f(worldUniforms.right, 1, 0, 0);
        gl.uniform3f(worldUniforms.up, 0, 1, 0);
        gl.uniform3f(worldUniforms.forward, 0, 0, -1);
        gl.uniform2f(
          worldUniforms.scale,
          verticalScale / Math.max(aspect, 0.8),
          verticalScale,
        );
        for (const attr of worldAttributes) gl.enableVertexAttribArray(attr);
        mesh(firstPersonGun.buffer, firstPersonGun.count, worldAttributes);
        if (
          shots.some(
            ({ at, ownShot }) => ownShot && time - at < MUZZLE_DURATION,
          )
        )
          mesh(
            firstPersonFlash.buffer,
            firstPersonFlash.count,
            worldAttributes,
          );
        for (const attr of worldAttributes) gl.disableVertexAttribArray(attr);
      }
      if (frame?.ownShot && frame.furious && caption) {
        gl.disable(gl.DEPTH_TEST);
        gl.useProgram(comicProgram);
        gl.uniform1f(comicAge, frame.age);
        gl.uniform1f(comicStrike, frame.strike);
        gl.uniform1f(comicAspect, aspect);
        gl.uniform1f(comicEyeX, frame.eyeX);
        gl.uniform1f(comicMotion, reducedMotion.matches ? 0 : 1);
        gl.bindTexture(gl.TEXTURE_2D, caption);
        gl.bindBuffer(gl.ARRAY_BUFFER, screen);
        gl.enableVertexAttribArray(comicPosition);
        gl.vertexAttribPointer(comicPosition, 2, gl.FLOAT, false, 0, 0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND);
        gl.disableVertexAttribArray(comicPosition);
        gl.enable(gl.DEPTH_TEST);
      }
    },
  };
}

export function facingNotice(view: View, count: number) {
  let nearest = -1;
  let range = 4.0;
  const vx = Math.sin(view.yaw);
  const vz = -Math.cos(view.yaw);
  for (let i = 0; i < count; i++) {
    const [x, z, sideways] = STATIONS[i];
    const distance = Math.hypot(x - view.x, z - view.z);
    if (
      distance >= range ||
      Math.abs(ground(x, z) - ground(view.x, view.z)) > 1
    )
      continue;
    const heading = sideways ? vx : vz;
    if (Math.abs(heading) < 0.15) continue;
    const depth = (sideways ? x - view.x : z - view.z) / heading;
    if (depth <= 0) continue;
    const along = sideways ? view.z + vz * depth - z : view.x + vx * depth - x;
    const y = view.y + Math.tan(view.pitch) * depth - ground(x, z);
    if (
      Math.abs(along) > NOTICE.width / 2 + 0.25 ||
      y < NOTICE.bottom - 0.3 ||
      y > 3.65
    )
      continue;
    nearest = i;
    range = distance;
  }
  return nearest;
}
