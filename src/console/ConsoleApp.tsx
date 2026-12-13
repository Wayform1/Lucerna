import { useCallback, useEffect, useRef, useState } from 'react'
import Icon from '../components/Icon'
import { parseProjectText } from '../projectFile'
import { cls } from '../utils'
import ChannelDetail from './components/ChannelDetail'
import DmxMonitor from './components/DmxMonitor'
import OutputPanel from './components/OutputPanel'
import PatchList from './components/PatchList'
import VirtualConsole from './components/VirtualConsole'
import { openConsole } from './dmx/bridge'
import { useArtNetInput, useDmxOutput, useInputFrames, useOutputFrames, usePatch } from './dmx/useDmx'
import { showEngine } from './qlc/engine'
import { parseQlcWorkspace } from './qlc/workspace'
import { useConsoleStore } from './store'
import './console.css'

interface Props {
  /** Presente cuando la consola se muestra dentro del diseñador. */
  onExit?: () => void
  /** Copia el proyecto actual del diseñador a la consola. */
  onUseDesign?: () => void | Promise<void>
}

export default function ConsoleApp({ onExit, onUseDesign }: Props = {}) {
  const project = useConsoleStore((s) => s.project)
  const sourceName = useConsoleStore((s) => s.sourceName)
  const selectedId = useConsoleStore((s) => s.selectedId)
  const settings = useConsoleStore((s) => s.settings)
  const workspace = useConsoleStore((s) => s.workspace)
  const loadProject = useConsoleStore((s) => s.loadProject)
  const select = useConsoleStore((s) => s.select)
  const setSettings = useConsoleStore((s) => s.setSettings)
  const updateFixture = useConsoleStore((s) => s.updateFixture)
  const repatch = useConsoleStore((s) => s.repatch)

  const fileInput = useRef<HTMLInputElement>(null)
  const [view, setView] = useState<'show' | 'monitor'>('show')
  const [monitorMode, setMonitorMode] = useState<'out' | 'in'>('out')
  const [dragOver, setDragOver] = useState(false)
  const [toast, setToast] = useState<{ id: number; message: string; kind: 'ok' | 'error' } | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const notify = useCallback((message: string, kind: 'ok' | 'error' = 'ok') => {
    window.clearTimeout(toastTimer.current)
    setToast({ id: Date.now(), message, kind })
    toastTimer.current = window.setTimeout(() => setToast(null), 3600)
  }, [])

  const patch = usePatch()
  const status = useDmxOutput()
  const input = useArtNetInput(settings.listen)
  const outFrames = useOutputFrames()
  const inFrames = useInputFrames(settings.listen)

  const entries = patch.entries
  const selected = entries.find((e) => e.id === selectedId) ?? null
  const universes = new Set(entries.map((e) => e.universe)).size
  const fixtureKey =
    project?.fixtures.map((f) => `${f.id}:${f.catalogId}:${f.dmxMode ?? ''}`).join('|') ?? ''

  // El motor solo se reinicia cuando cambia el show o el parche de luminarias,
  // no al editar una intensidad o un color en el diseñador.
  useEffect(() => {
    showEngine.configure(workspace, useConsoleStore.getState().project?.fixtures ?? [])
  }, [workspace, fixtureKey])

  const onFile = async (file: File) => {
    try {
      const text = await file.text()
      const result = parseProjectText(text)
      const nextWorkspace = result.source === 'qlc' ? parseQlcWorkspace(text) : null
      loadProject(result.project, file.name, nextWorkspace)
      setView(nextWorkspace ? 'show' : 'monitor')
      notify(
        result.source === 'qlc'
          ? nextWorkspace
            ? `QLC+: ${result.imported} luminarias · ${nextWorkspace.widgets.length} controles de consola`
            : `QLC+: ${result.imported} luminarias · sin consola virtual`
          : `Proyecto abierto · ${result.imported} luminarias`,
      )
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo abrir el archivo', 'error')
    }
  }

  const statusClass = !status.supported ? '' : status.error ? 'warn' : status.running ? 'on' : ''
  const statusText = !status.supported
    ? 'Solo escritorio'
    : status.error
      ? 'Error'
      : status.running
        ? 'Art-Net activo'
        : 'Salida apagada'

  const requestExit = useCallback(() => {
    if (!onExit) return
    if (status.running && !window.confirm('La salida Art-Net se detendrá al volver al diseño. ¿Continuar?')) return
    onExit()
  }, [onExit, status.running])

  // Esc vuelve al diseñador cuando la consola está integrada en la app.
  useEffect(() => {
    if (!onExit) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      requestExit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onExit, requestExit])

  return (
    <div
      className="console-app"
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        const file = e.dataTransfer.files?.[0]
        if (file) void onFile(file)
      }}
    >
      <header className="console-top">
        <div className="console-brand">
          <span className="mark">
            <Icon name="beam" size={18} />
          </span>
          <span>
            <strong>Lucerna</strong>
            <em>Consola DMX</em>
          </span>
        </div>

        <div className="console-project">
          <strong>{project?.stage.name || (project ? sourceName : 'Sin proyecto')}</strong>
          <span>
            {project
              ? `${sourceName || 'proyecto'} · ${entries.length} luminarias · ${universes} ${universes === 1 ? 'universo' : 'universos'} · ${patch.autoAssigned} auto-parcheadas`
              : 'Abre un proyecto .lmr o un .qxw de QLC+'}
          </span>
        </div>

        <div className="console-top-actions">
          {onExit && (
            <button className="cbtn ghost" onClick={requestExit} title="Volver al diseñador (Esc)">
              <Icon name="arrowLeft" size={14} />
              Diseño
            </button>
          )}
          <span className={cls('status-pill', statusClass)}>
            <i />
            {statusText}
          </span>
          {onUseDesign && (
            <button
              className="cbtn ghost"
              onClick={() => {
                void Promise.resolve(onUseDesign()).then(() =>
                  notify('Diseño actual cargado en la consola'),
                )
              }}
              title="Copia las luminarias del proyecto abierto en el diseñador"
            >
              <Icon name="download" size={14} />
              Usar diseño
            </button>
          )}
          {status.supported && onExit && (
            <button
              className="cbtn ghost"
              onClick={() => {
                void openConsole().finally(() => onExit())
              }}
              title="Abrir la consola en una ventana aparte"
            >
              <Icon name="layers" size={14} />
              Ventana
            </button>
          )}
          <button
            className={cls('cbtn', settings.blackout && 'danger')}
            onClick={() => setSettings({ blackout: !settings.blackout })}
            title="Blackout general"
          >
            <Icon name="power" size={14} />
            Blackout
          </button>
          <button className="cbtn primary" onClick={() => fileInput.current?.click()}>
            <Icon name="folder" size={14} />
            Abrir
          </button>
        </div>
      </header>

      {project && (
        <nav className="console-views" aria-label="Vistas de la consola">
          <button
            className={cls('cbtn small', view === 'show' && 'primary')}
            onClick={() => setView('show')}
          >
            <Icon name="sliders" size={13} />
            Consola virtual
          </button>
          <button
            className={cls('cbtn small', view === 'monitor' && 'primary')}
            onClick={() => setView('monitor')}
          >
            <Icon name="grid" size={13} />
            Parche y monitor
          </button>
          <span className="spacer" />
          {sourceName && <span className="console-source">{sourceName}</span>}
        </nav>
      )}

      {!project ? (
        <div className="console-empty">
          <div className="card">
            <span className="orbit">
              <Icon name="sliders" size={28} />
            </span>
            <h1>Consola DMX</h1>
            <p>
              Abre un proyecto guardado desde Lucerna (<strong>.lmr</strong>) o directamente un workspace de QLC+
              (<strong>.qxw</strong>). Lucerna reproduce su consola virtual —frames, botones, faders, escenas y
              chasers— y envía los 512 canales de cada universo por Art-Net.
            </p>
            <button className="cbtn primary" onClick={() => fileInput.current?.click()}>
              <Icon name="folder" size={14} />
              Abrir proyecto
            </button>
            {!status.supported && (
              <p className="note">
                Estás en el navegador: podrás revisar el parche y el monitor, pero la salida Art-Net solo funciona en la
                app de escritorio.
              </p>
            )}
          </div>
        </div>
      ) : view === 'show' ? (
        workspace ? (
          <VirtualConsole
            workspace={workspace}
            master={settings.master}
            outputEnabled={settings.enabled}
            outputSupported={status.supported}
            onMaster={(value) => setSettings({ master: value })}
            onToggleOutput={() => setSettings({ enabled: !settings.enabled })}
          />
        ) : (
          <div className="console-empty">
            <div className="card">
              <span className="orbit">
                <Icon name="layers" size={28} />
              </span>
              <h1>Sin consola virtual</h1>
              <p>
                Este proyecto no incluye una consola virtual. Abre el workspace <strong>.qxw</strong> con el
                que diseñaste el espectáculo en QLC+ y Lucerna reproducirá sus frames, botones y faders.
              </p>
              <div className="console-empty-actions">
                <button className="cbtn primary" onClick={() => fileInput.current?.click()}>
                  <Icon name="folder" size={14} />
                  Abrir .qxw
                </button>
                <button className="cbtn ghost" onClick={() => setView('monitor')}>
                  <Icon name="grid" size={14} />
                  Ver parche
                </button>
              </div>
            </div>
          </div>
        )
      ) : (
        <div className="console-body">
          <aside className="panel console-left">
            <PatchList
              entries={entries}
              selectedId={selectedId}
              conflicts={patch.conflicts}
              onSelect={select}
              onRepatch={repatch}
            />
          </aside>

          <main className="panel console-center">
            <div className="panel-head">
              <Icon name="grid" size={14} />
              Monitor DMX
              <div className="spacer" />
              <button
                className={cls('cbtn small', monitorMode === 'out' && 'primary')}
                onClick={() => setMonitorMode('out')}
              >
                Salida
              </button>
              <button
                className={cls('cbtn small', monitorMode === 'in' && 'primary')}
                onClick={() => setMonitorMode('in')}
              >
                Entrada
              </button>
            </div>

            <DmxMonitor
              frames={monitorMode === 'in' ? inFrames : outFrames}
              entries={entries}
              selectedId={selectedId}
              mode={monitorMode}
              listening={input.listening}
            />

            {selected && (
              <ChannelDetail
                entry={selected}
                master={settings.master}
                blackout={settings.blackout}
                liveValues={
                  workspace && selected
                    ? (outFrames.get(selected.universe) ?? new Uint8Array(512)).slice(
                        selected.address,
                        selected.address + selected.channels,
                      )
                    : undefined
                }
                onUpdate={(patchFixture) => updateFixture(selected.id, patchFixture)}
              />
            )}
          </main>

          <aside className="panel console-right">
            <OutputPanel settings={settings} status={status} input={input} onSettings={setSettings} />
          </aside>
        </div>
      )}

      <input
        ref={fileInput}
        type="file"
        accept=".lmr,.json,.qxw,application/json,application/xml,text/xml"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onFile(file)
          e.target.value = ''
        }}
      />

      {toast && (
        <div key={toast.id} className={cls('ctoast', toast.kind === 'error' && 'error')} role="status">
          <Icon name={toast.kind === 'error' ? 'warning' : 'check'} size={16} />
          <span>{toast.message}</span>
        </div>
      )}

      {dragOver && <div className="drop-overlay">Suelta el proyecto .lmr o .qxw para abrirlo</div>}
    </div>
  )
}
