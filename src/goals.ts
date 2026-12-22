import { FLIPS } from './game/Tricks'
import type { Stats } from './game/Tricks'

export interface Goal { id: string; text: string; /** Only counts in a two-minute session. */ session?: true; done: (s: Stats) => boolean }

const score = (n: number): Goal => ({ id: 'score', text: `Score ${n.toLocaleString('en-GB')} in a session`, session: true, done: s => s.score >= n })
const combo = (n: number): Goal => ({ id: 'combo', text: `Land a ${n.toLocaleString('en-GB')}-point combo`, done: s => s.combo >= n })
/** The skateboard and the scooter have different names for the same move. */
const land = (id: string, text: string, ...names: string[]): Goal => ({ id, text, done: s => names.some(n => s.names.has(n)) })
const spin = (deg: number): Goal => ({ id: 'spin', text: `Land a ${deg}`, done: s => s.spin >= deg })
const grind = (tiles: number, text: string): Goal => ({ id: 'grind', text, done: s => s.grind >= tiles })

/** Each goal fills one star on the box. */
export const GOALS: Record<string, Goal[]> = {
  trainer: [land('flip', 'Land any flip trick', ...Object.values(FLIPS).flatMap(set => Object.values(set).map(f => f.name))), spin(360), grind(2.8, 'Grind the long rail'), score(5000)],
  boot: [{ id: 'air', text: 'Clear the coping by a whole tile', done: s => s.height >= 1 }, spin(540), grind(3, 'Grind three tiles of coping'), combo(2500), score(12000)],
  gift: [land('slide', 'Land a boardslide', 'Boardslide'), grind(5.5, 'Grind the long handrail'), land('big-flip', 'Land a 360 flip or double whip', '360 flip', 'Double whip'), combo(5000), score(20000)],
}
