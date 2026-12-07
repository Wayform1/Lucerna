import { getCatalog } from './catalog'
import { KIND_FALLBACK_LUMENS, type CatalogFixture, type Fixture } from './types'

export interface Aim {
  pan: number
  tilt: number
  dx: number
  dy: number
  dz: number
  length: number
}

const DEG = 180 / Math.PI

export function aimOf(f: Fixture, deckY = 0): Aim {
  if (f.aimMode === 'manual') {
    const pan = (f.pan * Math.PI) / 180
    const tilt = (f.tilt * Math.PI) / 180
    const dx = Math.sin(pan) * Math.sin(tilt)
    const dy = -Math.cos(tilt)
    const dz = Math.cos(pan) * Math.sin(tilt)
    return { pan: f.pan, tilt: f.tilt, dx, dy, dz, length: Infinity }
  }
  const dx = f.targetX - f.x
  const dz = f.targetZ - f.z
  const dy = deckY - f.y
  const len = Math.hypot(dx, dy, dz) || 1
  return {
    pan: (Math.atan2(dx, dz) * DEG + 360) % 360,
    tilt: Math.acos(Math.max(-1, Math.min(1, -dy / len))) * DEG,
    dx: dx / len,
    dy: dy / len,
    dz: dz / len,
    length: len,
  }
}

export function beamLength(f: Fixture, aim: Aim, deckY = 0): number {
  if (aim.dy < -0.0001) return Math.max(0.2, (f.y - deckY) / -aim.dy)
  return 24
}

export interface Footprint {
  cx: number
  cz: number
  radius: number
  major: number
  elongation: number
  distance: number
  pan: number
  elev: number
}

export function footprintOf(f: Fixture, aim: Aim, deckY = 0): Footprint {
  const L = beamLength(f, aim, deckY)
  const half = (f.angle * Math.PI) / 360
  const radius = Math.tan(half) * L
  const dist = f.aimMode === 'manual' ? L : aim.length
  const elev = Math.max(4, Math.asin(Math.min(1, Math.abs(aim.dy) || 0.08)) * DEG)
  const elongation = Math.min(8, Math.max(1, 1 / Math.sin((elev * Math.PI) / 180)))
  return {
    cx: f.x + aim.dx * L,
    cz: f.z + aim.dz * L,
    radius: Math.max(0.05, radius),
    major: radius * elongation,
    elongation,
    distance: dist,
    pan: aim.pan,
    elev,
  }
}

export function lumensOf(cat?: CatalogFixture): number {
  if (!cat) return 0
  return cat.lm > 0 ? cat.lm : KIND_FALLBACK_LUMENS[cat.k] ?? 0
}

/** Iluminancia aproximada en el centro del haz (lux). */
export function estimateLux(f: Fixture, cat?: CatalogFixture): number {
  const lumens = lumensOf(cat) * (f.intensity / 100)
  if (!lumens) return 0
  const aim = aimOf(f)
  const d = Math.max(0.35, f.aimMode === 'manual' ? beamLength(f, aim) : aim.length)
  const half = (f.angle * Math.PI) / 360
  const omega = Math.PI * Math.tan(half) ** 2
  const candela = lumens / Math.max(0.002, omega)
  const cos = Math.max(0.2, Math.abs(aim.dy))
  return (candela * cos) / (d * d) * 0.62
}

export function totalPower(fixtures: Fixture[]): number {
  return fixtures.reduce((sum, f) => {
    const cat = getCatalog(f.catalogId)
    return sum + (cat?.pw ?? 0) * (f.intensity / 100)
  }, 0)
}

export function angleRange(cat?: CatalogFixture): { min: number; max: number } {
  if (!cat) return { min: 1, max: 90 }
  const min = Math.max(1, Math.min(cat.bmin, cat.bmax) || 10)
  const max = Math.max(min + 1, Math.max(cat.bmin, cat.bmax) || 60)
  return { min: Math.min(min, 60), max: Math.min(Math.max(max, min + 1), 120) }
}
