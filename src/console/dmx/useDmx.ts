import { useEffect, useMemo, useRef, useState } from 'react'
import { useConsoleStore } from '../store'
import { showEngine } from '../qlc/engine'
import { buildArtDmx, parseArtDmx, universeToPort } from './artnet'
import { dmxBridge, type BridgeStats } from './bridge'
import { buildUniverses, resolvePatch, type PatchResult } from './patch'

let latestOutput = new Map<number, Uint8Array>()
let latestInput = new Map<number, Uint8Array>()

export function outputFrames(): Map<number, Uint8Array> {
  return latestOutput
}

export function inputFrames(): Map<number, Uint8Array> {
  return latestInput
}

/** Parche DMX del proyecto, recalculado solo cuando cambian las luminarias. */
export function usePatch(): PatchResult {
  const fixtures = useConsoleStore((s) => s.project?.fixtures)
  return useMemo(() => resolvePatch(fixtures ?? []), [fixtures])
}

export interface OutputStatus {
  supported: boolean
  running: boolean
  error: string | null
  stats: BridgeStats | null
}

const EMPTY_STATS: BridgeStats = {
  packets: 0,
  bytes: 0,
  errors: 0,
  listening: false,
  received: 0,
  lastReceiveAt: 0,
  target: '',
}

/**
 * Bucle de salida Art-Net. Se ejecuta a `fps` aunque la ventana esté en segundo
 * plano (la ventana de la consola desactiva el throttling de Electron).
 */
export function useDmxOutput(): OutputStatus {
  const settings = useConsoleStore((s) => s.settings)
  const showMode = useConsoleStore((s) => Boolean(s.workspace))
  const entries = usePatch().entries
  const bridge = useMemo(() => dmxBridge(), [])
  const supported = Boolean(bridge)

  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<BridgeStats | null>(null)
  const [running, setRunning] = useState(false)

  const latest = useRef({ entries, settings, showMode })
  latest.current = { entries, settings, showMode }

  // Arranque y parada del socket de envío.
  useEffect(() => {
    if (!bridge) return
    if (!settings.enabled) {
      setRunning(false)
      bridge.stop().catch(() => undefined)
      return
    }
    let active = true
    const offStats = bridge.onStats((s) => active && setStats(s))
    const offError = bridge.onError((message) => active && setError(message))
    bridge
      .start({ target: settings.target, broadcast: settings.broadcast })
      .then((result) => {
        if (!active) return
        setRunning(result.ok)
        setError(result.ok ? null : (result.error ?? 'No se pudo abrir el puerto UDP.'))
      })
      .catch((err: unknown) => {
        if (!active) return
        setRunning(false)
        setError(err instanceof Error ? err.message : 'No se pudo abrir el puerto UDP.')
      })
    return () => {
      active = false
      offStats()
      offError()
      bridge.stop().catch(() => undefined)
    }
  }, [bridge, settings.enabled, settings.target, settings.broadcast])

  // Bucle de tramas.
  useEffect(() => {
    if (!bridge || !settings.enabled) return
    let sequence = 0
    let phase = 0
    const period = 1000 / Math.max(1, Math.min(60, settings.fps))
    const timer = window.setInterval(() => {
      const { entries: list, settings: s, showMode: show } = latest.current
      phase += period / 1000
      const frames = buildUniverses(
        list,
        { master: s.master, blackout: s.blackout, test: s.test, phase, showMode: show },
        showEngine.render(),
      )
      latestOutput = frames
      frames.forEach((data, universe) => {
        sequence = (sequence % 255) + 1
        bridge.send(buildArtDmx(universeToPort(universe), data, sequence))
      })
    }, period)
    return () => {
      window.clearInterval(timer)
      latestOutput = new Map()
    }
  }, [bridge, settings.enabled, settings.fps])

  // Mantener una instantánea de las tramas aunque la salida esté apagada.
  const monitorTimer = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (settings.enabled) return
    const id = window.setInterval(() => {
      const { entries: list, settings: s, showMode: show } = latest.current
      latestOutput = buildUniverses(
        list,
        { master: s.master, blackout: s.blackout, test: s.test, phase: 0, showMode: show },
        showEngine.render(),
      )
    }, 250)
    monitorTimer.current = id
    return () => window.clearInterval(id)
  }, [settings.enabled])

  return {
    supported,
    running: running && settings.enabled,
    error: supported ? error : 'La salida Art-Net necesita la app de escritorio (Electron).',
    stats: stats ?? EMPTY_STATS,
  }
}

export interface InputStatus {
  supported: boolean
  listening: boolean
  error: string | null
  received: number
  lastAt: number
}

/** Escucha Art-Net de QLC+ u otra consola para comprobar el parche. */
export function useArtNetInput(enabled: boolean): InputStatus {
  const bridge = useMemo(() => dmxBridge(), [])
  const supported = Boolean(bridge)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [received, setReceived] = useState(0)
  const [lastAt, setLastAt] = useState(0)

  useEffect(() => {
    if (!bridge || !enabled) {
      setListening(false)
      return
    }
    let active = true
    const offPacket = bridge.onPacket((data) => {
      const packet = parseArtDmx(data)
      if (!packet) return
      const next = new Map(latestInput)
      next.set(packet.universe, packet.data)
      latestInput = next
      setReceived((n) => n + 1)
      setLastAt(Date.now())
    })
    const offError = bridge.onError((message) => active && setError(message))
    bridge
      .listen(true)
      .then((result) => {
        if (!active) return
        setListening(result.ok)
        if (!result.ok) setError(result.error ?? 'No se pudo escuchar el puerto 6454.')
      })
      .catch((err: unknown) => active && setError(err instanceof Error ? err.message : 'Error de red.'))
    return () => {
      active = false
      offPacket()
      offError()
      bridge.listen(false).catch(() => undefined)
      latestInput = new Map()
    }
  }, [bridge, enabled])

  return { supported, listening, error, received, lastAt }
}

/** Lee las tramas de salida a ~8 Hz para el monitor de canales. */
export function useOutputFrames(interval = 120): Map<number, Uint8Array> {
  const [frames, setFrames] = useState<Map<number, Uint8Array>>(latestOutput)
  useEffect(() => {
    const id = window.setInterval(() => setFrames(new Map(latestOutput)), interval)
    return () => window.clearInterval(id)
  }, [interval])
  return frames
}

export function useInputFrames(enabled: boolean, interval = 120): Map<number, Uint8Array> {
  const [frames, setFrames] = useState<Map<number, Uint8Array>>(latestInput)
  useEffect(() => {
    if (!enabled) {
      setFrames(new Map())
      return
    }
    const id = window.setInterval(() => setFrames(new Map(latestInput)), interval)
    return () => window.clearInterval(id)
  }, [enabled, interval])
  return frames
}
