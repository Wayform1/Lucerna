/**
 * Añade los mapas de canal (`roles`) a los modos del catálogo ya generado.
 *
 * Los roles se obtienen de los mismos `.qxf` de QLC+ que usa `npm run fixtures`,
 * así que el catálogo no cambia: solo se enriquece con el orden real de los
 * canales de cada modo. Es lo que permite leer y escribir DMX sin ambigüedad.
 *
 * Uso:
 *   npm run fixtures:maps            (catálogo completo)
 *   node scripts/patch-channel-maps.mjs --limit 25
 *   node scripts/patch-channel-maps.mjs --only "Acme::Dotline180"
 */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseFixture } from './fetch-fixtures.mjs'

const REPO = 'mcallegari/qlcplus'
const REF = 'master'
const FILE = path.resolve('src/data/fixtures.json')
const CONCURRENCY = 20

const args = process.argv.slice(2)
const limitArg = args.indexOf('--limit')
const onlyArg = args.indexOf('--only')
const LIMIT = limitArg >= 0 ? Number(args[limitArg + 1]) || 0 : 0
const ONLY = onlyArg >= 0 ? String(args[onlyArg + 1] ?? '') : ''
const FORCE = args.includes('--force')

const asUrl = (src) => `https://raw.githubusercontent.com/${REPO}/${REF}/resources/fixtures/${src.split('/').map(encodeURIComponent).join('/')}`

async function fetchText(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'lucerna-fixture-catalog' } })
      if (res.ok) return await res.text()
      if (res.status === 404) return null
    } catch {
      /* reintento */
    }
    await new Promise((r) => setTimeout(r, 350 * (i + 1)))
  }
  return null
}

const hasRoles = (fx) =>
  Array.isArray(fx.modes) && fx.modes.length > 0 && fx.modes.every((m) => typeof m.roles === 'string' && m.roles.length === m.channels)

async function main() {
  const data = JSON.parse(await readFile(FILE, 'utf8'))
  if (!Array.isArray(data.fixtures)) throw new Error('El catálogo no tiene una lista de fixtures.')

  let targets = data.fixtures.filter((fx) => typeof fx.src === 'string' && fx.src.includes('/'))
  if (ONLY) targets = targets.filter((fx) => fx.id === ONLY || fx.id.includes(ONLY))
  if (LIMIT) targets = targets.slice(0, LIMIT)

  console.log(`· ${targets.length} fixtures por revisar de ${data.fixtures.length}`)

  let done = 0
  let patched = 0
  let failed = 0
  const queue = [...targets]

  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) {
      const fx = queue.shift()
      if (!fx) break
      if (!FORCE && hasRoles(fx)) {
        done++
        continue
      }
      const xml = await fetchText(asUrl(fx.src))
      done++
      if (!xml) {
        failed++
        console.warn('  ! sin datos:', fx.src)
        continue
      }
      try {
        const parsed = parseFixture(xml, fx.src)
        if (parsed?.modes?.length) {
          fx.modes = parsed.modes
          patched++
        }
      } catch (err) {
        failed++
        console.warn('  ! error parseando', fx.src, err.message)
      }
      if (done % 200 === 0) console.log(`  ${done}/${targets.length}`)
    }
  })
  await Promise.all(workers)

  if (!ONLY && !LIMIT) {
    data.channelMapsAt = new Date().toISOString()
    data.channelMapsSource = `${REPO}@${REF}`
  }

  const missing = data.fixtures.filter((fx) => !hasRoles(fx)).length
  const roles = new Set()
  for (const fx of data.fixtures) for (const m of fx.modes ?? []) for (const r of m.roles ?? '') roles.add(r)

  console.log(`· ${patched} mapas añadidos · ${failed} fallos · ${missing} fixtures sin mapa`)
  console.log('· roles presentes:', [...roles].sort().join(' '))

  await writeFile(FILE, JSON.stringify(data))
  console.log('· Escrito', FILE)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
