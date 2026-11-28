import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Lists the built assets so the service worker can cache every screen.
function precacheManifest(): Plugin {
  return {
    name: 'fieldops-precache-manifest',
    apply: 'build',
    generateBundle(_options, bundle) {
      this.emitFile({
        type: 'asset',
        fileName: 'precache.json',
        source: JSON.stringify(
          Object.keys(bundle)
            .filter((file) => file.startsWith('assets/'))
            .map((file) => `/${file}`),
        ),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), precacheManifest()],
})
