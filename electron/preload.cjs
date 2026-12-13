const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('lucernaDmx', {
  artnet: (ip, universe, data) => ipcRenderer.send('artnet', ip, universe, data),
})
