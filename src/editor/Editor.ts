import { BoxGeometry, ConeGeometry, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, MOUSE, Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { PerspectiveCamera, Scene } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { icons } from '../game/icons'
import { readPark, shareUrl } from '../park'
import type { Park } from '../park'
import { PIECES } from '../pieces'
import type { Category } from '../pieces'
import { THEMES } from '../themes'
import { base } from '../world/Assets'
import type { Assets } from '../world/Assets'
import { pieceMatrix } from '../world/Ground'

export interface EditorActions { /** `box` when the box itself is new, not just the pieces. */ show(park: Park, box: boolean): void; save(park: Park): void; play(): void; exit(): void }
const GROUPS: Record<Category, string> = { ramps: 'Ramps', bowls: 'Bowls', rails: 'Rails', boxes: 'Boxes', props: 'Props' }

/** Click to place, right-click to erase, drag to look around. */
export class Editor {
  readonly root = document.createElement('section')
  park!: Park
  private act: EditorActions
  private camera: PerspectiveCamera
  private orbit: OrbitControls
  private canvas: HTMLCanvasElement
  private helpers = new Group()
  private cursor = new LineSegments(new EdgesGeometry(new BoxGeometry(1, 0.02, 1)), new LineBasicMaterial({ color: '#fff6dc' }))
  private ghost: Mesh
  private spawn = new Group()
  private assets: Assets
  private tool = 'ramp' // a piece type, 'erase' or 'spawn'
  private rot = 0
  private cell: [number, number] | null = null
  private undos: string[] = []
  private active = false
  private view?: { from: Vector3; to: Vector3 }
  private q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!

  constructor(parent: HTMLElement, canvas: HTMLCanvasElement, camera: PerspectiveCamera, scene: Scene, assets: Assets, act: EditorActions) {
    this.act = act; this.camera = camera; this.canvas = canvas; this.assets = assets
    this.orbit = new OrbitControls(camera, canvas)
    Object.assign(this.orbit, { enabled: false, enableDamping: true, maxPolarAngle: 1.35, minDistance: 3, maxDistance: 24 })
    this.orbit.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }
    this.ghost = new Mesh(assets.pieces.get('ramp'), new MeshStandardMaterial({ color: '#ffcc21', transparent: true, opacity: 0.55, depthWrite: false }))
    const arrow = new Mesh(new ConeGeometry(0.26, 0.5, 3), new MeshBasicMaterial({ color: '#3052ed' }))
    arrow.rotation.x = Math.PI / 2; arrow.scale.z = 0.25; arrow.position.y = 0.05; this.spawn.add(arrow)
    this.helpers.add(this.cursor, this.ghost, this.spawn); this.helpers.visible = false; scene.add(this.helpers)

    this.root.className = 'editor'; this.root.hidden = true
    this.root.innerHTML = `
      <header>
        <button class="plain" data-do="exit">${icons.left} Boxes</button>
        <input class="name" maxlength="24" aria-label="Name of this box" autocomplete="off" spellcheck="false">
        <select aria-label="Kind of box">${Object.entries(THEMES).map(([id, t]) => `<option value="${id}">${t.name} ${t.size[0]} × ${t.size[1]}</option>`).join('')}</select>
        <button class="tool" data-do="share">${icons.share}<span>Share</span></button>
        <button class="sticker" data-do="play">Skate it</button>
      </header>
      <p class="said" role="status" aria-live="polite"></p>
      <footer>
        <div class="tools"><button class="tool" data-do="rotate" title="R">${icons.rotate}<span>Turn</span></button><button class="tool" data-tool="erase" title="X or right-click">${icons.erase}<span>Erase</span></button><button class="tool" data-tool="spawn">${icons.spawn}<span>Start</span></button><button class="tool" data-do="undo" title="Ctrl+Z">${icons.undo}<span>Undo</span></button></div>
        <div class="palette">${Object.entries(GROUPS).map(([id, label]) => `<fieldset><legend>${label}</legend><div>${Object.entries(PIECES).filter(([, p]) => p.category === id).map(([type, p]) =>
          `<button data-tool="${type}" aria-label="${p.label}" title="${p.label}"><img src="${base}icons/${type}.png" width="64" height="64" alt="" loading="lazy" draggable="false"></button>`).join('')}</div></fieldset>`).join('')}</div>
      </footer>`
    parent.append(this.root)
    this.root.addEventListener('click', e => {
      const el = (e.target as Element).closest<HTMLElement>('[data-do],[data-tool]')
      if (el?.dataset.tool) this.pick(el.dataset.tool)
      else if (el) ({ exit: act.exit, play: act.play, share: () => void this.share(), rotate: () => this.rotate(), undo: () => this.undo() } as Record<string, () => void>)[el.dataset.do!]()
    })
    this.q('.name').addEventListener('change', () => { const name = this.q<HTMLInputElement>('.name').value; this.edit(p => { p.name = name }) })
    this.q('select').addEventListener('change', () => {
      const theme = this.q<HTMLSelectElement>('select').value, lost = this.park.pieces.length
      this.edit(p => { p.theme = theme }, true)
      if (this.park.pieces.length < lost) this.say(`${lost - this.park.pieces.length} pieces did not fit this box. Undo brings them back.`)
      this.frame()
    })

    let down: { x: number; y: number } | null = null
    canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; if (this.active) this.point(e) })
    canvas.addEventListener('pointermove', e => { if (this.active) this.point(e) })
    canvas.addEventListener('pointerleave', () => { this.cell = null; this.hint() })
    canvas.addEventListener('pointerup', e => {
      const still = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6
      down = null
      if (!this.active || !still) return
      this.point(e)
      if (e.button === 2) this.apply('erase'); else if (e.button === 0) this.apply(this.tool)
    })
    canvas.addEventListener('contextmenu', e => { if (this.active) e.preventDefault() })
    addEventListener('keydown', e => {
      if (!this.active || (e.target as Element).matches?.('input, select')) return
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); this.undo() }
      else if (e.ctrlKey || e.metaKey) return
      else if (e.code === 'KeyR') this.rotate()
      else if (e.code === 'KeyX' || e.code === 'Delete' || e.code === 'Backspace') this.apply('erase')
      else if (e.code === 'KeyP') { e.preventDefault(); act.play() }
    })
  }

  open(park: Park) {
    this.park = structuredClone(park); this.undos = []; this.view = undefined
    this.act.show(this.park, true)
    this.enter(); this.frame()
    this.say(matchMedia('(pointer: coarse)').matches ? 'Tap a tile to place a piece. Drag to look around.' : 'Click to place, right-click to erase, R to turn, drag to look around.')
  }
  /** Back from a test ride, with the camera where it was. */
  enter() {
    this.active = this.orbit.enabled = this.helpers.visible = true
    this.root.hidden = false
    if (this.view) { this.camera.position.copy(this.view.from); this.orbit.target.copy(this.view.to) }
    this.sync()
  }
  leave() {
    if (this.active) this.view = { from: this.camera.position.clone(), to: this.orbit.target.clone() }
    this.active = this.orbit.enabled = this.helpers.visible = false
    this.root.hidden = true
  }
  update() { this.orbit.update() }

  private frame() {
    const [w, d] = THEMES[this.park.theme].size, back = Math.max(1, 1.25 / this.camera.aspect)
    this.orbit.target.set(w / 2, 0, d / 2 + 0.7)
    this.camera.position.set(w / 2, w * 0.82 * back, d / 2 + w * 0.72 * back)
  }
  private sync() {
    const { park } = this
    this.q<HTMLInputElement>('.name').value = park.name; this.q<HTMLSelectElement>('select').value = park.theme
    this.spawn.position.set(park.spawn[0] + 0.5, 0.03, park.spawn[1] + 0.5); this.spawn.rotation.y = park.spawn[2] * Math.PI / 2
    this.q<HTMLButtonElement>('[data-do=undo]').disabled = !this.undos.length
    this.root.querySelectorAll<HTMLElement>('[data-tool]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.tool === this.tool)))
    this.hint()
  }
  private hint() {
    const c = this.cell
    this.cursor.visible = this.ghost.visible = !!c
    if (!c) return
    this.cursor.position.set(c[0] + 0.5, 0.04, c[1] + 0.5)
    this.cursor.material.color.set(this.tool === 'erase' ? '#ff541c' : '#fff6dc')
    this.ghost.visible = Object.hasOwn(PIECES, this.tool)
    if (this.ghost.visible) this.ghost.geometry = this.assets.pieces.get(this.tool)!
    this.ghost.matrixAutoUpdate = false; this.ghost.matrix.copy(pieceMatrix(['', c[0], c[1], this.rot]))
  }
  private pick(tool: string) { this.tool = tool; this.sync() }
  private rotate() { this.rot = (this.rot + 1) % 4; this.hint() }

  private point(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect(), ray = new Raycaster(), hit = new Vector3()
    ray.setFromCamera(new Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.camera)
    const [w, d] = THEMES[this.park.theme].size, on = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0)), hit)
    this.cell = on && hit.x >= 0 && hit.x < w && hit.z >= 0 && hit.z < d ? [Math.floor(hit.x), Math.floor(hit.z)] : null
    this.hint()
  }

  private apply(tool: string) {
    if (!this.cell) return
    const [x, z] = this.cell, here = this.park.pieces.find(p => p[1] === x && p[2] === z)
    if (tool === 'erase') { if (here) this.edit(p => { p.pieces = p.pieces.filter(q => q[1] !== x || q[2] !== z) }); return }
    if (tool === 'spawn') { this.edit(p => { p.spawn = [x, z, p.spawn[0] === x && p.spawn[1] === z ? (p.spawn[2] + 1) % 4 : p.spawn[2]] }); return }
    // The same piece again turns the one that is there, which is how you turn things on a touch screen.
    if (here?.[0] === tool && here[3] === this.rot) this.rot = (this.rot + 1) % 4
    this.edit(p => { p.pieces = [...p.pieces.filter(q => q[1] !== x || q[2] !== z), [tool, x, z, this.rot]] })
  }
  private edit(change: (park: Park) => void, theme = false) {
    this.undos.push(JSON.stringify(this.park)); if (this.undos.length > 200) this.undos.shift()
    const next = structuredClone(this.park); change(next)
    this.park = readPark(next)!
    this.act.show(this.park, theme); this.act.save(this.park); this.sync()
  }
  private undo() {
    const last = this.undos.pop()
    if (!last) return
    const theme = this.park.theme
    this.park = JSON.parse(last)
    this.act.show(this.park, theme !== this.park.theme); this.act.save(this.park); this.sync()
  }

  private async share() {
    const url = shareUrl(this.park)
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: this.park.name, url })
      else { await navigator.clipboard.writeText(url); this.say('Link copied. Anyone who opens it can skate this box.') }
    } catch (e) { if ((e as Error).name !== 'AbortError') prompt('Copy this link to share your box:', url) }
  }
  private said = 0
  say(text: string) {
    const el = this.q('.said'); el.textContent = text; el.classList.add('show')
    clearTimeout(this.said); this.said = window.setTimeout(() => el.classList.remove('show'), 5000)
  }
}
