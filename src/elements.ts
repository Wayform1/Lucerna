import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ElementKind = 'panel' | 'mesa' | 'cubo' | 'grada'
export interface StageElement { id: string; kind: ElementKind; name: string; x: number; z: number; rot: number }

/** Medidas en metros: ancho (X), fondo (Z) y alto. */
export const SIZES: Record<ElementKind, { label: string; w: number; d: number; h: number }> = {
  panel: { label: 'Panel', w: 1.8, d: 0.06, h: 2 },
  mesa: { label: 'Mesa', w: 0.7, d: 0.6, h: 0.75 },
  cubo: { label: 'Cubo', w: 1, d: 0.5, h: 1.1 },
  grada: { label: 'Grada', w: 1.8, d: 0.8, h: 0.5 }, // dos escalones de 25 cm
}

const make = (kind: ElementKind, n: number, x: number, z: number): StageElement =>
  ({ id: `${kind}-${n}`, kind, name: `${SIZES[kind].label} ${n}`, x, z, rot: 0 })

const INITIAL = [
  ...[-2.85, -0.95, 0.95, 2.85].map((x, i) => make('panel', i + 1, x, -2.5)),
  make('mesa', 1, -2, 0.8),
  make('mesa', 2, -0.8, 0.8),
  make('cubo', 1, 1.5, 0.8),
  make('grada', 1, 0, 2),
]

interface State {
  items: StageElement[]
  selected: string | null
  add(kind: ElementKind): void
  update(id: string, patch: Partial<StageElement>): void
  remove(id: string): void
  select(id: string | null): void
}

export const useElements = create<State>()(
  persist(
    (set) => ({
      items: INITIAL,
      selected: null,
      add: (kind) =>
        set((s) => {
          let n = 1
          while (s.items.some((e) => e.id === `${kind}-${n}`)) n++
          const item = make(kind, n, 0, 1.5)
          return { items: [...s.items, item], selected: item.id }
        }),
      update: (id, patch) => set((s) => ({ items: s.items.map((e) => (e.id === id ? { ...e, ...patch } : e)) })),
      remove: (id) => set((s) => ({ items: s.items.filter((e) => e.id !== id), selected: null })),
      select: (selected) => set({ selected }),
    }),
    {
      name: 'lucerna-elementos-v1',
      version: 1,
      // Quien ya tenía elementos guardados recibe también la grada, sin perder sus posiciones.
      migrate: (saved) => {
        const { items } = saved as { items: StageElement[] }
        return { items: items.some((e) => e.kind === 'grada') ? items : [...items, make('grada', 1, 0, 2)] } as State
      },
      partialize: (s) => ({ items: s.items }),
    },
  ),
)
