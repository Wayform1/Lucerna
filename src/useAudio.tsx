import { useEffect, useRef, useState } from 'react'

export interface Pulse { depth: number; env: number; beat: number }

/**
 * Escucha una entrada de audio y detecta el ritmo con los graves.
 * - pulse.beat cuenta los tiempos detectados.
 * - pulse.env (0 a 1) sigue el volumen de los graves, para modular la intensidad.
 */
export function useAudio() {
  const [on, setOn] = useState(false)
  const [depth, setDepth] = useState(0)
  const [sens, setSens] = useState(5)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [device, setDevice] = useState('')
  const [error, setError] = useState('')
  const [led, setLed] = useState(false)
  const pulse = useRef<Pulse>({ depth: 0, env: 1, beat: 0 })
  const cfg = useRef({ sens })
  cfg.current = { sens }
  pulse.current.depth = depth / 100

  useEffect(() => {
    if (!on) { pulse.current.env = 1; return }
    let stop = false
    let ctx: AudioContext | undefined
    let stream: MediaStream | undefined
    let timer = 0
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { deviceId: device ? { exact: device } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        })
        if (stop) return stream.getTracks().forEach((t) => t.stop())
        setError('')
        setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'))
        ctx = new AudioContext()
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 2048
        analyser.smoothingTimeConstant = 0.2
        ctx.createMediaStreamSource(stream).connect(analyser)
        const data = new Uint8Array(analyser.frequencyBinCount)
        const history: number[] = []
        let last = 0, peak = 0.2, prev = 0
        timer = window.setInterval(() => {
          analyser.getByteFrequencyData(data)
          let sum = 0
          for (let i = 1; i <= 7; i++) sum += data[i] // unos 20 a 150 Hz
          const bass = sum / 7 / 255
          peak = Math.max(bass, peak * 0.997)
          const norm = Math.min(1, bass / Math.max(peak, 0.2))
          const p = pulse.current
          p.env = norm > p.env ? norm : p.env * 0.8 + norm * 0.2
          const avg = history.length ? history.reduce((a, b) => a + b, 0) / history.length : 0
          history.push(bass)
          if (history.length > 40) history.shift()
          const ratio = Math.max(1.05, 1.5 - 0.045 * cfg.current.sens)
          const now = performance.now()
          if (bass > 0.12 && bass > avg * ratio && bass > prev && now - last > 280) {
            last = now
            setLed(true)
            setTimeout(() => setLed(false), 80)
            p.beat++
          }
          prev = bass
        }, 30)
      } catch (e) {
        setError(`Audio: ${(e as Error).message}`)
        setOn(false)
      }
    })()
    return () => {
      stop = true
      clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
      ctx?.close()
    }
  }, [on, device])

  const controls = (
    <>
      <button className="btn subtle" style={{ width: 'auto', whiteSpace: 'nowrap' }} aria-pressed={on} onClick={() => setOn(!on)}>
        <span style={{ color: led ? '#ffb54a' : undefined }}>{on ? '●' : '○'}</span> Audio
      </button>
      {on && (
        <>
          {devices.length > 1 && (
            <select className="btn subtle" style={{ width: 130 }} aria-label="Entrada de audio" value={device} onChange={(e) => setDevice(e.target.value)}>
              <option value="">Entrada por defecto</option>
              {devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Entrada'}</option>)}
            </select>
          )}
          <select className="btn subtle" style={{ width: 'auto' }} aria-label="Pulso con graves" value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
            {[0, 25, 50, 75, 100].map((v) => <option key={v} value={v}>{v ? `Pulso ${v}%` : 'Sin pulso'}</option>)}
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, whiteSpace: 'nowrap' }}>
            Sensibilidad
            <input type="range" min={1} max={10} value={sens} onChange={(e) => setSens(Number(e.target.value))} style={{ width: 70 }} />
          </label>
        </>
      )}
      {error && <span role="alert">{error}</span>}
    </>
  )
  return { controls, pulse, start: () => setOn(true) }
}
