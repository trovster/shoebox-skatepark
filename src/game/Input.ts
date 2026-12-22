import type { Pad } from './Rider'

export type Control = 'left' | 'right' | 'push' | 'brake' | 'jump' | 'flip' | 'grab' | 'grind' | 'reset' | 'pause' | 'mute'
const KEYS: Record<string, Control> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'push', KeyW: 'push', ArrowDown: 'brake', KeyS: 'brake',
  Space: 'jump', KeyJ: 'flip', KeyZ: 'flip', KeyK: 'grab', KeyX: 'grab', KeyL: 'grind', KeyC: 'grind',
  KeyR: 'reset', KeyP: 'pause', Escape: 'pause', KeyM: 'mute',
}
/** Standard gamepad buttons: A jump, X flip, B grab, Y grind, Start pause, Select reset, then the d-pad. */
const BUTTONS: Record<number, Control> = { 0: 'jump', 2: 'flip', 1: 'grab', 3: 'grind', 9: 'pause', 8: 'reset', 12: 'push', 13: 'brake', 14: 'left', 15: 'right' }

/** Keys, pointers and the gamepad are separate sources, so releasing one never releases another. */
export class Input {
  private held = new Map<Control, Set<string>>()
  private actions = new Set<Control>()
  /** Off in menus and the editor, which have keys of their own; Escape still gets you out of the pause screen. */
  enabled = false

  constructor(listen = true) {
    if (!listen) return
    addEventListener('keydown', e => {
      const c = KEYS[e.code]
      if (!c || (!this.enabled && e.code !== 'Escape') || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      if (!e.repeat) this.press(c, 'key:' + e.code)
    })
    addEventListener('keyup', e => { const c = KEYS[e.code]; if (c) this.release(c, 'key:' + e.code) })
    addEventListener('blur', () => this.clear())
    document.addEventListener('visibilitychange', () => document.hidden && this.clear())
  }

  bind(el: HTMLElement, control: Control) {
    el.style.touchAction = 'none'
    const up = (e: PointerEvent) => {
      this.release(control, 'ptr:' + e.pointerId)
      el.classList.toggle('pressed', this.isHeld(control))
    }
    el.addEventListener('pointerdown', e => {
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      this.press(control, 'ptr:' + e.pointerId)
      el.classList.add('pressed')
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(type, up)
    el.addEventListener('contextmenu', e => e.preventDefault())
  }
  press(c: Control, source: string) {
    if (!this.isHeld(c)) this.actions.add(c)
    let set = this.held.get(c)
    if (!set) this.held.set(c, set = new Set())
    set.add(source)
  }
  release(c: Control, source: string) { this.held.get(c)?.delete(source) }
  isHeld(c: Control) { return (this.held.get(c)?.size ?? 0) > 0 }
  consume(c: Control) { const pressed = this.actions.has(c); this.actions.delete(c); return pressed }
  clear() {
    this.held.clear(); this.actions.clear()
    if (typeof document !== 'undefined') document.querySelectorAll('.pressed').forEach(el => el.classList.remove('pressed'))
  }

  /** Call once a frame: gamepads have no events. */
  poll(pads: readonly (Pick<Gamepad, 'buttons' | 'axes'> | null)[] = navigator.getGamepads?.() ?? []) {
    const down = new Set<Control>()
    for (const pad of pads) {
      if (!pad) continue
      for (const [i, c] of Object.entries(BUTTONS)) if (pad.buttons[+i]?.pressed) down.add(c)
      const [x = 0, y = 0] = pad.axes
      if (x < -0.4) down.add('left'); if (x > 0.4) down.add('right')
      if (y < -0.5) down.add('push'); if (y > 0.5) down.add('brake')
    }
    for (const c of new Set(Object.values(BUTTONS))) {
      if (!down.has(c)) this.release(c, 'pad')
      else if (!this.held.get(c)?.has('pad')) this.press(c, 'pad')
    }
  }
  /** Read once a frame. A tap that came and went between two frames still counts. */
  get pad(): Pad {
    const on = (c: Control) => this.consume(c) || this.isHeld(c)
    return {
      steer: Number(this.isHeld('right')) - Number(this.isHeld('left')), push: this.isHeld('push'), brake: this.isHeld('brake'),
      jump: on('jump'), flip: on('flip'), grab: on('grab'), grind: on('grind'),
    }
  }
}
