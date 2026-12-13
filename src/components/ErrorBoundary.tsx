import { Component, type ReactNode } from 'react'
import { download } from '../utils'

const KEYS = ['lucerna-project-v1', 'lucerna-custom-fixtures-v1', 'luces-project-v1', 'luces-custom-fixtures-v1']

function backup() {
  const data = Object.fromEntries(KEYS.map((k) => [k, localStorage.getItem(k)]))
  download('lucerna-copia-de-seguridad.json', JSON.stringify(data, null, 2))
}

function reset() {
  if (!confirm('¿Borrar el proyecto y los fixtures propios guardados en este dispositivo?')) return
  KEYS.forEach((k) => localStorage.removeItem(k))
  location.reload()
}

/** Evita la pantalla en blanco y ofrece una salida si algo falla al dibujar la app. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" style={{ display: 'grid', placeContent: 'center', gap: 12, height: '100%', padding: 24, textAlign: 'center' }}>
        <h2>Algo ha fallado en Lucerna</h2>
        <button className="btn" onClick={() => location.reload()}>Volver a cargar</button>
        <button className="btn subtle" onClick={backup}>Descargar copia de mis datos</button>
        <button className="btn subtle" onClick={reset}>Restablecer datos guardados</button>
      </div>
    )
  }
}
