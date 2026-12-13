/**
 * Descarga el catálogo oficial de fixtures de QLC+ y genera un JSON compacto
 * con los datos necesarios para el visualizador.
 *
 * Uso: npm run fixtures
 */
import { XMLParser } from 'fast-xml-parser'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = 'mcallegari/qlcplus'
const REF = 'master'
const OUT = path.resolve('src/data/fixtures.json')
const CONCURRENCY = 24

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: true,
  isArray: (name) => ['Channel', 'Capability', 'Mode', 'Group'].includes(name),
})

const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v])
const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const deg = (v) => {
  const n = num(v)
  return n > 0 ? Math.round(n * 10) / 10 : 0
}
const hex = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null)

/**
 * Rol DMX de un canal, en un solo carácter. Se guarda por posición dentro de
 * cada modo para poder leer y escribir DMX sin ambigüedad.
 *
 * d dimmer · D dimmer fino · r/g/b/w/a/u color · c/m/y CMY
 * p/P pan · t/T tilt · z zoom · f foco · s estrobo
 * G gobo · h rueda de color · S velocidad · o otro/sin usar
 */
const wordsOf = (value) =>
  String(value ?? '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

export function roleOf(name, preset, groups = []) {
  const words = new Set(wordsOf(name))
  const has = (...list) => list.some((word) => words.has(word))
  const p = String(preset ?? '')
  const g = groups

  // Velocidad y mantenimiento mandan sobre el resto: «Pan speed» no es pan.
  if (has('speed', 'velocidad', 'tiempo') || g.includes('Speed')) return 'S'
  if (has('macro', 'reset', 'program', 'maintenance', 'mode') || g.includes('Maintenance')) return 'o'

  // Canales finos (16 bits) antes que sus canales gruesos.
  if (has('fine')) {
    if (p.startsWith('PositionPan') || has('pan')) return 'P'
    if (p.startsWith('PositionTilt') || has('tilt')) return 'T'
    if (p.startsWith('Intensity') || has('dimmer', 'intensity', 'brillo')) return 'D'
  }

  if (p === 'IntensityRed' || has('red')) return 'r'
  if (p === 'IntensityGreen' || has('green')) return 'g'
  if (p === 'IntensityBlue' || has('blue')) return 'b'
  if (p === 'IntensityWhite' || has('white')) return 'w'
  if (p === 'IntensityAmber' || has('amber')) return 'a'
  if (p === 'IntensityUV' || has('uv', 'ultraviolet')) return 'u'
  if (p === 'IntensityCyan' || has('cyan')) return 'c'
  if (p === 'IntensityMagenta' || has('magenta')) return 'm'
  if (p === 'IntensityYellow' || has('yellow')) return 'y'

  if (p.startsWith('Intensity') && !p.includes('Fine')) return 'd'
  if (g.includes('Intensity') && has('dimmer', 'master', 'intensity', 'brillo', 'gross')) return 'd'

  if (p.startsWith('PositionPan') || g.includes('PositionPan') || has('pan')) return 'p'
  if (p.startsWith('PositionTilt') || g.includes('PositionTilt') || has('tilt')) return 't'

  if (p.startsWith('BeamZoom') || has('zoom')) return 'z'
  if (p.startsWith('BeamFocus') || g.includes('Focus') || has('focus')) return 'f'

  if (p.startsWith('Shutter') || g.includes('Shutter') || has('strobe', 'shutter')) return 's'

  // Un gobo giratorio o con índice no elige gobo: es un efecto aparte.
  if ((p.startsWith('Gobo') || g.includes('Gobo') || has('gobo')) && has('rotation', 'rotate', 'spin', 'index', 'shake', 'scroll')) {
    return 'o'
  }
  if (p.startsWith('Gobo') || g.includes('Gobo') || has('gobo')) return 'G'

  if (p.startsWith('Color') || g.includes('Colour') || has('color', 'colour')) return 'h'
  return 'o'
}

const TYPE_KIND = [
  [/moving head/i, 'moving'],
  [/scanner/i, 'scanner'],
  [/led bar.*beam/i, 'bar'],
  [/led bar.*pixel/i, 'bar'],
  [/color changer/i, 'par'],
  [/dimmer/i, 'par'],
  [/strobe/i, 'strobe'],
  [/laser/i, 'laser'],
  [/hazer|smoke|fan/i, 'atmosphere'],
  [/effect|flower/i, 'effect'],
  [/wash/i, 'wash'],
  [/spot/i, 'moving'],
]
const kindOf = (type) => TYPE_KIND.find(([re]) => re.test(type || ''))?.[1] ?? 'other'

const DEFAULT_BEAM = {
  moving: 16,
  scanner: 12,
  wash: 30,
  par: 25,
  bar: 20,
  strobe: 40,
  effect: 20,
  laser: 3,
  atmosphere: 180,
  other: 20,
}

export function parseFixture(xml, file) {
  const root = parser.parse(xml)?.FixtureDefinition
  if (!root) return null
  const manufacturer = String(root.Manufacturer ?? '').trim()
  const model = String(root.Model ?? '').trim()
  if (!manufacturer || !model) return null

  const channels = asArray(root.Channel)
  /** Datos de cada canal por nombre, para resolver los modos. */
  const channelInfo = new Map()
  for (const ch of channels) {
    const name = String(ch?.['@_Name'] ?? '').trim()
    if (!name) continue
    channelInfo.set(name, {
      preset: String(ch?.['@_Preset'] ?? ''),
      groups: asArray(ch?.Group).map((g) => String(g?.['#text'] ?? g ?? '')),
    })
  }
  const prefs = new Set()
  const colors = new Set()
  const gobos = new Set()
  let dimmer = false
  let strobe = false
  let pan = false
  let tilt = false
  let zoom = false

  for (const ch of channels) {
    const name = String(ch?.['@_Name'] ?? '')
    const preset = String(ch?.['@_Preset'] ?? '')
    if (preset) prefs.add(preset)
    const groups = asArray(ch?.Group).map((g) => String(g?.['#text'] ?? g ?? ''))
    if (groups.includes('Intensity') || /dimmer|intensity|master/i.test(name)) dimmer = true
    if (groups.includes('Shutter') || /strobe|shutter/i.test(name)) strobe = true
    if (groups.includes('Colour') || /colou?r/i.test(name)) {
      for (const cap of asArray(ch.Capability)) {
        const p = String(cap?.['@_Preset'] ?? '')
        if (p === 'ColorMacro' || p === 'ColorDoubleMacro') {
          const c = hex(cap?.['@_Res1'])
          if (c) colors.add(c)
        }
      }
    }
    if (groups.includes('Gobo')) {
      for (const cap of asArray(ch.Capability)) {
        const label = String(cap?.['#text'] ?? '').trim()
        const res = String(cap?.['@_Res'] ?? '')
        if (res && label && !/open/i.test(label)) gobos.add(label)
        else if (label && /gobo|breakup|dots/i.test(label)) gobos.add(label)
      }
    }
    if (groups.includes('PositionPan') || preset.startsWith('PositionPan')) pan = true
    if (groups.includes('PositionTilt') || preset.startsWith('PositionTilt')) tilt = true
    if (groups.includes('Focus') || groups.includes('Zoom') || /zoom/i.test(name)) zoom = true
  }
  if (prefs.has('PositionPan')) pan = true
  if (prefs.has('PositionTilt')) tilt = true

  for (const p of prefs) {
    if (/^Intensity(Red|Green|Blue|White|Amber|UV|Cyan|Magenta|Yellow)/.test(p)) dimmer = true
    if (/PositionPan/.test(p)) pan = true
    if (/PositionTilt/.test(p)) tilt = true
  }

  const physical = root.Physical ?? {}
  const bulb = physical.Bulb ?? {}
  const lens = physical.Lens ?? {}
  const focus = physical.Focus ?? {}
  const dims = physical.Dimensions ?? {}
  const technical = physical.Technical ?? {}
  const type = String(root.Type ?? 'Other').trim()
  const kind = kindOf(type)
  const lumens = num(bulb?.['@_Lumens'])

  let lensMin = deg(lens?.['@_DegreesMin'])
  let lensMax = deg(lens?.['@_DegreesMax'])
  if (!lensMin && lensMax) lensMin = lensMax
  if (!lensMax && lensMin) lensMax = lensMin
  if (!lensMin && !lensMax) {
    lensMin = lensMax = DEFAULT_BEAM[kind] ?? 20
  }

  const rolesOf = (list, resolve) =>
    list
      .map((ch) => {
        // En los modos, cada entrada referencia un canal por su nombre.
        if (ch && typeof ch === 'object' && ch['@_Name']) {
          const name = String(ch['@_Name'])
          const groups = asArray(ch.Group).map((g) => String(g?.['#text'] ?? g ?? ''))
          return roleOf(name, ch['@_Preset'], groups)
        }
        const name = String(ch?.['#text'] ?? ch ?? '').trim()
        const meta = resolve.get(name)
        return roleOf(name, meta?.preset ?? '', meta?.groups ?? [])
      })
      .join('')

  const modes = asArray(root.Mode).map((m) => {
    const list = asArray(m.Channel)
    return {
      name: String(m?.['@_Name'] ?? 'Modo'),
      channels: list.length,
      roles: rolesOf(list, channelInfo),
    }
  })
  if (!modes.length) {
    modes.push({
      name: 'Principal',
      channels: channels.length,
      roles: channels
        .map((ch) => {
          const groups = asArray(ch?.Group).map((g) => String(g?.['#text'] ?? g ?? ''))
          return roleOf(ch?.['@_Name'], ch?.['@_Preset'], groups)
        })
        .join(''),
    })
  }

  const wheel = [...colors].slice(0, 24)
  const rgb =
    prefs.has('IntensityRed') || prefs.has('IntensityGreen') || prefs.has('IntensityBlue') || channels.some((c) => /^(red|green|blue)/i.test(String(c?.['@_Name'] ?? '')))
  const cmy = prefs.has('IntensityCyan') || prefs.has('IntensityMagenta') || prefs.has('IntensityYellow')

  return {
    id: `${manufacturer}::${model}`,
    m: manufacturer,
    n: model,
    t: type,
    k: kind,
    bmin: lensMin,
    bmax: lensMax,
    lm: lumens,
    pmin: deg(focus?.['@_PanMax']),
    tmax: deg(focus?.['@_TiltMax']),
    w: num(dims?.['@_Weight']),
    dw: num(dims?.['@_Width']),
    dh: num(dims?.['@_Height']),
    dd: num(dims?.['@_Depth']),
    pw: num(technical?.['@_PowerConsumption']),
    dmx: channels.length,
    modes,
    f: {
      rgb,
      cmy,
      wheel: wheel.length > 0,
      gobo: gobos.size > 0,
      pan,
      tilt,
      zoom,
      strobe,
      dimmer,
    },
    col: wheel,
    gobos: [...gobos].slice(0, 10),
    src: file,
  }
}

async function fetchText(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'lucerna-fixture-catalog' } })
      if (res.ok) return await res.text()
      if (res.status === 404) return null
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 400 * (i + 1)))
  }
  return null
}

async function main() {
  console.log('· Obteniendo árbol del repositorio QLC+…')
  const treeRes = await fetch(`https://api.github.com/repos/${REPO}/git/trees/${REF}?recursive=1`, {
    headers: { 'User-Agent': 'lucerna-fixture-catalog' },
  })
  if (!treeRes.ok) throw new Error(`GitHub API ${treeRes.status}`)
  const tree = await treeRes.json()
  const files = tree.tree
    .filter((e) => e.path.startsWith('resources/fixtures/') && e.path.endsWith('.qxf'))
    .map((e) => e.path.slice('resources/fixtures/'.length))
  console.log(`· ${files.length} fixtures encontrados`)

  const fixtures = []
  let done = 0
  const queue = [...files]
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) {
      const file = queue.shift()
      if (!file) break
      const xml = await fetchText(
        `https://raw.githubusercontent.com/${REPO}/${REF}/resources/fixtures/${file.split('/').map(encodeURIComponent).join('/')}`,
      )
      done++
      if (done % 200 === 0) console.log(`  ${done}/${files.length}`)
      if (!xml) {
        console.warn('  ! sin datos:', file)
        continue
      }
      try {
        const fx = parseFixture(xml, file)
        if (fx) fixtures.push(fx)
      } catch (err) {
        console.warn('  ! error parseando', file, err.message)
      }
    }
  })
  await Promise.all(workers)

  fixtures.sort((a, b) => (a.m + a.n).localeCompare(b.m + b.n, 'es'))
  const types = {}
  for (const f of fixtures) types[f.t] = (types[f.t] ?? 0) + 1
  console.log('· Tipos:', types)
  console.log(`· ${fixtures.length} fixtures válidos`)

  await mkdir(path.dirname(OUT), { recursive: true })
  await writeFile(OUT, JSON.stringify({ generated: new Date().toISOString(), source: `${REPO}@${REF}`, fixtures }))
  console.log('· Escrito', OUT)
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
