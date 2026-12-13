const { app, BrowserWindow, shell, Menu, session, ipcMain } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { ArtNetService, ARTNET_PORT } = require('./artnet.cjs')

const isDev = !!process.env.VITE_DEV_SERVER_URL
const PRELOAD = path.join(__dirname, 'preload.cjs')

/** Ventana de la consola DMX, abierta a demanda. */
let consoleWindow = null

function uniqueDownloadPath(fileName) {
  const dir = app.getPath('downloads')
  const ext = path.extname(fileName)
  const base = path.basename(fileName, ext) || 'lucerna'
  let target = path.join(dir, fileName)
  let i = 1
  while (fs.existsSync(target)) {
    target = path.join(dir, `${base} (${i})${ext}`)
    i += 1
  }
  return target
}

function webPreferences(extra = {}) {
  return {
    preload: PRELOAD,
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    ...extra,
  }
}

function hardenWindow(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    const base = process.env.VITE_DEV_SERVER_URL || 'file:'
    if (!url.startsWith('file:') && !url.startsWith(base)) {
      event.preventDefault()
      shell.openExternal(url)
    }
  })
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 980,
    minHeight: 640,
    show: false,
    backgroundColor: '#0a0c0f',
    autoHideMenuBar: true,
    title: 'Lucerna — Diseño de iluminación escénica',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: webPreferences(),
  })

  win.once('ready-to-show', () => win.show())

  if (isDev) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL)
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  hardenWindow(win)
}

/** Consola DMX: módulo independiente, con su propia página. */
function createConsoleWindow() {
  if (consoleWindow && !consoleWindow.isDestroyed()) {
    consoleWindow.show()
    consoleWindow.focus()
    return consoleWindow
  }

  const win = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#07090b',
    autoHideMenuBar: true,
    title: 'Lucerna Consola — Salida DMX',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: webPreferences({
      // La salida DMX no puede pararse cuando la ventana queda en segundo plano.
      backgroundThrottling: false,
    }),
  })

  win.once('ready-to-show', () => win.show())
  win.on('closed', () => {
    if (consoleWindow !== win) return
    consoleWindow = null
    artnet.dispose()
  })

  if (isDev) {
    win.loadURL(new URL('console.html', process.env.VITE_DEV_SERVER_URL).href)
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'console.html'))
  }

  hardenWindow(win)
  consoleWindow = win
  return win
}

/* ------------------------------------------------------------------ */
/* Salida y entrada Art-Net                                            */
/* ------------------------------------------------------------------ */

const artnet = new ArtNetService(ARTNET_PORT)

function broadcast(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

artnet.on('stats', (stats) => broadcast('dmx:stats', stats))
artnet.on('error', (message) => broadcast('dmx:error', message))
artnet.on('packet', (data) => broadcast('dmx:packet', data))

ipcMain.handle('console:open', () => {
  createConsoleWindow()
  return { ok: true }
})

ipcMain.handle('dmx:start', (_event, config) => {
  try {
    return artnet.start(config ?? {})
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
})

ipcMain.on('dmx:send', (_event, packet) => {
  artnet.send(packet)
})

ipcMain.handle('dmx:stop', () => {
  artnet.stop()
  broadcast('dmx:stats', artnet.stats)
  return { ok: true }
})

ipcMain.handle('dmx:listen', (_event, on) => {
  if (!on) {
    artnet.unlisten()
    broadcast('dmx:stats', artnet.stats)
    return { ok: true }
  }
  try {
    return artnet.listen()
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
})

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  app.setAppUserModelId('com.lucerna.app')

  // Guarda capturas y proyectos directamente en Descargas, con nombre único.
  session.defaultSession.on('will-download', (_event, item) => {
    item.setSavePath(uniqueDownloadPath(item.getFilename()))
  })

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  artnet.dispose()
})
