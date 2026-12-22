import { BufferAttribute, LoadingManager, Mesh, MeshStandardMaterial, SRGBColorSpace, TextureLoader } from 'three'
import type { AnimationClip, BufferGeometry, Object3D, Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { PIECES } from '../pieces'
import type { Theme } from '../themes'
import type { Shapes } from './Ground'

export const base = import.meta.env.BASE_URL + 'assets/'
const people = ['character-skate-boy', 'character-skate-girl'] as const
const extras = ['floor-wood', 'floor-concrete', 'skateboard', 'scooter'] as const
export type Person = typeof people[number]

export interface Assets {
  pieces: Map<string, BufferGeometry>
  shapes: Shapes
  materials: Record<Theme['texture'], MeshStandardMaterial>
  people: Record<Person, { scene: Object3D; clips: AnimationClip[] }>
}

/** Every Kenney model shares one small palette texture, so all pieces share one material per theme. */
export async function loadAssets(progress: (done: number) => void): Promise<Assets> {
  const manager = new LoadingManager()
  manager.onProgress = (_, done, total) => progress(done / total)
  const gltf = new GLTFLoader(manager), textures = new TextureLoader(manager)
  const material = async (name: Theme['texture']) => {
    const map: Texture = await textures.loadAsync(`${base}models/Textures/${name}.png`)
    map.flipY = false; map.colorSpace = SRGBColorSpace
    return new MeshStandardMaterial({ map, roughness: 0.75 })
  }
  const pieces = new Map<string, BufferGeometry>(), shapes = new Map<string, ArrayLike<number>>()
  const piece = async (name: string) => {
    const { scene } = await gltf.loadAsync(`${base}models/${name}.glb`), parts: BufferGeometry[] = []
    scene.updateMatrixWorld(true)
    scene.traverse(o => {
      if (!(o instanceof Mesh)) return
      const part = (o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld)
      for (const key of Object.keys(part.attributes)) if (!['position', 'normal', 'uv'].includes(key)) part.deleteAttribute(key)
      parts.push(part)
    })
    const merged = parts.length > 1 ? mergeGeometries(parts) : parts[0]
    // The car and the bleachers are bigger than a tile, and would poke through the cardboard.
    merged.computeBoundingBox()
    const { min, max } = merged.boundingBox!, half = Math.max(-min.x, max.x, -min.z, max.z)
    if (half > 0.501) merged.scale(0.5 / half, 0.5 / half, 0.5 / half)
    pieces.set(name, merged)
    shapes.set(name, (merged.toNonIndexed().getAttribute('position') as BufferAttribute).array)
  }
  const person = async (name: Person) => {
    const { scene, animations } = await gltf.loadAsync(`${base}models/${name}.glb`)
    scene.traverse(o => { if (o instanceof Mesh) { o.castShadow = true; o.frustumCulled = false } })
    return { scene, clips: animations }
  }
  const [colormap, variation, boy, girl] = await Promise.all([
    material('colormap'), material('variation-a'), person(people[0]), person(people[1]),
    ...[...Object.keys(PIECES), ...extras].map(piece),
  ])
  return { pieces, shapes, materials: { 'colormap': colormap, 'variation-a': variation }, people: { [people[0]]: boy, [people[1]]: girl } as Assets['people'] }
}
