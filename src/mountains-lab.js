/* ══════════════════════════════════════════════════════════════════════════
   Summit Studio (was Mountains Lab)
   ─────────────────────────────────────────────────────────────────────────
   It opens on the Tibba Design Studio home page's mountain — the massif,
   its ring of hills, the camera and the drawing, matched to site-hero.html
   and range-scene.js — after the site's own loader.

   Build a mountain, sculpt it, decide how it is drawn and how the camera
   moves, and take it away as a still, a film or a preset.

   One rule runs through it: the contour drawing is the foundation. The
   surface underneath the lines (paper, texture, light, fog) is a layer
   that can be turned up from nothing, never a replacement for them, and
   every edit reflows the contours as it happens.

     the land       assets/mountains-lab-terrain.js — a heightfield built
                    from assets/landform.js (the generator the hero and the
                    four summits are drawn with) plus a sculpt layer
     the drawing    one ShaderMaterial: contours by screen-space distance
                    to the nearest interval (so they stay one weight at any
                    zoom), index lines, ridge emphasis, the survey palette
                    from the site, and the surface under them
     the motion     a keyframed camera path, line behaviours (draw in, scan,
                    crawl, pulse, flicker) and terrain motion (rise, morph
                    between checkpoints, a recorded time-lapse)
     the way out    PNG at 1–4× (transparent if wanted), WebM/MP4 through
                    MediaRecorder at a fixed frame step, and presets — JSON
                    files, a library in this browser, and "Use in hero" /
                    "Use as summit", which range-scene.js picks up

   Keys: V navigate · R raise · L lower · S smooth · N noise · C crease ·
   G ridge · F flatten · K valley · M mask · [ ] brush size · Space play ·
   P fullscreen · T timeline · ⌘Z / ⇧⌘Z undo / redo · H panel · ? keys ·
   Q low quality · 0 hero view · 1–9 looks · ⇧R reset · ⇧S PNG · ⇧V SVG.
   ═════════════════════════════════════════════════════════════════════════ */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { LANDFORM_LIBRARY, SITE_PEAKS, randomLandform, CT_PALETTE_RAMPS, encodeSculpt, decodeSculpt, sculptAt, USE_KEY, clonePeak, makeCountry, HERO_COUNTRY_SEED } from './landform.js';
import { createTerrain } from './mountains-lab-terrain.js';
import { icon } from './icons.js';

const $ = s => document.querySelector(s);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const EASE = {
  linear: t => t,
  'ease in-out': t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  'ease in': t => t * t * t,
  'ease out': t => 1 - Math.pow(1 - t, 3),
  sine: t => -(Math.cos(Math.PI * t) - 1) / 2,
  'accelerate, settle': t => t < .62 ? Math.pow(t / .62, 2.2) * .72 : .72 + (1 - Math.pow(1 - (t - .62) / .38, 3)) * .28,
};
const LIB_KEY = 'tibba.mountains.presets';
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } },
                set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } } };

/* ── the state ──────────────────────────────────────────────────────────────
   Everything a preset carries. The UI writes here and calls the matching
   apply(); presets are this object serialised (with the sculpt layer). */
const S = {
  name: 'Tibba hero',
  start: 'Tibba massif', seed: 2468, detail: 441,
  brush: { tool: 'nav', size: 12, strength: .5, hardness: .35, sym: 'none' },
  view: { cam: 'persp', fov: 50, section: false, sectionAt: 0, gizmo: false, gizmoMode: 'rotate', lockHorizon: true, exag: 1, rot: [0, 0, 0], pos: [0, 0, 0] },
  /* the land the mountain stands in: the hero's own by default — the plain
     lifted (base), a ring of lower landforms round the massif (country, from
     a seed), and the low ground pressed flat (lowland, lowflat) */
  world: { country: true, countrySeed: HERO_COUNTRY_SEED, base: 13, lowland: 26, lowflat: .52 },
  render: { mode: 'contour', byCount: true, levels: 30, spacing: 1.15, width: 1.05, indexEvery: 5, indexWeight: 2, ridge: 0, colour: 'survey', custom: '#e9ecf2', opacity: .7,
            smooth: 1, gain: 1.7, ink: '#9fb0e8', inkMix: .52, taper: 1, idxLift: 0, lowA: .72, body: '#000000',
            accent: true, accentCol: '#c9124b', accentRings: 3, dots: 3, offPeak: .5, depth: .22, depthOp: .52, edge: 1, bg: '#000000',
            shade: 0, tex: .7, material: 'rock', texScale: 40, rough: .72, bump: .5, showMask: true },
  light: { tod: .32, az: .62, ambient: .4, fog: 0, fogAuto: true, fogColour: '#0b0d12', haze: 0 },
  anim: { camera: 'static', lines: 'none', dir: 'up', speed: 1, amp: .6, terrain: 'none', duration: 8, fps: 30, loop: true },
  react: { source: 'off', target: 'brightness', gain: 1, data: '0, .2, .6, 1, .7, .3, .1, .5, .9, .4' },
  path: [],            // camera keys: { t, p:[x,y,z], q:[x,y,z], ease }
  exp: { scale: 2, transparent: false, res: '1080', vfps: 30, quality: 'high', bake: 2048, bakeLines: true, solid: true },
  /* post effects: each one is a switch and a few dials */
  fx: {
    points: { on: false, step: 2, size: 2.2, streak: .6, jitter: .15, low: '#16584a', mid: '#33c9a3', high: '#b4875a', surface: false },
    paint:  { on: false, bands: 7, sat: 1.15, stroke: 6, strokeAmt: .6, ramp: 'vivid', breakup: .35 },
    relief: { on: false, shade: .8, az: .62, haze: .3, lines: .15, paper: true, spot: true, cx: 0, cz: 0, radius: .28, fade: .85, border: true, title: 'Summit' },
  },
  look: 'Tibba hero',
};
/* the default, kept whole: Reset goes back to exactly this, and a look is
   this with its own changes on top */
const DEFAULT = JSON.parse(JSON.stringify(S));
/* how fine the land is: samples across its 440 m (Fine is the hero's ~1 m) */
const DETAIL = [[217, 'Draft'], [329, 'Standard'], [441, 'Fine']];
/* speed, per browser and never in a preset */
const PERF_KEY = 'summit.perf';
/* something changed that the next frame must draw (Low quality and pause-when-still skip the rest) */
let dirty = true;
function markDirty() { dirty = true; }
S.perf = { low: false, scale: 1, idle: false, keepDetail: S.detail, ...store.get(PERF_KEY, {}) };

/* ── looks ──────────────────────────────────────────────────────────────────
   Whole drawings to start from. Each is the default's render, light and
   effects with a few things changed; the land and the camera are left alone. */
const LOOKS = {
  'Tibba hero': { tip: 'The home page’s drawing: thirty blue-grey lines, crimson summit rings, the hills round it held back.' },
  'Survey': { tip: 'Mountains Lab’s original drawing: the full survey ramp, index lines, ridges picked out.',
    render: { smooth: 0, gain: 1, inkMix: 0, opacity: 1, width: 1.1, indexWeight: 2.1, ridge: .55, taper: 0, accent: false, dots: 0, offPeak: 1, depthOp: 0, lowA: .45, idxLift: .15, shade: .28, body: '#060607' },
    light: { fog: .15, haze: .25 } },
  'Blueprint': { tip: 'Pale lines on blueprint blue, heavy index lines.',
    render: { colour: 'custom', custom: '#cfe0ff', body: '#0d2b57', bg: '#0a2148', opacity: .8, width: .9, indexWeight: 2.4, taper: .4, accent: false, dots: 0, offPeak: .8, depthOp: .3 } },
  'Ink on paper': { tip: 'Dark ink on warm paper, the summit rings still in crimson.',
    render: { colour: 'custom', custom: '#232327', body: '#f1ede4', bg: '#f1ede4', opacity: .9, width: 1, taper: .6, offPeak: .6, depthOp: .5, lowA: .6, dots: 0 } },
  'Night glow': { tip: 'Bright cyan lines on deep night, golden summit rings, a little fog.',
    render: { gain: 2.3, ink: '#69d2ff', inkMix: .35, width: 1.3, opacity: 1, body: '#02040a', bg: '#02040a', accentCol: '#ffd36b' },
    light: { fog: .35, fogAuto: false, fogColour: '#02040a' } },
  'Hybrid rock': { tip: 'Lines over lit rock at golden hour.',
    render: { mode: 'hybrid', tex: .75, material: 'rock', shade: .4, colour: 'ink', opacity: .5, accent: false, dots: 0, offPeak: 1, depthOp: 0 },
    light: { tod: .68, fog: .2, haze: .3 } },
  'Painterly': { tip: 'Posterised colour with brush strokes running downhill; faint lines over it.',
    render: { colour: 'ink', opacity: .3, accent: false, dots: 0, offPeak: 1, depthOp: 0 }, fx: { paint: { on: true } } },
  'Shaded relief': { tip: 'A printed relief map: hillshade, a coloured region in a pale world, a frame and a title.',
    render: { accent: false, dots: 0, offPeak: 1, depthOp: 0 }, fx: { relief: { on: true } } },
  'Point cloud': { tip: 'The land as dots, coloured by height and streaked down the steep ground.',
    render: { accent: false, dots: 0 }, fx: { points: { on: true } } },
};

/* ── the land ───────────────────────────────────────────────────────────── */
const T = createTerrain({ n: S.detail, extent: 440 });
T.landform = clonePeak(LANDFORM_LIBRARY[S.start]);
T.ground = 16;
/* The hero's world, in the range scene's own coordinates: the massif stands
   where the site stands it (5, −1) and the country is laid out round it. The
   landforms sample their noise in world space, so moving them would change
   their shape — the hero's mountain is only the hero's mountain right here. */
const HERO_AT = { x: SITE_PEAKS[0].x, z: SITE_PEAKS[0].z };
function applyWorld() {
  const W = S.world;
  T.base = W.base; T.lowland = W.lowland; T.lowflat = W.lowflat;
  T.origin = W.country ? { ...HERO_AT } : { x: 0, z: 0 };
  T.country = W.country ? makeCountry(W.countrySeed, { ...SITE_PEAKS[0] }) : [];
}
applyWorld();
T.rebuildBase();

/* ── renderer, scene, cameras ───────────────────────────────────────────── */
const canvas = $('#lab');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.localClippingEnabled = true;
const scene = new THREE.Scene();
const persp = new THREE.PerspectiveCamera(S.view.fov, 1, .5, 6000);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -4000, 6000);
let cam = persp;
persp.position.set(-150, 118, 210);
const controls = new OrbitControls(persp, canvas);
controls.enableDamping = true; controls.dampingFactor = .08;
controls.target.set(0, 16, 0);
controls.maxDistance = 1800;

const land = new THREE.Group();
scene.add(land);

/* geometry: one vertex per sample, rebuilt only when the detail changes */
let geo, mesh, pts, ptsGeo;
const attrs = {};
function buildGeometry() {
  const n = T.n, N = n * n;
  if (geo) geo.dispose();
  geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), uv = new Float32Array(N * 2);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = j * n + i;
    pos[q * 3] = -T.extent / 2 + i * T.cell; pos[q * 3 + 2] = -T.extent / 2 + j * T.cell;
    uv[q * 2] = i / (n - 1); uv[q * 2 + 1] = j / (n - 1);
  }
  const index = new Uint32Array((n - 1) * (n - 1) * 6); let k = 0;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    index[k++] = a; index[k++] = c; index[k++] = b; index[k++] = b; index[k++] = c; index[k++] = d;
  }
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.setAttribute('position', attrs.pos = new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('normal', attrs.nor =new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  geo.setAttribute('aRidge', attrs.ridge = new THREE.BufferAttribute(new Float32Array(N), 1));
  geo.setAttribute('aMask', attrs.mask = new THREE.BufferAttribute(new Float32Array(N), 1));
  geo.setAttribute('aLine', attrs.line = new THREE.BufferAttribute(new Float32Array(N), 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), T.extent);
  if (mesh) mesh.geometry = geo;
  /* the point cloud reads the same vertices, without the index */
  if (ptsGeo) ptsGeo.dispose();
  ptsGeo = new THREE.BufferGeometry();
  ptsGeo.setAttribute('position', attrs.pos); ptsGeo.setAttribute('normal', attrs.nor); ptsGeo.setAttribute('aRidge', attrs.ridge);
  ptsGeo.boundingSphere = geo.boundingSphere;
  if (pts) pts.geometry = ptsGeo;
  ridgeBuf = new Float32Array(N);
}
let ridgeBuf;

/* The heights the contour lines are traced on: the land, softened by a
   small blur (render.smooth, in metres). The site traces its contours with
   marching squares and smooths each line four times, which irons out the
   wiggles and lets the tiny islands drop away; a blur of the field does the
   same for lines drawn per pixel. The surface itself is never blurred. */
let lineMax = 1;
function smoothLines(src, out) {
  const n = T.n, r = Math.round((S.render.smooth || 0) / T.cell);
  out.set(src);
  if (r > 0) {
    const tmp = new Float32Array(n * n);
    for (let pass = 0; pass < 2; pass++) {            // two box passes each way ≈ a gaussian
      for (let j = 0; j < n; j++) { let acc = 0; const row = j * n;
        for (let i = -r; i <= r; i++) acc += out[row + clamp(i, 0, n - 1)];
        for (let i = 0; i < n; i++) { tmp[row + i] = acc / (2 * r + 1); acc += out[row + Math.min(n - 1, i + r + 1)] - out[row + Math.max(0, i - r)]; } }
      for (let i = 0; i < n; i++) { let acc = 0;
        for (let j = -r; j <= r; j++) acc += tmp[clamp(j, 0, n - 1) * n + i];
        for (let j = 0; j < n; j++) { out[j * n + i] = acc / (2 * r + 1); acc += tmp[Math.min(n - 1, j + r + 1) * n + i] - tmp[Math.max(0, j - r) * n + i]; } }
    }
  }
  let m = 1; for (let i = 0; i < out.length; i++) if (out[i] > m) m = out[i];
  lineMax = m;
}
/* the displayed heights: the terrain, or what terrain motion makes of it */
let shown = T.H;
function pushGeometry() {
  if (!terrainActive || shown.length !== T.n * T.n) shown = T.H;   // the land itself unless terrain motion is showing something else (and never an old size)
  const n = T.n, p = attrs.pos.array, nr = attrs.nor.array, ex = S.view.exag, c2 = 2 * T.cell;
  for (let q = 0; q < n * n; q++) p[q * 3 + 1] = shown[q];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = j * n + i;
    const hx = (shown[j * n + Math.min(n - 1, i + 1)] - shown[j * n + Math.max(0, i - 1)]) * ex / c2;
    const hz = (shown[Math.min(n - 1, j + 1) * n + i] - shown[Math.max(0, j - 1) * n + i]) * ex / c2;
    const l = 1 / Math.hypot(hx, 1, hz);
    nr[q * 3] = -hx * l; nr[q * 3 + 1] = l; nr[q * 3 + 2] = -hz * l;
  }
  T.ridges(ridgeBuf); attrs.ridge.array.set(ridgeBuf);
  attrs.mask.array.set(T.M);
  smoothLines(shown, attrs.line.array);
  attrs.pos.needsUpdate = attrs.nor.needsUpdate = attrs.ridge.needsUpdate = attrs.mask.needsUpdate = attrs.line.needsUpdate = true;
  U.uMaxH.value = T.maxH; markDirty();
  if (S.render.byCount) U.uInterval.value = interval();
  applyPeaks();
}

/* ── the drawing ────────────────────────────────────────────────────────── */
const MATERIALS = ['rock', 'snow', 'grass', 'volcanic', 'desert', 'custom'];
const U = {
  uExag: { value: 1 }, uMaxH: { value: 40 }, uExtent: { value: T.extent },
  uInterval: { value: 1.15 }, uLineW: { value: 1.1 }, uIndexEvery: { value: 5 }, uIndexW: { value: 2.1 }, uRidge: { value: .55 },
  uColMode: { value: 0 }, uLineCol: { value: new THREE.Vector3(.91, .93, .95) }, uLineA: { value: 1 }, uPx: { value: 1 },
  uPaper: { value: new THREE.Vector3(0, 0, 0) }, uShade: { value: 0 }, uTex: { value: 0 },
  uMat: { value: 0 }, uAlbedo: { value: null }, uNormalMap: { value: null }, uHasAlbedo: { value: 0 }, uHasNormal: { value: 0 },
  uTexScale: { value: 40 }, uRough: { value: .72 }, uBump: { value: .5 },
  uSun: { value: new THREE.Vector3(.4, .7, .5).normalize() }, uSunCol: { value: new THREE.Vector3(1, .97, .92) },
  uAmb: { value: .4 }, uAmbCol: { value: new THREE.Vector3(.5, .58, .72) },
  uFog: { value: .15 }, uFogCol: { value: new THREE.Vector3(.04, .05, .07) }, uHaze: { value: .25 },
  uTransparent: { value: 0 }, uShowMask: { value: 1 },
  uKeyDir: { value: 0 }, uDraw: { value: 2 }, uScan: { value: -1 }, uScanOn: { value: 0 }, uShift: { value: 0 },
  uPulse: { value: 0 }, uPulseOn: { value: 0 }, uFlick: { value: 0 }, uFlickOn: { value: 0 }, uAmp: { value: .6 }, uBright: { value: 0 },
  uBrush: { value: new THREE.Vector4(0, 0, 0, 0) }, uSection: { value: 0 },
  /* effects */
  uPaintOn: { value: 0 }, uBands: { value: 7 }, uSat: { value: 1.15 }, uStroke: { value: 6 }, uStrokeAmt: { value: .6 }, uRamp: { value: 0 }, uBreak: { value: .35 },
  uBake: { value: 0 },
  uRelOn: { value: 0 }, uRelShade: { value: .8 }, uRelAz: { value: .62 }, uRelHaze: { value: .3 }, uRelLines: { value: .15 },
  uSpotOn: { value: 1 }, uSpot: { value: new THREE.Vector3(0, 0, .28) }, uRelFade: { value: .85 }, uRelPaper: { value: new THREE.Vector3(.93, .93, .92) },
  /* the hero's drawing: the massif leads, the country around it recedes */
  uPk: { value: Array.from({ length: 13 }, () => new THREE.Vector3(0, 0, 1)) }, uNPk: { value: 0 },
  uLineGain: { value: 1 }, uIdxLift: { value: .15 }, uLowA: { value: .72 }, uOffPeak: { value: 1 },
  uDepthOp: { value: 0 }, uFogNear: { value: 285 }, uFogFar: { value: 648 }, uEdge: { value: 0 },
  uAccentOn: { value: 0 }, uAccentCol: { value: new THREE.Vector3(.79, .07, .29) }, uAccentFrom: { value: 1e4 },
  uDotLevels: { value: 0 }, uTime: { value: 0 },
  uInk: { value: new THREE.Vector3(.624, .69, .91) }, uInkMix: { value: 0 }, uTaper: { value: 0 },
  /* the loader: the lines fill from the valley floor to the summit */
  uFillOn: { value: 0 }, uFillY: { value: -1e4 }, uFillBand: { value: 3 }, uFillGhost: { value: .1 }, uFillGlow: { value: .7 },
};
const vert = /* glsl */`
  attribute float aRidge; attribute float aMask; attribute float aLine;
  uniform float uExag, uNPk; uniform vec3 uPk[13];
  varying float vH; varying float vRidge; varying float vMask; varying vec3 vL; varying vec3 vW; varying vec3 vN; varying float vLine;
  varying float vMain; varying float vZ; varying float vCentral;
  #include <clipping_planes_pars_vertex>
  void main(){
    vec3 p = position; vH = p.y; p.y *= uExag;
    vRidge = aRidge; vMask = aMask; vL = position; vLine = aLine;
    /* this ground's share of the main massif: the range scene's proximity
       blend (inverse fourth power), so the falloff follows the landforms */
    float w0 = 0.0, ws = 0.0; vCentral = 0.0;
    for (int i = 0; i < 13; i++) {
      if (float(i) >= uNPk) break;
      vec2 dd = position.xz - uPk[i].xy; float q = dot(dd, dd) / (uPk[i].z * uPk[i].z);
      float wi = 1.0 / (q * q + .02); if (i == 0) w0 = wi; ws += wi;
      vCentral = max(vCentral, exp(-pow(length(dd) / (uPk[i].z * 1.5), 2.2)));   // how near a summit's middle
    }
    vMain = uNPk > .5 ? w0 / ws : 1.0;
    vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 mvPosition = viewMatrix * w; vZ = -mvPosition.z;
    #include <clipping_planes_vertex>
    gl_Position = projectionMatrix * mvPosition;
  }`;
const frag = /* glsl */`
  #include <clipping_planes_pars_fragment>
  uniform float uMaxH, uExtent, uInterval, uLineW, uIndexEvery, uIndexW, uRidge, uLineA, uPx, uShade, uTex, uTexScale, uRough, uBump;
  uniform int uColMode, uMat, uKeyDir; uniform vec3 uLineCol, uPaper, uSun, uSunCol, uAmbCol, uFogCol;
  uniform float uAmb, uFog, uHaze, uTransparent, uShowMask, uDraw, uScan, uScanOn, uShift, uPulse, uPulseOn, uFlick, uFlickOn, uAmp, uBright, uHasAlbedo, uHasNormal;
  uniform sampler2D uAlbedo, uNormalMap; uniform vec4 uBrush;
  uniform float uLineGain, uIdxLift, uLowA, uOffPeak, uDepthOp, uFogNear, uFogFar, uEdge, uAccentOn, uAccentFrom, uDotLevels, uTime;
  uniform float uFillOn, uFillY, uFillBand, uFillGhost, uFillGlow; uniform vec3 uAccentCol; uniform vec3 uPk[13];
  varying float vH; varying float vRidge; varying float vMask; varying vec3 vL; varying vec3 vW; varying vec3 vN;
  varying float vMain; varying float vZ; varying float vCentral; varying float vLine;
  uniform vec3 uInk; uniform float uInkMix, uTaper, uNPk;
  vec3 palette(float t){ ${CT_PALETTE_RAMPS.peak} }
  float hash(float n){ return fract(sin(n) * 43758.5453); }
  float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
    return mix(mix(h2(i), h2(i+vec2(1,0)), u.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), u.x), u.y); }
  float fbm(vec2 p){ float v = 0.0, a = .5; for (int i = 0; i < 4; i++){ v += a * vnoise(p); p *= 2.03; a *= .5; } return v; }

  uniform float uPaintOn, uBands, uSat, uStroke, uStrokeAmt, uBreak, uRelOn, uRelShade, uRelAz, uRelHaze, uRelLines, uSpotOn, uRelFade;
  uniform int uRamp, uBake; uniform vec3 uSpot, uRelPaper;
  vec3 ramp6(float x, vec3 c0, vec3 c1, vec3 c2, vec3 c3, vec3 c4, vec3 c5){
    x = clamp(x, 0.0, 1.0) * 5.0;
    return x < 1.0 ? mix(c0, c1, x) : x < 2.0 ? mix(c1, c2, x - 1.0) : x < 3.0 ? mix(c2, c3, x - 2.0) : x < 4.0 ? mix(c3, c4, x - 3.0) : mix(c4, c5, x - 4.0); }
  /* painterly: shadow blues and purples up to sunlit yellows, pink on the tops */
  vec3 paintRamp(float x){
    if (uRamp == 1) return ramp6(x, vec3(.10,.11,.30), vec3(.36,.16,.46), vec3(.78,.27,.45), vec3(.96,.52,.32), vec3(.99,.78,.52), vec3(1.,.93,.80));
    if (uRamp == 2) return ramp6(x, vec3(.17,.20,.12), vec3(.33,.36,.18), vec3(.62,.50,.24), vec3(.72,.38,.22), vec3(.86,.74,.52), vec3(.95,.91,.82));
    return ramp6(x, vec3(.16,.18,.58), vec3(.50,.32,.80), vec3(.12,.58,.55), vec3(.38,.74,.30), vec3(.86,.86,.24), vec3(.97,.62,.66));
  }
  /* shaded relief: valley green, forest, tan, pale rock */
  vec3 reliefRamp(float x){ return ramp6(x, vec3(.62,.70,.48), vec3(.44,.55,.34), vec3(.28,.38,.24), vec3(.50,.47,.32), vec3(.70,.64,.50), vec3(.88,.86,.80)); }

  vec3 material(vec3 L, float t, float slope, inout vec3 N){
    vec2 q = L.xz;
    float n = fbm(q * .06), n2 = fbm(q * .45 + 7.0);
    /* a little relief in the light, from the same noise */
    float e = .35, b0 = fbm(q * .45), bx = fbm((q + vec2(e, 0)) * .45), bz = fbm((q + vec2(0, e)) * .45);
    N = normalize(N + uBump * vec3(b0 - bx, 0.0, b0 - bz) * 3.0);
    vec3 rock = mix(vec3(.30, .29, .28), vec3(.50, .47, .43), n) * (.82 + .3 * n2);
    vec3 c = rock;
    if (uMat == 1) c = mix(rock, vec3(.93, .95, .99), smoothstep(.42, .6, t + (1.0 - slope) * .3 + n * .18 - .14));
    else if (uMat == 2) { vec3 grass = mix(vec3(.17, .27, .11), vec3(.33, .42, .19), n) * (.85 + .25 * n2);
      c = mix(grass, rock, smoothstep(.32, .58, slope + t * .55)); c = mix(c, vec3(.92, .94, .98), smoothstep(.8, .9, t + n * .1)); }
    else if (uMat == 3) { vec3 basalt = mix(vec3(.07, .065, .065), vec3(.2, .18, .17), n2);
      c = mix(basalt, vec3(.32, .29, .27), smoothstep(.55, .85, n)); c += vec3(.55, .12, .03) * smoothstep(.9, 1.0, t) * smoothstep(.4, .1, slope); }
    else if (uMat == 4) { float band = .5 + .5 * sin(L.y * 1.25 + n * 4.0);
      c = mix(vec3(.80, .62, .40), vec3(.62, .36, .21), band * smoothstep(.15, .5, slope)) * (.88 + .2 * n2); }
    else if (uMat == 5 && uHasAlbedo > .5) c = texture2D(uAlbedo, q / uTexScale).rgb;
    if (uHasNormal > .5) { vec3 tn = texture2D(uNormalMap, q / uTexScale).xyz * 2.0 - 1.0; N = normalize(N + vec3(tn.x, 0.0, tn.y) * uBump); }
    return c;
  }

  void main(){
    #include <clipping_planes_fragment>
    float t = clamp(vH / uMaxH, 0.0, 1.0);
    float key = uKeyDir == 0 ? t : (uKeyDir == 1 ? 1.0 - t : vL.x / uExtent + .5);

    /* the contours: distance to the nearest interval, in pixels */
    float f = (vLine - uShift) / uInterval;
    float fw = max(fwidth(f), 1e-4);
    float d = abs(fract(f + .5) - .5) / fw;
    float ci = floor(f + .5);
    float isIdx = step(mod(ci + .5, uIndexEvery), 1.0);
    float rg = clamp(vRidge * 1.6, 0.0, 1.5);
    float scan = uScanOn * exp(-pow((key - uScan) / .045, 2.0));
    float pulse = uPulseOn * uAmp * clamp(rg, 0.0, 1.0) * (.5 + .5 * sin((key * 6.0 - uPulse) * 6.2832));
    float w = uLineW * uPx * mix(1.0, uIndexW, isIdx) * (1.0 + uRidge * rg) * (1.0 + scan * 1.6 * uAmp + pulse * 1.2);
    /* the hero's taper: steep flanks and the middles of the summits draw
       heavier, the flat country between them stays hairline */
    vec3 Nt = normalize(vN);
    float steep = min(1.0, sqrt(max(0.0, 1.0 - Nt.y * Nt.y)) / max(Nt.y, .05) / 1.5);
    w *= mix(1.0, (.62 + .38 * steep) * (.62 + .38 * (uNPk > .5 ? vCentral : 1.0)), uTaper);
    float a = 1.0 - smoothstep(w * .5 - .5, w * .5 + .5, d);
    a *= step(.5, ci + uShift / uInterval);                                    // no line at sea level: the clamped plain sits exactly on it
    /* where the lines crowd closer than a few pixels (the plain seen edge-on)
       they fade out rather than shimmer — the index lines hold on longest */
    float fwc = fw * max(uPx, .5);
    a *= 1.0 - smoothstep(mix(.14, .3, isIdx), mix(.32, .6, isIdx), fwc);
    float cov = a;                                                             // the stroke itself, before any fading
    /* the low ground sits back, but stays */
    a *= mix(uLowA, 1.0, t);
    /* the hero's hierarchy: the country around the massif reads back, and
       further back the further away it is (the massif keeps its weight) */
    float mainK = smoothstep(.06, .52, vMain);
    a *= mix(uOffPeak, 1.0, mainK);
    float vfog = 1.0 - smoothstep(uFogNear, uFogFar, vZ);
    a *= mix(1.0, mix(vfog, 1.0, mainK), uDepthOp);
    a *= 1.0 - uEdge * smoothstep(.78, .98, length(vL.xz) / (uExtent * .5)); // no hard square edge to the land
    /* the lowest rings as a row of dots drifting along the line (world units,
       so the same size on every ring); too fine for the pixel, they average */
    if (uDotLevels > .5 && ci < uDotLevels + .5) {
      vec2 rc = vL.xz - uPk[0].xy;
      float ph = (atan(rc.y, rc.x) * length(rc) + uTime * .16) / .42, pw = fwidth(ph);
      float dots = 1.0 - smoothstep(.16, .30, fract(ph));
      a *= mix(dots, .23, smoothstep(.25, .6, pw));
    }
    a *= smoothstep(uDraw + .015, uDraw - .015, key);                         // draw-in
    a *= mix(1.0, step(.4, hash(ci * 1.37 + floor(uFlick))) * .8 + .2, uFlickOn * uAmp);
    float lift = (isIdx * uIdxLift + scan * 1.3 * uAmp + pulse * 1.4 + uBright);
    vec3 lc = uColMode == 0 ? mix(palette(t) * uLineGain, uInk, uInkMix) : uLineCol;
    lc *= 1.0 + lift;
    /* the summit's own rings, in the accent: a different pen, not a tint */
    lc = mix(lc, uAccentCol, uAccentOn * step(uAccentFrom - .5, ci) * step(.5, vMain));
    /* the loader's fill, walking up the heights: below it drawn, above it a
       ghost, a white front at the line between */
    if (uFillOn > .5) {
      float filled = 1.0 - smoothstep(uFillY - uFillBand, uFillY + uFillBand * .25, vH);
      float front = exp(-pow((vH - uFillY) / max(.001, uFillBand), 2.0));
      a *= mix(uFillGhost, 1.0, filled);
      lc = mix(lc, vec3(1.0), front * uFillGlow);
      a = max(a, cov * front * uFillGlow * uLineA * step(.5, ci + uShift / uInterval));
    }

    /* the surface under them */
    vec3 N = normalize(vN);
    float lam = max(dot(N, uSun), 0.0);
    vec3 paper = uBake == 1 ? uPaper : uPaper * (1.0 - uShade + uShade * (.3 + 1.6 * lam));
    float slope = 1.0 - clamp(N.y, 0.0, 1.0);
    vec3 Nm = N;
    /* the material's noise is most of this shader's cost: skip it where no
       texture shows (Contour mode with no bake) */
    vec3 alb = uTex > .001 || uBake > 0 ? material(vL, t, slope, Nm) : vec3(0.0);
    /* bake: the material's surface detail as a tangent-space normal map
       (tangent +x, bitangent +z — the directions u and v run) */
    if (uBake == 2) {
      vec3 Tg = normalize(vec3(1.0, 0.0, 0.0) - N * N.x);
      vec3 Bt = normalize(vec3(0.0, 0.0, 1.0) - N * N.z - Tg * dot(vec3(0.0, 0.0, 1.0), Tg));
      gl_FragColor = vec4(vec3(dot(Nm, Tg), dot(Nm, Bt), dot(Nm, N)) * .5 + .5, 1.0);
      return;
    }
    vec3 V = normalize(cameraPosition - vW), Hh = normalize(uSun + V);
    float lamM = max(dot(Nm, uSun), 0.0);
    float spec = pow(max(dot(Nm, Hh), 0.0), mix(6.0, 60.0, 1.0 - uRough)) * (1.0 - uRough) * .5;
    vec3 lit = alb * (lamM * uSunCol + uAmb * uAmbCol * (.55 + .45 * Nm.y)) + spec * uSunCol;
    vec3 base = mix(paper, uBake == 1 ? alb : lit, uTex);

    /* effect: painterly posterize — banded colour from height, light and
       slope, broken by strokes that run downhill */
    if (uPaintOn > .5) {
      vec2 q = vL.xz;
      vec2 dn = normalize(N.xz + vec2(1e-4, 0.0));
      vec2 sq = vec2(dot(q, vec2(-dn.y, dn.x)), dot(q, dn) * .3) / max(uStroke, .5);
      float sn = fbm(sq) - .5, bn = fbm(q * .08);
      float v = t * .55 + lam * .35 + (1.0 - slope) * .1 + sn * uStrokeAmt * .6;
      float b = floor(clamp(v, 0.0, .999) * uBands) / max(uBands - 1.0, 1.0);
      vec3 pc = paintRamp(b);
      pc = mix(vec3(dot(pc, vec3(.299, .587, .114))), pc, uSat);
      base = pc * (.88 + .24 * vnoise(sq * 3.0));
      float edge = max(abs(vL.x), abs(vL.z)) / (uExtent * .5);
      if (uBreak > 0.0 && (edge + (bn - .5) * .5 > 1.0 - uBreak * .5 || t + (bn - .5) * .25 < uBreak * .22)) discard;
    }
    /* effect: shaded relief — map hillshade, a coloured region in a pale
       grey world, soft haze drifting over it */
    float relief = 0.0;
    if (uRelOn > .5) {
      vec2 q = vL.xz;
      float ra = uRelAz * 6.2832;
      vec3 Ls = normalize(vec3(cos(ra), 1.0, sin(ra)));
      float k = 1.0 + uRelShade * 2.5;
      vec3 Nr = normalize(vec3(N.x * k, N.y, N.z * k));
      float hs = clamp(dot(Nr, Ls), 0.0, 1.0);
      float sh = mix(1.0, .22 + 1.05 * hs, uRelShade);
      vec3 inside = (uPaintOn > .5 ? base : reliefRamp(t)) * sh;
      vec3 grey = uRelPaper * mix(1.0, .5 + .62 * hs, uRelShade);
      float m = 1.0;
      if (uSpotOn > .5) {
        vec2 c = uSpot.xy * uExtent;
        float r = uSpot.z * uExtent, wob = (fbm(q * .025 + 11.0) - .5) * r * .9;
        m = 1.0 - smoothstep(r - 2.0, r + 2.0, length(q - c) + wob);
      }
      vec3 rc = mix(mix(inside, grey, uRelFade), inside, m);
      float cloud = smoothstep(.38, .78, fbm(q * .012 + 3.0));
      rc = mix(rc, vec3(.86, .89, .86), uRelHaze * cloud * (.4 + .6 * m));
      base = rc; relief = 1.0;
      a *= uRelLines;
    }

    vec3 col = mix(base, lc, a * uLineA);
    if (uBake == 1) { gl_FragColor = vec4(col, 1.0); return; }               // bake: the colour, unlit, no air
    float dist = length(cameraPosition - vW);
    float fog = 1.0 - exp(-pow(dist * uFog * .0035, 2.0));
    float haze = uHaze * exp(-max(vW.y, 0.0) * .045) * smoothstep(60.0, 520.0, dist);
    col = mix(col, uFogCol, clamp(fog + haze, 0.0, 1.0) * (1.0 - relief));

    col = mix(col, vec3(1.0, .29, .12), vMask * .38 * uShowMask);
    if (uBrush.w > 0.0) {                                                     // the brush, drawn on the land
      float bd = length(vL.xz - uBrush.xy), bw = fwidth(bd);
      float ring = 1.0 - smoothstep(0.0, bw * 1.5, abs(bd - uBrush.z));
      float dot0 = 1.0 - smoothstep(0.0, bw * 2.0, bd - uBrush.z * .04);
      col = mix(col, vec3(1.0, .29, .12), max(ring, dot0) * uBrush.w);
    }
    float alpha = 1.0;
    if (uTransparent > .5) { alpha = clamp(max(a * uLineA, uTex), 0.0, 1.0); col *= alpha; }
    gl_FragColor = vec4(col, alpha);
  }`;
const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: vert, fragmentShader: frag, clipping: true, side: THREE.DoubleSide, extensions: { derivatives: true } });
buildGeometry();
mesh = new THREE.Mesh(geo, mat);
mesh.frustumCulled = false;
land.add(mesh);
pushGeometry();

/* effect: point cloud — the grid as dots, coloured by height, stretched
   into streaks down the steep ground */
const PU = {
  uExag: U.uExag, uMaxH: U.uMaxH, uExtent: U.uExtent, uPx: U.uPx, uFog: U.uFog, uFogCol: U.uFogCol, uSun: U.uSun,
  uCell: { value: T.cell }, uStep: { value: 2 }, uSize: { value: 2.2 }, uStreak: { value: .6 }, uJitter: { value: .15 },
  uLow: { value: new THREE.Vector3() }, uMid: { value: new THREE.Vector3() }, uHigh: { value: new THREE.Vector3() },
};
const ptsMat = new THREE.ShaderMaterial({ uniforms: PU, clipping: true, vertexShader: /* glsl */`
  attribute float aRidge;
  uniform float uExag, uMaxH, uExtent, uPx, uCell, uStep, uSize, uStreak, uJitter;
  uniform vec3 uLow, uMid, uHigh, uSun;
  varying vec3 vCol; varying float vStretch; varying vec2 vDir; varying float vDist;
  float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  #include <clipping_planes_pars_vertex>
  void main(){
    vec2 g = (position.xz + uExtent * .5) / uCell;
    float i = floor(g.x + .5), j = floor(g.y + .5);
    if (mod(i, uStep) > .5 || mod(j, uStep) > .5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
    vec3 p = position; p.y *= uExag;
    p.xz += (vec2(h2(vec2(i, j)), h2(vec2(j, i) + 7.0)) - .5) * uCell * uStep * uJitter;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vec4 mvPosition = viewMatrix * w;
    #include <clipping_planes_vertex>
    gl_Position = projectionMatrix * mvPosition;
    vec3 N = normalize(mat3(modelMatrix) * normal);
    float t = clamp(position.y / uMaxH, 0.0, 1.0), slope = 1.0 - clamp(N.y, 0.0, 1.0);
    vec3 c = t < .5 ? mix(uLow, uMid, t * 2.0) : mix(uMid, uHigh, t * 2.0 - 2.0 * .5);
    c = mix(c, vec3(.82, .92, .52), smoothstep(.25, .8, aRidge) * .5);         // a yellow catch on the ridges
    vCol = c * (.62 + .48 * max(dot(N, uSun), 0.0)) * (.85 + .3 * h2(vec2(i * .7, j * 1.3)));
    vStretch = 1.0 + uStreak * smoothstep(.06, .7, slope) * 4.0;
    vec2 d = (viewMatrix * vec4(N, 0.0)).xy;
    vDir = length(d) > 1e-4 ? normalize(d) : vec2(0.0, 1.0);
    float sz = uSize * uPx;
    if (projectionMatrix[2][3] != 0.0) sz *= clamp(320.0 / -mvPosition.z, .25, 4.0);
    gl_PointSize = sz * vStretch;
    vDist = length(cameraPosition - w.xyz);
  }`, fragmentShader: /* glsl */`
  uniform float uFog; uniform vec3 uFogCol;
  varying vec3 vCol; varying float vStretch; varying vec2 vDir; varying float vDist;
  #include <clipping_planes_pars_fragment>
  void main(){
    #include <clipping_planes_fragment>
    vec2 c = gl_PointCoord * 2.0 - 1.0; c.y = -c.y;
    float along = dot(c, vDir), across = dot(c, vec2(-vDir.y, vDir.x)) * vStretch;
    if (along * along + across * across > 1.0) discard;
    float fog = 1.0 - exp(-pow(vDist * uFog * .0035, 2.0));
    gl_FragColor = vec4(mix(vCol, uFogCol, fog), 1.0);
  }` });
pts = new THREE.Points(ptsGeo, ptsMat);
pts.frustumCulled = false; pts.visible = false;
land.add(pts);

/* the print border and title, drawn over the frame (so exports carry it) */
const ovScene = new THREE.Scene(), ovCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
const ovCv = document.createElement('canvas'), ovTex = new THREE.CanvasTexture(ovCv);
ovTex.colorSpace = THREE.SRGBColorSpace;
const ovQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: ovTex, transparent: true, depthTest: false, depthWrite: false }));
ovQuad.position.z = -1; ovScene.add(ovQuad);
const ovOn = () => S.fx.relief.on && S.fx.relief.border;
function drawOverlay() {
  if (!ovOn()) return;
  const sz = renderer.getDrawingBufferSize(new THREE.Vector2()), w = sz.x, h = sz.y;
  ovCv.width = w; ovCv.height = h;
  const g = ovCv.getContext('2d'), m = Math.min(w, h), ins = Math.round(m * .028) + .5;
  g.clearRect(0, 0, w, h);
  g.strokeStyle = g.fillStyle = S.fx.relief.paper ? 'rgba(28,28,30,.72)' : 'rgba(233,236,242,.7)';
  g.lineWidth = Math.max(1, m / 1000);
  g.strokeRect(ins, ins, w - ins * 2, h - ins * 2);
  const title = (S.fx.relief.title || '').toUpperCase().split('').join(' ');
  if (title) {
    g.font = `400 ${Math.round(m * .017)}px "IBM Plex Sans", system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(title, w / 2, h - ins - m * .04);
  }
  ovTex.needsUpdate = true;
}
document.fonts?.ready.then(drawOverlay);
function draw() {
  renderer.render(scene, cam);
  if (ovOn()) { renderer.autoClear = false; renderer.render(ovScene, ovCam); renderer.autoClear = true; }
}

/* the section cut: a clipping plane through the land, for the profile view */
const sectionPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);

/* the gizmo */
const gizmo = new TransformControls(persp, canvas);
gizmo.setSize(.8);
gizmo.addEventListener('dragging-changed', e => { controls.enabled = !e.value; });
gizmo.addEventListener('objectChange', () => { S.view.rot = [land.rotation.x, land.rotation.y, land.rotation.z]; S.view.pos = land.position.toArray(); });
scene.add(gizmo.getHelper ? gizmo.getHelper() : gizmo);

/* ── light and air ──────────────────────────────────────────────────────────
   Time of day runs dawn → noon → golden hour → night; it sets the sun's
   height and colour, the ambient and the sky (which is the fog's colour
   unless one is picked). */
const TOD = [
  { t: 0,   name: 'Dawn',        elev: 7,  sun: [1, .64, .45], amb: [.36, .38, .55], sky: [.11, .1, .15] },
  { t: .32, name: 'Noon',        elev: 62, sun: [1, .98, .94], amb: [.52, .6, .74],  sky: [.38, .5, .66] },
  { t: .68, name: 'Golden hour', elev: 11, sun: [1, .66, .3],  amb: [.5, .42, .4],   sky: [.5, .33, .21] },
  { t: 1,   name: 'Night',       elev: 30, sun: [.3, .37, .58], amb: [.07, .09, .16], sky: [.012, .016, .032] },
];
function todAt(v) {
  let a = TOD[0], b = TOD[TOD.length - 1];
  for (let i = 0; i < TOD.length - 1; i++) if (v >= TOD[i].t && v <= TOD[i + 1].t) { a = TOD[i]; b = TOD[i + 1]; break; }
  const k = (v - a.t) / ((b.t - a.t) || 1), m = (x, y) => x.map((c, i) => lerp(c, y[i], k));
  return { name: k < .5 ? a.name : b.name, elev: lerp(a.elev, b.elev, k), sun: m(a.sun, b.sun), amb: m(a.amb, b.amb), sky: m(a.sky, b.sky) };
}
const hexToV = h => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
let skyNow = [0, 0, 0];
function applyLight() {
  const L = S.light, d = todAt(L.tod);
  const el = d.elev * Math.PI / 180, az = L.az * Math.PI * 2;
  U.uSun.value.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
  U.uSunCol.value.set(...d.sun); U.uAmbCol.value.set(...d.amb); U.uAmb.value = L.ambient;
  skyNow = S.render.mode === 'contour' ? hexToV(S.render.bg) : d.sky;
  const fc = L.fogAuto ? (S.render.mode === 'contour' ? hexToV(S.render.bg) : d.sky) : hexToV(L.fogColour);
  U.uFogCol.value.set(...fc); U.uFog.value = L.fog; U.uHaze.value = L.haze;
  if (S.fx.relief.on && S.fx.relief.paper) skyNow = [.93, .93, .92];
  renderer.setClearColor(new THREE.Color().setRGB(...skyNow, THREE.SRGBColorSpace), 1);
  return d;
}

/* ── the render settings ────────────────────────────────────────────────── */
/* contour spacing: a fixed count up the tallest summit (the hero's thirty),
   or a fixed interval in metres */
function interval() { return S.render.byCount ? T.maxH / Math.max(4, S.render.levels) : S.render.spacing; }
function applyPeaks() {
  const P = [T.peak, ...T.country].filter(Boolean);
  U.uNPk.value = T.peak && T.country.length ? Math.min(13, P.length) : 0;
  P.slice(0, 13).forEach((p, i) => U.uPk.value[i].set(p.x, p.z, p.spread));
  const iv = interval();
  U.uAccentFrom.value = S.render.accent ? Math.ceil(lineMax / iv - 1e-3) - S.render.accentRings : 1e4;
}
/* The lines here are drawn per pixel, from the distance to the nearest
   contour; the site draws them as ribbons. At the same nominal width the
   per-pixel stroke reads heavier, so it is scaled to match: 1.05 px here
   is the hero's 1.05 px. */
const LINE_CAL = .78;
function applyRender() {
  const R = S.render; markDirty();
  U.uInterval.value = interval(); U.uLineW.value = R.width * LINE_CAL; U.uIndexEvery.value = R.indexEvery; U.uIndexW.value = R.indexWeight;
  U.uRidge.value = R.ridge; U.uLineA.value = R.opacity; U.uShade.value = R.shade;
  U.uTex.value = R.mode === 'contour' ? 0 : R.mode === 'textured' ? 1 : R.tex;
  U.uColMode.value = R.colour === 'survey' ? 0 : 1;
  U.uLineCol.value.set(...(R.colour === 'ink' ? [.93, .94, .96] : R.colour === 'orange' ? [1, .29, .12] : hexToV(R.custom)));
  U.uMat.value = MATERIALS.indexOf(R.material); U.uTexScale.value = R.texScale; U.uRough.value = R.rough; U.uBump.value = R.bump;
  U.uShowMask.value = R.showMask ? 1 : 0;
  U.uLineGain.value = R.gain; U.uInk.value.set(...hexToV(R.ink)); U.uInkMix.value = R.inkMix; U.uTaper.value = R.taper; U.uIdxLift.value = R.idxLift; U.uLowA.value = R.lowA; U.uPaper.value.set(...hexToV(R.body));
  U.uAccentOn.value = R.accent ? 1 : 0; U.uAccentCol.value.set(...hexToV(R.accentCol)); U.uDotLevels.value = R.dots;
  U.uOffPeak.value = R.offPeak; U.uDepthOp.value = R.depthOp; U.uEdge.value = R.edge;
  U.uFogNear.value = 340 - 250 * R.depth; U.uFogFar.value = U.uFogNear.value + 420 - 260 * R.depth;   // the range scene's setDepth()
  applyPeaks(); applyLight(); applyFx();
}
const RAMPS = ['vivid', 'dusk', 'earth'];
function applyFx() {
  const { points: P, paint: A, relief: R } = S.fx;
  pts.visible = P.on; mesh.visible = !P.on || P.surface;
  PU.uCell.value = T.cell; PU.uStep.value = P.step; PU.uSize.value = P.size; PU.uStreak.value = P.streak; PU.uJitter.value = P.jitter;
  PU.uLow.value.set(...hexToV(P.low)); PU.uMid.value.set(...hexToV(P.mid)); PU.uHigh.value.set(...hexToV(P.high));
  U.uPaintOn.value = A.on ? 1 : 0; U.uBands.value = A.bands; U.uSat.value = A.sat; U.uStroke.value = A.stroke; U.uStrokeAmt.value = A.strokeAmt;
  U.uRamp.value = Math.max(0, RAMPS.indexOf(A.ramp)); U.uBreak.value = A.breakup;
  U.uRelOn.value = R.on ? 1 : 0; U.uRelShade.value = R.shade; U.uRelAz.value = R.az; U.uRelHaze.value = R.haze; U.uRelLines.value = R.lines;
  U.uSpotOn.value = R.spot ? 1 : 0; U.uSpot.value.set(R.cx, R.cz, R.radius); U.uRelFade.value = R.fade;
  drawOverlay();
}
function applyView() {
  const V = S.view; markDirty();
  U.uExag.value = V.exag;
  persp.fov = V.fov; persp.updateProjectionMatrix();
  mat.clippingPlanes = ptsMat.clippingPlanes = V.section ? [sectionPlane] : [];
  sectionPlane.constant = V.sectionAt;
  mat.needsUpdate = ptsMat.needsUpdate = true;
  gizmo.enabled = V.gizmo; (gizmo.getHelper ? gizmo.getHelper() : gizmo).visible = V.gizmo;
  if (V.gizmo) gizmo.attach(land); else gizmo.detach();
  gizmo.setMode(V.gizmoMode === 'move' ? 'translate' : 'rotate');
  gizmo.showX = gizmo.showZ = !(V.gizmoMode === 'rotate' && V.lockHorizon); gizmo.showY = true;
}
function setCamera(kind) {
  const prev = cam, target = controls.target.clone();
  S.view.cam = kind;
  if (kind === 'persp') {
    cam = persp;
    if (prev !== persp) persp.position.copy(prev.position);
  } else {
    cam = ortho;
    if (kind === 'profile') {
      const s = T.summit();
      target.set(0, s.h * S.view.exag * .45, 0);
      ortho.position.set(0, target.y, 900); ortho.zoom = 1;
    } else ortho.position.copy(prev.position);
  }
  controls.object = cam; gizmo.camera = cam;
  controls.target.copy(target);
  controls.enableRotate = kind !== 'profile';
  resize(); controls.update();
}

/* ── sizing ─────────────────────────────────────────────────────────────── */
let W = 1, H = 1;
function resize(w = innerWidth, h = innerHeight, px = pixelRatio()) {
  W = w; H = h; markDirty();
  renderer.setPixelRatio(px); renderer.setSize(w, h, false);
  /* line weights are in screen pixels of the page as seen: an export at any
     size draws them at the same weight relative to the frame */
  U.uPx.value = h * px / (innerHeight || h);
  persp.aspect = w / h; persp.updateProjectionMatrix();
  const half = S.view.cam === 'profile' ? T.extent * .32 : T.extent * .62;
  ortho.left = -half * w / h; ortho.right = half * w / h; ortho.top = half; ortho.bottom = -half; ortho.updateProjectionMatrix();
  drawTrack(); drawOverlay();
}
addEventListener('resize', () => { if (!exporting) resize(); });

/* ── history and checkpoints ────────────────────────────────────────────── */
/* One history for everything — brush strokes, erosion, panel changes,
   looks, resets. An entry is the whole state: the settings, the land's
   parameters and its sculpt layer. The sculpt layer is shared between
   entries while it has not changed, so a run of slider moves costs almost
   nothing; a brush stroke costs one copy of it. */
const undo = [], redo = [], HIST_MAX = 40;
let lastSnap = null;
function sameSnap(a) {
  if (!a || a.n !== T.n) return false;
  const D = T.D, M = T.M, d = a.D, m = a.M;
  for (let i = 0; i < D.length; i++) if (D[i] !== d[i] || M[i] !== m[i]) return false;
  return true;
}
function capture() {
  const snap = sameSnap(lastSnap) ? lastSnap : (lastSnap = T.snapshot());
  return {
    s: JSON.stringify(S, (k, v) => k === 'brush' || k === 'perf' ? undefined : v),
    land: { landform: T.landform ? clonePeak(T.landform) : null, useLandform: T.useLandform, scale: { ...T.scale }, ground: T.ground },
    snap, rot: [land.rotation.x, land.rotation.y, land.rotation.z], pos: land.position.toArray(),
  };
}
function remember() { undo.push(capture()); if (undo.length > HIST_MAX) undo.shift(); redo.length = 0; refreshTools(); }
const assignDeep = (to, from) => { for (const k in from) { const v = from[k]; if (v && typeof v === 'object' && !Array.isArray(v) && to[k] && typeof to[k] === 'object') assignDeep(to[k], v); else to[k] = v; } };
function restoreState(e) {
  const o = JSON.parse(e.s);
  const keepLow = S.perf.low;
  assignDeep(S, o); S.path = o.path || [];
  T.landform = e.land.landform ? clonePeak(e.land.landform) : null; T.useLandform = e.land.useLandform; T.scale = { ...e.land.scale }; T.ground = e.land.ground;
  if (e.snap.n !== T.n) { T.resize(e.snap.n); buildGeometry(); }
  S.detail = T.n; S.perf.low = keepLow;
  applyWorld(); T.rebuildBase(); T.restore(e.snap); lastSnap = e.snap; pushGeometry();
  land.rotation.set(...e.rot); land.position.fromArray(e.pos);
  applyRender(); applyView(); syncUI(); renderPathUI();
  document.querySelectorAll('[data-look]').forEach(b => b.classList.toggle('on', b.dataset.look === S.look));
}
function stepHistory(from, to) {
  const e = from.pop(); if (!e) return;
  to.push(capture()); restoreState(e); refreshTools();
  toast(from === undo ? 'Undone' : 'Redone');
}
let checkpoints = [], cpA = null, cpB = null, abSide = 'A';
function saveCheckpoint() {
  const c = { id: Math.random().toString(36).slice(2, 8), name: 'Checkpoint ' + (checkpoints.length + 1), at: new Date(),
    snap: T.snapshot(), H: T.H.slice(), landform: clonePeak(T.landform), useLandform: T.useLandform, scale: { ...T.scale }, ground: T.ground };
  checkpoints.push(c);
  if (!cpA) cpA = c.id; else if (!cpB) cpB = c.id;
  renderCheckpoints(); toast(c.name + ' saved');
}
function loadCheckpoint(c) {
  if (c.snap.n !== T.n) { toast('That checkpoint was made at another detail'); return; }
  remember();
  T.landform = clonePeak(c.landform); T.useLandform = c.useLandform; T.scale = { ...c.scale }; T.ground = c.ground;
  T.rebuildBase(); T.restore(c.snap); pushGeometry(); syncUI();
}

/* ── the pointer: sculpting ─────────────────────────────────────────────── */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const inv = new THREE.Matrix4();
function pick(ev) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, cam);
  inv.copy(land.matrixWorld).invert();
  const o = ray.ray.origin.clone().applyMatrix4(inv), d = ray.ray.direction.clone().transformDirection(inv);
  const ex = S.view.exag, half = T.extent / 2, step = T.cell * .5;
  /* march the heightfield, then bisect the crossing */
  let t0 = 0, t1 = 4000;
  if (Math.abs(d.y) > 1e-6) { const ta = ((T.maxH * ex + 2) - o.y) / d.y; if (ta > 0 && o.y > T.maxH * ex) t0 = ta; }
  let prev = t0, prevAbove = true;
  for (let t = t0; t < t1; t += step) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (Math.abs(x) > half || Math.abs(z) > half) { if (t > t0 + T.extent * 3) break; prev = t; continue; }
    const above = y > T.at(x, z) * ex;
    if (!above && prevAbove && t > t0) {
      let a = prev, b = t;
      for (let k = 0; k < 18; k++) { const m = (a + b) / 2; const ym = o.y + d.y * m, xm = o.x + d.x * m, zm = o.z + d.z * m;
        if (ym > T.at(xm, zm) * ex) a = m; else b = m; }
      const m = (a + b) / 2;
      return { x: o.x + d.x * m, z: o.z + d.z * m };
    }
    prevAbove = above; prev = t;
    if (y < -50) break;
  }
  return null;
}
let stroke = null, lastDab = null, geoDirty = false;
const isSculpt = () => S.brush.tool !== 'nav';
canvas.addEventListener('pointerdown', ev => {
  if (!isSculpt() || ev.button !== 0 || playing || gizmoHot) return;
  const p = pick(ev); if (!p) return;
  remember();
  stroke = { id: ev.pointerId, flatH: T.at(p.x, p.z), seed: Math.random() * 100 };
  canvas.setPointerCapture(ev.pointerId);
  dabAt(p, true);
});
canvas.addEventListener('pointermove', ev => {
  if (!isSculpt()) return;
  const p = pick(ev);
  U.uBrush.value.set(p ? p.x : 0, p ? p.z : 0, S.brush.size, p ? 1 : 0);
  if (stroke && p && ev.pointerId === stroke.id) dabAt(p);
});
const endStroke = ev => { if (stroke && ev.pointerId === stroke.id) { stroke = null; lastDab = null; renderCheckpoints(); } };
canvas.addEventListener('pointerup', endStroke); canvas.addEventListener('pointercancel', endStroke);
canvas.addEventListener('pointerleave', () => { U.uBrush.value.w = 0; });
function dabAt(p, first) {
  const spacing = Math.max(.6, S.brush.size * .18);
  const go = q => T.dab(S.brush.tool, q.x, q.z, { size: S.brush.size, strength: S.brush.strength, hardness: S.brush.hardness, sym: S.brush.sym, seed: stroke.seed, flatH: stroke.flatH });
  if (first || !lastDab) { go(p); lastDab = p; }
  else {
    const dx = p.x - lastDab.x, dz = p.z - lastDab.z, L = Math.hypot(dx, dz);
    const k = Math.floor(L / spacing);
    for (let i = 1; i <= k; i++) go({ x: lastDab.x + dx * i / k * (k * spacing / L), z: lastDab.z + dz * i / k * (k * spacing / L) });
    if (k) lastDab = { x: lastDab.x + dx * (k * spacing / L), z: lastDab.z + dz * (k * spacing / L) };
  }
  geoDirty = true;
}
let gizmoHot = false;
gizmo.addEventListener('mouseDown', () => { gizmoHot = true; }); gizmo.addEventListener('mouseUp', () => { gizmoHot = false; });
function setTool(t) {
  S.brush.tool = t;
  document.body.classList.toggle('sculpting', t !== 'nav');
  controls.mouseButtons = t === 'nav' ? { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN } : { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = t === 'nav' ? { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN } : { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE };
  if (t === 'nav') U.uBrush.value.w = 0;
  refreshTools();
}

/* ── erosion, run over a few frames so it can be watched ────────────────── */
let working = false;
function erode(kind, passes = 1, after) {
  if (working) { toast('One moment — the last pass is still running'); return; }
  working = true; remember();
  const steps = kind === 'wind' ? 24 : kind === 'river' ? 12 : 8;
  let i = 0;
  const seed = (Math.random() * 1e6) | 0;
  (function tick() {
    for (let p = 0; p < passes; p++) {
      if (kind === 'wind') T.thermal(2, 1, [Math.cos(S.light.az * 6.283), Math.sin(S.light.az * 6.283)]);
      else if (kind === 'river') T.hydraulic(1400, 1, seed + i * 31 + p);
      else T.glacial(.6);
    }
    pushGeometry();
    if (++i < steps) requestAnimationFrame(tick);
    else { working = false; if (after) after(); }
  })();
}
/* story presets: an erosion run recorded as frames, played back as terrain
   motion — a valley deepening, a glacier carving, a ridge wearing down */
let lapse = null;
function story(kind) {
  if (working) { toast('One moment — the last pass is still running'); return; }
  const frames = [T.H.slice()], start = T.snapshot();
  working = true; remember();
  let i = 0; const steps = 14;
  busy(true, 'Recording a time-lapse');
  (function tick() {
    for (let k = 0; k < 2; k++) {
      if (kind === 'river') T.hydraulic(2600, 1.2, 77 + i * 13 + k);
      else if (kind === 'glacial') T.glacial(.8);
      else T.thermal(6, 1.4);
    }
    frames.push(T.H.slice()); pushGeometry(); busyAt((i + 1) / steps);
    if (++i < steps && !cancelled) requestAnimationFrame(tick);
    else {
      working = false; busy(false);
      lapse = { frames, n: T.n };
      S.anim.terrain = 'timelapse'; syncUI();
      toast('Time-lapse recorded — press play');
    }
  })();
}

/* ── camera moves ───────────────────────────────────────────────────────────
   Every preset writes keys into the path, so a preset is a starting point
   for the timeline rather than a mode — move a key and it is yours. */
function summitWorld() {
  const s = T.summit(); return new THREE.Vector3(s.x, s.h * S.view.exag, s.z).applyMatrix4(land.matrixWorld);
}
function cameraPreset(kind) {
  S.anim.camera = kind;
  const s = summitWorld(), R = 260 * .78, Y = Math.max(40, s.y * 1.25), keys = [];
  const tgt = [s.x, s.y * .45, s.z];
  const K = (t, p, q = tgt, ease = 'linear') => keys.push({ t, p: p.map(v => +v.toFixed(2)), q: q.map(v => +v.toFixed(2)), ease });
  if (kind === 'static') { S.path = []; renderPathUI(); return; }
  if (kind === 'orbit') for (let i = 0; i <= 8; i++) { const a = -2.2 + i / 8 * Math.PI * 2; K(i / 8, [s.x + Math.cos(a) * R, Y, s.z + Math.sin(a) * R]); }
  if (kind === 'fly') for (let i = 0; i <= 8; i++) { const a = -2.2 + i / 8 * Math.PI * 2, r = R * (1 + .32 * Math.sin(i / 8 * Math.PI * 4)), y = Y * (1 + .45 * Math.cos(i / 8 * Math.PI * 2));
    K(i / 8, [s.x + Math.cos(a) * r, y, s.z + Math.sin(a) * r], [s.x, s.y * (.35 + .2 * Math.sin(i)), s.z]); }
  if (kind === 'dolly') { K(0, [s.x - R * .9, Y * 1.1, s.z + R * 1.25], tgt, 'ease in-out'); K(1, [s.x - R * .3, s.y * .9, s.z + R * .42], [s.x, s.y * .7, s.z]); }
  if (kind === 'pan') { K(0, [s.x - R, Y * .55, s.z + R * .8], [s.x - R * .35, s.y * .4, s.z], 'sine'); K(1, [s.x + R, Y * .55, s.z + R * .8], [s.x + R * .35, s.y * .4, s.z]); }
  if (kind === 'summit') for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI * 2;
    K(i / 6, [s.x, s.y + 4, s.z], [s.x + Math.cos(a) * 160, s.y * .35, s.z + Math.sin(a) * 160]); }
  if (kind === 'zoom') { K(0, [s.x - R * 2.6, Y * 3.2, s.z + R * 3.2], [s.x, s.y * .3, s.z], 'accelerate, settle');
    K(.7, [s.x - R * .5, s.y * 1.3, s.z + R * .6], [s.x, s.y * .75, s.z], 'ease out'); K(1, [s.x - 14, s.y + 6, s.z + 22], [s.x, s.y, s.z]); }
  if (kind === 'sweep') {                  // along the landform's long axis, low, beside the ridge
    const rot = (T.landform ? T.landform.rot : 0) + land.rotation.y, ax = Math.cos(rot), az = -Math.sin(rot), nx = -az, nz = ax;
    for (let i = 0; i <= 4; i++) { const u = -1 + i / 2, px = s.x + ax * u * R * .9, pz = s.z + az * u * R * .9;
      const e = T.extent / 2 - 1, h = T.at(clamp(px, -e, e), clamp(pz, -e, e)) * S.view.exag;
      K(i / 4, [px + nx * R * .7, Math.max(h, s.y * .5) + 10, pz + nz * R * .7], [px, h * .8, pz], i ? 'linear' : 'sine'); }
  }
  S.path = keys; selKey = -1; renderPathUI();
}
/* The site hero's camera, as angle and distance round a target (its
   site-hero.js FROM, in the range scene's units, moved with the massif):
   30° up, 6° round, 152 m out, aimed at (2, 22, −4). */
const HERO_CAM = { elev: 30, azim: 6, dist: 152, tgt: [2, 22, -4],
  /* where the hero's camera actually stands once it has landed (the range
     scene pushes FROM out by its own framing): read off the live site */
  at: [17.6, 108, 144.1] };
/* the loader's station: straight down over the massif, also pushed out by
   the same framing (152 → 172.4) */
const PLAN_CAM = { elev: 89.9, azim: 0, dist: 310 * 172.4 / 152, tgt: [0, 12, -4] };
function camFrom(c) {
  const e = c.elev * Math.PI / 180, a = c.azim * Math.PI / 180;
  const t = new THREE.Vector3(...c.tgt);
  if (c.at) return { p: new THREE.Vector3(...c.at), t };
  return { p: new THREE.Vector3(t.x + c.dist * Math.cos(e) * Math.sin(a), t.y + c.dist * Math.sin(e), t.z + c.dist * Math.cos(e) * Math.cos(a)), t };
}
function heroView(c = HERO_CAM) {
  if (S.view.cam !== 'persp') setCamera('persp');
  const v = camFrom(c); persp.position.copy(v.p); controls.target.copy(v.t); persp.lookAt(v.t); controls.update();
}
/* Catmull-Rom through the keys; each segment eased by its starting key */
function cr(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return p1.map((_, i) => .5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3));
}
function pathAt(u) {
  const K = S.path; if (!K.length) return null;
  if (K.length === 1 || u <= K[0].t) return { p: K[0].p, q: K[0].q };
  if (u >= K[K.length - 1].t) return { p: K[K.length - 1].p, q: K[K.length - 1].q };
  let i = 0; while (i < K.length - 2 && u > K[i + 1].t) i++;
  const a = K[i], b = K[i + 1], loopClosed = S.anim.loop && K.length > 3 && dist3(K[0].p, K[K.length - 1].p) < 1;
  const prevK = K[i - 1] || (loopClosed ? K[K.length - 2] : a), nextK = K[i + 2] || (loopClosed ? K[1] : b);
  const e = (EASE[a.ease] || EASE.linear)((u - a.t) / ((b.t - a.t) || 1));
  return { p: cr(prevK.p, a.p, b.p, nextK.p, e), q: cr(prevK.q, a.q, b.q, nextK.q, e) };
}
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function applyPath(u) {
  const c = pathAt(u); if (!c) return;
  cam.position.set(...c.p); controls.target.set(...c.q); cam.lookAt(controls.target);
  /* an orthographic camera has no distance: a move toward the summit is a zoom */
  if (cam === ortho && S.view.cam === 'ortho') { ortho.zoom = clamp(T.extent * .9 / Math.max(1, dist3(c.p, c.q)), .2, 12); ortho.updateProjectionMatrix(); }
}

/* ── time ───────────────────────────────────────────────────────────────── */
let playing = false, clockT = 0, last = 0;
function animateAt(t, opts = {}) {
  const A = S.anim, D = A.duration, u = clamp(t / D, 0, 1);
  if (S.path.length && (playing || opts.force)) applyPath(u);
  /* the lines: speed is whole cycles per loop when looping, so a loop is seamless */
  const cyc = A.loop ? Math.max(1, Math.round(A.speed)) : A.speed;
  U.uKeyDir.value = A.dir === 'up' ? 0 : A.dir === 'down' ? 1 : 2;
  U.uAmp.value = A.amp;
  U.uDraw.value = A.lines === 'draw' ? (A.loop ? (u < .85 ? u / .85 : 1) * 1.04 : u * 1.04) : 2;
  U.uScanOn.value = A.lines === 'scan' ? 1 : 0; U.uScan.value = ((u * cyc) % 1) * 1.2 - .1;
  U.uShift.value = A.lines === 'crawl' ? ((u * cyc) % 1) * interval() * (A.dir === 'down' ? -1 : 1) : 0;
  U.uPulseOn.value = A.lines === 'pulse' ? 1 : 0; U.uPulse.value = u * cyc;
  U.uFlickOn.value = A.lines === 'flicker' ? 1 : 0; U.uFlick.value = u * D * 10 * A.speed;
  /* the land */
  terrainAt(u);
  /* reactive input */
  const lvl = reactLevel(t);
  U.uBright.value = S.react.target === 'brightness' ? lvl * 1.4 : 0;
  U.uInterval.value = interval() * (S.react.target === 'spacing' ? 1 + lvl * .9 : 1);
  if (S.react.target === 'motion') U.uShift.value += lvl * interval();
  U.uExag.value = S.view.exag * (S.react.target === 'elevation' ? 1 + lvl * .6 : 1);
}
var terrainActive = false;   // var: pushGeometry reads it before this line runs
function terrainAt(u) {
  const mode = S.anim.terrain, n = T.n;
  const want = mode !== 'none' && (playing || scrubbing || exporting);
  if (!want) { if (terrainActive) { shown = T.H; pushGeometry(); terrainActive = false; } return; }
  if (!(shown instanceof Float32Array) || shown === T.H) shown = new Float32Array(n * n);
  const v = S.anim.loop ? (u < .5 ? EASE['ease in-out'](u * 2) : EASE['ease in-out'](2 - u * 2)) : EASE['ease in-out'](u);
  if (mode === 'rise') {
    for (let q = 0; q < n * n; q++) { const k = clamp(v * 1.35 - (1 - T.H[q] / T.maxH) * .35, 0, 1); shown[q] = T.H[q] * (k * k * (3 - 2 * k)); }
  } else if (mode === 'morph') {
    const a = checkpoints.find(c => c.id === cpA), b = checkpoints.find(c => c.id === cpB);
    if (!a || !b || a.H.length !== n * n || b.H.length !== n * n) { shown = T.H; return; }
    for (let q = 0; q < n * n; q++) shown[q] = lerp(a.H[q], b.H[q], v);
  } else if (mode === 'timelapse') {
    if (!lapse || lapse.n !== n) { shown = T.H; return; }
    const F = lapse.frames, x = v * (F.length - 1), i = Math.min(F.length - 2, Math.floor(x)), f = x - i;
    for (let q = 0; q < n * n; q++) shown[q] = lerp(F[i][q], F[i + 1][q], f);
  }
  terrainActive = true;
  pushGeometry();
}

/* ── reactive: audio or a data series ───────────────────────────────────── */
let audioEl = null, analyser = null, abuf = null, aLevel = 0;
function reactLevel(t) {
  const R = S.react;
  if (R.source === 'audio' && analyser) {
    analyser.getByteFrequencyData(abuf);
    let s = 0; for (let i = 0; i < abuf.length; i++) s += abuf[i];
    aLevel = lerp(aLevel, s / abuf.length / 160, .3);
    return clamp(aLevel * R.gain, 0, 2);
  }
  if (R.source === 'data') {
    const v = R.data.split(/[\s,;]+/).map(Number).filter(x => !isNaN(x)); if (!v.length) return 0;
    const lo = Math.min(...v), hi = Math.max(...v), x = clamp(t / S.anim.duration, 0, 1) * (v.length - 1), i = Math.min(v.length - 2, Math.floor(x));
    const y = v.length > 1 ? lerp(v[i], v[i + 1], x - i) : v[0];
    return clamp((y - lo) / ((hi - lo) || 1) * R.gain, 0, 2);
  }
  return 0;
}
function loadAudio(file) {
  if (audioEl) { audioEl.pause(); URL.revokeObjectURL(audioEl.src); }
  audioEl = new Audio(URL.createObjectURL(file)); audioEl.loop = true;
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaElementSource(audioEl);
  analyser = ctx.createAnalyser(); analyser.fftSize = 256; abuf = new Uint8Array(analyser.frequencyBinCount);
  src.connect(analyser); analyser.connect(ctx.destination);
  S.react.source = 'audio'; syncUI(); toast(file.name + ' loaded — press play');
}

/* ── the loop ───────────────────────────────────────────────────────────── */
let scrubbing = false;
let lastDraw = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (exporting) return;
  const dt = last ? Math.min(.1, (now - last) / 1000) : 0; last = now;
  fpsN++; if (now - fpsT > 1000) { fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now; }
  U.uTime.value = now / 1000;
  if (intro) { controls.enabled = false; if (!intro(now)) controls.enabled = true; draw(); return; }
  if (playing) {
    clockT += dt;
    if (clockT >= S.anim.duration) { if (S.anim.loop) clockT %= S.anim.duration; else { clockT = S.anim.duration; setPlaying(false); } }
  }
  animateAt(clockT);
  if (geoDirty) { pushGeometry(); geoDirty = false; }
  if (!playing || !S.path.length) controls.update();
  /* low quality: 30 frames a second, and nothing drawn while nothing moves
     (pause-when-still does the second on its own) */
  const still = !playing && !scrubbing && !terrainActive && !dirty;
  if ((S.perf.low || S.perf.idle) && still) { fpsN--; hud(); return; }
  if (S.perf.low && now - lastDraw < 31) return;
  lastDraw = now; dirty = false;
  draw();
  if (playing || scrubbing) drawTrack();
  hud();
}
function setPlaying(on) {
  playing = on;
  if (on && clockT >= S.anim.duration - 1e-3) clockT = 0;
  if (audioEl && S.react.source === 'audio') { if (on) { audioEl.currentTime = clockT; audioEl.play(); } else audioEl.pause(); }
  controls.enabled = !on || !S.path.length;
  const b = $('#play'); if (b) b.innerHTML = on ? ICON.pause : ICON.play;
  drawTrack();
}

/* ── export ───────────────────────────────────────────────────────────────── */
let exporting = false, cancelled = false;
function busy(on, label) { $('#busy').hidden = !on; if (label) $('#busy-t').textContent = label; busyAt(0); cancelled = false; }
function busyAt(f) { $('#busy-bar').style.width = (f * 100).toFixed(1) + '%'; }
$('#busy-x').addEventListener('click', () => { cancelled = true; });
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const slug = s => (s || 'mountain').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function savePNG() {
  const k = S.exp.scale, transparent = S.exp.transparent && S.render.mode !== 'textured';
  exporting = true;
  const keepW = W, keepH = H, keepPx = renderer.getPixelRatio(), fullPx = Math.min(devicePixelRatio, 2);   // full density, whatever Low quality says
  resize(keepW, keepH, fullPx * k);
  U.uBrush.value.w = 0;
  if (transparent) { U.uTransparent.value = 1; renderer.setClearColor(0x000000, 0); }
  (gizmo.getHelper ? gizmo.getHelper() : gizmo).visible = false;
  draw();
  canvas.toBlob(b => {
    download(b, slug(S.name) + (transparent ? '-transparent' : '') + '.png');
    U.uTransparent.value = 0; applyLight(); applyView();
    resize(keepW, keepH, keepPx); exporting = false;
    toast('PNG saved — ' + Math.round(keepW * fullPx * k) + ' × ' + Math.round(keepH * fullPx * k));
  }, 'image/png');
}
const RES = { '720': [1280, 720], '1080': [1920, 1080], '1440': [2560, 1440], '2160': [3840, 2160] };
function videoType() {
  const c = ['video/mp4;codecs=avc1.640033', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return c.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
}
async function saveVideo() {
  const type = videoType();
  if (!type) { toast('This browser cannot record video'); return; }
  const [vw, vh] = RES[S.exp.res], fps = +S.exp.vfps, D = S.anim.duration, frames = Math.round(D * fps);
  const bits = { draft: .05, high: .14, max: .3 }[S.exp.quality] * vw * vh * fps / 10;
  setPlaying(false); exporting = true; busy(true, 'Rendering ' + vw + ' × ' + vh + ' · ' + fps + ' fps');
  const keepW = W, keepH = H, keepPx = renderer.getPixelRatio();
  resize(vw, vh, 1); U.uBrush.value.w = 0;
  (gizmo.getHelper ? gizmo.getHelper() : gizmo).visible = false;
  const stream = canvas.captureStream(0), track = stream.getVideoTracks()[0];
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.round(bits) });
  const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const done = new Promise(r => { rec.onstop = r; });
  rec.start();
  const wasPlaying = playing; playing = true;            // let path & terrain motion run
  for (let i = 0; i < frames && !cancelled; i++) {
    const t = i / fps;
    animateAt(t, { force: true });
    if (!S.path.length) controls.update();
    draw();
    if (track.requestFrame) track.requestFrame();
    busyAt(i / frames);
    await new Promise(r => setTimeout(r, 1000 / fps));
  }
  playing = wasPlaying;
  rec.stop(); await done;
  applyView(); resize(keepW, keepH, keepPx); exporting = false; busy(false);
  if (cancelled) { toast('Video cancelled'); return; }
  const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm';
  download(new Blob(chunks, { type: type.split(';')[0] }), slug(S.name) + '-' + vh + 'p.' + ext);
  toast('Video saved (' + ext.toUpperCase() + ')');
}

/* ── 3D export ──────────────────────────────────────────────────────────────
   The land as a mesh for Blender and game engines: GLB with the look baked
   into textures, glTF / OBJ / STL as bare geometry, and a 16-bit heightmap.
   Heights carry the vertical exaggeration and the land's transform; units
   are metres. Textures are baked in UV space — the mesh drawn flat into a
   square target with the same shader, unlit and without fog. */
const bakeMat = new THREE.ShaderMaterial({ uniforms: U, fragmentShader: frag, extensions: { derivatives: true }, side: THREE.DoubleSide,
  vertexShader: vert.replace('gl_Position = projectionMatrix * mvPosition;', 'gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);') });
function bake(kind, res) {
  const rt = new THREE.WebGLRenderTarget(res, res);
  const m = new THREE.Mesh(geo, bakeMat), sc = new THREE.Scene(); m.frustumCulled = false; sc.add(m);
  const keep = { px: U.uPx.value, a: U.uLineA.value, brush: U.uBrush.value.w };
  U.uBake.value = kind; U.uPx.value = res / 1024; U.uBrush.value.w = 0;
  if (kind === 1 && !S.exp.bakeLines) U.uLineA.value = 0;
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(null);
  const buf = new Uint8Array(res * res * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, res, res, buf);
  U.uBake.value = 0; U.uPx.value = keep.px; U.uLineA.value = keep.a; U.uBrush.value.w = keep.brush;
  rt.dispose(); applyLight();
  /* the target reads bottom row first; the canvas wants the top row first */
  const cv = document.createElement('canvas'); cv.width = cv.height = res;
  const g = cv.getContext('2d'), im = g.createImageData(res, res), row = res * 4;
  for (let y = 0; y < res; y++) im.data.set(buf.subarray(y * row, (y + 1) * row), (res - 1 - y) * row);
  g.putImageData(im, 0, 0);
  return cv;
}
/* the land as a mesh, in the shape it is shown */
function landGeometry() {
  const g = new THREE.BufferGeometry(), n = T.n, N = n * n, ex = S.view.exag;
  const pos = new Float32Array(N * 3);
  for (let q = 0; q < N; q++) { pos[q * 3] = attrs.pos.array[q * 3]; pos[q * 3 + 1] = shown[q] * ex; pos[q * 3 + 2] = attrs.pos.array[q * 3 + 2]; }
  g.setIndex(geo.index.clone());
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', attrs.nor.clone());
  g.setAttribute('uv', geo.attributes.uv.clone());
  land.updateMatrixWorld(); g.applyMatrix4(land.matrixWorld);
  return g;
}
/* a closed solid for printing: the surface, walls down to a base, a floor */
function solidGeometry() {
  const n = T.n, N = n * n, ex = S.view.exag;
  let lo = Infinity, hi = -Infinity; for (let q = 0; q < N; q++) { lo = Math.min(lo, shown[q]); hi = Math.max(hi, shown[q]); }
  const floor = (lo - Math.max(1, (hi - lo) * .06)) * ex;
  const ring = []; for (let i = 0; i < n - 1; i++) ring.push(i); for (let j = 0; j < n - 1; j++) ring.push(j * n + n - 1);
  for (let i = n - 1; i > 0; i--) ring.push((n - 1) * n + i); for (let j = n - 1; j > 0; j--) ring.push(j * n);
  const R = ring.length, pos = new Float32Array((N + R + 1) * 3);
  for (let q = 0; q < N; q++) { pos[q * 3] = attrs.pos.array[q * 3]; pos[q * 3 + 1] = shown[q] * ex; pos[q * 3 + 2] = attrs.pos.array[q * 3 + 2]; }
  ring.forEach((q, k) => { const b = (N + k) * 3; pos[b] = pos[q * 3]; pos[b + 1] = floor; pos[b + 2] = pos[q * 3 + 2]; });
  const c = (N + R) * 3; pos[c] = 0; pos[c + 1] = floor; pos[c + 2] = 0;
  const idx = [...geo.index.array];
  for (let k = 0; k < R; k++) {
    const a = ring[k], b = ring[(k + 1) % R], a2 = N + k, b2 = N + (k + 1) % R;
    idx.push(a, b, a2, b, b2, a2);                                             // the wall
    idx.push(a2, b2, N + R);                                                   // the floor, a fan
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  /* the ring's winding (−z edge first, +x) makes walls face out and the floor down */
  g.computeVertexNormals();
  land.updateMatrixWorld(); g.applyMatrix4(land.matrixWorld);
  return g;
}
async function landMesh(textured) {
  const g = landGeometry();
  let m;
  if (textured) {
    const res = +S.exp.bake;
    const map = new THREE.CanvasTexture(bake(1, res)); map.colorSpace = THREE.SRGBColorSpace; map.name = 'baseColor';
    m = new THREE.MeshStandardMaterial({ name: slug(S.name), map, roughness: S.render.rough, metalness: 0, side: THREE.DoubleSide });
    if (S.fx.paint.on && S.fx.paint.breakup > 0) m.alphaTest = .5;          // the painterly break-up cuts holes
    if (S.render.mode !== 'contour' && S.render.bump > 0) { m.normalMap = new THREE.CanvasTexture(bake(2, res)); m.normalMap.name = 'normal'; }
  } else m = new THREE.MeshStandardMaterial({ name: 'terrain', color: 0xbfbfbf, roughness: 1, metalness: 0 });
  const mesh = new THREE.Mesh(g, m); mesh.name = slug(S.name);
  return mesh;
}
const tick = () => new Promise(r => setTimeout(r, 30));
async function export3D(kind) {
  const name = slug(S.name);
  busy(true, { glb: 'Baking textures · GLB', gltf: 'Writing glTF', obj: 'Writing OBJ', stl: 'Writing STL', height: 'Writing heightmap', tex: 'Baking texture' }[kind]);
  await tick();
  try {
    if (kind === 'glb' || kind === 'gltf') {
      const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
      const mesh = await landMesh(kind === 'glb'); busyAt(.5); await tick();
      const out = await new GLTFExporter().parseAsync(mesh, { binary: kind === 'glb' });
      download(kind === 'glb' ? new Blob([out], { type: 'model/gltf-binary' }) : new Blob([JSON.stringify(out)], { type: 'model/gltf+json' }), name + (kind === 'glb' ? '.glb' : '.gltf'));
    } else if (kind === 'obj') {
      const { OBJExporter } = await import('three/addons/exporters/OBJExporter.js');
      download(new Blob([new OBJExporter().parse(await landMesh(false))], { type: 'text/plain' }), name + '.obj');
    } else if (kind === 'stl') {
      const { STLExporter } = await import('three/addons/exporters/STLExporter.js');
      const mesh = S.exp.solid ? new THREE.Mesh(solidGeometry()) : await landMesh(false);
      download(new Blob([new STLExporter().parse(mesh, { binary: true })], { type: 'model/stl' }), name + '.stl');
    } else if (kind === 'height') {
      const { blob, lo, hi } = await heightPNG();
      download(blob, `${name}-height-16bit-${lo.toFixed(1)}-${hi.toFixed(1)}m.png`);
      busy(false); toast(`Heightmap ${T.n} × ${T.n} · black ${lo.toFixed(1)} m → white ${hi.toFixed(1)} m`); return;
    } else if (kind === 'tex') {
      /* north up, like the heightmap: the bake's rows turned over */
      const src = bake(1, +S.exp.bake), cv = document.createElement('canvas'); cv.width = cv.height = src.width;
      const g = cv.getContext('2d'); g.translate(0, cv.height); g.scale(1, -1); g.drawImage(src, 0, 0);
      download(await new Promise(r => cv.toBlob(r, 'image/png')), name + '-colour.png');
    }
    busy(false); toast('Exported ' + kind.toUpperCase());
  } catch (e) {
    console.error(e); busy(false); toast('Export failed — ' + (e.message || e));
  }
}
/* a 16-bit greyscale PNG: browsers only write 8-bit, so it is built by hand
   (zlib through CompressionStream) */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
  dv.setUint32(0, data.length); for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8); dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
async function heightPNG() {
  const n = T.n; let lo = Infinity, hi = -Infinity;
  for (let q = 0; q < n * n; q++) { lo = Math.min(lo, shown[q]); hi = Math.max(hi, shown[q]); }
  const span = hi - lo || 1, rowLen = 1 + n * 2, raw = new Uint8Array(rowLen * n);
  for (let j = 0; j < n; j++) {                                               // row 0 is the far edge (−z): north up
    raw[j * rowLen] = 0;
    for (let i = 0; i < n; i++) { const v = Math.round((shown[j * n + i] - lo) / span * 65535), o = j * rowLen + 1 + i * 2; raw[o] = v >> 8; raw[o + 1] = v & 255; }
  }
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, n); dv.setUint32(4, n); ihdr[8] = 16; ihdr[9] = 0;          // 16-bit greyscale
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', z), pngChunk('IEND', new Uint8Array(0))];
  return { blob: new Blob(parts, { type: 'image/png' }), lo: lo * S.view.exag, hi: hi * S.view.exag };
}

/* ── presets ──────────────────────────────────────────────────────────────── */
function sculptAround(o) {
  if (!o.x && !o.z) return T.D;
  const n = T.n, out = new Float32Array(n * n), h = T.extent / 2;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out[j * n + i] = T.at(-h + i * T.cell + o.x, -h + j * T.cell + o.z, T.D);
  return out;
}
function toPreset() {
  const nullLand = { x: 0, z: 0, h: 1, spread: 1, seed: 0, rot: 0, aniso: 1, warp: 0, spur: 0, spurF: 1, flute: 0, fluteF: 1, parts: [] };
  const clean = o => JSON.parse(JSON.stringify(o, (k, v) => k.startsWith('_') || k === 'sculpt' ? undefined : v));
  return {
    v: 1, kind: 'tibba.mountain', name: S.name, created: new Date().toISOString(),
    start: S.start, seed: S.seed,
    landform: T.useLandform && T.landform ? clean(T.landform) : nullLand,
    scale: { ...T.scale }, ground: T.ground, detail: T.n,
    /* the sculpt layer is stored centred on the landform, so it lands in
       the same place wherever the landform is stood (the site's hero, a
       summit, or here with the hills off) */
    sculpt: encodeSculpt({ n: T.n, extent: T.extent, data: sculptAround(T.origin) }),
    world: { ...S.world }, look: S.look,
    view: { ...S.view, camPos: cam.position.toArray(), camTarget: controls.target.toArray() },
    render: { ...S.render }, light: { ...S.light }, anim: { ...S.anim }, path: S.path.map(k => ({ ...k })),
    fx: JSON.parse(JSON.stringify(S.fx)),
  };
}
function fromPreset(P) {
  if (!P || P.kind !== 'tibba.mountain') { toast('Not a Summit Studio preset'); return; }
  remember();
  S.name = P.name || S.name; S.start = P.start || 'Custom'; S.seed = P.seed ?? S.seed;
  Object.assign(S.view, P.view || {}); Object.assign(S.render, P.render || {}); Object.assign(S.light, P.light || {}); Object.assign(S.anim, P.anim || {});
  for (const k in S.fx) Object.assign(S.fx[k], (P.fx || {})[k] || {});
  S.path = (P.path || []).map(k => ({ ...k }));
  const nd = S.perf.low ? DETAIL[0][0] : P.detail;          // Low quality keeps Draft
  if (nd && nd !== T.n) { T.resize(nd); buildGeometry(); }
  S.detail = T.n;
  T.landform = clonePeak(P.landform); T.useLandform = !!(P.landform && P.landform.parts && P.landform.parts.length);
  T.scale = { ...(P.scale || { height: 1, width: 1 }) }; T.ground = P.ground ?? 6;
  /* a preset from before the hills (Mountains Lab) stands on its own */
  Object.assign(S.world, P.world || { country: false, base: 0, lowland: 0, lowflat: 0 });
  S.look = P.look || '';
  applyWorld(); T.rebuildBase();
  const s = decodeSculpt(P.sculpt); T.D.fill(0); T.M.fill(0);
  if (s && s.n === T.n && s.extent === T.extent && !T.origin.x && !T.origin.z) T.D.set(s.data);
  else if (s) { const n = T.n, h = T.extent / 2;               // another size, or the landform stood elsewhere: resample
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) T.D[j * n + i] = sculptAt(s, -h + i * T.cell - T.origin.x, -h + j * T.cell - T.origin.z); }
  T.recompute(); pushGeometry();
  land.rotation.set(...(S.view.rot || [0, 0, 0])); land.position.set(...(S.view.pos || [0, 0, 0]));
  setCamera(S.view.cam || 'persp');
  if (P.view && P.view.camPos) { cam.position.fromArray(P.view.camPos); controls.target.fromArray(P.view.camTarget); }
  applyRender(); applyView(); syncUI(); renderPathUI();
  document.querySelectorAll('[data-look]').forEach(b => b.classList.toggle('on', b.dataset.look === S.look));
  toast('Loaded “' + S.name + '”');
}
function library() { return store.get(LIB_KEY, []); }
function saveToLibrary() {
  const lib = library().filter(p => p.name !== S.name);
  lib.unshift(toPreset());
  if (!store.set(LIB_KEY, lib.slice(0, 24))) { toast('Browser storage is full — download the preset instead'); return; }
  renderLibrary(); toast('Saved to this browser’s library');
}
function useOnSite(where) {
  const use = store.get(USE_KEY, null) || {};
  const P = toPreset();
  if (where === 'hero') use.hero = P;
  else { use.summits = use.summits || [null, null, null, null]; use.summits[+where] = P; }
  if (!store.set(USE_KEY, use)) { toast('Browser storage is full'); return; }
  renderSiteUse(); toast(where === 'hero' ? 'The hero’s peak is now this mountain (this browser)' : 'Summit ' + (+where + 1) + ' is now this mountain (this browser)');
}
function clearSite() { try { localStorage.removeItem(USE_KEY); } catch (e) {} renderSiteUse(); toast('The site’s own mountains are back'); }

/* ── depth maps and textures ────────────────────────────────────────────── */
function readImage(file) {
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = URL.createObjectURL(file); });
}
async function importDepth(file) {
  const img = await readImage(file), n = T.n, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), s = Math.min(img.width, img.height);
  g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, n, n);
  const px = g.getImageData(0, 0, n, n).data, lum = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { const v = (px[i * 4] * .299 + px[i * 4 + 1] * .587 + px[i * 4 + 2] * .114) / 255; lum[i] = S.depth.invert ? 1 - v : v; }
  /* the edge of the map falls to the ground, so it reads as a mountain and not a tile */
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const e = Math.min(i, j, n - 1 - i, n - 1 - j) / (n * .08); lum[j * n + i] *= Math.min(1, e); }
  remember(); T.importDepth(lum, S.depth.height, S.depth.mode); pushGeometry(); syncUI();
  toast('Depth map imported — sculpt away');
}
async function loadTexture(file, which) {
  const img = await readImage(file), tex = new THREE.Texture(img);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = which === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace; tex.needsUpdate = true;
  if (which === 'albedo') { U.uAlbedo.value = tex; U.uHasAlbedo.value = 1; S.render.material = 'custom'; }
  else { U.uNormalMap.value = tex; U.uHasNormal.value = 1; }
  if (S.render.mode === 'contour') S.render.mode = 'hybrid';
  applyRender(); syncUI(); toast((which === 'albedo' ? 'Texture' : 'Normal map') + ' applied');
}
S.depth = { height: 42, invert: false, mode: 'replace' };

/* ── terrain changes from the panel ─────────────────────────────────────── */
function startFrom(name, quiet) {
  if (!quiet) remember();
  S.start = name;
  if (name === 'Random') T.landform = randomLandform(S.seed); else T.landform = clonePeak(LANDFORM_LIBRARY[name]);
  T.useLandform = true; if (T.ground === 0) T.ground = 6;
  T.D.fill(0); T.M.fill(0);
  T.rebuildBase(); pushGeometry(); syncUI();
}
function rebase() { T.rebuildBase(); pushGeometry(); }

/* ══════════════════════════════════════════════════════════════════════════
   The UI
   ═════════════════════════════════════════════════════════════════════════ */
const ICON = { play: icon('play'), pause: icon('pause') };
/* the sculpt tools wear the same filled icons */
const TOOL_ICONS = { nav: 'move', raise: 'raise', lower: 'lower', smooth: 'smooth', noise: 'noise', crease: 'crease', ridge: 'ridge', flatten: 'flatten', valley: 'valley', mask: 'mask', unmask: 'unmask' };
const TOOL_TIPS = {
  nav: 'Orbit, pan and zoom the camera. Drag · right-drag · scroll.', raise: 'Builds the land up under the brush.', lower: 'Digs the land down.',
  smooth: 'Evens out bumps toward their neighbours.', noise: 'Roughens the ground with fine noise.', crease: 'Sharpens ridges and deepens gullies.',
  ridge: 'Pulls a sharp crest up along the stroke.', flatten: 'Levels the land to the height where the stroke began.', valley: 'Carves a valley along the stroke.',
  mask: 'Paints ground that brushes and erosion must leave alone.', unmask: 'Clears the mask.',
};
const TOOL_KEYS = { nav: 'V', raise: 'R', lower: 'L', smooth: 'S', noise: 'N', crease: 'C', ridge: 'G', flatten: 'F', valley: 'K', mask: 'M', unmask: '⇧M' };
const TOOL_NAMES = { nav: 'Move', raise: 'Raise', lower: 'Lower', smooth: 'Smooth', noise: 'Noise', crease: 'Crease', ridge: 'Ridge', flatten: 'Flatten', valley: 'Valley', mask: 'Mask', unmask: 'Unmask' };

/* small builders: every control reads and writes one path in S. A `tip` is
   the longer explanation, shown on hover (the ⓘ after a label says there is
   one); a note() sits in the panel for the things worth reading first. */
const get = p => p.split('.').reduce((o, k) => o[k], S);
const set = (p, v) => { const k = p.split('.'), last = k.pop(); k.reduce((o, x) => o[x], S)[last] = v; };
const binders = [], FMT = {};
const esc = t => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const tipA = t => t ? ` data-tip="${esc(t)}"` : '';
/* a slider's filled share, for the bar */
function paintRange(el) { const lo = +el.min, hi = +el.max; el.style.setProperty('--p', (hi > lo ? clamp((+el.value - lo) / (hi - lo), 0, 1) * 100 : 0) + '%'); }
function range(path, label, min, max, step, fmt = v => v, on, tip) {
  const id = 'c-' + path.replace(/\./g, '-');
  FMT[id] = fmt;
  binders.push(() => { const el = document.getElementById(id); if (!el) return; el.value = get(path); paintRange(el); el.parentNode.querySelector('label i').textContent = fmt(+get(path)); });
  const v = +get(path), p = clamp((v - min) / (max - min), 0, 1) * 100;
  return `<div class="ml-row"${tipA(tip)}><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${v}" data-path="${path}" data-on="${on || ''}" style="--p:${p}%"><label for="${id}"><span>${label}</span><i>${fmt(v)}</i></label></div>`;
}
function seg(path, opts, on, label, tip) {
  const id = 'g-' + path.replace(/\./g, '-');
  binders.push(() => { const el = document.getElementById(id); if (!el) return; el.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === String(get(path)))); });
  return `${label ? `<p class="ml-lab"${tipA(tip)}>${label}</p>` : ''}<div class="ml-seg" id="${id}" data-path="${path}" data-on="${on || ''}">${opts.map(([v, l, t]) => `<button type="button" data-v="${v}"${tipA(t)}${String(get(path)) === String(v) ? ' class="on"' : ''}>${l}</button>`).join('')}</div>`;
}
function tog(path, label, on, tip) {
  const id = 't-' + path.replace(/\./g, '-');
  binders.push(() => { const el = document.getElementById(id); if (el) el.checked = !!get(path); });
  return `<label class="ml-tog"${tipA(tip)}><span>${label}</span><input type="checkbox" id="${id}" data-path="${path}" data-on="${on || ''}"${get(path) ? ' checked' : ''}></label>`;
}
function colour(path, label, on, tip) {
  const id = 'k-' + path.replace(/\./g, '-');
  binders.push(() => { const el = document.getElementById(id); if (el) el.value = get(path); });
  return `<label class="ml-pick"${tipA(tip)}><input type="color" id="${id}" data-hex="${path}" data-on="${on || ''}" value="${get(path)}"><span>${label}</span></label>`;
}
const btn = (act, label, cls = '', tip, ic) => `<button type="button" class="ml-btn ${cls}" data-act="${act}"${tipA(tip)}>${ic ? icon(ic) : ''}${label}</button>`;
const note = (text, kind = 'info') => `<p class="ml-note is-${kind}">${icon(kind === 'perf' ? 'speed' : kind === 'warn' ? 'alert' : 'info', 'ni')}<span>${text}</span></p>`;
/* a section: an icon, a title, one line on what it is for, then the controls */
const sec = (id, ic, title, desc, body, open, sub) => `<details class="ml-sec" id="s-${id}"${open ? ' open' : ''}><summary>${icon(ic)}${title}${sub ? ` <small>${sub}</small>` : ''}</summary><div class="ml-body"><p class="ml-desc">${desc}</p>${body}</div></details>`;
const grp = (id, title, body, open) => `<details class="ml-grp" id="g-${id}"${open ? ' open' : ''}><summary>${title}</summary><div class="ml-body">${body}</div></details>`;
const f1 = v => v.toFixed(1), f2 = v => v.toFixed(2), pc = v => Math.round(v * 100) + '%', xk = v => '×' + v.toFixed(2);

/* the looks, drawn small: a few contour rings in each one's colours */
function lookArt(L) {
  const R = { ...DEFAULT.render, ...(L.render || {}) }, bg = (L.render && L.render.bg) || R.bg;
  const line = R.colour === 'survey' ? (R.inkMix > .3 ? R.ink : '#c9cde0') : R.colour === 'ink' ? '#eceff4' : R.colour === 'orange' ? '#ff4b1f' : R.custom;
  const fill = L.fx && L.fx.paint && L.fx.paint.on ? '<path d="M0 34 L18 16 L30 24 L44 8 L64 30 L64 40 L0 40Z" fill="#7a5bc4"/><path d="M0 40 L14 30 L28 34 L44 22 L64 36 L64 40Z" fill="#2fa38c"/>'
    : L.fx && L.fx.relief && L.fx.relief.on ? '<path d="M8 36 Q22 8 34 20 T58 36Z" fill="#7f9a62" opacity=".8"/>'
    : L.fx && L.fx.points && L.fx.points.on ? Array.from({ length: 36 }, (_, i) => `<circle cx="${4 + (i % 9) * 7}" cy="${10 + Math.floor(i / 9) * 7 + Math.abs(4 - i % 9) * 1.2}" r="1.2" fill="${i % 9 > 2 && i % 9 < 6 ? '#b4875a' : '#33c9a3'}"/>`).join('') : '';
  const rings = fill && !(L.fx && L.fx.relief && L.fx.relief.on) ? '' : [0, 1, 2, 3, 4].map(i => `<ellipse cx="32" cy="${30 - i * 3}" rx="${28 - i * 5.4}" ry="${10 - i * 1.8}" fill="none" stroke="${R.accent && i === 4 ? R.accentCol : line}" stroke-opacity="${.45 + i * .12}" stroke-width="${i === 0 ? 1.4 : .9}"/>`).join('');
  return `<svg viewBox="0 0 64 40"><rect width="64" height="40" fill="${bg}"/>${fill}${rings}</svg>`;
}

function buildPanel() {
  const libOpts = [...Object.keys(LANDFORM_LIBRARY), 'Random'];
  const lowNote = `<div id="low-note"${S.perf.low ? '' : ' hidden'}>${note('<b>Low quality is on</b> — the land is at Draft detail and the canvas draws fewer pixels. <kbd>Q</kbd> or Performance turns it off.', 'perf')}</div>`;
  $('#panel').innerHTML = `
    <div class="ml-head">
      <div class="ml-brand"><img class="mark" src="/favicon.svg" alt=""><div><h1>Summit Studio</h1><small>Contour-drawn mountains</small></div></div>
      <div class="ml-head-acts">
        <button type="button" data-act="undo" data-tip="Undo — <kbd>⌘Z</kbd>" aria-label="Undo">${icon('undo')}</button>
        <button type="button" data-act="redo" data-tip="Redo — <kbd>⇧⌘Z</kbd>" aria-label="Redo">${icon('redo')}</button>
        <button type="button" data-act="reset-default" data-tip="Back to the default: the Tibba hero mountain, its drawing and its camera — <kbd>⇧R</kbd>. Undo brings your work back." aria-label="Reset to default">${icon('reset')}</button>
        <button type="button" data-act="png" data-tip="Save a PNG of the view — <kbd>⇧S</kbd>" aria-label="Save PNG">${icon('image')}</button>
        <button type="button" data-act="keys" data-tip="Keyboard shortcuts — <kbd>?</kbd>" aria-label="Keyboard shortcuts">${icon('keyboard')}</button>
        <button type="button" data-act="hide-panel" data-tip="Hide the controls — <kbd>H</kbd>" aria-label="Hide the controls">${icon('sidebar')}</button>
      </div>
    </div>
    ${lowNote}
    ${sec('looks', 'looks', 'Looks', 'Ready-made drawings to start from. A look sets the lines, colour, light and effects; the land and the camera stay as they are.', `
      <div class="ml-looks">${Object.entries(LOOKS).map(([k, L]) => `<button type="button" class="ml-look${S.look === k ? ' on' : ''}" data-look="${k}"${tipA(L.tip)}>${lookArt(L)}<span>${k}</span></button>`).join('')}</div>
      <div class="ml-btns">${btn('reset-default', 'Reset everything', '', 'The Tibba hero mountain, its drawing and its camera, exactly as the site’s home page shows it. Undo (⌘Z) brings your work back.', 'reset')}${btn('lib-save', 'Save as preset', '', 'Keeps the land, the drawing and the camera in this browser’s library (Export → Preset).', 'bookmark')}</div>
    `, true)}
    ${sec('terrain', 'mountain', 'Terrain', 'The mountain itself: which landform it is built from, its size, and how finely the land is sampled. Sculpting and erosion sit on top of it.', `
      <p class="ml-lab">Start from</p>
      <select class="ml-sel" id="start">${libOpts.map(n => `<option${n === S.start ? ' selected' : ''}>${n}</option>`).join('')}${S.start === 'Custom' ? '<option selected>Custom</option>' : ''}</select>
      <div class="ml-pair"><input class="ml-in" id="seed" type="number" value="${S.seed}" aria-label="Seed"><button type="button" class="ml-btn" data-act="randomize" data-tip="A new random mountain. The number is its seed: type it back in, then pick Random, to rebuild the same one.">Randomize</button></div>
      ${note('The site’s five peaks come first — <b>Tibba massif</b> is the home page’s mountain. Picking a landform clears the sculpt (undo brings it back).')}
      ${tog('landformOn', 'Landform under the sculpt', 'landform', 'Off leaves only the ground and your sculpt — for building a mountain from nothing.')}
      ${range('scaleH', 'Height', .3, 2, .01, xk, 'scale', 'Scales the landform’s height. The contour count stays the same, so the lines spread out as it grows.')}
      ${range('scaleW', 'Base width', .5, 1.8, .01, xk, 'scale', 'Scales the landform across the ground, its spurs and gullies with it.')}
      ${range('view.exag', 'Vertical exaggeration', .3, 3, .01, xk, 'exag', 'Stretches the drawing upward without changing the land, so contours keep their heights. Exports use it too.')}
      ${range('groundRelief', 'Ground relief', 0, 24, .1, f1, 'ground', 'How rough the plain is between the landforms.')}
      ${seg('detail', DETAIL.map(([n, l]) => [n, l]), 'detail', 'Detail', 'How many samples the land is made of across its width. More is smoother but slower to sculpt and rebuild.')}
      ${note('<b>Fine</b> (441 × 441) is the hero’s own density. Sculpting redraws the whole land on every stroke, so <b>Draft</b> is much quicker for heavy brushwork; switching clears undo.', 'perf')}
      <p class="ml-sub">Depth map</p>
      <div class="ml-btn ml-file">Import a grayscale image…<input type="file" accept="image/*" id="depth-file"></div>
      ${seg('depth.mode', [['replace', 'Replace'], ['add', 'Add on top']])}
      ${range('depth.height', 'Height of white', 5, 90, 1, v => v + ' m', '', 'The height a pure white pixel becomes; black is the ground.')}
      ${tog('depth.invert', 'Invert (dark is high)')}
      <div class="ml-btns">${btn('reset-sculpt', 'Clear sculpt', '', 'Removes every brush stroke, erosion pass and depth map; the landform stays.')}${btn('reset-all', 'Reset mountain', '', 'The chosen landform at its own size, with nothing on top.')}</div>
    `)}
    ${sec('world', 'globe', 'World', 'The country the mountain stands in. By default it is the home page’s: the plain lifted, a ring of lower hills round the massif, and the low ground pressed flat so its contours run lazy and far apart.', `
      ${tog('world.country', 'Hills round the mountain', 'world', 'Twelve lower ridges, benches and summits on a ring round the main peak, from the seed below. The hero’s ships with 2468294527.')}
      <div class="ml-pair"><input class="ml-in" id="country-seed" type="number" value="${S.world.countrySeed}" aria-label="Country seed"><button type="button" class="ml-btn" data-act="country-roll" data-tip="A different ring of hills. The hero’s own is seed 2468294527.">New hills</button></div>
      ${range('world.base', 'Plain height', 0, 24, .5, v => v.toFixed(1) + ' m', 'world', 'Lifts the whole plain off sea level so its folds carry contours instead of being clamped flat.')}
      ${range('world.lowland', 'Lowland line', 0, 50, .5, v => v.toFixed(1) + ' m', 'world', 'Everything below this height is pressed toward the plain; above it the land keeps its full height.')}
      ${range('world.lowflat', 'Press the lowland', 0, .9, .01, pc, 'world', 'How hard the low ground is pressed. It is what makes a landscape with a mountain in it rather than a field of mounds.')}
      ${note('The hills move the camera’s subject: with them on, the massif stands where the site stands it (5, −1) so its shape is the hero’s exactly. Each change rebuilds the land (about a third of a second at Fine).', 'perf')}
    `)}
    ${sec('sculpt', 'brush', 'Sculpt', 'Brushes that push the land around. Pick one in the bar at the top (or by its key), then drag on the mountain. The mask protects ground from brushes and erosion.', `
      ${range('brush.size', 'Brush size', 2, 60, .5, v => v.toFixed(0) + ' m', '', 'The brush’s radius on the ground. <kbd>[</kbd> and <kbd>]</kbd> change it while you work.')}
      ${range('brush.strength', 'Strength', .02, 1, .01, pc, '', 'How much each dab moves the land.')}
      ${range('brush.hardness', 'Hardness', 0, .95, .01, pc, '', 'Soft is a dome that fades at the edge; hard is a flat-topped stamp.')}
      ${seg('brush.sym', [['none', 'No mirror'], ['x', 'Mirror X'], ['z', 'Mirror Z'], ['xz', 'Both']], '', 'Symmetry', 'Every dab is repeated across the chosen axis through the middle of the land.')}
      ${tog('render.showMask', 'Show the mask', 'render', 'Tints masked ground orange. It never shows in exports.')}
      <div class="ml-btns">${btn('mask-clear', 'Clear mask')}${btn('mask-invert', 'Invert mask')}</div>
      <p class="ml-sub">Erosion</p>
      <div class="ml-btns">${btn('erode-wind', 'Wind', '', 'Softens the tops and fills the hollows a little.')}${btn('erode-glacial', 'Glacial', '', 'Carves U-shaped valleys and sharpens the ridges between them.')}${btn('erode-river', 'River', '', 'Cuts V-shaped channels where water would run.')}</div>
      ${note('Each pass reshapes the land over about a second, so you can watch it. Masked ground is left alone.')}
      <p class="ml-sub">Geological time-lapse</p>
      <div class="ml-btns">${btn('story-river', 'Valley deepening')}${btn('story-glacial', 'Glacier carving')}${btn('story-wind', 'Wearing down')}</div>
      ${note('A time-lapse records many erosion passes as frames. Play it from Animate → The land → Time-lapse.', 'warn')}
    `, false, 'R L S N C G F K M')}
    ${sec('lines', 'layers', 'Contours', 'How the contour lines are drawn: how many, how heavy, what colour, and how the land around the mountain steps back so the summit leads.', `
      ${seg('render.mode', [['contour', 'Contour', 'Lines only, on the ground’s own colour.'], ['hybrid', 'Hybrid', 'Lines over a lit, textured surface.'], ['textured', 'Textured', 'The surface alone, no lines.']], 'render', 'Mode')}
      ${grp('count', 'Spacing', `
        ${seg('render.byCount', [[true, 'By count', 'A fixed number of lines from the ground to the summit — the hero draws thirty. The spacing follows the height.'], [false, 'By metres', 'A fixed height between lines, whatever the mountain’s height.']], 'render')}
        ${range('render.levels', 'Lines to the summit', 6, 90, 1, v => v, 'render', 'Used when spacing is by count. The hero has 30.')}
        ${range('render.spacing', 'Line every', .3, 6, .05, v => v.toFixed(2) + ' m', 'render', 'Used when spacing is by metres.')}
        ${range('render.indexEvery', 'Index line every', 2, 12, 1, v => v, 'render', 'Every Nth line is drawn heavier, as on a survey map.')}
        ${range('render.smooth', 'Line smoothing', 0, 4, .1, v => v ? v.toFixed(1) + ' m' : 'off', 'lines', 'Softens the heights the lines are traced on, so they run smooth and tiny islands drop away — as the site smooths its contours. The land itself is not changed. 1 m matches the hero.')}
      `, true)}
      ${grp('weight', 'Weight', `
        ${range('render.width', 'Line weight', .4, 4, .05, v => v.toFixed(2) + ' px', 'render', 'In screen pixels, so lines keep their weight at any zoom; exports scale it with the image.')}
        ${range('render.indexWeight', 'Index weight', 1, 4, .05, xk, 'render')}
        ${range('render.taper', 'Taper', 0, 1, .01, pc, 'render', 'Steep flanks and the middles of the summits draw heavier, the flat country stays hairline — the hero’s stroke.')}
        ${range('render.ridge', 'Ridge emphasis', 0, 2, .01, pc, 'render', 'Thickens lines where they cross a ridge, so spurs read from a distance.')}
        ${range('render.opacity', 'Line opacity', 0, 1, .01, pc, 'render')}
        ${range('render.lowA', 'Low ground opacity', 0, 1, .01, pc, 'render', 'How strongly the lowest lines draw next to the summit’s. The hero holds them at 72%.')}
      `, true)}
      ${grp('colour', 'Colour', `
        ${seg('render.colour', [['survey', 'Survey', 'Coloured by height on the hero’s ramp, darkest low.'], ['ink', 'Ink'], ['orange', 'Tibba'], ['custom', 'Custom']], 'render', 'Line colour')}
        ${range('render.gain', 'Brightness', .4, 2.5, .01, xk, 'render', 'Lifts the survey ramp. The hero draws it at ×1.70.')}
        ${colour('render.ink', 'Tint', 'render', 'The colour the survey ramp is pulled toward.')}
        ${range('render.inkMix', 'Tint amount', 0, 1, .01, pc, 'render', 'The hero pulls its lines 52% of the way to its blue-grey tint.')}
        ${colour('render.custom', 'Custom line colour', 'render-custom')}
        ${colour('render.body', 'Ground colour', 'render', 'The colour of the land under the lines. Black in the hero, so the mountain hides the lines behind it without an edge.')}
        ${colour('render.bg', 'Background', 'light', 'The sky behind the land in Contour mode.')}
      `)}
      ${grp('summit', 'Summit and country', `
        ${tog('render.accent', 'Summit rings in the accent', 'render', 'The top rings of the main peak in their own colour — the hero’s crimson.')}
        ${colour('render.accentCol', 'Accent', 'render')}
        ${range('render.accentRings', 'Accent rings', 1, 8, 1, v => v, 'render')}
        ${range('render.dots', 'Dotted low rings', 0, 6, 1, v => v || 'off', 'render', 'The lowest rings drawn as a drifting row of dots. On the hero they are three; they sit under the plain unless you lower it.')}
        ${range('render.offPeak', 'Country strength', 0, 1, .01, pc, 'render', 'How strongly the hills round the massif draw. The hero holds them at 50% so the mountain leads.')}
        ${range('render.depthOp', 'Depth fade', 0, 1, .01, pc, 'render', 'How much the far country fades with distance. The massif is never faded.')}
        ${range('render.depth', 'Depth fade distance', 0, 1, .01, v => v < .05 ? 'far' : pc(v), 'render', 'Higher pulls the fade closer to the camera.')}
        ${range('render.edge', 'Soft edge', 0, 1, .01, pc, 'render', 'Fades the lines out toward the edge of the land, so it never ends in a hard square.')}
        ${note('Country strength and depth fade only act when the hills are on (World).', 'warn')}
      `)}
      ${grp('material', 'Surface', `
        ${note('Applies in Hybrid and Textured modes, and as shading under the lines in Contour mode.')}
        ${range('render.shade', 'Shade under the lines', 0, 1, .01, pc, 'render', 'Light and shadow on the ground colour, under the lines.')}
        ${range('render.tex', 'Texture strength', 0, 1, .01, pc, 'render', 'Hybrid only: how much of the material shows through.')}
        ${seg('render.material', [['rock', 'Rock'], ['snow', 'Snow'], ['grass', 'Grass'], ['volcanic', 'Volcanic'], ['desert', 'Desert'], ['custom', 'Custom']], 'render', 'Material')}
        <div class="ml-btns"><div class="ml-btn ml-file">Albedo…<input type="file" accept="image/*" id="albedo-file"></div><div class="ml-btn ml-file">Normal map…<input type="file" accept="image/*" id="normal-file"></div></div>
        ${range('render.texScale', 'Texture scale', 8, 160, 1, v => v + ' m', 'render')}
        ${range('render.rough', 'Roughness', 0, 1, .01, pc, 'render')}
        ${range('render.bump', 'Surface detail', 0, 1.5, .01, pc, 'render')}
      `)}
    `, true)}
    ${sec('view', 'camera', 'Camera', 'Where you look from. Drag to orbit, right-drag to pan, scroll to zoom; these set the lens and a few helpers.', `
      <div class="ml-btns">${btn('hero-view', 'Hero view', '', 'The site’s own camera: 30° up, 6° round, aimed at the massif. <kbd>0</kbd>', 'focus')}${btn('frame', 'Frame the summit', '', 'A three-quarter view of whatever is highest. <kbd>F</kbd> with the Move tool.')}</div>
      ${seg('view.cam', [['persp', 'Perspective'], ['ortho', 'Orthographic', 'No perspective: parallel lines stay parallel, like a technical drawing.'], ['profile', 'Profile', 'Straight from the side, for the silhouette.']], 'cam', 'Projection')}
      ${range('view.fov', 'Lens (field of view)', 12, 70, 1, v => v + '°', 'view', 'Wide shows more and exaggerates depth; narrow flattens it. The hero uses 50°.')}
      ${tog('view.section', 'Section cut', 'view', 'Slices the land along a plane, to show its profile.')}
      ${range('view.sectionAt', 'Cut position', -200, 200, .5, v => v.toFixed(0) + ' m', 'view')}
      ${tog('view.gizmo', 'Gizmo on the mountain', 'view', 'Handles to turn and move the whole land.')}
      ${seg('view.gizmoMode', [['rotate', 'Rotate / tilt'], ['move', 'Nudge X Y Z']], 'view')}
      ${tog('view.lockHorizon', 'Lock the horizon', 'view', 'Lets the gizmo turn the land but never tilt it.')}
      <div class="ml-btns">${btn('reset-transform', 'Reset transform')}</div>
    `)}
    ${sec('light', 'sun', 'Light & air', 'The sun, the sky and the air between you and the land. In Contour mode the ground stays its own colour; light only shades it (Contours → Surface).', `
      ${range('light.tod', 'Time of day', 0, 1, .005, v => todAt(v).name, 'light', 'Dawn → noon → golden hour → night: the sun’s height and colour, and the sky.')}
      ${range('light.az', 'Sun direction', 0, 1, .005, v => Math.round(v * 360) + '°', 'light')}
      ${range('light.ambient', 'Ambient', 0, 1.2, .01, pc, 'light')}
      ${range('light.fog', 'Fog density', 0, 1, .01, pc, 'light', 'Fades everything with distance. The hero has none.')}
      ${tog('light.fogAuto', 'Fog takes the sky’s colour', 'light')}
      <div class="ml-col"><input type="color" id="fog-col" value="${S.light.fogColour}"><span class="ml-note">Fog colour</span></div>
      ${range('light.haze', 'Atmospheric haze', 0, 1, .01, pc, 'light', 'A low layer of haze in the valleys, thicker far away.')}
    `)}
    ${sec('effects', 'sparkles', 'Effects', 'Other ways to draw the same land. Each has its own switch; they can be combined with the lines.', `
      ${grp('points', 'Point cloud', `
      ${tog('fx.points.on', 'Point cloud', 'fx')}
      ${range('fx.points.step', 'Dot spacing', 1, 6, 1, v => '×' + v, 'fx', 'Draws every Nth sample of the land as a dot.')}
      ${range('fx.points.size', 'Dot size', .5, 8, .1, v => v.toFixed(1) + ' px', 'fx')}
      ${range('fx.points.streak', 'Slope streaks', 0, 1.5, .01, pc, 'fx', 'Stretches dots down steep ground, like rain on glass.')}
      ${range('fx.points.jitter', 'Jitter', 0, 1, .01, pc, 'fx')}
      <div class="ml-col"><input type="color" data-hex="fx.points.low" value="${S.fx.points.low}"><input type="color" data-hex="fx.points.mid" value="${S.fx.points.mid}"><input type="color" data-hex="fx.points.high" value="${S.fx.points.high}"><span class="ml-note">Low · mid · high</span></div>
      ${tog('fx.points.surface', 'Keep the surface under the dots', 'fx')}
      ${note('At dot spacing ×1 and Fine detail that is nearly 200,000 dots — fine on a desktop GPU, slow on a laptop. Raise the spacing if the view stutters.', 'perf')}
      `, true)}
      ${grp('paint', 'Painterly', `
      ${tog('fx.paint.on', 'Painterly posterize', 'fx')}
      ${seg('fx.paint.ramp', [['vivid', 'Vivid'], ['dusk', 'Dusk'], ['earth', 'Earth']], 'fx', 'Colour map')}
      ${range('fx.paint.bands', 'Bands', 3, 14, 1, v => v, 'fx')}
      ${range('fx.paint.sat', 'Saturation', 0, 1.6, .01, pc, 'fx')}
      ${range('fx.paint.stroke', 'Stroke size', 1, 20, .1, v => v.toFixed(1) + ' m', 'fx', 'Brush marks run downhill; this is their length on the ground.')}
      ${range('fx.paint.strokeAmt', 'Stroke strength', 0, 1.5, .01, pc, 'fx')}
      ${range('fx.paint.breakup', 'Edge break-up', 0, 1, .01, pc, 'fx', 'Eats into the edges of the land and the low ground, like paint running out.')}
      ${note('Painterly replaces the ground colour, so it shows in every mode. Turn the line opacity down for a painting with no lines.', 'warn')}
      `)}
      ${grp('relief', 'Shaded relief', `
      ${tog('fx.relief.on', 'Shaded relief', 'fx')}
      ${range('fx.relief.shade', 'Hillshade', 0, 1, .01, pc, 'fx')}
      ${range('fx.relief.az', 'Light angle', 0, 1, .005, v => Math.round(v * 360) + '°', 'fx')}
      ${range('fx.relief.haze', 'Haze', 0, 1, .01, pc, 'fx')}
      ${range('fx.relief.lines', 'Contour lines', 0, 1, .01, pc, 'fx')}
      ${tog('fx.relief.paper', 'Paper background', 'fx')}
      ${tog('fx.relief.spot', 'Spotlight a region', 'fx')}
      ${range('fx.relief.cx', 'Region across', -.5, .5, .005, f2, 'fx')}
      ${range('fx.relief.cz', 'Region along', -.5, .5, .005, f2, 'fx')}
      ${range('fx.relief.radius', 'Region size', .04, .75, .005, pc, 'fx')}
      ${range('fx.relief.fade', 'Fade outside', 0, 1, .01, pc, 'fx')}
      ${tog('fx.relief.border', 'Print border and title', 'fx', 'A hairline frame and a spaced title, drawn into exports too.')}
      <input class="ml-in" id="relief-title" value="${esc(S.fx.relief.title)}" placeholder="Title" aria-label="Title">
      ${note('Shaded relief takes over the background and turns the fog off while it is on.', 'warn')}
      `)}
    `)}
    ${sec('animate', 'video', 'Animate', 'Motion for films and loops: a camera move, a behaviour for the lines and one for the land. Play it with <kbd>Space</kbd>; the timeline (<kbd>T</kbd>) holds the camera keys.', `
      <p class="ml-lab">Camera move</p>
      <div class="ml-btns">${[['static', 'Static'], ['orbit', 'Orbit'], ['dolly', 'Dolly in'], ['fly', 'Fly-around'], ['pan', 'Side pan'], ['summit', 'Summit view'], ['zoom', 'Far to summit'], ['sweep', 'Profile sweep']]
        .map(([k, l]) => `<button type="button" class="ml-btn${S.anim.camera === k ? ' on' : ''}" data-cam="${k}">${l}</button>`).join('')}</div>
      ${note('A move writes keys into the timeline — drag them, re-ease them, or add your own from the current view.')}
      ${seg('anim.lines', [['none', 'Still'], ['draw', 'Draw in'], ['scan', 'Scanline'], ['crawl', 'Crawl'], ['pulse', 'Pulse'], ['flicker', 'Flicker']], 'anim', 'The lines')}
      ${seg('anim.dir', [['up', 'Bottom-up'], ['down', 'Top-down'], ['lateral', 'Lateral']], 'anim', 'Direction')}
      ${range('anim.speed', 'Speed', .25, 6, .25, v => v + (S.anim.loop ? ' cycles' : '×'), 'anim', 'When looping, whole cycles per loop, so the end meets the start.')}
      ${range('anim.amp', 'Intensity', 0, 1.5, .01, pc, 'anim')}
      ${seg('anim.terrain', [['none', 'Still'], ['rise', 'Rise from flat'], ['morph', 'Morph A → B', 'Between the two checkpoints marked A and B.'], ['timelapse', 'Time-lapse', 'Plays a recorded geological time-lapse (Sculpt).']], 'anim', 'The land')}
      ${note('Moving land rebuilds the whole mesh every frame — smooth at Standard detail, heavy at Fine.', 'perf')}
      ${range('anim.duration', 'Duration', 2, 40, .5, v => v + ' s', 'anim')}
      ${seg('anim.fps', [[24, '24 fps'], [30, '30 fps'], [60, '60 fps']], 'anim', 'Frame rate')}
      ${tog('anim.loop', 'Loop seamlessly', 'anim')}
    `)}
    ${sec('react', 'wave', 'Reactive', 'Let a sound or a list of numbers drive the drawing while it plays.', `
      ${seg('react.source', [['off', 'Off'], ['audio', 'Audio'], ['data', 'Data']], 'react', 'Source')}
      <div class="ml-btn ml-file">Load an audio track…<input type="file" accept="audio/*" id="audio-file"></div>
      <textarea class="ml-ta" id="react-data" aria-label="Data series">${S.react.data}</textarea>
      ${seg('react.target', [['brightness', 'Brightness'], ['spacing', 'Spacing'], ['motion', 'Motion'], ['elevation', 'Elevation']], 'react', 'It drives')}
      ${range('react.gain', 'Gain', 0, 3, .01, xk, 'react')}
      ${note('Data is a list of numbers spread across the duration. Audio plays with the timeline; video exports are silent.')}
    `)}
    ${sec('perf', 'speed', 'Performance', 'Keep the studio quick on a slower machine. These settings stay in this browser and are never part of a preset.', `
      ${tog('perf.low', 'Low quality', 'perf', 'Draft detail, about half the pixels, 30 frames a second, and nothing redrawn while the view is still. <kbd>Q</kbd>')}
      ${range('perf.scale', 'Render scale', .4, 1, .05, pc, 'perf', 'Share of the screen’s pixels drawn. Lines are drawn per pixel, so below about 70% they soften.')}
      ${tog('perf.idle', 'Pause when nothing moves', 'perf', 'Stops redrawing while the camera, the land and the timeline are still. The dotted rings stop drifting.')}
      ${note('Low quality sets the land to Draft; turning it off puts back the detail you had. Stills render at the screen’s full density either way; the land’s detail follows Terrain → Detail.', 'perf')}
    `)}
    ${sec('checkpoints', 'bookmark', 'Checkpoints', 'Snapshots of the land to come back to, compare, or morph between.', `
      <div class="ml-btns">${btn('cp-save', 'Save checkpoint', 'go')}${btn('cp-ab', 'A / B', '', 'Flick between the two checkpoints marked A and B.')}</div>
      <div class="ml-list" id="cp-list"></div>
    `)}
    ${sec('export', 'download', 'Export', 'Take the mountain away: a picture, a vector drawing, a film, a 3D model, or a preset to open again.', `
      <p class="ml-sub">Still</p>
      ${seg('exp.scale', [[1, '1×'], [2, '2×'], [4, '4×']], '', 'Resolution', 'Times the size of the view on screen.')}
      ${tog('exp.transparent', 'Transparent background', '', 'Contour and Hybrid only: the lines on nothing, for layering.')}
      <div class="ml-btns">${btn('png', 'PNG', 'go', 'The view as a picture. <kbd>⇧S</kbd>', 'image')}${btn('svg', 'SVG', 'go', 'The contour lines as vector paths — editable in Illustrator or Figma. Hidden lines are left out. <kbd>⇧V</kbd>', 'layers')}</div>
      ${note('SVG traces the land’s contours from the current camera and leaves out what the mountain hides. It carries the lines only — effects, textures and the point cloud stay in the PNG.', 'warn')}
      <p class="ml-sub">Video</p>
      ${seg('exp.res', [['720', '720p'], ['1080', '1080p'], ['1440', '1440p'], ['2160', '4K']], '', 'Resolution')}
      ${seg('exp.vfps', [[24, '24'], [30, '30'], [60, '60']], '', 'Frames per second')}
      ${seg('exp.quality', [['draft', 'Draft'], ['high', 'High'], ['max', 'Maximum']], '', 'Quality', 'The bit rate of the file.')}
      ${btn('video', 'Render video', 'go', '', 'video')}
      <p class="ml-note" id="vid-note"></p>
      <p class="ml-sub">3D model</p>
      ${seg('exp.bake', [[1024, '1K'], [2048, '2K'], [4096, '4K']], '', 'Texture size')}
      ${tog('exp.bakeLines', 'Bake the contour lines into the texture')}
      ${btn('x-glb', 'GLB with textures', 'go', 'The land with its drawing baked into a colour texture and a detail normal map. The best one for Blender and engines.', 'cube')}
      <div class="ml-btns">${btn('x-gltf', 'glTF')}${btn('x-obj', 'OBJ')}${btn('x-stl', 'STL')}</div>
      ${tog('exp.solid', 'STL as a closed solid (for printing)')}
      <div class="ml-btns">${btn('x-height', 'Heightmap 16-bit')}${btn('x-tex', 'Colour texture')}</div>
      ${note('glTF, OBJ and STL are geometry only. Meshes are in metres at the current exaggeration; a 4K bake takes a few seconds.', 'perf')}
      <p class="ml-sub">Preset</p>
      <input class="ml-in" id="pname" value="${esc(S.name)}" aria-label="Preset name">
      <div class="ml-btns">${btn('lib-save', 'Save to library')}${btn('json', 'Download .json')}<div class="ml-btn ml-file">Import .json<input type="file" accept="application/json,.json" id="json-file"></div></div>
      <div class="ml-list" id="lib-list"></div>
      <p class="ml-sub">On the site</p>
      <div class="ml-btns">${btn('use-hero', 'Use in hero', '', 'The Tibba site’s range scene reads this in the same browser and draws this mountain in its hero.')}<select class="ml-sel" id="use-summit"><option value="">Use as summit…</option><option value="0">Groww</option><option value="1">Firstpost</option><option value="2">Breathe ESG</option><option value="3">Shyft &amp; Mindhouse</option></select></div>
      <p class="ml-note" id="site-use"></p>
      ${btn('use-clear', 'Clear the site’s overrides')}
    `)}`;
  /* the order the sections rise in, as the panel arrives */
  [...$('#panel').children].forEach((el, i) => el.style.setProperty('--i', i));
  const vt = videoType();
  $('#vid-note').textContent = vt ? 'Records as ' + (vt.includes('mp4') ? 'MP4 (H.264)' : 'WebM') + ', one frame per step — a long or 4K render takes its full running time.' : 'This browser has no video recorder — try Chrome.';
  refreshTools();
}

/* a few controls read derived values */
Object.defineProperty(S, 'scaleH', { get: () => T.scale.height, set: v => { T.scale.height = v; }, enumerable: false });
Object.defineProperty(S, 'scaleW', { get: () => T.scale.width, set: v => { T.scale.width = v; }, enumerable: false });
Object.defineProperty(S, 'groundRelief', { get: () => T.ground, set: v => { T.ground = v; }, enumerable: false });
Object.defineProperty(S, 'landformOn', { get: () => T.useLandform, set: v => { T.useLandform = v; }, enumerable: false });

let baseTimer = 0, worldTimer = 0;
const ON = {
  scale: () => { clearTimeout(baseTimer); baseTimer = setTimeout(rebase, 30); },
  ground: () => { clearTimeout(baseTimer); baseTimer = setTimeout(rebase, 30); },
  landform: () => rebase(),
  world: () => { clearTimeout(worldTimer); worldTimer = setTimeout(() => { applyWorld(); rebase(); applyRender(); }, 60); },
  exag: () => { pushGeometry(); },
  detail: () => { T.resize(+S.detail); buildGeometry(); pushGeometry(); checkpoints = checkpoints.filter(c => c.snap.n === T.n); renderCheckpoints(); if (!S.perf.low) S.perf.keepDetail = S.detail; savePerf(); },
  cam: () => setCamera(S.view.cam),
  view: () => applyView(),
  render: () => applyRender(),
  lines: () => { clearTimeout(baseTimer); baseTimer = setTimeout(() => { pushGeometry(); applyRender(); }, 30); },
  'render-custom': () => { S.render.colour = 'custom'; applyRender(); syncUI(); },
  light: () => applyRender(),
  fx: () => applyRender(),
  perf: () => applyPerf(),
  anim: () => { syncUI(); drawTrack(); },
  react: () => { if (S.react.source !== 'audio' && audioEl) audioEl.pause(); },
};
/* a change to the drawing by hand is no longer the look it started from */
function unLook(path) { if (/^(render|light|fx)\./.test(path) && S.look) { S.look = ''; document.querySelectorAll('[data-look]').forEach(b => b.classList.remove('on')); } }
function bindPanel() {
  const P = $('#panel');
  /* history: a drag on a slider (or a colour picker) is one step, taken from
     the state before it started; a click on a tile or a switch is one step */
  let hold = null;
  const commit = () => { if (hold) { undo.push(hold); if (undo.length > HIST_MAX) undo.shift(); redo.length = 0; hold = null; refreshTools(); } };
  P.addEventListener('input', e => {
    const el = e.target, path = el.dataset.path;
    if (el.type === 'range' && path) {
      if (!hold && path !== 'perf.scale') hold = capture();
      set(path, +el.value); unLook(path); paintRange(el);
      el.parentNode.querySelector('label i').textContent = (FMT[el.id] || (v => v))(+el.value);
      if (ON[el.dataset.on]) ON[el.dataset.on]();
    }
    if (el.id === 'fog-col') { hold = hold || capture(); S.light.fogColour = el.value; S.light.fogAuto = false; unLook('light.'); applyLight(); syncUI(); }
    if (el.dataset.hex) { hold = hold || capture(); set(el.dataset.hex, el.value); unLook(el.dataset.hex); (ON[el.dataset.on] || applyFx)(); }
    if (el.id === 'relief-title') { S.fx.relief.title = el.value; drawOverlay(); }
    if (el.id === 'react-data') S.react.data = el.value;
    if (el.id === 'pname') S.name = el.value || 'Untitled mountain';
  });
  P.addEventListener('change', e => {
    const el = e.target, path = el.dataset.path;
    if (el.type === 'range' || el.type === 'color') commit();
    if (el.type === 'checkbox' && path) { if (path !== 'perf.low' && path !== 'perf.idle') remember(); set(path, el.checked); unLook(path); if (ON[el.dataset.on]) ON[el.dataset.on](); }
    if (el.type === 'range' && path && el.dataset.on === 'scale') renderCheckpoints();
    if (el.id === 'start') startFrom(el.value);
    if (el.id === 'seed') S.seed = +el.value | 0;
    if (el.id === 'country-seed') { remember(); S.world.countrySeed = (+el.value) >>> 0; ON.world(); }
    if (el.id === 'depth-file' && el.files[0]) { importDepth(el.files[0]); el.value = ''; }
    if (el.id === 'albedo-file' && el.files[0]) { loadTexture(el.files[0], 'albedo'); el.value = ''; }
    if (el.id === 'normal-file' && el.files[0]) { loadTexture(el.files[0], 'normal'); el.value = ''; }
    if (el.id === 'audio-file' && el.files[0]) { loadAudio(el.files[0]); el.value = ''; }
    if (el.id === 'json-file' && el.files[0]) { el.files[0].text().then(t => { try { fromPreset(JSON.parse(t)); } catch (x) { toast('That file is not valid JSON'); } }); el.value = ''; }
    if (el.id === 'use-summit' && el.value !== '') { useOnSite(el.value); el.value = ''; }
  });
  P.addEventListener('click', e => {
    const sg = e.target.closest('.ml-seg button');
    if (sg) {
      const box = sg.parentNode, path = box.dataset.path, cur = get(path);
      const v = typeof cur === 'number' ? +sg.dataset.v : typeof cur === 'boolean' ? sg.dataset.v === 'true' : sg.dataset.v;
      if (v === cur) return;
      if (path !== 'detail') remember();
      set(path, v); unLook(path);
      box.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === sg));
      if (ON[box.dataset.on]) ON[box.dataset.on]();
      return;
    }
    const lk = e.target.closest('[data-look]');
    if (lk) { applyLook(lk.dataset.look); return; }
    const c = e.target.closest('[data-cam]');
    if (c) { cameraPreset(c.dataset.cam); P.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('on', b === c)); clockT = 0; if (S.path.length) applyPath(0); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    ACT[b.dataset.act] && ACT[b.dataset.act](b);
  });
}
/* a look: the default's drawing with the look's changes on top */
function applyLook(name) {
  const L = LOOKS[name]; if (!L) return;
  remember();
  const D = JSON.parse(JSON.stringify(DEFAULT));
  Object.assign(S.render, D.render, L.render || {});
  Object.assign(S.light, D.light, L.light || {});
  for (const k in S.fx) Object.assign(S.fx[k], D.fx[k], (L.fx || {})[k] || {});
  S.look = name;
  document.querySelectorAll('[data-look]').forEach(b => b.classList.toggle('on', b.dataset.look === name));
  applyRender(); syncUI(); toast(name);
}
/* everything back to how Summit Studio opens: the hero's mountain, drawing
   and camera (undo brings the work back) */
function resetDefault() {
  remember();
  const D = JSON.parse(JSON.stringify(DEFAULT));
  for (const k of ['render', 'light', 'anim', 'react', 'world', 'view', 'exp']) Object.assign(S[k], D[k]);
  for (const k in S.fx) Object.assign(S.fx[k], D.fx[k]);
  Object.assign(S, { name: D.name, start: D.start, seed: D.seed, look: D.look, path: [] });
  T.landform = clonePeak(LANDFORM_LIBRARY[D.start]); T.useLandform = true; T.scale = { height: 1, width: 1 }; T.ground = 16;
  const n = S.perf.low ? DETAIL[0][0] : D.detail;
  if (n !== T.n) { T.resize(n); buildGeometry(); }
  S.detail = n;
  T.D.fill(0); T.M.fill(0);
  land.rotation.set(0, 0, 0); land.position.set(0, 0, 0);
  applyWorld(); T.rebuildBase(); pushGeometry();
  setPlaying(false); clockT = 0;
  applyRender(); applyView(); heroView(); syncUI(); renderPathUI();
  toast('Back to the Tibba hero');
}
const ACT = {
  undo: () => stepHistory(undo, redo), redo: () => stepHistory(redo, undo),
  'reset-default': () => resetDefault(),
  keys: () => showKeys(true),
  'hide-panel': () => showPanel(false),
  'hero-view': () => heroView(),
  'country-roll': () => { remember(); S.world.countrySeed = (Math.random() * 0xFFFFFFFF) >>> 0; S.world.country = true; const el = $('#country-seed'); if (el) el.value = S.world.countrySeed; syncUI(); applyWorld(); rebase(); applyRender(); },
  randomize: () => { S.seed = (Math.random() * 1e6) | 0; startFrom('Random'); },
  'reset-sculpt': () => { remember(); T.D.fill(0); T.recompute(); pushGeometry(); },
  'reset-all': () => { remember(); T.scale = { height: 1, width: 1 }; T.ground = S.world.country ? 16 : 6; S.view.exag = 1; startFrom(S.start === 'Custom' ? 'Tibba massif' : S.start, true); applyView(); },
  'mask-clear': () => { remember(); T.M.fill(0); pushGeometry(); },
  'mask-invert': () => { remember(); for (let i = 0; i < T.M.length; i++) T.M[i] = 1 - T.M[i]; pushGeometry(); },
  'erode-wind': () => erode('wind'), 'erode-glacial': () => erode('glacial'), 'erode-river': () => erode('river'),
  'story-river': () => story('river'), 'story-glacial': () => story('glacial'), 'story-wind': () => story('wind'),
  frame: () => frameSummit(),
  'reset-transform': () => { remember(); land.rotation.set(0, 0, 0); land.position.set(0, 0, 0); S.view.rot = [0, 0, 0]; S.view.pos = [0, 0, 0]; },
  'cp-save': () => saveCheckpoint(),
  'cp-ab': () => abToggle(),
  png: () => savePNG(), svg: () => saveSVG(), video: () => saveVideo(),
  'x-glb': () => export3D('glb'), 'x-gltf': () => export3D('gltf'), 'x-obj': () => export3D('obj'), 'x-stl': () => export3D('stl'),
  'x-height': () => export3D('height'), 'x-tex': () => export3D('tex'),
  'lib-save': () => saveToLibrary(),
  json: () => download(new Blob([JSON.stringify(toPreset())], { type: 'application/json' }), slug(S.name) + '.mountain.json'),
  'use-hero': () => useOnSite('hero'), 'use-clear': () => clearSite(),
};
function frameSummit() {
  const s = summitWorld(), R = 260 * .7;
  if (S.view.cam === 'profile') { setCamera('profile'); return; }
  if (T.country.length) { heroView(); return; }
  cam.position.set(s.x - R * .62, Math.max(60, s.y * 1.9), s.z + R * .85); controls.target.set(s.x, s.y * .45, s.z); controls.update();
}
function abToggle() {
  const a = checkpoints.find(c => c.id === cpA), b = checkpoints.find(c => c.id === cpB);
  if (!a || !b) { toast('Pick an A and a B in the list first'); return; }
  abSide = abSide === 'A' ? 'B' : 'A';
  loadCheckpoint(abSide === 'A' ? a : b); toast('Showing ' + abSide + ' — ' + (abSide === 'A' ? a : b).name);
}
function syncUI() { binders.forEach(f => f()); const st = $('#start'); if (st) { if (![...st.options].some(o => o.value === S.start)) st.add(new Option(S.start)); st.value = S.start; } const sd = $('#seed'); if (sd) sd.value = S.seed; const pn = $('#pname'); if (pn) pn.value = S.name;
  document.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('on', b.dataset.cam === S.anim.camera)); refreshTools(); }

/* a little map of a heightfield, for the lists */
function miniMap(cv, Hs, n) {
  const g = cv.getContext('2d'), s = 40; cv.width = cv.height = s;
  const im = g.createImageData(s, s); let m = 1; for (let i = 0; i < Hs.length; i += 7) m = Math.max(m, Hs[i]);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const h = Hs[Math.floor(y / s * n) * n + Math.floor(x / s * n)] / m, band = (h * 12) % 1 < .14 ? 1 : 0;
    const v = band ? 70 + h * 185 : 6 + h * 18, o = (y * s + x) * 4;
    im.data[o] = im.data[o + 1] = v; im.data[o + 2] = v + 8; im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
}
function renderCheckpoints() {
  const L = $('#cp-list'); if (!L) return;
  L.innerHTML = checkpoints.map(c => `<div class="ml-item" data-id="${c.id}"><canvas></canvas><p>${c.name}<small>${c.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></p>
    <span class="acts"><button type="button" data-a="load">Load</button><button type="button" data-a="A"${cpA === c.id ? ' class="on"' : ''}>A</button><button type="button" data-a="B"${cpB === c.id ? ' class="on"' : ''}>B</button><button type="button" data-a="del" aria-label="Delete">×</button></span></div>`).join('')
    || '<p class="ml-note">Save the land as it is, try something, and come back — or set two as A and B to flick between them, or to morph one into the other.</p>';
  L.querySelectorAll('.ml-item').forEach(el => { const c = checkpoints.find(x => x.id === el.dataset.id); miniMap(el.querySelector('canvas'), c.H, c.snap.n); });
}
function renderLibrary() {
  const L = $('#lib-list'); if (!L) return;
  const lib = library();
  L.innerHTML = lib.map((p, i) => `<div class="ml-item" data-i="${i}"><canvas></canvas><p>${p.name}<small>${new Date(p.created).toLocaleDateString()}</small></p>
    <span class="acts"><button type="button" data-a="load">Load</button><button type="button" data-a="del" aria-label="Delete">×</button></span></div>`).join('')
    || '<p class="ml-note">Presets saved here stay in this browser. Download the .json to keep one anywhere.</p>';
  L.querySelectorAll('.ml-item').forEach(el => { const p = lib[+el.dataset.i], s = decodeSculpt(p.sculpt); if (s) miniMap(el.querySelector('canvas'), s.data, s.n); });
}
function renderSiteUse() {
  const u = store.get(USE_KEY, null), el = $('#site-use'); if (!el) return;
  const names = ['Groww', 'Firstpost', 'Breathe ESG', 'Shyft & Mindhouse'];
  const bits = [];
  if (u && u.hero) bits.push('<b>Hero</b>: ' + u.hero.name);
  if (u && u.summits) u.summits.forEach((p, i) => p && bits.push('<b>' + names[i] + '</b>: ' + p.name));
  el.innerHTML = bits.length ? 'In this browser the site draws — ' + bits.join(' · ') + '. Open the home page to see it.' : 'The site draws its own mountains. A preset sent here replaces one, in this browser only.';
}
document.addEventListener('click', e => {
  const a = e.target.closest('#cp-list [data-a]');
  if (a) { const id = a.closest('.ml-item').dataset.id, c = checkpoints.find(x => x.id === id);
    if (a.dataset.a === 'load') loadCheckpoint(c);
    if (a.dataset.a === 'A') cpA = id; if (a.dataset.a === 'B') cpB = id;
    if (a.dataset.a === 'del') { checkpoints = checkpoints.filter(x => x !== c); if (cpA === id) cpA = null; if (cpB === id) cpB = null; }
    renderCheckpoints(); return; }
  const l = e.target.closest('#lib-list [data-a]');
  if (l) { const i = +l.closest('.ml-item').dataset.i, lib = library();
    if (l.dataset.a === 'load') fromPreset(lib[i]);
    if (l.dataset.a === 'del') { lib.splice(i, 1); store.set(LIB_KEY, lib); renderLibrary(); } }
});

/* ── the tools bar ────────────────────────────────────────────────────── */
function buildTools() {
  const t = Object.keys(TOOL_ICONS);
  $('#tools').innerHTML = `
    <div class="ml-tg" id="tool-row">${t.map(k => `<button type="button" data-tool="${k}" data-tip="<b>${TOOL_NAMES[k]}</b> — ${TOOL_TIPS[k]} <kbd>${TOOL_KEYS[k]}</kbd>" aria-label="${TOOL_NAMES[k]}">${icon(TOOL_ICONS[k])}${TOOL_NAMES[k]}<kbd>${TOOL_KEYS[k]}</kbd></button>`).join('')}</div>
    <div class="ml-tg"><button type="button" data-ui="undo" data-tip="Undo <kbd>⌘Z</kbd>" aria-label="Undo">${icon('undo')}Undo</button><button type="button" data-ui="redo" data-tip="Redo <kbd>⇧⌘Z</kbd>" aria-label="Redo">${icon('redo')}Redo</button></div>
`;
  $('#corner').innerHTML = `
    <div class="ml-tg">
      <button type="button" data-ui="lowq" data-tip="<b>Low quality</b> — fewer pixels, Draft detail, 30 fps, no redraw while still. For slower machines. <kbd>Q</kbd>" aria-label="Low quality">${icon('speed')}Low</button>
      <button type="button" data-ui="timeline" data-tip="Show or hide the timeline <kbd>T</kbd>" aria-label="Timeline">${icon('timeline')}Timeline</button>
      <button type="button" data-ui="present" data-tip="Fullscreen, nothing over the mountain <kbd>P</kbd>" aria-label="Fullscreen">${icon('fullscreen')}Fullscreen</button>
    </div>`;
  $('#show-panel').innerHTML = `${icon('sidebar')}Controls <kbd>H</kbd>`;
  $('#show-panel').addEventListener('click', () => showPanel(true));
  $('#corner').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ui === 'present') present(true);
    if (b.dataset.ui === 'timeline') showTimeline(!document.body.classList.contains('timeline-on'));
    if (b.dataset.ui === 'lowq') setLow(!S.perf.low);
  });
  $('#tools').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tool) setTool(b.dataset.tool);
    if (b.dataset.ui === 'undo') stepHistory(undo, redo);
    if (b.dataset.ui === 'redo') stepHistory(redo, undo);
  });
}
function refreshTools() {
  document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === S.brush.tool));
  document.querySelectorAll('[data-ui=undo], [data-act=undo]').forEach(b => { b.disabled = !undo.length; });
  document.querySelectorAll('[data-ui=redo], [data-act=redo]').forEach(b => { b.disabled = !redo.length; });
  const q = document.querySelector('[data-ui=lowq]'); if (q) q.classList.toggle('lit', !!S.perf.low);
}

/* ── the timeline ───────────────────────────────────────────────────────── */
let selKey = -1, dragKey = -1;
function buildTimeline() {
  $('#timeline').innerHTML = `
    <button type="button" class="ml-play" id="play" aria-label="Play">${ICON.play}</button>
    <div class="ml-clock"><b id="clock">0.00</b><span id="clock-k">of 8 s</span></div>
    <div class="ml-track" id="track"><canvas id="track-c"></canvas></div>
    <div class="ml-keys">
      <select class="ml-sel" id="key-ease" aria-label="Key easing">${Object.keys(EASE).map(e => `<option>${e}</option>`).join('')}</select>
      <button type="button" class="ml-btn" data-k="add" title="Add a key here from the current view">+ Key</button>
      <button type="button" class="ml-btn" data-k="upd" title="Move the selected key to the current view">Update</button>
      <button type="button" class="ml-btn" data-k="del" title="Delete the selected key">Delete</button>
    </div>`;
  $('#play').addEventListener('click', () => setPlaying(!playing));
  $('#timeline').addEventListener('click', e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const u = clockT / S.anim.duration;
    if (b.dataset.k === 'add') {
      const k = { t: +u.toFixed(4), p: cam.position.toArray().map(v => +v.toFixed(2)), q: controls.target.toArray().map(v => +v.toFixed(2)), ease: $('#key-ease').value };
      S.path = S.path.filter(x => Math.abs(x.t - k.t) > .004); S.path.push(k); S.path.sort((a, b) => a.t - b.t); selKey = S.path.indexOf(k);
      S.anim.camera = 'custom'; syncUI();
    }
    if (b.dataset.k === 'upd' && S.path[selKey]) { S.path[selKey].p = cam.position.toArray(); S.path[selKey].q = controls.target.toArray(); }
    if (b.dataset.k === 'del' && S.path[selKey]) { S.path.splice(selKey, 1); selKey = -1; }
    renderPathUI();
  });
  $('#key-ease').addEventListener('change', e => { if (S.path[selKey]) S.path[selKey].ease = e.target.value; });
  const tr = $('#track');
  const uAt = ev => { const r = tr.getBoundingClientRect(); return clamp((ev.clientX - r.left - 8) / (r.width - 16), 0, 1); };
  tr.addEventListener('pointerdown', ev => {
    const u = uAt(ev), r = tr.getBoundingClientRect(), px = 1 / (r.width - 16);
    const hit = S.path.findIndex(k => Math.abs(k.t - u) < 7 * px && ev.clientY - r.top > r.height * .45);
    tr.setPointerCapture(ev.pointerId);
    if (hit >= 0) { selKey = dragKey = hit; $('#key-ease').value = S.path[hit].ease || 'linear'; clockT = S.path[hit].t * S.anim.duration; }
    else { scrubbing = true; clockT = u * S.anim.duration; }
    animateAt(clockT, { force: true }); drawTrack();
  });
  tr.addEventListener('pointermove', ev => {
    if (dragKey >= 0) { const k = S.path[dragKey]; k.t = uAt(ev); S.path.sort((a, b) => a.t - b.t); dragKey = selKey = S.path.indexOf(k); clockT = k.t * S.anim.duration; drawTrack(); }
    else if (scrubbing) { clockT = uAt(ev) * S.anim.duration; animateAt(clockT, { force: true }); drawTrack(); }
  });
  const up = () => { dragKey = -1; if (scrubbing) { scrubbing = false; animateAt(clockT); } };
  tr.addEventListener('pointerup', up); tr.addEventListener('pointercancel', up);
  tr.addEventListener('dblclick', () => { if (S.path[selKey]) { cam.position.fromArray(S.path[selKey].p); controls.target.fromArray(S.path[selKey].q); } });
}
function renderPathUI() { drawTrack(); }
function drawTrack() {
  const cv = $('#track-c'); if (!cv) return;
  const r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio, 2);
  if (!r.width) return;
  cv.width = r.width * d; cv.height = r.height * d;
  const g = cv.getContext('2d'); g.scale(d, d);
  const w = r.width - 16, x0 = 8, h = r.height, D = S.anim.duration;
  g.clearRect(0, 0, r.width, h);
  g.font = '9px "IBM Plex Sans", system-ui, sans-serif'; g.fillStyle = 'rgba(233,236,242,.4)'; g.strokeStyle = 'rgba(233,236,242,.14)'; g.lineWidth = 1;
  for (let s = 0; s <= D; s += D > 20 ? 5 : 1) { const x = x0 + s / D * w; g.beginPath(); g.moveTo(x + .5, h * .62); g.lineTo(x + .5, h); g.stroke(); if (s % (D > 20 ? 10 : 2) === 0) g.fillText(s + 's', x + 3, h * .56); }
  g.strokeStyle = 'rgba(233,236,242,.28)'; g.beginPath(); g.moveTo(x0, h * .78 + .5); g.lineTo(x0 + w, h * .78 + .5); g.stroke();
  /* what is animating, as a band */
  const on = [S.path.length && 'camera', S.anim.lines !== 'none' && 'lines: ' + S.anim.lines, S.anim.terrain !== 'none' && 'land: ' + S.anim.terrain, S.react.source !== 'off' && 'reactive'].filter(Boolean);
  g.font = '9.5px "IBM Plex Sans", system-ui, sans-serif'; g.fillStyle = 'rgba(233,236,242,.62)';
  g.fillText((on.join('  ·  ') || 'nothing animates yet — pick a camera move or a line behaviour').toUpperCase(), x0, 10);
  S.path.forEach((k, i) => { const x = x0 + k.t * w, y = h * .78;
    g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillStyle = i === selKey ? '#FF4B1F' : '#E9ECF2'; g.fillRect(-4, -4, 8, 8); g.restore(); });
  const px = x0 + clockT / D * w;
  g.fillStyle = '#FF4B1F'; g.fillRect(px - .5, 0, 1.5, h);
  $('#clock').textContent = clockT.toFixed(2); $('#clock-k').textContent = 'of ' + D + ' s' + (S.anim.loop ? ' · loop' : '');
}

/* ── hud, toast, presentation, keys ─────────────────────────────────────── */
let hudT = 0, fps = 0, fpsN = 0, fpsT = 0;
function hud(force) {
  const now = performance.now(); if (!force && now - hudT < 250) return; hudT = now;
  const s = T.summit();
  $('#hud').innerHTML = `${S.name}<br>Summit <b>${(s.h * S.view.exag).toFixed(1)} m</b> · ${T.n} × ${T.n}<br>${S.render.mode} · ${S.view.cam === 'persp' ? 'perspective' : S.view.cam === 'ortho' ? 'orthographic' : 'profile'} · ${todAt(S.light.tod).name.toLowerCase()}${S.perf.low ? ' · <em>low quality</em>' : ''}<br>${fps} fps`;
}
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('in'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('in'), 2400); }
function showTimeline(on) {
  document.body.classList.toggle('timeline-on', on);
  const b = document.querySelector('[data-ui=timeline]'); if (b) b.classList.toggle('lit', on);
  drawTrack(); markDirty();
}
/* the panel, out of the way and back (H); remembered in this browser */
function showPanel(on) {
  document.body.classList.toggle('panel-hidden', !on);
  store.set('summit.panel', on);
  if (!on) toast('Controls hidden — H or the button top left brings them back');
}
function present(on) {
  document.body.classList.toggle('present', on);
  /* Fullscreen: the browser's fullscreen too, where it is allowed */
  const fs = document.fullscreenElement;
  if (on && !fs) document.documentElement.requestFullscreen?.().catch(() => {});
  if (!on && fs) document.exitFullscreen?.().catch(() => {});
  if (on) { setTool('nav'); toast('Fullscreen — move the pointer for controls, Esc to leave'); }
  /* nothing of the editor over the mountain while presenting */
  const g = gizmo.getHelper ? gizmo.getHelper() : gizmo;
  if (on) { g.visible = false; gizmo.enabled = false; } else applyView();
  setTimeout(() => resize(), 0);
}
$('#present-bar').innerHTML = `<button type="button" data-p="play">Play / pause</button><button type="button" data-p="png">PNG</button><button type="button" data-p="exit">Exit</button>`;
$('#present-bar').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.p === 'play') setPlaying(!playing); if (b.dataset.p === 'png') savePNG(); if (b.dataset.p === 'exit') present(false); });
/* Esc in browser fullscreen never reaches keydown — leave presenting with it */
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('present')) present(false); });
let hoverT = 0;
addEventListener('pointermove', () => { if (!document.body.classList.contains('present')) return; document.body.classList.add('hovering'); clearTimeout(hoverT); hoverT = setTimeout(() => document.body.classList.remove('hovering'), 1600); });

/* ── tooltips: anything with a data-tip, after a short rest ─────────────── */
{
  const tip = $('#tip'); let over = null, wait = 0;
  const place = el => {
    const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect(), inPanel = !!el.closest('#panel');
    let x = inPanel ? r.right + 10 : r.left + r.width / 2 - t.width / 2, y = inPanel ? r.top + Math.min(r.height, 34) / 2 - t.height / 2 : r.bottom + 8;
    if (inPanel && x + t.width > innerWidth - 8) { x = r.left; y = r.bottom + 6; }
    tip.style.left = clamp(x, 8, innerWidth - t.width - 8) + 'px'; tip.style.top = clamp(y, 8, innerHeight - t.height - 8) + 'px';
  };
  const hide = () => { clearTimeout(wait); over = null; tip.classList.remove('in'); };
  document.addEventListener('pointerover', e => {
    const el = e.target.closest('[data-tip]');
    if (el === over) return;
    hide(); if (!el || e.pointerType === 'touch') return;
    over = el;
    wait = setTimeout(() => { tip.innerHTML = el.dataset.tip; place(el); tip.classList.add('in'); }, 380);
  });
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('scroll', hide, true);
  /* keyboard users get them on focus */
  document.addEventListener('focusin', e => { const el = e.target.closest('[data-tip]'); if (!el || !el.matches(':focus-visible')) return; tip.innerHTML = el.dataset.tip; place(el); tip.classList.add('in'); over = el; });
  document.addEventListener('focusout', hide);
}

/* ── keyboard shortcuts ─────────────────────────────────────────────────── */
const KEYS = [
  ['General', [['Show or hide the controls', 'H'], ['This list', '?'], ['Undo', '⌘Z'], ['Redo', '⇧⌘Z  or  ⌘Y'], ['Reset to the default', '⇧R'], ['Low quality on / off', 'Q']]],
  ['View', [['The hero’s camera', '0'], ['Fullscreen', 'P'], ['Leave fullscreen', 'Esc'], ['Timeline', 'T'], ['Play / pause', 'Space'], ['Looks 1–9', '1 … 9']]],
  ['Sculpt', [['Move (camera)', 'V'], ['Raise · Lower', 'R · L'], ['Smooth · Noise', 'S · N'], ['Crease · Ridge', 'C · G'], ['Flatten · Valley', 'F · K'], ['Mask · Unmask', 'M · ⇧M'], ['Brush smaller · larger', '[ · ]']]],
  ['Export', [['Save PNG', '⇧S'], ['Save SVG', '⇧V'], ['Save checkpoint', '⇧C']]],
];
function showKeys(on) {
  const sh = $('#keys-sheet');
  if (on) {
    $('#keys-body').innerHTML = `<h2 id="keys-title">${icon('keyboard')}Keyboard shortcuts<button type="button" data-close aria-label="Close">${icon('close')}</button></h2>
      <dl class="ml-keys-list">${KEYS.map(([g, list]) => `<h3>${g}</h3>${list.map(([d, k]) => `<div><dt>${d}</dt><dd>${k.split('  or  ').map(x => `<kbd>${x}</kbd>`).join(' or ')}</dd></div>`).join('')}`).join('')}</dl>`;
    sh.hidden = false; sh.querySelector('[data-close]').focus();
  } else sh.hidden = true;
}
$('#keys-sheet').addEventListener('click', e => { if (e.target.id === 'keys-sheet' || e.target.closest('[data-close]')) showKeys(false); });

addEventListener('keydown', e => {
  if (e.target.closest('input, textarea, select')) return;
  if (document.body.classList.contains('loading')) return;
  const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey;
  if (!$('#keys-sheet').hidden) { if (k === 'escape' || e.key === '?' || e.code === 'Slash') showKeys(false); return; }
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? stepHistory(redo, undo) : stepHistory(undo, redo); return; }
  if (mod && k === 'y') { e.preventDefault(); stepHistory(redo, undo); return; }
  if (mod) return;
  if (e.key === '?' || (e.shiftKey && e.code === 'Slash')) { showKeys(true); return; }
  if (e.shiftKey && k === 'r') { resetDefault(); return; }
  if (e.shiftKey && k === 's') { savePNG(); return; }
  if (e.shiftKey && k === 'v') { saveSVG(); return; }
  if (e.shiftKey && k === 'c') { saveCheckpoint(); return; }
  const map = { v: 'nav', r: 'raise', l: 'lower', s: 'smooth', n: 'noise', c: 'crease', g: 'ridge', f: 'flatten', k: 'valley', m: e.shiftKey ? 'unmask' : 'mask' };
  if (map[k]) { setTool(map[k]); return; }
  if (k === 'h') { showPanel(document.body.classList.contains('panel-hidden')); return; }
  if (k === 'q') { setLow(!S.perf.low); return; }
  if (k === '0') { heroView(); return; }
  if (/^[1-9]$/.test(k)) { const name = Object.keys(LOOKS)[+k - 1]; if (name) applyLook(name); return; }
  if (k === '[') { S.brush.size = Math.max(2, S.brush.size / 1.15); syncUI(); U.uBrush.value.z = S.brush.size; }
  if (k === ']') { S.brush.size = Math.min(60, S.brush.size * 1.15); syncUI(); U.uBrush.value.z = S.brush.size; }
  if (k === ' ') { e.preventDefault(); setPlaying(!playing); }
  if (k === 't') showTimeline(!document.body.classList.contains('timeline-on'));
  if (k === 'p') present(!document.body.classList.contains('present'));
  if (k === 'escape' && document.body.classList.contains('present')) present(false);
});

/* ── performance ────────────────────────────────────────────────────────────
   Low quality: Draft detail, about half the pixels, 30 frames a second and
   no redraw while nothing moves. Exports are unaffected: they render at the
   screen's full density whatever this is set to. */
function savePerf() { const P = S.perf; store.set(PERF_KEY, { low: P.low, scale: P.scale, idle: P.idle, keepDetail: P.keepDetail }); }
function pixelRatio() { return Math.max(.5, Math.min(devicePixelRatio, 2) * S.perf.scale * (S.perf.low ? .7 : 1)); }
function applyPerf(quiet) {
  const P = S.perf, want = P.low ? DETAIL[0][0] : (P.keepDetail || DEFAULT.detail);
  if (want !== T.n) { T.resize(want); S.detail = want; buildGeometry(); pushGeometry(); checkpoints = checkpoints.filter(c => c.snap.n === T.n); renderCheckpoints(); }
  savePerf(); resize(); syncUI(); markDirty(); refreshTools();
  const ln = $('#low-note'); if (ln) ln.hidden = !P.low;
  if (!quiet) toast(P.low ? 'Low quality — Draft detail, fewer pixels, 30 fps' : 'Full quality');
}
function setLow(on) {
  if (on && !S.perf.low) S.perf.keepDetail = T.n;
  S.perf.low = on; applyPerf();
}
canvas.addEventListener('pointermove', markDirty);
canvas.addEventListener('wheel', markDirty, { passive: true });
controls.addEventListener('change', markDirty);

/* ── SVG: the contours as vector paths ──────────────────────────────────────
   Marching squares over the heightfield at every contour level, joined into
   polylines, projected through the camera. What the land hides is left out:
   the land's depth is drawn once into a float target and every point is
   tested against it. Strokes carry the drawing's colour, weight and opacity
   (survey ramp, tint, index lines, the accent rings, the country stepping
   back); effects, textures and the point cloud are raster only. */
const depthMat = new THREE.ShaderMaterial({ uniforms: { uExag: U.uExag }, side: THREE.DoubleSide,
  vertexShader: `uniform float uExag; varying float vZ; void main(){ vec3 p = position; p.y *= uExag; vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying float vZ; void main(){ gl_FragColor = vec4(vZ, 0.0, 0.0, 1.0); }` });
const rampPeak = t => {             /* CT_PALETTE_RAMPS.peak, in JS */
  t = Math.sqrt(clamp(t, 0, 1));
  const c = [[.17, .18, .225], [.4, .425, .52], [.64, .67, .775], [.845, .87, .955]], m = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  return t < .34 ? m(c[0], c[1], t / .34) : t < .7 ? m(c[1], c[2], (t - .34) / .36) : m(c[2], c[3], (t - .7) / .3);
};
const toHex = c => '#' + c.map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
function contourLevel(Hs, n, cell, half, level) {
  /* marching squares: segments on each cell's edges, then joined end to end */
  const segs = [], at = (i, j) => Hs[j * n + i];
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    const k = (a > level) | (b > level) << 1 | (c > level) << 2 | (d > level) << 3;
    if (k === 0 || k === 15) continue;
    const x0 = -half + i * cell, z0 = -half + j * cell;
    const e = [
      () => [x0 + cell * (level - a) / (b - a), z0], () => [x0 + cell, z0 + cell * (level - b) / (c - b)],
      () => [x0 + cell * (level - d) / (c - d), z0 + cell], () => [x0, z0 + cell * (level - a) / (d - a)],
    ];
    const T2 = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[0, 2]], 10: [[0, 1], [2, 3]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[0, 3]] }[k];
    for (const [p, q] of T2) segs.push([e[p](), e[q]()]);
  }
  const key = p => p[0].toFixed(3) + ',' + p[1].toFixed(3), ends = new Map();
  segs.forEach((sg, i) => { for (const p of sg) { const kk = key(p); (ends.get(kk) || ends.set(kk, []).get(kk)).push(i); } });
  const used = new Uint8Array(segs.length), lines = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue; used[i] = 1;
    const line = [segs[i][0], segs[i][1]];
    for (const dir of [1, 0]) {
      for (;;) {
        const tip = dir ? line[line.length - 1] : line[0], nx = (ends.get(key(tip)) || []).find(s2 => !used[s2]);
        if (nx === undefined) break; used[nx] = 1;
        const sg = segs[nx], p = key(sg[0]) === key(tip) ? sg[1] : sg[0];
        dir ? line.push(p) : line.unshift(p);
      }
    }
    lines.push(line);
  }
  return lines;
}
function simplify(pts, eps) {      /* Ramer–Douglas–Peucker, in screen pixels */
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L; if (d > md) { md = d; mi = i; } }
    if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
async function saveSVG() {
  if (exporting) return;
  busy(true, 'Tracing the contours'); await new Promise(r => setTimeout(r, 30));
  const w = W, h = H, R = S.render;
  /* the land's depth, as the camera sees it */
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: true });
  const keepMat = mesh.material, keepPts = pts.visible, keepBg = scene.background, keepGiz = (gizmo.getHelper ? gizmo.getHelper() : gizmo).visible;
  mesh.material = depthMat; pts.visible = false; (gizmo.getHelper ? gizmo.getHelper() : gizmo).visible = false;
  const keepPx = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam);
  const depth = new Float32Array(w * h * 4); renderer.readRenderTargetPixels(rt, 0, 0, w, h, depth);
  renderer.setRenderTarget(null); rt.dispose();
  mesh.material = keepMat; pts.visible = keepPts; scene.background = keepBg; (gizmo.getHelper ? gizmo.getHelper() : gizmo).visible = keepGiz;
  resize(w, h, keepPx); applyLight();
  cam.updateMatrixWorld(); land.updateMatrixWorld();
  const iv = interval(), Hs = attrs.line.array, n = T.n, half = T.extent / 2, ex = S.view.exag;   // the smoothed heights the lines are traced on
  const top = Math.ceil(lineMax / iv - 1e-3), peaks = [T.peak, ...T.country].filter(Boolean);
  const v = new THREE.Vector3(), vv = new THREE.Vector3(), M = land.matrixWorld, V = cam.matrixWorldInverse;
  const mainShare = (x, z) => { if (!T.country.length || !T.peak) return 1; let w0 = 0, ws = 0;
    peaks.forEach((p, i) => { const q = ((x - p.x) ** 2 + (z - p.z) ** 2) / (p.spread * p.spread), wi = 1 / (q * q + .02); if (!i) w0 = wi; ws += wi; }); return w0 / ws; };
  const ink = hexToV(R.ink), body = R.mode === 'contour' ? R.bg : '#000000';
  const paths = [];
  for (let lv = 1; lv <= top; lv++) {
    const level = lv * iv; if (level >= lineMax) continue;
    const isIdx = lv % R.indexEvery === 0, t = clamp(level / T.maxH, 0, 1);
    for (const line of contourLevel(Hs, n, T.cell, half, level)) {
      /* project, and break the line wherever the land stands in front of it */
      let run = [], runs = [], sx = 0, sz = 0;
      for (const [x, z] of line) {
        sx += x; sz += z;
        v.set(x, level * ex, z).applyMatrix4(M); vv.copy(v).applyMatrix4(V); const vz = -vv.z;
        v.project(cam);
        const px = (v.x + 1) / 2 * w, py = (1 - v.y) / 2 * h;
        let ok = vz > 0 && px >= 0 && py >= 0 && px < w && py < h && v.z < 1;
        if (ok) { const d = depth[((h - 1 - Math.floor(py)) * w + Math.floor(px)) * 4]; ok = !d || vz <= d + .35 + d * .006; }
        if (ok) run.push([px, py]); else if (run.length) { runs.push(run); run = []; }
      }
      if (run.length) runs.push(run);
      const main = mainShare(sx / line.length, sz / line.length), mk = clamp((main - .06) / .46, 0, 1), mks = mk * mk * (3 - 2 * mk);
      const accent = R.accent && lv > top - R.accentRings && main > .5;
      let col = R.colour === 'survey' ? rampPeak(t).map((c, i) => c * R.gain + (ink[i] - c * R.gain) * R.inkMix) : R.colour === 'ink' ? [.93, .94, .96] : R.colour === 'orange' ? [1, .29, .12] : hexToV(R.custom);
      if (accent) col = hexToV(R.accentCol);
      const op = R.opacity * (R.lowA + (1 - R.lowA) * t) * (R.offPeak + (1 - R.offPeak) * mks);
      const wd = R.width * LINE_CAL * (isIdx ? R.indexWeight : 1);
      for (const r of runs) {
        const pp = simplify(r, .35); if (pp.length < 2) continue;
        paths.push(`<path d="M${pp.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}" stroke="${toHex(col)}" stroke-opacity="${op.toFixed(3)}" stroke-width="${wd.toFixed(2)}"/>`);
      }
    }
    busyAt(lv / top); if (lv % 4 === 0) await new Promise(r => setTimeout(r, 0));
    if (cancelled) { busy(false); toast('SVG cancelled'); return; }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<title>${esc(S.name)} — Summit Studio</title>
${S.exp.transparent ? '' : `<rect width="100%" height="100%" fill="${body}"/>`}
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
${paths.join('\n')}
</g>
</svg>`;
  busy(false);
  download(new Blob([svg], { type: 'image/svg+xml' }), slug(S.name) + '.svg');
  toast('SVG saved — ' + paths.length.toLocaleString() + ' paths');
}

/* ── the loader ─────────────────────────────────────────────────────────────
   Tibba Design Studio's, from its home page (site-hero.js): the plan view of
   the massif filling from the valley floor to the summit as the count runs
   to 100, the count following the real load (the font, the page, the first
   drawn frame of the land) and never faster than LD_MIN seconds; at 100 the
   counter clears and the camera flies down into the hero's view, and the
   panel comes in where the site's title comes in. */
const LD_CFG = { min: 1.2, hold: .1, stutter: .3, band: 3, ghost: .1, glow: .7, intro: 1.2 };
function loader(done) {
  const count = $('#ld-count'), bar = $('#ld-bar i'), stageTx = $('#ld-stage'), coords = $('#ld-coords');
  const STAGES = [[0, 'Surveying the valley floor'], [.22, 'Tracing the lower contours'], [.48, 'Climbing the shoulders'], [.74, 'Approaching the summit'], [.96, 'Summit reached']];
  const surge = t => { const steps = 7, s = t * steps, i = Math.floor(s), f = s - i; return t + ((i + f * f * (3 - 2 * f)) / steps - t) * LD_CFG.stutter; };
  const dms = (v, pos, neg) => { const hh = v >= 0 ? pos : neg; v = Math.abs(v); const d = Math.floor(v), mf = (v - d) * 60, m = Math.floor(mf);
    return `${String(d).padStart(2, '0')}°${String(m).padStart(2, '0')}′${((mf - m) * 60).toFixed(1).padStart(4, '0')}″${hh}`; };
  const pushCoord = () => { const li = document.createElement('li');
    li.innerHTML = `<i></i>${dms((Math.random() * 2 - 1) * 70, 'N', 'S')}  ${dms((Math.random() * 2 - 1) * 180, 'E', 'W')}  <span>${Math.round(800 + Math.random() * 7800).toLocaleString()} m</span>`;
    coords.prepend(li); while (coords.children.length > 4) coords.lastElementChild.remove(); };
  const coordTimer = setInterval(pushCoord, 260); for (let i = 0; i < 4; i++) pushCoord();
  const LD = { fonts: false, load: document.readyState === 'complete' };
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { LD.fonts = true; });
  if (!LD.load) addEventListener('load', () => { LD.load = true; }, { once: true });
  /* the fill's heights: from just under the plain to past the summit */
  const lo = S.world.base - LD_CFG.band, hi = T.maxH + LD_CFG.band * 1.5;
  U.uFillOn.value = 1; U.uFillBand.value = LD_CFG.band; U.uFillGhost.value = LD_CFG.ghost; U.uFillGlow.value = LD_CFG.glow;
  heroView(PLAN_CAM);
  let clock = 0, last = 0, p = 0, end = 0, phase = 'loading', introAt = 0;
  const from = camFrom(PLAN_CAM), to = camFrom(HERO_CAM);
  return function step(now) {
    if (phase === 'loading') {
      if (!last) last = now;
      const dt = Math.min(.1, (now - last) / 1000); last = now; clock += dt;
      const all = (LD.fonts && LD.load) || clock > 12;
      const share = (LD.fonts ? 1 : 0) + (LD.load ? 1 : 0) + 1;
      const creep = .9 * (1 - Math.exp(-clock / 2.2));
      const goal = all ? 1 : Math.min(.9, Math.max(share / 3 * .9, creep));
      const k = 1 - Math.exp(-dt * 9);
      p = Math.min(p + dt / LD_CFG.min, p + (goal - p) * Math.max(k, all ? 1 : 0));
      if (all && goal - p < .004) p = 1;
      const q = surge(clamp(p, 0, 1));
      U.uFillY.value = lo + (hi - lo) * q;
      const pct = Math.round(q * 100);
      count.textContent = String(pct).padStart(3, '0'); bar.style.transform = `scaleX(${q})`;
      let label = STAGES[0][1]; for (const [at, l] of STAGES) if (q >= at) label = l;
      stageTx.textContent = label;
      document.body.classList.toggle('ld-done', pct >= 100);
      if (p >= 1 && !end) end = now;
      if (end && now - end >= LD_CFG.hold * 1000) {
        phase = 'intro'; introAt = now;
        document.body.classList.add('ld-gone'); clearInterval(coordTimer);
        /* the panel arrives as the site's title does: a third of the way into the flight */
        setTimeout(() => { document.body.classList.remove('loading'); document.body.classList.add('entering'); setTimeout(() => document.body.classList.remove('entering'), 2200); }, LD_CFG.intro * 300);
      }
      return true;
    }
    const f0 = clamp((now - introAt) / 1000 / LD_CFG.intro, 0, 1), f = f0 < .5 ? 4 * f0 ** 3 : 1 - (-2 * f0 + 2) ** 3 / 2;
    /* the flight: angle and distance round the target, as the site eases its camera */
    const sp = (a, b) => new THREE.Spherical().setFromVector3(a.p.clone().sub(a.t)), A = sp(from), B = sp(to);
    const t = from.t.clone().lerp(to.t, f), sph = new THREE.Spherical(lerp(A.radius, B.radius, f), lerp(A.phi, B.phi, f), lerp(A.theta, B.theta, f));
    persp.position.copy(t).add(new THREE.Vector3().setFromSpherical(sph)); controls.target.copy(t); persp.lookAt(t);
    if (f0 >= 1) { U.uFillOn.value = 0; heroView(); document.querySelector('.ld')?.remove(); done(); return false; }
    return true;
  };
}

/* ── go ─────────────────────────────────────────────────────────────────── */
if (S.perf.low && T.n !== DETAIL[0][0]) { T.resize(DETAIL[0][0]); S.detail = T.n; buildGeometry(); pushGeometry(); }
if (store.get('summit.panel', true) === false) document.body.classList.add('panel-hidden');
buildPanel(); bindPanel(); buildTools(); buildTimeline();
renderCheckpoints(); renderLibrary(); renderSiteUse();
setTool('nav'); applyRender(); applyView(); resize();
S.anim.camera = 'static'; heroView();
let intro = null;
if (!document.documentElement.classList.contains('ld-skip')) { intro = loader(() => { intro = null; markDirty(); }); }
else document.body.classList.remove('loading');
requestAnimationFrame(frame);
window.summitStudio = window.mountainsLab = { S, T, U, toPreset, fromPreset, controls, renderer, draw, pushGeometry, get cam() { return cam; } };   // for the console
