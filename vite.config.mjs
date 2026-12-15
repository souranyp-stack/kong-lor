import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'

// Only these files from the source kit belong in the greybox. Keep stable URLs
// in dev and production without copying the full public directory into dist.
const assets = new Map([
  ['models/boat/longtail_boat.glb', 'public/models/boat/longtail_boat.glb'],
  ...['draco_decoder.wasm', 'draco_wasm_wrapper.js', 'draco_decoder.js'].map((name) => [
    'draco/' + name,
    'node_modules/three/examples/jsm/libs/draco/gltf/' + name,
  ]),
])
export default defineConfig({
  publicDir: false,
  base: './',
  plugins: [
    {
      name: 'ride-assets',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const name = req.url.split('?')[0].slice(1)
          const file = assets.get(name)
          if (!file) return next()
          const type = name.endsWith('.js')
            ? 'text/javascript'
            : name.endsWith('.wasm')
              ? 'application/wasm'
              : 'model/gltf-binary'
          res.setHeader('Content-Type', type)
          res.end(readFileSync(new URL(file, import.meta.url)))
        })
      },
      generateBundle() {
        for (const [fileName, file] of assets) {
          this.emitFile({
            type: 'asset',
            fileName,
            source: readFileSync(new URL(file, import.meta.url)),
          })
        }
      },
    },
  ],
})
