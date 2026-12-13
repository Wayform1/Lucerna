export type RhythmMode = 'todos' | 'alterna' | 'secuencia'
export interface Rhythm { id: string; name: string; mode: RhythmMode; lamps: { fx: string; color: string }[] }

export const MODES: Record<RhythmMode, string> = {
  todos: 'Todos a la vez',
  alterna: 'Alternar pares e impares',
  secuencia: 'Uno tras otro',
}
export const PALETTE = ['#ff2a2a', '#2a6bff', '#22d36b', '#ffd21f', '#d12aff', '#18d4e0']
const KEY = 'lucerna-ritmos-v1'

export function readRhythms(): Rhythm[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return Array.isArray(saved) ? saved : null
  } catch { return null }
}
export function saveRhythms(items: Rhythm[]) {
  try { localStorage.setItem(KEY, JSON.stringify(items)) } catch { /* sin almacenamiento */ }
}

/** Dos ritmos de partida, con los focos repartidos a lo largo de la barra. */
export function defaultRhythms(fixtureIds: string[]): Rhythm[] {
  const pick = (n: number) => Array.from({ length: n }, (_, i) => fixtureIds[Math.round((i * (fixtureIds.length - 1)) / Math.max(1, n - 1))])
  return [4, 6].filter((n) => fixtureIds.length >= n).map((n) => ({
    id: `ritmo-${n}`, name: `Ritmo ${n} focos`, mode: 'todos' as const,
    lamps: pick(n).map((fx, i) => ({ fx, color: PALETTE[i] })),
  }))
}

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) || 0)

/**
 * Niveles de un ritmo en este instante. `beat` es el número de tiempo y `env` (0 a 1) el volumen de los graves.
 * Sin música (env = 1) los focos quedan encendidos fijos.
 */
export function rhythmLevels(r: Rhythm, beat: number, env: number, out: Record<string, number>) {
  const level = env * env
  r.lamps.forEach((lamp, i) => {
    const active = r.mode === 'todos' || (r.mode === 'alterna' ? i % 2 === beat % 2 : i === beat % r.lamps.length)
    if (!active) return
    hex(lamp.color).forEach((v, c) => { out[`${lamp.fx}.${c}`] = Math.max(out[`${lamp.fx}.${c}`] ?? 0, v * level) })
  })
}
