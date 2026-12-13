/**
 * Prueba rápida del motor DMX sin abrir Electron:
 *   npm run dmx:selftest
 *
 * Compila los módulos TypeScript con esbuild, los ejecuta en Node y comprueba
 * los mapas de canal, el parche, la mezcla HTP y el paquete Art-Net.
 */
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const contents = `
import { buildArtDmx, parseArtDmx } from './src/console/dmx/artnet'
import { resolveMode, encodeFixture } from './src/console/dmx/roles'
import { buildUniverses, resolvePatch } from './src/console/dmx/patch'
import { getCatalog } from './src/catalog'

const fail = (msg) => {
  throw new Error(msg)
}
const eq = (actual, expected, msg) => {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a !== e) fail(msg + ' · esperado ' + e + ', recibido ' + a)
}

const fixture = (patch) => ({
  id: 'f1',
  catalogId: patch.catalogId,
  label: 'L1',
  group: 'Barra 1',
  x: 0, y: 6, z: 0,
  aimMode: 'target',
  targetX: 0, targetZ: 0,
  pan: 0, tilt: 0,
  angle: 20,
  color: '#ff0000',
  intensity: 100,
  gobo: 0,
  ...patch,
})

// --- Art-Net ---------------------------------------------------------
const packet = buildArtDmx(1, Uint8Array.from([10, 20, 30]))
eq(Array.from(packet.slice(0, 10)), [0x41,0x72,0x74,0x2d,0x4e,0x65,0x74,0x00,0x00,0x50], 'cabecera Art-Net')
eq([packet[10], packet[11]], [0, 14], 'versión de protocolo')
eq([packet[14], packet[15]], [1, 0], 'puerto Art-Net')
eq([packet[16], packet[17]], [2, 0], 'longitud 512')
eq(packet.length, 18 + 512, 'tamaño del paquete')
const parsed = parseArtDmx(packet)
eq(parsed.universe, 1, 'universo leído')
eq([parsed.data[0], parsed.data[1], parsed.data[2]], [10, 20, 30], 'datos leídos')
eq(parseArtDmx(buildArtDmx(300, new Uint8Array(512))).universe, 300, 'universo de 15 bits')

// --- Mapas de canal --------------------------------------------------
const cat = getCatalog('Stairville::LED PAR56')
if (!cat) fail('falta el fixture de prueba en el catálogo')
const par = fixture({ catalogId: cat.id, dmxMode: 'Mode 1', dmxChannels: 5 })
const mode = resolveMode(par, cat)
eq(mode.roles, 'orgbS', 'roles del modo 1')
eq(mode.known, true, 'mapa conocido')

const full = encodeFixture({ ...par, color: '#ff0000' }, cat, mode.roles, { master: 1 })
eq(Array.from(full.slice(0, 5)), [0, 255, 0, 0, 0], 'rojo al 100%')
const half = encodeFixture({ ...par, color: '#ff0000', intensity: 50 }, cat, mode.roles, { master: 1 })
eq(Array.from(half.slice(0, 5)), [0, 128, 0, 0, 0], 'sin dimmer, el color se escala')
const dimmed = encodeFixture({ ...par, catalogId: 'BoomToneDJ::LED PAR 7X10W 5in1', dmxMode: '9 Channel', dmxChannels: 9, color: '#ff0000', intensity: 50 }, getCatalog('BoomToneDJ::LED PAR 7X10W 5in1'), 'drgbwasoS', { master: 1 })
eq([dimmed[0], dimmed[1], dimmed[2], dimmed[3]], [128, 255, 0, 0], 'con dimmer, el color va a plena escala')
const black = encodeFixture({ ...par, intensity: 100 }, cat, mode.roles, { master: 0 })
eq(black[1], 0, 'grand master a 0')

// --- Pan/tilt de 16 bits --------------------------------------------
const mhCat = getCatalog('Acme::Dotline180')
if (!mhCat) fail('falta el moving de prueba')
const mh = fixture({ catalogId: mhCat.id, dmxMode: '14 Channel', dmxChannels: 14, aimMode: 'manual', pan: 180, tilt: 90 })
const mhMode = resolveMode(mh, mhCat)
eq(mhMode.roles.slice(0, 2), 'tT', 'tilt grueso y fino')
const mhValues = encodeFixture(mh, mhCat, mhMode.roles)
eq([mhValues[0], mhValues[1]], [128, 0], 'tilt al 50% en 16 bits')

// --- Parche ----------------------------------------------------------
const patched = [
  fixture({ id: 'a', catalogId: cat.id, dmxMode: 'Mode 1', dmxChannels: 5, dmxUniverse: 0, dmxAddress: 0 }),
  fixture({ id: 'b', catalogId: cat.id, dmxMode: 'Mode 1', dmxChannels: 5 }),
  fixture({ id: 'c', catalogId: cat.id, dmxMode: 'Mode 1', dmxChannels: 5 }),
]
const patch = resolvePatch(patched)
eq(patch.entries.map((e) => e.address), [0, 5, 10], 'asignación automática de direcciones')
eq(patch.autoAssigned, 2, 'contador de auto-parche')
eq(patch.conflicts, 0, 'sin conflictos en un parche limpio')

const bad = resolvePatch([
  fixture({ id: 'x', catalogId: cat.id, dmxMode: 'Mode 1', dmxChannels: 5, dmxAddress: 0 }),
  fixture({ id: 'y', catalogId: cat.id, dmxMode: 'Mode 1', dmxChannels: 5, dmxAddress: 3 }),
  fixture({ id: 'z', catalogId: cat.id, dmxMode: 'Mode 1', dmxChannels: 5, dmxAddress: 100 }),
])
eq(bad.conflicts, 1, 'detecta un solape real')
eq(bad.entries.map((e) => e.address), [0, 3, 100], 'conserva direcciones explícitas')

const many = Array.from({ length: 110 }, (_, i) =>
  fixture({ id: 'm' + i, catalogId: cat.id, dmxMode: 'Mode 1', dmxChannels: 5 }),
)
const overflow = resolvePatch(many)
eq(overflow.entries.filter((e) => e.universe === 0).length, 102, '512 canales por universo')
eq(overflow.entries.filter((e) => e.universe === 1).length, 8, 'el resto pasa al universo siguiente')
eq(overflow.entries.find((e) => e.universe === 1)?.address, 0, 'empieza en 0 en el universo nuevo')

// --- Universos y HTP -------------------------------------------------
const universes = buildUniverses(patch.entries, { master: 1, blackout: false, test: false, phase: 0 })
eq([...universes.keys()], [0], 'un solo universo')
const u0 = universes.get(0)
eq([u0[0], u0[5], u0[10]], [0, 0, 0], 'canal auxiliar a 0')
eq([u0[1], u0[6], u0[11]], [255, 255, 255], 'rojo en cada dirección')

const overlap = buildUniverses([
  { ...patch.entries[0], address: 0 },
  { ...patch.entries[1], address: 0 },
], { master: 0.5, blackout: false, test: false, phase: 0 })
eq(overlap.get(0)[1], 128, 'HTP conserva el valor máximo')

const dark = buildUniverses(patch.entries, { master: 1, blackout: true, test: false, phase: 0 })
eq(dark.get(0).every((v) => v === 0), true, 'blackout deja todo a 0')

console.log('✓ Art-Net, mapas de canal, parche y HTP correctos')
`

try {
  const result = await build({
    stdin: {
      contents,
      resolveDir: root,
      sourcefile: 'dmx-selftest.ts',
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
} catch (err) {
  console.error('✗', err instanceof Error ? err.message : err)
  process.exit(1)
}
