import { Quaternion, Vector3 } from 'three'
import type { Ground, Hit, Rail } from '../world/Ground'
import { FLIPS, GRABS, GRINDS, judge } from './Tricks'
import type { Dir, Flip, Grab, Grind, Ride, RiderEvent } from './Tricks'

/** What the player is holding this step. */
export interface Pad { steer: number; push: boolean; brake: boolean; jump: boolean; flip: boolean; grab: boolean; grind: boolean }
export const IDLE: Pad = { steer: 0, push: false, brake: false, jump: false, flip: false, grab: false, grind: false }

// Tiles and seconds. Tuned by feel: these are the knobs.
export const TUNE = {
  gravity: 8, push: 5, topSpeed: 5.2, brake: 7, drag: 0.12, roll: 0.035, turn: 3.1, carve: 0.75, pump: 2.4,
  jump: 3.1, spin: 440, settleSpin: 150, launch: 1.1, ledge: 0.05, bounce: 0.35, crash: 4.4,
  /** How near the cardboard you can get. Pipes stand against it with their lip 0.18 in, so this must stay below that. */
  wall: 0.12,
}
/** Steeper than 70 degrees counts as vert. */
const VERT = Math.cos(70 * Math.PI / 180)
const UP = new Vector3(0, 1, 0)
const DEG = 180 / Math.PI

/** The rider as a point on wheels: rolling → air → grind → bail. */
export class Rider {
  state: 'roll' | 'air' | 'grind' | 'bail' = 'roll'
  readonly pos = new Vector3()
  /** Velocity in the air and while bailing; on wheels it is `dir * speed`. */
  readonly vel = new Vector3()
  /** Direction of travel along the surface, and the body's up. */
  readonly dir = new Vector3(0, 0, 1)
  readonly up = UP.clone()
  speed = 0
  fakie = false
  /** Degrees turned since take-off. */
  spin = 0
  flip?: { move: Flip; t: number }
  grab?: Grab
  grind?: { move: Grind; rail: Rail; s: number; sign: 1 | -1 }
  /** Seconds in the current state's crouch, air or bail. */
  crouch = 0
  air = 0
  down = 0
  /** Horizontal direction out of the pipe during a vert air. */
  vert?: Vector3
  ride: Ride = 'skateboard'
  events: RiderEvent[] = []
  readonly ground: Ground
  private safe = new Vector3()
  /** Heights of the take-off and the highest point of this air. */
  private takeoff = 0
  private top = 0
  private flat = 1
  private grindWait = 0
  private flipHeld = false

  constructor(ground: Ground, spawn: readonly [number, number, number], ride: Ride = 'skateboard') {
    this.ground = ground; this.ride = ride
    this.pos.set(spawn[0] + 0.5, 0, spawn[1] + 0.5)
    this.pos.y = ground.under(this.pos.x, this.pos.z).y
    this.safe.copy(this.pos)
    this.dir.set(Math.sin(spawn[2] * Math.PI / 2), 0, Math.cos(spawn[2] * Math.PI / 2))
  }

  step(dt: number, pad: Pad) {
    const released = !pad.jump && this.crouch > 0, strength = 0.6 + 0.4 * Math.min(1, this.crouch / 0.3)
    this.crouch = pad.jump && this.state !== 'bail' ? this.crouch + dt : 0
    const pop = released && this.state !== 'bail' ? strength * TUNE.jump : 0
    if (this.state === 'roll') this.roll(dt, pad, pop)
    else if (this.state === 'air') this.fly(dt, pad)
    else if (this.state === 'grind') this.slide(dt, pad, pop)
    else this.tumble(dt)
    this.flipHeld = pad.flip
  }

  // Rolling ----------------------------------------------------------------------------------------------------------------

  private roll(dt: number, pad: Pad, pop: number) {
    const { dir, up, pos } = this
    if (pad.steer) dir.applyAxisAngle(up, -pad.steer * TUNE.turn * dt / (1 + this.speed * 0.06))
    // Gravity along the board speeds it up or slows it down; the sideways part curls the line downhill, which is what carving is.
    const pull = UP.clone().multiplyScalar(-TUNE.gravity).addScaledVector(up, TUNE.gravity * up.y)
    const along = pull.dot(dir)
    this.speed += along * dt
    dir.addScaledVector(pull.addScaledVector(dir, -along), TUNE.carve * dt / Math.max(1.5, this.speed)).normalize()
    if (pad.push && up.y > 0.9 && this.speed < TUNE.topSpeed) this.speed = Math.min(TUNE.topSpeed, this.speed + TUNE.push * dt)
    if (pad.jump && up.y < 0.97) this.speed += TUNE.pump * Math.abs(dir.y) * dt
    const drag = (TUNE.drag + TUNE.roll * this.speed + (pad.brake ? TUNE.brake : 0)) * dt
    this.speed = Math.sign(this.speed) * Math.max(0, Math.abs(this.speed) - drag)
    if (this.speed < 0) { dir.negate(); this.speed = -this.speed; this.fakie = !this.fakie }

    if (pop) {
      this.events.push({ type: 'pop' })
      if (up.y > 0.7) {
        this.vel.copy(dir).multiplyScalar(this.speed); this.vel.y += pop
        return this.leave()
      }
      if (dir.y > 0.2) this.speed += pop * 0.35 // popping on a transition carries you higher out of the lip
    }

    const move = dir.clone().multiplyScalar(this.speed * dt), next = pos.clone().add(move)
    if (this.hitWall(next, move, TUNE.ledge, dir.clone().multiplyScalar(this.speed))) return
    const g = this.ground.under(next.x, next.z), drop = next.y - g.y, away = g.n.dot(dir) * this.speed
    const steep = up.y < VERT && dir.y > 0.3
    if (away > 0 && steep && g.n.y > 0.7) return this.launchVert(next)
    if (away > TUNE.launch || drop > 0.06 + move.length() * Math.sqrt(1 - g.n.y ** 2) / g.n.y) {
      this.vel.copy(dir).multiplyScalar(this.speed); pos.copy(next)
      return this.leave()
    }
    pos.set(next.x, g.y, next.z)
    this.stand(g)
    this.settle(dt, g)
  }

  /** Follow the surface: turn the direction of travel with it, keeping the speed. */
  private stand(g: Hit) {
    this.dir.applyQuaternion(new Quaternion().setFromUnitVectors(this.up, g.n))
    this.dir.addScaledVector(g.n, -this.dir.dot(g.n)).normalize()
    this.up.copy(g.n)
  }

  private settle(dt: number, g: Hit) {
    if (g.n.y < 0.97) { this.flat = 0; return }
    if (g.y < 0.05) this.safe.copy(this.pos)
    const before = this.flat
    this.flat += dt
    if (before < 0.18 && this.flat >= 0.18) this.events.push({ type: 'settle' })
  }

  /** Bounce off the cardboard, rails and anything too tall to roll onto. Returns true when it handled the step. */
  private hitWall(next: Vector3, move: Vector3, ledge: number, vel: Vector3) {
    const { pos, ground } = this, m = TUNE.wall
    const blocked = (x: number, z: number) => {
      if (x < m && move.x < 0 || x > ground.width - m && move.x > 0 || z < m && move.z < 0 || z > ground.depth - m && move.z > 0) return true
      const rail = ground.railAt(x, z)
      if (rail && rail.y - next.y > ledge && rail.d < (ground.railAt(pos.x, pos.z)?.d ?? 1) - 1e-6) return true
      const top = ground.under(x, z), slope = Math.sqrt(1 - top.n.y ** 2) / top.n.y
      return top.y - next.y > ledge + 1.5 * slope * Math.hypot(x - pos.x, z - pos.z)
    }
    if (!blocked(next.x, next.z)) return false
    const bx = blocked(next.x, pos.z), bz = blocked(pos.x, next.z), both = bx === bz
    const hit = new Vector3(bx || both ? vel.x : 0, 0, bz || both ? vel.z : 0), speed = hit.length()
    if (speed > TUNE.crash) { this.vel.copy(vel).sub(hit.multiplyScalar(1.25)); this.bail('crash'); return true }
    vel.sub(hit.multiplyScalar(1 + TUNE.bounce))
    if (speed > 0.6) this.events.push({ type: 'bump', speed })
    if (this.state === 'air') { this.vel.copy(vel); return true }
    // On wheels: keep rolling the way we were bounced.
    vel.addScaledVector(this.up, -vel.dot(this.up))
    this.speed = vel.length()
    if (this.speed > 0.05) {
      const back = vel.dot(this.dir) < 0
      this.dir.copy(vel).divideScalar(this.speed)
      if (back) this.fakie = !this.fakie
    }
    return true
  }

  // In the air -------------------------------------------------------------------------------------------------------------

  private leave() {
    this.state = 'air'
    this.air = this.spin = this.flat = 0
    this.takeoff = this.top = this.pos.y
    this.grindWait = 0.12
    this.events.push({ type: 'launch' })
  }

  /** Off the top of a pipe: all the speed into the pipe goes, so the rider flies straight up and drops back in. */
  private launchVert(next: Vector3) {
    this.vert = new Vector3(this.up.x, 0, this.up.z).normalize()
    this.vel.copy(this.dir).multiplyScalar(this.speed)
    this.vel.addScaledVector(this.vert, -this.vel.dot(this.vert))
    this.pos.copy(next)
    this.leave()
    this.hugLip()
  }

  /** Keep a vert air just inside the lip, following it round the corners of a bowl. */
  private hugLip() {
    for (let i = 0; i < 12; i++) {
      const g = this.ground.under(this.pos.x, this.pos.z)
      if (g.n.y < VERT) {
        const out = new Vector3(g.n.x, 0, g.n.z).normalize()
        this.vel.addScaledVector(out, -this.vel.dot(out))
        this.vert!.copy(out)
        return
      }
      if (g.y < 0.5) { this.vert = undefined; return } // drifted off the end of the pipe
      this.pos.addScaledVector(this.vert!, 0.01)
    }
  }

  private fly(dt: number, pad: Pad) {
    const { pos, vel, up } = this
    this.air += dt; this.grindWait -= dt
    // Spin while left or right is held; let go and the body eases to the nearest half turn.
    if (pad.steer) this.spin -= pad.steer * TUNE.spin * dt
    else {
      const off = Math.round(this.spin / 180) * 180 - this.spin
      this.spin += Math.sign(off) * Math.min(Math.abs(off), TUNE.settleSpin * dt)
    }
    const way: Dir = pad.push ? 'up' : pad.brake ? 'down' : pad.steer ? 'side' : 'none'
    if (this.flip && (this.flip.t += dt / this.flip.move.time) >= 1) this.flip = undefined
    if (pad.flip && !this.flipHeld && !this.flip && !this.grab) {
      this.flip = { move: FLIPS[this.ride][way], t: 0 }
      this.events.push({ type: 'flip', flip: this.flip.move })
    }
    if (!pad.grab) this.grab = undefined
    else if (!this.grab && !this.flip) this.events.push({ type: 'grab', grab: this.grab = GRABS[this.ride][way] })
    if (this.grab) this.events.push({ type: 'hold', what: 'grab', dt, distance: 0 })

    vel.y -= TUNE.gravity * dt
    if (pad.grind && this.grindWait < 0 && !this.flip && vel.y < 1.5 && this.lock(way)) return

    const move = vel.clone().multiplyScalar(dt), next = pos.clone().add(move)
    if (this.hitWall(next, move, 0.14, vel)) { if (this.state === 'air') pos.y = Math.max(pos.y + move.y, this.ground.under(pos.x, pos.z).y); return }
    pos.copy(next)
    // Down on a rail without grinding it: slip off to the side.
    const rail = this.ground.railAt(pos.x, pos.z)
    if (rail && vel.y < 0 && pos.y < rail.y && pos.y > rail.y - 0.14) { pos.y = rail.y; vel.y = 0; pos.x += rail.outX * 2 * dt; pos.z += rail.outZ * 2 * dt }
    this.top = Math.max(this.top, pos.y)
    if (this.vert) this.hugLip()

    const g = this.ground.under(pos.x, pos.z)
    // Level the board with whatever is coming up underneath.
    const aim = this.vert ?? (pos.y - g.y < 1.2 ? g.n : UP), turn = up.angleTo(aim)
    if (turn > 1e-4) this.tilt(up.clone().lerp(aim, Math.min(1, 5 * dt / turn)).normalize())
    if (pos.y <= g.y) this.land(g)
  }

  private tilt(to: Vector3) {
    this.dir.applyQuaternion(new Quaternion().setFromUnitVectors(this.up, to))
    this.up.copy(to)
  }

  private land(g: Hit) {
    const { vel, pos } = this, flip = this.flip
    pos.y = g.y
    const turned = flip ? flip.t * 360 : 0
    const why = judge(this.spin, turned, this.up.angleTo(g.n) * DEG)
    const height = this.top - this.takeoff, impact = -vel.dot(g.n)
    if (why) return this.bail(why)
    const halves = Math.round(Math.abs(this.spin) / 180)
    if (halves) this.events.push({ type: 'spin', deg: halves * 180 })
    this.events.push({ type: 'land', impact, air: this.air, height })
    // Coming down a pipe you travel tail first unless you turned round, so there a half turn lands you forwards.
    if ((halves % 2 === 1) !== !!this.vert) this.fakie = !this.fakie
    const flatSpeed = Math.hypot(vel.x, vel.z)
    const run = vel.clone().addScaledVector(g.n, impact), kept = run.length()
    this.tilt(g.n)
    if (kept > 0.3) this.dir.copy(run).divideScalar(kept)
    this.speed = g.n.y < 0.9 ? Math.max(kept, flatSpeed * 0.8) : kept
    this.touchDown()
  }

  private touchDown() {
    this.state = 'roll'
    this.spin = this.flat = 0
    this.flip = this.grab = this.vert = this.grind = undefined
  }

  // Grinding ---------------------------------------------------------------------------------------------------------------

  /** Snap onto a rail that is close by and roughly in line with where we are going. */
  private lock(way: Dir) {
    const near = this.ground.nearestRail(this.pos, 0.3, 0.26)
    if (!near) return false
    const flat = new Vector3(this.vel.x, 0, this.vel.z), speed = flat.length(), along = this.vel.dot(near.rail.dir)
    if (this.vert ? Math.abs(along) < 0.15 : Math.abs(along) < speed * Math.cos(50 * Math.PI / 180) || speed < 0.5) return false
    const halves = Math.round(Math.abs(this.spin) / 180)
    if (halves) this.events.push({ type: 'spin', deg: halves * 180 })
    if (halves % 2) this.fakie = !this.fakie
    const sign = along > 0 ? 1 : -1
    this.touchDown()
    this.state = 'grind'
    this.speed = Math.max(speed, 1.8)
    this.grind = { move: GRINDS[this.ride][way], rail: near.rail, s: near.s, sign }
    this.events.push({ type: 'grind', grind: this.grind.move })
    this.ridePoint()
    return true
  }

  private ridePoint() {
    const { rail, s, sign } = this.grind!
    this.pos.copy(rail.a).addScaledVector(rail.dir, s)
    this.dir.copy(rail.dir).multiplyScalar(sign)
    this.up.copy(UP).addScaledVector(this.dir, -this.dir.y).normalize()
  }

  private slide(dt: number, pad: Pad, pop: number) {
    const g = this.grind!
    this.speed -= (TUNE.gravity * this.dir.y + 0.45) * dt
    g.s += g.sign * this.speed * dt
    this.events.push({ type: 'hold', what: 'grind', dt, distance: this.speed * dt })
    while (g.s < 0 || g.s > g.rail.len) {
      const over = g.s < 0 ? -g.s : g.s - g.rail.len, on = g.s < 0 ? g.rail.prev : g.rail.next
      if (!on) return this.hop(pad, 0)
      g.rail = on.rail; g.sign = on.fromStart ? 1 : -1
      g.s = on.fromStart ? over : on.rail.len - over
    }
    this.ridePoint()
    if (pop) { this.events.push({ type: 'pop' }); this.hop(pad, pop * 0.9) }
    else if (this.speed < 0.4) this.hop({ ...pad, steer: pad.steer || 1 }, 0.6)
  }

  /** Off the rail, leaning whichever way is held. */
  private hop(pad: Pad, lift: number) {
    this.vel.copy(this.dir).multiplyScalar(this.speed).addScaledVector(new Vector3(-this.dir.z, 0, this.dir.x), pad.steer * 0.9)
    this.vel.y = Math.max(0, this.vel.y) + lift
    this.grind = undefined
    this.leave()
    this.grindWait = 0.25
  }

  // Bailing ----------------------------------------------------------------------------------------------------------------

  bail(why: 'flip' | 'spin' | 'pitch' | 'crash') {
    this.touchDown()
    this.state = 'bail'; this.down = 0; this.speed = 0
    this.events.push({ type: 'bail', why })
  }

  private tumble(dt: number) {
    const { pos, vel, ground } = this
    this.down += dt
    const slow = Math.exp(-2.6 * dt); vel.x *= slow; vel.z *= slow; vel.y -= TUNE.gravity * dt
    const x = pos.x + vel.x * dt, z = pos.z + vel.z * dt, m = TUNE.wall
    if (x > m && x < ground.width - m && z > m && z < ground.depth - m && Math.max(ground.under(x, z).y, ground.top(x, z)) < pos.y + 0.2) { pos.x = x; pos.z = z } else vel.x = vel.z = 0
    pos.y += vel.y * dt
    const g = ground.under(pos.x, pos.z)
    if (pos.y <= g.y) { pos.y = g.y; vel.addScaledVector(g.n, Math.max(0, -vel.dot(g.n))); this.tilt(g.n.y > 0.5 ? g.n : UP) } // slides down a slope
    if (this.down > 1.5) this.reset()
  }

  /** Back on the board here, or at the last flat spot if this one is no place to stand. */
  reset() {
    const g = this.ground.under(this.pos.x, this.pos.z)
    if (g.n.y < 0.97 || g.y > 0.35 || this.pos.y - g.y > 0.1) this.pos.copy(this.safe)
    this.tilt(UP)
    this.dir.setY(0)
    if (this.dir.lengthSq() < 0.01) this.dir.set(1, 0, 0)
    this.dir.normalize()
    this.vel.set(0, 0, 0); this.speed = 0; this.fakie = false
    this.touchDown()
    this.flat = 1
  }
}
