import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import type { ViewPreset } from '../types'
import { cls } from '../utils'
import Icon from './Icon'

const VIEWS: { value: ViewPreset; label: string; icon: string }[] = [
  { value: 'iso', label: '3D', icon: 'layers' },
  { value: 'top', label: 'Planta', icon: 'grid' },
  { value: 'front', label: 'Frente', icon: 'ruler' },
  { value: 'side', label: 'Lado', icon: 'move' },
  { value: 'audience', label: 'Público', icon: 'eye' },
]

interface Props {
  onScreenshot: () => void
  onExport: () => void
  onImport: () => void
  onConsole: () => void
  onHelp: () => void
}

export default function TopBar({ onScreenshot, onExport, onImport, onConsole, onHelp }: Props) {
  const stage = useStore((s) => s.stage)
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const haze = useStore((s) => s.haze)
  const setHaze = useStore((s) => s.setHaze)
  const showLabels = useStore((s) => s.showLabels)
  const setShowLabels = useStore((s) => s.setShowLabels)
  const [hazeOpen, setHazeOpen] = useState(false)
  const native = Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
  )

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <span className="brand-beam" />
          <span className="brand-lamp" />
        </span>
        <span className="brand-text">
          <strong>Lucerna</strong>
          <em>{stage.name || 'Diseño de iluminación'}</em>
        </span>
      </div>

      <nav className="view-switch" aria-label="Vistas de cámara">
        {VIEWS.map((v) => (
          <button
            key={v.value}
            className={cls('view-btn', view === v.value && 'active')}
            onClick={() => setView(v.value)}
            title={`Vista ${v.label}`}
            aria-pressed={view === v.value}
          >
            <Icon name={v.icon} size={15} />
            <span>{v.label}</span>
          </button>
        ))}
      </nav>

      <div className="top-actions">
        <div className={cls('haze-control', hazeOpen && 'open')}>
          <button
            className="icon-btn haze-toggle"
            onClick={() => setHazeOpen((v) => !v)}
            title="Densidad de niebla (visibilidad de los haces)"
            aria-label="Densidad de niebla"
          >
            <Icon name="haze" />
          </button>
          <input
            className="haze-slider"
            type="range"
            min={0}
            max={100}
            value={Math.round(haze * 100)}
            onChange={(e) => setHaze(Number(e.target.value) / 100)}
            style={{ ['--pct' as string]: `${Math.round(haze * 100)}%` }}
            title={`Niebla ${Math.round(haze * 100)}%`}
          />
          <span className="haze-value">{Math.round(haze * 100)}%</span>
        </div>

        <button
          className={cls('icon-btn', showLabels && 'on')}
          onClick={() => setShowLabels(!showLabels)}
          title={showLabels ? 'Ocultar etiquetas' : 'Mostrar etiquetas'}
          aria-label="Etiquetas"
        >
          <Icon name={showLabels ? 'eye' : 'eyeOff'} />
        </button>

        <span className="top-sep" />

        <button
          className="icon-btn"
          onClick={onConsole}
          title="Consola DMX y Art-Net"
          aria-label="Consola DMX"
          style={native ? { display: 'none' } : undefined}
        >
          <Icon name="beam" />
        </button>
        <button className="icon-btn" onClick={onScreenshot} title="Captura PNG" aria-label="Captura">
          <Icon name="camera" />
        </button>
        <button className="icon-btn" onClick={onExport} title="Guardar proyecto Lucerna (.lmr)" aria-label="Guardar">
          <Icon name="save" />
        </button>
        <button className="icon-btn" onClick={onImport} title="Abrir proyecto .lmr o de QLC+ (.qxw)" aria-label="Abrir">
          <Icon name="folder" />
        </button>
        <button className="icon-btn" onClick={onHelp} title="Ayuda y atajos" aria-label="Ayuda">
          <Icon name="help" />
        </button>
      </div>
    </header>
  )
}
