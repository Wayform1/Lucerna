import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import Icon from '../../components/Icon'
import { cls } from '../../utils'
import { showEngine } from '../qlc/engine'
import {
  functionIdsIn,
  isSupportedFunction,
  type QlcButtonWidget,
  type QlcFrameWidget,
  type QlcFunction,
  type QlcSliderWidget,
  type QlcWidget,
  type QlcWorkspace,
} from '../qlc/workspace'

interface Props {
  workspace: QlcWorkspace
  master: number
  outputEnabled: boolean
  outputSupported: boolean
  onMaster: (value: number) => void
  onToggleOutput: () => void
}

function useShowVersion(): number {
  return useSyncExternalStore(showEngine.subscribe, showEngine.getVersion, showEngine.getVersion)
}

function textStyle(widget: QlcWidget): CSSProperties {
  return {
    fontFamily: widget.font?.family,
    fontSize: widget.font?.size,
    fontWeight: widget.font?.bold ? 700 : undefined,
  }
}

function functionOf(
  functions: Map<number, QlcFunction>,
  id: number | null,
): QlcFunction | undefined {
  return id === null ? undefined : functions.get(id)
}

function reasonOf(fn: QlcFunction | undefined): string {
  if (!fn) return ''
  if (!isSupportedFunction(fn)) return 'reason' in fn ? fn.reason : fn.type
  return ''
}

export default function VirtualConsole({
  workspace,
  master,
  outputEnabled,
  outputSupported,
  onMaster,
  onToggleOutput,
}: Props) {
  useShowVersion()
  const functions = useMemo(
    () => new Map(workspace.functions.map((fn) => [fn.id, fn])),
    [workspace.functions],
  )
  const scrollRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const update = () => {
      const available = element.clientWidth - 24
      setZoom(Math.max(0.35, Math.min(1, available / workspace.width)))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [workspace.width])

  const functionIds = useMemo(() => {
    const ids = new Set<number>()
    for (const widget of workspace.widgets) for (const id of functionIdsIn(widget)) ids.add(id)
    return ids
  }, [workspace.widgets])
  const activeCount = [...functionIds].filter((id) => showEngine.isActive(id)).length

  return (
    <div className="vc-shell">
      <div className="vc-toolbar">
        <div className="vc-title">
          <Icon name="sliders" size={15} />
          <strong>Consola virtual</strong>
          <span>
            {functions.size} funciones · {activeCount} activas
          </span>
        </div>
        <div className="spacer" />
        <label className="vc-master" title="Grand master de la salida">
          <span>Master</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(master * 100)}
            onChange={(e) => onMaster(Number(e.target.value) / 100)}
          />
          <em>{Math.round(master * 100)}%</em>
        </label>
        {outputSupported && (
          <button
            className={cls('cbtn small', outputEnabled && 'primary')}
            onClick={onToggleOutput}
            title="Activar o detener la salida Art-Net"
          >
            <Icon name="power" size={13} />
            {outputEnabled ? 'Salida ON' : 'Salida OFF'}
          </button>
        )}
        <button className="cbtn small" onClick={() => showEngine.stopAll()} title="Detener todas las funciones">
          <Icon name="x" size={13} />
          Detener todo
        </button>
      </div>

      {workspace.unsupported.length > 0 && (
        <div className="vc-warning">
          <Icon name="warning" size={14} />
          <span>
            Todavía sin soporte: <strong>{workspace.unsupported.join(', ')}</strong>. Los botones que las usan
            aparecen desactivados.
          </span>
        </div>
      )}

      <div className="vc-stage-scroll" ref={scrollRef}>
        <div
          className="vc-canvas"
          style={{ width: workspace.width, height: workspace.height, zoom } as CSSProperties}
        >
          {workspace.widgets.map((widget, index) => (
            <WidgetView
              key={`${widget.kind}-${index}`}
              widget={widget}
              functions={functions}
            />
          ))}
        </div>
      </div>

      <p className="vc-foot">
        Reproducción del Virtual Console de QLC+. Los cambios que hagas aquí no modifican el archivo{' '}
        <strong>.qxw</strong>.
      </p>
    </div>
  )
}

interface WidgetProps {
  widget: QlcWidget
  functions: Map<number, QlcFunction>
  solo?: number[]
}

function WidgetView({ widget, functions, solo }: WidgetProps) {
  if (!widget.visible) return null

  if (widget.kind === 'frame') {
    return <FrameView widget={widget} functions={functions} solo={solo} />
  }
  if (widget.kind === 'button') {
    return <ButtonView widget={widget} functions={functions} solo={solo} />
  }
  if (widget.kind === 'slider') {
    return <SliderView widget={widget} functions={functions} solo={solo} />
  }
  return (
    <div
      className="vc-unknown"
      style={{
        left: widget.x,
        top: widget.y,
        width: widget.w,
        height: widget.h,
      }}
      title={`${widget.type} todavía no compatible`}
    >
      {widget.caption || widget.type}
      <small>{widget.type}</small>
    </div>
  )
}

function FrameView({ widget, functions, solo }: WidgetProps & { widget: QlcFrameWidget }) {
  // Un SoloFrame solo deja una función activa; los frames normales heredan el grupo.
  const group = widget.solo ? functionIdsIn(widget) : solo
  return (
    <div
      className={cls('vc-frame', widget.solo && 'solo')}
      style={{
        left: widget.x,
        top: widget.y,
        width: widget.w,
        height: widget.h,
        background: widget.bg,
        color: widget.fg,
      }}
    >
      {widget.header && (
        <div className="vc-frame-head" style={textStyle(widget)}>
          <span>{widget.caption}</span>
          {widget.solo && <span className="vc-solo">SOLO</span>}
        </div>
      )}
      <div className="vc-frame-body">
        {widget.children.map((child, index) => (
          <WidgetView
            key={`${child.kind}-${index}`}
            widget={child}
            functions={functions}
            solo={group}
          />
        ))}
      </div>
    </div>
  )
}

function ButtonView({
  widget,
  functions,
  solo,
}: WidgetProps & { widget: QlcButtonWidget }) {
  const id = widget.functionId
  const fn = functionOf(functions, id)
  const unsupported = Boolean(fn && !isSupportedFunction(fn))
  const missing = id === null
  const active = id !== null && !unsupported && showEngine.isActive(id)
  const flash = widget.action === 'Flash'

  const press = () => {
    if (id === null || unsupported || missing) return
    if (flash) {
      showEngine.setFlash(id, true)
      return
    }
    if (showEngine.isActive(id)) {
      showEngine.setActive(id, false)
    } else if (solo?.length) {
      showEngine.activateExclusive(id, solo)
    } else {
      showEngine.setActive(id, true)
    }
  }

  const release = () => {
    if (id === null || unsupported || !flash) return
    showEngine.setFlash(id, false)
  }

  const stopAll = widget.action === 'StopAll'
  const title = unsupported
    ? `QLC+ "${fn?.name}" (${reasonOf(fn)}) todavía no se reproduce en Lucerna`
    : missing
      ? 'Botón sin función asignada'
      : `${fn?.name ?? `Función ${id}`} · ${flash ? 'flash' : 'toggle'}${solo ? ' · solo' : ''}`

  return (
    <button
      type="button"
      className={cls(
        'vc-btn',
        active && 'on',
        (unsupported || widget.action === 'Blackout') && 'unsupported',
      )}
      style={{
        left: widget.x,
        top: widget.y,
        width: widget.w,
        height: widget.h,
        background: widget.bg ?? '#1b2430',
        color: widget.fg ?? '#e9eff6',
        ...textStyle(widget),
        fontSize: widget.font?.size ?? Math.max(10, Math.min(16, widget.h / 5)),
      }}
      title={title}
      disabled={unsupported || widget.action === 'Blackout'}
      onPointerDown={flash ? press : undefined}
      onPointerUp={flash ? release : undefined}
      onPointerLeave={flash ? release : undefined}
      onClick={() => {
        if (stopAll) {
          showEngine.stopAll()
          return
        }
        if (!flash) press()
      }}
    >
      {widget.caption}
    </button>
  )
}

function SliderView({
  widget,
  functions,
  solo,
}: WidgetProps & { widget: QlcSliderWidget }) {
  const id = widget.functionId
  const fn = functionOf(functions, id)
  const supported =
    id !== null && fn !== undefined && isSupportedFunction(fn) && widget.mode === 'Playback'
  const value = supported && id !== null ? showEngine.intensityOf(id) : 0
  const percent = Math.round(value * 100)
  const vertical = widget.h >= widget.w

  return (
    <div
      className="vc-slider"
      style={{
        left: widget.x,
        top: widget.y,
        width: widget.w,
        height: widget.h,
        color: widget.fg,
        ...textStyle(widget),
      }}
      title={
        supported
          ? `${fn?.name} · intensidad ${percent}%`
          : widget.mode === 'Playback'
            ? 'Fader sin función compatible'
            : `Modo ${widget.mode} todavía no compatible`
      }
    >
      <span className="vc-slider-value">{percent}%</span>
      <div
        className="vc-slider-track"
        style={{ ['--vc-len' as string]: `${Math.max(36, (vertical ? widget.h : widget.w) - 52)}px` }}
      >
        <input
          type="range"
          min={0}
          max={255}
          step={1}
          value={Math.round(value * 255)}
          disabled={!supported}
          onChange={(e) => {
            if (!supported || id === null) return
            const next = Number(e.target.value) / 255
            // En un SoloFrame, subir un fader detiene las demás funciones del grupo.
            if (next > 0 && solo?.length && !showEngine.isActive(id)) {
              showEngine.activateExclusive(id, solo)
            }
            showEngine.setIntensity(id, next)
          }}
          style={vertical ? { transform: 'rotate(-90deg)' } : undefined}
        />
      </div>
      <span className="vc-slider-caption">{widget.caption}</span>
      <span className="vc-slider-fn">{fn?.name ?? ''}</span>
    </div>
  )
}
