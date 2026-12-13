/**
 * Servicio Art-Net del proceso principal: envío y escucha UDP.
 *
 * Vive fuera de `main.cjs` para poder probarlo con Node sin arrancar Electron
 * (ver `scripts/artnet-udp-test.mjs`).
 */
const dgram = require('node:dgram')
const { EventEmitter } = require('node:events')

const ARTNET_PORT = 6454

const emptyStats = () => ({
  packets: 0,
  bytes: 0,
  errors: 0,
  lastError: undefined,
  received: 0,
  lastReceiveAt: 0,
  target: '',
})

class ArtNetService extends EventEmitter {
  constructor(port = ARTNET_PORT) {
    super()
    this.port = port
    this.sender = null
    this.listener = null
    this.timer = null
    this._stats = emptyStats()
  }

  get stats() {
    return { ...this._stats, listening: Boolean(this.listener) }
  }

  start(config = {}) {
    this.stop()
    const broadcastMode = Boolean(config.broadcast)
    const target = broadcastMode ? '255.255.255.255' : String(config.target ?? '').trim()
    if (!target) {
      return { ok: false, error: 'Indica la IP del nodo Art-Net o activa la difusión.' }
    }

    this._stats = { ...emptyStats(), target }
    const socket = dgram.createSocket({ type: 'udp4' })
    this.sender = { socket, target }

    socket.on('error', (err) => {
      this._stats.errors += 1
      this._stats.lastError = err.message
      this.emit('error', `UDP: ${err.message}`)
    })

    socket.bind(() => {
      try {
        socket.setBroadcast(broadcastMode)
      } catch {
        /* algunos sistemas no permiten difusión; el envío directo sigue vivo */
      }
      this.emit('ready', { target })
      this.emit('stats', this.stats)
    })

    this.timer = setInterval(() => this.emit('stats', this.stats), 1000)
    this.emit('stats', this.stats)
    return { ok: true }
  }

  send(packet) {
    if (!this.sender || !packet) return false
    const buffer = Buffer.isBuffer(packet) ? packet : Buffer.from(packet)
    this.sender.socket.send(buffer, this.port, this.sender.target, (err) => {
      if (err) {
        this._stats.errors += 1
        this._stats.lastError = err.message
        return
      }
      this._stats.packets += 1
      this._stats.bytes += buffer.length
    })
    return true
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    if (!this.sender) return
    try {
      this.sender.socket.close()
    } catch {
      /* ya cerrado */
    }
    this.sender = null
  }

  listen() {
    if (this.listener) return { ok: true }

    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    socket.on('error', (err) => {
      this._stats.errors += 1
      this._stats.lastError = err.message
      this.emit('error', `Entrada Art-Net: ${err.message}`)
      this.unlisten()
      this.emit('stats', this.stats)
    })
    socket.on('message', (msg) => {
      this._stats.received += 1
      this._stats.lastReceiveAt = Date.now()
      this.emit('packet', new Uint8Array(msg))
    })
    socket.bind(this.port)
    this.listener = socket
    this.emit('stats', this.stats)
    return { ok: true }
  }

  unlisten() {
    if (!this.listener) return
    try {
      this.listener.close()
    } catch {
      /* ya cerrado */
    }
    this.listener = null
  }

  dispose() {
    this.stop()
    this.unlisten()
  }
}

module.exports = { ArtNetService, ARTNET_PORT }
