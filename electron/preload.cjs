const { contextBridge, ipcRenderer } = require('electron')

/** Suscribe un callback de IPC y devuelve la función para cancelarlo. */
function subscribe(channel, callback) {
  const handler = (_event, payload) => callback(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

contextBridge.exposeInMainWorld('lucerna', {
  platform: process.platform,
  openConsole: () => ipcRenderer.invoke('console:open'),
  dmx: {
    start: (config) => ipcRenderer.invoke('dmx:start', config),
    send: (packet) => ipcRenderer.send('dmx:send', packet),
    stop: () => ipcRenderer.invoke('dmx:stop'),
    listen: (on) => ipcRenderer.invoke('dmx:listen', on),
    onPacket: (cb) => subscribe('dmx:packet', cb),
    onStats: (cb) => subscribe('dmx:stats', cb),
    onError: (cb) => subscribe('dmx:error', cb),
  },
})
