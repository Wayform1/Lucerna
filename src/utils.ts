export const cls = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')

export function fmt(n: number, decimals = 1): string {
  if (!Number.isFinite(n)) return '—'
  const r = Number(n.toFixed(decimals))
  return String(r).replace('.', ',')
}

export function fmtInt(n: number): string {
  return new Intl.NumberFormat('es-ES').format(Math.round(n))
}

export function download(filename: string, data: string | Blob) {
  const blob = typeof data === 'string' ? new Blob([data]) : data
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export async function downloadDataUrl(filename: string, dataUrl: string) {
  const native = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  if (native?.isNativePlatform?.()) {
    try {
      const blob = await (await fetch(dataUrl)).blob()
      const file = new File([blob], filename, { type: 'image/png' })
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean; share?: (d: ShareData) => Promise<void> }
      if (nav.canShare?.({ files: [file] }) && nav.share) {
        await nav.share({ files: [file], title: 'Lucerna' })
        return
      }
    } catch {
      /* continúa con descarga */
    }
  }
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v))
}

export function uidShort() {
  return Math.random().toString(36).slice(2, 8)
}
