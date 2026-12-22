import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules, pieceShapes } from './harness.mjs'
const { server, result: [{ Rider, IDLE }, { Ground }, { emptyPark, PARKS }] } = await modules(['game/Rider', 'world/Ground', 'park'])
after(() => server.close())
const shapes = pieceShapes(), DT = 1 / 120, GRIND = { ...IDLE, grind: true }
const flying = (pieces, pos, vel) => {
  const r = new Rider(new Ground({ ...emptyPark('boot'), pieces }, shapes), [0, 0, 1])
  r.step(DT, { ...IDLE, jump: true }); r.step(DT, IDLE)
  r.pos.set(...pos); r.vel.set(...vel); r.events = []
  for (let i = 0; i < 16; i++) r.step(DT, IDLE) // past the wait after take-off
  r.pos.set(...pos); r.vel.set(...vel)
  return r
}
const rails = [['rail-low', 4, 3, 1], ['rail-low', 5, 3, 1], ['rail-low', 6, 3, 1]]

test('snaps on when close and in line, slides across joined rails, and leaves at the end', () => {
  const r = flying(rails, [4.2, 0.4, 3.6], [3, -0.5, 0.3])
  r.step(DT, GRIND); assert.equal(r.state, 'grind'); assert(Math.abs(r.pos.z - 3.5) < 1e-6 && Math.abs(r.pos.y - 0.25) < 1e-6)
  let last = 0
  for (let i = 0; i < 240 && r.state === 'grind'; i++) { last = r.pos.x; r.step(DT, GRIND) }
  assert.equal(r.state, 'air'); assert(last > 6.9 && last <= 7.01, 'ran the length of all three: ' + last)
  assert(r.events.filter(e => e.type === 'hold').reduce((d, e) => d + e.distance, 0) > 2.6)
})
test('does not snap across the rail, from too far away, or without the button', () => {
  const across = flying(rails, [5, 0.4, 3.4], [0.2, -0.5, 3]); across.step(DT, GRIND); assert.equal(across.state, 'air')
  const far = flying(rails, [5, 0.4, 4.2], [3, -0.5, 0]); far.step(DT, GRIND); assert.equal(far.state, 'air')
  const off = flying(rails, [5, 0.4, 3.5], [3, -0.5, 0]); off.step(DT, IDLE); assert.equal(off.state, 'air')
})
test('coming down on a rail without grinding, you slip off beside it', () => {
  const r = flying(rails, [5, 0.4, 3.5], [1, -0.5, 0])
  for (let i = 0; i < 240 && r.state === 'air'; i++) { r.step(DT, IDLE); assert(r.pos.y > 0.24 || Math.abs(r.pos.z - 3.5) > 0.09, 'inside the rail') }
  assert.equal(r.state, 'roll'); assert.equal(r.pos.y, 0)
})
test('popping off a rail puts you back in the air', () => {
  const r = flying(rails, [4.2, 0.4, 3.5], [3, -0.5, 0])
  r.step(DT, GRIND); for (let i = 0; i < 20; i++) r.step(DT, { ...GRIND, jump: true })
  r.step(DT, IDLE); assert.equal(r.state, 'air'); assert(r.vel.y > 1.5)
})
test('the long rails in the built-in boxes are joined end to end', () => {
  const length = (park, x, z) => {
    const ground = new Ground(PARKS[park], shapes), start = ground.nearestRail({ x, y: 0.25, z }, 0.1, 0.3)
    let total = 0, on = { rail: start.rail, fromStart: start.rail.dir.x > 0 }
    while (on) { total += on.rail.len; on = on.fromStart ? on.rail.next : on.rail.prev }
    return total
  }
  assert(length('trainer', 3.2, 5.5) > 3.6); assert(length('gift', 2.2, 6.5) > 6.5)
})
