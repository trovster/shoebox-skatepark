import { AnimationMixer, Group, LoopOnce, Matrix4, Mesh, Quaternion, Vector3 } from 'three'
import type { AnimationAction, Object3D } from 'three'
import type { Assets, Person } from '../world/Assets'
import type { Rider } from './Rider'
import type { Ride } from './Tricks'

/** The park is built for a rider smaller than Kenney's: at full size the character is as tall as the quarter pipe. */
export const SCALE = 0.62
const DEG = Math.PI / 180
/** Height of the deck, where the feet go. */
const DECK = 0.12
/** How far the board's corners, the hands and the head reach from the wheels, at full size. */
const REACH = [[0.16, 0.05, 0.34], [-0.16, 0.05, 0.34], [0.16, 0.05, -0.34], [-0.16, 0.05, -0.34], [0.42, 0.36, 0], [-0.42, 0.36, 0], [0, 0.8, 0.3], [0, 0.8, -0.3]].map(p => new Vector3(...p))
type Clip = 'skate' | 'skate-stand' | 'skate-air' | 'skate-grab' | 'crouch' | 'fall' | 'idle' | 'emote-yes' | 'emote-no'

/** Draws the rider: the board flips on its own, the body spins, and both stand on whatever the wheels touch. */
export class RiderMesh {
  readonly root = new Group()
  /** Turns with a boardslide; the flips turn `board` inside it. */
  private body = new Group()
  private board = new Group()
  private boards: Record<Ride, Mesh>
  private person?: Object3D
  private mixer?: AnimationMixer
  private actions = new Map<string, AnimationAction>()
  private playing?: AnimationAction
  private assets: Assets
  private aim = new Quaternion()
  private slideYaw = 0
  private shift = new Vector3()
  /** Which way, and how much of the way, a bail throws the board. */
  private throw?: { x: number; z: number; far: number }
  private cheer = 0

  constructor(assets: Assets) {
    this.assets = assets
    const make = (ride: Ride) => {
      const mesh = new Mesh(assets.pieces.get(ride)!, assets.materials.colormap)
      mesh.position.y = -0.1; mesh.castShadow = true; this.board.add(mesh)
      return mesh
    }
    this.boards = { skateboard: make('skateboard'), scooter: make('scooter') }
    this.board.position.y = 0.1
    this.body.add(this.board); this.body.scale.setScalar(SCALE); this.root.add(this.body)
  }

  choose(person: Person, ride: Ride) {
    this.person?.removeFromParent()
    const { scene, clips } = this.assets.people[person]
    this.person = scene; this.body.add(scene)
    this.mixer = new AnimationMixer(scene); this.actions.clear(); this.playing = undefined
    for (const clip of clips) this.actions.set(clip.name, this.mixer.clipAction(clip))
    this.boards.skateboard.visible = ride === 'skateboard'; this.boards.scooter.visible = ride === 'scooter'
    this.play('skate-stand')
  }

  private play(name: Clip, fade = 0.12) {
    const next = this.actions.get(name)
    if (!next || next === this.playing) return
    next.reset().fadeIn(fade).play()
    if (name === 'fall' || name === 'crouch') { next.setLoop(LoopOnce, 1); next.clampWhenFinished = true }
    this.playing?.fadeOut(fade); this.playing = next
  }
  celebrate() { this.cheer = 1.1 }

  /** The physics rides on a single point, so a nose or a hand could reach into the cardboard or the side of a ramp: how far to slide the drawing to keep it out. */
  private clear({ ground, pos, up, state }: Rider) {
    const lo = new Vector3(), hi = new Vector3(), p = new Vector3()
    const push = (axis: 'x' | 'z', by: number) => { lo[axis] = Math.min(lo[axis], by); hi[axis] = Math.max(hi[axis], by) }
    this.root.updateMatrixWorld(true)
    for (const reach of REACH) {
      this.body.localToWorld(p.copy(reach))
      push('x', Math.max(0, -p.x)); push('x', Math.min(0, ground.width - p.x)); push('z', Math.max(0, -p.z)); push('z', Math.min(0, ground.depth - p.z))
      const dip = (ground.at(p.x, p.z).y - p.y) * up.y // the nose of a flat board on a curve
      if (reach.y < 0.1 && state === 'roll' && dip < 0.1) hi.y = Math.max(hi.y, dip)
      if (up.y < 0.9) continue // on a slope the wheels already follow the surface
      const inside = (x: number, z: number) => ground.top(x, z) > p.y + (reach.y > 0.1 ? 0 : 0.1) // the wheels may sink a little into the foot of a ramp
      if (!inside(p.x, p.z)) continue
      const dx = pos.x - p.x, dz = pos.z - p.z
      for (let s = 0.02; s < Math.max(Math.abs(dx), Math.abs(dz)) + 0.02; s += 0.02) { // pieces sit square to the box, so the way out is along x or z
        if (s < Math.abs(dx) + 0.02 && !inside(p.x + Math.sign(dx) * s, p.z)) { push('x', Math.sign(dx) * s); break }
        if (s < Math.abs(dz) + 0.02 && !inside(p.x, p.z + Math.sign(dz) * s)) { push('z', Math.sign(dz) * s); break }
      }
    }
    return lo.add(hi)
  }

  /** How much of its throw a bailed board has before it meets a wall or a ramp. */
  private throwRoom({ ground }: Rider, x: number, z: number) {
    const p = new Vector3(), r = 0.21
    for (let f = 1; f > 0; f -= 0.05) {
      this.body.localToWorld(p.set(x * f, 0, z * f))
      if (p.x > r && p.x < ground.width - r && p.z > r && p.z < ground.depth - r && [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => ground.top(p.x + a, p.z + b) < p.y + 0.04)) return f
    }
    return 0
  }

  /** `snap` jumps straight to the pose, after a respawn. */
  update(rider: Rider, dt: number, pushing: boolean, steer: number, snap = false) {
    const { state, up } = rider
    // Nose of the board: where we are heading, turned by the spin, or the other way round when riding fakie.
    const nose = rider.dir.clone().applyAxisAngle(up, rider.spin * DEG + (rider.fakie ? Math.PI : 0))
    const side = new Vector3().crossVectors(up, nose)
    this.aim.setFromRotationMatrix(new Matrix4().makeBasis(side, up, nose))
    if (state === 'roll' && rider.speed > 0.5) this.aim.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), steer * 0.16 * (rider.fakie ? -1 : 1)))
    this.root.quaternion.slerp(this.aim, snap ? 1 : 1 - Math.exp(-(state === 'air' ? 30 : 20) * dt))

    const slide = rider.grind ? rider.grind.move.yaw * DEG : 0
    this.slideYaw += (slide - this.slideYaw) * (1 - Math.exp(-16 * dt)); this.body.rotation.y = this.slideYaw

    this.root.position.copy(rider.pos)
    const shift = this.clear(rider)
    this.shift.lerp(shift, snap ? 1 : 1 - Math.exp(-(shift.lengthSq() > this.shift.lengthSq() ? 40 : 12) * dt))
    this.root.position.add(this.shift)

    const flip = rider.flip
    const nosing = rider.grind?.move.name === 'Nosegrind' ? 0.3 : rider.grind?.move.name === '5-0' ? -0.3 : 0
    this.board.rotation.set(nosing, 0, 0)
    if (flip) this.board.rotation.set(0, flip.move.yaw * flip.t * Math.PI * 2, flip.move.roll * flip.t * Math.PI * 2)
    // The body rises off the board while it flips, and a bail throws the board clear.
    const thrown = state === 'bail' ? Math.min(1, rider.down * 2.4) : 0
    if (this.person) this.person.position.y = DECK * (1 - thrown) + (flip ? Math.sin(Math.min(1, flip.t) * Math.PI) * 0.16 : 0)
    if (!thrown) this.throw = undefined
    else if (this.throw && rider.down > 0.12) this.throw.far = Math.min(this.throw.far, this.throwRoom(rider, this.throw.x, this.throw.z))
    else this.throw = [[0.7, -0.35], [-0.7, -0.35], [0.7, 0.35], [-0.7, 0.35]].map(([x, z]) => ({ x, z, far: this.throwRoom(rider, x, z) })).reduce((a, b) => b.far > a.far ? b : a)
    const { x, z, far } = this.throw ?? { x: 0, z: 0, far: 0 }
    this.board.position.set(thrown * far * x, 0.1 + Math.sin(thrown * Math.PI) * 0.4, thrown * far * z)
    if (thrown) this.board.rotation.set(0, thrown * 2.2, thrown * Math.PI * 2)

    this.cheer = Math.max(0, this.cheer - dt)
    this.play(state === 'bail' ? 'fall'
      : rider.grab ? 'skate-grab'
        : state === 'air' ? 'skate-air'
          : rider.crouch > 0 ? 'crouch'
            : this.cheer && state === 'roll' ? 'emote-yes'
              : state === 'roll' && pushing && rider.speed < 4.6 ? 'skate' : 'skate-stand')
    this.mixer?.update(dt)
  }
}
