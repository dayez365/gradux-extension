import sharp from 'sharp'
import { mkdirSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const src = resolve(__dirname, '../public/brand/gradux-mark.png')
const outDir = resolve(__dirname, 'public/icons')
mkdirSync(outDir, { recursive: true })

const sizes = [16, 48, 128]
// Radius is ~22% of size — enough to be clearly rounded without being a circle
const radius = (size) => Math.round(size * 0.22)

for (const size of sizes) {
  const r = radius(size)
  const mask = Buffer.from(
    `<svg><rect x="0" y="0" width="${size}" height="${size}" rx="${r}" ry="${r}"/></svg>`
  )
  await sharp(src)
    .resize(size, size, { fit: 'cover' })
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toFile(resolve(outDir, `icon${size}.png`))
  console.log(`icon${size}.png ✓`)
}
