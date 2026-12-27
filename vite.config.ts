import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'

/** Emits sw.js: precaches every built and public file so the game runs offline once it has loaded online. */
const offline = {
  name: 'offline',
  apply: 'build' as const,
  generateBundle(_: unknown, bundle: Record<string, unknown>) {
    const pub = (dir: string): string[] =>
      readdirSync(`public/${dir}`, { withFileTypes: true }).flatMap((e) =>
        e.name.startsWith('.') ? [] : e.isDirectory() ? pub(`${dir}${e.name}/`) : [`${dir}${e.name}`],
      )
    const files = ['./', ...Object.keys(bundle), ...pub('').filter((f) => !f.startsWith('assets/startup/'))].sort() // launch images are only read by iOS at install
    const hash = createHash('sha1').update(JSON.stringify(files))
    hash.update(readFileSync('index.html'))
    for (const f of files) if (existsSync('public/' + f) && f !== './') hash.update(readFileSync('public/' + f)) // public files have no hash in their names
    const version = hash.digest('hex').slice(0, 10)

    this.emitFile({
      type: 'asset',
      fileName: 'sw.js',
      source: `const CACHE = 'shoebox-skatepark-${version}'
const FILES = ${JSON.stringify(files)}
self.addEventListener('install', (e) => {
  // no-cache: check with the server, or a file the browser still holds from the last version ends up in this one
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('shoebox-skatepark-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(e.request).catch(() => e.request.mode === 'navigate' ? caches.match('./') : Response.error())))
})
`,
    } as never)
  },
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  const site = (env.VITE_SITE_URL || 'https://shoebox-skatepark.games.trovster.com/').replace(/\/?$/, '/')
  return {
    // Works at a domain root or a GitHub Pages repository subpath.
    base: './',
    server: { host: '0.0.0.0', allowedHosts: ['shoebox-skatepark.test'] },
    plugins: [offline, { name: 'site-metadata', transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', site) }],
    build: { chunkSizeWarningLimit: 800 },
  }
})
