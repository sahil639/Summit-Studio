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
  `corner`, `timeline`, `hud`, `present-bar`, `busy`, `busy-t`, `busy-bar`, `busy-x`, `toast`.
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
- Design: black UI, hairlines, spaced small capitals for labels, orange `#FF4B1F` for "on".
  The user asked for **no** typography/layout changes beyond what they request.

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
- **Logo / branding** — user wants a new Lab logo wherever the wordmark appears
  (`.ml-head h1` "Mountains **Lab**" in `buildPanel`, the `<title>`, plus a favicon).
  **Waiting on the logo file from the user** (SVG preferred, or PNG ≥512px; light variant if dark).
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
