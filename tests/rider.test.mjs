import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { BoxGeometry, Group } from 'three'
import { modules, pieceShapes } from './harness.mjs'
const { server, result: [{ Rider, IDLE, TUNE }, { Ground }, { emptyPark, PARKS }, { RiderMesh }] } = await modules(['game/Rider', 'world/Ground', 'park', 'game/RiderMesh'])
after(() => server.close())
const shapes = pieceShapes(), DT = 1 / 120
/** A rider in an otherwise empty box, facing +x at `speed`. */
const rider = (pieces, x, z, speed) => {
  const r = new Rider(new Ground({ ...emptyPark('boot'), pieces }, shapes), [0, 0, 1])
  r.pos.set(x, 0, z); r.speed = speed
  return r
}
const run = (r, seconds, pad = IDLE, each = () => {}) => { for (let i = 0; i < seconds / DT; i++) { r.step(DT, typeof pad === 'function' ? pad(r) : pad); each(r) } }

test('on flat ground the rider slows down, and pushing tops out', () => {
  const r = rider([], 1, 3.5, 3)
  run(r, 1); assert(r.speed < 3 && r.speed > 2.4, String(r.speed)); assert.equal(r.pos.y, 0)
  const p = rider([], 1, 3.5, 0)
  run(p, 1.6, { ...IDLE, push: true }); assert(p.speed > TUNE.topSpeed - 0.4 && p.speed <= TUNE.topSpeed)
})
test('a slope slows you going up, speeds you up coming down, and you come back fakie', () => {
  const r = rider([['half-pipe', 6, 3, 3]], 5, 3.5, 2.4)
  let top = 0
  run(r, 1.6, IDLE, r => { top = Math.max(top, r.pos.y) })
  assert(top > 0.15 && top < 0.5, String(top))
  assert(r.dir.x < -0.9 && r.fakie, 'rolled back down'); assert(r.speed > 1.7 && r.speed < 2.4, String(r.speed))
})
test('a kicker throws you into the air, travelling the same way', () => {
  const r = rider([['ramp', 6, 3, 3]], 5, 3.5, 4.5)
  let top = 0, flew = false
  run(r, 1.2, IDLE, r => { top = Math.max(top, r.pos.y); flew ||= r.state === 'air' })
  assert(flew && top > 0.45, String(top)); assert(r.pos.x > 7.5); assert.notEqual(r.state, 'bail')
})
test('a quarter pipe sends you straight up and drops you back in', () => {
  const r = rider([['half-pipe', 8, 3, 3]], 6.5, 3.5, 5.2)
  let top = 0, drift = 0, vert = false
  run(r, 2.2, IDLE, r => { top = Math.max(top, r.pos.y); if (r.vert) { vert = true; drift = Math.max(drift, Math.abs(r.pos.x - 8.8)) } })
  assert(vert); assert(top > 1.2, String(top)); assert(drift < 0.08, 'stays at the lip')
  assert.notEqual(r.state, 'bail'); assert(r.dir.x < -0.9 && r.speed > 3, 'rolls away with its speed')
  assert.equal(r.fakie, true, 'no turn, so it lands fakie')
})
test('pipes that stand against the cardboard still launch you, in every built-in box', () => {
  for (const [name, x, z, dx, dz] of [['trainer', 7, 1.5, 1, 0], ['trainer', 3, 3.5, -1, 0], ['boot', 11, 1.6, 1, 0], ['boot', 6.5, 5.5, 0, 1], ['gift', 9, 3.5, 1, 0]]) {
    const r = new Rider(new Ground(PARKS[name], shapes), [0, 0, 1])
    r.pos.set(x, 0, z); r.dir.set(dx, 0, dz); r.speed = TUNE.topSpeed
    let top = 0
    run(r, 2, IDLE, r => { if (r.vert) top = Math.max(top, r.pos.y) })
    assert(top > 1.2, `${name} ${x},${z}: ${top}`); assert.equal(r.state, 'roll')
  }
})
test('a low quarter pipe is a launch ramp, not vert', () => {
  const r = rider([['half-pipe-low', 8, 3, 3]], 6.5, 3.5, 5)
  run(r, 0.8, IDLE, r => assert(!r.vert)); assert(r.pos.x > 9)
})
test('cardboard nudges you away when you touch it slowly and bails you when you hit it hard', () => {
  const slow = rider([], 12, 3.5, 2)
  run(slow, 1.5); assert.equal(slow.state, 'roll'); assert(slow.dir.x < 0)
  const fast = rider([], 12, 3.5, 5)
  let bailed = false
  run(fast, 0.6, IDLE, r => { bailed ||= r.state === 'bail' }); assert(bailed)
  run(fast, 2); assert.equal(fast.state, 'roll', 'gets back up')
})
test('the side of a box stops you, but you can ollie onto it', () => {
  const r = rider([['obstacle-box-grind', 6, 3, 1]], 5, 3.5, 2)
  run(r, 1); assert(r.pos.x < 6.05, String(r.pos.x))
  const up = rider([6, 7, 8].map(x => ['obstacle-box-grind', x, 3, 1]), 4.6, 3.5, 3)
  let stood = false
  run(up, 1.2, r => ({ ...IDLE, jump: r.pos.x < 5.4 }), r => { stood ||= r.state === 'roll' && r.pos.y > 0.15 }); assert(stood)
})
test('a rail stops you from the side, but you can ollie over it', () => {
  const cross = jump => {
    const r = new Rider(new Ground({ ...emptyPark('boot'), pieces: [['rail-low', 5, 3, 1], ['rail-low', 6, 3, 1]] }, shapes), [5, 1, 0])
    r.speed = 3
    for (let i = 0; i < 240; i++) r.step(DT, { ...IDLE, jump: jump && r.pos.z > 2.2 && r.pos.z < 2.9 })
    return r.pos.z
  }
  assert(cross(false) < 3.45, 'stopped by the rail'); assert(cross(true) > 3.7, 'over the rail')
})
test('a gap too thin for the rider is bridged, a wider one is not', () => {
  const ground = new Ground({ ...emptyPark('boot'), pieces: [['bench', 0, 3, 1]] }, shapes)
  for (const x of [0.12, 0.2, 0.26]) assert(ground.at(x, 3.5).y === 0 && ground.under(x, 3.5).y > 0.2, 'behind the bench'); assert.equal(ground.under(1.2, 3.5).y, 0)
})
test('the rider is drawn clear of the cardboard and of the side of a ramp', () => {
  const box = new BoxGeometry(), fake = { pieces: new Map([['skateboard', box], ['scooter', box]]), materials: {}, people: { boy: { scene: new Group(), clips: [] } } }
  const ground = new Ground({ ...emptyPark('boot'), pieces: [['half-pipe', 0, 3, 1]] }, shapes), mesh = new RiderMesh(fake)
  mesh.choose('boy', 'skateboard')
  const drawn = (x, z, dx, dz) => { const r = new Rider(ground, [5, 5, 0]); r.pos.set(x, 0, z); r.dir.set(dx, 0, dz); mesh.update(r, 0, false, 0, true); return mesh.root.position }
  assert(drawn(0.13, 6, -1, 0).x > 0.2, 'nose out of the wall'); assert(drawn(13.87, 6, 0, 1).x < 13.76, 'hands out of the wall')
  assert(drawn(0.4, 2.98, 0, 1).z < 2.81, 'nose out of the ramp'); assert.deepEqual(drawn(5, 5, 0, 1).toArray(), [5, 0, 5])
})
test('however wildly you ride, you stay in the box', () => {
  for (let seed = 0; seed < 18; seed++) {
    const park = Object.values(PARKS)[seed % 3], ground = new Ground(park, shapes), r = new Rider(ground, park.spawn)
    run(r, 20, () => { const t = Math.sin(seed * 9 + r.pos.x * 1.3 + r.pos.z); return { ...IDLE, push: true, steer: t > 0.4 ? 1 : t < -0.5 ? -1 : 0, jump: t > 0.8, grind: t < 0, flip: t > 0.9, grab: t < -0.9 } }, r => {
      assert([...r.pos, ...r.dir, r.speed].every(Number.isFinite))
      assert(r.pos.x > 0 && r.pos.x < ground.width && r.pos.z > 0 && r.pos.z < ground.depth && r.pos.y >= 0 && r.pos.y < 5, r.pos.toArray().join())
    })
  }
})
