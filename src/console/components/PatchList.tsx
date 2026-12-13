import { useMemo, useState } from 'react'
import { cls } from '../../utils'
import Icon from '../../components/Icon'
import type { PatchEntry } from '../dmx/patch'

interface Props {
  entries: PatchEntry[]
  selectedId: string | null
  conflicts: number
  onSelect: (id: string) => void
  onRepatch: () => void
}

export default function PatchList({ entries, selectedId, conflicts, onSelect, onRepatch }: Props) {
  const [query, setQuery] = useState('')
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return entries
    return entries.filter(
      (e) =>
        e.label.toLowerCase().includes(q) ||
        e.group.toLowerCase().includes(q) ||
        e.mode.toLowerCase().includes(q) ||
        `${e.address + 1}`.includes(q),
    )
  }, [entries, query])

  return (
    <>
      <div className="panel-head">
        <Icon name="list" size={14} />
        Parche DMX
        <button className="cbtn small ghost spacer" onClick={onRepatch} title="Reparte direcciones nuevas a las luminarias sin parche">
          <Icon name="rotate" size={12} />
          Repartir
        </button>
      </div>

      <div style={{ padding: '10px 12px 0' }}>
        <input
          className="input"
          placeholder="Buscar luminaria, grupo o dirección…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Buscar en el parche"
        />
        {conflicts > 0 && (
          <div className="warn-box" style={{ marginTop: 8, marginBottom: 0 }}>
            <Icon name="warning" size={14} />
            <span>
              {conflicts} {conflicts === 1 ? 'luminaria comparte' : 'luminarias comparten'} canales con otra. Revisa las
              direcciones.
            </span>
          </div>
        )}
      </div>

      <div className="panel-scroll" style={{ marginTop: 8 }}>
        {filtered.length === 0 && <div className="patch-empty">No hay luminarias que coincidan.</div>}
        {filtered.map((entry) => (
          <button
            key={entry.id}
            className={cls('patch-item', entry.id === selectedId && 'active')}
            onClick={() => onSelect(entry.id)}
            title={`${entry.label} · ${entry.mode} · ${entry.channels} canales`}
          >
            <span className="p-name">
              <i className={cls('dot', entry.known && 'known')} />
              {entry.label}
            </span>
            <span className="p-addr">
              U{entry.universe + 1}.{String(entry.address + 1).padStart(3, '0')}
            </span>
            <span className="p-meta">
              <span>{entry.mode}</span>
              <span>·</span>
              <span>{entry.channels} ch</span>
              {entry.group && (
                <>
                  <span>·</span>
                  <span>{entry.group}</span>
                </>
              )}
              {!entry.known && <span className="warn">· mapa aproximado</span>}
            </span>
          </button>
        ))}
      </div>
    </>
  )
}
