import { useElements, type StageElement } from './elements'

/** Todo lo que acompaña al proyecto además de las luminarias: consola de QLC+, distribución, ritmos, MIDI y elementos. */
export interface Session {
  console?: unknown // archivo .qxw y posiciones de la consola
  live?: unknown // posición y tamaño de la imagen en vivo
  rhythms?: unknown
  midi?: unknown
  elements?: StageElement[]
}

const KEYS = { console: 'lucerna-consola-v1', live: 'lucerna-consola-vivo-v1', rhythms: 'lucerna-ritmos-v1', midi: 'lucerna-midi-v1' } as const

const get = (key: string): unknown => {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined } catch { return undefined }
}

/** Reúne el estado guardado en este dispositivo para incluirlo en el .lmr. */
export function collectSession(): Session | undefined {
  const session: Session = {
    console: get(KEYS.console),
    live: get(KEYS.live),
    rhythms: get(KEYS.rhythms),
    midi: get(KEYS.midi),
    elements: useElements.getState().items,
  }
  return session.console || session.elements?.length ? session : undefined
}

/** Restaura lo guardado en un .lmr y avisa a la consola para que lo vuelva a leer. */
export function applySession(session?: Session) {
  if (!session || typeof session !== 'object') return
  const put = (key: string, value: unknown) => {
    try {
      if (value === undefined || value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, JSON.stringify(value))
    } catch { /* sin almacenamiento */ }
  }
  put(KEYS.console, session.console)
  put(KEYS.live, session.live)
  put(KEYS.rhythms, session.rhythms)
  put(KEYS.midi, session.midi)
  if (Array.isArray(session.elements)) useElements.setState({ items: session.elements })
  dispatchEvent(new Event('lucerna:sesion'))
}
