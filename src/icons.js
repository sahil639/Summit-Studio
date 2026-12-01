/* ══════════════════════════════════════════════════════════════════════════
   Summit Studio — icons
   ─────────────────────────────────────────────────────────────────────────
   Filled icons everywhere: Phosphor's Fill weight (@phosphor-icons/core,
   MIT, pinned). Hugeicons' filled styles are Pro-only, so the free filled
   set stands in. Each SVG is pulled in as text at build time (only the ones
   named here are bundled) and drawn in the colour of the text round it.
   ═════════════════════════════════════════════════════════════════════════ */
const RAW = import.meta.glob([
  '/node_modules/@phosphor-icons/core/assets/fill/{mountains,stack,paint-brush,sun,sparkle,film-strip,download-simple}-fill.svg',
  '/node_modules/@phosphor-icons/core/assets/fill/{arrow-counter-clockwise,arrow-clockwise,arrows-clockwise,sidebar-simple,keyboard,camera,image,gauge}-fill.svg',
  '/node_modules/@phosphor-icons/core/assets/fill/{bookmark-simple,timer,waveform,play,pause,corners-out,x-circle,info,warning,palette,globe-hemisphere-west}-fill.svg',
  '/node_modules/@phosphor-icons/core/assets/fill/{arrows-out-cardinal,arrow-fat-up,arrow-fat-down,wave-sine,tornado,triangle,chart-line-up,rectangle}-fill.svg',
  '/node_modules/@phosphor-icons/core/assets/fill/{arrow-fat-lines-down,selection-background,eraser,flip-horizontal,crosshair,swatches,lightbulb,magic-wand,cube}-fill.svg',
], { query: '?raw', import: 'default', eager: true });

const NAMES = {
  mountain: 'mountains', layers: 'stack', brush: 'paint-brush', sun: 'sun', sparkles: 'sparkle', video: 'film-strip',
  download: 'download-simple', undo: 'arrow-counter-clockwise', redo: 'arrow-clockwise', reset: 'arrows-clockwise',
  sidebar: 'sidebar-simple', keyboard: 'keyboard', camera: 'camera', image: 'image', speed: 'gauge', bookmark: 'bookmark-simple',
  timeline: 'timer', wave: 'waveform', play: 'play', pause: 'pause', fullscreen: 'corners-out', close: 'x-circle', info: 'info',
  alert: 'warning', colors: 'palette', globe: 'globe-hemisphere-west', move: 'arrows-out-cardinal', raise: 'arrow-fat-up',
  lower: 'arrow-fat-down', smooth: 'wave-sine', noise: 'tornado', crease: 'triangle', ridge: 'chart-line-up', flatten: 'rectangle',
  valley: 'arrow-fat-lines-down', mask: 'selection-background', unmask: 'eraser', mirror: 'flip-horizontal', focus: 'crosshair',
  looks: 'swatches', tip: 'lightbulb', magic: 'magic-wand', cube: 'cube',
};
const SET = {};
for (const [k, f] of Object.entries(NAMES)) {
  const src = RAW[`/node_modules/@phosphor-icons/core/assets/fill/${f}-fill.svg`];
  if (!src) { console.warn('icon missing:', f); continue; }
  SET[k] = src.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '');   // the shapes inside, without their <svg>
}
/** an inline, filled SVG for a named icon; `cls` goes on the <svg> */
export function icon(name, cls = 'ic') {
  const d = SET[name]; if (!d) return '';
  return `<svg class="${cls}" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">${d}</svg>`;
}
