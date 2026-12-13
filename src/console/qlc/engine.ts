import type { Fixture } from '../../types'
import { resolveMode } from '../dmx/roles'
import type { QlcEfxFunction, QlcFunction, QlcWorkspace } from './workspace'

/**
 * Motor de reproducción de la consola virtual de QLC+.
 *
 * Mantiene qué funciones están activas (con su intensidad) y calcula, en cada
 * trama, los valores de canal de cada luminaria. La mezcla con el parche y el
 * grand master se hace después en `buildUniverses()`.
 *
 * El estado vive fuera de React para que la salida Art-Net no dependa de los
 * repintados de la interfaz; la UI se suscribe a una versión que solo cambia
 * cuando el usuario toca un botón o un fader.
 */

const CHANNELS = 512
const MAX_DEPTH = 5

interface Runtime {
  intensity: number
  startedAt: number
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
}

/** Onda triangular en [-1, 1], usada por los patrones Line y Diamond. */
function triangle(angle: number): number {
  return (2 / Math.PI) * Math.asin(Math.sin(angle))
}

/**
 * Punto del EFX en coordenadas DMX (0–255). Es una aproximación de los
 * algoritmos de QLC+: círculo, ocho, línea y rombo, con rotación y
 * desplazamiento. Suficiente para mover cabezas, no para clonar QLC+ al píxel.
 */
function efxPoint(fn: QlcEfxFunction, cycles: number): { x: number; y: number } {
  const a = cycles * 2 * Math.PI + (fn.phaseX * Math.PI) / 180
  const halfW = fn.width / 2
  const halfH = fn.height / 2
  let px = 0
  let py = 0

  switch (fn.algorithm) {
    case 'Diamond':
      px = triangle(a)
      py = triangle(a + Math.PI / 2)
      break
    case 'Line':
      px = triangle(a)
      break
    case 'Eight':
      px = Math.sin(a)
      py = Math.sin(2 * a)
      break
    case 'Circle':
    default:
      px = Math.cos(a)
      py = Math.sin(a)
      break
  }

  px *= halfW
  py *= halfH

  const rotation = (fn.rotation * Math.PI) / 180
  const rx = px * Math.cos(rotation) - py * Math.sin(rotation)
  const ry = px * Math.sin(rotation) + py * Math.cos(rotation)

  return {
    x: Math.min(255, Math.max(0, fn.offsetX + rx)),
    y: Math.min(255, Math.max(0, fn.offsetY + ry)),
  }
}

class ShowEngine {
  private workspace: QlcWorkspace | null = null
  /** Luminaria del proyecto que corresponde a cada índice del workspace. */
  private fixtureRefs: (Fixture | undefined)[] = []
  private fixtureIds: (string | undefined)[] = []
  private functions = new Map<number, QlcFunction>()
  private active = new Map<number, Runtime>()
  private flashPrev = new Map<number, number>()
  private version = 0
  private listeners = new Set<() => void>()

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getVersion = (): number => this.version

  /** Carga un workspace y las luminarias del proyecto (mismo orden). */
  configure(workspace: QlcWorkspace | null, fixtures: Fixture[]): void {
    this.workspace = workspace
    // QLC+ referencia las luminarias por índice; se intenta casar por nombre
    // para que «Usar diseño» siga apuntando a las mismas luces.
    const byLabel = new Map<string, Fixture>()
    for (const fixture of fixtures) {
      if (!byLabel.has(fixture.label)) byLabel.set(fixture.label, fixture)
    }
    this.fixtureRefs = workspace
      ? workspace.fixtures.map((fixture, index) => byLabel.get(fixture.name) ?? fixtures[index])
      : []
    this.fixtureIds = this.fixtureRefs.map((fixture) => fixture?.id)
    this.functions = new Map((workspace?.functions ?? []).map((fn) => [fn.id, fn]))
    this.active.clear()
    this.flashPrev.clear()
    this.changed()
  }

  get hasShow(): boolean {
    return Boolean(this.workspace && this.workspace.widgets.length)
  }

  isActive(id: number): boolean {
    return this.active.has(id)
  }

  intensityOf(id: number): number {
    return this.active.get(id)?.intensity ?? 0
  }

  isFlashing(id: number): boolean {
    return this.flashPrev.has(id)
  }

  setActive(id: number, on: boolean, now = Date.now()): void {
    if (on) {
      const current = this.active.get(id)
      this.active.set(id, { intensity: current?.intensity ?? 1, startedAt: current?.startedAt ?? now })
    } else {
      this.active.delete(id)
      this.flashPrev.delete(id)
    }
    this.changed()
  }

  toggle(id: number, now = Date.now()): void {
    this.setActive(id, !this.active.has(id), now)
  }

  /** Activa una función y detiene las demás de su SoloFrame. */
  activateExclusive(id: number, group: number[], now = Date.now()): void {
    for (const other of group) {
      if (other === id) continue
      this.active.delete(other)
      this.flashPrev.delete(other)
    }
    this.active.set(id, { intensity: 1, startedAt: now })
    this.changed()
  }

  setIntensity(id: number, value: number, now = Date.now()): void {
    const intensity = clamp01(value)
    if (intensity <= 0) {
      this.active.delete(id)
      this.flashPrev.delete(id)
    } else {
      const current = this.active.get(id)
      this.active.set(id, { intensity, startedAt: current?.startedAt ?? now })
    }
    this.changed()
  }

  /** Flash momentáneo: al soltar se recupera la intensidad anterior. */
  setFlash(id: number, on: boolean, now = Date.now()): void {
    if (on) {
      if (!this.flashPrev.has(id)) this.flashPrev.set(id, this.intensityOf(id))
      const current = this.active.get(id)
      this.active.set(id, { intensity: 1, startedAt: current?.startedAt ?? now })
    } else {
      const previous = this.flashPrev.get(id) ?? 0
      this.flashPrev.delete(id)
      if (previous <= 0) {
        this.active.delete(id)
      } else {
        const current = this.active.get(id)
        this.active.set(id, { intensity: previous, startedAt: current?.startedAt ?? now })
      }
    }
    this.changed()
  }

  stopAll(): void {
    this.active.clear()
    this.flashPrev.clear()
    this.changed()
  }

  /** Valores por luminaria (id de Lucerna → 512 canales) en el instante `now`. */
  render(now = Date.now()): Map<string, Uint8Array> {
    const out = new Map<string, Uint8Array>()
    if (!this.workspace) return out
    for (const [id, runtime] of this.active) {
      const fn = this.functions.get(id)
      if (fn) this.apply(fn, runtime, now, out, 1, 0)
    }
    return out
  }

  private changed(): void {
    this.version++
    for (const listener of this.listeners) listener()
  }

  private layerFor(out: Map<string, Uint8Array>, fixtureIndex: number): Uint8Array | null {
    const id = this.fixtureIds[fixtureIndex]
    if (!id) return null
    let layer = out.get(id)
    if (!layer) {
      layer = new Uint8Array(CHANNELS)
      out.set(id, layer)
    }
    return layer
  }

  private write(layer: Uint8Array, channel: number, value: number, scale: number): void {
    if (channel < 0 || channel >= CHANNELS) return
    const scaled = Math.round(Math.min(255, Math.max(0, value)) * scale)
    if (scaled > layer[channel]) layer[channel] = scaled
  }

  private apply(
    fn: QlcFunction,
    runtime: Runtime,
    now: number,
    out: Map<string, Uint8Array>,
    weight: number,
    depth: number,
  ): void {
    if (weight <= 0 || depth > MAX_DEPTH) return
    const scale = runtime.intensity * weight

    if (fn.type === 'Scene') {
      for (const value of fn.values) {
        const layer = this.layerFor(out, value.fixture)
        if (!layer) continue
        for (const [channel, level] of value.channels) this.write(layer, channel, level, scale)
      }
      return
    }

    if (fn.type === 'Chaser') {
      this.applyChaser(fn, runtime, now, out, weight, depth)
      return
    }

    if (fn.type === 'Collection') {
      for (const id of fn.functions) {
        const child = this.functions.get(id)
        if (child) this.apply(child, runtime, now, out, weight, depth + 1)
      }
      return
    }

    if (fn.type === 'EFX') {
      this.applyEfx(fn, runtime, now, out, scale)
    }
  }

  private applyChaser(
    fn: Extract<QlcFunction, { type: 'Chaser' }>,
    runtime: Runtime,
    now: number,
    out: Map<string, Uint8Array>,
    weight: number,
    depth: number,
  ): void {
    const steps = fn.steps.filter((step) => this.functions.has(step.functionId))
    if (!steps.length) return

    const durations = steps.map((step) =>
      step.hold > 0 ? step.hold : fn.duration > 0 ? fn.duration : 1000,
    )
    const total = durations.reduce((sum, value) => sum + value, 0) || 1000
    let position = Math.max(0, now - runtime.startedAt) % total
    let index = 0
    for (let i = 0; i < steps.length; i++) {
      if (position < durations[i]) {
        index = i
        break
      }
      position -= durations[i]
      index = (i + 1) % steps.length
    }

    const current = this.functions.get(steps[index].functionId)
    if (!current) return
    const fadeIn = steps[index].fadeIn > 0 ? steps[index].fadeIn : fn.fadeIn
    const fade = fadeIn > 0 ? Math.min(1, position / fadeIn) : 1

    if (fade < 1) {
      const previous = this.functions.get(steps[(index - 1 + steps.length) % steps.length].functionId)
      if (previous) this.apply(previous, runtime, now, out, weight * (1 - fade), depth + 1)
    }
    this.apply(current, runtime, now, out, weight * fade, depth + 1)
  }

  private applyEfx(
    fn: QlcEfxFunction,
    runtime: Runtime,
    now: number,
    out: Map<string, Uint8Array>,
    scale: number,
  ): void {
    if (!fn.fixtures.length || scale <= 0) return
    const cycles = Math.max(0, now - runtime.startedAt) / fn.duration
    const point = efxPoint(fn, cycles)

    for (const fixtureIndex of fn.fixtures) {
      const fixture = this.fixtureRefs[fixtureIndex]
      if (!fixture) continue
      const { roles } = resolveMode(fixture)
      const pan = roles.indexOf('p') >= 0 ? roles.indexOf('p') : roles.indexOf('P')
      const tilt = roles.indexOf('t') >= 0 ? roles.indexOf('t') : roles.indexOf('T')
      if (pan < 0 && tilt < 0) continue
      const layer = this.layerFor(out, fixtureIndex)
      if (!layer) continue
      if (pan >= 0) this.write(layer, pan, point.x, scale)
      if (tilt >= 0) this.write(layer, tilt, point.y, scale)
    }
  }
}

export const showEngine = new ShowEngine()
