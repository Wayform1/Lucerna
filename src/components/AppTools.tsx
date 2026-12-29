import { useState } from 'react'
import { getQuality, setQuality } from '../quality'

const LATEST = 'https://api.github.com/repos/Wayform1/Lucerna/releases/latest'

interface Release { tag_name: string; html_url: string; assets: { name: string; browser_download_url: string }[] }
type Result =
  | { kind: 'ok' | 'error'; text: string }
  | { kind: 'new'; version: string; page: string; asset?: { name: string; url: string } }

const parse = (v: string) => v.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0)
const isNewer = (a: string, b: string) => {
  const [x, y] = [parse(a), parse(b)]
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}

/** Elige el archivo de la release que corresponde a este sistema. */
function pickAsset(r: Release) {
  const ua = navigator.userAgent
  const want = /Android/.test(ua) ? /\.apk$/ : /Windows/.test(ua) ? /Setup.*\.exe$/i : /Linux/.test(ua) ? /\.tar\.gz$/ : null
  const a = want && r.assets.find((x) => want.test(x.name))
  return a ? { name: a.name, url: a.browser_download_url } : undefined
}

/** Botones de la esquina del escenario: calidad gráfica y búsqueda de actualizaciones. */
export default function AppTools() {
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [install, setInstall] = useState<{ progress: number; error?: string; manual?: string; installing?: boolean } | null>(null)
  const quality = getQuality()

  const check = async () => {
    setBusy(true)
    try {
      const res = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' } })
      if (!res.ok) throw new Error(String(res.status))
      const release: Release = await res.json()
      setResult(isNewer(release.tag_name, __APP_VERSION__)
        ? { kind: 'new', version: release.tag_name.replace(/^v/, ''), page: release.html_url, asset: pickAsset(release) }
        : { kind: 'ok', text: `Tienes la última versión (${__APP_VERSION__}).` })
    } catch {
      setResult({ kind: 'error', text: 'No se pudo consultar. Comprueba la conexión a internet.' })
    } finally {
      setBusy(false)
    }
  }

  const bridge = (window as unknown as { lucernaUpdate?: { install(url: string): Promise<{ ok: boolean; error?: string; manual?: string; installing?: boolean }>; onProgress(cb: (p: number) => void): () => void } }).lucernaUpdate
  const installNow = async (url: string) => {
    setInstall({ progress: 0 })
    const stop = bridge!.onProgress((progress) => setInstall((s) => (s && !s.installing ? { ...s, progress } : s)))
    const r = await bridge!.install(url)
    stop()
    setInstall(r.ok ? { progress: 1, manual: r.manual, installing: r.installing } : { progress: 0, error: r.error })
  }

  const linux = /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)
  return (
    <div style={{ position: 'absolute', right: 10, bottom: 10, zIndex: 5, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
      {result && (
        <div role="status" style={{ maxWidth: 280, padding: 10, display: 'grid', gap: 6, fontSize: 12, background: '#151a22ee', border: '1px solid #3a3f49', borderRadius: 8 }}>
          {result.kind === 'new' ? (
            <>
              <b>Hay una versión nueva: {result.version}</b>
              <span>Tienes la {__APP_VERSION__}.</span>
              {result.asset && bridge && !install && <button className="btn subtle" onClick={() => installNow(result.asset!.url)}>Actualizar e instalar</button>}
              {install && (
                <div role="status" style={{ display: 'grid', gap: 4 }}>
                  {install.error ? <span style={{ color: '#ff8a80' }}>{install.error}</span>
                    : install.installing ? <span>Instalando… Lucerna se cerrará y se abrirá sola. Si te pide la contraseña, es para instalar.</span>
                    : install.manual ? <span style={{ whiteSpace: 'pre-wrap' }}>{install.manual}</span>
                    : <span>Descargando… {Math.round(install.progress * 100)} %</span>}
                  {install.error && <button className="btn subtle" onClick={() => installNow(result.asset!.url)}>Reintentar</button>}
                </div>
              )}
              {result.asset && !bridge && <button className="btn subtle" onClick={() => window.open(result.asset!.url, '_blank')}>Descargar {result.asset.name}</button>}
              <button className="btn subtle" onClick={() => window.open(result.page, '_blank')}>Ver novedades</button>
              {linux && !bridge && <small>Al terminar, descomprime y ejecuta <code>./instalar.sh</code> para actualizar.</small>}
            </>
          ) : <span>{result.text}</span>}
          <button className="btn subtle" onClick={() => setResult(null)}>Cerrar</button>
        </div>
      )}
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="btn subtle" style={{ width: 'auto' }} title="Los gráficos ligeros dibujan menos detalle para ir más fluido. Se aplica al recargar." onClick={() => setQuality(quality === 'ligera' ? 'alta' : 'ligera')}>
          Gráficos: {quality === 'ligera' ? 'ligeros' : 'altos'}
        </button>
        <button className="btn subtle" style={{ width: 'auto' }} disabled={busy} onClick={check}>{busy ? 'Buscando…' : 'Actualizar'}</button>
      </div>
    </div>
  )
}
