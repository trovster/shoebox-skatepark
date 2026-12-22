import {
  AmbientLight, BoxGeometry, BufferGeometry, CanvasTexture, Color, DirectionalLight, ExtrudeGeometry, Float32BufferAttribute, Fog, Group, HemisphereLight,
  InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Points, PointsMaterial, RepeatWrapping, SRGBColorSpace, Shape, Vector2, Vector3,
} from 'three'
import type { Camera, Material, Object3D, Scene } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { THEMES } from '../themes'
import type { Theme } from '../themes'
import { base } from './Assets'
import type { Assets } from './Assets'

export const INK = '#10132f', CREAM = '#fff6dc', YELLOW = '#ffcc21'
const HEIGHT = 1.9, THICK = 0.09, LOW = 0.16
const FACE = '900 italic'

/** The bedroom things around the box, modelled for the game (scripts/props.py): where each stands on the floor beside a w × d box. */
const PROPS: Record<string, (w: number, d: number) => { at: [number, number, number]; turn: number }> = {
  trainer: (w, d) => ({ at: [w + 4.4, 0, d * 0.1 - 1.2], turn: -0.5 }),
  boot: (w, d) => ({ at: [w + 4.75, 0, d * 0.1 - 0.45], turn: -0.45 }),
  bow: (w, d) => ({ at: [w + 1.5, 0, d + 1.1], turn: -0.35 }),
  pencil: (w, d) => ({ at: [w * 0.6, 0, d + 2.6], turn: 0.2 }),
  bed: (w) => ({ at: [w * 0.42, 0, -4.6], turn: 0 }),
}

/** A canvas drawn at `scale` pixels per tile. */
function paint(w: number, h: number, scale: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w * scale; canvas.height = h * scale
  const c = canvas.getContext('2d')!
  c.scale(scale, scale); draw(c)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace; map.anisotropy = 8
  return map
}

/** The retail sticker on the end of the box: name, barcode, and a star for each goal. */
function sticker(name: string, stars: number, goals: number) {
  return paint(2.4, 1.1, 200, c => {
    c.fillStyle = CREAM; c.beginPath(); c.roundRect(0, 0, 2.4, 1.1, 0.09); c.fill()
    c.fillStyle = INK
    c.font = `${FACE} 0.3px Inter`; c.fillText(name.toUpperCase(), 0.14, 0.38, 2.1)
    let x = 0.14
    for (let i = 0; x < 1.05; i++) { const bar = [0.02, 0.05, 0.03, 0.02, 0.06][i * 7 % 5]; c.fillRect(x, 0.52, bar, 0.44); x += bar + [0.03, 0.02, 0.04][i % 3] }
    for (let i = 0; i < goals; i++) star(c, 1.32 + i * 0.22, 0.75, 0.105, i < stars)
  })
}
function star(c: CanvasRenderingContext2D, x: number, y: number, r: number, full: boolean) {
  c.beginPath()
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? r * 0.48 : r; c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d) }
  c.closePath(); c.lineWidth = 0.022; c.lineJoin = 'round'; c.strokeStyle = INK
  if (full) { c.fillStyle = YELLOW; c.fill() }
  c.stroke()
}

const speck = () => paint(1, 1, 32, c => {
  const g = c.createRadialGradient(0.5, 0.5, 0, 0.5, 0.5, 0.5)
  g.addColorStop(0, '#fff'); g.addColorStop(1, '#fff0'); c.fillStyle = g; c.fillRect(0, 0, 1, 1)
})
const boards = () => paint(4, 4, 128, c => {
  // Dark floorboards, four to a repeat, with a little grain.
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 4; i++) {
    c.fillStyle = `hsl(${14 + rnd() * 8} ${46 + rnd() * 10}% ${19 + rnd() * 5}%)`; c.fillRect(0, i, 4, 1)
    for (let g = 0; g < 26; g++) { c.fillStyle = `hsl(12 50% ${rnd() * 30}% / .13)`; c.fillRect(rnd() * 4 - 1, i + rnd(), 1 + rnd() * 3, 0.012 + rnd() * 0.03) }
    c.fillStyle = '#0a0512'; c.fillRect(0, i, 4, 0.025); c.fillRect(rnd() * 4, i, 0.025, 1)
  }
})

/** The open box, the dark under the bed, and the low sun that gets in from the side. */
export class Shoebox {
  readonly root = new Group()
  readonly sun = new DirectionalLight('#fff', 3.5)
  private assets: Assets
  private box = new Group()
  private walls: { high: Object3D; out: Vector3; at: Vector3 }[] = []
  private tiles?: InstancedMesh
  private label?: Mesh<PlaneGeometry, MeshStandardMaterial>
  private props = new Map<string, Promise<Object3D | null>>()
  private wanted: string[] = []
  /** The lid and the props round the box: anything that could end up between the camera and the park. */
  private scenery: Object3D[] = []
  private bed = new Mesh(new BoxGeometry(60, 0.6, 26), new MeshStandardMaterial({ color: '#17163a', roughness: 1 }))
  private theme = THEMES.trainer
  private motes: Points
  private rim = new DirectionalLight('#7f8dff', 0.7)

  constructor(scene: Scene, assets: Assets, shadow: number) {
    this.assets = assets
    scene.background = new Color('#0b0d26'); scene.fog = new Fog('#0b0d26', 20, 46)
    const s = this.sun.shadow
    this.sun.castShadow = true; s.mapSize.set(shadow, shadow); s.bias = -0.0004; s.normalBias = 0.02; s.radius = 4
    const floor = new MeshStandardMaterial({ map: boards(), roughness: 0.55 })
    floor.map!.wrapS = floor.map!.wrapT = RepeatWrapping; floor.map!.repeat.set(9, 9)
    const ground = new Mesh(new PlaneGeometry(90, 90), floor)
    ground.rotation.x = -Math.PI / 2; ground.position.set(6, -THICK, 4); ground.receiveShadow = true
    // The underside of the bed: never seen whole, but it keeps the top of the frame dark.
    this.bed.position.set(6, 13, -9)
    const dust = new Float32Array(420).map(() => Math.random())
    this.motes = new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(dust, 3)), new PointsMaterial({ color: '#ffdca6', size: 0.04, map: speck(), transparent: true, opacity: 0.6, depthWrite: false }))
    this.root.add(ground, this.bed, this.box, this.motes, this.sun, this.sun.target, this.rim, this.rim.target, new HemisphereLight('#b9c0ff', '#a06a52', 1.9), new AmbientLight('#8d8fd0', 0.5))
    scene.add(this.root)
  }

  show(theme: Theme, stars: number, goals: number) {
    this.theme = theme
    this.tiles?.removeFromParent(); this.tiles?.dispose() // its geometry and material belong to the assets
    this.label?.material.map?.dispose()
    this.box.traverse(o => { if (o instanceof Mesh) { o.geometry.dispose(); for (const m of [o.material].flat() as Material[]) m.dispose() } })
    this.box.clear(); this.walls = []
    const [w, d] = theme.size, t = THICK

    // The floor of the park: one tile model, laid across the whole box.
    // Alternate tiles are a shade darker, which gives you something to judge speed by. Loose boards are pressed nearly flat.
    const tiles = this.tiles = new InstancedMesh(this.assets.pieces.get(theme.floor)!, this.assets.materials[theme.texture], w * d), m = new Matrix4(), tint = new Color()
    for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) {
      tiles.setMatrixAt(x * d + z, m.makeScale(1, 0.25, 1).setPosition(x + 0.5, theme.floor === 'floor-wood' ? -0.006 : 0, z + 0.5))
      tiles.setColorAt(x * d + z, tint.setRGB(...theme.tint).multiplyScalar((x + z) % 2 ? 0.93 : 1))
    }
    tiles.receiveShadow = true
    this.box.add(tiles)

    // Four cardboard walls. Each has a low strip that is always there and a tall part that hides when the camera is outside it.
    const lining = new MeshStandardMaterial({ color: theme.lining, roughness: 0.95 }), card = new MeshStandardMaterial({ color: theme.card, roughness: 0.6 }), rim = new MeshStandardMaterial({ color: '#d9ab74', roughness: 1 })
    const wall = (length: number, x: number, z: number, turn: number, notch: boolean) => {
      const g = new Group(); g.position.set(x, 0, z); g.rotation.y = turn
      const slab = (y0: number, y1: number, cut: boolean) => {
        const s = new Shape([[-length / 2 - t, y0], [length / 2 + t, y0], [length / 2 + t, y1]].map(([a, b]) => new Vector2(a, b)))
        if (cut) { s.lineTo(0.62, y1); s.absarc(0, y1, 0.62, 0, Math.PI, true) }
        s.lineTo(-length / 2 - t, y1); s.closePath()
        const mesh = new Mesh(split(new ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 20 })), [card, lining, rim])
        mesh.castShadow = mesh.receiveShadow = true
        g.add(mesh)
        return mesh
      }
      slab(-t, LOW, false)
      const high = slab(LOW, HEIGHT, notch)
      this.box.add(g)
      this.walls.push({ high, out: new Vector3(Math.sin(turn), 0, Math.cos(turn)), at: g.position })
      return high
    }
    // Local +z faces out of the box.
    const front = wall(w, w / 2, d, 0, false)
    wall(w, w / 2, 0, Math.PI, false); wall(d, w, d / 2, Math.PI / 2, true); wall(d, 0, d / 2, -Math.PI / 2, true)
    for (const o of this.walls) o.out.round()

    this.label = new Mesh(new PlaneGeometry(2.4, 1.1), new MeshStandardMaterial({ roughness: 0.7 }))
    this.label.position.set(-w / 2 + 1.7, HEIGHT * 0.52, t + 0.006)
    front.add(this.label); this.setStars(stars, goals)

    const lid = this.lid(theme, card, lining, rim)
    this.box.add(lid); this.scenery = [lid]
    if (theme.ribbon) {
      const ribbon = new MeshStandardMaterial({ color: theme.ribbon, roughness: 0.4 })
      for (const { high } of this.walls) { const band = new Mesh(new BoxGeometry(0.55, HEIGHT - LOW, 0.02), ribbon); band.position.set(high === front ? w * 0.18 : 1.6, (HEIGHT + LOW) / 2, t + 0.012); high.add(band) }
    }

    this.sun.color.set(theme.sun)
    this.sun.position.set(w / 2 + 6.5, 12, d / 2 + 5.5); this.sun.target.position.set(w / 2, 0, d / 2)
    this.rim.position.set(-6, 6, -4); this.rim.target.position.set(w / 2, 0, d / 2)
    const c = this.sun.shadow.camera, r = Math.hypot(w, d) / 2 + 3
    c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 34; c.updateProjectionMatrix()
    this.motes.position.set(-1, 0.2, -1); this.motes.scale.set(w + 4, 4, d + 3)
    this.placeProps([theme.prop, 'pencil', 'bed'], w, d)
  }

  setStars(stars: number, goals: number) {
    const mat = this.label!.material
    mat.map?.dispose(); mat.map = sticker(this.theme.name, stars, goals); mat.needsUpdate = true
  }

  /** The lid stands on the front edge of its rim and leans on the top of the back wall. */
  private lid(theme: Theme, card: Material, lining: Material, rim: Material) {
    const [w, d] = theme.size, lid = new Group(), h = d * 0.72, lip = 0.55, lean = 0.3
    const add = (x: number, y: number, z: number, a: number, b: number, c: number) => {
      const mesh = new Mesh(new BoxGeometry(a, b, c), [rim, rim, rim, rim, lining, card]); mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; lid.add(mesh)
    }
    add(0, h / 2, 0, w * 0.96, h, THICK)
    for (const y of [0, h]) add(0, y, lip / 2, w * 0.96, THICK, lip)
    for (const x of [-w * 0.48, w * 0.48]) add(x, h / 2, lip / 2, THICK, h, lip)
    const sin = Math.sin(lean), cos = Math.cos(lean), y = lip * sin + THICK * (cos / 2 - 1), up = (HEIGHT - y + lip * sin) / cos
    lid.position.set(w * 0.46, y, -THICK - 0.01 - lip * cos - up * sin); lid.rotation.x = lean
    return lid
  }

  private placeProps(names: string[], w: number, d: number) {
    this.wanted = names
    for (const name of names) if (!this.props.has(name)) this.props.set(name, new GLTFLoader().loadAsync(`${base}models/props/${name}.glb`).then(({ scene }) => {
      scene.traverse(o => { if (o instanceof Mesh) o.castShadow = o.receiveShadow = true })
      this.root.add(scene)
      return scene
    }, () => null)) // scenery: the game is fine without it
    for (const [name, loading] of this.props) void loading.then(o => {
      if (!o || this.theme.size[0] !== w) return
      const { at, turn } = PROPS[name](w, d)
      o.position.set(at[0], -THICK, at[2]); o.rotation.y = turn; o.visible = this.wanted.includes(name)
      if (o.visible && !this.scenery.includes(o)) this.scenery.push(o)
    })
  }

  /** Riding and building, walls and scenery between the camera and the park drop away, like a dolls' house. */
  update(time: number, camera: Camera, cutaway: boolean) {
    const [w, d] = this.theme.size, { x, y, z } = camera.position, outside = cutaway && (x < 0 || x > w || z < 0 || z > d)
    for (const o of this.scenery) o.visible = !outside || (x - w / 2) * (o.position.x - w / 2) + (z - d / 2) * (o.position.z - d / 2) < 0
    this.bed.visible = y < 12
    for (const { high, at, out } of this.walls) high.visible = !cutaway || camera.position.clone().sub(at).dot(out) < 0
    this.motes.position.y = 0.2 + Math.sin(time * 0.12) * 0.25; this.motes.rotation.y = Math.sin(time * 0.05) * 0.04
  }
}

/** ExtrudeGeometry has faces and sides: split the faces so the outside is printed card and the inside bare lining. */
function split(g: ExtrudeGeometry) {
  const n = g.getAttribute('normal'), kinds = Array.from({ length: n.count / 3 }, (_, i) => n.getZ(i * 3) > 0.5 ? 0 : n.getZ(i * 3) < -0.5 ? 1 : 2)
  g.clearGroups()
  kinds.forEach((k, i) => { const last = g.groups.at(-1); if (last?.materialIndex === k) last.count += 3; else g.addGroup(i * 3, 3, k) })
  return g
}
