import { useState } from 'react'
import { SIZES, useElements, type ElementKind } from '../elements'

export default function ElementsPanel() {
  const [open, setOpen] = useState(false)
  const { items, selected, add, update, remove, select } = useElements()
  const item = items.find((e) => e.id === selected)
  const button = { width: 'auto' }

  return (
    <div style={{ position: 'absolute', top: 10, left: 10, zIndex: 5, width: open ? 230 : 'auto', maxHeight: 'calc(100% - 20px)', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6, padding: open ? 8 : 0, background: open ? '#151a22ee' : 'none', borderRadius: 8 }}>
      <button className="btn subtle" aria-expanded={open} onClick={() => setOpen(!open)}>Elementos</button>
      {open && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {(Object.keys(SIZES) as ElementKind[]).map((k) => (
              <button key={k} className="btn subtle" style={button} onClick={() => add(k)}>+ {SIZES[k].label}</button>
            ))}
          </div>
          {items.map((e) => {
            const s = SIZES[e.kind]
            return (
              <button key={e.id} className="btn subtle" aria-pressed={e.id === selected} onClick={() => select(e.id)} style={{ justifyContent: 'space-between', outline: e.id === selected ? '2px solid #ffb54a' : undefined }}>
                <span>{e.name}</span>
                <small>{s.w} × {e.kind === 'panel' ? '' : `${s.d} × `}{s.h} m</small>
              </button>
            )
          })}
          {item && (
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 6, alignItems: 'center', fontSize: 12 }}>
              {(['x', 'z'] as const).map((axis) => (
                <label key={axis} style={{ display: 'contents' }}>
                  {axis.toUpperCase()} (m)
                  <input type="number" className="btn subtle" style={{ minWidth: 0, width: '100%' }} step={0.1} value={item[axis]} onChange={(ev) => update(item.id, { [axis]: Number(ev.target.value) || 0 })} />
                </label>
              ))}
              <span>Giro {item.rot}°</span>
              <div style={{ display: 'flex', gap: 4 }}>
                <button className="btn subtle" onClick={() => update(item.id, { rot: (item.rot + 345) % 360 })}>↺ 15°</button>
                <button className="btn subtle" onClick={() => update(item.id, { rot: (item.rot + 15) % 360 })}>↻ 15°</button>
              </div>
              <input type="range" aria-label="Giro" min={0} max={355} step={5} value={item.rot} onChange={(ev) => update(item.id, { rot: Number(ev.target.value) })} style={{ gridColumn: '1 / -1', width: '100%', minWidth: 0 }} />
              <button className="btn subtle" style={{ gridColumn: '1 / -1' }} onClick={() => remove(item.id)}>Quitar {item.name}</button>
            </div>
          )}
          <small>Arrastra un elemento para moverlo, o la bola ámbar para girarlo.</small>
        </>
      )}
    </div>
  )
}
