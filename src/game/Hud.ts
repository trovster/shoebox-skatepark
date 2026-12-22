import type { Goal } from '../goals'
import type { Score } from './Tricks'

const fmt = (n: number) => Math.round(n).toLocaleString('en-GB')
export const clock = (s: number) => `${Math.floor(Math.max(0, Math.ceil(s)) / 60)}:${String(Math.max(0, Math.ceil(s)) % 60).padStart(2, '0')}`

/** Score, clock, the running combo, and short announcements. */
export class Hud {
  readonly root = document.createElement('div')
  private q = (s: string) => this.root.querySelector<HTMLElement>(s)!
  private shown = { score: -1, time: '', combo: '' }
  private timer = 0

  constructor(parent: HTMLElement) {
    this.root.className = 'hud'
    this.root.innerHTML = `
      <div class="score"><b>0</b><small></small></div>
      <time class="clock"></time>
      <div class="combo" hidden><p class="tricks"></p><p class="sum"><b></b><i></i></p></div>
      <p class="call" role="status" aria-live="polite"></p>
      <ul class="toasts" aria-live="polite"></ul>`
    parent.append(this.root)
  }

  reset(best: number | null) {
    this.q('.score small').textContent = best === null ? 'Free skate' : best ? 'Best ' + fmt(best) : 'Set a high score'
    this.q('.toasts').replaceChildren(); this.q('.call').className = 'call'; this.q('.combo').hidden = true
    this.shown = { score: -1, time: '', combo: '' }
  }

  update(score: Score, time: number | null) {
    const t = time === null ? '' : clock(time), { shown } = this
    if (score.total !== shown.score) this.q('.score b').textContent = fmt(shown.score = score.total)
    if (t !== shown.time) { const el = this.q('.clock'); el.textContent = shown.time = t; el.classList.toggle('hurry', time !== null && time <= 10) }
    const combo = score.combo.length ? `${score.combo.map(c => c.name).join(' + ')}|${fmt(score.points)}|${score.combo.length}` : ''
    if (combo === shown.combo) return
    shown.combo = combo
    this.q('.combo').hidden = !combo
    if (!combo) return
    const [names, points, count] = combo.split('|')
    this.q('.tricks').textContent = names; this.q('.sum b').textContent = points; this.q('.sum i').textContent = '× ' + count
  }

  /** One big word in the middle: what a landing paid, or that it went wrong. */
  call(text: string, kind: 'good' | 'bad') {
    const el = this.q('.call')
    el.textContent = text; el.className = 'call'
    void el.offsetWidth // restart the animation
    el.className = 'call show ' + kind
    clearTimeout(this.timer); this.timer = window.setTimeout(() => { el.className = 'call' }, 1300)
  }
  goal(goal: Goal) {
    const li = document.createElement('li')
    li.innerHTML = '<span class="stars"><i class="full"></i></span>'; li.append(goal.text)
    this.q('.toasts').append(li)
    setTimeout(() => li.remove(), 4200)
  }
}
export { fmt }
