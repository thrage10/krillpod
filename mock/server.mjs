// `npm run dev:mock` — the real app on a fake database and a fake Krillion.
//   http://localhost:3918         play it
//   http://localhost:3918/states  every state of the dive screen, side by side
// One server fronts everything: it answers for both services, and passes the rest on
// to `next dev`. Nothing reaches the live database, Krillion or PostHog.
import http from 'node:http'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { answerList, krillion, newPlayer, supabase } from './backend.mjs'

const PORT = Number(process.env.MOCK_PORT) || 3918
const NEXT_PORT = PORT + 1
const self = `http://localhost:${PORT}`

const next = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url)), 'dev', '-p', String(NEXT_PORT)], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  stdio: ['ignore', 'pipe', 'inherit'],
  // Real environment variables win over .env.local, so these replace every live service.
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: `${self}/__supabase`,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'mock',
    SUPABASE_SERVICE_ROLE_KEY: 'mock',
    SUPABASE_DB_URL: '',
    KRILLION_URL: `${self}/__krillion`,
    KRILLION_FETCH_SECRET: '',
    NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: '',
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: '', // no notifications: they need the real push services
    VAPID_PRIVATE_KEY: '',
  },
})
next.stdout.on('data', text => { if (!/Local:|Network:/.test(text)) process.stdout.write(text) }) // that port isn't the one to open
next.on('exit', code => process.exit(code ?? 1))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { next.kill(); process.exit() })

async function readJson(req) {
  let text = ''
  for await (const chunk of req.setEncoding('utf8')) text += chunk
  return text ? JSON.parse(text) : undefined
}

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers })
  res.end(body === undefined ? undefined : JSON.stringify(body))
}

function sendFile(res, type, name) {
  res.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' })
  res.end(readFileSync(new URL(name, import.meta.url)))
}

// Pass a request on to Next, adding our script to any page that comes back.
function proxy(req, res, url) {
  const up = http.request({ host: 'localhost', port: NEXT_PORT, path: req.url, method: req.method, headers: { ...req.headers, 'accept-encoding': 'identity' } }, r => {
    if (!r.headers['content-type']?.startsWith('text/html')) { res.writeHead(r.statusCode, r.headers); r.pipe(res); return }
    const scripts = url.searchParams.has('mock') ? ['toolbar.js', 'states.js'] : ['toolbar.js']
    let html = ''
    r.setEncoding('utf8').on('data', c => { html += c }).on('end', () => {
      const headers = { ...r.headers }
      delete headers['content-length']; delete headers['transfer-encoding']
      res.writeHead(r.statusCode, headers)
      res.end(html.replace(/<head[^>]*>/, m => m + scripts.map(name => `<script src="/__mock/${name}"></script>`).join('')))
    })
  })
  up.on('error', () => { res.writeHead(503, { 'content-type': 'text/html' }); res.end('<meta http-equiv="refresh" content="1">Starting…') })
  req.pipe(up)
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, self)
  const path = url.pathname
  try {
    if (path === '/states') return sendFile(res, 'text/html', 'states.html')
    if (path === '/__mock/states.js' || path === '/__mock/toolbar.js') return sendFile(res, 'text/javascript', path.slice('/__mock/'.length))
    if (path === '/__mock/player') return sendJson(res, 200, newPlayer(Number(url.searchParams.get('answered')), url.searchParams.has('alone')))
    if (path.startsWith('/__supabase/rest/v1/')) {
      const r = supabase(req.method, path.split('/').pop(), url.searchParams, req.headers, await readJson(req))
      return sendJson(res, r.status, r.body, r.headers)
    }
    const storage = '/__supabase/storage/v1/object/answer-archive/'
    if (path.startsWith(storage)) {
      const list = answerList(path.slice(storage.length))
      if (!list) return sendJson(res, 400, { statusCode: '404', error: 'not_found', message: 'Object not found' })
      res.writeHead(200, { 'content-type': 'application/gzip' })
      return res.end(gzipSync(JSON.stringify(list)))
    }
    if (path.startsWith('/__krillion')) {
      const body = krillion(path.slice('/__krillion'.length), await readJson(req))
      return sendJson(res, body ? 200 : 404, body ?? { error: 'not mocked' })
    }
    if (path.startsWith('/__')) return sendJson(res, 404, { error: 'not mocked' })
    proxy(req, res, url)
  } catch (e) {
    console.error('  [mock]', e)
    if (!res.headersSent) sendJson(res, 500, { error: 'mock failed' })
  }
}).on('upgrade', (req, sock, head) => { // hot reload
  if (req.url.startsWith('/__')) { sock.destroy(); return }
  const up = net.connect(NEXT_PORT, 'localhost', () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(req.headers).map(([k, v]) => `${k}: ${v}\r\n`).join('')}\r\n`)
    up.write(head); up.pipe(sock); sock.pipe(up)
  })
  up.on('error', () => sock.destroy())
  sock.on('error', () => up.destroy())
}).on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is taken. Try MOCK_PORT=4000 npm run dev:mock` : e)
  next.kill(); process.exit(1)
}).listen(PORT, 'localhost', () => console.log(`\n  Mock Krillpod:  ${self}\n  Dive states:    ${self}/states\n`))
