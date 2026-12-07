import data from './data/fixtures.json'
import { getCustomFixture, getCustomFixtures } from './customFixtures'
import type { CatalogFixture, FixtureKind } from './types'

const base = (data as { fixtures: CatalogFixture[] }).fixtures

export const CATALOG: CatalogFixture[] = base
export const CATALOG_SOURCE = (data as { source?: string }).source ?? 'mcallegari/qlcplus'

const byId = new Map(base.map((f) => [f.id, f]))
export const CATALOG_SIZE = base.length

export function getCatalog(id: string): CatalogFixture | undefined {
  return byId.get(id) ?? getCustomFixture(id)
}

export function getManufacturers(): string[] {
  return [...new Set([...base.map((f) => f.m), ...getCustomFixtures().map((f) => f.m)])].sort((a, b) => a.localeCompare(b, 'es'))
}

export const MANUFACTURERS = getManufacturers()

export const KINDS: FixtureKind[] = ['moving', 'wash', 'scanner', 'par', 'bar', 'strobe', 'laser', 'effect', 'atmosphere', 'other']

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

interface SearchOptions {
  query?: string
  manufacturer?: string
  kind?: FixtureKind | ''
  limit?: number
}

export function searchCatalog({ query = '', manufacturer = '', kind = '', limit = 80 }: SearchOptions): CatalogFixture[] {
  const q = norm(query.trim())
  const words = q.split(/\s+/).filter(Boolean)
  const scored: { f: CatalogFixture; s: number }[] = []
  const list = [...base, ...getCustomFixtures()]

  for (const f of list) {
    if (manufacturer && f.m !== manufacturer) continue
    if (kind && f.k !== kind) continue
    if (!words.length) {
      scored.push({ f, s: f.id.startsWith('custom:') ? 1 : 0 })
      continue
    }
    const hay = norm(`${f.m} ${f.n} ${f.t}`)
    let score = 0
    for (const w of words) {
      const idx = hay.indexOf(w)
      if (idx < 0) {
        score = -1
        break
      }
      score += idx === 0 ? 12 : 4 - Math.min(3, idx / 40)
      if (norm(f.n).startsWith(w)) score += 14
      if (norm(f.m).startsWith(w)) score += 8
    }
    if (score >= 0) scored.push({ f, s: score + (f.id.startsWith('custom:') ? 2 : 0) })
  }

  scored.sort((a, b) => b.s - a.s || a.f.m.localeCompare(b.f.m, 'es') || a.f.n.localeCompare(b.f.n, 'es'))
  return scored.slice(0, limit).map((x) => x.f)
}

export function countCatalog(opts: Omit<SearchOptions, 'limit'> = {}): number {
  return searchCatalog({ ...opts, limit: 99999 }).length
}

const POPULAR_BRANDS = new Set([
  'Robe',
  'Martin',
  'Clay Paky',
  'Chauvet Professional',
  'Chauvet',
  'Vari-Lite',
  'ETC',
  'Elation',
  'ADJ',
  'Ayrton',
  'SGM',
])

/** Fixture de ejemplo: elige del catálogo real el mejor modelo para una demo. */
export function pickDemoFixture(kind: FixtureKind, opts: { minLumens?: number; manufacturer?: string } = {}): CatalogFixture | undefined {
  const { minLumens = 0, manufacturer } = opts
  let candidates = base.filter((f) => f.k === kind && (!manufacturer || f.m === manufacturer))
  if (minLumens) {
    const bright = candidates.filter((f) => f.lm >= minLumens)
    if (bright.length) candidates = bright
  }
  if (!candidates.length) return base.find((f) => f.k === kind)
  const score = (f: CatalogFixture) =>
    (POPULAR_BRANDS.has(f.m) ? 18 : 0) +
    (f.lm ? 6 : 0) +
    (f.f.rgb ? 6 : 0) +
    (f.f.pan ? 3 : 0) +
    (f.f.gobo ? 2 : 0) +
    (f.f.zoom ? 1 : 0) -
    Math.max(0, f.dmx - 32) / 8
  return [...candidates].sort((a, b) => score(b) - score(a))[0]
}

export function defaultColor(f: CatalogFixture, prefer?: string): string {
  if (prefer) return prefer
  if (f.f.rgb || f.f.cmy) return '#ffffff'
  const white = f.col.find((c) => c === '#ffffff')
  if (white) return white
  return f.col[0] ?? '#ffffff'
}

export function kindCounts(): Record<string, number> {
  const out: Record<string, number> = {}
  for (const f of [...base, ...getCustomFixtures()]) out[f.k] = (out[f.k] ?? 0) + 1
  return out
}
