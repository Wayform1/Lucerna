import type { CatalogFixture, FixtureKind } from './types'

const KEY = 'lucerna-custom-fixtures-v1'

// Migración desde el nombre anterior (Luces) sin perder los fixtures propios.
try {
  if (!localStorage.getItem(KEY)) {
    const legacy = localStorage.getItem('luces-custom-fixtures-v1')
    if (legacy) localStorage.setItem(KEY, legacy)
  }
} catch {
  /* almacenamiento no disponible */
}

const DEFAULT_BEAM: Record<FixtureKind, number> = {
  moving: 16,
  scanner: 12,
  wash: 30,
  par: 25,
  bar: 20,
  strobe: 40,
  effect: 20,
  laser: 3,
  atmosphere: 180,
  other: 20,
}

const KIND_RULES: [RegExp, FixtureKind][] = [
  [/moving head/i, 'moving'],
  [/scanner/i, 'scanner'],
  [/led bar.*beam/i, 'bar'],
  [/led bar.*pixel/i, 'bar'],
  [/color changer/i, 'par'],
  [/dimmer/i, 'par'],
  [/strobe/i, 'strobe'],
  [/laser/i, 'laser'],
  [/hazer|smoke|fan/i, 'atmosphere'],
  [/effect|flower/i, 'effect'],
  [/wash/i, 'wash'],
  [/spot/i, 'moving'],
]

export function kindFromType(type: string): FixtureKind {
  return KIND_RULES.find(([re]) => re.test(type))?.[1] ?? 'other'
}

export function defaultBeam(kind: FixtureKind): number {
  return DEFAULT_BEAM[kind] ?? 20
}

const KINDS = new Set(Object.keys(DEFAULT_BEAM))

const text = (v: unknown, fallback = '') => (typeof v === 'string' && v.trim() ? v : fallback)
const positive = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/**
 * Valida y completa una ficha que viene de un archivo o del almacenamiento.
 * Devuelve null si no se puede identificar; el resto de campos se reparan.
 */
export function sanitizeFixture(raw: unknown): CatalogFixture | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = text(r.id)
  const n = text(r.n)
  if (!id.startsWith('custom:') || !n) return null

  const k = (KINDS.has(r.k as string) ? r.k : 'other') as FixtureKind
  const flags = (r.f && typeof r.f === 'object' ? r.f : {}) as Record<string, unknown>
  const bmin = positive(r.bmin) || positive(r.bmax) || DEFAULT_BEAM[k]
  const modes = list(r.modes).flatMap((m) => {
    const mode = m as { name?: unknown; channels?: unknown } | null
    return mode ? [{ name: text(mode.name, 'Modo'), channels: positive(mode.channels) }] : []
  })
  const dmx = positive(r.dmx)

  return {
    id,
    n,
    m: text(r.m, 'Genérico'),
    t: text(r.t, 'Other'),
    k,
    bmin,
    bmax: positive(r.bmax) || bmin,
    lm: positive(r.lm),
    pmin: positive(r.pmin),
    tmax: positive(r.tmax),
    w: positive(r.w),
    dw: positive(r.dw),
    dh: positive(r.dh),
    dd: positive(r.dd),
    pw: positive(r.pw),
    dmx,
    modes: modes.length ? modes : [{ name: 'Principal', channels: dmx }],
    f: {
      rgb: flags.rgb === true,
      cmy: flags.cmy === true,
      wheel: flags.wheel === true,
      gobo: flags.gobo === true,
      pan: flags.pan === true,
      tilt: flags.tilt === true,
      zoom: flags.zoom === true,
      strobe: flags.strobe === true,
      dimmer: flags.dimmer !== false,
    },
    col: list(r.col).filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)),
    gobos: list(r.gobos).filter((g): g is string => typeof g === 'string'),
    src: text(r.src, 'custom'),
  }
}

let custom: CatalogFixture[] = load()

function load(): CatalogFixture[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    // También repara las fichas defectuosas que ya estuvieran guardadas.
    return Array.isArray(parsed) ? parsed.flatMap((f) => sanitizeFixture(f) ?? []) : []
  } catch {
    return []
  }
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(custom))
  } catch {
    /* sin espacio */
  }
}

export function getCustomFixtures(): CatalogFixture[] {
  return custom
}

export function getCustomFixture(id: string): CatalogFixture | undefined {
  return custom.find((f) => f.id === id)
}

export function isCustomFixture(id: string): boolean {
  return id.startsWith('custom:')
}

export function removeCustomFixture(id: string) {
  custom = custom.filter((f) => f.id !== id)
  persist()
}

export function upsertCustomFixture(fx: CatalogFixture) {
  custom = [...custom.filter((f) => f.id !== fx.id), fx]
  persist()
}

function num(v: string | null): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function deg(v: string | null): number {
  const n = num(v)
  return n > 0 ? Math.round(n * 10) / 10 : 0
}

const parentElement = (el: Element) => el.parentElement
const childrenOf = (el: Element, tag: string) => Array.from(el.children).filter((c) => c.tagName === tag)

/** Importa una definición .qxf de QLC+ desde texto XML. */
export function parseQxf(xml: string): CatalogFixture | null {
  let doc: Document
  try {
    doc = new DOMParser().parseFromString(xml, 'application/xml')
  } catch {
    return null
  }
  if (doc.getElementsByTagName('parsererror').length) return null
  const root = doc.documentElement
  if (!root || root.tagName !== 'FixtureDefinition') return null
  const manufacturer = (childrenOf(root, 'Manufacturer')[0]?.textContent ?? '').trim()
  const model = (childrenOf(root, 'Model')[0]?.textContent ?? '').trim()
  if (!manufacturer || !model) return null
  const type = (childrenOf(root, 'Type')[0]?.textContent ?? 'Other').trim()
  const kind = kindFromType(type)

  const channelEls = childrenOf(root, 'Channel')
  const colors = new Set<string>()
  const gobos = new Set<string>()
  let rgb = false
  let cmy = false
  let pan = false
  let tilt = false
  let zoom = false
  let strobe = false

  for (const ch of channelEls) {
    const name = ch.getAttribute('Name') ?? ''
    const preset = ch.getAttribute('Preset') ?? ''
    const groupEls = childrenOf(ch, 'Group')
    const groups = groupEls.map((g) => (g.textContent ?? '').trim())
    if (preset.startsWith('PositionPan') || groups.includes('PositionPan')) pan = true
    if (preset.startsWith('PositionTilt') || groups.includes('PositionTilt')) tilt = true
    if (/zoom|focus/i.test(name) || groups.includes('Focus')) zoom = true
    if (groups.includes('Shutter') || preset.startsWith('Shutter')) strobe = true
    if (/^Intensity(Red|Green|Blue|White|Amber|UV)/.test(preset) || /^(red|green|blue)\b/i.test(name)) rgb = true
    if (/^Intensity(Cyan|Magenta|Yellow)/.test(preset)) cmy = true
    if (groups.includes('Colour') || /colou?r/i.test(name)) {
      for (const cap of childrenOf(ch, 'Capability')) {
        const cp = cap.getAttribute('Preset') ?? ''
        const res1 = cap.getAttribute('Res1')
        if ((cp === 'ColorMacro' || cp === 'ColorDoubleMacro') && res1 && /^#[0-9a-f]{6}$/i.test(res1)) {
          colors.add(res1.toLowerCase())
        }
      }
    }
    if (groups.includes('Gobo')) {
      for (const cap of childrenOf(ch, 'Capability')) {
        const label = (cap.textContent ?? '').trim()
        const res = cap.getAttribute('Res') ?? ''
        if ((res || /gobo|breakup|dots|star/i.test(label)) && label && !/open/i.test(label)) gobos.add(label)
      }
    }
  }

  const phys = childrenOf(root, 'Physical')[0]
  const bulb = phys ? childrenOf(phys, 'Bulb')[0] : undefined
  const lens = phys ? childrenOf(phys, 'Lens')[0] : undefined
  const focus = phys ? childrenOf(phys, 'Focus')[0] : undefined
  const dims = phys ? childrenOf(phys, 'Dimensions')[0] : undefined
  const tech = phys ? childrenOf(phys, 'Technical')[0] : undefined

  let bmin = deg(lens?.getAttribute('DegreesMin') ?? null)
  let bmax = deg(lens?.getAttribute('DegreesMax') ?? null)
  if (!bmin && bmax) bmin = bmax
  if (!bmax && bmin) bmax = bmin
  if (!bmin && !bmax) bmin = bmax = DEFAULT_BEAM[kind]

  const modes = childrenOf(root, 'Mode').map((m) => ({
    name: m.getAttribute('Name') || 'Modo',
    channels: childrenOf(m, 'Channel').length,
  }))
  if (!modes.length) modes.push({ name: 'Principal', channels: channelEls.length })

  const id = `custom:${manufacturer}:${model}`
  const fx: CatalogFixture = {
    id,
    m: manufacturer,
    n: model,
    t: type,
    k: kind,
    bmin,
    bmax,
    lm: num(bulb?.getAttribute('Lumens') ?? null),
    pmin: deg(focus?.getAttribute('PanMax') ?? null),
    tmax: deg(focus?.getAttribute('TiltMax') ?? null),
    w: num(dims?.getAttribute('Weight') ?? null),
    dw: num(dims?.getAttribute('Width') ?? null),
    dh: num(dims?.getAttribute('Height') ?? null),
    dd: num(dims?.getAttribute('Depth') ?? null),
    pw: num(tech?.getAttribute('PowerConsumption') ?? null),
    dmx: channelEls.length,
    modes,
    f: {
      rgb,
      cmy,
      wheel: colors.size > 0,
      gobo: gobos.size > 0,
      pan,
      tilt,
      zoom,
      strobe,
      dimmer: true,
    },
    col: [...colors].slice(0, 24),
    gobos: [...gobos].slice(0, 10),
    src: 'custom',
  }
  return fx
}
