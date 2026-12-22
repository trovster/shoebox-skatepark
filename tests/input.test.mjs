import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'
const { server, result: [{ Input }] } = await modules(['game/Input'])
after(() => server.close())

test('keys, fingers and the gamepad sharing a control do not release one another', () => {
  const input = new Input(false), pad = (...pressed) => [{ buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressed.includes(i) })), axes: [0, 0] }]
  input.press('push', 'key:KeyW'); input.press('push', 'ptr:1'); input.poll(pad(12))
  input.release('push', 'ptr:1'); input.release('push', 'key:KeyW'); assert(input.pad.push)
  input.poll(pad()); assert(!input.pad.push)
  input.poll([{ buttons: [], axes: [-1, 0] }]); assert.equal(input.pad.steer, -1)
})
test('a tap shorter than a frame still counts, once', () => {
  const input = new Input(false)
  input.press('flip', 'key:KeyJ'); input.release('flip', 'key:KeyJ')
  assert.equal(input.pad.flip, true); assert.equal(input.pad.flip, false)
})
