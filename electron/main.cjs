const { app, BrowserWindow, shell, Menu, session } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { setupDmx } = require('./dmx.cjs')
const { setupUpdate } = require('./update.cjs')

const isDev = !!process.env.VITE_DEV_SERVER_URL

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
    icon: path.join(__dirname, 'icon.png'), // dentro del paquete: electron/**/*
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
      backgroundThrottling: false, // la salida DMX sigue al minimizar
    },
  })

  win.once('ready-to-show', () => win.show())

  if (isDev) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL)
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file:') && !url.startsWith(process.env.VITE_DEV_SERVER_URL || '\u0000')) {
      event.preventDefault()
      shell.openExternal(url)
    }
  })
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  app.setAppUserModelId('com.lucerna.app')

  // Guarda capturas y proyectos directamente en Descargas, con nombre único.
  session.defaultSession.on('will-download', (_event, item) => {
    item.setSavePath(uniqueDownloadPath(item.getFilename()))
  })

  setupDmx()
  setupUpdate()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
