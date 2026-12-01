# Summit Studio — context for Claude

Read this first. It is the handoff from earlier sessions: what the app is, how it is built,
what has been done, and what is still open. Keep the **Status** and **Open items** sections
up to date at the end of each session, and commit this file with the work.

## What it is
Summit Studio is **Mountains Lab**, a browser-based terrain editor and animation studio for
contour-drawn mountains. You build a mountain from a landform preset, sculpt it with brushes,
choose how it is drawn (contours, textured, effects), keyframe camera moves, and export
stills, video, presets or 3D models.

- Repo: https://github.com/sahil639/Summit-Studio (branch `main`, commits go straight to main)
- Owner: Sahil (Tibba Design)
- Hosting target: Vercel (static Vite build)

## Stack and commands
- Vite 5, plain ES modules, no framework. `three` **pinned to 0.165.0** from npm (no CDN/import map).
- Font: **IBM Plex Sans** (300/400/500/600) via `@fontsource/ibm-plex-sans`, imported in `src/main.js`.
  It is the only font. Canvas text also uses it (`"IBM Plex Sans", system-ui, sans-serif`).
- Node 18+.

```
npm install
npm run dev       # http://localhost:5173
npm run build     # → dist/
npm run preview
```

Vercel: `vercel.json` sets framework vite, `npm run build`, output `dist`, immutable cache on
`/assets/*`. No environment variables. Deploy by importing the repo on Vercel or `npx vercel --prod`.

## Files
- `index.html` — page shell. The script looks up these ids, keep them: `lab`, `panel`, `tools`,
  `corner`, `timeline`, `hud`, `present-bar`, `busy`, `busy-t`, `busy-bar`, `busy-x`, `toast`,
  `show-panel`, `keys-sheet`, `keys-body`, `tip`, and the loader's `ld-count`, `ld-bar`,
  `ld-stage`, `ld-coords`. `body.loading` is set in the HTML and cleared by the loader.
- `public/` — favicon set copied from the Tibba site (`v5.2/assets/brand`).
- `src/icons.js` — filled icons, Phosphor Fill (`@phosphor-icons/core`, pinned 2.1.1; Hugeicons filled is Pro-only, user chose a free filled set 2026-12-01): `icon(name)` → inline SVG.
- `src/main.js` — entry: loads the font, then the lab.
- `src/mountains-lab.js` — everything else (~1600 lines), split by `/* ── section ── */` banners:
  state `S` → land → renderer/scene → the drawing (uniforms `U`, `vert`/`frag` shaders,
  point-cloud material, overlay) → light → render settings (`applyRender`, `applyFx`) →
  sizing → history → sculpting → erosion → camera moves → time → reactive → loop (`frame`,
  `draw`) → export (PNG/video) → **3D export** → presets → depth maps/textures → panel
  (`buildPanel`, builders `range/seg/tog/btn/sec/grp`, `ON` handlers, `ACT` actions) →
  tools bar → timeline → hud/fullscreen/keys → go.
- `src/mountains-lab-terrain.js` — heightfield mesh (`createTerrain`).
- `src/landform.js` — landform generator and preset library.
- `src/mountains-lab.css` — all styles.
- `MOUNTAINS-LAB-README.md` — the original README from the asset zip.
- Origin: built from `mountains-lab.zip` (from `~/Downloads/tibba aniamiton/tools/out/`); the
  GitHub repo was empty, so that zip became the base.

## Conventions (match these when editing)
- All app state lives in `S`; a control writes one path in `S` and calls an `ON[...]` handler
  (usually `applyRender()`). Add panel controls with the builders, e.g.
  `range('fx.points.size', 'Dot size', .5, 8, .1, fmt, 'fx')`.
- New state that should survive presets must be added to `toPreset()` / `fromPreset()`
  (`fx` already is; `exp` is not, on purpose).
- All on-screen rendering goes through `draw()` (scene + optional print-border overlay),
  so exports include everything — never call `renderer.render(scene, cam)` directly.
- Style: dense, terse code with short lowercase banner comments in the same voice as the
  existing file; no framework, no TypeScript.
- Shaders are GLSL strings; three 0.165 compiles them as GLSL ES 3 (WebGL2).
- Design (since 2026-12-01): the chrome follows **Moxx Lab** (`~/Downloads/Moxx-lab/ui.css`,
  live at sahil639.github.io/Moxx-lab/line-relief.html): dark tokens `--u-*`, sliders as flat
  bars with label + value inside and a tick ruler, rounded 8px tiles, sliding switches, `.on` =
  accent border. Icons are all filled (Phosphor Fill). The hero's crimson `#c9124b` (`--brand`) is the
  only colour: summit rings and the loader. Every panel section has a one-line description
  (`sec(id, icon, title, desc, body, open)`); notes are `note(text, 'info'|'perf'|'warn')`;
  any control takes a `tip` (hover tooltip). Builders: `range`, `seg`, `tog`, `colour`, `btn`.
- Panel changes go through history: sliders/colours commit one step on `change`, tiles and
  switches call `remember()` first. `remember()`/`capture()` store the whole state (S minus
  brush/perf, land params, sculpt snapshot shared while unchanged).

## Status (as of 2026-12-01)
All pushed. The 2026-12-01 session (control panel, defaults, loader, UX) is `9907f65` — see the
list below; earlier items are pushed.

**2026-12-01 — control panel, defaults, loader, UX** (`9907f65`):
1. **Branding** — "Summit Studio" everywhere (title, panel head, toasts), Tibba favicon set.
2. **Default = the Tibba hero mountain**, matched to `v5.2/site-hero.html` + `range-scene.js`
   (verified side by side: same summit (9, 3) at 63.885 m, same screen position):
   - land in the range scene's own coordinates: Tibba massif at (5, −1), extent 440, Fine 441²,
     ground base 13, relief 16, lowland 26 / lowflat .52, the hero's country via
     `makeCountry(2468294527)` (ported into `landform.js`; 12 landforms). Landforms sample
     noise in world space — moving one changes its shape, hence `T.origin`.
   - drawing: 30 lines to the summit (`render.byCount/levels`), peak ramp ×1.7 mixed 52% to
     `#9fb0e8`, opacity .7, low ground .72, width 1.05 (× `LINE_CAL` .78: per-pixel strokes
     read heavier than the site's ribbons), index ×2 every 5, taper (steep × central), top
     3 rings crimson, 3 dotted low rings, country 50% (`offPeak`), depth fade .52 at
     `setDepth(.22)`, black body, no fog; `render.smooth` 1 m blurs the field the lines are
     traced on (the site smooths its polylines).
   - camera: FOV 50, at (17.6, 108, 144.1) looking at (2, 22, −4) — read off the live hero
     (`HERO_CAM`; `0` key / Camera → Hero view).
   - Not reproduced: the crimson route lines that climb the peak, the pointer parallax.
3. **Loader** — the site's, ported (`loader()` in `mountains-lab.js`, markup in index.html,
   CSS `.ld*`): plan view (`PLAN_CAM`) filling valley → summit (`uFill*` uniforms), count
   follows the font/page load, min 1.2 s (`LD_CFG.min`; the site's is 0.4 s), then a 1.2 s
   flight to the hero view; at 30% of it the panel rises in section by section
   (`body.entering`, `rise` keyframes). `?noloader` skips it.
4. **Panel** — Moxx look; sections: Looks, Terrain, World (new), Sculpt, Contours (Spacing,
   Weight, Colour, Summit and country, Surface), Camera, Light & air, Effects, Animate,
   Reactive, Performance (new), Checkpoints, Export. Head: undo, redo, reset, PNG, shortcuts,
   hide. Hide/show with H or the "Controls" button (remembered: `summit.panel`).
5. **Usability** — 9 looks (`LOOKS`, keys 1–9), Reset everything (⇧R), unified undo/redo
   (⌘Z, ⇧⌘Z, ⌘Y), SVG export (⇧V: marching squares on the smoothed field, hidden-line test
   against a float depth render, RDP-simplified), shortcuts sheet (?), tooltips (`data-tip`).
6. **Low quality** (Q / corner button / Performance): Draft 217², pixel ratio ×.7, 30 fps cap,
   no redraw while still (`dirty`/`markDirty()`); `summit.perf` in localStorage. Exports use
   full density. Also: the surface material's noise is skipped when no texture shows
   (Contour-mode frame cost about halved).
7. Fixed: `pushGeometry` read a stale heightfield after a detail change (`shown`).

## Status (as of 2026-11-21)
Done and pushed:
1. **Setup** — Vite project, IBM Plex Sans everywhere, Vercel config, README. (`175b876`)
2. **Docked layout** (`54a3858`)
   - Panel docked full-height to the left edge; sculpt tools docked top-centre (centred over the
     area right of the panel); top-right corner holds **Timeline** toggle and **Fullscreen**
     (renamed from Present; also enters browser fullscreen, Esc exits both).
   - Timeline hidden by default; button or **T** toggles it; docks to the bottom.
   - Render section: collapsible **Line** (open) and **Material** (closed) groups (`grp()`).
3. **Effects section** (`54a3858`), three effects, each with its own toggle:
   - **Point cloud** — `THREE.Points` sharing the terrain vertices (`ptsMat`); dot spacing, size,
     slope streaks (ellipse stretched along the projected normal), jitter, low/mid/high colours,
     option to keep the surface.
   - **Painterly posterize** — in the terrain fragment shader; bands, saturation, stroke size and
     strength (downhill-oriented noise), colour map Vivid/Dusk/Earth, edge break-up (`discard`).
   - **Shaded relief** — in the terrain shader; hillshade, light angle, haze, contour-line
     strength, paper background, spotlight region (centre/size, wobbly edge) with outside fade,
     print border + title drawn by a 2D canvas overlay (`drawOverlay`, `ovScene`).
4. **3D export** (`277a444`), Export → 3D model:
   - GLB with baked textures (UV-space bake with the same shader, `uBake` 1 = unlit colour,
     2 = detail normal map; 1K/2K/4K; contour lines optional), glTF / OBJ geometry only,
     STL (closed solid by default), 16-bit heightmap PNG (hand-written encoder), colour texture.
   - Exporters are dynamically imported. Meshes are in metres with exaggeration + land transform.
   - Fixed: terrain geometry never had its `uv` attribute set.

Verified in the in-app browser: layout, toggles, all three effects render without shader errors,
all six 3D exports download and the GLB/heightmap read back correctly.

## Open items / next steps
- **Logo / branding** — done 2026-12-01 with the Tibba favicon as the mark; swap
  `public/favicon.svg` and `.ml-brand .mark` if a dedicated Summit Studio logo arrives.
- **Hero parity, not done**: the crimson route lines climbing the peak; pointer parallax.
- **Unverified (2026-12-01)**: the loader → panel entrance was only watched in a hidden
  (throttled) browser pane — check its pacing in a real window. Mobile layout of the new panel.
- **Rendering upgrades** (proposed, user chose export first; not started), in priority order:
  heightfield self-shadowing in the terrain shader; HDRI/`Sky` image-based lighting;
  post stack (GTAO, AgX/ACES tone mapping, bloom, DOF, SMAA); atmospheric scattering.
  Longer-term: a "Final render" for stills via `three-gpu-pathtracer`, using baked textures
  on a `MeshPhysicalMaterial` (the path tracer can't read the custom shader).
- **Unverified**:
  - GLB normal-map green channel direction in Blender (if detail bumps look inverted, flip green
    in the `uBake == 2` branch of `frag`).
  - PNG/video export with effects on (wired through `draw()`, not run).
  - Exports not yet opened in Blender/engines.
- **Known quirks**:
  - Print border spans the whole canvas, so on screen its left edge sits under the panel
    (exports are framed correctly).
  - Main JS bundle ~570 kB (mostly three); `chunkSizeWarningLimit` raised to 1000.
  - FBX export not offered (no open exporter); GLB is the recommended interchange format.
