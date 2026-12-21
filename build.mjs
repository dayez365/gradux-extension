import { build } from 'esbuild'
import { copyFileSync, mkdirSync, writeFileSync, readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const firefox = process.argv.includes('--firefox')
const outdir = resolve(__dirname, firefox ? 'dist-firefox' : 'dist')

mkdirSync(outdir, { recursive: true })
mkdirSync(resolve(outdir, 'icons'), { recursive: true })
mkdirSync(resolve(outdir, 'fonts'), { recursive: true })

// Manifest — Firefox uses background.scripts (persistent page), Chrome uses service_worker
if (firefox) {
  const base = JSON.parse(readFileSync(resolve(__dirname, 'manifest.json'), 'utf8'))
  base.background = { scripts: ['sw.js'] }
  writeFileSync(resolve(outdir, 'manifest.json'), JSON.stringify(base, null, 2))
} else {
  copyFileSync(resolve(__dirname, 'manifest.json'), resolve(outdir, 'manifest.json'))
}

for (const size of ['16', '48', '128']) {
  try { copyFileSync(resolve(__dirname, `public/icons/icon${size}.png`), resolve(outdir, `icons/icon${size}.png`)) } catch {}
}
for (const f of ['geist.woff2', 'geist-mono.woff2']) {
  try { copyFileSync(resolve(__dirname, `public/fonts/${f}`), resolve(outdir, `fonts/${f}`)) } catch {}
}

writeFileSync(resolve(outdir, 'popup.html'), `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Gradux</title>
  <style>* { box-sizing: border-box; margin: 0; padding: 0; }</style>
</head>
<body>
  <div id="root"></div>
  <script src="popup.js"></script>
</body>
</html>`)

const shared = {
  bundle: true,
  minify: false,
  sourcemap: false,
  target: ['chrome120', 'firefox128'],
}

await Promise.all([
  build({
    ...shared,
    entryPoints: [resolve(__dirname, 'src/popup/main.tsx')],
    outfile: resolve(outdir, 'popup.js'),
    format: 'iife',
    globalName: 'GraduxPopup',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
  }),
  build({
    ...shared,
    entryPoints: [resolve(__dirname, 'src/background/sw.ts')],
    outfile: resolve(outdir, 'sw.js'),
    // Firefox background.scripts needs IIFE; Chrome service_worker uses ESM
    format: firefox ? 'iife' : 'esm',
  }),
])

console.log(`Built extension to ${firefox ? 'dist-firefox' : 'dist'}/`)
