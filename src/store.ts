import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { defaultColor, getCatalog, pickDemoFixture } from './catalog'
import { angleRange, aimOf } from './optics'
import {
  DEFAULT_STAGE,
  emptyProject,
  KIND_PREFIX,
  type AddOptions,
  type Fixture,
  type Project,
  type StageSettings,
  type ViewPreset,
} from './types'

let seq = 0
const uid = () => `fx_${Date.now().toString(36)}_${(seq++).toString(36)}_${Math.random().toString(36).slice(2, 6)}`

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

function nextLabel(prefix: string, fixtures: Fixture[]): string {
  let n = 1
  const used = new Set(fixtures.map((f) => f.label))
  while (used.has(`${prefix} ${n}`)) n++
  return `${prefix} ${n}`
}

function nextGroup(fixtures: Fixture[]): string {
  const used = new Set(fixtures.map((f) => f.group))
  let n = 1
  while (used.has(`Barra ${n}`)) n++
  return `Barra ${n}`
}

interface State extends Project {
  selectedId: string | null
  view: ViewPreset
  viewNonce: number
  catalogVersion: number
  setStage: (patch: Partial<StageSettings>) => void
  setHaze: (v: number) => void
  setShowLabels: (v: boolean) => void
  setView: (v: ViewPreset) => void
  refreshCatalog: () => void
  select: (id: string | null) => void
  addFixtures: (catalogId: string, opts: AddOptions) => string[]
  updateFixture: (id: string, patch: Partial<Fixture>) => void
  deleteFixture: (id: string) => void
  duplicateFixture: (id: string) => void
  clearFixtures: () => void
  applyTrimToAll: () => void
  loadProject: (p: Project) => void
  newProject: () => void
  loadDemo: () => void
}

function createFixtures(catalogId: string, opts: AddOptions, existing: Fixture[]): Fixture[] {
  const cat = getCatalog(catalogId)
  if (!cat) return []
  const qty = clamp(Math.round(opts.qty), 1, 64)
  const spread = Math.max(0, opts.spread)
  const prefix = KIND_PREFIX[cat.k] ?? 'L'
  const group = opts.group?.trim() || nextGroup(existing)
  const color = defaultColor(cat, opts.color)
  const angle = opts.angle ?? cat.bmax ?? 20
  const intensity = clamp(opts.intensity ?? 85, 0, 100)
  const fixtures: Fixture[] = []
  let pool = existing

  for (let i = 0; i < qty; i++) {
    const x = qty === 1 ? opts.centerX : opts.centerX - spread / 2 + (spread * i) / (qty - 1)
    const label = nextLabel(prefix, pool)
    let targetX = opts.targetX
    let targetZ = opts.targetZ
    if (opts.aim === 'center') {
      targetX = 0
      targetZ = 0
    } else if (opts.aim === 'spread') {
      const span = Math.max(2, spread * 0.9)
      targetX = qty === 1 ? opts.targetX : -span / 2 + (span * i) / (qty - 1)
      targetZ = 0
    }

    const fx: Fixture = {
      id: uid(),
      catalogId,
      label,
      group,
      x: round2(x),
      y: round2(opts.y),
      z: round2(opts.z),
      aimMode: 'target',
      targetX: round2(targetX),
      targetZ: round2(targetZ),
      pan: 0,
      tilt: 0,
      angle: round1(clamp(angle, 1, 120)),
      color,
      intensity,
      gobo: 0,
    }
    const aim = aimOf(fx)
    fx.pan = round1(aim.pan)
    fx.tilt = round1(aim.tilt)
    fixtures.push(fx)
    pool = [...pool, fx]
  }
  return fixtures
}

const text = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback)

function normalizeProject(p: Project): Project {
  const stage: StageSettings = { ...DEFAULT_STAGE, ...p.stage }
  stage.width = clamp(Number(stage.width) || DEFAULT_STAGE.width, 2, 80)
  stage.depth = clamp(Number(stage.depth) || DEFAULT_STAGE.depth, 2, 80)
  stage.height = clamp(Number(stage.height) || DEFAULT_STAGE.height, 2, 30)
  stage.trim = clamp(Number(stage.trim) || DEFAULT_STAGE.trim, 0.5, stage.height)
  stage.name = text(stage.name, DEFAULT_STAGE.name)
  const fixtures = (Array.isArray(p.fixtures) ? p.fixtures : [])
    .filter((f) => f && typeof f.catalogId === 'string' && getCatalog(f.catalogId))
    .map((f): Fixture => ({
      ...f,
      id: text(f.id, uid()),
      label: text(f.label, 'Luminaria'),
      group: text(f.group, 'Barra 1'),
      color: /^#[0-9a-f]{6}$/i.test(f.color) ? f.color : '#ffffff',
      x: clamp(Number(f.x) || 0, -stage.width, stage.width),
      z: clamp(Number(f.z) || 0, -stage.depth, stage.depth),
      y: clamp(Number(f.y) || stage.trim, 0.2, stage.height + 4),
      angle: clamp(Number(f.angle) || 20, 1, 120),
      intensity: clamp(Number(f.intensity) ?? 85, 0, 100),
      targetX: Number(f.targetX) || 0,
      targetZ: Number(f.targetZ) || 0,
      pan: Number(f.pan) || 0,
      tilt: Number(f.tilt) || 0,
      gobo: Number(f.gobo) || 0,
      aimMode: f.aimMode === 'manual' ? 'manual' : 'target',
    }))
  return {
    version: 1,
    stage,
    fixtures,
    haze: clamp(Number(p.haze) ?? 0.55, 0, 1),
    showLabels: p.showLabels !== false,
  }
}

const PROJECT_KEY = 'lucerna-project-v1'

// Migración desde el nombre anterior (Luces) sin perder el proyecto guardado.
try {
  if (!localStorage.getItem(PROJECT_KEY)) {
    const legacy = localStorage.getItem('luces-project-v1')
    if (legacy) localStorage.setItem(PROJECT_KEY, legacy)
  }
} catch {
  /* almacenamiento no disponible */
}

const initial = emptyProject()

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...initial,
      selectedId: null,
      view: 'iso',
      viewNonce: 0,
      catalogVersion: 0,
      refreshCatalog: () => set((s) => ({ catalogVersion: s.catalogVersion + 1 })),

      setStage: (patch) =>
        set((s) => {
          const stage = { ...s.stage, ...patch }
          stage.width = clamp(Number(stage.width) || 2, 2, 80)
          stage.depth = clamp(Number(stage.depth) || 2, 2, 80)
          stage.height = clamp(Number(stage.height) || 2, 2, 30)
          stage.trim = clamp(Number(stage.trim) || 0.5, 0.5, stage.height)
          return { stage }
        }),

      setHaze: (haze) => set({ haze: clamp(haze, 0, 1) }),
      setShowLabels: (showLabels) => set({ showLabels }),
      setView: (view) => set((s) => ({ view, viewNonce: s.viewNonce + 1 })),
      select: (selectedId) => set({ selectedId }),

      addFixtures: (catalogId, opts) => {
        const created = createFixtures(catalogId, opts, get().fixtures)
        if (!created.length) return []
        set((s) => ({ fixtures: [...s.fixtures, ...created], selectedId: created[0].id }))
        return created.map((f) => f.id)
      },

      updateFixture: (id, patch) =>
        set((s) => ({
          fixtures: s.fixtures.map((f) => (f.id === id ? { ...f, ...patch } : f)),
        })),

      deleteFixture: (id) =>
        set((s) => ({
          fixtures: s.fixtures.filter((f) => f.id !== id),
          selectedId: s.selectedId === id ? null : s.selectedId,
        })),

      duplicateFixture: (id) => {
        const f = get().fixtures.find((x) => x.id === id)
        if (!f) return
        const cat = getCatalog(f.catalogId)
        const copy: Fixture = {
          ...f,
          id: uid(),
          label: nextLabel(cat ? KIND_PREFIX[cat.k] : 'L', get().fixtures),
          x: round2(f.x + 0.8),
        }
        set((s) => ({ fixtures: [...s.fixtures, copy], selectedId: copy.id }))
      },

      clearFixtures: () => set({ fixtures: [], selectedId: null }),

      applyTrimToAll: () =>
        set((s) => ({
          fixtures: s.fixtures.map((f) => ({ ...f, y: s.stage.trim })),
        })),

      loadProject: (p) => set({ ...normalizeProject(p), selectedId: null }),

      newProject: () => set({ ...emptyProject(), selectedId: null, view: 'iso' }),

      loadDemo: () => {
        const moving = pickDemoFixture('moving', { minLumens: 2000 })
        const par = pickDemoFixture('par')
        const base: Fixture[] = []

        const add = (
          catalogId: string | undefined,
          qty: number,
          spread: number,
          z: number,
          aim: AddOptions['aim'],
          group: string,
          color?: string,
          intensity = 90,
          angle?: number,
        ) => {
          if (!catalogId) return
          const created = createFixtures(
            catalogId,
            {
              qty,
              spread,
              centerX: 0,
              z,
              y: 6,
              aim,
              targetX: 0,
              targetZ: 0,
              color,
              intensity,
              angle,
              group,
            },
            [...base],
          )
          base.push(...created)
        }

        add(moving?.id, 6, 8, 2.3, 'spread', 'Barra 1', undefined, 95)
        add(par?.id, 6, 8, 1.4, 'center', 'Barra 2', '#4da3ff', 80)
        add(moving?.id, 4, 7, -2.6, 'spread', 'Barra 3', '#ff5fa2', 72, 32)

        // Variación de color para una demo más legible.
        const palette = ['#ffca7a', '#5ad2ff', '#ff6fae', '#8dff9e', '#c39bff', '#ffffff']
        base.forEach((f, i) => {
          if (f.group === 'Barra 1') f.color = palette[i % palette.length]
        })

        const project: Project = {
          version: 1,
          stage: { name: 'Escenario demo', width: 12, depth: 8, height: 8, trim: 6 },
          fixtures: base,
          haze: 0.62,
          showLabels: true,
        }
        set({ ...normalizeProject(project), selectedId: base[0]?.id ?? null, view: 'iso', viewNonce: get().viewNonce + 1 })
      },
    }),
    {
      name: PROJECT_KEY,
      version: 1,
      partialize: (s) => ({
        stage: s.stage,
        fixtures: s.fixtures,
        haze: s.haze,
        showLabels: s.showLabels,
        view: s.view,
      }),
      merge: (persisted, current) => {
        const p = normalizeProject({ ...emptyProject(), ...(persisted as Partial<Project>) } as Project)
        return { ...current, ...p }
      },
    },
  ),
)

const round1 = (v: number) => Math.round(v * 10) / 10
const round2 = (v: number) => Math.round(v * 100) / 100

export function fixtureAngleLimits(f: Fixture) {
  const cat = getCatalog(f.catalogId)
  return angleRange(cat)
}
