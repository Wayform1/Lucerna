/** Puente con el proceso principal de Electron. En navegador no existe. */

export interface BridgeResult {
  ok: boolean
  error?: string
}

export interface BridgeStartConfig {
  target: string
  broadcast: boolean
  port?: number
}

export interface BridgeStats {
  packets: number
  bytes: number
  errors: number
  lastError?: string
  listening: boolean
  received: number
  lastReceiveAt: number
  target: string
}

export interface DmxBridge {
  start: (config: BridgeStartConfig) => Promise<BridgeResult>
  send: (packet: Uint8Array) => void
  stop: () => Promise<void>
  listen: (on: boolean) => Promise<BridgeResult>
  onPacket: (cb: (data: Uint8Array) => void) => () => void
  onStats: (cb: (stats: BridgeStats) => void) => () => void
  onError: (cb: (message: string) => void) => () => void
}

export interface DesktopBridge {
  platform: string
  openConsole?: () => Promise<BridgeResult>
  dmx?: DmxBridge
}

interface LucernaWindow {
  lucerna?: DesktopBridge
}

export function desktop(): DesktopBridge | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as LucernaWindow).lucerna ?? null
}

export function dmxBridge(): DmxBridge | null {
  return desktop()?.dmx ?? null
}

export function isDesktop(): boolean {
  return Boolean(desktop()?.dmx)
}

/** Abre la consola en una ventana aparte (solo escritorio). */
export async function openConsole(): Promise<BridgeResult> {
  const api = desktop()
  if (api?.openConsole) return api.openConsole()
  if (typeof window !== 'undefined') {
    window.open(new URL('console.html', window.location.href).href, '_blank', 'noopener')
    return { ok: true }
  }
  return { ok: false, error: 'La consola solo está disponible en la app de escritorio.' }
}
