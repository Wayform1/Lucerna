import { useEffect, useRef, useState, type MutableRefObject } from 'react'

export type Patch = Record<string, { universe: number; address: number }>
type Mode = 'off' | 'artnet' | 'pro' | 'open'

const bridge = () => (window as any).lucernaDmx as { artnet(ip: string, u: number, d: Uint8Array): void } | undefined
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Convierte los niveles "fixture.canal" en universos de 512 canales. */
function universes(levels: Record<string, number>, patch: Patch) {
  const out = new Map<number, Uint8Array>()
  for (const f of Object.values(patch)) if (!out.has(f.universe)) out.set(f.universe, new Uint8Array(512))
  for (const key in levels) {
    const [id, channel] = key.split('.')
    const f = patch[id]
    const at = f ? f.address + Number(channel) : -1
    if (at >= 0 && at < 512) out.get(f.universe)![at] = Math.round(levels[key])
  }
  return out
}

/** Salida DMX continua. Devuelve los controles para la barra de la consola. */
export function useDmx(levels: MutableRefObject<Record<string, number>>, patch?: Patch) {
  const [mode, setMode] = useState<Mode>('off')
  const [ip, setIp] = useState(() => localStorage.getItem('lucerna-artnet-ip') ?? '255.255.255.255')
  const [usbUniverse, setUsbUniverse] = useState(0)
  const [port, setPort] = useState<any>(null)
  const [error, setError] = useState('')
  const queue = useRef(Promise.resolve())
  const live = useRef({ patch, ip, usbUniverse })
  live.current = { patch, ip, usbUniverse }

  const choose = async (next: Mode) => {
    setError('')
    setMode('off')
    setPort(null)
    if (next === 'pro' || next === 'open') {
      try {
        const serial = (navigator as any).serial
        if (!serial) throw new Error('Este dispositivo no permite DMX USB.')
        setPort(await serial.requestPort())
      } catch (e) {
        setError((e as Error).message)
        return
      }
    }
    setMode(next)
  }

  useEffect(() => {
    if (mode === 'off') return
    let running = true
    const frames = (dark: boolean) => universes(dark ? {} : levels.current, live.current.patch ?? {})
    const run = async () => {
      let writer: any
      try {
        if (mode !== 'artnet') {
          await port.open(mode === 'open' ? { baudRate: 250000, stopBits: 2 } : { baudRate: 57600 })
          writer = port.writable.getWriter()
        }
        const send = async (dark: boolean) => {
          const all = frames(dark)
          if (mode === 'artnet') {
            all.forEach((data, u) => bridge()!.artnet(live.current.ip, u, data))
            return
          }
          const data = all.get(live.current.usbUniverse) ?? new Uint8Array(512)
          if (mode === 'pro') {
            // Enttec DMX USB Pro y compatibles: etiqueta 6, código de inicio 0.
            await writer.write(new Uint8Array([0x7e, 6, 513 & 255, 513 >> 8, 0, ...data, 0xe7]))
          } else {
            // Open DMX (FTDI): el «break» se genera desde aquí.
            await port.setSignals({ break: true })
            await wait(1)
            await port.setSignals({ break: false })
            await writer.write(new Uint8Array([0, ...data]))
          }
        }
        while (running) {
          await send(false)
          await wait(30)
        }
        await send(true) // al apagar la salida se envía un oscuro
        await wait(40)
      } catch (e) {
        setError(`Salida DMX interrumpida: ${(e as Error).message}`)
        setMode('off')
      } finally {
        writer?.releaseLock()
        if (mode !== 'artnet') await port.close().catch(() => {})
      }
    }
    // Espera a que el envío anterior cierre el puerto antes de volver a abrirlo.
    queue.current = queue.current.then(run)
    return () => { running = false }
  }, [mode, port])

  return (
    <>
      <select className="btn subtle" style={{ width: 'auto' }} aria-label="Salida DMX" value={mode} onChange={(e) => choose(e.target.value as Mode)}>
        <option value="off">DMX apagado</option>
        <option value="artnet" disabled={!bridge()}>Art-Net{bridge() ? '' : ' (solo escritorio)'}</option>
        <option value="pro">USB Pro (Enttec o compatible)</option>
        <option value="open">Open DMX (FTDI)</option>
      </select>
      {bridge() && <input className="btn subtle" style={{ width: 150 }} aria-label="IP de Art-Net" size={15} value={ip} onChange={(e) => { setIp(e.target.value); localStorage.setItem('lucerna-artnet-ip', e.target.value) }} />}
      {(mode === 'pro' || mode === 'open') && (
        <select className="btn subtle" style={{ width: 'auto' }} aria-label="Universo USB" value={usbUniverse} onChange={(e) => setUsbUniverse(Number(e.target.value))}>
          {[0, 1, 2, 3].map((u) => <option key={u} value={u}>Universo {u + 1}</option>)}
        </select>
      )}
      {mode !== 'off' && <span role="status" style={{ whiteSpace: 'nowrap' }}>● Enviando</span>}
      {error && <span role="alert">{error}</span>}
    </>
  )
}
