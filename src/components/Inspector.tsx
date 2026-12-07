import { getCatalog } from '../catalog'
import { estimateLux, footprintOf, aimOf, beamLength } from '../optics'
import { useStore } from '../store'
import { isCustomFixture } from '../customFixtures'
import { KIND_LABEL } from '../types'
import { clamp, fmt, fmtInt } from '../utils'
import AimPad from './AimPad'
import { ColorPicker, GoboPicker, NumberField, RangeField, SectionTitle, Segmented, Stat } from './Fields'
import Icon from './Icon'

export default function Inspector() {
  const stage = useStore((s) => s.stage)
  const fixtures = useStore((s) => s.fixtures)
  const selectedId = useStore((s) => s.selectedId)
  const updateFixture = useStore((s) => s.updateFixture)
  const deleteFixture = useStore((s) => s.deleteFixture)
  const duplicateFixture = useStore((s) => s.duplicateFixture)

  const f = fixtures.find((x) => x.id === selectedId)

  if (!f) {
    return (
      <div className="panel-scroll inspector">
        <SectionTitle icon="sliders">Inspector</SectionTitle>
        <div className="empty-inspector">
          <span className="empty-orbit">
            <Icon name="target" size={30} />
          </span>
          <h3>Nada seleccionado</h3>
          <p>Toca una luminaria en el 3D o en la lista para ajustar su posición, color y apuntado.</p>
        </div>

        <SectionTitle icon="info">Cómo empezar</SectionTitle>
        <ol className="steps">
          <li>
            <span>1</span>Define ancho, fondo y altura de iluminación en <strong>Escena</strong>.
          </li>
          <li>
            <span>2</span>Añade luminarias desde el <strong>catálogo QLC+</strong>.
          </li>
          <li>
            <span>3</span>Selecciona cada una para apuntar, colorear y ajustar el haz.
          </li>
        </ol>

        <div className="inspector-summary">
          <div>
            <strong>
              {fmt(stage.width)} × {fmt(stage.depth)} m
            </strong>
            <span>escenario</span>
          </div>
          <div>
            <strong>{fmt(stage.trim)} m</strong>
            <span>altura de luz</span>
          </div>
          <div>
            <strong>{fixtures.length}</strong>
            <span>luminarias</span>
          </div>
        </div>
      </div>
    )
  }

  const cat = getCatalog(f.catalogId)
  const aim = aimOf(f)
  const fp = footprintOf(f, aim)
  const lux = estimateLux(f, cat)
  const dist = f.aimMode === 'target' ? aim.length : beamLength(f, aim)

  const warnings: string[] = []
  if (cat?.tmax && aim.tilt > cat.tmax + 0.5) {
    warnings.push(`Tilt ${fmt(aim.tilt, 0)}° supera el máximo del fixture (${fmt(cat.tmax, 0)}°).`)
  }
  if (f.x < -stage.width / 2 || f.x > stage.width / 2 || f.z < -stage.depth / 2 || f.z > stage.depth / 2) {
    warnings.push('La luminaria está fuera del escenario.')
  }
  if (Math.abs(fp.cx) > stage.width / 2 + 0.5 || Math.abs(fp.cz) > stage.depth / 2 + 0.5) {
    warnings.push('El centro del haz cae fuera del escenario.')
  }
  if (f.y > stage.height) {
    warnings.push('La altura de la luminaria supera el alto del espacio.')
  }

  const switchAim = (mode: 'target' | 'manual') => {
    if (mode === f.aimMode) return
    if (mode === 'manual') {
      updateFixture(f.id, { aimMode: 'manual', pan: Math.round(aim.pan * 10) / 10, tilt: Math.round(aim.tilt * 10) / 10 })
    } else {
      const len = Number.isFinite(beamLength(f, aim)) ? Math.min(beamLength(f, aim), 60) : 15
      const tx = aim.dy < -0.02 ? f.x + aim.dx * len : 0
      const tz = aim.dy < -0.02 ? f.z + aim.dz * len : 0
      updateFixture(f.id, {
        aimMode: 'target',
        targetX: Math.round(clamp(tx, -stage.width / 2, stage.width / 2) * 10) / 10,
        targetZ: Math.round(clamp(tz, -stage.depth / 2, stage.depth / 2) * 10) / 10,
      })
    }
  }

  return (
    <div className="panel-scroll inspector">
      <div className="inspector-head">
        <div className="inspector-title">
          <input
            className="fx-name-input"
            value={f.label}
            onChange={(e) => updateFixture(f.id, { label: e.target.value })}
            aria-label="Nombre de la luminaria"
          />
          <span>
            {cat ? `${cat.m} ${cat.n}` : 'Fixture desconocido'}
            {isCustomFixture(f.catalogId) && <span className="own-badge">propio</span>}
          </span>
        </div>
        <div className="head-actions">
          <button className="icon-btn ghost" title="Duplicar" onClick={() => duplicateFixture(f.id)}>
            <Icon name="copy" />
          </button>
          <button className="icon-btn ghost danger" title="Eliminar" onClick={() => deleteFixture(f.id)}>
            <Icon name="trash" />
          </button>
        </div>
      </div>

      <div className="inspector-badges">
        <span className="badge">{KIND_LABEL[cat?.k ?? 'other']}</span>
        {cat && <span className="badge">{cat.dmx} canales DMX</span>}
        {f.dmxAddress !== undefined && (
          <span className="badge" title={f.dmxMode ? `Modo ${f.dmxMode}` : 'Dirección importada de QLC+'}>
            DMX {(f.dmxUniverse ?? 0) + 1}.{f.dmxAddress + 1}
          </span>
        )}
        {f.dmxMode && <span className="badge">{f.dmxMode}</span>}
        {cat && cat.pw > 0 && <span className="badge">{fmt(cat.pw, 0)} W</span>}
      </div>

      {warnings.length > 0 && (
        <div className="warning-card">
          <Icon name="warning" size={15} />
          <div>
            {warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
        </div>
      )}

      <SectionTitle icon="move">Posición</SectionTitle>
      <div className="grid-2">
        <NumberField label="X" value={f.x} min={-stage.width} max={stage.width} step={0.1} suffix="m" onChange={(v) => updateFixture(f.id, { x: v })} />
        <NumberField label="Z" value={f.z} min={-stage.depth} max={stage.depth} step={0.1} suffix="m" onChange={(v) => updateFixture(f.id, { z: v })} />
        <NumberField label="Altura" value={f.y} min={0.3} max={stage.height + 4} step={0.1} suffix="m" onChange={(v) => updateFixture(f.id, { y: v })} />
        <label className="num-field">
          <span className="num-label">Grupo / barra</span>
          <span className="num-input-wrap">
            <input value={f.group} onChange={(e) => updateFixture(f.id, { group: e.target.value })} />
          </span>
        </label>
      </div>

      <SectionTitle icon="target" right={<span className="section-meta">{f.aimMode === 'target' ? 'objetivo en suelo' : 'pan / tilt'}</span>}>
        Apuntado
      </SectionTitle>
      <Segmented
        small
        value={f.aimMode}
        onChange={switchAim}
        options={[
          { value: 'target', label: 'A un punto', icon: 'target' },
          { value: 'manual', label: 'Pan / tilt', icon: 'rotate' },
        ]}
      />

      {f.aimMode === 'target' ? (
        <>
          <AimPad
            fixture={f}
            stage={stage}
            onChange={(x, z) => updateFixture(f.id, { targetX: x, targetZ: z })}
          />
          <div className="grid-2 spacer">
            <NumberField label="Objetivo X" value={f.targetX} min={-stage.width / 2} max={stage.width / 2} step={0.1} suffix="m" onChange={(v) => updateFixture(f.id, { targetX: v })} />
            <NumberField label="Objetivo Z" value={f.targetZ} min={-stage.depth / 2} max={stage.depth / 2} step={0.1} suffix="m" onChange={(v) => updateFixture(f.id, { targetZ: v })} />
          </div>
          <button className="btn subtle full small" onClick={() => updateFixture(f.id, { targetX: 0, targetZ: 0 })}>
            <Icon name="target" size={14} />
            Apuntar al centro
          </button>
        </>
      ) : (
        <>
          <RangeField
            label="Pan"
            value={f.pan}
            min={0}
            max={360}
            step={0.5}
            unit="°"
            onChange={(v) => updateFixture(f.id, { pan: v })}
          />
          <RangeField
            label="Tilt"
            value={f.tilt}
            min={0}
            max={180}
            step={0.5}
            unit="°"
            onChange={(v) => updateFixture(f.id, { tilt: v })}
            hint="0° apunta recto hacia abajo; 90° en horizontal."
          />
        </>
      )}

      <div className="aim-readout">
        <span>
          Pan <strong>{fmt(aim.pan, 1)}°</strong>
        </span>
        <span>
          Tilt <strong>{fmt(aim.tilt, 1)}°</strong>
        </span>
        {cat?.tmax ? (
          <span className="muted">
            máx. pan {fmt(cat.pmin, 0)}° · tilt {fmt(cat.tmax, 0)}°
          </span>
        ) : null}
      </div>

      <SectionTitle icon="lamp">Haz y color</SectionTitle>
      <RangeField
        label="Ángulo del haz"
        value={f.angle}
        min={1}
        max={90}
        step={0.5}
        unit="°"
        onChange={(v) => updateFixture(f.id, { angle: v })}
        hint={cat ? `Nominal del fixture: ${fmt(cat.bmin)}–${fmt(cat.bmax)}°` : undefined}
      />
      <RangeField
        label="Intensidad"
        value={f.intensity}
        min={0}
        max={100}
        step={1}
        unit="%"
        decimals={0}
        onChange={(v) => updateFixture(f.id, { intensity: v })}
      />
      <ColorPicker
        value={f.color}
        onChange={(color) => updateFixture(f.id, { color })}
        catalogColors={cat?.col}
      />

      <div className="field-label-row">
        <span>Gobo</span>
        <span className="muted">{f.gobo === 0 ? 'haz abierto' : 'proyección'}</span>
      </div>
      <GoboPicker value={f.gobo} onChange={(gobo) => updateFixture(f.id, { gobo })} />

      <SectionTitle icon="power">Datos</SectionTitle>
      <div className="stat-grid">
        <Stat label="Distancia" value={fmt(dist)} unit="m" />
        <Stat label="Huella" value={fmt(fp.radius * 2)} unit="m" />
        <Stat label="Lux est." value={lux > 0 ? fmtInt(lux) : '—'} accent />
        <Stat label="Lúmenes" value={cat && cat.lm > 0 ? fmtInt(cat.lm) : '—'} />
        <Stat label="Peso" value={cat && cat.w > 0 ? fmt(cat.w) : '—'} unit={cat && cat.w > 0 ? 'kg' : undefined} />
        <Stat label="Potencia" value={cat && cat.pw > 0 ? fmt(cat.pw, 0) : '—'} unit={cat && cat.pw > 0 ? 'W' : undefined} />
      </div>
      <p className="field-hint">
        Los lux son una estimación orientativa a partir de lúmenes, ángulo y distancia. La iluminación real depende de
        la óptica, el gobo y la posición.
      </p>
    </div>
  )
}
