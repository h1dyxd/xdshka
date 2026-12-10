#!/usr/bin/env node
/**
 * Re-encode content JPEGs in place (same filenames, same dimensions).
 *
 * Safe by design:
 *   - the first time a file is optimized, its original is copied to
 *     .perf-originals/ (outside content/, so it is never published);
 *   - .perf-images.json stores source/optimized hashes, so a second run
 *     skips already optimized files instead of degrading them again;
 *   - if the user replaces a picture later, the new bytes are detected,
 *     backed up and optimized once.
 *
 * Run manually with `npm run perf:images` (not on every build).
 */
import fs from "node:fs"
import path from "node:path"
import crypto from "node:crypto"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const contentDir = path.join(root, "content")
const backupDir = path.join(root, ".perf-originals")
const manifestFile = path.join(root, ".perf-images.json")

const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex")

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (/\.jpe?g$/i.test(entry.name)) out.push(full)
  }
  return out
}

const manifest = fs.existsSync(manifestFile)
  ? JSON.parse(fs.readFileSync(manifestFile, "utf8"))
  : {}

let saved = 0
let count = 0

for (const file of walk(contentDir)) {
  const rel = path.relative(root, file)
  const before = fs.readFileSync(file)
  const beforeHash = sha(before)
  const rec = manifest[rel]

  if (rec && rec.optimizedHash === beforeHash) continue

  // First touch, or the user replaced the picture: keep a byte-exact copy.
  const backup = path.join(backupDir, rel)
  if (!fs.existsSync(backup)) {
    fs.mkdirSync(path.dirname(backup), { recursive: true })
    fs.writeFileSync(backup, before)
  }

  const after = await sharp(before)
    .rotate()
    .jpeg({ quality: 78, mozjpeg: true, progressive: true })
    .toBuffer()

  if (after.length >= before.length) {
    // Already smaller than what we can produce — leave it alone.
    manifest[rel] = {
      sourceHash: beforeHash,
      optimizedHash: beforeHash,
      bytesBefore: before.length,
      bytesAfter: before.length,
    }
    continue
  }

  fs.writeFileSync(file, after)
  manifest[rel] = {
    sourceHash: rec && rec.sourceHash ? rec.sourceHash : beforeHash,
    optimizedHash: sha(after),
    bytesBefore: before.length,
    bytesAfter: after.length,
  }
  saved += before.length - after.length
  count += 1
  console.log(
    `${rel}: ${before.length.toLocaleString("ru-RU")} -> ${after.length.toLocaleString("ru-RU")} B`,
  )
}

/*
 * WebP companions for the few pictures where JPEG q78 visibly smears fine
 * detail (the interactive map is zoomed, its labels and coastlines matter).
 * Generated from the byte-exact original when it is available, otherwise from
 * the current JPEG, and only rewritten when the source bytes change.
 */
const webpTargets = [{ rel: "content/Слоп-пример/Медиа/karta-eldorii.jpg", quality: 82 }]

for (const { rel, quality } of webpTargets) {
  const jpegFile = path.join(root, rel)
  if (!fs.existsSync(jpegFile)) continue

  const original = path.join(backupDir, rel)
  const sourceFile = fs.existsSync(original) ? original : jpegFile
  const source = fs.readFileSync(sourceFile)
  const sourceHash = sha(source)
  const webpRel = rel.replace(/\.jpe?g$/i, ".webp")
  const webpFile = path.join(root, webpRel)
  const rec = manifest[webpRel]

  if (rec && rec.sourceHash === sourceHash && fs.existsSync(webpFile)) continue

  const after = await sharp(source).webp({ quality, effort: 6 }).toBuffer()
  fs.writeFileSync(webpFile, after)
  manifest[webpRel] = {
    sourceHash,
    optimizedHash: sha(after),
    bytesBefore: source.length,
    bytesAfter: after.length,
    quality,
  }
  console.log(
    `${webpRel}: ${source.length.toLocaleString("ru-RU")} -> ${after.length.toLocaleString("ru-RU")} B (q${quality})`,
  )
}

fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`)
console.log(`\noptimized ${count} file(s), saved ${saved.toLocaleString("ru-RU")} B`)
