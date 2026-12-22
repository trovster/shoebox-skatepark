export type Ride = 'skateboard' | 'scooter'
/** The direction held when a trick starts. */
export type Dir = 'none' | 'up' | 'down' | 'side'
export interface Flip { name: string; roll: number; yaw: number; time: number; points: number }
export interface Grab { name: string; points: number }
export interface Grind { name: string; points: number; /** How far the board sits across the rail, in degrees. */ yaw: number }

/** The mechanics are shared; the ride only changes the names and which way the model turns. Turns are whole rotations. */
export const FLIPS: Record<Ride, Record<Dir, Flip>> = {
  skateboard: {
    none: { name: 'Kickflip', roll: -1, yaw: 0, time: 0.42, points: 100 },
    side: { name: 'Heelflip', roll: 1, yaw: 0, time: 0.42, points: 120 },
    down: { name: 'Pop shove-it', roll: 0, yaw: 0.5, time: 0.34, points: 90 },
    up: { name: '360 flip', roll: -1, yaw: 1, time: 0.55, points: 250 },
  },
  scooter: {
    none: { name: 'Tailwhip', roll: 0, yaw: 1, time: 0.42, points: 100 },
    side: { name: 'Heelwhip', roll: 0, yaw: -1, time: 0.42, points: 120 },
    down: { name: 'Deck flip', roll: 1, yaw: 0, time: 0.4, points: 110 },
    up: { name: 'Double whip', roll: 0, yaw: 2, time: 0.62, points: 260 },
  },
}
export const GRABS: Record<Ride, Record<Dir, Grab>> = {
  skateboard: {
    none: { name: 'Indy', points: 60 }, side: { name: 'Melon', points: 70 },
    down: { name: 'Method', points: 90 }, up: { name: 'Nosegrab', points: 80 },
  },
  scooter: {
    none: { name: 'Toboggan', points: 60 }, side: { name: 'One-hander', points: 70 },
    down: { name: 'Tuck no-hander', points: 90 }, up: { name: 'Superman', points: 80 },
  },
}
export const GRINDS: Record<Ride, Record<Dir, Grind>> = {
  skateboard: {
    none: { name: '50-50', points: 50, yaw: 0 }, side: { name: 'Boardslide', points: 80, yaw: 90 },
    down: { name: '5-0', points: 70, yaw: 0 }, up: { name: 'Nosegrind', points: 70, yaw: 0 },
  },
  scooter: {
    none: { name: '50-50', points: 50, yaw: 0 }, side: { name: 'Boardslide', points: 80, yaw: 90 },
    down: { name: 'Feeble', points: 70, yaw: 18 }, up: { name: 'Smith', points: 70, yaw: -18 },
  },
}

export const LIMIT = { spin: 30, flip: 25, pitch: 55 }
/** Degrees away from the nearest multiple of `step`. */
export const offBy = (deg: number, step: number) => Math.abs(deg - Math.round(deg / step) * step)

/** What, if anything, makes this landing a bail. Landing backwards is fakie, so the body may point either way. All in degrees. */
export function judge(spin: number, flip: number, pitch: number): 'flip' | 'spin' | 'pitch' | null {
  if (offBy(flip, 360) > LIMIT.flip) return 'flip'
  if (offBy(spin, 180) > LIMIT.spin) return 'spin'
  if (pitch > LIMIT.pitch) return 'pitch'
  return null
}

export type RiderEvent =
  | { type: 'pop' | 'settle' | 'launch' }
  | { type: 'land'; impact: number; air: number; height: number }
  | { type: 'spin'; deg: number }
  | { type: 'flip'; flip: Flip }
  | { type: 'grab'; grab: Grab }
  | { type: 'grind'; grind: Grind }
  | { type: 'hold'; what: 'grab' | 'grind'; dt: number; distance: number }
  | { type: 'bump'; speed: number }
  | { type: 'bail'; why: 'flip' | 'spin' | 'pitch' | 'crash' }

export interface Stats { score: number; combo: number; spin: number; grind: number; height: number; names: Set<string> }

const SPIN = 100, HOLD = 12, STALE = 0.75

/** Turns rider events into a combo, and banks it when the rider is back on flat ground. */
export class Score {
  total = 0
  combo: { name: string; points: number }[] = []
  /** Only landed tricks count towards goals. */
  readonly stats: Stats = { score: 0, combo: 0, spin: 0, grind: 0, height: 0, names: new Set() }
  private uses = new Map<string, number>()
  private pending = { spin: 0, grind: 0, height: 0 }
  private slide = 0

  get points() { return this.combo.reduce((sum, t) => sum + t.points, 0) }
  get value() { return Math.round(this.points) * this.combo.length }

  private add(name: string, points: number) {
    const used = this.uses.get(name) ?? 0
    this.uses.set(name, used + 1)
    this.combo.push({ name, points: points * STALE ** used })
  }

  /** Returns what the HUD should announce: a banked combo or a lost one. */
  take(e: RiderEvent): { banked: number } | { lost: number } | undefined {
    if (e.type === 'flip') this.add(e.flip.name, e.flip.points)
    else if (e.type === 'grab') this.add(e.grab.name, e.grab.points)
    else if (e.type === 'grind') { this.add(e.grind.name, e.grind.points); this.slide = 0 }
    else if (e.type === 'hold') {
      if (this.combo.length) this.combo[this.combo.length - 1].points += HOLD * e.dt * 10
      if (e.what === 'grind') this.pending.grind = Math.max(this.pending.grind, this.slide += e.distance)
    } else if (e.type === 'spin') {
      this.add(String(e.deg), SPIN * e.deg / 180)
      this.pending.spin = Math.max(this.pending.spin, e.deg)
    } else if (e.type === 'land') {
      if (e.air > 0.45 && !this.combo.length) this.add('Ollie', 40)
      this.pending.height = Math.max(this.pending.height, e.height)
    } else if (e.type === 'bail') {
      const lost = this.value
      this.clear()
      return { lost }
    } else if (e.type === 'settle') {
      const banked = this.value, s = this.stats
      this.total += banked
      s.score = this.total; s.combo = Math.max(s.combo, banked)
      s.spin = Math.max(s.spin, this.pending.spin); s.grind = Math.max(s.grind, this.pending.grind); s.height = Math.max(s.height, this.pending.height)
      for (const t of this.combo) s.names.add(t.name)
      this.clear()
      if (banked) return { banked }
    }
  }
  private clear() { this.combo = []; this.pending = { spin: 0, grind: 0, height: 0 }; this.slide = 0 }
}
