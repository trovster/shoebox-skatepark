import type { Goal } from '../goals'
import type { Park } from '../park'
import { THEMES } from '../themes'
import type { Person } from '../world/Assets'
import { base } from '../world/Assets'
import { fmt } from './Hud'
import { icons, stars } from './icons'
import type { Ride } from './Tricks'

export interface Box { key: string; park: Park; kind: 'built-in' | 'mine' | 'shared'; best: number; goals: Goal[]; done: string[] }
export interface Choice { person: Person; ride: Ride; timed: boolean }
export interface Actions {
  boxes(): void; title(): void; select(index: number): void; choose(choice: Partial<Choice>): void
  start(): void; edit(): void; create(): void; remove(): void
  resume(): void; restart(): void; leave(): void; pause(): void; mute(): void
}
type Screen = 'title' | 'boxes' | 'pause' | 'results' | null

/** Title, box shelf, pause and results. */
export class Menu {
  private root = document.createElement('div')
  private q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!

  constructor(parent: HTMLElement, act: Actions) {
    this.root.className = 'menus'
    const option = (name: string, value: string, label: string, icon?: string) =>
      `<label><input type="radio" name="${name}" value="${value}"><span>${icon ? `<img src="${base}icons/${icon}.png" width="40" height="40" alt="">` : ''}${label}</span></label>`
    this.root.innerHTML = `
      <nav class="toolbar"><button data-do="mute" aria-label="Mute sound" aria-pressed="false">${icons.sound}</button><button data-do="pause" class="only-ride" aria-label="Pause">${icons.pause}</button></nav>
      <section class="screen title" data-screen="title">
        <h1><img src="${base}ui/logo-tagline.svg" width="1655" height="1520" alt="Shoebox Skatepark. The tiniest place to land your biggest tricks."></h1>
        <div class="actions"><button class="sticker" data-do="boxes">Pick a box</button><button class="sticker quiet" data-do="create">Build your own</button></div>
      </section>
      <section class="screen boxes" data-screen="boxes" aria-label="Pick a box">
        <header><button class="plain" data-do="title">${icons.left} Title</button><h2>Pick a box</h2></header>
        <div class="shelf" role="group" aria-label="Boxes"></div>
        <div class="setup">
          <div class="goals"></div>
          <div class="choices">
            <fieldset><legend>Rider</legend><div>${option('person', 'character-skate-boy', 'Red cap', 'character-skate-boy')}${option('person', 'character-skate-girl', 'Top knot', 'character-skate-girl')}</div></fieldset>
            <fieldset><legend>Ride</legend><div>${option('ride', 'skateboard', 'Skateboard', 'skateboard')}${option('ride', 'scooter', 'Scooter', 'scooter')}</div></fieldset>
            <fieldset><legend>Mode</legend><div>${option('mode', 'session', '2-minute session')}${option('mode', 'free', 'Free skate')}</div></fieldset>
            <div class="go"><button class="sticker" data-do="start">Drop in</button><button class="plain" data-do="edit">${icons.edit}<span></span></button><button class="plain remove" data-do="remove">${icons.erase} Bin it</button></div>
          </div>
        </div>
      </section>
      <section class="screen sheet" data-screen="pause" aria-label="Paused"><div>
        <h2>Paused</h2><div class="goals"></div>
        <button class="sticker" data-do="resume">Keep skating</button>
        <div class="row"><button class="plain" data-do="restart">${icons.restart} Start again</button><button class="plain" data-do="leave">${icons.left} <span></span></button></div>
        <dl class="keys"><dt>↑ ↓ ← →</dt><dd>push, brake, steer, spin</dd><dt>Space</dt><dd>hold, let go to pop</dd><dt>J</dt><dd>flip</dd><dt>K</dt><dd>grab</dd><dt>L</dt><dd>hold to grind</dd></dl>
      </div></section>
      <section class="screen sheet" data-screen="results" aria-label="Session over"><div>
        <h2></h2><p class="final"></p><p class="note"></p><div class="goals"></div>
        <button class="sticker" data-do="restart">Go again</button>
        <div class="row"><button class="plain" data-do="leave">${icons.left} <span></span></button></div>
      </div></section>`
    parent.append(this.root)
    this.root.addEventListener('click', e => {
      const el = (e.target as Element).closest<HTMLElement>('[data-do],[data-box]')
      if (el?.dataset.box) act.select(Number(el.dataset.box))
      else if (el) act[el.dataset.do as Exclude<keyof Actions, 'select' | 'choose'>]()
    })
    this.root.addEventListener('change', e => {
      const { name, value } = e.target as HTMLInputElement
      act.choose(name === 'mode' ? { timed: value === 'session' } : { [name]: value })
    })
  }

  show(screen: Screen) {
    this.root.querySelectorAll<HTMLElement>('[data-screen]').forEach(el => { el.hidden = el.dataset.screen !== screen })
    const focus = { title: '', boxes: '.box[aria-pressed=true]', pause: '[data-do=resume]', results: '[data-screen=results] [data-do=restart]' }
    if (screen && focus[screen]) this.q(focus[screen])?.focus({ preventScroll: true })
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }

  shelf(boxes: Box[], selected: number, choice: Choice) {
    const shelf = this.q('.shelf'), box = boxes[selected]
    shelf.replaceChildren(...boxes.map((b, i) => {
      const theme = THEMES[b.park.theme], el = document.createElement('button')
      el.className = b.kind === 'built-in' ? 'box cover' : 'box'; el.dataset.box = String(i); el.setAttribute('aria-pressed', String(i === selected))
      el.style.setProperty('--card', theme.card); el.style.setProperty('--edge', theme.edge)
      if (theme.ribbon) el.style.setProperty('--ribbon', theme.ribbon)
      if (b.kind === 'built-in') el.style.backgroundImage = `url(${base}img/boxes/${b.key}.webp)`
      el.innerHTML = `<span class="label"><strong></strong><span class="bars"></span><small>${b.goals.length ? stars(b.done.length, b.goals.length) : `${theme.size[0]} × ${theme.size[1]}`}</small></span>`
      el.querySelector('strong')!.textContent = b.park.name // names come from share links
      return el
    }), Object.assign(document.createElement('button'), { className: 'box new', innerHTML: `${icons.plus}<span>New box</span>` }))
    ;(shelf.lastElementChild as HTMLElement).dataset.do = 'create'
    shelf.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
    this.q('.setup .goals').innerHTML = (box.best ? `<p class="best">Best session <b>${fmt(box.best)}</b></p>` : '') +
      (box.goals.length ? goalList(box) : `<p>${box.kind === 'shared' ? 'Somebody built this for you. Change it and it is saved to your shelf.' : 'Your own box. Skate it, change it, or share it from the builder.'}</p>`)
    this.q('[data-do=edit] span').textContent = box.kind === 'mine' ? 'Change it' : 'Copy and change it'
    this.q('.remove').hidden = box.kind !== 'mine'
    for (const [name, value] of [['person', choice.person], ['ride', choice.ride], ['mode', choice.timed ? 'session' : 'free']]) this.q<HTMLInputElement>(`[name=${name}][value=${value}]`).checked = true
  }

  pause(box: Box, back: string) {
    this.q('[data-screen=pause] .goals').innerHTML = goalList(box)
    this.q('[data-screen=pause] [data-do=leave] span').textContent = back
    this.show('pause')
  }
  results(box: Box, score: number, record: boolean, back: string) {
    this.q('[data-screen=results] h2').textContent = record ? 'New high score' : 'Time’s up'
    this.q('.final').textContent = fmt(score)
    this.q('.note').textContent = record || !box.best ? '' : `Your best is ${fmt(box.best)}.`
    this.q('[data-screen=results] .goals').innerHTML = goalList(box)
    this.q('[data-screen=results] [data-do=leave] span').textContent = back
    this.show('results')
  }
  muted(on: boolean) {
    const el = this.q('[data-do=mute]')
    el.innerHTML = on ? icons.muted : icons.sound; el.setAttribute('aria-pressed', String(on))
  }
}
const goalList = (box: Box) => box.goals.length
  ? `<ul>${box.goals.map(g => `<li class="${box.done.includes(g.id) ? 'done' : ''}"><span class="stars"><i class="${box.done.includes(g.id) ? 'full' : ''}"></i></span>${g.text}</li>`).join('')}</ul>` : ''
