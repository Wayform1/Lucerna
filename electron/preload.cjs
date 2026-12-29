const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('lucernaUpdate', {
  install: (url) => ipcRenderer.invoke('update:install', url),
  onProgress: (callback) => {
    const handler = (_event, value) => callback(value)
    ipcRenderer.on('update:progress', handler)
    return () => ipcRenderer.removeListener('update:progress', handler)
  },
})

contextBridge.exposeInMainWorld('lucernaDmx', {
  artnet: (ip, universe, data) => ipcRenderer.send('artnet', ip, universe, data),
})
