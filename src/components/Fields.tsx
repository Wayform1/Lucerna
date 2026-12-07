import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { clamp, cls, fmt } from '../utils'
import Icon from './Icon'

export function SectionTitle({ icon, children, right }: { icon?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="section-title">
      <span className="section-title-main">
        {icon && <Icon name={icon} size={15} />}
        {children}
      </span>
      {right}
    </div>
  )
}

interface NumberFieldProps {
  label?: string
  value: number
  min?: number
  max?: number
  step?: number
  suffix?: string
  onChange: (v: number) => void
  title?: string
}

export function NumberField({ label, value, min = -1000, max = 1000, step = 0.1, suffix, onChange, title }: NumberFieldProps) {
  const [draft, setDraft] = useState(fmt(value, 2))
  useEffect(() => setDraft(fmt(value, 2)), [value])

  const commit = () => {
    const n = Number.parseFloat(draft.replace(',', '.'))
    if (Number.isFinite(n)) {
      const v = clamp(n, min, max)
      onChange(Math.round(v / step) * step)
      setDraft(fmt(v, 2))
    } else {
      setDraft(fmt(value, 2))
    }
  }

  return (
    <label className="num-field" title={title}>
      {label && <span className="num-label">{label}</span>}
      <span className="num-input-wrap">
        <input
          value={draft}
          inputMode="decimal"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'Escape') setDraft(fmt(value, 2))
          }}
          aria-label={label}
        />
        {suffix && <span className="num-suffix">{suffix}</span>}
      </span>
    </label>
  )
}

interface RangeFieldProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (v: number) => void
  hint?: string
  decimals?: number
}

export function RangeField({ label, value, min, max, step = 1, unit = '', onChange, hint, decimals = 1 }: RangeFieldProps) {
  return (
    <div className="range-field">
      <div className="range-head">
        <span>{label}</span>
        <span className="range-value">
          {fmt(value, decimals)}
          {unit && <em>{unit}</em>}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ['--pct' as string]: `${((value - min) / Math.max(0.0001, max - min)) * 100}%` }}
      />
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  )
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  small,
}: {
  options: { value: T; label: string; icon?: string }[]
  value: T
  onChange: (v: T) => void
  small?: boolean
}) {
  return (
    <div className={cls('segmented', small && 'segmented-small')} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          className={cls('seg-btn', value === o.value && 'active')}
          onClick={() => onChange(o.value)}
          title={o.label}
        >
          {o.icon && <Icon name={o.icon} size={14} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  )
}

const RGB_PALETTE = [
  '#ffffff',
  '#ffd9a0',
  '#ffb454',
  '#ff7a3d',
  '#ff3b5c',
  '#ff5fa2',
  '#c39bff',
  '#7b8dff',
  '#4da3ff',
  '#5ad2ff',
  '#5affd1',
  '#8dff9e',
  '#d9ff6b',
  '#fff06b',
]

export function ColorPicker({
  value,
  onChange,
  catalogColors,
}: {
  value: string
  onChange: (c: string) => void
  catalogColors?: string[]
}) {
  const swatches = [...new Set([...RGB_PALETTE, ...(catalogColors ?? [])])].slice(0, 32)
  return (
    <div className="color-picker">
      <div className="swatches">
        {swatches.map((c) => (
          <button
            key={c}
            className={cls('swatch', value.toLowerCase() === c.toLowerCase() && 'active')}
            style={{ '--swatch': c } as CSSProperties}
            onClick={() => onChange(c)}
            title={c}
            aria-label={`Color ${c}`}
          />
        ))}
      </div>
      <label className="custom-color">
        <span>Personalizado</span>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
    </div>
  )
}

const GOBOS = ['Sin gobo', 'Puntos', 'Dispersión', 'Estrella', 'Líneas', 'Anillos', 'Triángulos']

export function GoboPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="gobo-picker">
      {GOBOS.map((g, i) => (
        <button key={g} className={cls('gobo-btn', value === i && 'active')} onClick={() => onChange(i)} title={g}>
          <span className={`gobo-thumb gobo-${i}`} />
          <span className="gobo-name">{g}</span>
        </button>
      ))}
    </div>
  )
}

export function Stat({ label, value, unit, accent }: { label: string; value: string; unit?: string; accent?: boolean }) {
  return (
    <div className={cls('stat', accent && 'accent')}>
      <span className="stat-value">
        {value}
        {unit && <em>{unit}</em>}
      </span>
      <span className="stat-label">{label}</span>
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      className={cls('toggle', checked && 'on')}
      onClick={() => onChange(!checked)}
      role="switch"
      aria-checked={checked}
      title={label}
    >
      <span className="toggle-knob" />
    </button>
  )
}
