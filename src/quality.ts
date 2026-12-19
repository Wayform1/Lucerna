export type Quality = 'ligera' | 'alta'
const KEY = 'lucerna-graficos-v1'

/** ¿Renderizado por software (sin tarjeta gráfica)? */
function softwareRenderer(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    const name = info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
    return /llvmpipe|swiftshader|software|softpipe/i.test(name)
  } catch { return false }
}

/** Linux de escritorio y equipos sin tarjeta gráfica arrancan en modo ligero, salvo que el usuario elija otro. */
export function getQuality(): Quality {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'ligera' || saved === 'alta') return saved
  } catch { /* sin almacenamiento */ }
  const linux = /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)
  return linux || softwareRenderer() ? 'ligera' : 'alta'
}
export const isLight = () => getQuality() === 'ligera'

/** Guarda la elección y recarga: el suavizado de bordes solo se puede cambiar al crear el visor. */
export function setQuality(q: Quality) {
  try { localStorage.setItem(KEY, q) } catch { /* sin almacenamiento */ }
  location.reload()
}
