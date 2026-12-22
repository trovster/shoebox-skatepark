import { Matrix4, Vector3 } from 'three'
import type { Park } from '../park'
import { PIECES } from '../pieces'
import { THEMES } from '../themes'

/** Triangles of each piece type in tile-local space, nine numbers per triangle. */
export type Shapes = Map<string, ArrayLike<number>>
export interface Hit { y: number; n: Vector3 }
/** One straight run of a grind line. `next` and `prev` lead onto the run that carries on from each end, so rails join across tiles. */
/** `solid` ones stand free, on posts: you bump into them. The rest are edges of something already solid. */
export interface Rail { a: Vector3; dir: Vector3; len: number; solid: boolean; next?: Join; prev?: Join }
interface Join { rail: Rail; fromStart: boolean }
interface Tri { a: Vector3; b: Vector3; c: Vector3; n: Vector3 }

const UP = new Vector3(0, 1, 0)
const CELL = 0.25

/** Tile to world: the piece sits in the middle of its cell, turned in quarter turns. */
export function pieceMatrix([, x, z, rot]: readonly [string, number, number, number]) {
  return new Matrix4().makeRotationY(rot * Math.PI / 2).setPosition(x + 0.5, 0, z + 0.5)
}

/** What the wheels touch: a straight-down lookup over every placed piece, bucketed so each query tests a few triangles. */
export class Ground {
  readonly width: number
  readonly depth: number
  readonly rails: Rail[] = []
  private cells = new Map<number, Tri[]>()

  constructor(park: Park, shapes: Shapes) {
    [this.width, this.depth] = THEMES[park.theme].size
    for (const placed of park.pieces) {
      const piece = PIECES[placed[0]], m = pieceMatrix(placed)
      const shape = piece.collider === null ? undefined : shapes.get(piece.collider ?? placed[0])
      for (let i = 0; shape && i < shape.length; i += 9) {
        const [a, b, c] = [0, 3, 6].map(o => new Vector3(shape[i + o], shape[i + o + 1], shape[i + o + 2]).applyMatrix4(m))
        const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
        if (n.y > 0.02) this.add({ a, b, c, n })
      }
      for (const line of piece.lines ?? []) {
        const pts = line.map(p => new Vector3(...p).applyMatrix4(m))
        for (let i = 1; i < pts.length; i++) {
          const dir = pts[i].clone().sub(pts[i - 1]), len = dir.length()
          this.rails.push({ a: pts[i - 1], dir: dir.divideScalar(len), len, solid: piece.collider !== undefined })
        }
      }
    }
    for (const r of this.rails) { r.next = this.join(r, 1); r.prev = this.join(r, -1) }
  }

  private add(t: Tri) {
    const cell = (v: number) => Math.floor(v / CELL)
    for (let i = cell(Math.min(t.a.x, t.b.x, t.c.x)); i <= cell(Math.max(t.a.x, t.b.x, t.c.x)); i++)
      for (let j = cell(Math.min(t.a.z, t.b.z, t.c.z)); j <= cell(Math.max(t.a.z, t.b.z, t.c.z)); j++) {
        const key = i * 1000 + j, list = this.cells.get(key)
        if (list) list.push(t); else this.cells.set(key, [t])
      }
  }

  private join(from: Rail, sign: 1 | -1): Join | undefined {
    const end = sign > 0 ? from.a.clone().addScaledVector(from.dir, from.len) : from.a
    let best: Join | undefined, bestDot = 0.7
    for (const rail of this.rails) {
      if (rail === from) continue
      for (const fromStart of [true, false]) {
        const at = fromStart ? rail.a : rail.a.clone().addScaledVector(rail.dir, rail.len)
        const dot = from.dir.dot(rail.dir) * sign * (fromStart ? 1 : -1)
        if (at.distanceTo(end) < 0.08 && dot > bestDot) { bestDot = dot; best = { rail, fromStart } }
      }
    }
    return best
  }

  /** The highest surface at (x, z) that is no higher than `max`; the box floor if there is none. */
  at(x: number, z: number, max = Infinity): Hit {
    let y = 0, n = UP
    for (const { a, b, c, n: normal } of this.cells.get(Math.floor(x / CELL) * 1000 + Math.floor(z / CELL)) ?? []) {
      const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z)
      const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / d
      const v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / d
      if (u < -1e-5 || v < -1e-5 || u + v > 1 + 1e-5) continue
      const h = u * a.y + v * b.y + (1 - u - v) * c.y
      if (h > y && h <= max) { y = h; n = normal }
    }
    return { y, n }
  }

  /** What the board rests on at (x, z): as `at`, but a gap too thin for the rider is bridged, level with its lower side. */
  under(x: number, z: number): Hit {
    const here = this.at(x, z), wide = 0.44
    const side = (sx: number, sz: number) => sx < 0 || sx > this.width || sz < 0 || sz > this.depth ? Infinity : this.at(sx, sz).y
    let y = 0
    for (let k = 0; k < wide; k += wide / 8) y = Math.max(y, Math.min(side(x - k, z), side(x - k + wide, z)), Math.min(side(x, z - k), side(x, z - k + wide)))
    return y - here.y > 0.01 ? { y, n: UP } : here
  }

  /** The free-standing rail at (x, z), as wide as its tube and posts: how high it is there, how far off its middle, and which way is off it. */
  railAt(x: number, z: number) {
    let best: { y: number; d: number; outX: number; outZ: number } | undefined
    for (const { a, dir, len, solid } of this.rails) {
      if (!solid) continue
      const flat = dir.x ** 2 + dir.z ** 2, s = Math.min(len, Math.max(0, ((x - a.x) * dir.x + (z - a.z) * dir.z) / flat))
      const dx = x - a.x - dir.x * s, dz = z - a.z - dir.z * s, d = Math.hypot(dx, dz)
      if (d < 0.1 && (!best || d < best.d)) best = { y: a.y + dir.y * s, d, outX: d > 1e-4 ? dx / d : dir.z, outZ: d > 1e-4 ? dz / d : -dir.x }
    }
    return best
  }

  /** The top of whatever is at (x, z), rails included. */
  top(x: number, z: number) { return Math.max(this.at(x, z).y, this.railAt(x, z)?.y ?? 0) }

  /** The closest point on any grind line within reach of `p`. */
  nearestRail(p: Vector3, reach: number, height: number) {
    let best: { rail: Rail; s: number; d: number } | undefined
    for (const rail of this.rails) {
      const s = Math.min(rail.len, Math.max(0, (p.x - rail.a.x) * rail.dir.x + (p.y - rail.a.y) * rail.dir.y + (p.z - rail.a.z) * rail.dir.z))
      const dx = p.x - rail.a.x - rail.dir.x * s, dy = p.y - rail.a.y - rail.dir.y * s, dz = p.z - rail.a.z - rail.dir.z * s
      const d = Math.hypot(dx, dz)
      if (d <= reach && Math.abs(dy) <= height && (!best || d + Math.abs(dy) < best.d)) best = { rail, s, d: d + Math.abs(dy) }
    }
    return best
  }
}
