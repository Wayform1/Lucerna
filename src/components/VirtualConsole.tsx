import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { parseProjectText } from '../projectFile'
import '../console.css'
import { useStore } from '../store'
import { useAudio } from '../useAudio'
import { MODES, PALETTE, defaultRhythms, readRhythms, rhythmLevels, saveRhythms, type Rhythm, type RhythmMode } from '../rhythm'
import { useDmx, type Patch } from '../useDmx'
import { bindLabel, useMidi } from '../useMidi'
import StageView, { type StageApi } from '../three/StageView'

type Levels = Record<string, number> // "fixtureQLC.canal" -> 0..255
interface Fn { type: string; name: string; values: Levels; steps: { ref: string; ms: number; values: Levels }[]; once: boolean }
interface Show { fns: Record<string, Fn>; vc: Element; ids: Record<string, string>; patch: Patch }
type Pos = Record<string, { x: number; y: number }>
interface Saved { v?: number; xml: string; ids: Record<string, string>; pos: Pos }

const KEY = 'lucerna-consola-v1'
const LIVE_KEY = 'lucerna-consola-vivo-v1'
/** Rectángulo de la imagen en vivo, en fracciones de la pantalla. */
interface Rect { x: number; y: number; w: number; h: number }
const readLive = (): Rect | null => {
  try {
    const r = JSON.parse(localStorage.getItem(LIVE_KEY) ?? 'null')
    return r && [r.x, r.y, r.w, r.h].every(Number.isFinite) ? r : null
  } catch { return null }
}
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const readSaved = (): Saved | null => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}
// Tamaño mínimo del lienzo. La imagen en vivo ocupa abajo a la derecha, desde LIVE.
const MIN_W = 1060, H = 670, LIVE_Y = 425, LIVE_FROM = 0.55
const LAYOUT = 2 // al cambiarlo se descartan las posiciones guardadas con otra escala
const scale = (w: number, h: number) => Math.min(w / MIN_W, (h - 44) / H)

const size = (w: Element, a: string) => Number(kid(w, 'WindowState')?.getAttribute(a) ?? 0)

/** Reparte los bloques en forma de L, sin pisar la imagen en vivo ni solaparse. */
function arrange(widgets: Element[]): Pos {
  const W = innerWidth / scale(innerWidth, innerHeight)
  const placed = [{ x: W * LIVE_FROM, y: LIVE_Y, w: W, h: H - LIVE_Y }]
  const pos: Pos = {}
  widgets
    .map((el, i) => ({ key: String(i), w: size(el, 'Width'), h: size(el, 'Height'), x0: size(el, 'X') }))
    .sort((a, b) => b.h - a.h || a.x0 - b.x0)
    .forEach(({ key, w, h }) => {
      for (let y = 0; y <= H - h; y += 5)
        for (let x = 0; x <= W - w; x += 5)
          if (!placed.some((p) => x < p.x + p.w + 5 && x + w + 5 > p.x && y < p.y + p.h + 5 && y + h + 5 > p.y)) {
            placed.push({ x, y, w, h })
            pos[key] = { x, y }
            return
          }
      pos[key] = { x: 0, y: 0 }
    })
  return pos
}

const kids = (e: Element, tag?: string) => Array.from(e.children).filter((c) => !tag || c.tagName === tag)
const kid = (e: Element, tag: string) => kids(e, tag)[0]

function pairs(out: Levels, fixture: string, text: string) {
  const v = text.split(',').map(Number)
  for (let i = 0; i + 1 < v.length; i += 2) out[`${fixture}.${v[i]}`] = v[i + 1]
}

/**
 * Matriz RGB «Fill Unfill Squares From Center» de QLC+ convertida en pasos.
 * El recorrido pasa por todos los colores guardados en la matriz.
 */
function matrixSteps(f: Element, engine: Element): Fn['steps'] | null {
  if (kid(f, 'Algorithm')?.textContent !== 'Fill Unfill Squares From Center') return null
  const groupId = kid(f, 'FixtureGroup')?.textContent
  const group = kids(engine, 'FixtureGroup').find((g) => g.getAttribute('ID') === groupId)
  if (!group) return null
  const width = Number(kid(group, 'Size').getAttribute('X'))
  const height = Number(kid(group, 'Size').getAttribute('Y'))
  const colors = kids(f, 'Color').map((c) => Number(c.textContent))
  if (!colors.length) colors.push(0xffff0000)
  const cx = Math.floor((width + 1) / 2) - 1
  const cy = Math.floor((height + 1) / 2) - 1
  const center = Math.max(cx, cy) + 1
  const count = Math.floor((Math.max(width, height) + 1) / 2) * 2 - 1
  const ms = Math.max(30, Number(kid(f, 'Speed')?.getAttribute('Duration') ?? 500))
  return Array.from({ length: count }, (_, step) => {
    const at = count > 1 ? (step / (count - 1)) * (colors.length - 1) : 0
    const i = Math.floor(at)
    const k = at - i
    const start = colors[i]
    const end = colors[Math.min(i + 1, colors.length - 1)]
    const rgb = [16, 8, 0].map((bit) => {
      const a = (start >>> bit) & 255
      return Math.round(a + (((end >>> bit) & 255) - a) * k)
    })
    const r = step < center ? step : step - center
    const values: Levels = {}
    for (const head of kids(group, 'Head')) {
      const x = Number(head.getAttribute('X'))
      const y = Number(head.getAttribute('Y'))
      const inside = x >= cx - r && x <= cx + r + (width % 2 ? 0 : 1) && y >= cy - r && y <= cy + r + (height % 2 ? 0 : 1)
      if (inside === step < center) rgb.forEach((v, c) => { values[`${head.getAttribute('Fixture')}.${c}`] = v })
    }
    return { ref: '', ms, values }
  })
}

function load(xml: string, savedIds?: Record<string, string>): Show {
  const { project } = parseProjectText(xml)
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement
  const engine = kid(root, 'Engine')
  const vc = kid(root, 'VirtualConsole')
  if (!vc) throw new Error('El archivo no tiene consola virtual.')
  // Si las luminarias ya están en el diseño, se conservan sus posiciones.
  const current = new Set(useStore.getState().fixtures.map((f) => f.id))
  const qlcIds = kids(engine, 'Fixture').filter((f) => kid(f, 'Manufacturer') && kid(f, 'Model')).map((f) => kid(f, 'ID')!.textContent!)
  const sameFixtures = !!savedIds && qlcIds.length === Object.keys(savedIds).length && qlcIds.every((id) => id in savedIds)
  const keep = sameFixtures && Object.values(savedIds!).every((id) => current.has(id))
  if (!keep) useStore.getState().loadProject(project)
  const loaded = useStore.getState().fixtures
  const ids: Record<string, string> = keep ? { ...savedIds } : {}
  if (!keep) kids(engine, 'Fixture')
    .filter((f) => kid(f, 'Manufacturer') && kid(f, 'Model'))
    .forEach((f, i) => { ids[kid(f, 'ID')!.textContent!] = loaded[i].id })

  const fns: Record<string, Fn> = {}
  for (const f of kids(engine, 'Function')) {
    const values: Levels = {}
    kids(f, 'FixtureVal').forEach((v) => pairs(values, v.getAttribute('ID')!, v.textContent ?? ''))
    const common = Number(kid(f, 'Speed')?.getAttribute('Duration') ?? 0)
    const perStep = kid(f, 'SpeedModes')?.getAttribute('Duration') !== 'Common'
    const steps = kids(f, 'Step').map((s) => {
      const text = s.textContent ?? ''
      const own: Levels = {}
      if (f.getAttribute('Type') === 'Sequence') {
        const p = text.split(':')
        for (let i = 0; i + 1 < p.length; i += 2) pairs(own, p[i], p[i + 1])
      }
      const ms = perStep ? Number(s.getAttribute('Hold')) + Number(s.getAttribute('FadeIn')) : common
      return { ref: text, ms: Math.max(30, ms), values: own }
    })
    const matrix = f.getAttribute('Type') === 'RGBMatrix' ? matrixSteps(f, engine) : null
    fns[f.getAttribute('ID')!] = {
      type: matrix ? 'Sequence' : f.getAttribute('Type')!, name: f.getAttribute('Name') ?? '', values, steps: matrix ?? steps,
      once: kid(f, 'RunOrder')?.textContent === 'SingleShot',
    }
  }
  const patch: Patch = {}
  for (const f of kids(engine, 'Fixture'))
    patch[kid(f, 'ID').textContent!] = { universe: Number(kid(f, 'Universe')?.textContent ?? 0), address: Number(kid(f, 'Address')?.textContent ?? 0) }
  return { fns, vc, ids, patch }
}

const supported = (show: Show, id: string): boolean => {
  const f = show.fns[id]
  if (!f) return false
  if (f.type === 'Scene' || f.type === 'Sequence') return true
  return f.type === 'Chaser' && f.steps.some((s) => supported(show, s.ref))
}

/** Color de una escena (el de su luminaria más brillante), para teñir su control. */
function tint(show: Show, id: string): string | undefined {
  const v = show.fns[id]?.values ?? {}
  let best = [0, 0, 0]
  for (const fixture of Object.keys(show.ids)) {
    const rgb = [0, 1, 2].map((c) => v[`${fixture}.${c}`] ?? 0)
    if (Math.max(...rgb) > Math.max(...best)) best = rgb
  }
  return best.some(Boolean) ? `rgb(${best.join(',')})` : undefined
}

/** Mezcla HTP (gana el valor más alto), como QLC+ en los canales de intensidad. */
function mix(show: Show, id: string, ms: number, level: number, out: Levels) {
  const f = show.fns[id]
  if (!f) return
  const add = (v: Levels) => {
    for (const k in v) out[k] = Math.max(out[k] ?? 0, v[k] * level)
  }
  if (f.type === 'Scene') return add(f.values)
  const total = f.steps.reduce((t, s) => t + s.ms, 0)
  if (!total || (f.once && ms >= total)) return
  let t = ms % total
  const step = f.steps.find((s) => (t -= s.ms) < 0)!
  if (f.type === 'Sequence') add(step.values)
  else mix(show, step.ref, ms, level, out)
}

export default function VirtualConsole({ initialXml }: { initialXml?: string }) {
  const [show, setShow] = useState<Show | null>(null)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [on, setOn] = useState<Record<string, number>>({}) // función -> inicio
  const [faders, setFaders] = useState<Record<string, number>>({})
  const [cue, setCue] = useState<{ fn: string; i: number } | null>(null)
  const [edit, setEdit] = useState(false)
  const [pos, setPos] = useState<Pos>({})
  const [screen, setScreen] = useState({ w: innerWidth, h: innerHeight })
  const liveApi = useRef<StageApi | null>(null)
  const drag = useRef<{ key: string; dx: number; dy: number } | null>(null)
  const saved = useRef<Saved | null>(null)
  const [rhythms, setRhythms] = useState<Rhythm[]>(() => readRhythms() ?? [])
  const [rhythmOn, setRhythmOn] = useState<string[]>([])
  const [editor, setEditor] = useState(false)
  const state = useRef({ on, faders, cue, rhythms, rhythmOn })
  state.current = { on, faders, cue, rhythms, rhythmOn }
  const zoom = scale(screen.w, screen.h)
  const levels = useRef<Levels>({})
  const dmxControls = useDmx(levels, show?.patch)
  const audio = useAudio()

  // MIDI: cada control registra su acción; las asignaciones se aprenden pulsando el control y luego el del controlador.
  const actions = useRef<Record<string, { set?: (v: number) => void; press?: () => void }>>({})
  const held = useRef<Record<string, boolean>>({})
  const [learn, setLearn] = useState(false)
  const [target, setTarget] = useState<string | null>(null)
  const [midiPanel, setMidiPanel] = useState(false)
  const onMidi = useRef<(s: number, d1: number, d2: number) => void>(() => {})
  const midi = useMidi(onMidi)
  onMidi.current = (status, d1, d2) => {
    const kind = status & 0xf0
    if (kind !== 0xb0 && kind !== 0x90 && kind !== 0x80) return
    const note = kind !== 0xb0
    const ch = status & 15
    const value = kind === 0x80 ? 0 : d2
    if (learn && target) {
      if (note && value === 0) return
      midi.updateMap({ ...midi.map, [target]: { note, ch, n: d1 } })
      setTarget(null)
      return
    }
    for (const [path, bind] of Object.entries(midi.map)) {
      if (bind.note !== note || bind.ch !== ch || bind.n !== d1) continue
      const action = actions.current[path]
      if (action?.set) action.set(Math.round((value / 127) * 255))
      else if (action?.press) {
        const down = note ? value > 0 : value >= 64
        if (down && !held.current[path]) action.press()
        held.current[path] = down
      }
    }
  }

  const [liveRect, setLiveRect] = useState(readLive)
  const liveDrag = useRef<{ resize: boolean; px: number; py: number; from: Rect } | null>(null)
  const top = (44 + LIVE_Y * zoom) / screen.h
  const live = liveRect ?? { x: LIVE_FROM, y: top, w: 1 - LIVE_FROM, h: 1 - top }

  const startLive = (resize: boolean) => (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    liveDrag.current = { resize, px: e.clientX, py: e.clientY, from: live }
  }
  const moveLive = (e: PointerEvent) => {
    const d = liveDrag.current
    if (!d) return
    e.stopPropagation()
    const { x, y, w, h } = d.from
    const dx = (e.clientX - d.px) / screen.w
    const dy = (e.clientY - d.py) / screen.h
    if (d.resize) {
      // El tirador está arriba a la izquierda: la esquina inferior derecha no se mueve.
      const nx = clamp(x + dx, 0, x + w - 0.15)
      const ny = clamp(y + dy, 44 / screen.h, y + h - 0.15)
      setLiveRect({ x: nx, y: ny, w: x + w - nx, h: y + h - ny })
    } else {
      setLiveRect({ x: clamp(x + dx, 0, 1 - w), y: clamp(y + dy, 44 / screen.h, 1 - h), w, h })
    }
  }
  const endLive = () => {
    if (liveDrag.current && liveRect) {
      try { localStorage.setItem(LIVE_KEY, JSON.stringify(liveRect)) } catch { /* sin almacenamiento */ }
    }
    liveDrag.current = null
  }

  const save = (data: Saved) => {
    saved.current = data
    try { localStorage.setItem(KEY, JSON.stringify(data)) } catch { /* sin almacenamiento */ }
  }
  const defaults = (vc: Element) => arrange(kids(kid(vc, 'Frame')).filter((c) => kid(c, 'WindowState')))

  const read = (xml: string, previous?: Saved) => {
    try {
      const next = load(xml, previous?.ids)
      // Se conserva la distribución guardada si la consola tiene los mismos bloques.
      const fresh = defaults(next.vc)
      const reusable = previous?.v === LAYOUT && Object.keys(fresh).length === Object.keys(previous.pos).filter((k) => /^\d+$/.test(k)).length
      const nextPos = reusable ? previous!.pos : fresh
      if (readRhythms() === null) {
        const first = defaultRhythms(Object.keys(next.patch))
        setRhythms(first); saveRhythms(first)
      }
      setShow(next); setPos(nextPos); setOn({}); setFaders({}); setCue(null); setError('')
      save({ v: LAYOUT, xml, ids: next.ids, pos: nextPos })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  useEffect(() => {
    const restore = () => {
      const previous = readSaved()
      if (previous) read(previous.xml, previous)
      else if (initialXml) read(initialXml)
      setLiveRect(readLive())
      setRhythms(readRhythms() ?? [])
      setRhythmOn([])
    }
    restore()
    addEventListener('lucerna:sesion', restore)
    const show = () => { useStore.setState({ selectedId: null }); setOpen(true) }
    const resize = () => setScreen({ w: innerWidth, h: innerHeight })
    addEventListener('lucerna:consola', show)
    addEventListener('resize', resize)
    return () => { removeEventListener('lucerna:consola', show); removeEventListener('resize', resize); removeEventListener('lucerna:sesion', restore) }
  }, [])

  useEffect(() => {
    if (!show) return
    let last = '{}'
    const timer = setInterval(() => {
      const { on, faders, cue, rhythms, rhythmOn } = state.current
      const now = performance.now()
      const out: Levels = {}
      for (const id in on) mix(show, id, now - on[id], 1, out)
      for (const key in faders) {
        const [, fn] = key.split(':')
        if (faders[key]) mix(show, fn, now, faders[key] / 255, out)
      }
      if (cue) mix(show, show.fns[cue.fn].steps[cue.i].ref, now, 1, out)
      // Pulso con los graves: modula la intensidad de todo, en pasos de 1/16 para no saturar el guardado.
      const { depth, env } = audio.pulse.current
      if (depth > 0) {
        const factor = Math.round((1 - depth + depth * env) * 16) / 16
        for (const k in out) out[k] *= factor
      }
      // Ritmos: focos en colores fijos que se encienden y apagan con la música (por encima del pulso).
      const music = audio.pulse.current
      for (const r of rhythms) if (rhythmOn.includes(r.id)) rhythmLevels(r, music.beat, Math.round(music.env * 16) / 16, out)
      levels.current = out
      const next = JSON.stringify(out)
      if (next === last) return
      last = next
      for (const [qlc, id] of Object.entries(show.ids)) {
        const rgb = [0, 1, 2].map((c) => out[`${qlc}.${c}`] ?? 0)
        const max = Math.max(...rgb)
        const color = max ? '#' + rgb.map((v) => Math.round((v / max) * 255).toString(16).padStart(2, '0')).join('') : '#ffffff'
        useStore.getState().updateFixture(id, { color, intensity: Math.round((max / 255) * 100) })
      }
    }, 30)
    return () => clearInterval(timer)
  }, [show])

  const body = (w: Element, solo: string[] | null, path: string): ReactNode => {
    const ws = kid(w, 'WindowState')
    if (!show || !ws) return null
    const n = (a: string) => Number(ws.getAttribute(a) ?? 0)
    const key = w.getAttribute('ID') ?? `${n('X')}.${n('Y')}`
    const caption = w.getAttribute('Caption') ?? ''
    const tag = w.tagName

    if (tag === 'Frame' || tag === 'SoloFrame') {
      const group = tag === 'SoloFrame' ? kids(w, 'Button').map((b) => kid(b, 'Function')?.getAttribute('ID') ?? '') : solo
      return <div key={key} className="vc-frame"><div className="vc-title">{caption}</div>{kids(w).filter((c) => kid(c, 'WindowState')).map((c, i) => widget(c, group, `${path}.${i}`))}</div>
    }
    if (tag === 'Label') return <div key={key} className="vc-chip">{caption}</div>
    if (tag === 'Button') {
      const stop = kid(w, 'Action')?.textContent === 'StopAll'
      const fn = kid(w, 'Function')?.getAttribute('ID') ?? ''
      const ok = stop || supported(show, fn)
      const label = caption || show.fns[fn]?.name.replace('LPC-007 - ', '').replace(' - Escena', '') || '—'
      const click = () => {
        if (stop) { setOn({}); setFaders({}); setCue(null); return }
        setOn((prev) => {
          const next = { ...prev }
          const f = show.fns[fn]
          const done = f.once && performance.now() - prev[fn] >= f.steps.reduce((t, s) => t + s.ms, 0)
          const was = fn in prev && !done
          solo?.forEach((id) => delete next[id])
          delete next[fn]
          if (!was) next[fn] = performance.now()
          return next
        })
      }
      actions.current[path] = { press: click }
      return (
        <button key={key} className={`vc-pad${stop ? ' stop' : ''}${fn in on ? ' on' : ''}`} style={{ '--c': tint(show, fn) } as CSSProperties} aria-pressed={stop ? undefined : fn in on} disabled={!ok} onClick={click} title={ok ? label : `${label} (no simulado)`}>
          {label}{!stop && <i />}
        </button>
      )
    }
    if (tag === 'Slider') {
      const pb = kid(w, 'Playback')
      const fn = (pb && kid(pb, 'Function')?.textContent) || ''
      const k = `${key}:${fn}`
      const ok = supported(show, fn)
      const value = faders[k] ?? 0
      actions.current[path] = { set: (v) => setFaders((f) => ({ ...f, [k]: v })) }
      return (
        <div key={key} className={`vc-fader${value ? ' on' : ''}${ok ? '' : ' off'}`} style={{ '--v': `${(value / 255) * 100}%`, '--n': value / 255, '--c': tint(show, fn) } as CSSProperties} title={ok ? caption : `${caption} (no simulado)`}>
          <span className="vc-value">{value}</span>
          <div className="vc-track">
            <input type="range" aria-label={caption} min={0} max={255} disabled={!ok} value={value} onChange={(e) => setFaders({ ...faders, [k]: Number(e.target.value) })} />
            <div className="vc-slot"><div className="vc-fill" /></div>
            <div className="vc-cap" />
          </div>
          <span>{caption}</span>
        </div>
      )
    }
    if (tag === 'CueList') {
      const fn = kid(w, 'Chaser')?.textContent ?? ''
      const steps = show.fns[fn]?.steps ?? []
      const go = (d: number) => steps.length && setCue({ fn, i: cue ? (cue.i + d + steps.length) % steps.length : 0 })
      actions.current[path] = { press: () => go(1) }
      return (
        <div key={key} className="vc-frame vc-cue">
          <div className="vc-title">{caption || 'Lista de cues'}</div>
          <div className="vc-transport">
            <button className="vc-pad" aria-label="Anterior" onClick={() => go(-1)}>◀</button>
            <button className="vc-pad go" onClick={() => go(1)}>GO ▶</button>
            <button className="vc-pad" aria-label="Detener" onClick={() => setCue(null)}>■</button>
          </div>
          <div className="vc-steps">
            {steps.map((s, i) => (
              <div key={i} className={`vc-step${cue?.i === i ? ' on' : ''}`} onClick={() => setCue({ fn, i })}><b>{i + 1}</b>{show.fns[s.ref]?.name}</div>
            ))}
          </div>
        </div>
      )
    }
    return null
  }

  const shell = (path: string, width: number, height: number, at: { x: number; y: number }, frame: boolean, content: ReactNode): ReactNode => (
    <div
      key={path}
      onClick={learn ? (e) => { e.stopPropagation(); if (actions.current[path]) setTarget(path) } : undefined}
      style={{ position: 'absolute', left: at.x, top: at.y, width, height, cursor: edit ? 'move' : learn ? 'pointer' : undefined, outline: edit ? '1px dashed #fb4' : learn ? (target === path ? '2px solid #4cf' : '1px dashed #4cf') : undefined, touchAction: edit ? 'none' : undefined }}
      onPointerDown={edit ? (e) => {
        e.stopPropagation()
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { key: path, dx: e.clientX / zoom - at.x, dy: e.clientY / zoom - at.y }
      } : undefined}
      onPointerMove={(e) => {
        const d = drag.current
        if (!edit || d?.key !== path) return
        const snap = (v: number) => Math.max(0, Math.round(v / 5) * 5)
        setPos({ ...pos, [path]: { x: snap(e.clientX / zoom - d.dx), y: snap(e.clientY / zoom - d.dy) } })
      }}
      onPointerUp={() => {
        if (drag.current && saved.current) save({ ...saved.current, pos })
        drag.current = null
      }}
    >
      {learn && midi.map[path] && <span style={{ position: 'absolute', top: -1, right: -1, zIndex: 2, padding: '0 3px', fontSize: 10, background: '#4cf', color: '#000', pointerEvents: 'none', whiteSpace: 'nowrap' }}>{bindLabel(midi.map[path])}</span>}
      <div style={{ width: '100%', height: '100%', pointerEvents: (edit || learn) && !frame ? 'none' : undefined }}>{content}</div>
    </div>
  )
  const widget = (w: Element, solo: string[] | null, path: string): ReactNode =>
    shell(path, size(w, 'Width'), size(w, 'Height'), pos[path] ?? { x: size(w, 'X'), y: size(w, 'Y') }, w.tagName.endsWith('Frame'), body(w, solo, path))

  const toggleRhythm = (id: string) => {
    if (!rhythmOn.includes(id)) audio.start() // los ritmos necesitan oír la música
    setRhythmOn(rhythmOn.includes(id) ? rhythmOn.filter((r) => r !== id) : [...rhythmOn, id])
  }
  rhythms.forEach((r) => { actions.current[`ritmo:${r.id}`] = { press: () => toggleRhythm(r.id) } })
  const rhythmFrame = rhythms.length > 0 && shell('ritmo', 170, 32 + rhythms.length * 44, pos.ritmo ?? { x: screen.w / zoom - 185, y: 235 }, learn && !edit,
    <div className="vc-frame">
      <div className="vc-title">RITMOS</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 6 }}>
        {rhythms.map((r) => (
          <button key={r.id} className={`vc-pad${rhythmOn.includes(r.id) ? ' on' : ''}`} style={{ '--c': r.lamps[0]?.color, height: 38, outline: target === `ritmo:${r.id}` ? '2px solid #4cf' : undefined } as CSSProperties} aria-pressed={rhythmOn.includes(r.id)} onClick={() => (learn ? setTarget(`ritmo:${r.id}`) : toggleRhythm(r.id))}>
            {r.name}{learn && midi.map[`ritmo:${r.id}`] ? ` · ${bindLabel(midi.map[`ritmo:${r.id}`])}` : ''}<i />
          </button>
        ))}
      </div>
    </div>)

  const root = show && kid(show.vc, 'Frame')
  if (!open) return null
  return (
    <div className="vc" style={{ position: 'fixed', inset: 0, zIndex: 100, overflow: 'auto' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', height: 44, padding: '0 8px', overflowX: 'auto', whiteSpace: 'nowrap' }}>
        <button className="btn subtle" onClick={() => { setOpen(false); setEdit(false) }}>← Diseño</button>
        {root && <button className="btn subtle" aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? '✓ Terminar' : 'Editar distribución'}</button>}
        {edit && show && <button className="btn subtle" onClick={() => { const next = defaults(show.vc); setPos(next); setLiveRect(null); try { localStorage.removeItem(LIVE_KEY) } catch { /* sin almacenamiento */ } if (saved.current) save({ ...saved.current, pos: next }) }}>Restablecer</button>}
        <label className="btn subtle">Cargar .qxw<input type="file" accept=".qxw" hidden onChange={(e) => { e.target.files?.[0]?.text().then((t) => read(t, saved.current ?? undefined)); e.target.value = '' }} /></label>
        <button className="btn subtle" style={{ width: 'auto' }} onClick={() => dispatchEvent(new Event('lucerna:abrir'))}>Abrir proyecto</button>
        <button className="btn subtle" style={{ width: 'auto' }} onClick={() => dispatchEvent(new Event('lucerna:guardar'))}>Guardar proyecto</button>
        {error && <span role="alert">{error}</span>}
        {show && <button className="btn subtle" style={{ width: 'auto' }} onClick={() => setEditor(true)}>Ritmos</button>}
        <button className="btn subtle" style={{ width: 'auto' }} aria-pressed={midiPanel} onClick={() => { setMidiPanel(!midiPanel); setLearn(false); setTarget(null) }}>MIDI{learn ? ' ●' : ''}</button>
        {dmxControls}
        {audio.controls}
      </div>
      {midiPanel && (
        <div role="dialog" aria-label="MIDI" style={{ position: 'fixed', top: 50, right: 10, zIndex: 135, width: 310, padding: 12, display: 'grid', gap: 8, background: '#1d2027', border: '1px solid #3a3f49', borderRadius: 10, fontSize: 13 }}>
          {!midi.supported ? <span>Este dispositivo no admite MIDI.</span> : (
            <>
              <select className="btn subtle" aria-label="Entrada MIDI" value={midi.device} onChange={(e) => midi.chooseDevice(e.target.value)}>
                <option value="">{midi.inputs.length ? 'Todas las entradas' : 'No hay controladores conectados'}</option>
                {midi.inputs.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
              <small role="status">
                {midi.status === 'pidiendo' ? 'Pidiendo acceso MIDI…' : midi.status === 'error' ? 'Acceso MIDI no disponible' : `Acceso MIDI concedido · ${midi.inputs.length} ${midi.inputs.length === 1 ? 'entrada' : 'entradas'}`}
              </small>
              {midi.status === 'ok' && midi.inputs.length === 0 && (
                <small>No se detecta ningún controlador. Conéctalo y pulsa «Buscar de nuevo». En Windows, cierra antes QLC+ y cualquier editor del fabricante, porque solo un programa puede usarlo a la vez.</small>
              )}
              <button className="btn subtle" onClick={midi.retry}>Buscar de nuevo</button>
              <small role="status">Último mensaje: {midi.last || 'ninguno'}</small>
              <button className="btn subtle" aria-pressed={learn} onClick={() => { setLearn(!learn); setTarget(null) }}>{learn ? '✓ Terminar de asignar' : 'Asignar controles'}</button>
              {learn && <small>{target ? `Ahora mueve o pulsa el control del controlador${midi.map[target] ? ' (sustituirá el actual)' : ''}.` : 'Pulsa un fader o botón de la consola para elegirlo.'}</small>}
              {learn && target && midi.map[target] && (
                <button className="btn subtle" onClick={() => { const { [target]: _removed, ...rest } = midi.map; midi.updateMap(rest) }}>Quitar asignación ({bindLabel(midi.map[target])})</button>
              )}
              <small>{Object.keys(midi.map).length} controles asignados</small>
              {Object.keys(midi.map).length > 0 && <button className="btn subtle" onClick={() => confirm('¿Borrar todas las asignaciones MIDI?') && midi.updateMap({})}>Borrar todas</button>}
              {midi.error && <span role="alert">{midi.error}</span>}
            </>
          )}
        </div>
      )}
      {editor && show && <RhythmEditor rhythms={rhythms} lamps={Object.keys(show.ids)} onChange={(next) => { setRhythms(next); saveRhythms(next); setRhythmOn((on) => on.filter((id) => next.some((r) => r.id === id))) }} onClose={() => setEditor(false)} />}
      {root && <div style={{ position: 'relative', width: screen.w / zoom, height: H, zoom }}>{kids(root).filter((c) => kid(c, 'WindowState')).map((c, i) => widget(c, null, String(i)))}{rhythmFrame}</div>}
      <div style={{ position: 'fixed', left: `${live.x * 100}%`, top: `${live.y * 100}%`, width: `${live.w * 100}%`, height: `${live.h * 100}%`, boxSizing: 'border-box', border: `2px solid ${edit ? '#fb4' : '#556'}`, background: '#070a0d' }}>
        <StageView apiRef={liveApi} />
        {edit && (
          <div aria-label="Mover imagen en vivo" onPointerDown={startLive(false)} onPointerMove={moveLive} onPointerUp={endLive}
            style={{ position: 'absolute', inset: 0, cursor: 'move', touchAction: 'none' }}>
            <div aria-label="Redimensionar imagen en vivo" onPointerDown={startLive(true)}
              style={{ position: 'absolute', left: 0, top: 0, width: 32, height: 32, background: '#fb4', color: '#000', cursor: 'nwse-resize', display: 'grid', placeItems: 'center', fontSize: 20 }}>⤡</div>
          </div>
        )}
      </div>
    </div>
  )
}

function RhythmEditor({ rhythms, lamps, onChange, onClose }: { rhythms: Rhythm[]; lamps: string[]; onChange: (r: Rhythm[]) => void; onClose: () => void }) {
  const names = Object.fromEntries(useStore.getState().fixtures.map((f, i) => [lamps[i], f.label]))
  const set = (i: number, patch: Partial<Rhythm>) => onChange(rhythms.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  const field = { width: 'auto' } as const
  return (
    <div role="dialog" aria-label="Ritmos" style={{ position: 'fixed', inset: 0, zIndex: 130, background: '#000a', display: 'grid', placeItems: 'center' }}>
      <div style={{ width: 'min(680px, 94vw)', maxHeight: '86vh', overflow: 'auto', padding: 16, background: '#1d2027', border: '1px solid #3a3f49', borderRadius: 10, display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <b style={{ flex: 1 }}>Ritmos: focos en colores fijos que se encienden y apagan con la música</b>
          <button className="btn subtle" style={field} onClick={onClose}>Cerrar</button>
        </div>
        {rhythms.map((r, i) => (
          <div key={r.id} style={{ display: 'grid', gap: 6, padding: 10, border: '1px solid #3a3f49', borderRadius: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input className="btn subtle" aria-label="Nombre" style={{ flex: 1, minWidth: 120 }} value={r.name} onChange={(e) => set(i, { name: e.target.value })} />
              <select className="btn subtle" aria-label="Modo" style={field} value={r.mode} onChange={(e) => set(i, { mode: e.target.value as RhythmMode })}>
                {Object.entries(MODES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
              <button className="btn subtle" style={field} onClick={() => onChange(rhythms.filter((_, k) => k !== i))}>Borrar ritmo</button>
            </div>
            {r.lamps.map((l, n) => (
              <div key={n} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <select className="btn subtle" aria-label={`Foco ${n + 1}`} style={field} value={l.fx} onChange={(e) => set(i, { lamps: r.lamps.map((x, k) => (k === n ? { ...x, fx: e.target.value } : x)) })}>
                  {lamps.map((id) => <option key={id} value={id}>{names[id] ?? id}</option>)}
                </select>
                <input type="color" aria-label={`Color ${n + 1}`} value={l.color} onChange={(e) => set(i, { lamps: r.lamps.map((x, k) => (k === n ? { ...x, color: e.target.value } : x)) })} />
                <button className="btn subtle" style={field} aria-label={`Quitar foco ${n + 1}`} disabled={r.lamps.length <= 1} onClick={() => set(i, { lamps: r.lamps.filter((_, k) => k !== n) })}>×</button>
              </div>
            ))}
            <button className="btn subtle" style={field} disabled={r.lamps.length >= 6} onClick={() => set(i, { lamps: [...r.lamps, { fx: lamps.find((id) => !r.lamps.some((x) => x.fx === id)) ?? lamps[0], color: PALETTE[r.lamps.length % PALETTE.length] }] })}>+ Foco</button>
          </div>
        ))}
        <button className="btn subtle" style={field} onClick={() => onChange([...rhythms, { id: `ritmo-${Date.now()}`, name: `Ritmo ${rhythms.length + 1}`, mode: 'todos', lamps: lamps.slice(0, 4).map((fx, k) => ({ fx, color: PALETTE[k] })) }])}>+ Nuevo ritmo</button>
      </div>
    </div>
  )
}
