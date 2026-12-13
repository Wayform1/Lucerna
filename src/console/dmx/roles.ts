import { getCatalog } from '../../catalog'
import { aimOf } from '../../optics'
import type { CatalogFixture, Fixture } from '../../types'

/**
 * Rol DMX de un canal. El catálogo guarda un carácter por canal en `modes[].roles`,
 * generado desde los `.qxf` de QLC+ (ver `scripts/patch-channel-maps.mjs`).
 *
 * d/D dimmer · r/g/b/w/a/u color · c/m/y CMY · p/P pan · t/T tilt
 * z zoom · f foco · s estrobo · G gobo · h rueda de color · S velocidad · o otro
 */
export type ChannelRole =
  | 'd' | 'D'
  | 'r' | 'g' | 'b' | 'w' | 'a' | 'u'
  | 'c' | 'm' | 'y'
  | 'p' | 'P' | 't' | 'T'
  | 'z' | 'f' | 's' | 'G' | 'h' | 'S' | 'o'

export const ROLE_LABEL: Record<string, string> = {
  d: 'Dimmer',
  D: 'Dimmer fino',
  r: 'Rojo',
  g: 'Verde',
  b: 'Azul',
  w: 'Blanco',
  a: 'Ámbar',
  u: 'UV',
  c: 'Cian',
  m: 'Magenta',
  y: 'Amarillo',
  p: 'Pan',
  P: 'Pan fino',
  t: 'Tilt',
  T: 'Tilt fino',
  z: 'Zoom',
  f: 'Foco',
  s: 'Estrobo',
  G: 'Gobo',
  h: 'Rueda color',
  S: 'Velocidad',
  o: '—',
}

export const ROLE_GROUP: Record<string, string> = {
  d: 'intensidad', D: 'intensidad',
  r: 'color', g: 'color', b: 'color', w: 'color', a: 'color', u: 'color',
  c: 'color', m: 'color', y: 'color', h: 'color',
  p: 'posición', P: 'posición', t: 'posición', T: 'posición',
  z: 'haz', f: 'haz', s: 'haz', G: 'haz', S: 'velocidad', o: 'otro',
}

export interface ResolvedMode {
  mode?: { name: string; channels: number; roles?: string }
  roles: string
  /** false si el modo no tenía mapa y se ha deducido de las capacidades. */
  known: boolean
}

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

export function channelCount(f: Fixture, cat?: CatalogFixture): number {
  if (f.dmxChannels) return f.dmxChannels
  const catalog = cat ?? getCatalog(f.catalogId)
  const mode = modeOf(catalog, f.dmxMode)
  return mode?.channels ?? catalog?.dmx ?? 1
}

export function modeOf(cat: CatalogFixture | undefined, modeName?: string) {
  const modes = cat?.modes ?? []
  if (!modes.length) return undefined
  if (modeName) {
    const exact = modes.find((m) => m.name === modeName)
    if (exact) return exact
  }
  return modes[0]
}

/**
 * Deduce un orden de canales cuando el fixture no tiene mapa (fixtures propios,
 * genéricos importados de QLC+ o creados a mano). Es una aproximación: la UI
 * avisa de que el parche necesita revisión.
 */
export function fallbackRoles(cat: CatalogFixture | undefined, count: number): string {
  const f = cat?.f
  const parts: string[] = []
  if (f?.dimmer) parts.push('d')
  if (f?.rgb) parts.push('r', 'g', 'b')
  if (f?.cmy) parts.push('c', 'm', 'y')
  if (f?.pan) parts.push('p')
  if (f?.tilt) parts.push('t')
  if (f?.zoom) parts.push('z')
  if (f?.strobe) parts.push('s')
  if (f?.gobo) parts.push('G')
  if (f?.wheel) parts.push('h')
  const out = parts.slice(0, count)
  while (out.length < count) out.push('o')
  return out.join('')
}

export function resolveMode(f: Fixture, cat?: CatalogFixture): ResolvedMode {
  const catalog = cat ?? getCatalog(f.catalogId)
  const count = channelCount(f, catalog) || 1
  const mode = modeOf(catalog, f.dmxMode)
  if (mode?.roles && mode.roles.length === mode.channels) {
    return { mode, roles: mode.roles, known: true }
  }
  return { mode, roles: fallbackRoles(catalog, count), known: false }
}

/** Color hexadecimal (`#rrggbb`) a sus tres componentes 0–255. */
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex.trim())
  if (!m) return { r: 255, g: 255, b: 255 }
  return {
    r: parseInt(m[1], 16),
    g: parseInt(m[2], 16),
    b: parseInt(m[3], 16),
  }
}

function nearestColorIndex(colors: string[], hex: string): number {
  if (!colors.length) return 0
  const target = hexToRgb(hex)
  let best = 0
  let bestDist = Infinity
  colors.forEach((c, i) => {
    const rgb = hexToRgb(c)
    const d = (rgb.r - target.r) ** 2 + (rgb.g - target.g) ** 2 + (rgb.b - target.b) ** 2
    if (d < bestDist) {
      bestDist = d
      best = i
    }
  })
  return best
}

export interface EncodeOptions {
  /** Multiplicador global 0–1 (grand master). */
  master?: number
  /** Multiplicador puntual 0–1 para el patrón de prueba. */
  level?: number
  /** Sustituye el color del fixture (patrón de prueba). */
  color?: string
}

/**
 * Traduce el estado de una luminaria de Lucerna a los valores DMX de su modo.
 * Es una conversión aproximada y reversible solo en parte: Lucerna no conoce
 * curvas ni rangos de cada fabricante, así que se usan convenciones estándar.
 */
export function encodeFixture(
  f: Fixture,
  cat: CatalogFixture | undefined,
  roles: string,
  opts: EncodeOptions = {},
): Uint8Array {
  const out = new Uint8Array(roles.length)
  const aim = aimOf(f)
  const color = hexToRgb(opts.color ?? f.color)
  const master = clamp01(opts.master ?? 1)
  const level = clamp01(opts.level ?? 1)
  const intensity = clamp01(f.intensity / 100) * master * level

  const hasDimmer = roles.includes('d') || roles.includes('D')
  let r = color.r
  let g = color.g
  let b = color.b
  if (!hasDimmer) {
    r = Math.round(r * intensity)
    g = Math.round(g * intensity)
    b = Math.round(b * intensity)
  }

  let white = 0
  if (roles.includes('w')) {
    white = Math.min(r, g, b)
    r -= white
    g -= white
    b -= white
  }

  const dim16 = Math.round(intensity * 65535)
  const pan16 = Math.round(clamp01(aim.pan / 360) * 65535)
  const tilt16 = Math.round(clamp01(aim.tilt / 180) * 65535)

  const lo = cat?.bmin ?? 0
  const hi = cat?.bmax ?? 0
  const zoom = hi > lo ? clamp01((f.angle - lo) / (hi - lo)) : 0.5

  const wheel = cat?.col?.length ? Math.round(((nearestColorIndex(cat.col, f.color) + 0.5) / cat.col.length) * 255) : 0
  const goboSlots = Math.max(1, cat?.gobos?.length ?? 8)
  const gobo = f.gobo > 0 ? Math.round((f.gobo / goboSlots) * 255) : 0

  for (let i = 0; i < roles.length; i++) {
    switch (roles[i] as ChannelRole) {
      case 'd':
        out[i] = dim16 >> 8
        break
      case 'D':
        out[i] = dim16 & 0xff
        break
      case 'r':
        out[i] = r
        break
      case 'g':
        out[i] = g
        break
      case 'b':
        out[i] = b
        break
      case 'w':
        out[i] = white
        break
      case 'a':
        out[i] = 0
        break
      case 'u':
        out[i] = 0
        break
      case 'c':
        out[i] = 255 - r
        break
      case 'm':
        out[i] = 255 - g
        break
      case 'y':
        out[i] = 255 - b
        break
      case 'p':
        out[i] = pan16 >> 8
        break
      case 'P':
        out[i] = pan16 & 0xff
        break
      case 't':
        out[i] = tilt16 >> 8
        break
      case 'T':
        out[i] = tilt16 & 0xff
        break
      case 'z':
        out[i] = Math.round(zoom * 255)
        break
      case 'f':
        out[i] = 128
        break
      case 's':
        out[i] = 0
        break
      case 'G':
        out[i] = gobo
        break
      case 'h':
        out[i] = wheel
        break
      case 'S':
        out[i] = 0
        break
      default:
        out[i] = 0
    }
  }
  return out
}

/** Lista compacta de canales para la UI: `1 · Dimmer`, `2 · Rojo`… */
export function describeChannels(roles: string): { number: number; role: string; label: string; group: string }[] {
  return [...roles].map((role, i) => ({
    number: i + 1,
    role,
    label: ROLE_LABEL[role] ?? '—',
    group: ROLE_GROUP[role] ?? 'otro',
  }))
}

export function fixtureCatalog(f: Fixture): CatalogFixture | undefined {
  return getCatalog(f.catalogId)
}
