import { CATALOG, defaultColor, getCatalog } from './catalog'
import { collectSession, type Session } from './session'
import { defaultBeam, getCustomFixture, getCustomFixtures, kindFromType, sanitizeFixture, upsertCustomFixture } from './customFixtures'
import {
  DEFAULT_STAGE,
  KIND_PREFIX,
  type CatalogFixture,
  type Fixture,
  type Project,
  type StageSettings,
} from './types'

/** Marca que identifica un archivo de proyecto de Lucerna. */
export const LUCERNA_FORMAT = 'lucerna-project'
export const LUCERNA_EXTENSION = '.lmr'

const APP_NAME = 'Lucerna'
const FILE_VERSION = 1

/** Formato propio: JSON legible y autocontenido. */
export interface LucernaFile extends Project {
  format: typeof LUCERNA_FORMAT
  app: string
  savedAt: string
  /** Definiciones de fixtures propios usadas por el proyecto. */
  customFixtures?: CatalogFixture[]
  /** Consola de QLC+, distribución de la consola, ritmos, MIDI y elementos del escenario. */
  session?: Session
}

export interface ImportOptions {
  stage?: StageSettings
  haze?: number
  showLabels?: boolean
}

export interface ImportResult {
  project: Project
  /** Consola y elementos guardados junto al proyecto (solo en archivos .lmr). */
  session?: Session
  source: 'lucerna' | 'qlc'
  /** Luminarias que forman el proyecto resultante. */
  imported: number
  /** Luminarias que coinciden con el catálogo (o con un fixture propio). */
  matched: number
  /** Luminarias de QLC+ sin ficha en el catálogo: se crea una genérica. */
  generated: number
  /** Entradas descartadas por no tener datos suficientes. */
  skipped: number
}

/**
 * Serializa el proyecto actual al formato propio `.lmr` de Lucerna.
 * Incluye las definiciones de fixtures propios para que el archivo sea portable.
 */
export function serializeProject(project: Project): string {
  const customIds = new Set(
    project.fixtures.map((f) => f.catalogId).filter((id) => id.startsWith('custom:')),
  )
  const customFixtures = [...customIds]
    .map((id) => getCustomFixture(id))
    .filter((f): f is CatalogFixture => Boolean(f))

  const session = collectSession()
  const file: LucernaFile = {
    format: LUCERNA_FORMAT,
    app: APP_NAME,
    version: FILE_VERSION,
    savedAt: new Date().toISOString(),
    stage: project.stage,
    fixtures: project.fixtures,
    haze: project.haze,
    showLabels: project.showLabels,
    ...(customFixtures.length ? { customFixtures } : {}),
    ...(session ? { session } : {}),
  }
  return JSON.stringify(file, null, 2)
}

/**
 * Lee un archivo de proyecto: `.lmr`/`.json` propio o un workspace `.qxw` de QLC+.
 * Lanza un Error con un mensaje en español si el archivo no es válido.
 */
export function parseProjectText(text: string, opts: ImportOptions = {}): ImportResult {
  const trimmed = text.replace(/^\uFEFF/, '').trim()
  if (!trimmed) throw new Error('El archivo está vacío.')

  if (trimmed.startsWith('<')) return parseQlcWorkspace(trimmed, opts)

  let raw: unknown
  try {
    raw = JSON.parse(trimmed)
  } catch {
    throw new Error('El archivo no es un proyecto de Lucerna ni un proyecto de QLC+.')
  }
  return parseLucernaProject(raw)
}

function parseLucernaProject(raw: unknown): ImportResult {
  if (!raw || typeof raw !== 'object') throw new Error('El archivo no es un proyecto de Lucerna válido.')
  const data = raw as Partial<LucernaFile>
  if (data.format && data.format !== LUCERNA_FORMAT) {
    throw new Error('El archivo usa un formato de proyecto no compatible.')
  }
  if (!data.stage || !Array.isArray(data.fixtures)) {
    throw new Error('El archivo no es un proyecto de Lucerna válido.')
  }

  if (Array.isArray(data.customFixtures)) {
    for (const raw of data.customFixtures) {
      const fx = sanitizeFixture(raw)
      if (fx) upsertCustomFixture(fx)
    }
  }

  const known = data.fixtures.filter((f) => f && getCatalog(f.catalogId)).length
  const project: Project = {
    version: FILE_VERSION,
    stage: data.stage,
    fixtures: data.fixtures,
    haze: typeof data.haze === 'number' ? data.haze : 0.55,
    showLabels: data.showLabels !== false,
  }
  return {
    project,
    session: data.session && typeof data.session === 'object' ? data.session : undefined,
    source: 'lucerna',
    imported: known,
    matched: known,
    generated: 0,
    skipped: data.fixtures.length - known,
  }
}

/* ------------------------------------------------------------------ */
/* QLC+ (.qxw)                                                         */
/* ------------------------------------------------------------------ */

interface QlcFixtureEntry {
  manufacturer: string
  model: string
  mode: string
  name: string
  universe: number
  address: number
  channels: number
}

function directChildren(el: Element, tag: string): Element[] {
  return Array.from(el.children).filter((c) => c.tagName === tag)
}

function childText(el: Element, tag: string): string {
  return directChildren(el, tag)[0]?.textContent?.trim() ?? ''
}

function parseIntOr(value: string, fallback: number): number {
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) ? n : fallback
}

/**
 * Importa un workspace `.qxw` de QLC+.
 *
 * QLC+ guarda fabricante, modelo, modo, universo y dirección DMX de cada
 * luminaria, pero no su posición física en el escenario. Por eso las
 * luminarias se reparten automáticamente en filas sobre el escenario actual.
 */
function parseQlcWorkspace(xml: string, opts: ImportOptions): ImportResult {
  let doc: Document
  try {
    doc = new DOMParser().parseFromString(xml, 'application/xml')
  } catch {
    throw new Error('No se pudo leer el proyecto de QLC+ (.qxw).')
  }
  if (doc.getElementsByTagName('parsererror').length) {
    throw new Error('El proyecto de QLC+ (.qxw) está dañado o no es XML válido.')
  }
  const root = doc.documentElement
  if (!root || root.tagName !== 'Workspace') {
    throw new Error('El archivo XML no es un workspace de QLC+.')
  }
  const engine = directChildren(root, 'Engine')[0]
  if (!engine) throw new Error('El proyecto de QLC+ no contiene un motor de fixtures.')

  const entries: QlcFixtureEntry[] = []
  let skipped = 0
  for (const node of directChildren(engine, 'Fixture')) {
    const manufacturer = childText(node, 'Manufacturer')
    const model = childText(node, 'Model')
    if (!manufacturer || !model) {
      skipped++
      continue
    }
    entries.push({
      manufacturer,
      model,
      mode: childText(node, 'Mode'),
      name: childText(node, 'Name'),
      universe: parseIntOr(childText(node, 'Universe'), 0),
      address: parseIntOr(childText(node, 'Address'), 0),
      channels: parseIntOr(childText(node, 'Channels'), 0),
    })
  }

  if (!entries.length) {
    throw new Error('El proyecto de QLC+ no contiene luminarias que se puedan importar.')
  }

  const stage: StageSettings = { ...DEFAULT_STAGE, ...(opts.stage ?? {}) }
  const universes = new Set(entries.map((e) => e.universe))
  const singleUniverse = universes.size === 1

  let matched = 0
  let generated = 0
  const usedLabels = new Set<string>()
  const layout = layoutPositions(entries.length, stage)

  const fixtures: Fixture[] = []
  entries.forEach((entry, index) => {
    let cat = matchCatalog(entry.manufacturer, entry.model)
    if (cat) {
      matched++
    } else {
      cat = getCustomFixture(fallbackId(entry.manufacturer, entry.model))
      if (!cat) {
        cat = makeFallbackFixture(entry)
        generated++
      }
      upsertCustomFixture(cat)
    }

    const label = uniqueLabel(
      entry.name || `${KIND_PREFIX[cat.k] ?? 'L'} ${index + 1}`,
      usedLabels,
    )
    const pos = layout[index]
    const atmosphere = cat.k === 'atmosphere'
    const group = singleUniverse ? 'QLC+' : `QLC U${entry.universe + 1}`

    fixtures.push({
      id: `qlc_${index}_${Math.random().toString(36).slice(2, 8)}`,
      catalogId: cat.id,
      label,
      group,
      x: round2(pos.x),
      y: round2(atmosphere ? 0.6 : stage.trim),
      z: round2(atmosphere ? -stage.depth / 2 + 1.2 : pos.z),
      aimMode: 'target',
      targetX: 0,
      targetZ: 0,
      pan: 0,
      tilt: 0,
      angle: round1(cat.bmax || cat.bmin || 20),
      color: defaultColor(cat),
      intensity: 85,
      gobo: 0,
      dmxMode: entry.mode || undefined,
      dmxUniverse: entry.universe,
      dmxAddress: entry.address,
      dmxChannels: entry.channels || undefined,
    })
  })

  return {
    project: {
      version: FILE_VERSION,
      stage,
      fixtures,
      haze: typeof opts.haze === 'number' ? opts.haze : 0.55,
      showLabels: opts.showLabels !== false,
    },
    source: 'qlc',
    imported: fixtures.length,
    matched,
    generated,
    skipped,
  }
}

interface LayoutPosition {
  x: number
  z: number
}

/** Reparte las luminarias en filas centradas, sin salirse del escenario. */
function layoutPositions(count: number, stage: StageSettings): LayoutPosition[] {
  const usableW = Math.max(1.5, stage.width * 0.82)
  const maxCols = Math.max(1, Math.floor(usableW / 0.95) + 1)
  const cols = Math.min(count, maxCols)
  const rows = Math.ceil(count / cols)
  const spacingX = cols > 1 ? usableW / (cols - 1) : 0
  const rowGap = Math.min(2.4, Math.max(1.1, stage.depth * 0.16))
  // La primera barra va al frente (lado del público); las siguientes, hacia el fondo.
  const firstZ = stage.depth / 2 - 0.5

  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols)
    const inRow = Math.min(cols, count - row * cols)
    const col = i % cols
    return {
      x: inRow === 1 ? 0 : -((inRow - 1) * spacingX) / 2 + col * spacingX,
      z: firstZ - row * rowGap,
    }
  })
}

function uniqueLabel(label: string, used: Set<string>): string {
  let candidate = label.trim() || 'Luminaria'
  let n = 2
  while (used.has(candidate)) {
    candidate = `${label} (${n})`
    n++
  }
  used.add(candidate)
  return candidate
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')

/**
 * Busca la ficha del catálogo que corresponde a un fabricante/modelo de QLC+.
 * El catálogo se genera desde el propio QLC+, así que la coincidencia exacta
 * cubre la mayoría de casos; el resto usa heurísticas conservadoras.
 */
function matchCatalog(manufacturer: string, model: string): CatalogFixture | undefined {
  const nm = norm(manufacturer)
  const nn = norm(model)
  if (!nn) return undefined
  const all = [...CATALOG, ...getCustomFixtures()]

  const exact = all.find((f) => norm(f.m) === nm && norm(f.n) === nn)
  if (exact) return exact

  if (nm) {
    const sameM = all.filter((f) => norm(f.m) === nm)
    const contained = sameM.find((f) => {
      const fn = norm(f.n)
      return fn.includes(nn) || nn.includes(fn)
    })
    if (contained) return contained
  }

  const modelExact = all.find((f) => norm(f.n) === nn)
  if (modelExact) return modelExact

  return undefined
}

function fallbackId(manufacturer: string, model: string): string {
  return `custom:${manufacturer}:${model}`
}

/** Ficha mínima para luminarias de QLC+ que no están en el catálogo. */
function makeFallbackFixture(entry: QlcFixtureEntry): CatalogFixture {
  const kind = kindFromType(`${entry.model} ${entry.name}`)
  const beam = defaultBeam(kind)
  const channels = entry.channels || 1
  return {
    id: fallbackId(entry.manufacturer, entry.model),
    m: entry.manufacturer,
    n: entry.model,
    t: 'QLC+',
    k: kind,
    bmin: beam,
    bmax: beam,
    lm: 0,
    pmin: 0,
    tmax: 0,
    w: 0,
    dw: 0,
    dh: 0,
    dd: 0,
    pw: 0,
    dmx: channels,
    modes: [{ name: entry.mode || 'Principal', channels }],
    f: {
      rgb: false,
      cmy: false,
      wheel: false,
      gobo: false,
      pan: false,
      tilt: false,
      zoom: false,
      strobe: false,
      dimmer: true,
    },
    col: [],
    gobos: [],
    src: 'qlc',
  }
}

const round1 = (v: number) => Math.round(v * 10) / 10
const round2 = (v: number) => Math.round(v * 100) / 100
