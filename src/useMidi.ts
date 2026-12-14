import { useEffect, useRef, useState, type MutableRefObject } from 'react'

export interface MidiBind { note: boolean; ch: number; n: number }
export type MidiMap = Record<string, MidiBind>
const KEY = 'lucerna-midi-v1'

const read = (): { map: MidiMap; device: string } => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return { map: saved?.map ?? {}, device: saved?.device ?? '' }
  } catch { return { map: {}, device: '' } }
}
export const bindLabel = (b: MidiBind) => `${b.note ? 'Nota' : 'CC'} ${b.n} · c${b.ch + 1}`

/** Entrada MIDI (Web MIDI) con las asignaciones de controles guardadas. */
export function useMidi(onMessage: MutableRefObject<(status: number, d1: number, d2: number) => void>) {
  const [saved] = useState(read)
  const [map, setMap] = useState<MidiMap>(saved.map)
  const [device, setDevice] = useState(saved.device)
  const [inputs, setInputs] = useState<{ id: string; name: string }[]>([])
  const [last, setLast] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState<'pidiendo' | 'ok' | 'error'>('pidiendo')
  const [attempt, setAttempt] = useState(0)
  const supported = typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator

  const save = (nextMap: MidiMap, nextDevice: string) => {
    try { localStorage.setItem(KEY, JSON.stringify({ map: nextMap, device: nextDevice })) } catch { /* sin almacenamiento */ }
  }
  const updateMap = (next: MidiMap) => { setMap(next); save(next, device) }
  const chooseDevice = (id: string) => { setDevice(id); save(map, id) }

  useEffect(() => {
    if (!supported) return
    let access: MIDIAccess | undefined
    let stop = false
    setStatus('pidiendo')
    setError('')
    navigator.requestMIDIAccess().then((a) => {
      if (stop) return
      access = a
      setStatus('ok')
      const attach = () => {
        setInputs([...a.inputs.values()].map((i) => ({ id: i.id, name: i.name || i.id })))
        a.inputs.forEach((input) => {
          input.onmidimessage = (e) => {
            if (device && input.id !== device) return
            const [status = 0, d1 = 0, d2 = 0] = e.data ?? []
            if (status >= 0xf0) return // reloj y mensajes de sistema
            setLast(`${(status & 0xf0) === 0xb0 ? 'CC' : (status & 0xf0) === 0x90 ? 'Nota' : '0x' + (status & 0xf0).toString(16)} ${d1} = ${d2} (c${(status & 15) + 1})`)
            onMessage.current(status, d1, d2)
          }
        })
      }
      a.onstatechange = attach
      attach()
    }).catch((e) => { setStatus('error'); setError(`${(e as Error).name}: ${(e as Error).message}`) })
    return () => {
      stop = true
      access?.inputs.forEach((i) => { i.onmidimessage = null })
      if (access) access.onstatechange = null
    }
  }, [device, supported, attempt])

  // Al abrir un proyecto con asignaciones guardadas, se vuelven a leer.
  useEffect(() => {
    const reload = () => { const r = read(); setMap(r.map); setDevice(r.device) }
    addEventListener('lucerna:sesion', reload)
    return () => removeEventListener('lucerna:sesion', reload)
  }, [])

  return { map, updateMap, device, chooseDevice, inputs, last, error, supported, status, retry: () => setAttempt((n) => n + 1) }
}
