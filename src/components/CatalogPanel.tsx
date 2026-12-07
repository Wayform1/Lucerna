import { useMemo, useRef, useState } from 'react'
import { countCatalog, getManufacturers, searchCatalog, CATALOG_SIZE } from '../catalog'
import { getCustomFixtures, parseQxf, upsertCustomFixture } from '../customFixtures'
import { useStore } from '../store'
import type { CatalogFixture, FixtureKind } from '../types'
import { KIND_LABEL } from '../types'
import { fmtInt, fmt } from '../utils'
import AddFixtureForm from './AddFixtureForm'
import Icon from './Icon'
import { SectionTitle } from './Fields'

type Notify = (message: string, kind?: 'ok' | 'error') => void

const POPULAR = [
  'Robe',
  'Martin',
  'Chauvet',
  'Chauvet Professional',
  'Clay Paky',
  'ETC',
  'Vari-Lite',
  'ADJ',
  'Elation',
  'Showtec',
  'Cameo',
  'Eurolite',
  'Ayrton',
  'SGM',
  'Blizzard',
  'Stairville',
]

const KIND_ICON: Record<string, string> = {
  moving: 'beam',
  wash: 'sun',
  scanner: 'spark',
  par: 'lamp',
  bar: 'layers',
  strobe: 'spark',
  laser: 'spark',
  effect: 'spark',
  atmosphere: 'haze',
  other: 'lamp',
}

export default function CatalogPanel({ notify }: { notify: Notify }) {
  const [query, setQuery] = useState('')
  const [manufacturer, setManufacturer] = useState('')
  const [kind, setKind] = useState<FixtureKind | ''>('')
  const [pending, setPending] = useState<CatalogFixture | null>(null)
  const catalogVersion = useStore((s) => s.catalogVersion)
  const refreshCatalog = useStore((s) => s.refreshCatalog)
  const fileRef = useRef<HTMLInputElement>(null)

  const manufacturers = useMemo(() => getManufacturers(), [catalogVersion])
  const customCount = getCustomFixtures().length

  const results = useMemo(() => {
    const list = searchCatalog({ query, manufacturer, kind, limit: 80 })
    if (!query.trim() && !manufacturer && !kind) {
      return [...list].sort((a, b) => {
        const ia = POPULAR.indexOf(a.m)
        const ib = POPULAR.indexOf(b.m)
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.m.localeCompare(b.m, 'es') || a.n.localeCompare(b.n, 'es')
      })
    }
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, manufacturer, kind, catalogVersion])

  const total = useMemo(
    () => countCatalog({ query, manufacturer, kind }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, manufacturer, kind, catalogVersion],
  )

  const importFile = async (file: File) => {
    if (!/\.qxf$/i.test(file.name)) {
      notify('Selecciona un archivo .qxf de QLC+', 'error')
      return
    }
    try {
      const text = await file.text()
      const fx = parseQxf(text)
      if (!fx) {
        notify('No se pudo interpretar el archivo .qxf', 'error')
        return
      }
      upsertCustomFixture(fx)
      refreshCatalog()
      notify(`Fixture importado: ${fx.m} ${fx.n}`)
      setPending(fx)
    } catch {
      notify('Error al importar el fixture', 'error')
    }
  }

  if (pending) {
    return (
      <div className="panel-scroll">
        <AddFixtureForm cat={pending} onClose={() => setPending(null)} notify={notify} />
      </div>
    )
  }

  return (
    <div className="catalog-panel">
      <div className="catalog-controls">
        <div className="search-box">
          <Icon name="search" size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Fabricante o modelo…"
            aria-label="Buscar fixtures"
          />
          {query && (
            <button className="icon-btn tiny" onClick={() => setQuery('')} aria-label="Limpiar búsqueda">
              <Icon name="x" size={14} />
            </button>
          )}
        </div>

        <div className="filter-row">
          <select value={kind} onChange={(e) => setKind(e.target.value as FixtureKind | '')} aria-label="Tipo de luminaria">
            <option value="">Todos los tipos</option>
            {Object.entries(KIND_LABEL)
              .filter(([k]) => k !== 'wash')
              .map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
          </select>
          <select value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} aria-label="Fabricante">
            <option value="">Todos los fabricantes</option>
            {manufacturers.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="catalog-count">
          <span>
            {fmtInt(total)} fixtures
            {total > results.length ? ` · mostrando ${results.length}` : ''}
          </span>
          {(query || manufacturer || kind) && (
            <button
              className="link-btn"
              onClick={() => {
                setQuery('')
                setManufacturer('')
                setKind('')
              }}
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      <div className="catalog-list">
        {results.map((f) => (
          <button key={f.id} className="cat-row" onClick={() => setPending(f)} title={`Añadir ${f.m} ${f.n}`}>
            <span className="cat-kind">
              <Icon name={KIND_ICON[f.k] ?? 'lamp'} size={16} />
            </span>
            <span className="cat-main">
              <strong>{f.n}</strong>
              <em>
                {f.m}
                {f.id.startsWith('custom:') && <span className="own-badge">propio</span>}
              </em>
            </span>
            <span className="cat-meta">
              <span>{fmt(f.bmax, 0)}°</span>
              {f.lm > 0 && <span>{fmt(f.lm / 1000, 1)}k lm</span>}
              <span>{f.dmx} ch</span>
            </span>
            <span className="cat-add">
              <Icon name="plus" size={15} />
            </span>
          </button>
        ))}
        {!results.length && (
          <div className="empty-list">
            <Icon name="search" size={26} />
            <p>Sin resultados. Prueba con otro nombre o importa el fixture .qxf.</p>
          </div>
        )}
      </div>

      <div className="catalog-footer">
        <input
          ref={fileRef}
          type="file"
          accept=".qxf,application/xml,text/xml"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) importFile(file)
            e.target.value = ''
          }}
        />
        <button className="btn subtle full" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" size={15} />
          Importar fixture .qxf
        </button>
        <div className="catalog-credit">
          QLC+ · {fmtInt(CATALOG_SIZE)} fixtures
          {customCount > 0 ? ` + ${customCount} propios` : ''}
        </div>
      </div>
    </div>
  )
}
