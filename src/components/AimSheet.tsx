import { useState } from 'react'
import { aimOf } from '../optics'
import { useStore } from '../store'
import type { Fixture, StageSettings } from '../types'

const num = (v: number) => v.toFixed(2).replace('.', ',')

/** Datos para orientar un foco real: giro respecto al fondo e inclinación desde la vertical. */
function row(f: Fixture, stage: StageSettings) {
  const aim = aimOf(f)
  const turn = Math.round((Math.atan2(aim.dx, -aim.dz) * 180) / Math.PI)
  const side = (v: number) => (Math.abs(v) < 0.005 ? 'centro' : `${num(Math.abs(v))} ${v > 0 ? 'D' : 'I'}`)
  return [
    f.label,
    side(f.x),
    num(stage.depth / 2 - f.z),
    num(f.y),
    Math.abs(aim.dx) + Math.abs(aim.dz) < 0.001 || turn === 0 ? '0°' : `${Math.abs(turn)}° ${turn > 0 ? 'D' : 'I'}`,
    `${Math.round(aim.tilt)}°`,
    aim.dy < -0.001 ? `${side(f.x + (aim.dx / -aim.dy) * f.y)} / ${num(stage.depth / 2 - f.z - (aim.dz / -aim.dy) * f.y)}` : '—',
  ]
}

const HEAD = ['Luminaria', 'Desde el centro (m)', 'Desde el borde frontal (m)', 'Altura (m)', 'Giro', 'Inclinación', 'Apunta en el suelo (centro / frente)']

export default function AimSheet() {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState('')
  const fixtures = useStore((s) => s.fixtures)
  const stage = useStore((s) => s.stage)
  const rows = open ? fixtures.map((f) => row(f, stage)) : []

  const copy = () =>
    navigator.clipboard
      .writeText([HEAD, ...rows].map((r) => r.join('\t')).join('\n'))
      .then(() => setCopied('Copiado: pégalo en una hoja de cálculo.'), () => setCopied('No se ha podido copiar.'))

  return (
    <>
      <button className="btn subtle" style={{ position: 'absolute', top: 10, right: 10, zIndex: 5, width: 'auto' }} onClick={() => { setCopied(''); setOpen(true) }}>
        Hoja de ajuste
      </button>
      {open && (
        <div className="aim-sheet" role="dialog" aria-label="Hoja de ajuste" style={{ position: 'fixed', inset: 0, zIndex: 120, overflow: 'auto', padding: 20, background: '#fff', color: '#111' }}>
          <style>{`.aim-sheet td,.aim-sheet th{border:1px solid #888;padding:6px 8px;text-align:left;font-size:13px}
          @media print{body *{visibility:hidden}.aim-sheet,.aim-sheet *{visibility:visible}.aim-sheet{position:absolute!important}.aim-sheet button{display:none}}`}</style>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <button onClick={() => setOpen(false)}>Cerrar</button>
            <button onClick={copy}>Copiar tabla</button>
            {location.protocol === 'file:' && <button onClick={() => print()}>Imprimir</button>}
            <span role="status">{copied}</span>
          </div>
          <h2 style={{ margin: '0 0 4px' }}>Hoja de ajuste: {stage.name}</h2>
          <p style={{ margin: '0 0 12px', fontSize: 13 }}>
            Escenario {stage.width} × {stage.depth} m. I y D, vistos desde el público. Giro 0° = hacia el fondo. Inclinación 0° = hacia abajo; 90° = horizontal.
          </p>
          <table style={{ borderCollapse: 'collapse' }}>
            <thead><tr>{HEAD.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={fixtures[i].id}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </>
  )
}
