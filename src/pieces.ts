export type Category = 'ramps' | 'bowls' | 'rails' | 'boxes' | 'props'
type Point = [x: number, y: number, z: number]

export interface Piece {
  label: string
  category: Category
  /** Model whose triangles the rider hits: the piece itself unless set. Rails have none: you bump into the line itself, so you can never stand on a tube. */
  collider?: string | null
  /** Grind lines in tile-local coordinates (tile centre at 0,0). */
  lines?: Point[][]
}

const straight = (y: number, x = 0): Point[] => [[x, y, -0.5], [x, y, 0.5]]
const across = (y: number, z: number, half = 0.5): Point[] => [[-half, y, z], [half, y, z]]
/** A quarter circle round (cx, cz), from `from` degrees (0 = +x, 90 = +z). */
const arc = (cx: number, cz: number, r: number, y: number, from: number): Point[] =>
  Array.from({ length: 9 }, (_, i) => {
    const a = (from + i * 11.25) * Math.PI / 180
    return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]
  })
// The handrail on ramp-rail and steps-rail: level over the top, then down with the slope.
const handrail: Point[] = [[0, 0.55, -0.5], [0, 0.55, 0], [0, 0.53, 0.1], [0, 0.47, 0.2], [0, 0.27, 0.4], [0, 0.25, 0.5]]

export const PIECES: Record<string, Piece> = {
  'ramp': { label: 'Kicker', category: 'ramps' },
  'ramp-rail': { label: 'Kicker and rail', category: 'ramps', collider: 'ramp', lines: [handrail] },
  'half-pipe-low': { label: 'Low quarter pipe', category: 'ramps', lines: [across(0.4, -0.2)] },
  'half-pipe': { label: 'Quarter pipe', category: 'ramps', lines: [across(0.8, -0.3)] },
  'steps': { label: 'Steps', category: 'ramps' },
  'steps-rail': { label: 'Steps and rail', category: 'ramps', collider: 'steps', lines: [handrail] },

  'bowl-side-low': { label: 'Low bowl side', category: 'bowls', lines: [across(0.4, -0.2)] },
  'bowl-side': { label: 'Bowl side', category: 'bowls', lines: [across(0.8, -0.3)] },
  'bowl-corner-inner-low': { label: 'Low inner corner', category: 'bowls', lines: [arc(0.5, 0.5, 0.7, 0.4, 180)] },
  'bowl-corner-inner': { label: 'Inner corner', category: 'bowls', lines: [arc(0.5, 0.5, 0.8, 0.8, 180)] },
  'bowl-corner-outer-low': { label: 'Low outer corner', category: 'bowls', lines: [arc(-0.5, -0.5, 0.3, 0.4, 0)] },
  'bowl-corner-outer': { label: 'Outer corner', category: 'bowls', lines: [arc(-0.5, -0.5, 0.2, 0.8, 0)] },
  'bowl-platform': { label: 'Bowl platform', category: 'bowls' },

  'rail-low': { label: 'Low rail', category: 'rails', collider: null, lines: [straight(0.25)] },
  'rail-low-end': { label: 'Low rail end', category: 'rails', collider: null, lines: [[[0, 0.25, -0.5], [0, 0.25, 0.36]]] },
  'rail-high': { label: 'High rail', category: 'rails', collider: null, lines: [straight(0.45)] },
  'rail-curve': { label: 'Low curved rail', category: 'rails', collider: null, lines: [arc(0.5, 0.5, 0.5, 0.25, 180)] },
  'rail-high-curve': { label: 'High curved rail', category: 'rails', collider: null, lines: [arc(0.5, 0.5, 0.5, 0.45, 180)] },
  'rail-slope': { label: 'Sloped rail', category: 'rails', collider: null, lines: [[[0, 0.45, -0.5], [0, 0.25, 0.5]]] },
  'rail-slope-smooth': {
    label: 'Wave rail', category: 'rails', collider: null,
    lines: [[[0, 0.45, -0.5], [0, 0.45, -0.4], [0, 0.42, -0.2], [0, 0.35, 0], [0, 0.28, 0.2], [0, 0.25, 0.4], [0, 0.25, 0.5]]],
  },

  'obstacle-box': { label: 'Fun box', category: 'boxes' },
  'obstacle-box-grind': { label: 'Grind box', category: 'boxes', lines: [straight(0.213, -0.23), straight(0.213, 0.23)] },
  'obstacle-middle': { label: 'Ledge', category: 'boxes', lines: [straight(0.3, -0.21), straight(0.3, 0.21)] },
  'obstacle-middle-rail': {
    label: 'Ledge and rail', category: 'boxes', collider: 'obstacle-middle',
    lines: [straight(0.55), straight(0.3, -0.21), straight(0.3, 0.21)],
  },
  'obstacle-corner': { label: 'Ledge corner', category: 'boxes', lines: [arc(0.5, 0.5, 0.29, 0.3, 180), arc(0.5, 0.5, 0.71, 0.3, 180)] },
  'obstacle-end': { label: 'Ledge end', category: 'boxes', lines: [arc(0, -0.5, 0.21, 0.3, 0), arc(0, -0.5, 0.21, 0.3, 90)] },
  'structure-platform': { label: 'Scaffold shelf', category: 'boxes' },
  'structure-wood-platform': { label: 'Scaffold platform', category: 'boxes' },

  'structure-wood': { label: 'Scaffold', category: 'props' },
  'fence': { label: 'Fence', category: 'props', collider: null, lines: [across(0.35, 0, 0.36)] },
  'bench': { label: 'Bench', category: 'props' },
  'benches': { label: 'Bleachers', category: 'props' },
  'pallet': { label: 'Pallet', category: 'props' },
  'plank': { label: 'Plank', category: 'props', collider: null },
  'vehicle': { label: 'Car', category: 'props' },
}
