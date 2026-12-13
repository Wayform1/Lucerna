import { getCatalog } from '../../catalog'
import type { Fixture } from '../../types'
import { encodeFixture, resolveMode, type EncodeOptions } from './roles'

export interface PatchEntry {
  id: string
  label: string
  group: string
  fixture: Fixture
  mode: string
  roles: string
  known: boolean
  universe: number
  address: number
  channels: number
}

export interface PatchResult {
  entries: PatchEntry[]
  /** Canales que se solapan entre luminarias con dirección explícita. */
  conflicts: number
  /** Luminarias a las que se asignó dirección automáticamente. */
  autoAssigned: number
}

const CHANNELS = 512

/**
 * Canales que no son de intensidad ni color: el grand master no los toca para
 * que bajar el volumen de la sala no descoloque los moving heads ni los gobos.
 */
const NON_INTENSITY_ROLES = new Set(['p', 'P', 't', 'T', 'z', 'f', 'G', 'h', 'S', 'o'])

function occupiedMap(): Map<number, Uint8Array> {
  return new Map()
}

function blockIsFree(used: Map<number, Uint8Array>, universe: number, start: number, count: number): boolean {
  if (start < 0 || start + count > CHANNELS) return false
  const map = used.get(universe)
  if (!map) return true
  for (let i = 0; i < count; i++) if (map[start + i]) return false
  return true
}

function markUsed(used: Map<number, Uint8Array>, universe: number, start: number, count: number) {
  let map = used.get(universe)
  if (!map) {
    map = new Uint8Array(CHANNELS)
    used.set(universe, map)
  }
  for (let i = 0; i < count; i++) if (start + i < CHANNELS) map[start + i] = 1
}

/** Busca el primer hueco libre, saltando de universo si hace falta. */
function findFree(
  used: Map<number, Uint8Array>,
  universe: number,
  channels: number,
): { universe: number; address: number } {
  const limit = Math.min(32768, universe + 512)
  for (let u = universe; u < limit; u++) {
    for (let address = 0; address + channels <= CHANNELS; address++) {
      if (blockIsFree(used, u, address, channels)) return { universe: u, address }
    }
  }
  // Sin espacio: se coloca al principio del universo original para que el
  // usuario vea el solape en el aviso del parche.
  return { universe, address: 0 }
}

/**
 * Resuelve el parche DMX de un proyecto: conserva las direcciones importadas de
 * QLC+ y reparte las luminarias sin dirección en el primer hueco libre.
 */
export function resolvePatch(fixtures: Fixture[]): PatchResult {
  const used = occupiedMap()
  const entries: PatchEntry[] = []
  let conflicts = 0

  // 1) Reservar las direcciones explícitas y detectar solapes entre ellas.
  for (const f of fixtures) {
    if (f.dmxAddress === undefined) continue
    const { roles } = resolveMode(f)
    const count = Math.max(1, roles.length)
    const universe = f.dmxUniverse ?? 0
    if (!blockIsFree(used, universe, f.dmxAddress, count)) conflicts++
    markUsed(used, universe, f.dmxAddress, count)
  }

  // 2) Asignar el resto y construir las entradas.
  let autoAssigned = 0
  for (const f of fixtures) {
    const { mode, roles, known } = resolveMode(f)
    const channels = Math.max(1, roles.length)
    let universe = f.dmxUniverse ?? 0
    let address = f.dmxAddress

    if (address === undefined) {
      const slot = findFree(used, universe, channels)
      universe = slot.universe
      address = slot.address
      markUsed(used, universe, address, channels)
      autoAssigned++
    }

    entries.push({
      id: f.id,
      label: f.label,
      group: f.group,
      fixture: f,
      mode: mode?.name ?? 'Principal',
      roles,
      known,
      universe,
      address,
      channels,
    })
  }

  entries.sort((a, b) => a.universe - b.universe || a.address - b.address)
  return { entries, conflicts, autoAssigned }
}

/** Devuelve el proyecto con las direcciones calculadas escritas en las luminarias. */
export function applyPatch(fixtures: Fixture[]): Fixture[] {
  const { entries } = resolvePatch(fixtures)
  const byId = new Map(entries.map((e) => [e.id, e]))
  return fixtures.map((f) => {
    const e = byId.get(f.id)
    if (!e) return f
    return {
      ...f,
      dmxUniverse: e.universe,
      dmxAddress: e.address,
      dmxChannels: e.channels,
      dmxMode: f.dmxMode ?? e.mode,
    }
  })
}

export interface FrameOptions {
  /** Grand master 0–1. */
  master: number
  blackout: boolean
  /** Patrón de prueba: recorre intensidades y colores. */
  test: boolean
  /** Fase del patrón de prueba en segundos. */
  phase: number
  /**
   * La salida la manda la consola virtual: no se envía la pose estática del
   * diseñador, solo las funciones activas. El patrón de prueba sigue mandando.
   */
  showMode?: boolean
}

export function entryValues(entry: PatchEntry, opts: FrameOptions, index = 0): Uint8Array {
  const encode: EncodeOptions = { master: opts.blackout ? 0 : opts.master }
  if (opts.test) {
    const wave = 0.5 + 0.5 * Math.sin(opts.phase * 2 * Math.PI - index * 0.7)
    encode.level = 0.18 + 0.82 * wave
    encode.color = hslHex((index / 8 + opts.phase * 0.08) % 1)
  }
  return encodeFixture(entry.fixture, getCatalog(entry.fixture.catalogId), entry.roles, encode)
}

/** Construye los buffers de 512 canales de cada universo con mezcla HTP. */
export function buildUniverses(
  entries: PatchEntry[],
  opts: FrameOptions,
  live?: Map<string, Uint8Array>,
): Map<number, Uint8Array> {
  const universes = new Map<number, Uint8Array>()
  const bufferFor = (universe: number) => {
    let buffer = universes.get(universe)
    if (!buffer) {
      buffer = new Uint8Array(CHANNELS)
      universes.set(universe, buffer)
    }
    return buffer
  }

  // Pose estática del diseñador (o patrón de prueba). En modo consola no se
  // envía: la luz la deciden las funciones de la consola virtual.
  if (!opts.showMode || opts.test) {
    entries.forEach((entry, index) => {
      const buffer = bufferFor(entry.universe)
      const values = entryValues(entry, opts, index)
      const max = Math.min(values.length, CHANNELS - entry.address)
      for (let i = 0; i < max; i++) {
        const target = entry.address + i
        if (values[i] > buffer[target]) buffer[target] = values[i]
      }
    })
  }

  // En modo consola, todos los universos parcheados se envían aunque no haya
  // ninguna función activa: si no, al detener el show el nodo DMX se quedaría
  // con el último valor recibido.
  if (opts.showMode) {
    for (const entry of entries) bufferFor(entry.universe)
  }

  // Funciones activas de la consola virtual, escaladas por el grand master.
  if (live) {
    const scale = opts.blackout ? 0 : Math.min(1, Math.max(0, opts.master))
    for (const entry of entries) {
      const values = live.get(entry.id)
      if (!values) continue
      const buffer = bufferFor(entry.universe)
      const max = Math.min(values.length, CHANNELS - entry.address)
      for (let i = 0; i < max; i++) {
        const target = entry.address + i
        const scalable = !NON_INTENSITY_ROLES.has(entry.roles[i])
        const value = opts.blackout ? 0 : Math.round(values[i] * (scalable ? scale : 1))
        if (value > buffer[target]) buffer[target] = value
      }
    }
  }

  return universes
}

export function hslHex(h: number): string {
  const s = 0.85
  const l = 0.55
  const k = (n: number) => (n + h * 12) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  const to = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`
}
