import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Fixture, Project } from '../types'
import { applyPatch } from './dmx/patch'
import type { QlcWorkspace } from './qlc/workspace'

export interface OutputSettings {
  enabled: boolean
  /** IP del nodo Art-Net o difusión. */
  target: string
  broadcast: boolean
  fps: number
  /** Multiplicador global de intensidad 0–1. */
  master: number
  blackout: boolean
  /** Patrón de prueba: recorre las luminarias sin tocar el proyecto. */
  test: boolean
  /** Escucha Art-Net entrante en el puerto 6454 para el monitor de entrada. */
  listen: boolean
}

export const DEFAULT_SETTINGS: OutputSettings = {
  enabled: false,
  target: '255.255.255.255',
  broadcast: true,
  fps: 40,
  master: 1,
  blackout: false,
  test: false,
  listen: false,
}

interface ConsoleState {
  project: Project | null
  sourceName: string
  selectedId: string | null
  settings: OutputSettings
  /** Virtual Console leída de un .qxw; null si el proyecto no trae consola. */
  workspace: QlcWorkspace | null
  loadProject: (project: Project, sourceName: string, workspace?: QlcWorkspace | null) => void
  clearProject: () => void
  select: (id: string | null) => void
  setSettings: (patch: Partial<OutputSettings>) => void
  updateFixture: (id: string, patch: Partial<Fixture>) => void
  repatch: () => void
}

const STORE_KEY = 'lucerna-console-v1'

export const useConsoleStore = create<ConsoleState>()(
  persist(
    (set, get) => ({
      project: null,
      sourceName: '',
      selectedId: null,
      settings: DEFAULT_SETTINGS,
      workspace: null,

      loadProject: (project, sourceName, workspace) => {
        const fixtures = applyPatch(project.fixtures)
        // Sin tercer argumento se conserva la consola actual si las luminarias
        // siguen cuadrando (por ejemplo al pulsar «Usar diseño»).
        const previous = get().workspace
        const nextWorkspace =
          workspace === undefined
            ? previous && previous.fixtures.length === fixtures.length
              ? previous
              : null
            : workspace
        set({
          project: { ...project, fixtures },
          sourceName,
          selectedId: fixtures[0]?.id ?? null,
          workspace: nextWorkspace,
        })
      },

      clearProject: () =>
        set({ project: null, sourceName: '', selectedId: null, workspace: null }),
      select: (selectedId) => set({ selectedId }),
      setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

      updateFixture: (id, patch) =>
        set((s) => {
          if (!s.project) return {}
          return {
            project: {
              ...s.project,
              fixtures: s.project.fixtures.map((f) => (f.id === id ? { ...f, ...patch } : f)),
            },
          }
        }),

      repatch: () =>
        set((s) => {
          if (!s.project) return {}
          const fixtures = s.project.fixtures.map((f) => ({ ...f, dmxAddress: undefined }))
          return { project: { ...s.project, fixtures: applyPatch(fixtures) } }
        }),
    }),
    {
      name: STORE_KEY,
      version: 1,
      partialize: (s) => ({
        project: s.project,
        sourceName: s.sourceName,
        selectedId: s.selectedId,
        settings: s.settings,
        workspace: s.workspace,
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<ConsoleState> | undefined
        return {
          ...current,
          ...p,
          settings: { ...DEFAULT_SETTINGS, ...(p?.settings ?? {}) },
        }
      },
    },
  ),
)
