import type { ReactNode } from 'react'
import { cls } from '../utils'
import Icon from './Icon'
import CatalogPanel from './CatalogPanel'
import FixtureList from './FixtureList'
import StagePanel from './StagePanel'

export type SideTab = 'stage' | 'catalog' | 'list'

interface Props {
  tab: SideTab
  setTab: (t: SideTab) => void
  mobileOpen: boolean
  onClose: () => void
  onInspect: () => void
  notify: (message: string, kind?: 'ok' | 'error') => void
}

const TABS: { value: SideTab; label: string; icon: string }[] = [
  { value: 'stage', label: 'Escena', icon: 'sliders' },
  { value: 'catalog', label: 'Añadir', icon: 'plus' },
  { value: 'list', label: 'Lista', icon: 'list' },
]

export default function Sidebar({ tab, setTab, mobileOpen, onClose, onInspect, notify }: Props) {
  let content: ReactNode
  if (tab === 'stage') content = <StagePanel />
  else if (tab === 'catalog') content = <CatalogPanel notify={notify} />
  else content = <FixtureList onInspect={onInspect} />

  return (
    <aside className={cls('left-panel', mobileOpen && 'mobile-open')} aria-label="Diseño del escenario">
      <div className="sidebar-tabs">
        {TABS.map((t) => (
          <button
            key={t.value}
            className={cls('sidebar-tab', tab === t.value && 'active')}
            onClick={() => setTab(t.value)}
            aria-selected={tab === t.value}
            role="tab"
          >
            <Icon name={t.icon} size={15} />
            <span>{t.label}</span>
          </button>
        ))}
        <button className="icon-btn sheet-close" onClick={onClose} aria-label="Cerrar panel">
          <Icon name="x" />
        </button>
      </div>
      <div className={cls('sidebar-body', tab === 'catalog' && 'no-pad')}>{content}</div>
    </aside>
  )
}
