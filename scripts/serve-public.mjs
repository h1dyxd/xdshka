#!/usr/bin/env node
/**
 * Tiny static server for the built `public/` folder.
 *
 * Quartz's `--serve` mode rebuilds in dev mode (different bundling), so it is
 * not a faithful check of the production output. This server serves the real
 * `public/` directory, resolves extensionless Quartz URLs to `.html`, and
 * supports byte ranges so the music player can seek.
 *
 * Usage: node scripts/serve-public.mjs [port]
 */
import http from "node:http"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "public")
const port = Number(process.argv[2] || 8080)

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
}

function resolveFile(pathname) {
  const decoded = decodeURIComponent(pathname)
  const safe = path.normalize(decoded).replace(/^([/\\])+/, "")
  const base = path.join(root, safe)
  if (!base.startsWith(root)) return null

  const candidates = []
  if (decoded.endsWith("/")) candidates.push(path.join(base, "index.html"))
  else {
    candidates.push(base)
    candidates.push(`${base}.html`)
    candidates.push(path.join(base, "index.html"))
  }
  for (const file of candidates) {
    try {
      if (fs.statSync(file).isFile()) return file
    } catch {}
  }
  return null
}

function send(res, status, headers, body) {
  res.writeHead(status, headers)
  res.end(body)
}

const server = http.createServer((req, res) => {
  let pathname
  try {
    pathname = new URL(req.url, `http://${req.headers.host || "localhost"}`).pathname
  } catch {
    send(res, 400, { "Content-Type": "text/plain" }, "Bad request")
    return
  }

  const file = resolveFile(pathname)
  if (!file) {
    send(res, 404, { "Content-Type": "text/plain; charset=utf-8" }, "Not found")
    return
  }

  const ext = path.extname(file).toLowerCase()
  const type = MIME[ext] || "application/octet-stream"
  let stat
  try {
    stat = fs.statSync(file)
  } catch {
    send(res, 404, { "Content-Type": "text/plain" }, "Not found")
    return
  }

  const headers = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store",
  }

  const range = req.headers.range
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (match) {
      const start = match[1] ? Number(match[1]) : 0
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1
      if (start <= end && start < stat.size) {
        headers["Content-Range"] = `bytes ${start}-${end}/${stat.size}`
        headers["Content-Length"] = end - start + 1
        res.writeHead(206, headers)
        if (req.method === "HEAD") return res.end()
        fs.createReadStream(file, { start, end }).pipe(res)
        return
      }
      send(res, 416, { "Content-Range": `bytes */${stat.size}` }, "")
      return
    }
  }

  headers["Content-Length"] = stat.size
  res.writeHead(200, headers)
  if (req.method === "HEAD") return res.end()
  fs.createReadStream(file).pipe(res)
})

server.listen(port, () => {
  console.log(`Serving ${root} at http://localhost:${port}`)
})
