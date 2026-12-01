/* ══════════════════════════════════════════════════════════════════════════
   Summit Studio — icons
   ─────────────────────────────────────────────────────────────────────────
   Hugeicons (free set, @hugeicons/core-free-icons, pinned). An icon there is
   a list of [tag, attributes]; icon() writes it out as an inline SVG that
   takes the colour of the text round it. Only the ones named here end up in
   the bundle.
   ═════════════════════════════════════════════════════════════════════════ */
import {
  MountainIcon, Layers01Icon, PaintBrush01Icon, Sun03Icon, SparklesIcon, Video01Icon, Download04Icon,
  Undo02Icon, Redo02Icon, RefreshIcon, SidebarLeftIcon, KeyboardIcon, Camera01Icon, Image01Icon,
  DashboardSpeed01Icon, BookmarkAdd01Icon, Timer02Icon, AudioWave01Icon, PlayIcon, PauseIcon,
  Maximize01Icon, Cancel01Icon, InformationCircleIcon, Alert02Icon, ArrowDown01Icon, ColorsIcon,
  Globe02Icon, Move01Icon, ArrowUp02Icon, ArrowDown02Icon, WaveIcon, Tornado02Icon, ShapesIcon,
  Triangle01Icon, MountainSnowIcon, CenterFocusIcon, Square01Icon, SquareUnlock02Icon, EraserIcon,
  FlipHorizontalIcon, Agreement01Icon, Idea01Icon, CursorMagicSelection04Icon, CubeIcon,
} from '@hugeicons/core-free-icons';

const SET = {
  mountain: MountainIcon, layers: Layers01Icon, brush: PaintBrush01Icon, sun: Sun03Icon, sparkles: SparklesIcon,
  video: Video01Icon, download: Download04Icon, undo: Undo02Icon, redo: Redo02Icon, reset: RefreshIcon,
  sidebar: SidebarLeftIcon, keyboard: KeyboardIcon, camera: Camera01Icon, image: Image01Icon, speed: DashboardSpeed01Icon,
  bookmark: BookmarkAdd01Icon, timeline: Timer02Icon, wave: AudioWave01Icon, play: PlayIcon, pause: PauseIcon,
  fullscreen: Maximize01Icon, close: Cancel01Icon, info: InformationCircleIcon, alert: Alert02Icon, chevron: ArrowDown01Icon,
  colors: ColorsIcon, globe: Globe02Icon, move: Move01Icon, raise: ArrowUp02Icon, lower: ArrowDown02Icon, smooth: WaveIcon,
  noise: Tornado02Icon, crease: Triangle01Icon, ridge: MountainSnowIcon, flatten: Square01Icon, valley: ShapesIcon,
  mask: SquareUnlock02Icon, unmask: EraserIcon, mirror: FlipHorizontalIcon, focus: CenterFocusIcon, looks: Agreement01Icon,
  tip: Idea01Icon, magic: CursorMagicSelection04Icon, cube: CubeIcon,
};
const attr = o => Object.entries(o).filter(([k]) => k !== 'key')
  .map(([k, v]) => `${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${v}"`).join(' ');
/** an inline SVG for a named icon; `cls` goes on the <svg> */
export function icon(name, cls = 'ic') {
  const d = SET[name]; if (!d) return '';
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${d.map(([t, a]) => `<${t} ${attr(a)}/>`).join('')}</svg>`;
}
