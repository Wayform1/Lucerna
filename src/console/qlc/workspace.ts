import { XMLParser } from 'fast-xml-parser'

/**
 * Lectura de la consola virtual de QLC+.
 *
 * Un workspace `.qxw` guarda mucho más que luminarias y direcciones DMX:
 * - `Engine/Function`: escenas (valores de canal), chasers, colecciones, EFX…
 * - `VirtualConsole`: la disposición real de frames, botones y faders.
 *
 * Este módulo traduce ese árbol a un formato plano y serializable (sin Map ni
 * clases) para poder guardarlo en localStorage y reproducirlo en Lucerna.
 */

export interface QlcFont {
  family: string
  /** Tamaño en píxeles, ya convertido desde los puntos de Qt. */
  size: number
  bold: boolean
}

export interface QlcWidgetBase {
  caption: string
  x: number
  y: number
  w: number
  h: number
  visible: boolean
  fg?: string
  bg?: string
  font?: QlcFont
}

export interface QlcFrameWidget extends QlcWidgetBase {
  kind: 'frame'
  solo: boolean
  header: boolean
  children: QlcWidget[]
}

export interface QlcButtonWidget extends QlcWidgetBase {
  kind: 'button'
  functionId: number | null
  action: string
}

export interface QlcSliderWidget extends QlcWidgetBase {
  kind: 'slider'
  functionId: number | null
  mode: string
  inverted: boolean
  /** Posición guardada por QLC+ (0–255). */
  value: number
}

export interface QlcUnknownWidget extends QlcWidgetBase {
  kind: 'unknown'
  type: string
}

export type QlcWidget = QlcFrameWidget | QlcButtonWidget | QlcSliderWidget | QlcUnknownWidget

export interface QlcSceneValue {
  /** Índice de la luminaria dentro del proyecto (orden del workspace). */
  fixture: number
  /** Pares canal dentro del modo (base 0) → valor 0–255. */
  channels: [number, number][]
}

export interface QlcSceneFunction {
  id: number
  type: 'Scene'
  name: string
  values: QlcSceneValue[]
}

export interface QlcChaserStep {
  functionId: number
  hold: number
  fadeIn: number
  fadeOut: number
}

export interface QlcChaserFunction {
  id: number
  type: 'Chaser'
  name: string
  steps: QlcChaserStep[]
  duration: number
  fadeIn: number
  fadeOut: number
}

export interface QlcCollectionFunction {
  id: number
  type: 'Collection'
  name: string
  functions: number[]
}

export interface QlcEfxFunction {
  id: number
  type: 'EFX'
  name: string
  fixtures: number[]
  duration: number
  width: number
  height: number
  rotation: number
  offsetX: number
  offsetY: number
  algorithm: string
  phaseX: number
  phaseY: number
}

export interface QlcUnsupportedFunction {
  id: number
  type: 'Unsupported'
  /** Tipo original de QLC+ (RGBMatrix, Show…). */
  kind: string
  name: string
  reason: string
}

export type QlcFunction =
  | QlcSceneFunction
  | QlcChaserFunction
  | QlcCollectionFunction
  | QlcEfxFunction
  | QlcUnsupportedFunction

export interface QlcWorkspace {
  /** Luminarias en el mismo orden que el proyecto de Lucerna. */
  fixtures: { id: number; name: string }[]
  functions: QlcFunction[]
  widgets: QlcWidget[]
  width: number
  height: number
  /** Funciones que todavía no se pueden reproducir (p. ej. RGB Matrix). */
  unsupported: string[]
}

export const SUPPORTED_FUNCTION_TYPES = ['Scene', 'Chaser', 'Collection', 'EFX'] as const

export function isSupportedFunction(fn: QlcFunction): boolean {
  return (SUPPORTED_FUNCTION_TYPES as readonly string[]).includes(fn.type)
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  parseTagValue: false,
  parseAttributeValue: false,
  ignoreDeclaration: true,
  ignorePiTags: true,
})

/* ------------------------------------------------------------------ */
/* Utilidades de lectura                                               */
/* ------------------------------------------------------------------ */

type XmlNode = Record<string, unknown>

function obj(value: unknown): XmlNode {
  return value && typeof value === 'object' ? (value as XmlNode) : {}
}

function arr(value: unknown): unknown[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

function text(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number') return String(value)
  const node = obj(value)
  const inner = node['#text']
  return typeof inner === 'string' ? inner.trim() : typeof inner === 'number' ? String(inner) : ''
}

function attr(node: XmlNode, name: string): string {
  const value = node[`@_${name}`]
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''
}

function int(value: unknown, fallback = 0): number {
  const n = Number.parseInt(text(value), 10)
  return Number.isFinite(n) ? n : fallback
}

function clampByte(value: number): number {
  return Math.min(255, Math.max(0, Math.round(value)))
}

const UNSUPPORTED_REASONS: Record<string, string> = {
  RGBMatrix: 'matriz RGB',
  Show: 'show con audio',
  Audio: 'audio',
  Video: 'vídeo',
  Sequence: 'secuencia',
  Script: 'script',
  Remote: 'control remoto',
}

const UNSUPPORTED_WIDGETS = new Set([
  'XYPad',
  'CueList',
  'SpeedDial',
  'AudioTriggers',
  'Animation',
  'Clock',
  'Command',
  'InputControls',
  'Knob',
])

/* ------------------------------------------------------------------ */
/* Colores y fuentes                                                   */
/* ------------------------------------------------------------------ */

/** QLC+ guarda colores como ARGB decimal (0xAARRGGBB) o "Default". */
function colorOf(value: unknown): string | undefined {
  const raw = text(value)
  if (!raw || raw === 'Default') return undefined
  const n = Number.parseInt(raw, 10)
  if (!Number.isFinite(n)) return undefined
  const rgb = (n >>> 0) & 0xffffff
  return `#${rgb.toString(16).padStart(6, '0')}`
}

/** "Segoe UI,14,-1,5,700,..." → familia, tamaño en px y negrita. */
function fontOf(value: unknown): QlcFont | undefined {
  const raw = text(value)
  if (!raw || raw === 'Default') return undefined
  const parts = raw.split(',')
  const family = (parts[0] || 'Segoe UI').trim()
  const points = Number.parseInt(parts[1] ?? '', 10)
  const pixels = Number.parseInt(parts[2] ?? '', 10)
  const weight = Number.parseInt(parts[4] ?? '', 10)
  const size = points > 0 ? points * 1.25 : pixels > 0 ? pixels : 12
  return {
    family,
    size: Math.min(48, Math.max(8, size)),
    bold: Number.isFinite(weight) ? weight >= 600 : false,
  }
}

/* ------------------------------------------------------------------ */
/* Widgets                                                             */
/* ------------------------------------------------------------------ */

function geometryOf(node: XmlNode): QlcWidgetBase | null {
  const state = obj(node.WindowState)
  if (!state['@_X'] && !state['@_Y']) return null
  const appearance = obj(node.Appearance)
  return {
    caption: attr(node, 'Caption'),
    x: int(attr(state, 'X')),
    y: int(attr(state, 'Y')),
    w: Math.max(8, int(attr(state, 'Width'), 60)),
    h: Math.max(8, int(attr(state, 'Height'), 40)),
    visible: attr(state, 'Visible') !== 'False',
    fg: colorOf(appearance.ForegroundColor),
    bg: colorOf(appearance.BackgroundColor),
    font: fontOf(appearance.Font),
  }
}

function functionRef(value: unknown): number | null {
  if (value === undefined || value === null) return null
  if (typeof value === 'string' || typeof value === 'number') {
    const n = int(value, -1)
    return n >= 0 ? n : null
  }
  const node = obj(value)
  const raw = node['@_ID'] ?? node.ID ?? node['#text']
  const n = int(raw, -1)
  return n >= 0 ? n : null
}

function parseWidget(tag: string, raw: unknown): QlcWidget | null {
  const node = obj(raw)
  const base = geometryOf(node)
  if (!base) return null

  if (tag === 'Frame' || tag === 'SoloFrame') {
    const children = parseWidgets(node)
    return {
      ...base,
      kind: 'frame',
      solo: tag === 'SoloFrame',
      header: text(node.ShowHeader) !== 'False',
      children,
    }
  }

  if (tag === 'Button') {
    return {
      ...base,
      kind: 'button',
      functionId: functionRef(node.Function),
      action: text(node.Action) || 'Toggle',
    }
  }

  if (tag === 'Slider') {
    const playback = obj(node.Playback)
    const modeNode = node.SliderMode
    const mode = text(modeNode) || 'Playback'
    const level = obj(node.Level)
    return {
      ...base,
      kind: 'slider',
      functionId: functionRef(playback.Function ?? node.Function),
      mode,
      inverted: attr(node, 'InvertedAppearance') === 'true',
      value: clampByte(int(attr(level, 'Value'), 0)),
    }
  }

  if (UNSUPPORTED_WIDGETS.has(tag)) {
    return { ...base, kind: 'unknown', type: tag }
  }

  return null
}

function parseWidgets(container: XmlNode): QlcWidget[] {
  const out: QlcWidget[] = []
  for (const [tag, value] of Object.entries(container)) {
    if (tag.startsWith('@_') || tag === '#text') continue
    for (const raw of arr(value)) {
      const widget = parseWidget(tag, raw)
      if (widget) {
        out.push(widget)
      } else if (tag === 'Frame' || tag === 'SoloFrame') {
        // Frame contenedor sin geometría (el marco raíz de QLC+): sus hijos suben.
        out.push(...parseWidgets(obj(raw)))
      }
    }
  }
  return out
}

/* ------------------------------------------------------------------ */
/* Funciones                                                           */
/* ------------------------------------------------------------------ */

function parseEfx(
  node: XmlNode,
  id: number,
  name: string,
  fixtureIndex: Map<number, number>,
): QlcEfxFunction {
  const speed = obj(node.Speed)
  const axes = arr(node.Axis).map((raw) => {
    const axis = obj(raw)
    return {
      name: attr(axis, 'Name'),
      offset: int(axis.Offset, 127),
      phase: int(axis.Phase, 0),
    }
  })
  const axisX = axes.find((a) => a.name === 'X')
  const axisY = axes.find((a) => a.name === 'Y')
  return {
    id,
    type: 'EFX',
    name,
    fixtures: arr(node.Fixture)
      .map((raw) => fixtureIndex.get(int(obj(raw).ID, -1)))
      .filter((index): index is number => index !== undefined),
    duration: Math.max(50, int(attr(speed, 'Duration'), 1000)),
    width: clampByte(int(node.Width, 0)),
    height: clampByte(int(node.Height, 0)),
    rotation: int(node.Rotation, 0),
    offsetX: axisX?.offset ?? 127,
    offsetY: axisY?.offset ?? 127,
    algorithm: text(node.Algorithm) || 'Circle',
    phaseX: axisX?.phase ?? 0,
    phaseY: axisY?.phase ?? 0,
  }
}

function parseFunction(
  raw: unknown,
  fixtureIndex: Map<number, number>,
): QlcFunction | null {
  const node = obj(raw)
  const id = int(attr(node, 'ID'), -1)
  if (id < 0) return null
  const type = attr(node, 'Type') || 'Scene'
  const name = attr(node, 'Name') || `Función ${id}`

  if (type === 'Scene') {
    const values: QlcSceneValue[] = []
    for (const rawVal of arr(node.FixtureVal)) {
      const val = obj(rawVal)
      const fixture = fixtureIndex.get(int(attr(val, 'ID'), -1))
      if (fixture === undefined) continue
      const numbers = text(val)
        .split(',')
        .map((part) => Number.parseInt(part.trim(), 10))
        .filter((n) => Number.isFinite(n))
      const channels: [number, number][] = []
      for (let i = 0; i + 1 < numbers.length; i += 2) {
        channels.push([numbers[i], clampByte(numbers[i + 1])])
      }
      if (channels.length) values.push({ fixture, channels })
    }
    return { id, type: 'Scene', name, values }
  }

  if (type === 'Chaser') {
    const speed = obj(node.Speed)
    const steps: QlcChaserStep[] = []
    for (const rawStep of arr(node.Step)) {
      const step = obj(rawStep)
      const target = int(step['#text'], -1)
      if (target < 0) continue
      steps.push({
        functionId: target,
        hold: int(attr(step, 'Hold'), 0),
        fadeIn: int(attr(step, 'FadeIn'), 0),
        fadeOut: int(attr(step, 'FadeOut'), 0),
      })
    }
    return {
      id,
      type: 'Chaser',
      name,
      steps,
      duration: Math.max(50, int(attr(speed, 'Duration'), 1000)),
      fadeIn: int(attr(speed, 'FadeIn'), 0),
      fadeOut: int(attr(speed, 'FadeOut'), 0),
    }
  }

  if (type === 'Collection') {
    return {
      id,
      type: 'Collection',
      name,
      functions: arr(node.Function)
        .map((ref) => functionRef(ref))
        .filter((ref): ref is number => ref !== null),
    }
  }

  if (type === 'EFX') {
    return parseEfx(node, id, name, fixtureIndex)
  }

  return {
    id,
    type: 'Unsupported',
    kind: type,
    name,
    reason: UNSUPPORTED_REASONS[type] ?? `función ${type}`,
  }
}

/* ------------------------------------------------------------------ */
/* Entrada                                                             */
/* ------------------------------------------------------------------ */

/**
 * Lee la consola virtual de un workspace de QLC+. Devuelve `null` si el archivo
 * no es un workspace o no contiene ningún widget que se pueda mostrar.
 */
export function parseQlcWorkspace(xml: string): QlcWorkspace | null {
  let root: XmlNode
  try {
    root = obj(obj(parser.parse(xml)).Workspace)
  } catch {
    return null
  }
  const engine = obj(root.Engine)
  if (!engine || !root.VirtualConsole) return null

  // Índice de luminarias: mismo orden y mismo filtro que la importación de Lucerna.
  const fixtures: QlcWorkspace['fixtures'] = []
  const fixtureIndex = new Map<number, number>()
  for (const raw of arr(engine.Fixture)) {
    const node = obj(raw)
    if (!text(node.Manufacturer) || !text(node.Model)) continue
    const id = int(node.ID, fixtures.length)
    fixtureIndex.set(id, fixtures.length)
    fixtures.push({ id, name: text(node.Name) || `Luminaria ${id}` })
  }

  const functions: QlcFunction[] = []
  for (const raw of arr(engine.Function)) {
    const fn = parseFunction(raw, fixtureIndex)
    if (fn) functions.push(fn)
  }

  const widgets = parseWidgets(obj(root.VirtualConsole))

  let width = 0
  let height = 0
  for (const widget of widgets) {
    width = Math.max(width, widget.x + widget.w)
    height = Math.max(height, widget.y + widget.h)
  }

  return {
    fixtures,
    functions,
    widgets,
    width: Math.max(320, width + 24),
    height: Math.max(240, height + 24),
    unsupported: functions.filter((fn) => !isSupportedFunction(fn)).map((fn) => fn.name),
  }
}

/** Recorre un frame y devuelve las funciones de sus botones (para SoloFrame). */
export function functionIdsIn(widget: QlcWidget): number[] {
  if (widget.kind === 'button') return widget.functionId === null ? [] : [widget.functionId]
  if (widget.kind === 'slider') return widget.functionId === null ? [] : [widget.functionId]
  if (widget.kind === 'frame') return widget.children.flatMap(functionIdsIn)
  return []
}
