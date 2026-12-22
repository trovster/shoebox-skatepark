import { Group, InstancedMesh } from 'three'
import type { Park, Placed } from '../park'
import { THEMES } from '../themes'
import type { Assets } from './Assets'
import { pieceMatrix } from './Ground'

/** Draws a park: one instanced mesh per piece type. */
export class ParkMesh {
  readonly root = new Group()
  private assets: Assets
  constructor(assets: Assets) { this.assets = assets }

  show(park: Park) {
    this.clear()
    const types = new Map<string, Placed[]>()
    for (const p of park.pieces) types.set(p[0], [...types.get(p[0]) ?? [], p])
    for (const [type, placed] of types) {
      const mesh = new InstancedMesh(this.assets.pieces.get(type)!, this.assets.materials[THEMES[park.theme].texture], placed.length)
      placed.forEach((p, i) => mesh.setMatrixAt(i, pieceMatrix(p)))
      mesh.castShadow = mesh.receiveShadow = true
      this.root.add(mesh)
    }
  }
  private clear() {
    for (const mesh of this.root.children as InstancedMesh[]) mesh.dispose()
    this.root.clear()
  }
}
