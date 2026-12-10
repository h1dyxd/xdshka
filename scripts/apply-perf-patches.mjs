#!/usr/bin/env node
/**
 * Performance patches for third-party packages.
 *
 * Why this exists:
 *   @eldoria/ashes-theme and @quartz-community/graph ship with a few
 *   expensive defaults (autoplay on phones, eager d3/PIXI download, huge
 *   Pixi bundle, label textures at dpr*4). Editing node_modules by hand is
 *   fragile: `npm install` wipes it. This script re-applies the small,
 *   focused patches and is wired into `postinstall` and `npm run build`.
 *
 * The script is idempotent and never fails the build if a package changes:
 * it reports a warning instead, so a future dependency upgrade cannot brick
 * the site.
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const results = []

function patch(file, label, replacements) {
  if (!fs.existsSync(file)) {
    results.push(`SKIP  ${label}: not installed`)
    return
  }
  let text = fs.readFileSync(file, "utf8")
  let changed = false
  for (const item of replacements) {
    if (text.includes(item.marker)) {
      results.push(`OK    ${label}: ${item.name} (already applied)`)
      continue
    }
    if (!text.includes(item.from)) {
      results.push(`WARN  ${label}: ${item.name} (pattern not found; package changed?)`)
      continue
    }
    text = text.replace(item.from, item.to)
    changed = true
    results.push(`PATCH ${label}: ${item.name}`)
  }
  if (changed) {
    const backup = `${file}.perf-backup`
    if (!fs.existsSync(backup)) fs.writeFileSync(backup, fs.readFileSync(file, "utf8"))
    fs.writeFileSync(file, text)
  }
}

/* ── 1. Theme: music must not download/play by itself on phones ──────── */

const themePatches = [
  {
    name: "audio preload=metadata (rebuild path)",
    marker: 'n.preload = "metadata"',
    from: 'n.preload = "auto"',
    to: 'n.preload = "metadata"',
  },
  {
    name: "audio preload=metadata (init path)",
    marker: 'm.audio.preload = "metadata"',
    from: 'm.audio.preload = "auto"',
    to: 'm.audio.preload = "metadata"',
  },
  {
    name: "economy/mobile autoplay guard",
    marker: "function ashMusicEconomy()",
    from: "function ashMusicAutoStart() {\n  var m = ASH_MUSIC\n  if (!m.audio || m.autoDone) return",
    to: `function ashMusicEconomy() {
  try { if (matchMedia("(max-width: 800px) and (hover: none)").matches) return true } catch (e) {}
  try {
    var c = navigator.connection
    if (c && (c.saveData || /(^|-)2g$|(^|-)3g$/.test(c.effectiveType || ""))) return true
  } catch (e) {}
  try { if (typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 2) return true } catch (e) {}
  return false
}
function ashMusicAutoStart() {
  var m = ASH_MUSIC
  if (!m.audio || m.autoDone) return
  if (ashMusicEconomy()) {
    m.autoDone = true
    ashMusicLog("автозапуск: мобильный/экономный режим — музыка по кнопке")
    return
  }`,
  },
  {
    name: "gate: no surprise 3-7 MB track on phones",
    marker: "вход: музыка по кнопке (экономный режим)",
    from: `function ashGateStartMusic() {
  var m = ASH_MUSIC
  if (!m || !m.audio) return`,
    to: `function ashGateStartMusic() {
  var m = ASH_MUSIC
  if (!m || !m.audio) return
  if (ashMusicEconomy()) { ashMusicLog("вход: музыка по кнопке (экономный режим)"); return }`,
  },
  {
    name: "gesture: no global autoplay on phones",
    marker: "function ashMusicGestureStart(e) {\n  var m = ASH_MUSIC\n  if (!m || !m.audio || m.__userTouched) return\n  if (ashMusicEconomy()) return",
    from: `function ashMusicGestureStart(e) {
  var m = ASH_MUSIC
  if (!m || !m.audio || m.__userTouched) return`,
    to: `function ashMusicGestureStart(e) {
  var m = ASH_MUSIC
  if (!m || !m.audio || m.__userTouched) return
  if (ashMusicEconomy()) return`,
  },
  {
    name: "ash-soft class on software WebGL (?soft=1/0 overrides)",
    marker: "failIfMajorPerformanceCaveat",
    from: 'try { document.documentElement.classList.add("ash-js") } catch (e) {}',
    to: `try { document.documentElement.classList.add("ash-js") } catch (e) {}
try {
  (function () {
    var q = location.search, root = document.documentElement
    if (/[?&]soft=1(&|$)/.test(q)) { root.classList.add("ash-soft"); return }
    if (/[?&]soft=0(&|$)/.test(q)) return
    var gl = document.createElement("canvas").getContext("webgl", { failIfMajorPerformanceCaveat: true })
    if (!gl) { root.classList.add("ash-soft"); return }
    var ext = gl.getExtension("WEBGL_lose_context")
    if (ext) ext.loseContext()
  })()
} catch (e) {}`,
  },
  {
    // Хелпер: граф реагирует на мышь только над собой, а при перетаскивании (pointerdown в графе
    // до pointerup) — везде, чтобы узел не отставал от курсора за пределами контейнера.
    name: "graph: hot-zone helper (pointer over graph or drag in progress)",
    marker: "function ashGraphHot(e)",
    from: "  function ashGraphMarkDirty() {",
    to: `  var ashGraphHeld = false
  function ashGraphHot(e) {
    if (ashGraphHeld) return true
    var t = e && e.target
    return !!(t && t.closest && t.closest(".graph, .global-graph-outer"))
  }
  try {
    document.addEventListener("pointerdown", function (e) { if (ashGraphHot(e)) ashGraphHeld = true }, { passive: true, capture: true })
    document.addEventListener("pointerup", function () { ashGraphHeld = false }, { passive: true, capture: true })
    document.addEventListener("pointercancel", function () { ashGraphHeld = false }, { passive: true, capture: true })
  } catch (e) {}
  function ashGraphMarkDirty() {`,
  },
  {
    name: "graph: pointermove/wheel mark dirty only in hot zone",
    marker: 'if (ashGraphHot(e)) ashGraphMarkDirty()',
    from: `      document.addEventListener("pointermove", ashGraphMarkDirty, { passive: true })
      document.addEventListener("wheel", ashGraphMarkDirty, { passive: true })`,
    to: `      document.addEventListener("pointermove", function (e) { if (ashGraphHot(e)) ashGraphMarkDirty() }, { passive: true })
      document.addEventListener("wheel", function (e) { if (ashGraphHot(e)) ashGraphMarkDirty() }, { passive: true })`,
  },
  {
    name: "graph: pointermove/wheel tick only in hot zone",
    marker: 'if (ashGraphHot(e)) tick()',
    from: `      document.addEventListener("wheel", tick, { passive: true, capture: true })
      document.addEventListener("pointermove", tick, { passive: true, capture: true })`,
    to: `      document.addEventListener("wheel", function (e) { if (ashGraphHot(e)) tick() }, { passive: true, capture: true })
      document.addEventListener("pointermove", function (e) { if (ashGraphHot(e)) tick() }, { passive: true, capture: true })`,
  },
  /* Проводник на мобиле: первое состояние панели (при загрузке, после
     появления стилей из JS) ставится без анимации, иначе панель видно, пока
     она уезжает. Анимация включается с первого нажатия на бургер. */
  {
    name: "explorer: flag on first burger click",
    marker: "window.__ashExpUser = true",
    from: "if (mb) ashUnlockExplorer()",
    to: "if (mb) { window.__ashExpUser = true; ashUnlockExplorer() }",
  },
  {
    name: "explorer: no slide before first click (closed)",
    marker: 'window.__ashExpUser ? "transform 0.45s var(--ash-ease), visibility 0s linear 0.45s"',
    from: '"transform 0.45s var(--ash-ease), visibility 0s linear 0.45s"',
    to: 'window.__ashExpUser ? "transform 0.45s var(--ash-ease), visibility 0s linear 0.45s" : "none"',
  },
  {
    name: "explorer: no slide before first click (open)",
    marker: 'window.__ashExpUser ? "transform 0.45s var(--ash-ease), visibility 0s" :',
    from: '"transform 0.45s var(--ash-ease), visibility 0s"',
    to: 'window.__ashExpUser ? "transform 0.45s var(--ash-ease), visibility 0s" : "none"',
  },
  /* Карта: дробный zoomSnap (иначе fitBounds округляет вниз до целого zoom и
     карта занимает полрамки), подсказка для пальцев, кнопка «на весь экран».
     Развёрнутый режим — класс .ash-map-full (стили в custom.scss), а не
     Fullscreen API: на iPhone он не работает для элементов, а класс одинаков везде. */
  {
    name: "map: fractional zoomSnap/zoomDelta",
    marker: "zoomSnap: 0.1",
    from: "      minZoom: -3,\n      maxZoom: 3,\n      zoomControl: true,",
    to: "      minZoom: -3,\n      maxZoom: 3,\n      zoomSnap: 0.1,\n      zoomDelta: 0.5,\n      zoomControl: true,",
  },
  {
    name: "map: fit bounds remembered for fullscreen refit",
    marker: "ashFsBounds = bounds",
    from: "      map.fitBounds(bounds, { animate: false })",
    to: "      ashFsBounds = bounds\n      map.fitBounds(bounds, { animate: false })",
  },
  {
    name: "map: touch hint + fullscreen button",
    marker: "ash-map-fs",
    from: "    var img = new Image()\n    img.onload = function () {\n      var w = img.naturalWidth",
    to: `    /* Подсказка в markdown написана про мышь; на сенсорных экранах — про пальцы */
    try {
      if (matchMedia("(pointer: coarse)").matches) {
        var hint = document.querySelector(".ash-map-hint")
        if (hint) hint.textContent = "Тяните карту пальцем, чтобы осмотреть королевство · разведите два пальца — приближение · нажмите на маркер — подробности"
      }
    } catch (e) {}
    var ashFsBounds = null
    var fsOn = false
    var fsBtn = null
    var ashMapMoved = false
    /* pan:false — иначе invalidateSize сдвигает карту на полразницы размеров */
    function ashMapFit() {
      if (!el.isConnected) return
      /* на время вписывания снимаем maxBounds: иначе moveend от invalidateSize запускает
         анимированный panInsideBounds, и он доезжает уже после fitBounds — карта съезжает */
      var mb = map.options.maxBounds
      if (mb) map.setMaxBounds(null)
      map.stop()
      map.invalidateSize({ pan: false })
      if (ashFsBounds) map.fitBounds(ashFsBounds, { animate: false })
      if (mb) map.setMaxBounds(mb)
    }
    var FS_ICON_ON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>'
    var FS_ICON_OFF = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4"/></svg>'
    function ashMapSetFs(on) {
      fsOn = on
      el.classList.toggle("ash-map-full", on)
      document.documentElement.classList.toggle("ash-map-lock", on)
      var label = on ? "Свернуть карту" : "Карта на весь экран"
      fsBtn.setAttribute("aria-label", label)
      fsBtn.title = label
      fsBtn.innerHTML = on ? FS_ICON_OFF : FS_ICON_ON
      ashMapMoved = false
      ashMapFit()
    }
    var FsControl = window.L.Control.extend({
      options: { position: "topleft" },
      onAdd: function () {
        var bar = window.L.DomUtil.create("div", "leaflet-bar leaflet-control ash-map-fs")
        fsBtn = window.L.DomUtil.create("a", "", bar)
        fsBtn.href = "#"
        fsBtn.setAttribute("role", "button")
        window.L.DomEvent.disableClickPropagation(bar)
        window.L.DomEvent.on(fsBtn, "click", function (ev) {
          window.L.DomEvent.preventDefault(ev)
          ashMapSetFs(!fsOn)
        })
        ashMapSetFs(false)
        return bar
      },
    })
    map.addControl(new FsControl())
    function ashMapKey(ev) {
      if (!el.isConnected) { document.removeEventListener("keydown", ashMapKey); return }
      if (fsOn && ev.key === "Escape") ashMapSetFs(false)
    }
    document.addEventListener("keydown", ashMapKey)
    /* Рамка меняет размер (заставка, раскладка, разворот): вписываем заново, пока
       пользователь сам не двигал и не зумил карту */
    var ashMapTouch = function () { ashMapMoved = true }
    ;["pointerdown", "wheel", "keydown"].forEach(function (t) {
      el.addEventListener(t, ashMapTouch, { passive: true, capture: true })
    })
    if (window.ResizeObserver) {
      new ResizeObserver(function () {
        if (!el.isConnected) return
        if (ashMapMoved) map.invalidateSize()
        else ashMapFit()
      }).observe(el)
    }
    /* SPA-переход из развёрнутой карты (ссылка в попапе): снять блокировку прокрутки */
    function ashMapNav() {
      if (el.isConnected) return
      document.documentElement.classList.remove("ash-map-lock")
      document.removeEventListener("nav", ashMapNav)
    }
    document.addEventListener("nav", ashMapNav)
    var img = new Image()
    img.onload = function () {
      var w = img.naturalWidth`,
  },
  {
    // карта создаётся с центром [0,0]: setMaxBounds сразу запускал анимированный сдвиг внутрь границ,
    // и он накладывался на fitBounds — карта стояла на 47px левее центра. Вписываем до границ.
    name: "map: fit before maxBounds",
    marker: "/*ash-fit-first*/",
    from: "map.setMaxBounds(bounds.pad(0.2))",
    to: "/*ash-fit-first*/ map.fitBounds(bounds, { animate: false }); map.setMaxBounds(bounds.pad(0.2))",
  },
]

for (const rel of ["dist/index.js", "dist/components/index.js"]) {
  const file = path.join(root, "node_modules", "@eldoria", "ashes-theme", rel)
  patch(file, `ashes-theme/${rel}`, themePatches)
}

/* ── 2. Graph: smaller Pixi, sane label textures, load only when visible ─ */

const graphLazy = {
  name: "defer d3/PIXI until graph is visible",
  marker: "__ashGraphStarted",
  from: 'Promise.all([e("https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js"),e("https://cdn.jsdelivr.net/npm/pixi.js@8/dist/pixi.min.js")]).then(function(){t()}).catch(function(a){console.error("[Graph] Failed to load libraries:",a);for(var o=document.querySelectorAll(".graph-container"),n=0;n<o.length;n++)o[n].textContent="Graph could not load. Check your network connection.",o[n].style.display="flex",o[n].style.alignItems="center",o[n].style.justifyContent="center",o[n].style.color="var(--gray)",o[n].style.fontSize="0.9rem"});',
  to: 'var __ashGraphStarted=false,__ashGraphPendingOpen=false,__ashGraphScheduled=false,__ashGraphIO=null;function __ashGraphLoad(){if(__ashGraphStarted)return;__ashGraphStarted=true;Promise.all([e("https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js"),e("https://cdn.jsdelivr.net/npm/pixi.js@8/dist/pixi.min.js")]).then(function(){t();if(__ashGraphPendingOpen){__ashGraphPendingOpen=false;var a=document.querySelector(".global-graph-icon");if(a)a.click()}}).catch(function(a){console.error("[Graph] Failed to load libraries:",a);for(var o=document.querySelectorAll(".graph-container"),n=0;n<o.length;n++)o[n].textContent="Graph could not load. Check your network connection.",o[n].style.display="flex",o[n].style.alignItems="center",o[n].style.justifyContent="center",o[n].style.color="var(--gray)",o[n].style.fontSize="0.9rem"})}function __ashGraphVisible(){for(var a=document.querySelectorAll(".graph-container"),o=0;o<a.length;o++){if(a[o].getClientRects().length)return a[o]}return null}function __ashGraphMaybe(){if(__ashGraphStarted)return;var a=__ashGraphVisible();if(!a)return;if(matchMedia("(min-width:1200px)").matches){if(__ashGraphScheduled)return;__ashGraphScheduled=true;var o=function(){__ashGraphScheduled=false;__ashGraphLoad()};if("requestIdleCallback"in window)requestIdleCallback(o,{timeout:2500});else setTimeout(o,1200);return}if(!("IntersectionObserver"in window)){__ashGraphLoad();return}if(__ashGraphIO)__ashGraphIO.disconnect();__ashGraphIO=new IntersectionObserver(function(n){for(var s=0;s<n.length;s++){if(n[s].isIntersecting){__ashGraphIO.disconnect();__ashGraphIO=null;__ashGraphLoad();return}}},{rootMargin:"300px 0px"});__ashGraphIO.observe(a)}function __ashGraphIconClick(a){if(__ashGraphStarted)return;var o=a.target&&a.target.closest?a.target.closest(".global-graph-icon"):null;if(!o)return;__ashGraphPendingOpen=true;__ashGraphLoad()}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",__ashGraphMaybe);else __ashGraphMaybe();document.addEventListener("nav",__ashGraphMaybe);document.addEventListener("click",__ashGraphIconClick,true);',
}

const graphPatches = [
  {
    name: "PixiJS minified build",
    marker: "pixi.js@8/dist/pixi.min.js",
    from: "pixi.js@8/dist/pixi.js",
    to: "pixi.js@8/dist/pixi.min.js",
  },
  {
    name: "label texture resolution cap",
    marker: "resolution:Math.min((window.devicePixelRatio||1)*2,4)",
    from: "resolution:window.devicePixelRatio*4",
    to: "resolution:Math.min((window.devicePixelRatio||1)*2,4)",
  },
  graphLazy,
  {
    name: "graph: retry after layout",
    marker: "__ashGraphRetry",
    from: 'document.addEventListener("nav",__ashGraphMaybe);document.addEventListener("click",__ashGraphIconClick,true);',
    to: 'document.addEventListener("nav",__ashGraphMaybe);document.addEventListener("click",__ashGraphIconClick,true);window.addEventListener("load",__ashGraphMaybe);setTimeout(__ashGraphMaybe,1200);setTimeout(__ashGraphMaybe,3000);var __ashGraphRetry=true;',
  },
]

for (const rel of ["dist/index.js", "dist/components/index.js"]) {
  const file = path.join(root, "node_modules", "@quartz-community", "graph", rel)
  patch(file, `graph/${rel}`, graphPatches)
}

/* ── 3. Obsidian image embeds: native lazy-load + async decode ───────── */

const ofm = path.join(
  root,
  "node_modules",
  "@quartz-community",
  "obsidian-flavored-markdown",
  "dist",
  "index.js",
)
patch(ofm, "obsidian-flavored-markdown", [
  {
    name: "img loading=lazy decoding=async",
    marker: 'loading: "lazy"',
    from: `                        hProperties: {
                          width,
                          height,
                          alt
                        }`,
    to: `                        hProperties: {
                          width,
                          height,
                          alt,
                          loading: "lazy",
                          decoding: "async"
                        }`,
  },
])

console.log(results.join("\n"))
