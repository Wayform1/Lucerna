import { useMemo } from 'react'
import { clamp, cls } from '../../utils'
import Icon from '../../components/Icon'
import type { Fixture } from '../../types'
import type { PatchEntry } from '../dmx/patch'
import { entryValues } from '../dmx/patch'
import { describeChannels, fixtureCatalog, ROLE_GROUP } from '../dmx/roles'

const PALETTE = [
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

interface Props {
  entry: PatchEntry
  master: number
  blackout: boolean
  /** Valores reales que están saliendo por DMX (modo consola virtual). */
  liveValues?: Uint8Array
  onUpdate: (patch: Partial<Fixture>) => void
}

export default function ChannelDetail({
  entry,
  master,
  blackout,
  liveValues,
  onUpdate,
}: Props) {
  const cat = fixtureCatalog(entry.fixture)
  const channels = useMemo(() => describeChannels(entry.roles), [entry.roles])
  const values = useMemo(() => {
    if (liveValues) return channels.map((_, index) => liveValues[index] ?? 0)
    return entryValues(entry, { master, blackout, test: false, phase: 0 }, 0)
  }, [entry, master, blackout, liveValues, channels])
  const f = entry.fixture

  return (
    <div className="channel-panel">
      <div className="channel-head">
        <strong>{entry.label}</strong>
        <span className="addr">
          U{entry.universe + 1}.{String(entry.address + 1).padStart(3, '0')}
        </span>
        <span className="note">{entry.mode}</span>
        <span className="spacer" />
        <span className="note">{cat ? `${cat.m} ${cat.n}` : 'Fixture propio'}</span>
        <span className="badge">{entry.channels} canales</span>
      </div>

      {!entry.known && (
        <div className="warn-box">
          <Icon name="warning" size={15} />
          <span>
            Este fixture no tiene mapa de canales de QLC+. El orden es aproximado según sus capacidades; la salida puede
            no coincidir con la luminaria real.
          </span>
        </div>
      )}

      <div className="channel-list">
        {channels.map((ch, i) => (
          <div key={ch.number} className="channel-row" title={ROLE_GROUP[ch.role] ?? ''}>
            <span className="n">{ch.number}</span>
            <span className="r">{ch.label}</span>
            <span className="bar">
              <i style={{ width: `${(values[i] / 255) * 100}%` }} />
            </span>
            <span className="v">{values[i]}</span>
          </div>
        ))}
      </div>

      <div className="patch-fields">
        <label className="field">
          <span className="label">Universo</span>
          <input
            className="input"
            type="number"
            min={1}
            max={32768}
            value={entry.universe + 1}
            onChange={(e) => {
              const u = clamp(Number(e.target.value) || 1, 1, 32768) - 1
              onUpdate({ dmxUniverse: u })
            }}
          />
        </label>
        <label className="field">
          <span className="label">Dirección</span>
          <input
            className="input"
            type="number"
            min={1}
            max={512}
            value={entry.address + 1}
            onChange={(e) => {
              const a = clamp(Number(e.target.value) || 1, 1, 512) - 1
              onUpdate({ dmxAddress: a, dmxUniverse: entry.universe })
            }}
          />
        </label>
        <label className="field">
          <span className="label">Modo DMX</span>
          <select
            className="input"
            value={entry.mode}
            onChange={(e) => {
              const mode = cat?.modes.find((m) => m.name === e.target.value)
              onUpdate({ dmxMode: e.target.value, dmxChannels: mode?.channels })
            }}
          >
            {(cat?.modes.length ? cat.modes : [{ name: entry.mode, channels: entry.channels }]).map((m) => (
              <option key={m.name} value={m.name}>
                {m.name} · {m.channels} ch
              </option>
            ))}
          </select>
        </label>
      </div>

      {liveValues ? (
        <div className="note live-note">
          <Icon name="sliders" size={14} />
          <span>
            Estos son los valores que está enviando la consola virtual. Para cambiar la luz, usa los botones y
            faders del show; el parche sí se puede ajustar aquí.
          </span>
        </div>
      ) : (
        <div className="quick-controls">
          <div className="field">
            <div className="label">
              Intensidad <strong style={{ color: 'var(--text)' }}>{Math.round(f.intensity)}%</strong>
            </div>
            <input
              className="slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={f.intensity}
              style={{ ['--pct' as string]: `${f.intensity}%` }}
              onChange={(e) => onUpdate({ intensity: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <div className="label">Color</div>
            <div className="swatches">
              {PALETTE.map((c) => (
                <button
                  key={c}
                  className={cls('swatch', f.color.toLowerCase() === c && 'active')}
                  style={{ ['--swatch' as string]: c }}
                  onClick={() => onUpdate({ color: c })}
                  title={c}
                  aria-label={`Color ${c}`}
                />
              ))}
              <input
                type="color"
                value={f.color}
                onChange={(e) => onUpdate({ color: e.target.value })}
                title="Color personalizado"
                style={{ width: 24, height: 22, border: 0, background: 'transparent', padding: 0 }}
              />
            </div>
          </div>
          <div className="note">
            Editar aquí cambia el diseño cargado y la salida DMX al instante. Los canales de posición y gobo se calculan
            con el apuntado y el haz del proyecto.
          </div>
        </div>
      )}
    </div>
  )
}
