const dgram = require('node:dgram')

/** Paquete ArtDMX (OpCode 0x5000) con los 512 canales de un universo. */
function artnetPacket(universe, data, sequence) {
  const p = Buffer.alloc(18 + 512)
  p.write('Art-Net\0', 0, 'latin1')
  p.writeUInt16LE(0x5000, 8)
  p.writeUInt16BE(14, 10)
  p[12] = sequence
  p.writeUInt16LE(universe & 0x7fff, 14)
  p.writeUInt16BE(512, 16)
  Buffer.from(data).copy(p, 18, 0, 512)
  return p
}

function setupDmx() {
  const { ipcMain, session, dialog } = require('electron')

  // Art-Net: el navegador no puede enviar UDP, lo hace el proceso principal.
  const socket = dgram.createSocket('udp4')
  socket.on('error', (e) => console.error('Art-Net:', e.message))
  socket.bind(() => socket.setBroadcast(true))
  let sequence = 0
  ipcMain.on('artnet', (_e, ip, universe, data) => {
    if (typeof ip !== 'string' || !/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return
    sequence = (sequence % 255) + 1
    socket.send(artnetPacket(universe, data, sequence), 6454, ip, (e) => e && console.error('Art-Net:', e.message))
  })

  // DMX USB: permite Web Serial y deja elegir el puerto.
  const ses = session.defaultSession
  // Serial para el DMX USB, micrófono para seguir la música y MIDI para los controladores (Electron pide `midiSysex` aunque no se usen esos mensajes).
  const allowed = (permission) => ['serial', 'media', 'midi', 'midiSysex'].includes(permission)
  ses.setPermissionCheckHandler((_wc, permission) => allowed(permission))
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed(permission)))
  ses.setDevicePermissionHandler((details) => details.deviceType === 'serial')
  ses.on('select-serial-port', (event, ports, _wc, callback) => {
    event.preventDefault()
    if (!ports.length) return callback('')
    const names = ports.map((p) => `${p.portName} ${p.displayName ?? ''}`)
    const i = dialog.showMessageBoxSync({ message: 'Elige la interfaz DMX', buttons: [...names, 'Cancelar'], cancelId: names.length })
    callback(ports[i]?.portId ?? '')
  })
}

module.exports = { artnetPacket, setupDmx }
