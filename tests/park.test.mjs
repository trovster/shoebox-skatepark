import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules, pieceShapes } from './harness.mjs'
const { server, result: [{ PARKS, decodePark, encodePark, readPark }, { PIECES }, { THEMES }] } = await modules(['park', 'pieces', 'themes'])
after(() => server.close())

test('a shared park decodes to the same park, whatever its name', () => {
  for (const park of [...Object.values(PARKS), { ...PARKS.gift, name: 'Žižkov 🛹 half+pipe/' }]) {
    const code = encodePark(park)
    assert.match(code, /^[\w-]+$/)
    assert.deepEqual(decodePark(code), park)
  }
})
test('built-in parks only use tiles that exist, one per cell', () => {
  for (const park of Object.values(PARKS)) assert.equal(readPark(park).pieces.length, park.pieces.length, park.name)
})
test('a broken or hostile share link never gets through', () => {
  assert.equal(decodePark('not a park'), null)
  assert.equal(readPark({ theme: 'constructor', pieces: [] }), null)
  const [w] = THEMES.trainer.size
  const park = readPark({ theme: 'trainer', name: 'x'.repeat(999), spawn: [99, 0, 0], pieces: [['ramp', 1, 1, 0], ['ramp', 1, 1, 2], ['toString', 2, 2, 0], ['ramp', w, 0, 0], ['ramp', 0.5, 0, 0], null] })
  assert.deepEqual(park.pieces, [['ramp', 1, 1, 0]])
  assert(park.name.length < 30 && park.spawn[0] < w)
})
test('every piece has a model to draw and to ride on', () => {
  const shapes = pieceShapes()
  for (const [type, piece] of Object.entries(PIECES)) if (type !== 'vehicle') assert(shapes.has(type) && (!piece.collider || shapes.has(piece.collider)), type)
})
