import { PIECES } from './pieces'
import { THEMES } from './themes'

export type Placed = [type: string, x: number, z: number, rot: number]
export interface Park { name: string; theme: string; spawn: [x: number, z: number, rot: number]; pieces: Placed[] }

const store = 'shoebox-skatepark:'
const NAME = 24

export function emptyPark(theme = 'trainer', name = 'My park'): Park {
  const [w, d] = THEMES[theme].size
  return { name, theme, spawn: [Math.floor(w / 2), Math.floor(d / 2), 1], pieces: [] }
}

/** Parks arrive from share links and old saves, so rebuild every field and drop anything that does not fit the box. */
export function readPark(data: unknown): Park | null {
  const raw = data as Partial<Park> | null
  if (typeof raw !== 'object' || raw === null || typeof raw.theme !== 'string' || !Object.hasOwn(THEMES, raw.theme)) return null
  const [w, d] = THEMES[raw.theme].size
  const fits = (x: unknown, z: unknown, rot: unknown) =>
    [x, z, rot].every(Number.isInteger) && (x as number) >= 0 && (x as number) < w && (z as number) >= 0 && (z as number) < d && (rot as number) >= 0 && (rot as number) < 4
  const park = emptyPark(raw.theme, (typeof raw.name === 'string' && raw.name.trim().slice(0, NAME)) || undefined)
  if (Array.isArray(raw.spawn) && fits(raw.spawn[0], raw.spawn[1], raw.spawn[2])) park.spawn = [raw.spawn[0], raw.spawn[1], raw.spawn[2]]
  const taken = new Set<string>()
  for (const p of Array.isArray(raw.pieces) ? raw.pieces : []) {
    if (!Array.isArray(p) || typeof p[0] !== 'string' || !Object.hasOwn(PIECES, p[0]) || !fits(p[1], p[2], p[3]) || taken.has(p[1] + ',' + p[2])) continue
    taken.add(p[1] + ',' + p[2])
    park.pieces.push([p[0], p[1], p[2], p[3]])
  }
  return park
}

export function encodePark(park: Park) {
  const bytes = new TextEncoder().encode(JSON.stringify(park))
  return btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}
export function decodePark(text: string): Park | null {
  try {
    const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
    return readPark(JSON.parse(new TextDecoder().decode(bytes)))
  } catch { return null }
}
export const shareUrl = (park: Park) => location.href.split('#')[0] + '#park=' + encodePark(park)

/** Storage can be blocked or full: the game carries on without saving. */
export function load<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(store + key) ?? 'null') ?? fallback } catch { return fallback }
}
export function save(key: string, value: unknown) {
  try { localStorage.setItem(store + key, JSON.stringify(value)); return true } catch { return false }
}

export function savedParks(): Park[] {
  const list = load<unknown>('parks', [])
  return Array.isArray(list) ? list.map(readPark).filter(p => p !== null) : []
}
export const saveParks = (parks: Park[]) => save('parks', parks)

// Built-in boxes ---------------------------------------------------------------------------------------------------------

/** `count` copies of a piece in a row, stepping one tile along x or z. */
const row = (type: string, x: number, z: number, rot: number, count: number, along: 'x' | 'z'): Placed[] =>
  Array.from({ length: count }, (_, i) => [type, along === 'x' ? x + i : x, along === 'z' ? z + i : z, rot])

export const PARKS: Record<string, Park> = {
  trainer: {
    name: 'Trainer box', theme: 'trainer', spawn: [2, 3, 1],
    pieces: [
      ...row('half-pipe', 0, 1, 1, 4, 'z'), ...row('half-pipe', 9, 1, 3, 4, 'z'),
      ...row('ramp', 4, 2, 3, 2, 'z'), ...row('ramp', 5, 2, 1, 2, 'z'),
      ['obstacle-end', 2, 0, 3], ...row('obstacle-middle', 3, 0, 1, 4, 'x'), ['obstacle-end', 7, 0, 1],
      ['rail-low-end', 3, 5, 3], ...row('rail-low', 4, 5, 1, 2, 'x'), ['rail-low-end', 6, 5, 1],
      ['benches', 0, 0, 1], ['benches', 9, 5, 3], ['structure-wood-platform', 0, 5, 1], ['fence', 9, 0, 1],
    ],
  },
  boot: {
    name: 'Boot box', theme: 'boot', spawn: [2, 6, 1],
    pieces: [
      ['bowl-corner-inner', 0, 0, 0], ['bowl-corner-inner', 0, 7, 1], ['bowl-corner-inner', 13, 7, 2], ['bowl-corner-inner', 13, 0, 3],
      ...row('bowl-side', 1, 0, 0, 12, 'x'), ...row('bowl-side', 1, 7, 2, 12, 'x'),
      ...row('bowl-side', 0, 1, 1, 6, 'z'), ...row('bowl-side', 13, 1, 3, 6, 'z'),
      // a low volcano, and a spine with rounded ends
      ['bowl-corner-outer-low', 4, 4, 0], ['bowl-corner-outer-low', 4, 3, 1], ['bowl-corner-outer-low', 3, 3, 2], ['bowl-corner-outer-low', 3, 4, 3],
      ...row('bowl-side-low', 8, 3, 3, 2, 'z'), ...row('bowl-side-low', 9, 3, 1, 2, 'z'),
      ['bowl-corner-outer-low', 8, 2, 2], ['bowl-corner-outer-low', 9, 2, 1], ['bowl-corner-outer-low', 8, 5, 3], ['bowl-corner-outer-low', 9, 5, 0],
    ],
  },
  gift: {
    name: 'Gift box', theme: 'gift', spawn: [2, 1, 1],
    pieces: [
      ...row('half-pipe-low', 0, 1, 1, 5, 'z'), ...row('half-pipe', 11, 1, 3, 5, 'z'),
      ...row('ramp', 3, 2, 3, 3, 'z'), ['steps', 4, 2, 1], ['steps-rail', 4, 3, 1], ['steps', 4, 4, 1],
      ['rail-low-end', 2, 6, 3], ['rail-slope', 3, 6, 3], ...row('rail-high', 4, 6, 1, 2, 'x'), ['rail-slope', 6, 6, 1], ['rail-low', 7, 6, 1], ['rail-low-end', 8, 6, 1],
      ...row('obstacle-box-grind', 7, 2, 1, 2, 'x'), ['obstacle-box', 8, 4, 0],
      ['obstacle-end', 2, 0, 3], ['obstacle-middle', 3, 0, 1], ...row('obstacle-middle-rail', 4, 0, 1, 2, 'x'), ['obstacle-middle', 6, 0, 1], ['obstacle-end', 7, 0, 1],
      ['benches', 0, 0, 1], ['benches', 0, 6, 1], ['vehicle', 10, 0, 0], ['fence', 11, 6, 0],
    ],
  },
}
