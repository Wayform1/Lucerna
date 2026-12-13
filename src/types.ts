export type FixtureKind =
  | 'moving'
  | 'scanner'
  | 'wash'
  | 'par'
  | 'bar'
  | 'strobe'
  | 'laser'
  | 'effect'
  | 'atmosphere'
  | 'other'

export type ViewPreset = 'iso' | 'top' | 'front' | 'side' | 'audience'

export interface CatalogFixture {
  id: string
  m: string
  n: string
  t: string
  k: FixtureKind
  bmin: number
  bmax: number
  lm: number
  pmin: number
  tmax: number
  w: number
  dw: number
  dh: number
  dd: number
  pw: number
  dmx: number
  modes: { name: string; channels: number; roles?: string }[]
  f: {
    rgb: boolean
    cmy: boolean
    wheel: boolean
    gobo: boolean
    pan: boolean
    tilt: boolean
    zoom: boolean
    strobe: boolean
    dimmer: boolean
  }
  col: string[]
  gobos: string[]
  src: string
}

export interface StageSettings {
  name: string
  width: number
  depth: number
  height: number
  trim: number
}

export type AimMode = 'target' | 'manual'

export interface Fixture {
  id: string
  catalogId: string
  label: string
  group: string
  x: number
  y: number
  z: number
  aimMode: AimMode
  targetX: number
  targetZ: number
  pan: number
  tilt: number
  angle: number
  color: string
  intensity: number
  gobo: number
  /** Datos DMX conservados al importar un proyecto de QLC+. */
  dmxMode?: string
  dmxUniverse?: number
  dmxAddress?: number
  dmxChannels?: number
}

export interface Project {
  version: 1
  stage: StageSettings
  fixtures: Fixture[]
  haze: number
  showLabels: boolean
}

export interface AddOptions {
  qty: number
  spread: number
  centerX: number
  z: number
  y: number
  aim: 'center' | 'spread' | 'point'
  targetX: number
  targetZ: number
  color?: string
  intensity?: number
  angle?: number
  group?: string
}

export const DEFAULT_STAGE: StageSettings = {
  name: 'Mi escenario',
  width: 12,
  depth: 8,
  height: 8,
  trim: 6,
}

export const KIND_LABEL: Record<FixtureKind, string> = {
  moving: 'Cabezal móvil',
  scanner: 'Scanner',
  wash: 'Wash',
  par: 'PAR / Color',
  bar: 'Barra LED',
  strobe: 'Estrobo',
  laser: 'Láser',
  effect: 'Efecto',
  atmosphere: 'Máquina',
  other: 'Otro',
}

export const KIND_PREFIX: Record<FixtureKind, string> = {
  moving: 'MH',
  scanner: 'SC',
  wash: 'WS',
  par: 'PAR',
  bar: 'BAR',
  strobe: 'STB',
  laser: 'LSR',
  effect: 'FX',
  atmosphere: 'ATM',
  other: 'L',
}

export const KIND_FALLBACK_LUMENS: Record<FixtureKind, number> = {
  moving: 9000,
  scanner: 4000,
  wash: 12000,
  par: 2500,
  bar: 6000,
  strobe: 8000,
  laser: 500,
  effect: 4000,
  atmosphere: 0,
  other: 3000,
}

export function emptyProject(): Project {
  return {
    version: 1,
    stage: { ...DEFAULT_STAGE },
    fixtures: [],
    haze: 0.55,
    showLabels: true,
  }
}
