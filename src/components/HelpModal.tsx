import { useEffect } from 'react'
import { CATALOG_SIZE } from '../catalog'
import { fmtInt } from '../utils'
import Icon from './Icon'

export default function HelpModal({
  open,
  onClose,
  onNew,
  onDemo,
}: {
  open: boolean
  onClose: () => void
  onNew: () => void
  onDemo: () => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal help-modal" role="dialog" aria-modal="true" aria-label="Ayuda">
        <div className="modal-head">
          <div>
            <h2>Ayuda</h2>
            <p>Diseña la luz antes de colgarla.</p>
          </div>
          <button className="icon-btn ghost" onClick={onClose} aria-label="Cerrar ayuda">
            <Icon name="x" />
          </button>
        </div>

        <div className="modal-body">
          <section>
            <h3>Escenario y altura de iluminación</h3>
            <p>
              Indica el ancho y el fondo del escenario, el alto del espacio y la altura a la que estarán las barras o
              truss. Cada luminaria se coloca a la altura que elijas; puedes apuntarla a un punto del suelo, moverla y
              cambiar su color y ángulo de haz.
            </p>
          </section>

          <section>
            <h3>Haces, niebla y lux</h3>
            <p>
              El 3D dibuja haces volumétricos aproximados y la mancha de luz en el suelo. La niebla (icono de líneas en
              la barra superior) hace los haces más visibles, como en la realidad. Los lux son una estimación orientativa
              basada en lúmenes, ángulo y distancia; no sustituyen a un cálculo fotométrico.
            </p>
          </section>

          <section>
            <h3>Catálogo de fixtures QLC+</h3>
            <p>
              Incluye {fmtInt(CATALOG_SIZE)} definiciones del proyecto QLC+ (licencia Apache 2.0), con fabricante,
              tipo, ángulo, pan/tilt, canales DMX y colores de rueda. También puedes importar tus propios archivos
              <code>.qxf</code> desde el panel «Añadir»: se guardan en este dispositivo.
            </p>
            <p>
              Con el botón de abrir puedes cargar un proyecto de QLC+ (<code>.qxw</code>): Lucerna importa sus
              luminarias y direcciones DMX y las coloca automáticamente sobre el escenario, porque QLC+ no guarda
              posiciones 3D.
            </p>
            <p className="muted">
              QLC+ es una aplicación independiente: <span className="mono">qlcplus.org</span>. Lucerna no está afiliada
              oficialmente.
            </p>
          </section>

          <section>
            <h3>Atajos</h3>
            <div className="shortcut-grid">
              <span><kbd>1</kbd>–<kbd>5</kbd></span><span>Vistas 3D, planta, frente, lado, público</span>
              <span><kbd>L</kbd></span><span>Mostrar u ocultar etiquetas</span>
              <span><kbd>Supr</kbd></span><span>Borrar luminaria seleccionada</span>
              <span><kbd>Ctrl</kbd> + <kbd>D</kbd></span><span>Duplicar luminaria</span>
              <span><kbd>Esc</kbd></span><span>Cerrar paneles y diálogos</span>
            </div>
          </section>

          <section>
            <h3>Proyecto</h3>
            <p>
              El proyecto se guarda automáticamente en este dispositivo. Usa los iconos de guardar y abrir de la barra
              superior para exportar o importar un archivo propio <code>.lmr</code> (incluye tus fixtures propios) o
              para abrir un proyecto de QLC+ <code>.qxw</code>. La cámara descarga una imagen de la vista.
            </p>
            <div className="modal-actions">
              <button
                className="btn subtle"
                onClick={() => {
                  if (confirm('¿Empezar un proyecto nuevo? Se perderá el diseño actual.')) {
                    onNew()
                    onClose()
                  }
                }}
              >
                <Icon name="x" size={15} />
                Nuevo proyecto
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  onDemo()
                  onClose()
                }}
              >
                <Icon name="spark" size={15} />
                Cargar ejemplo
              </button>
            </div>
          </section>

          <div className="about-footer">
            <strong>Lucerna</strong> 0.1 · Visualizador de iluminación escénica · Windows · Linux · Android
          </div>
        </div>
      </div>
    </div>
  )
}
