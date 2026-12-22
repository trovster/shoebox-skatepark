import type { Rider } from './Rider'
import type { RiderEvent } from './Tricks'

const MASTER = 0.7

/** Everything is synthesised: filtered noise for wheels and grinds, short thuds and clacks for the rest. */
export class Sound {
  private ctx = new AudioContext()
  private master = this.ctx.createGain()
  private noise: AudioBuffer
  private roll: { filter: BiquadFilterNode; gain: GainNode }
  private scrape: { filter: BiquadFilterNode; gain: GainNode }
  private ring: GainNode
  private wood = true

  /** Construct inside a tap or key press, so iOS unlocks audio. */
  constructor(muted: boolean) {
    const { ctx } = this
    this.master.gain.value = muted ? 0 : MASTER; this.master.connect(ctx.destination)
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = this.noise.getChannelData(0)
    // Brown-ish noise: wheels rumble, they don't hiss.
    let last = 0
    for (let i = 0; i < data.length; i++) { last = (last + 0.09 * (Math.random() * 2 - 1)) / 1.02; data[i] = last * 3.2 + (Math.random() * 2 - 1) * 0.12 }
    const chain = (type: BiquadFilterType, hz: number, q: number) => {
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
      source.buffer = this.noise; source.loop = true
      filter.type = type; filter.frequency.value = hz; filter.Q.value = q; gain.gain.value = 0
      source.connect(filter).connect(gain).connect(this.master); source.start()
      return { filter, gain }
    }
    this.roll = chain('lowpass', 500, 0.8); this.scrape = chain('bandpass', 2600, 1.4)
    // The rail itself rings: two detuned partials under the scrape.
    this.ring = ctx.createGain(); this.ring.gain.value = 0; this.ring.connect(this.master)
    for (const hz of [1180, 1730]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = hz; o.connect(this.ring); o.start() }
    void ctx.resume()
  }
  surface(wood: boolean) { this.wood = wood }
  mute(muted: boolean) { this.master.gain.setTargetAtTime(muted ? 0 : MASTER, this.ctx.currentTime, 0.03) }

  /** `null` when nobody is riding. */
  update(rider: Rider | null) {
    const t = this.ctx.currentTime, speed = rider?.state === 'roll' ? Math.min(1, rider.speed / 5.5) : 0, grind = rider?.state === 'grind'
    this.roll.gain.gain.setTargetAtTime(speed ** 0.8 * 0.34, t, 0.04)
    this.roll.filter.frequency.setTargetAtTime((this.wood ? 260 : 480) + speed * (this.wood ? 520 : 1100), t, 0.06)
    this.scrape.gain.gain.setTargetAtTime(grind ? 0.85 : 0, t, 0.02)
    this.ring.gain.setTargetAtTime(grind ? 0.012 : 0, t, 0.03)
  }

  play(e: RiderEvent) {
    if (e.type === 'pop') { this.hit(900, 0.07, 0.8); this.thud(190, 90, 0.08, 0.35) }
    else if (e.type === 'flip') this.hit(2400, 0.12, 0.25, 'bandpass')
    else if (e.type === 'grind') { this.hit(3200, 0.06, 0.7, 'bandpass'); this.thud(520, 380, 0.12, 0.12) }
    else if (e.type === 'land' && e.air > 0.12) { const hard = Math.min(1, e.impact / 5); this.hit(700, 0.1, 0.4 + hard * 0.6); this.thud(150, 60, 0.13, 0.25 + hard * 0.35) }
    else if (e.type === 'bump') this.thud(130, 70, 0.12, 0.3)
    else if (e.type === 'bail') { this.hit(420, 0.35, 1); this.thud(120, 40, 0.3, 0.6); this.thud(240, 150, 0.12, 0.25, 0.22); this.thud(210, 130, 0.12, 0.18, 0.38) }
  }
  /** A run of notes: up for a banked combo, brighter for a goal. */
  chime(notes: number[], level = 0.1) { notes.forEach((n, i) => this.thud(440 * 2 ** (n / 12), 440 * 2 ** (n / 12), 0.28, level, i * 0.07, 'triangle')) }

  private hit(hz: number, length: number, level: number, type: BiquadFilterType = 'lowpass') {
    const { ctx } = this, t = ctx.currentTime, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    source.buffer = this.noise; filter.type = type; filter.frequency.value = hz
    gain.gain.setValueAtTime(level, t); gain.gain.exponentialRampToValueAtTime(0.001, t + length)
    source.connect(filter).connect(gain).connect(this.master); source.start(t, Math.random()); source.stop(t + length)
  }
  private thud(from: number, to: number, length: number, level: number, wait = 0, type: OscillatorType = 'sine') {
    const { ctx } = this, t = ctx.currentTime + wait, osc = ctx.createOscillator(), gain = ctx.createGain()
    osc.type = type; osc.frequency.setValueAtTime(from, t); osc.frequency.exponentialRampToValueAtTime(to, t + length)
    gain.gain.setValueAtTime(0.0001, t); gain.gain.linearRampToValueAtTime(level, t + 0.006); gain.gain.exponentialRampToValueAtTime(0.001, t + length)
    osc.connect(gain).connect(this.master); osc.start(t); osc.stop(t + length)
  }
}
