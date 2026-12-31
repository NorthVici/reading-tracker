import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The version shown in Settings: the time of this build in the UK, e.g.
// "2026-12-31 15:04". Set here so it changes with every release by itself.
const BUILD_ID = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/London' }).slice(0, 16)

// Puts the version into the service worker's cache name. A phone only notices a
// release when sw.js itself has changed; it then drops the old cache and reloads.
function stampServiceWorker() {
  let outDir
  return {
    name: 'stamp-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const file = resolve(outDir, 'sw.js')
      const source = readFileSync(file, 'utf8')
      const stamped = source.replace("shell-__BUILD_ID__'", `shell-${BUILD_ID.replace(/[ :]/g, '-')}'`)
      if (stamped === source) throw new Error('sw.js has no __BUILD_ID__ to stamp')
      writeFileSync(file, stamped)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), stampServiceWorker()],
  // Hosted from a sub-folder (GitHub Pages project site), so every asset URL is
  // relative. The built site is a flat folder, app/dist.
  base: './',
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(BUILD_ID) },
  build: { outDir: 'dist', emptyOutDir: true, assetsDir: '' },
})
