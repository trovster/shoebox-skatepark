import './style.css'
import { NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { Editor } from './editor/Editor'
import { ChaseCamera } from './game/Camera'
import { Hud } from './game/Hud'
import { Input } from './game/Input'
import { Menu } from './game/Menu'
import type { Box, Choice } from './game/Menu'
import { IDLE, Rider } from './game/Rider'
import type { Pad } from './game/Rider'
import { RiderMesh } from './game/RiderMesh'
import { Sound } from './game/Sound'
import { TouchControls } from './game/TouchControls'
import { Score } from './game/Tricks'
import { GOALS } from './goals'
import { PARKS, decodePark, emptyPark, load, save, saveParks, savedParks } from './park'
import type { Park } from './park'
import { THEMES } from './themes'
import { loadAssets } from './world/Assets'
import type { Assets } from './world/Assets'
import { Ground } from './world/Ground'
import { ParkMesh } from './world/ParkMesh'
import { Shoebox } from './world/Shoebox'

// iOS home-screen apps under the translucent status bar can lay out one status bar short of the screen, leaving a strip at the
// bottom, and report it inconsistently. A full-screen app is the size of the screen, so when the window is full width, size the
// game from the screen (--app-h) instead of the viewport, as page content: iOS doesn't paint position: fixed in that strip.
if ((navigator as Navigator & { standalone?: boolean }).standalone) {
  const root = document.documentElement
  root.classList.add('standalone')
  const fit = () => {
    const short = Math.min(screen.width, screen.height), long = Math.max(screen.width, screen.height), w = root.clientWidth
    root.style.setProperty('--app-h', w === short ? `${long}px` : w === long ? `${short}px` : '100%')
  }
  new ResizeObserver(fit).observe(root)
  addEventListener('load', fit)
}

const STEP = 1 / 120, SESSION = 120
type Mode = 'title' | 'boxes' | 'ride' | 'edit'

class Game {
  mode: Mode = 'title'
  paused = false
  /** Riding a park from the editor: Esc goes back to building. */
  testing = false
  rider!: Rider
  ground!: Ground
  score = new Score()
  time: number | null = null
  readonly input = new Input()
  readonly chase = new ChaseCamera()
  private engine: WebGLRenderer
  private scene = new Scene()
  private assets: Assets
  private box: Shoebox
  private pieces: ParkMesh
  private mesh: RiderMesh
  private hud: Hud
  private menu: Menu
  private editor: Editor
  private sound?: Sound
  private boxes: Box[] = []
  private selected = 0
  private slot = 0
  private shared: Park | null
  private park = PARKS.trainer
  private choice: Choice = { person: 'character-skate-boy', ride: 'skateboard', timed: true, ...load<Partial<Choice>>('choice', {}) }
  private muted = load('muted', false)
  private over = false
  private last = 0
  private owed = 0

  constructor(app: HTMLElement, canvas: HTMLCanvasElement, assets: Assets) {
    this.assets = assets
    const small = matchMedia('(pointer: coarse)').matches
    this.engine = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.engine.setPixelRatio(Math.min(devicePixelRatio, small ? 1.75 : 2))
    this.engine.shadowMap.enabled = true; this.engine.shadowMap.type = PCFShadowMap
    this.engine.toneMapping = NeutralToneMapping; this.engine.toneMappingExposure = 1.05
    this.box = new Shoebox(this.scene, assets, small ? 1024 : 2048)
    this.pieces = new ParkMesh(assets); this.mesh = new RiderMesh(assets)
    this.scene.add(this.pieces.root, this.mesh.root)
    this.hud = new Hud(app); new TouchControls(app, this.input)
    this.menu = new Menu(app, {
      title: () => this.title(), boxes: () => this.shelf(), select: i => this.shelf(i), choose: c => this.choose(c),
      start: () => this.start(this.boxes[this.selected].park), edit: () => this.build(), create: () => this.create(), remove: () => this.remove(),
      resume: () => this.pause(false), restart: () => this.start(this.park), leave: () => this.leave(), pause: () => this.pause(true), mute: () => this.mute(),
    })
    this.editor = new Editor(app, canvas, this.camera, this.scene, assets, {
      show: (park, box) => { if (box) this.box.show(THEMES[park.theme], 0, 0); this.pieces.show(this.park = park) }, save: park => this.keep(park),
      play: () => this.test(), exit: () => { this.editor.leave(); this.shelf() },
    })
    this.menu.muted(this.muted)
    this.mesh.choose(this.choice.person, this.choice.ride)
    this.shared = location.hash.startsWith('#park=') ? decodePark(location.hash.slice(6)) : null
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.resize()
    if (this.shared) this.shelf(Object.keys(PARKS).length); else this.title()
    this.engine.setAnimationLoop(t => this.frame(t))
    // Sound can only start inside a tap or key press.
    const wake = () => { this.sound ??= new Sound(this.muted) }
    addEventListener('hashchange', () => location.reload()) // a share link pasted into an open game
    addEventListener('pointerup', wake, { once: true }); addEventListener('keydown', wake, { once: true })
  }
  get camera(): PerspectiveCamera { return this.chase.camera }

  // Screens ----------------------------------------------------------------------------------------------------------------

  private setMode(mode: Mode) {
    this.mode = mode; this.paused = false
    document.body.dataset.mode = mode; delete document.body.dataset.paused
    this.input.enabled = mode === 'ride'; this.input.clear()
    this.mesh.root.visible = mode !== 'edit'
    this.resize()
  }
  private show(park: Park, stars = 0, goals = 0) {
    this.park = park
    this.box.show(THEMES[park.theme], stars, goals); this.pieces.show(park)
    this.ground = new Ground(park, this.assets.shapes)
    this.spawn()
  }
  private spawn() {
    this.rider = new Rider(this.ground, this.park.spawn, this.choice.ride)
    this.mesh.update(this.rider, 0, false, 0, true)
  }
  private title() {
    this.setMode('title'); this.show(PARKS.trainer, this.list()[0].done.length, GOALS.trainer.length)
    // The demo rider goes from pipe to pipe down the clear lane.
    this.rider.pos.set(1.5, 0, 1.5); this.rider.speed = 4
    this.menu.show('title')
  }
  private list(): Box[] {
    const best = load<Record<string, number>>('best', {}), done = load<Record<string, string[]>>('goals', {})
    const box = (key: string, park: Park, kind: Box['kind']): Box => ({ key, park, kind, best: Number(best[key]) || 0, goals: kind === 'built-in' ? GOALS[key] : [], done: Array.isArray(done[key]) ? done[key] : [] })
    return [
      ...Object.entries(PARKS).map(([key, park]) => box(key, park, 'built-in')),
      ...this.shared ? [box('shared:' + this.shared.name, this.shared, 'shared')] : [],
      ...savedParks().map(park => box('mine:' + park.name, park, 'mine')),
    ]
  }
  private shelf(select = this.selected) {
    this.boxes = this.list(); this.selected = Math.min(select, this.boxes.length - 1)
    const box = this.boxes[this.selected]
    this.setMode('boxes'); this.show(box.park, box.done.length, box.goals.length)
    this.menu.shelf(this.boxes, this.selected, this.choice); this.menu.show('boxes')
  }
  private choose(c: Partial<Choice>) {
    Object.assign(this.choice, c); save('choice', this.choice)
    this.mesh.choose(this.choice.person, this.choice.ride); this.rider.ride = this.choice.ride
  }
  private mute() { this.muted = !this.muted; save('muted', this.muted); this.sound?.mute(this.muted); this.menu.muted(this.muted) }

  // Riding -----------------------------------------------------------------------------------------------------------------

  private start(park: Park) {
    this.sound ??= new Sound(this.muted)
    this.sound.surface(THEMES[park.theme].floor === 'floor-wood')
    this.menu.show(null)
    const box = this.current
    this.show(park, box?.done.length ?? 0, box?.goals.length ?? 0)
    this.score = new Score(); this.over = false
    this.time = this.choice.timed && !this.testing ? SESSION : null
    this.setMode('ride')
    this.hud.reset(this.time === null ? null : box?.best ?? 0)
    this.chase.snap(this.rider)
  }
  /** The box on the shelf that is being ridden; none while testing a build. */
  private get current(): Box | undefined { return this.testing ? undefined : this.boxes[this.selected] }

  private pause(on: boolean) {
    if (this.mode !== 'ride' || this.over) return
    this.paused = on; this.input.clear(); this.input.enabled = !on
    document.body.toggleAttribute('data-paused', on)
    if (on) this.menu.pause(this.current ?? { key: '', park: this.park, kind: 'mine', best: 0, goals: [], done: [] }, this.testing ? 'Back to building' : 'Boxes')
    else this.menu.show(null)
  }
  private leave() {
    this.menu.show(null)
    if (!this.testing) return this.shelf()
    this.testing = false
    this.setMode('edit'); this.editor.enter()
  }

  private events() {
    for (const e of this.rider.events.splice(0)) {
      this.sound?.play(e)
      const said = this.score.take(e)
      if (e.type === 'bail') this.hud.call(e.why === 'crash' ? 'Slam!' : 'Bail!', 'bad')
      if (said && 'banked' in said && said.banked >= 100) {
        this.hud.call('+' + said.banked.toLocaleString('en-GB'), 'good')
        this.sound?.chime(said.banked > 1500 ? [0, 4, 7, 12] : [0, 7])
        if (said.banked > 1500) this.mesh.celebrate()
      }
      if (e.type === 'settle') this.goals()
    }
  }
  private goals() {
    const box = this.current
    if (!box) return
    const won = box.goals.filter(g => !box.done.includes(g.id) && (!g.session || this.time !== null) && g.done(this.score.stats))
    if (!won.length) return
    box.done.push(...won.map(g => g.id))
    save('goals', { ...load<Record<string, string[]>>('goals', {}), [box.key]: box.done })
    for (const g of won) this.hud.goal(g)
    this.box.setStars(box.done.length, box.goals.length)
    this.sound?.chime([0, 4, 7, 12, 16], 0.14)
  }
  private finish() {
    this.over = true; this.input.enabled = false; this.input.clear()
    document.body.toggleAttribute('data-paused', true)
    const box = this.current!, record = this.score.total > box.best
    if (record) { box.best = this.score.total; save('best', { ...load<Record<string, number>>('best', {}), [box.key]: box.best }) }
    this.menu.results(box, this.score.total, record, 'Boxes')
  }

  // Building ---------------------------------------------------------------------------------------------------------------

  /** Your own boxes open as they are; a built-in or shared one opens as a copy. */
  private build() {
    const box = this.boxes[this.selected], mine = savedParks()
    const own = box.kind === 'mine'
    this.slot = own ? this.selected - (this.boxes.length - mine.length) : mine.length
    this.edit(own ? box.park : { ...box.park, name: this.unique(box.park.name, mine) })
  }
  private create() { const mine = savedParks(); this.slot = mine.length; this.edit(emptyPark('trainer', this.unique('My box', mine))) }
  private unique(name: string, mine: Park[]) {
    const taken = new Set([...Object.values(PARKS), ...mine].map(p => p.name))
    let n = 1, full = name
    while (taken.has(full)) full = `${name.slice(0, 20)} ${++n}`
    return full
  }
  private edit(park: Park) { this.menu.show(null); this.setMode('edit'); this.editor.open(park) }
  private keep(park: Park) {
    const mine = savedParks(); mine[this.slot] = park
    if (!saveParks(mine)) this.editor.say('This browser would not save your box. Use Share to keep a link to it.')
    this.selected = this.list().length - mine.length + this.slot
  }
  private remove() {
    const mine = savedParks(), at = this.selected - (this.boxes.length - mine.length)
    if (at < 0 || !confirm(`Throw “${mine[at].name}” away? This cannot be undone.`)) return
    mine.splice(at, 1); saveParks(mine); this.shelf(0)
  }
  private test() { this.testing = true; this.editor.leave(); this.start(this.editor.park) }

  // Frame ------------------------------------------------------------------------------------------------------------------

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.engine.domElement
    if (!w || !h) return
    this.engine.setSize(w, h, false)
    this.camera.aspect = w / h
    // On the title and shelf the box stands clear of the logo and cards.
    const wide = w > h, x = this.mode === 'title' && wide ? -0.2 : 0, y = this.mode === 'title' ? (wide ? 0 : -0.13) : this.mode === 'boxes' ? (wide ? 0.2 : 0.24) : 0
    if (x || y) this.camera.setViewOffset(w, h, w * x, h * y, w, h); else this.camera.clearViewOffset()
    this.camera.updateProjectionMatrix()
  }

  /** The title demo: pipe to pipe, with a different trick each time. */
  private demo(): Pad {
    const r = this.rider, n = Math.floor(performance.now() / 2300) % 4
    if (r.state !== 'air') return { ...IDLE, push: true, jump: r.up.y < 0.97 }
    return { ...IDLE, flip: n === 0 && r.air > 0.05 && r.air < 0.1, grab: n !== 0 && r.air > 0.1 && r.air < 0.75, steer: n === 2 && r.spin > -165 ? 1 : 0 }
  }

  private frame(now: number) {
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0); this.last = now
    this.input.poll()
    if (this.input.consume('mute')) this.mute()
    if (this.mode === 'ride' && !this.over) {
      if (this.input.consume('pause')) { if (this.testing) this.leave(); else this.pause(!this.paused) }
      if (this.input.consume('reset')) { this.rider.reset(); this.score.take({ type: 'bail', why: 'crash' }); this.mesh.update(this.rider, 0, false, 0, true) }
    }
    if (this.mode === 'edit') this.editor.update()
    else if (!this.paused) {
      const live = this.mode === 'ride', pad = live ? this.over ? { ...IDLE, brake: true } : this.input.pad : this.mode === 'title' ? this.demo() : IDLE
      for (this.owed += dt; this.owed >= STEP; this.owed -= STEP) {
        const was = this.rider.state
        this.rider.step(STEP, pad)
        if (was === 'bail' && this.rider.state !== 'bail') this.mesh.update(this.rider, 0, false, 0, true)
      }
      if (live) {
        this.events()
        if (this.time !== null && !this.over && (this.time -= dt) <= 0 && (this.rider.state === 'roll' && !this.score.combo.length || this.time < -8)) this.finish()
        this.hud.update(this.score, this.time)
        this.chase.update(this.rider, dt)
      } else this.rider.events = []
      this.mesh.update(this.rider, dt, pad.push, pad.steer)
    }
    this.sound?.update(this.mode === 'ride' && !this.paused && !this.over ? this.rider : null)
    if (this.mode === 'title' || this.mode === 'boxes') this.stand(now / 1000)
    this.box.update(now / 1000, this.camera, this.mode === 'ride' || this.mode === 'edit')
    this.engine.render(this.scene, this.camera)
  }

  /** The three-quarter view from the key art, drifting slightly. */
  private stand(t: number) {
    const [w, d] = THEMES[this.park.theme].size, far = Math.hypot(w, d) * (this.mode === 'boxes' ? 1.25 : 1) * (this.camera.aspect > 1 ? Math.max(1.02, 1.75 / this.camera.aspect) : 1.1 / this.camera.aspect ** 0.8), a = 0.5 + Math.sin(t * 0.16) * 0.12
    this.camera.position.set(w / 2 - Math.sin(a) * far * 0.9, far * 0.56, d / 2 + Math.cos(a) * far * 0.9)
    this.camera.lookAt(w / 2, 0.5, d / 2)
  }
}

/** Fill the splash's loading bar, then fade it. */
function dismissSplash() {
  document.getElementById('splash-fill')!.style.width = '100%'
  const splash = document.getElementById('splash')!
  setTimeout(() => { splash.classList.add('done'); setTimeout(() => splash.remove(), 500) }, 200)
}

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = '<canvas id="park" aria-label="The skatepark"></canvas>'
try {
  const [assets] = await Promise.all([
    loadAssets(done => { document.getElementById('splash-fill')!.style.width = done * 90 + '%' }),
    document.fonts.load('900 italic 20px Inter'), document.fonts.load('700 italic 20px Inter'),
  ])
  const game = new Game(app, app.querySelector('canvas')!, assets)
  if (import.meta.env.DEV) Object.assign(window, { game })
} catch (error) {
  app.innerHTML = '<p class="boot"><b>The box won’t open.</b> Shoebox Skatepark needs WebGL and a connection the first time. Turn on graphics acceleration, then reload.</p>'
  console.error(error)
}
dismissSplash()

// Offline: sw.js (emitted by the build) precaches the whole game. Needs https or localhost.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
