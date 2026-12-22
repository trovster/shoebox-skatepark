import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'vite'
export async function modules(paths) {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const result = await Promise.all(paths.map(path => server.ssrLoadModule('/src/' + path + '.ts')))
  return { server, result }
}

/** The real piece triangles, read straight from the GLBs: what the game rides on, without a browser. */
export function pieceShapes() {
  const dir = 'public/assets/models/', shapes = new Map()
  const types = { 5121: ['readUInt8', 1], 5123: ['readUInt16LE', 2], 5125: ['readUInt32LE', 4], 5126: ['readFloatLE', 4] }
  for (const file of readdirSync(dir).filter(f => f.endsWith('.glb') && !/character|vehicle/.test(f))) {
    const glb = readFileSync(dir + file), size = glb.readUInt32LE(12), json = JSON.parse(glb.subarray(20, 20 + size)), bin = glb.subarray(28 + size)
    const read = (i) => {
      const a = json.accessors[i], view = json.bufferViews[a.bufferView], [fn, bytes] = types[a.componentType]
      const from = (view.byteOffset ?? 0) + (a.byteOffset ?? 0)
      return Array.from({ length: a.count * (a.type === 'VEC3' ? 3 : 1) }, (_, n) => bin[fn](from + n * bytes))
    }
    const tris = []
    for (const p of json.meshes[0].primitives) {
      const pos = read(p.attributes.POSITION)
      for (const i of read(p.indices)) tris.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])
    }
    shapes.set(file.slice(0, -4), tris)
  }
  return shapes
}
