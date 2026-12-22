import { PerspectiveCamera, Vector3 } from 'three'
import type { Rider } from './Rider'

/** Follows low and close behind the rider. In a vert air it swings round to look back down into the pipe. */
export class ChaseCamera {
  readonly camera = new PerspectiveCamera(52, 1, 0.08, 90)
  private yaw = 0
  private at = new Vector3()
  private height = 0
  private pull = 0

  snap(rider: Rider) {
    this.yaw = Math.atan2(rider.dir.x, rider.dir.z); this.at.copy(rider.pos); this.height = rider.pos.y; this.pull = 0
    this.update(rider, 0)
  }

  update(rider: Rider, dt: number) {
    const flat = Math.hypot(rider.dir.x, rider.dir.z)
    let want = this.yaw, rate = 2.6
    if (rider.vert) { want = Math.atan2(rider.vert.x, rider.vert.z); rate = 2.2 }
    else if (rider.state !== 'bail' && flat > 0.35 && rider.speed > 0.4) want = Math.atan2(rider.dir.x, rider.dir.z)
    const turn = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw))
    this.yaw += turn * (1 - Math.exp(-rate * dt))
    this.at.lerp(rider.pos, 1 - Math.exp(-14 * dt))
    this.height += (rider.pos.y - this.height) * (1 - Math.exp(-5 * dt))
    this.pull += ((rider.state === 'air' ? 0.55 : rider.speed * 0.07) - this.pull) * (1 - Math.exp(-3 * dt))
    // Portrait screens see less to each side, so stand further back.
    const back = (2.35 + this.pull) * (this.camera.aspect < 1 ? 1.35 : 1), sin = Math.sin(this.yaw), cos = Math.cos(this.yaw)
    this.camera.position.set(this.at.x - sin * back, Math.max(0.5, this.height * 0.85 + 1.15 + this.pull * 0.25), this.at.z - cos * back)
    this.camera.lookAt(this.at.x + sin * 0.7, this.height * 0.75 + this.at.y * 0.25 + 0.28, this.at.z + cos * 0.7)
  }
}
