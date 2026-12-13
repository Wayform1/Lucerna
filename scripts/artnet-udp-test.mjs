/**
 * Prueba UDP real del servicio Art-Net:
 *   npm run dmx:udp-test
 *
 * Arranca el mismo servicio que usa Electron, envía un ArtDMX por localhost y
 * comprueba que el paquete llega intacto. También prueba la escucha en 6454.
 */
import { build } from 'esbuild'
import dgram from 'node:dgram'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const contents = `
import dgram from 'node:dgram'
import { createRequire } from 'node:module'
import { buildArtDmx, parseArtDmx } from './src/console/dmx/artnet'

const require = createRequire(${JSON.stringify(path.join(root, 'package.json'))})
const { ArtNetService } = require('./electron/artnet.cjs')

const fail = (msg) => {
  throw new Error(msg)
}
const eq = (a, b, msg) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) fail(msg + ' · esperado ' + JSON.stringify(b) + ', recibido ' + JSON.stringify(a))
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const waitFor = async (fn, ms, msg) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (fn()) return
    await sleep(20)
  }
  fail(msg)
}
const freePort = () =>
  new Promise((resolve, reject) => {
    const s = dgram.createSocket('udp4')
    s.once('error', reject)
    s.bind(0, '127.0.0.1', () => {
      const port = s.address().port
      s.close(() => resolve(port))
    })
  })

const receiver = dgram.createSocket('udp4')
const received = []
receiver.on('message', (msg) => received.push(new Uint8Array(msg)))
await new Promise((resolve) => receiver.bind(0, '127.0.0.1', resolve))
const receiverPort = receiver.address().port

const svc = new ArtNetService(receiverPort)
const errors = []
svc.on('error', (m) => errors.push(m))

svc.start({ target: '127.0.0.1', broadcast: false })
await sleep(120)
const data = new Uint8Array(512)
data[0] = 255
data[1] = 64
data[511] = 7
const packet = buildArtDmx(5, data, 9)
svc.send(packet)
await waitFor(() => received.length > 0, 1500, 'no llegó ningún paquete UDP')
const got = parseArtDmx(received[0])
eq(got?.universe, 5, 'universo en el cable')
eq([got.data[0], got.data[1], got.data[511]], [255, 64, 7], 'canales en el cable')
eq(svc.stats.packets, 1, 'contador de paquetes')
svc.dispose()
receiver.close()

// --- Escucha (QLC+ → Lucerna) ----------------------------------------
const listenPort = await freePort()
const svc2 = new ArtNetService(listenPort)
const incoming = []
svc2.on('packet', (p) => incoming.push(p))
svc2.listen()
await sleep(120)

const client = dgram.createSocket('udp4')
const fromQlc = buildArtDmx(2, Uint8Array.from([1, 2, 3]), 1)
client.send(Buffer.from(fromQlc), listenPort, '127.0.0.1', () => {})
await waitFor(() => incoming.length > 0, 1500, 'la escucha Art-Net no recibió nada')
const parsed = parseArtDmx(incoming[0])
eq(parsed?.universe, 2, 'universo entrante')
eq([parsed.data[0], parsed.data[1], parsed.data[2]], [1, 2, 3], 'canales entrantes')
eq(svc2.stats.received, 1, 'contador de recepción')
svc2.dispose()
client.close()

if (errors.length) fail('errores del servicio: ' + errors.join(' | '))
console.log('✓ Envío y escucha Art-Net por UDP correctos')
`

try {
  const result = await build({
    stdin: {
      contents,
      resolveDir: root,
      sourcefile: 'artnet-udp-test.ts',
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node20',
  })
  const code = result.outputFiles[0].text
  await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
  process.exit(0)
} catch (err) {
  console.error('✗', err instanceof Error ? err.message : err)
  process.exit(1)
}
