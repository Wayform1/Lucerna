import { useMemo, useState } from 'react'
import { getCatalog } from '../catalog'
import { estimateLux, totalPower } from '../optics'
import { useStore } from '../store'
import { fmt } from '../utils'
import Icon from './Icon'

export default function FixtureList({ onInspect }: { onInspect: () => void }) {
  const fixtures = useStore((s) => s.fixtures)
  const selectedId = useStore((s) => s.selectedId)
  const select = useStore((s) => s.select)
  const deleteFixture = useStore((s) => s.deleteFixture)
  const duplicateFixture = useStore((s) => s.duplicateFixture)
  const clearFixtures = useStore((s) => s.clearFixtures)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  const groups = useMemo(() => {
    const map = new Map<string, typeof fixtures>()
    for (const f of fixtures) {
      const arr = map.get(f.group) ?? []
      arr.push(f)
      map.set(f.group, arr)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true }))
  }, [fixtures])

  const power = totalPower(fixtures)
  const lux = fixtures.reduce((s, f) => s + estimateLux(f, getCatalog(f.catalogId)), 0)

  const toggleGroup = (g: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(g)) next.delete(g)
      else next.add(g)
      return next
    })
  }

  return (
    <div className="fixture-list-panel">
      <div className="list-head">
        <div>
          <span className="list-title">Luminarias</span>
          <span className="list-sub">
            {fixtures.length} · {fmt(power / 1000, 2)} kW
          </span>
        </div>
        {fixtures.length > 0 && (
          <button
            className="icon-btn ghost danger"
            title="Vaciar lista"
            onClick={() => {
              if (confirm('¿Quitar todas las luminarias del escenario?')) clearFixtures()
            }}
          >
            <Icon name="trash" />
          </button>
        )}
      </div>

      <div className="fixture-scroll">
        {!fixtures.length && (
          <div className="empty-list">
            <Icon name="lamp" size={28} />
            <p>Aún no hay luminarias. Añádelas desde el catálogo QLC+.</p>
          </div>
        )}

        {groups.map(([group, items]) => {
          const isCollapsed = collapsed.has(group)
          return (
            <div key={group} className="fixture-group">
              <button className="group-head" onClick={() => toggleGroup(group)}>
                <Icon name={isCollapsed ? 'chevron' : 'chevronUp'} size={13} />
                <span>{group}</span>
                <em>{items.length}</em>
              </button>
              {!isCollapsed &&
                items.map((f) => {
                  const cat = getCatalog(f.catalogId)
                  return (
                    <div
                      key={f.id}
                      className={`fixture-row ${selectedId === f.id ? 'selected' : ''}`}
                      onClick={() => {
                        select(f.id)
                        onInspect()
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          select(f.id)
                          onInspect()
                        }
                      }}
                    >
                      <span className="fx-dot" style={{ background: f.color, boxShadow: `0 0 8px ${f.color}80` }} />
                      <span className="fx-main">
                        <span className="fx-label">{f.label}</span>
                        <span className="fx-model">
                          {cat ? `${cat.m} ${cat.n}` : 'Fixture desconocido'}
                        </span>
                      </span>
                      <span className="fx-data">
                        <span>{fmt(f.intensity, 0)}%</span>
                        <span>{fmt(f.angle, 0)}°</span>
                      </span>
                      <span className="fx-actions">
                        <button
                          className="icon-btn tiny"
                          title="Duplicar"
                          onClick={(e) => {
                            e.stopPropagation()
                            duplicateFixture(f.id)
                          }}
                        >
                          <Icon name="copy" size={13} />
                        </button>
                        <button
                          className="icon-btn tiny danger"
                          title="Eliminar"
                          onClick={(e) => {
                            e.stopPropagation()
                            deleteFixture(f.id)
                          }}
                        >
                          <Icon name="trash" size={13} />
                        </button>
                      </span>
                    </div>
                  )
                })}
            </div>
          )
        })}
      </div>

      <div className="list-foot">
        <div>
          <strong>{fmt(lux, 0)}</strong>
          <span>lux estimados en escena</span>
        </div>
        <div>
          <strong>{fmt(power / 1000, 2)}</strong>
          <span>kW</span>
        </div>
      </div>
    </div>
  )
}
