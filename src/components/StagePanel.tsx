import { getCatalog } from '../catalog'
import { estimateLux, totalPower } from '../optics'
import { useStore } from '../store'
import { cls, fmt } from '../utils'
import Icon from './Icon'
import { NumberField, RangeField, SectionTitle } from './Fields'

const PRESETS = [
  { name: 'Sala', width: 12, depth: 8, height: 8, trim: 6 },
  { name: 'Club', width: 10, depth: 6, height: 7, trim: 4.5 },
  { name: 'Teatro', width: 16, depth: 10, height: 10, trim: 7.5 },
  { name: 'Festival', width: 20, depth: 14, height: 12, trim: 8 },
]

const TRIM_PRESETS = [2.5, 4, 6, 8]

export default function StagePanel() {
  const stage = useStore((s) => s.stage)
  const setStage = useStore((s) => s.setStage)
  const fixtures = useStore((s) => s.fixtures)
  const applyTrimToAll = useStore((s) => s.applyTrimToAll)
  const loadDemo = useStore((s) => s.loadDemo)
  const newProject = useStore((s) => s.newProject)

  const power = totalPower(fixtures)
  const active = fixtures.filter((f) => f.intensity > 0.5).length
  const centerLux = fixtures.reduce((sum, f) => sum + estimateLux(f, getCatalog(f.catalogId)), 0)
  const trimOptions = TRIM_PRESETS.filter((v) => v <= stage.height)

  return (
    <div className="panel-scroll">
      <SectionTitle icon="ruler">Escenario</SectionTitle>

      <label className="text-field">
        <span>Nombre</span>
        <input value={stage.name} onChange={(e) => setStage({ name: e.target.value })} placeholder="Mi escenario" />
      </label>

      <div className="stage-size-head">
        <strong>
          {fmt(stage.width)} × {fmt(stage.depth)} m
        </strong>
        <span>truss a {fmt(stage.trim)} m</span>
      </div>

      <div className="grid-2">
        <NumberField
          label="Ancho"
          value={stage.width}
          min={2}
          max={80}
          step={0.5}
          suffix="m"
          onChange={(v) => setStage({ width: v })}
        />
        <NumberField
          label="Fondo"
          value={stage.depth}
          min={2}
          max={80}
          step={0.5}
          suffix="m"
          onChange={(v) => setStage({ depth: v })}
        />
        <NumberField
          label="Alto del espacio"
          value={stage.height}
          min={2}
          max={30}
          step={0.5}
          suffix="m"
          onChange={(v) => setStage({ height: v })}
        />
        <div className="stage-size-note">
          <span>Área</span>
          <strong>{fmt(stage.width * stage.depth, 0)} m²</strong>
        </div>
      </div>

      <div className="preset-row">
        {PRESETS.map((p) => {
          const activePreset =
            p.width === stage.width && p.depth === stage.depth && p.height === stage.height && p.trim === stage.trim
          return (
            <button
              key={p.name}
              className={cls('chip', activePreset && 'active')}
              onClick={() => setStage({ width: p.width, depth: p.depth, height: p.height, trim: p.trim })}
              title={`${p.width} × ${p.depth} m · alto ${p.height} m · truss ${p.trim} m`}
            >
              {p.name}
            </button>
          )
        })}
      </div>

      <SectionTitle icon="beam" right={<span className="section-meta">{fmt(stage.trim)} m</span>}>
        Altura del truss
      </SectionTitle>

      <div className="truss-card">
        <RangeField
          label="Altura de las barras"
          value={stage.trim}
          min={0.5}
          max={stage.height}
          step={0.1}
          unit="m"
          onChange={(v) => setStage({ trim: v })}
          hint={`Las luminarias pueden colgar entre 0,5 y ${fmt(stage.height)} m.`}
        />

        <div className="preset-row">
          {trimOptions.map((v) => (
            <button
              key={v}
              className={cls('chip', Math.abs(stage.trim - v) < 0.05 && 'active')}
              onClick={() => setStage({ trim: v })}
            >
              {fmt(v)} m
            </button>
          ))}
          <button
            className={cls('chip', Math.abs(stage.trim - stage.height * 0.75) < 0.05 && 'active')}
            onClick={() => setStage({ trim: Math.round(stage.height * 0.75 * 10) / 10 })}
            title="75% del alto del espacio"
          >
            75%
          </button>
        </div>

        <button
          className="btn subtle full"
          onClick={applyTrimToAll}
          disabled={!fixtures.length}
          title="Mueve todas las luminarias a la altura del truss"
        >
          <Icon name="beam" size={15} />
          {fixtures.length
            ? `Mover ${fixtures.length} ${fixtures.length === 1 ? 'luminaria' : 'luminarias'} al truss`
            : 'Añade luminarias para moverlas al truss'}
        </button>
        <p className="field-hint">
          Cambiar la altura del truss no mueve las luminarias que ya has colocado. Usa el botón para alinearlas todas.
        </p>
      </div>

      <SectionTitle icon="layers">Resumen</SectionTitle>
      <div className="stage-stats">
        <div>
          <strong>{fixtures.length}</strong>
          <span>luminarias</span>
        </div>
        <div>
          <strong>{active}</strong>
          <span>encendidas</span>
        </div>
        <div>
          <strong>{fmt(power / 1000, 2)}</strong>
          <span>kW</span>
        </div>
        <div>
          <strong>{centerLux > 0 ? fmt(centerLux, 0) : '—'}</strong>
          <span>lux estimados</span>
        </div>
      </div>

      <div className="info-card">
        <Icon name="info" size={15} />
        <p>
          Arrastra para orbitar, rueda o pellizco para acercar. Toca una luminaria en el 3D para editarla. Los haces son
          una aproximación visual: la niebla y el ángulo del haz afectan a cómo se ven.
        </p>
      </div>

      <div className="project-actions">
        <button className="btn subtle full" onClick={loadDemo}>
          <Icon name="spark" size={15} />
          Cargar escenario de ejemplo
        </button>
        <button
          className="btn ghost full danger-text"
          onClick={() => {
            if (confirm('¿Empezar un proyecto nuevo? Se perderá el diseño actual.')) newProject()
          }}
        >
          <Icon name="x" size={15} />
          Nuevo proyecto
        </button>
      </div>

      <div className="catalog-credit">
        Catálogo de fixtures basado en <strong>QLC+</strong> · licencia Apache 2.0
      </div>
    </div>
  )
}
