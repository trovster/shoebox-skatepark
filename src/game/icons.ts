import {
  ArrowDown01Icon, ArrowLeft01Icon, ArrowRight01Icon, ArrowUp01Icon, Cancel01Icon, Delete02Icon, Edit02Icon, PauseIcon, PlayIcon,
  PlusSignIcon, RefreshIcon, RotateClockwiseIcon, Share08Icon, UndoIcon, VolumeHighIcon, VolumeMute02Icon, Location01Icon,
} from '@hugeicons/core-free-icons'

type Icon = readonly (readonly [string, { readonly [key: string]: string | number }])[]

/** Hugeicons are `[tag, attributes][]` trees: render one to an inline SVG string that inherits `currentColor` and the font size. */
const svg = (icon: Icon) =>
  `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" aria-hidden="true" focusable="false">${icon
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => `${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${v}"`).join(' ')}/>`)
    .join('')}</svg>`

export const icons = {
  up: svg(ArrowUp01Icon), down: svg(ArrowDown01Icon), left: svg(ArrowLeft01Icon), right: svg(ArrowRight01Icon), close: svg(Cancel01Icon),
  erase: svg(Delete02Icon), edit: svg(Edit02Icon), pause: svg(PauseIcon), play: svg(PlayIcon), plus: svg(PlusSignIcon), restart: svg(RefreshIcon),
  rotate: svg(RotateClockwiseIcon), share: svg(Share08Icon), undo: svg(UndoIcon), sound: svg(VolumeHighIcon), muted: svg(VolumeMute02Icon), spawn: svg(Location01Icon),
}
export const stars = (done: number, total: number) =>
  `<span class="stars" role="img" aria-label="${done} of ${total} goals done">${Array.from({ length: total }, (_, i) => `<i class="${i < done ? 'full' : ''}"></i>`).join('')}</span>`
