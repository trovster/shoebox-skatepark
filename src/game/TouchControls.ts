import type { Control, Input } from './Input'
import { icons } from './icons'

/** On-screen buttons: steering and speed under the left thumb, tricks under the right. */
export class TouchControls {
  constructor(parent: HTMLElement, input: Input) {
    const pad = (c: Control, label: string, text: string) => `<button class="pad ${c}" data-control="${c}" aria-label="${label}">${text}</button>`
    const root = document.createElement('div'); root.className = 'touch-controls'
    root.innerHTML = `
      <div class="steer">${pad('push', 'Push', icons.up)}${pad('left', 'Left', icons.left)}${pad('right', 'Right', icons.right)}${pad('brake', 'Brake', icons.down)}</div>
      <div class="tricks">${pad('flip', 'Flip', 'Flip')}${pad('grab', 'Grab', 'Grab')}${pad('grind', 'Grind', 'Grind')}${pad('jump', 'Jump: hold, then let go', 'Pop')}</div>`
    parent.append(root)
    root.querySelectorAll<HTMLElement>('[data-control]').forEach(el => input.bind(el, el.dataset.control as Control))
    const touch = () => document.body.classList.add('touch')
    if (matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).get('touch') === '1') touch()
    addEventListener('touchstart', touch, { once: true, passive: true })
  }
}
