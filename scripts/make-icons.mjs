import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

const src = path.resolve('build/icon.svg')
const targets = [
  ['build/icon.png', 1024],
  ['public/icons/icon-192.png', 192],
  ['public/icons/icon-512.png', 512],
  ['public/icons/maskable-512.png', 512],
]

await mkdir('public/icons', { recursive: true })
for (const [out, size] of targets) {
  await sharp(src).resize(size, size).png().toFile(path.resolve(out))
  console.log('·', out, size)
}
