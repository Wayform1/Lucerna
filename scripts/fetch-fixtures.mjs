/**
 * Descarga el catálogo oficial de fixtures de QLC+ y genera un JSON compacto
 * con los datos necesarios para el visualizador.
 *
 * Uso: npm run fixtures
 */
import { XMLParser } from 'fast-xml-parser'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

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

function parseFixture(xml, file) {
  const root = parser.parse(xml)?.FixtureDefinition
  if (!root) return null
  const manufacturer = String(root.Manufacturer ?? '').trim()
  const model = String(root.Model ?? '').trim()
  if (!manufacturer || !model) return null

  const channels = asArray(root.Channel)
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

  const modes = asArray(root.Mode).map((m) => {
    const list = asArray(m.Channel)
    return { name: String(m?.['@_Name'] ?? 'Modo'), channels: list.length }
  })
  if (!modes.length) modes.push({ name: 'Principal', channels: channels.length })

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

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
