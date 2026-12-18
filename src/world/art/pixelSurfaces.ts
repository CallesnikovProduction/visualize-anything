import * as T from 'three';
import {layeredFog} from './depthHaze.ts';

export type SurfaceKind = 'stone' | 'loam' | 'bark' | 'foliage' | 'fungus' | 'cliff';

const SIZE = 64;
const style = {
  stone:   { texels: 29, seed: 1543, roughness: .89, growth: .58, wet: .21, grain: 1.08 },
  loam:    { texels: 27, seed: 8192, roughness: .96, growth: .77, wet: .28, grain: .95 },
  bark:    { texels: 31, seed: 3203, roughness: .93, growth: .29, wet: .13, grain: .90 },
  foliage: { texels: 33, seed: 6671, roughness: .85, growth: .22, wet: .06, grain: .76 },
  fungus:  { texels: 31, seed: 7413, roughness: .68, growth: 0, wet: .13, grain: .56 },
  cliff:   { texels: 17, seed: 8329, roughness: .95, growth: .33, wet: .16, grain: .91 },
} as const;

function hash(x: number, y: number, seed: number) {
  let h = Math.imul(73856093, x) ^ Math.imul(19349663, y) ^ Math.imul(seed, 83492791);
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const wrap = (value: number, max: number) => ((value % max) + max) % max;
const saturate = (v: number) => Math.max(0, Math.min(1, v));
const stepValue = (v: number, n: number) => Math.round(saturate(v) * n) / n;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const sCurve = (t: number) => t * t * (3 - 2 * t);

function periodicField(x: number, y: number, spanX: number, spanY: number, seed: number) {
  const u = x / spanX, v = y / spanY;
  const i = Math.floor(u), j = Math.floor(v);
  const a = sCurve(u - i), b = sCurve(v - j);
  const nx = SIZE / spanX, ny = SIZE / spanY;
  const at = (o: number, p: number) => hash(wrap(o, nx), wrap(p, ny), seed);
  return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b);
}

/** Finite-resolution material masks, not a perspective render. R=value, G=lichen, B=moisture. */
export function writeSurfaceTexels(kind: SurfaceKind) {
  const { seed } = style[kind];
  const bytes = new Uint8Array(SIZE * SIZE * 4);
  const crack = new Uint8Array(SIZE * SIZE);
  const deposit = (x: number, y: number, q: number) => {
    const slot = wrap(x, SIZE) + SIZE * wrap(y, SIZE);
    crack[slot] = Math.max(crack[slot], q);
  };
  if (kind === 'stone' || kind === 'cliff' || kind === 'loam') {
    // Three authored fracture families: a thin wandering line, a lateral fork and a few chips.
    const paths = [[8, 11, 13, 1, -1], [43, 5, 13, -1, 1], [34, 42, 17, 1, 1], [53, 54, 10, 1, -1]];
    for (const [i, [x0, y0, n, dx, dy]] of paths.entries()) {
      let x = x0, y = y0;
      for (let j = 0; j < n; j++) {
        deposit(x, y, j % 6 === 4 ? 1 : 2);
        if (j > 1 && j < n - 1 && j % 4 === i % 3) deposit(x - dx, y + dy, 1);
        if (hash(j, i, seed) > .31) x += dx;
        if (hash(i, j, seed + 5) > .29) y += dy;
        if (j === 6 || j === 10) {
          for (let k = 1; k < 6; k++) deposit(x + k * dx, y - (k >> 1) * dy, k < 3 ? 2 : 1);
        }
      }
    }
  }

  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const p = x + SIZE * y;
    const fleck = hash(x, y, seed);
    const patches = periodicField(x, y, 16, 16, seed + 13);
    const clasts = periodicField(x, y, 4, 4, seed + 41);
    const weather = periodicField(x, y, 8, 16, seed + 846);
    const spall = periodicField(x, y, 8, 8, seed + 313);
    let value = .27 + .31 * patches + .22 * clasts + .11 * fleck - .23 * (crack[p] > 0 ? crack[p] / 2 : 0);
    let growth = (weather * .60 + patches * .31 + fleck * .09 - .50) * 2.9;
    let wet = (periodicField(x, y, 16, 8, seed + 127) * .69 + clasts * .31 - .47) * 2.06;
    if (kind === 'bark') {
      const bend = Math.round((periodicField(x, y, 8, 32, seed + 119) - .5) * 8);
      const channel = periodicField(x + bend, y, 4, 32, seed + 33);
      value = .17 + .61 * channel + .15 * clasts + .085 * fleck;
      if (channel < .25) value *= .56;
      wet *= .42;
    } else if (kind === 'foliage') {
      const overlap = periodicField(x, y, 4, 8, seed + 17);
      value = .17 + .53 * overlap + .23 * patches + .14 * fleck;
      growth *= .29;
    } else if (kind === 'fungus') {
      value = .28 + .25 * clasts + .37 * patches + .14 * fleck;
      value += (fleck > .91 && clasts > .47) ? .22 : 0;
      growth = 0;
    } else if (kind === 'loam') {
      value -= .04 + .11 * (fleck > .81 ? 1 : 0);
      wet *= 1.3;
    } else if (kind === 'cliff') {
      value += .23 * periodicField(x, y, 32, 8, seed + 527) - .12;
    } else if (kind === 'stone') {
      value += (spall > .73 ? .18 : spall < .28 ? -.12 : 0);
      wet += (spall < .31 && clasts > .46) ? .24 : 0;
    }
    bytes[p * 4] = Math.round(255 * stepValue(value, kind === 'bark' ? 8 : 7));
    bytes[p * 4 + 1] = Math.round(255 * stepValue(growth, 6));
    bytes[p * 4 + 2] = Math.round(255 * stepValue(wet, 6));
    bytes[p * 4 + 3] = 255;
  }
  return { bytes, size: SIZE, texelsPerMeter: style[kind].texels };
}

const vertexFields = `
varying vec3 vSurWorld;
varying vec3 vSurLocal;
`;
const fragmentFields = `
varying vec3 vSurWorld;
varying vec3 vSurLocal;
uniform sampler2D surMask;
uniform float surFrequency;
uniform float surGrowth;
uniform float surWet;
uniform float surGrain;
uniform float surBark;
vec3 surfaceMaterialSample(vec3 p, vec3 face) {
  // Select one planar face per true mesh normal. Supply gradients from world
  // positions to keep mips stable across triangle/axis boundaries.
  vec3 a=abs(face);
  vec2 uv=p.xy, dx=dFdx(p.xy), dy=dFdy(p.xy);
  vec2 upUv=p.xz, upDx=dFdx(upUv), upDy=dFdy(upUv);
  vec2 sideUv=p.zy, sideDx=dFdx(sideUv), sideDy=dFdy(sideUv);
  if(a.y>=a.x && a.y>=a.z) {uv=upUv;dx=upDx;dy=upDy;}
  else if(a.x>a.z) {uv=sideUv;dx=sideDx;dy=sideDy;}
  return textureGrad(surMask,uv*surFrequency,dx*surFrequency,dy*surFrequency).rgb;
}
`;

/** Shared StandardMaterial program. All transforms are world-metric, never screen-space. */
export function pixelMaterial(kind: SurfaceKind, params: T.MeshStandardMaterialParameters = {}) {
  const cells = writeSurfaceTexels(kind);
  const data = new T.DataTexture(cells.bytes, cells.size, cells.size);
  data.name = `Arcane material / ${kind} / ${cells.texelsPerMeter} tpm`;
  data.colorSpace = T.NoColorSpace;
  data.magFilter = T.NearestFilter;
  data.minFilter = T.NearestMipmapLinearFilter;
  data.wrapS = data.wrapT = T.RepeatWrapping;
  data.generateMipmaps = true;
  data.needsUpdate = true;
  const spec = style[kind];
  const m = new T.MeshStandardMaterial({ roughness: spec.roughness, ...params });
  m.name = `Arcane surface / ${kind}`;
  m.userData.pixelSurfaceTexture = data;
  m.customProgramCacheKey = () => 'arcane-grid-mat-v3';
  m.onBeforeCompile = shader => {
    shader.uniforms.surMask = { value: data };
    shader.uniforms.surFrequency = { value: spec.texels / SIZE };
    shader.uniforms.surGrowth = { value: spec.growth };
    shader.uniforms.surWet = { value: spec.wet };
    shader.uniforms.surGrain = { value: spec.grain };
    shader.uniforms.surBark = { value: kind === 'bark' ? 1 : 0 };
    shader.vertexShader = vertexFields + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 surfacePoint = vec4(transformed, 1.);
      vSurLocal = surfacePoint.xyz;
      #ifdef USE_INSTANCING
        vSurLocal *= vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        surfacePoint = instanceMatrix * surfacePoint;
      #endif
      vSurWorld = (modelMatrix*surfacePoint).xyz;
      #include <project_vertex>
    `);
    shader.fragmentShader = fragmentFields + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 dpx=dFdx(vSurWorld), dpy=dFdy(vSurWorld);
        vec3 face=normalize(cross(dpx,dpy)+vec3(.0000001));
        vec3 texPos=mix(vSurWorld,vSurLocal,surBark);
        vec3 tf=normalize(cross(dFdx(texPos),dFdy(texPos))+vec3(.0000001));
        vec3 px=surfaceMaterialSample(texPos,tf);
        float dry=mix(1.-surGrain*.54,1.+surGrain*.31,px.r);
        float wet=px.b*surWet;
        float exposure=max(face.y,0.);
        float growth=px.g*surGrowth*(.27+.73*exposure);
        vec3 lichen=diffuseColor.rgb*vec3(.56,.83,.49)+vec3(.019,.061,.023);
        vec3 diffuse=(diffuseColor.rgb*dry)*mix(vec3(1.),vec3(.61,.79,.89),wet*1.83);
        diffuseColor.rgb=mix(diffuse,lichen,growth);
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+(.5-px.r)*.109-wet*.49,.42,1.0);
      `)
      .replace('#include <fog_fragment>', layeredFog('vSurWorld.y'));
  };
  return m;
}
