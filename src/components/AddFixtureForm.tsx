import { useMemo, useState } from 'react'
import { defaultColor } from '../catalog'
import { removeCustomFixture, isCustomFixture } from '../customFixtures'
import { useStore } from '../store'
import type { AddOptions, CatalogFixture } from '../types'
import { KIND_LABEL } from '../types'
import { clamp, fmt } from '../utils'
import Icon from './Icon'
import { ColorPicker, NumberField, RangeField, SectionTitle, Segmented } from './Fields'

type Notify = (message: string, kind?: 'ok' | 'error') => void

export default function AddFixtureForm({
  cat,
  onClose,
  notify,
}: {
  cat: CatalogFixture
  onClose: () => void
  notify: Notify
}) {
  const stage = useStore((s) => s.stage)
  const addFixtures = useStore((s) => s.addFixtures)
  const refreshCatalog = useStore((s) => s.refreshCatalog)

  const isSpot = cat.k === 'moving' || cat.k === 'scanner' || cat.k === 'wash'
  const [qty, setQty] = useState(isSpot ? 6 : 4)
  const [spread, setSpread] = useState(Math.round(Math.min(stage.width * 0.7, 10) * 10) / 10)
  const [centerX, setCenterX] = useState(0)
  const [z, setZ] = useState(Math.round((stage.depth / 2 - 1.2) * 10) / 10)
  const [y, setY] = useState(stage.trim)
  const [aim, setAim] = useState<AddOptions['aim']>(isSpot ? 'spread' : 'center')
  const [targetX, setTargetX] = useState(0)
  const [targetZ, setTargetZ] = useState(0)
  const [color, setColor] = useState(defaultColor(cat))
  const [intensity, setIntensity] = useState(85)
  const [angle, setAngle] = useState(cat.bmax || 20)
  const [group, setGroup] = useState('')

  const dist = useMemo(() => {
    const tx = aim === 'point' ? targetX : 0
    const tz = aim === 'point' ? targetZ : 0
    return Math.hypot(y, tx - centerX, tz - z)
  }, [y, aim, targetX, targetZ, centerX, z])
  const footprint = 2 * dist * Math.tan((angle * Math.PI) / 360)

  const submit = () => {
    const ids = addFixtures(cat.id, {
      qty,
      spread: qty > 1 ? spread : 0,
      centerX,
      z,
      y,
      aim,
      targetX,
      targetZ,
      color,
      intensity,
      angle,
      group: group.trim() || undefined,
    })
    if (!ids.length) {
      notify('No se pudo añadir la luminaria', 'error')
      return
    }
    notify(`${ids.length} ${ids.length === 1 ? 'luminaria añadida' : 'luminarias añadidas'} · ${cat.m} ${cat.n}`)
    onClose()
  }

  const removeFromCatalog = () => {
    if (!confirm(`¿Quitar «${cat.m} ${cat.n}» del catálogo de fixtures propios?`)) return
    removeCustomFixture(cat.id)
    refreshCatalog()
    notify('Fixture propio eliminado')
    onClose()
  }

  return (
    <div className="add-form">
      <div className="add-head">
        <button className="icon-btn ghost" onClick={onClose} title="Volver al catálogo" aria-label="Volver">
          <Icon name="arrowLeft" />
        </button>
        <div className="add-title">
          <strong>{cat.n}</strong>
          <span>
            {cat.m} · {KIND_LABEL[cat.k] ?? cat.t}
          </span>
        </div>
        {isCustomFixture(cat.id) && (
          <button className="icon-btn ghost danger" onClick={removeFromCatalog} title="Eliminar fixture propio">
            <Icon name="trash" />
          </button>
        )}
      </div>

      <div className="mini-meta">
        <span>{fmt(cat.bmin)}–{fmt(cat.bmax)}°</span>
        <span>{cat.lm > 0 ? `${fmt(cat.lm, 0)} lm` : 'lm —'}</span>
        <span>{cat.dmx} canales</span>
        {cat.pw > 0 && <span>{fmt(cat.pw, 0)} W</span>}
      </div>

      <SectionTitle icon="layers">Colocación</SectionTitle>
      <RangeField label="Cantidad" value={qty} min={1} max={24} step={1} decimals={0} onChange={setQty} />
      {qty > 1 && (
        <RangeField
          label="Reparto en barra"
          value={spread}
          min={0}
          max={Math.max(2, Math.round(stage.width))}
          step={0.1}
          unit="m"
          onChange={setSpread}
          hint="Distancia entre la primera y la última luminaria."
        />
      )}
      <div className="grid-2">
        <NumberField label="Centro X" value={centerX} min={-stage.width / 2} max={stage.width / 2} step={0.1} suffix="m" onChange={setCenterX} />
        <NumberField label="Fondo Z" value={z} min={-stage.depth / 2} max={stage.depth / 2} step={0.1} suffix="m" onChange={setZ} />
        <NumberField label="Altura" value={y} min={0.3} max={stage.height} step={0.1} suffix="m" onChange={setY} />
        <label className="num-field">
          <span className="num-label">Grupo</span>
          <span className="num-input-wrap">
            <input value={group} onChange={(e) => setGroup(e.target.value)} placeholder="Automático" />
          </span>
        </label>
      </div>

      <SectionTitle icon="target">Apuntado</SectionTitle>
      <Segmented
        small
        value={aim}
        onChange={setAim}
        options={[
          { value: 'center', label: 'Al centro' },
          { value: 'spread', label: 'Repartido' },
          { value: 'point', label: 'Un punto' },
        ]}
      />
      {aim === 'point' && (
        <div className="grid-2 spacer">
          <NumberField label="Objetivo X" value={targetX} min={-stage.width / 2} max={stage.width / 2} step={0.1} suffix="m" onChange={setTargetX} />
          <NumberField label="Objetivo Z" value={targetZ} min={-stage.depth / 2} max={stage.depth / 2} step={0.1} suffix="m" onChange={setTargetZ} />
        </div>
      )}
      <div className="field-hint">
        Distancia al objetivo {fmt(dist)} m · huella aproximada Ø {fmt(footprint)} m con {fmt(angle, 0)}°.
      </div>

      <SectionTitle icon="lamp">Luz</SectionTitle>
      <ColorPicker value={color} onChange={setColor} catalogColors={cat.col} />
      <RangeField label="Intensidad" value={intensity} min={0} max={100} step={1} unit="%" decimals={0} onChange={setIntensity} />
      <RangeField
        label="Ángulo del haz"
        value={angle}
        min={1}
        max={90}
        step={0.5}
        unit="°"
        onChange={setAngle}
        hint={`Nominal del fixture: ${fmt(cat.bmin)}–${fmt(cat.bmax)}°`}
      />

      <div className="add-actions">
        <button className="btn primary full" onClick={submit}>
          <Icon name="plus" size={16} />
          Añadir {qty} {qty === 1 ? 'luminaria' : 'luminarias'}
        </button>
      </div>
    </div>
  )
}
