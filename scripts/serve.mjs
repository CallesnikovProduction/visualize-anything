import { createServer } from 'node:http'
import { createReadStream, existsSync } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { resolve, sep, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const home = fileURLToPath(new URL('../dist/', import.meta.url))
const port = Number(process.env.PORT ?? 4173)
if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw Error('PORT должен быть целым числом от 1 до 65535.')
if (!existsSync(resolve(home, 'index.html'))) {
  console.error('Сборка dist/ не найдена. Выполни npm ci && npm run build.')
  process.exit(1)
}
const root = await realpath(home)
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary' }
const http = createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, {Allow: 'GET, HEAD'}).end(); return }
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
    const guess = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname))
    if (!guess.startsWith(root + sep)) { res.writeHead(404).end(); return }
    const file = await realpath(guess)
    const metadata = await stat(file)
    if (!file.startsWith(root + sep) || !metadata.isFile()) { res.writeHead(404).end(); return }
    res.writeHead(200, {'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Content-Length': metadata.size, 'X-Content-Type-Options': 'nosniff'})
    if (req.method === 'HEAD') res.end()
    else {
      const stream = createReadStream(file)
      stream.on('error', () => res.destroy())
      stream.pipe(res)
    }
  } catch { res.writeHead(404).end('Not found') }
})
http.listen(port, '127.0.0.1', () => console.log('Visualize Anything : http://127.0.0.1:' + port))
