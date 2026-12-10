import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(root, 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs')
const targetDirectory = resolve(root, 'public')
const target = resolve(targetDirectory, 'maplibre-gl-worker.js')

mkdirSync(targetDirectory, { recursive: true })
copyFileSync(source, target)

console.log('[maplibre] worker copied to public/maplibre-gl-worker.js')
