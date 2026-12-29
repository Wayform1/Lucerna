const { app, ipcMain } = require('electron')
const { execFile, spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const https = require('node:https')

// Solo se descargan archivos publicados por este proyecto.
const RELEASE = 'https://github\\.com/Wayform1/Lucerna/releases/download/v\\d+\\.\\d+\\.\\d+/'
const LINUX = new RegExp(`^${RELEASE}lucerna-\\d+\\.\\d+\\.\\d+\\.tar\\.gz$`)
const WINDOWS = new RegExp(`^${RELEASE}Lucerna\\.(Setup\\.)?\\d+\\.\\d+\\.\\d+\\.exe$`)

// Valores sustituibles solo para pruebas.
const APP_DIR = process.env.LUCERNA_APP_DIR || '/opt/lucerna'
const PKEXEC = process.env.LUCERNA_PKEXEC || 'pkexec'

function download(url, file, onProgress, redirects = 0) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Lucerna' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume()
        const next = new URL(res.headers.location, url).toString()
        if (redirects > 5 || !next.startsWith('https://')) return reject(new Error('Redirección no válida'))
        return resolve(download(next, file, onProgress, redirects + 1))
      }
      if (res.statusCode !== 200) {
        res.resume()
        return reject(new Error(`La descarga falló (HTTP ${res.statusCode})`))
      }
      const total = Number(res.headers['content-length']) || 0
      let done = 0
      const out = fs.createWriteStream(file)
      res.on('data', (chunk) => { done += chunk.length; if (total) onProgress(done / total) })
      res.on('error', reject)
      out.on('error', reject)
      out.on('finish', () => out.close(() => resolve()))
      res.pipe(out)
    }).on('error', reject)
  })
}

const run = (cmd, args) => new Promise((resolve, reject) => execFile(cmd, args, (e) => (e ? reject(e) : resolve())))
const exists = (cmd) => new Promise((resolve) => execFile('sh', ['-c', `command -v ${cmd}`], (e) => resolve(!e)))

/** Descarga la versión nueva y la instala; la app se cierra y se vuelve a abrir sola. */
function setupUpdate() {
  ipcMain.handle('update:install', async (event, url) => {
    const progress = (p) => event.sender.send('update:progress', p)
    try {
      const linux = process.platform === 'linux'
      const windows = process.platform === 'win32'
      const portable = windows && !!process.env.PORTABLE_EXECUTABLE_FILE
      // La versión portable se actualiza con el portable, no con el instalador.
      if (typeof url !== 'string') return { ok: false, error: 'Descarga no válida.' }
      if (portable) url = url.replace('Lucerna.Setup.', 'Lucerna.')
      if (!((linux && LINUX.test(url)) || (windows && WINDOWS.test(url)))) return { ok: false, error: 'Descarga no permitida en este sistema.' }

      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lucerna-update-'))
      const name = path.basename(url)

      if (windows) {
        const file = path.join(portable ? app.getPath('downloads') : dir, name)
        await download(url, file, progress)
        if (portable) return { ok: true, manual: `Descargado en: ${file}\nCierra Lucerna y abre ese archivo.` }
        spawn(file, [], { detached: true, stdio: 'ignore' }).unref()
        setTimeout(() => app.quit(), 600)
        return { ok: true, installing: true }
      }

      const file = path.join(dir, name)
      await download(url, file, progress)
      await run('tar', ['-xzf', file, '-C', dir])
      const folder = fs.readdirSync(dir).find((n) => n.startsWith('lucerna-') && fs.statSync(path.join(dir, n)).isDirectory())
      const script = folder && path.join(dir, folder, 'instalar.sh')
      if (!script || !fs.existsSync(script)) throw new Error('El paquete descargado no incluye instalar.sh')

      const installedHere = process.execPath.startsWith(`${APP_DIR}/`)
      if (!installedHere || !(await exists(PKEXEC))) {
        return { ok: true, manual: `Descargado y descomprimido. Ejecuta en una terminal:\nbash ${script}` }
      }
      // Un guion aparte espera a que Lucerna se cierre, instala (pide la contraseña) y la vuelve a abrir.
      const apply = path.join(dir, 'aplicar.sh')
      fs.writeFileSync(apply, '#!/bin/sh\nsleep 1\n"$1" bash "$2" || true\nexec "$3"\n', { mode: 0o755 })
      spawn('sh', [apply, PKEXEC, script, process.env.LUCERNA_RELAUNCH || process.execPath], { detached: true, stdio: 'ignore' }).unref()
      setTimeout(() => app.quit(), 600)
      return { ok: true, installing: true }
    } catch (e) {
      return { ok: false, error: e.message }
    }
  })
}

module.exports = { setupUpdate }
