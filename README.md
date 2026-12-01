# Summit Studio

A terrain editor and animation studio for contour-drawn mountains (Three.js 0.165, Vite).
It opens on the Tibba Design Studio home page's mountain — the same landform, the same ring
of hills (seed 2468294527), the same camera and the same drawing — after the site's loader.

## Using it
- **Looks** (top of the panel, or keys 1–9): ready-made drawings — Tibba hero (the default),
  Survey, Blueprint, Ink on paper, Night glow, Hybrid rock, Painterly, Shaded relief, Point cloud.
- **Reset** (⇧R) goes back to the hero exactly; **undo / redo** (⌘Z / ⇧⌘Z) cover every change —
  brush strokes, panel changes, looks and resets.
- **Export**: PNG (⇧S), **SVG** (⇧V — the contours as vector paths, hidden lines removed),
  video, 3D models and presets.
- **H** hides the controls, **?** lists every shortcut, hovering a label with ⓘ explains it.
- **Low quality** (Q, or Performance): Draft detail, fewer pixels, 30 fps and no redraw while
  still, for slower machines. Remembered in the browser, never part of a preset.
- `?noloader` opens straight on the editor (as does a reduced-motion setting).

## Develop
    npm install
    npm run dev      # http://localhost:5173
    npm run build    # outputs dist/
    npm run preview

## Structure
- `index.html` – page shell (element ids the script looks up must stay).
- `src/main.js` – entry; loads IBM Plex Sans, then the lab.
- `src/mountains-lab.js` – the studio: state, drawing, panel, loader, exports.
- `src/mountains-lab-terrain.js` – the heightfield; `src/landform.js` – landforms, the hero's country.
- `src/icons.js` – the filled icons used in the UI (Phosphor Fill, `@phosphor-icons/core`, pinned).
- `src/mountains-lab.css` – the chrome, styled after Moxx Lab's controls; the loader's styles.
- `public/` – the Tibba Design Studio favicon set.
- `three` is bundled from npm (pinned 0.165.0) – no CDN/import map.

## Font
IBM Plex Sans (300/400/500/600) is self-hosted via `@fontsource/ibm-plex-sans`, applied in the CSS `body` rule and the timeline `<canvas>` text — the loader included.

## 3D export (Export → 3D model)
- **GLB with textures** – the mesh plus a baked base-colour texture (1K/2K/4K, contour lines optional) and, in hybrid/textured mode, a baked normal map. Roughness comes from the Render settings. Painterly break-up exports as alpha-mask cut-outs.
- **glTF / OBJ** – geometry only (positions, normals, UVs).
- **STL** – geometry only; by default a closed solid with walls and a floor, ready for slicing.
- **Heightmap 16-bit** – greyscale PNG at the terrain resolution; the filename carries the height range in metres (black → white). North (−Z) is the top row, matching the colour texture export.
- **Colour texture** – the baked colour map on its own, same orientation as the heightmap.

Meshes are in metres with the current vertical exaggeration and land transform applied. FBX isn't offered (no open exporter); Blender, Unity, Unreal and Godot all import GLB.

## Deploy to Vercel
1. Push this folder to `github.com/sahil639/Summit-Studio`.
2. Import the repo on Vercel – `vercel.json` sets the Vite preset, `npm run build`, output `dist`.
3. No environment variables are required. Node 18+.
Or via CLI: `npx vercel --prod`.

Notes: presets/library are stored in browser localStorage (`tibba.mountains.*`); the
Low quality and panel settings under `summit.*`. Hashed assets get immutable cache headers.
