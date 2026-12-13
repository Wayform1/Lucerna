import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import EmptyState from './components/EmptyState'
import HelpModal from './components/HelpModal'
import Icon from './components/Icon'
import Inspector from './components/Inspector'
import Sidebar, { type SideTab } from './components/Sidebar'
import TopBar from './components/TopBar'
import StageView, { type StageApi } from './three/StageView'
import { LUCERNA_EXTENSION, parseProjectText, serializeProject } from './projectFile'
import { useStore } from './store'
import type { ViewPreset } from './types'
import { cls, download, downloadDataUrl } from './utils'

// La consola se carga solo al abrirla: la app de diseño no paga su código ni su CSS.
const ConsoleApp = lazy(() => import('./console/ConsoleApp'))

const VIEW_KEYS: Record<string, ViewPreset> = {
  '1': 'iso',
  '2': 'top',
  '3': 'front',
  '4': 'side',
  '5': 'audience',
}

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'lucerna'

export default function App() {
  const apiRef = useRef<StageApi | null>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const [tab, setTab] = useState<SideTab>('stage')
  const [sheet, setSheet] = useState<'left' | 'inspector' | null>(null)
  const [help, setHelp] = useState(false)
  const [consoleMode, setConsoleMode] = useState(false)
  const [toast, setToast] = useState<{ id: number; message: string; kind: 'ok' | 'error' } | null>(null)

  const stage = useStore((s) => s.stage)
  const fixtures = useStore((s) => s.fixtures)
  const selectedId = useStore((s) => s.selectedId)

  const notify = useCallback((message: string, kind: 'ok' | 'error' = 'ok') => {
    window.clearTimeout(toastTimer.current)
    setToast({ id: Date.now(), message, kind })
    toastTimer.current = window.setTimeout(() => setToast(null), 3400)
  }, [])

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  // Abre la consola dentro de la ventana principal. Si aún no tiene proyecto,
  // hereda el diseño actual; si ya tiene uno, no lo pisa.
  const openConsoleView = useCallback(async () => {
    const s = useStore.getState()
    if (s.fixtures.length > 0) {
      const { useConsoleStore } = await import('./console/store')
      const c = useConsoleStore.getState()
      if (!c.project) {
        c.loadProject(
          { version: 1, stage: s.stage, fixtures: s.fixtures, haze: s.haze, showLabels: s.showLabels },
          'Diseño actual',
        )
      }
    }
    setConsoleMode(true)
  }, [])

  const useDesignInConsole = useCallback(async () => {
    const s = useStore.getState()
    const { useConsoleStore } = await import('./console/store')
    useConsoleStore.getState().loadProject(
      { version: 1, stage: s.stage, fixtures: s.fixtures, haze: s.haze, showLabels: s.showLabels },
      'Diseño actual',
    )
  }, [])

  const exitConsole = useCallback(() => setConsoleMode(false), [])

  const openLeft = (t: SideTab) => {
    if (sheet === 'left' && tab === t) {
      setSheet(null)
      return
    }
    setTab(t)
    setSheet('left')
  }

  const openInspector = useCallback(() => setSheet('inspector'), [])

  const onScreenshot = async () => {
    const data = apiRef.current?.capture()
    if (!data) {
      notify('No se pudo capturar la vista', 'error')
      return
    }
    await downloadDataUrl(`lucerna-${slug(stage.name)}.png`, data)
    notify('Captura guardada')
  }

  const onExport = () => {
    const s = useStore.getState()
    const project = {
      version: 1 as const,
      stage: s.stage,
      fixtures: s.fixtures,
      haze: s.haze,
      showLabels: s.showLabels,
    }
    download(`lucerna-${slug(s.stage.name)}${LUCERNA_EXTENSION}`, serializeProject(project))
    notify('Proyecto guardado (.lmr)')
  }

  const onImportFile = async (file: File) => {
    try {
      const text = await file.text()
      const state = useStore.getState()
      const result = parseProjectText(text, {
        stage: state.stage,
        haze: state.haze,
        showLabels: state.showLabels,
      })
      state.loadProject(result.project)
      state.refreshCatalog()
      setTab('stage')
      setSheet(null)

      if (result.source === 'qlc') {
        const parts = [
          `QLC+: ${result.imported} ${result.imported === 1 ? 'luminaria' : 'luminarias'}`,
        ]
        if (result.generated) {
          parts.push(`${result.generated} ${result.generated === 1 ? 'genérica' : 'genéricas'}`)
        }
        if (result.skipped) {
          parts.push(`${result.skipped} ${result.skipped === 1 ? 'omitida' : 'omitidas'}`)
        }
        notify(parts.join(' · '))
      } else {
        notify(
          result.skipped
            ? `Proyecto abierto · ${result.skipped} luminarias sin catálogo`
            : `Proyecto abierto · ${result.imported} luminarias`,
        )
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo abrir el archivo', 'error')
    }
  }

  const startNew = () => {
    useStore.getState().newProject()
    setTab('stage')
    setSheet(null)
  }

  const loadDemo = () => {
    useStore.getState().loadDemo()
    setTab('stage')
    setSheet(null)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // En la consola mandan sus propios atajos (Esc vuelve al diseño).
      if (consoleMode) return
      const el = e.target as HTMLElement | null
      if (el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)) return
      if (e.key === 'Escape') {
        setHelp(false)
        setSheet(null)
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const id = useStore.getState().selectedId
        if (id) {
          e.preventDefault()
          useStore.getState().deleteFixture(id)
        }
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        const id = useStore.getState().selectedId
        if (id) {
          e.preventDefault()
          useStore.getState().duplicateFixture(id)
        }
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        onExport()
        return
      }
      const v = VIEW_KEYS[e.key]
      if (v && !e.ctrlKey && !e.metaKey && !e.altKey) {
        useStore.getState().setView(v)
        return
      }
      if (e.key.toLowerCase() === 'l' && !e.ctrlKey && !e.metaKey) {
        useStore.getState().setShowLabels(!useStore.getState().showLabels)
      }
      if (e.key === '?' || e.key.toLowerCase() === 'h') {
        setHelp(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [consoleMode])

  if (consoleMode) {
    return (
      <Suspense
        fallback={
          <div className="boot">
            <div className="boot-beam" />
            <div className="boot-name">Lucerna</div>
          </div>
        }
      >
        <ConsoleApp onExit={exitConsole} onUseDesign={fixtures.length > 0 ? useDesignInConsole : undefined} />
      </Suspense>
    )
  }

  return (
    <div className="app">
      <TopBar
        onScreenshot={onScreenshot}
        onExport={onExport}
        onImport={() => projectInput.current?.click()}
        onConsole={() => {
          void openConsoleView()
        }}
        onHelp={() => setHelp(true)}
      />

      <div className="workspace">
        <Sidebar
          tab={tab}
          setTab={setTab}
          mobileOpen={sheet === 'left'}
          onClose={() => setSheet(null)}
          onInspect={openInspector}
          notify={notify}
        />

        <main className="stage-wrap">
          <StageView apiRef={apiRef} onFixtureClick={openInspector} />
          <EmptyState onAdd={() => openLeft('catalog')} />
          <div className="viewport-hint">
            <Icon name="move" size={13} />
            Arrastra para orbitar · rueda o pellizco para zoom
          </div>
        </main>

        <aside className={cls('right-panel', sheet === 'inspector' && 'mobile-open')} aria-label="Propiedades de la luminaria">
          <button className="icon-btn sheet-close right-close" onClick={() => setSheet(null)} aria-label="Cerrar inspector">
            <Icon name="x" />
          </button>
          <Inspector />
        </aside>
      </div>

      {sheet && <div className="sheet-scrim" onClick={() => setSheet(null)} aria-hidden="true" />}

      <nav className="mobile-nav" aria-label="Secciones">
        <button className={cls(sheet === 'left' && tab === 'stage' && 'active')} onClick={() => openLeft('stage')}>
          <Icon name="sliders" />
          <span>Escena</span>
        </button>
        <button className={cls(sheet === 'left' && tab === 'catalog' && 'active')} onClick={() => openLeft('catalog')}>
          <Icon name="plus" />
          <span>Añadir</span>
        </button>
        <button className={cls(sheet === 'left' && tab === 'list' && 'active')} onClick={() => openLeft('list')}>
          <Icon name="list" />
          <span>Lista</span>
          {fixtures.length > 0 && <em className="nav-badge">{fixtures.length}</em>}
        </button>
        <button className={cls(sheet === 'inspector' && 'active')} onClick={() => setSheet(sheet === 'inspector' ? null : 'inspector')}>
          <Icon name="target" />
          <span>Ajustes</span>
          {selectedId && <em className="nav-dot" />}
        </button>
      </nav>

      <input
        ref={projectInput}
        type="file"
        accept=".lmr,.json,.qxw,application/json,application/xml,text/xml"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onImportFile(file)
          e.target.value = ''
        }}
      />

      {toast && (
        <div key={toast.id} className={cls('toast', toast.kind)} role="status">
          <Icon name={toast.kind === 'error' ? 'warning' : 'check'} size={16} />
          <span>{toast.message}</span>
        </div>
      )}

      <HelpModal open={help} onClose={() => setHelp(false)} onNew={startNew} onDemo={loadDemo} />
    </div>
  )
}
