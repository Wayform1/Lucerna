import { useStore } from '../store'
import { fmt, fmtInt } from '../utils'
import { CATALOG_SIZE } from '../catalog'
import Icon from './Icon'

export default function EmptyState({ onAdd }: { onAdd: () => void }) {
  const stage = useStore((s) => s.stage)
  const loadDemo = useStore((s) => s.loadDemo)
  const fixtures = useStore((s) => s.fixtures)

  if (fixtures.length > 0) return null

  return (
    <div className="empty-state">
      <div className="empty-state-inner">
        <span className="empty-eyebrow">
          <span className="pulse-dot" /> Escenario listo
        </span>
        <h1>Enciende tu diseño.</h1>
        <p>
          Añade luminarias del catálogo QLC+ y mira cómo caen los haces sobre un escenario de{' '}
          <strong>
            {fmt(stage.width)} × {fmt(stage.depth)} m
          </strong>{' '}
          con la luz a <strong>{fmt(stage.trim)} m</strong>.
        </p>
        <div className="empty-actions">
          <button className="btn primary" onClick={onAdd}>
            <Icon name="plus" size={16} />
            Añadir luminarias
          </button>
          <button className="btn subtle" onClick={loadDemo}>
            <Icon name="spark" size={16} />
            Ver ejemplo
          </button>
        </div>
        <div className="empty-hint">{fmtInt(CATALOG_SIZE)} fixtures · Windows, Linux y Android</div>
      </div>
    </div>
  )
}
