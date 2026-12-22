export interface Theme {
  name: string
  size: [width: number, depth: number]
  /** Cardboard outside, its darker side, the lining, and the print on the label. */
  card: string
  edge: string
  lining: string
  ribbon?: string
  floor: 'floor-wood' | 'floor-concrete'
  /** Multiplies the floor's own colour, so the ramps stand out from it. */
  tint: [r: number, g: number, b: number]
  texture: 'colormap' | 'variation-a'
  sun: string
  /** The big thing left on the bedroom floor beside this box. */
  prop: 'trainer' | 'boot' | 'bow'
}

export const THEMES: Record<string, Theme> = {
  trainer: {
    name: 'Trainer box', size: [10, 6], card: '#ff541c', edge: '#c93a10', lining: '#c99a63',
    floor: 'floor-concrete', tint: [2.9, 3, 1.45], texture: 'colormap', sun: '#ffdcae', prop: 'trainer',
  },
  boot: {
    name: 'Boot box', size: [14, 8], card: '#1f6b4f', edge: '#12452f', lining: '#b98d5c',
    floor: 'floor-concrete', tint: [1.35, 1.3, 1.3], texture: 'colormap', sun: '#ffd9ae', prop: 'boot',
  },
  gift: {
    name: 'Gift box', size: [12, 7], card: '#3052ed', edge: '#1c319c', lining: '#e2c79c', ribbon: '#ffcc21',
    floor: 'floor-wood', tint: [0.6, 0.46, 0.4], texture: 'variation-a', sun: '#ffe2bd', prop: 'bow',
  },
}
