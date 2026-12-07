import sharp from 'sharp'
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const res = path.join(root, 'android/app/src/main/res')
const svg = await readFile(path.join(root, 'build/icon.svg'), 'utf8')
const BG = '#0a0c0f'

const densities = [
  ['mdpi', 1],
  ['hdpi', 1.5],
  ['xhdpi', 2],
  ['xxhdpi', 3],
  ['xxxhdpi', 4],
]

async function ensure(dir) {
  const { mkdir } = await import('node:fs/promises')
  await mkdir(dir, { recursive: true })
}

async function renderIcon(size) {
  return sharp(Buffer.from(svg)).resize(size, size).png().toBuffer()
}

async function renderRound(size) {
  const icon = await renderIcon(size)
  const mask = Buffer.from(
    `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`,
  )
  return sharp(icon).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
}

const foregroundSvg = svg.replace(/<rect width="1024" height="1024"[^>]*\/>/, '')

async function renderForeground(size) {
  return sharp(Buffer.from(foregroundSvg))
    .resize(size, size)
    .png()
    .toBuffer()
}

async function splash(width, height) {
  const min = Math.min(width, height)
  const iconSize = Math.round(min * 0.26)
  const icon = await renderIcon(iconSize)
  const fontSize = Math.round(min * 0.1)
  const text = Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <text x="${width / 2}" y="${height / 2 + iconSize * 0.5 + fontSize * 1.7}"
        text-anchor="middle" font-family="Segoe UI, Arial, sans-serif"
        font-size="${fontSize}" letter-spacing="${fontSize * 0.14}" fill="#e8eef5">LUCERNA</text>
    </svg>`,
  )
  return sharp({
    create: { width, height, channels: 4, background: BG },
  })
    .composite([
      { input: icon, left: Math.round((width - iconSize) / 2), top: Math.round(height / 2 - iconSize / 2 - min * 0.04) },
      { input: text, left: 0, top: 0 },
    ])
    .png()
    .toBuffer()
}

for (const [d, scale] of densities) {
  const dir = path.join(res, `mipmap-${d}`)
  await ensure(dir)
  await writeFile(path.join(dir, 'ic_launcher.png'), await renderIcon(Math.round(48 * scale)))
  await writeFile(path.join(dir, 'ic_launcher_round.png'), await renderRound(Math.round(48 * scale)))
  await writeFile(path.join(dir, 'ic_launcher_foreground.png'), await renderForeground(Math.round(108 * scale)))
}

await ensure(path.join(res, 'drawable'))
await writeFile(path.join(res, 'drawable/splash.png'), await splash(480, 320))

for (const [d, scale] of densities) {
  const land = path.join(res, `drawable-land-${d}`)
  const port = path.join(res, `drawable-port-${d}`)
  await ensure(land)
  await ensure(port)
  await writeFile(path.join(land, 'splash.png'), await splash(Math.round(480 * scale), Math.round(320 * scale)))
  await writeFile(path.join(port, 'splash.png'), await splash(Math.round(320 * scale), Math.round(480 * scale)))
}

const bgFile = path.join(res, 'values/ic_launcher_background.xml')
if (existsSync(bgFile)) {
  await writeFile(
    bgFile,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BG}</color>\n</resources>\n`,
  )
}

const stringsFile = path.join(res, 'values/strings.xml')
await writeFile(
  stringsFile,
  `<?xml version='1.0' encoding='utf-8'?>\n<resources>\n    <string name="app_name">Lucerna</string>\n    <string name="title_activity_main">Lucerna</string>\n    <string name="package_name">com.lucerna.app</string>\n    <string name="custom_url_scheme">com.lucerna.app</string>\n</resources>\n`,
)

console.log('Iconos y splash de Android generados.')
