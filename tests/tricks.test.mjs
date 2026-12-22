import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'
const { server, result: [{ judge, Score, FLIPS, GRABS }, { Rider, IDLE }, { Ground }, { emptyPark }] } = await modules(['game/Tricks', 'game/Rider', 'world/Ground', 'park'])
after(() => server.close())

test('landings are judged at the edge angles', () => {
  assert.equal(judge(0, 0, 0), null)
  assert.equal(judge(29, 0, 0), null); assert.equal(judge(31, 0, 0), 'spin')
  assert.equal(judge(-180 + 29, 0, 0), null); assert.equal(judge(540 + 31, 0, 0), 'spin') // fakie is fine, sideways is not
  assert.equal(judge(0, 24, 0), null); assert.equal(judge(0, 26, 0), 'flip'); assert.equal(judge(0, 336, 0), null); assert.equal(judge(0, 334, 0), 'flip')
  assert.equal(judge(0, 0, 54), null); assert.equal(judge(0, 0, 56), 'pitch')
})
test('a combo pays the sum of its tricks times their number, once it is landed', () => {
  const s = new Score(), flip = { type: 'flip', flip: FLIPS.skateboard.none }
  s.take(flip); s.take({ type: 'spin', deg: 360 }); s.take({ type: 'land', impact: 1, air: 1, height: 1 })
  assert.equal(s.total, 0)
  assert.deepEqual(s.take({ type: 'settle' }), { banked: (100 + 200) * 2 })
  assert.equal(s.total, 600); assert.equal(s.stats.spin, 360); assert(s.stats.names.has('Kickflip'))
  s.take(flip)
  assert.equal(s.points, 75, 'a repeated trick is worth less')
  s.take({ type: 'spin', deg: 720 })
  assert('lost' in s.take({ type: 'bail', why: 'spin' }))
  assert.equal(s.total, 600); assert.equal(s.stats.spin, 360, 'tricks lost to a bail do not count')
})
test('a kickflip off flat ground scores; landing in the middle of one bails', () => {
  const run = (hold, lateFlip) => {
    const rider = new Rider(new Ground(emptyPark(), new Map()), [2, 3, 1]), seen = []
    for (let i = 0; i < 360; i++) {
      const t = i / 120
      rider.step(1 / 120, { ...IDLE, push: t < 0.6, jump: t > 0.6 && t < 0.6 + hold, flip: rider.state === 'air' && rider.air > lateFlip })
      seen.push(...rider.events.splice(0).map(e => e.type))
    }
    return seen
  }
  const clean = run(0.4, 0.02), late = run(0.4, 0.45)
  assert(clean.includes('flip') && clean.includes('land') && clean.includes('settle') && !clean.includes('bail'), clean.join())
  assert(late.includes('bail'), late.join())
})
test('the direction held picks the trick, and the ride picks its name', () => {
  for (const [ride, pad, flip, grab] of [['skateboard', {}, 'Kickflip', 'Indy'], ['skateboard', { push: true }, '360 flip', 'Nosegrab'], ['scooter', { brake: true }, 'Deck flip', 'Tuck no-hander']]) {
    const named = (key) => {
      const rider = new Rider(new Ground(emptyPark(), new Map()), [2, 3, 1], ride)
      rider.step(1 / 120, { ...IDLE, jump: true }); rider.step(1 / 120, IDLE)
      rider.step(1 / 120, { ...IDLE, ...pad, [key]: true })
      return rider.events.find(e => e.type === key)[key].name
    }
    assert.equal(named('flip'), flip); assert.equal(named('grab'), grab)
  }
  assert.equal(GRABS.skateboard.side.name, 'Melon')
})
