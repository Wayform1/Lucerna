import { useMemo, useState } from 'react'
import { cls } from '../../utils'
import type { PatchEntry } from '../dmx/patch'
import { ROLE_LABEL } from '../dmx/roles'
import Icon from '../../components/Icon'

interface Props {
  frames: Map<number, Uint8Array>
  entries: PatchEntry[]
  selectedId: string | null
  mode: 'out' | 'in'
  listening?: boolean
}

export default function DmxMonitor({ frames, entries, selectedId, mode, listening }: Props) {
  const universes = useMemo(() => {
    const set = new Set<number>(frames.keys())
    for (const e of entries) set.add(e.universe)
    return [...set].sort((a, b) => a - b)
  }, [frames, entries])

  const [picked, setPicked] = useState<number | null>(null)
  const universe = picked !== null && universes.includes(picked) ? picked : (universes[0] ?? 0)
  const data = frames.get(universe)
  const [hover, setHover] = useState<{ channel: number; value: number } | null>(null)

  const owners = useMemo(() => {
    const map = new Map<number, { entry: PatchEntry; role: string }[]>()
    for (const entry of entries) {
      if (entry.universe !== universe) continue
      for (let i = 0; i < entry.channels; i++) {
        const channel = entry.address + i
        if (channel < 0 || channel >= 512) continue
        const list = map.get(channel) ?? []
        list.push({ entry, role: entry.roles[i] ?? 'o' })
        map.set(channel, list)
      }
    }
    return map
  }, [entries, universe])

  const stats = useMemo(() => {
    let active = 0
    let max = 0
    if (data) {
      for (let i = 0; i < 512; i++) {
        if (data[i] > 0) active++
        if (data[i] > max) max = data[i]
      }
    }
    return { active, max }
  }, [data])

  const hovered = hover ? owners.get(hover.channel - 1) : undefined
  const hoverOwner = hovered?.find((o) => o.entry.id === selectedId) ?? hovered?.[0]

  return (
    <div className="monitor-wrap">
      <div className="uni-tabs" role="tablist" aria-label="Universos DMX">
        {universes.length === 0 && <span className="note">Sin universos en el parche.</span>}
        {universes.map((u) => (
          <button
            key={u}
            role="tab"
            aria-selected={u === universe}
            className={cls('uni-tab', u === universe && 'active')}
            onClick={() => setPicked(u)}
          >
            U{u + 1}
          </button>
        ))}
        {mode === 'in' && (
          <span className={cls('status-pill', listening && 'on')} style={{ marginLeft: 'auto' }}>
            <i />
            {listening ? 'Escuchando :6454' : 'Entrada apagada'}
          </span>
        )}
      </div>

      {mode === 'in' && !data && (
        <div className="warn-box" style={{ marginBottom: 12 }}>
          <Icon name="info" size={15} />
          <span>
            No llegan paquetes Art-Net. Activa <strong>Escuchar Art-Net</strong> en Ajustes y comprueba que QLC+ envía a
            la IP de este equipo.
          </span>
        </div>
      )}

      <div className="monitor-grid" onMouseLeave={() => setHover(null)}>
        {Array.from({ length: 512 }, (_, i) => {
          const value = data?.[i] ?? 0
          const owner = owners.get(i)
          const selected = owner?.some((o) => o.entry.id === selectedId)
          const start = owner?.some((o) => o.entry.address === i)
          return (
            <div
              key={i}
              className={cls('cell', value > 0 && 'on', selected && 'sel', start && 'start')}
              style={value > 0 ? { background: `rgba(255,180,84,${0.1 + (value / 255) * 0.85})` } : undefined}
              onMouseEnter={() => setHover({ channel: i + 1, value })}
              title={`Canal ${i + 1}: ${value}${owner ? ` · ${owner[0].entry.label} · ${ROLE_LABEL[owner[0].role] ?? ''}` : ''}`}
            >
              <span>{i + 1}</span>
            </div>
          )
        })}
      </div>

      <div className="monitor-foot">
        <span className="legend">
          <i /> {mode === 'out' ? 'salida' : 'entrada'} U{universe + 1}
        </span>
        <span>
          activos <strong>{stats.active}</strong>
        </span>
        <span>
          máx <strong>{stats.max}</strong>
        </span>
        {hover ? (
          <span>
            canal <strong>{hover.channel}</strong> · <strong>{hover.value}</strong>
            {hoverOwner && ` · ${hoverOwner.entry.label} · ${ROLE_LABEL[hoverOwner.role] ?? '—'}`}
          </span>
        ) : (
          <span className="note" style={{ marginLeft: 'auto' }}>
            Pasa el cursor por un canal para ver su valor y su luminaria.
          </span>
        )}
      </div>
    </div>
  )
}
