import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

/** No GitHub Actions, o repositório é detetado sozinho. Fora dele, vale o campo "repository" do package.json. */
function repo(): string {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY
  const { repository } = JSON.parse(readFileSync('package.json', 'utf8')) as { repository?: string | { url?: string } }
  const url = typeof repository === 'string' ? repository : repository?.url ?? ''
  return /github(?:\.com[/:]|:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(url)?.[1] ?? ''
}

export default defineConfig({
  main: { define: { __REPO__: JSON.stringify(repo()) } },
  preload: {
    build: { rollupOptions: { output: { format: 'cjs', entryFileNames: 'index.cjs' } } }
  },
  renderer: { plugins: [react()] }
})
