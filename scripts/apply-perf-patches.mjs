#!/usr/bin/env node
/**
 * Performance patches for third-party packages.
 *
 * Why this exists:
 *   @aurelia-wiki/theme and @quartz-community/graph ship with a few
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
    marker: "function aureliaMusicEconomy()",
    from: "function aureliaMusicAutoStart() {\n  var m = AURELIA_MUSIC\n  if (!m.audio || m.autoDone) return",
    to: `function aureliaMusicEconomy() {
  try { if (matchMedia("(max-width: 800px) and (hover: none)").matches) return true } catch (e) {}
  try {
    var c = navigator.connection
    if (c && (c.saveData || /(^|-)2g$|(^|-)3g$/.test(c.effectiveType || ""))) return true
  } catch (e) {}
  try { if (typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 2) return true } catch (e) {}
  return false
}
function aureliaMusicAutoStart() {
  var m = AURELIA_MUSIC
  if (!m.audio || m.autoDone) return
  if (aureliaMusicEconomy()) {
    m.autoDone = true
    aureliaMusicLog("автозапуск: мобильный/экономный режим — музыка по кнопке")
    return
  }`,
  },
  {
    name: "gate: no surprise 3-7 MB track on phones",
    marker: "вход: музыка по кнопке (экономный режим)",
    from: `function aureliaGateStartMusic() {
  var m = AURELIA_MUSIC
  if (!m || !m.audio) return`,
    to: `function aureliaGateStartMusic() {
  var m = AURELIA_MUSIC
  if (!m || !m.audio) return
  if (aureliaMusicEconomy()) { aureliaMusicLog("вход: музыка по кнопке (экономный режим)"); return }`,
  },
  {
    // На телефоне первое касание в любом месте страницы запускает музыку со звуком.
    // pointerdown от пальца и касание-прокрутка — не жест (звук запрещён, попытка сгорела бы): ждём touchend/click с userActivation.
    name: "gesture: phone touch waits for click",
    marker: "/*aurelia-gesture-touch*/",
    from: `function aureliaMusicGestureStart(e) {
  var m = AURELIA_MUSIC
  if (!m || !m.audio || m.__userTouched) return`,
    to: `function aureliaMusicGestureStart(e) {
  var m = AURELIA_MUSIC
  if (!m || !m.audio || m.__userTouched) return
  /*aurelia-gesture-touch*/ if (navigator.userActivation ? !navigator.userActivation.isActive : (e.type === "pointerdown" && e.pointerType && e.pointerType !== "mouse")) return`,
  },
  {
    name: "aurelia-soft class on software WebGL (?soft=1/0 overrides)",
    marker: "failIfMajorPerformanceCaveat",
    from: 'try { document.documentElement.classList.add("aurelia-js") } catch (e) {}',
    to: `try { document.documentElement.classList.add("aurelia-js") } catch (e) {}
try {
  (function () {
    var q = location.search, root = document.documentElement
    if (/[?&]soft=1(&|$)/.test(q)) { root.classList.add("aurelia-soft"); return }
    if (/[?&]soft=0(&|$)/.test(q)) return
    var gl = document.createElement("canvas").getContext("webgl", { failIfMajorPerformanceCaveat: true })
    if (!gl) { root.classList.add("aurelia-soft"); return }
    var ext = gl.getExtension("WEBGL_lose_context")
    if (ext) ext.loseContext()
  })()
} catch (e) {}`,
  },
  {
    // Хелпер: граф реагирует на мышь только над собой, а при перетаскивании (pointerdown в графе
    // до pointerup) — везде, чтобы узел не отставал от курсора за пределами контейнера.
    name: "graph: hot-zone helper (pointer over graph or drag in progress)",
    marker: "function aureliaGraphHot(e)",
    from: "  function aureliaGraphMarkDirty() {",
    to: `  var aureliaGraphHeld = false
  function aureliaGraphHot(e) {
    if (aureliaGraphHeld) return true
    var t = e && e.target
    return !!(t && t.closest && t.closest(".graph, .global-graph-outer"))
  }
  try {
    document.addEventListener("pointerdown", function (e) { if (aureliaGraphHot(e)) aureliaGraphHeld = true }, { passive: true, capture: true })
    document.addEventListener("pointerup", function () { aureliaGraphHeld = false }, { passive: true, capture: true })
    document.addEventListener("pointercancel", function () { aureliaGraphHeld = false }, { passive: true, capture: true })
  } catch (e) {}
  function aureliaGraphMarkDirty() {`,
  },
  {
    name: "graph: pointermove/wheel mark dirty only in hot zone",
    marker: 'if (aureliaGraphHot(e)) aureliaGraphMarkDirty()',
    from: `      document.addEventListener("pointermove", aureliaGraphMarkDirty, { passive: true })
      document.addEventListener("wheel", aureliaGraphMarkDirty, { passive: true })`,
    to: `      document.addEventListener("pointermove", function (e) { if (aureliaGraphHot(e)) aureliaGraphMarkDirty() }, { passive: true })
      document.addEventListener("wheel", function (e) { if (aureliaGraphHot(e)) aureliaGraphMarkDirty() }, { passive: true })`,
  },
  {
    name: "graph: pointermove/wheel tick only in hot zone",
    marker: 'if (aureliaGraphHot(e)) tick()',
    from: `      document.addEventListener("wheel", tick, { passive: true, capture: true })
      document.addEventListener("pointermove", tick, { passive: true, capture: true })`,
    to: `      document.addEventListener("wheel", function (e) { if (aureliaGraphHot(e)) tick() }, { passive: true, capture: true })
      document.addEventListener("pointermove", function (e) { if (aureliaGraphHot(e)) tick() }, { passive: true, capture: true })`,
  },
  /* Проводник на мобиле: первое состояние панели (при загрузке, после
     появления стилей из JS) ставится без анимации, иначе панель видно, пока
     она уезжает. Анимация включается с первого нажатия на бургер. */
  {
    name: "explorer: flag on first burger click",
    marker: "window.__aureliaExpUser = true",
    from: "if (mb) aureliaUnlockExplorer()",
    to: "if (mb) { window.__aureliaExpUser = true; aureliaUnlockExplorer() }",
  },
  {
    name: "explorer: no slide before first click (closed)",
    marker: 'window.__aureliaExpUser ? "transform 0.45s var(--aurelia-ease), visibility 0s linear 0.45s"',
    from: '"transform 0.45s var(--aurelia-ease), visibility 0s linear 0.45s"',
    to: 'window.__aureliaExpUser ? "transform 0.45s var(--aurelia-ease), visibility 0s linear 0.45s" : "none"',
  },
  {
    name: "explorer: no slide before first click (open)",
    marker: 'window.__aureliaExpUser ? "transform 0.45s var(--aurelia-ease), visibility 0s" :',
    from: '"transform 0.45s var(--aurelia-ease), visibility 0s"',
    to: 'window.__aureliaExpUser ? "transform 0.45s var(--aurelia-ease), visibility 0s" : "none"',
  },
  /* Карта: дробный zoomSnap (иначе fitBounds округляет вниз до целого zoom и
     карта занимает полрамки), подсказка для пальцев, кнопка «на весь экран».
     Развёрнутый режим — класс .aurelia-map-full (стили в custom.scss), а не
     Fullscreen API: на iPhone он не работает для элементов, а класс одинаков везде. */
  {
    // zoomSnap 0 — без шага: картинка вписывается в рамку точно (с шагом 0.1 оставались поля до 7%)
    name: "map: fractional zoomSnap/zoomDelta",
    marker: "/*aurelia-map-nosnap*/",
    from: "      minZoom: -3,\n      maxZoom: 3,\n      zoomControl: true,",
    to: "      minZoom: -3,\n      maxZoom: 3,\n      zoomSnap: 0 /*aurelia-map-nosnap*/,\n      zoomDelta: 0.5,\n      zoomControl: true,",
  },
  {
    name: "map: fit bounds remembered for fullscreen refit",
    marker: "aureliaFsBounds = bounds",
    from: "      map.fitBounds(bounds, { animate: false })",
    to: "      aureliaFsBounds = bounds\n      map.fitBounds(bounds, { animate: false })",
  },
  {
    name: "map: touch hint + fullscreen button",
    marker: "aurelia-map-fs",
    from: "    var img = new Image()\n    img.onload = function () {\n      var w = img.naturalWidth",
    to: `    /* Подсказка в markdown написана про мышь; на сенсорных экранах — про пальцы */
    try {
      if (matchMedia("(pointer: coarse)").matches) {
        var hint = document.querySelector(".aurelia-map-hint")
        if (hint) hint.textContent = "Тяните карту пальцем, чтобы осмотреть королевство · разведите два пальца — приближение · нажмите на маркер — подробности"
      }
    } catch (e) {}
    var aureliaFsBounds = null
    var fsOn = false
    var fsBtn = null
    var aureliaMapMoved = false
    /* pan:false — иначе invalidateSize сдвигает карту на полразницы размеров */
    function aureliaMapFit() {
      if (!el.isConnected) return
      /* на время вписывания снимаем maxBounds: иначе moveend от invalidateSize запускает
         анимированный panInsideBounds, и он доезжает уже после fitBounds — карта съезжает */
      var mb = map.options.maxBounds
      if (mb) map.setMaxBounds(null)
      map.stop()
      map.invalidateSize({ pan: false })
      if (aureliaFsBounds) map.fitBounds(aureliaFsBounds, { animate: false })
      if (mb) map.setMaxBounds(mb)
    }
    var FS_ICON_ON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>'
    var FS_ICON_OFF = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4"/></svg>'
    function aureliaMapSetFs(on) {
      fsOn = on
      el.classList.toggle("aurelia-map-full", on)
      document.documentElement.classList.toggle("aurelia-map-lock", on)
      var label = on ? "Свернуть карту" : "Карта на весь экран"
      fsBtn.setAttribute("aria-label", label)
      fsBtn.title = label
      fsBtn.innerHTML = on ? FS_ICON_OFF : FS_ICON_ON
      aureliaMapMoved = false
      aureliaMapFit()
    }
    var FsControl = window.L.Control.extend({
      options: { position: "topleft" },
      onAdd: function () {
        var bar = window.L.DomUtil.create("div", "leaflet-bar leaflet-control aurelia-map-fs")
        fsBtn = window.L.DomUtil.create("a", "", bar)
        fsBtn.href = "#"
        fsBtn.setAttribute("role", "button")
        window.L.DomEvent.disableClickPropagation(bar)
        window.L.DomEvent.on(fsBtn, "click", function (ev) {
          window.L.DomEvent.preventDefault(ev)
          aureliaMapSetFs(!fsOn)
        })
        aureliaMapSetFs(false)
        return bar
      },
    })
    map.addControl(new FsControl())
    function aureliaMapKey(ev) {
      if (!el.isConnected) { document.removeEventListener("keydown", aureliaMapKey); return }
      if (fsOn && ev.key === "Escape") aureliaMapSetFs(false)
    }
    document.addEventListener("keydown", aureliaMapKey)
    /* Рамка меняет размер (заставка, раскладка, разворот): вписываем заново, пока
       пользователь сам не двигал и не зумил карту */
    var aureliaMapTouch = function () { aureliaMapMoved = true }
    ;["pointerdown", "wheel", "keydown"].forEach(function (t) {
      el.addEventListener(t, aureliaMapTouch, { passive: true, capture: true })
    })
    if (window.ResizeObserver) {
      new ResizeObserver(function () {
        if (!el.isConnected) return
        if (aureliaMapMoved) map.invalidateSize()
        else aureliaMapFit()
      }).observe(el)
    }
    /* SPA-переход из развёрнутой карты (ссылка в попапе): снять блокировку прокрутки */
    function aureliaMapNav() {
      if (el.isConnected) return
      document.documentElement.classList.remove("aurelia-map-lock")
      document.removeEventListener("nav", aureliaMapNav)
    }
    document.addEventListener("nav", aureliaMapNav)
    var img = new Image()
    img.onload = function () {
      var w = img.naturalWidth`,
  },
  {
    // карта создаётся с центром [0,0]: setMaxBounds сразу запускал анимированный сдвиг внутрь границ,
    // и он накладывался на fitBounds — карта стояла на 47px левее центра. Вписываем до границ.
    name: "map: fit before maxBounds",
    marker: "/*aurelia-fit-first*/",
    from: "map.setMaxBounds(bounds.pad(0.2))",
    to: "/*aurelia-fit-first*/ map.fitBounds(bounds, { animate: false }); map.setMaxBounds(bounds.pad(0.2))",
  },
  {
    // На GitHub Pages сайт в подпапке (data-basepath="/xdshka"): тема клеила basepath с "../"
    // и получала "/xdshkastatic/…" и пути мимо подпапки. Есть basepath — это уже корень сайта.
    name: "base path: site root when deployed in a subfolder",
    marker: "/*aurelia-base-root*/",
    from: '  return base + "../".repeat(Math.max(0, slug.split("/").length - 1))',
    to: '  /*aurelia-base-root*/ if (base) return base.endsWith("/") ? base : base + "/"\n  return "../".repeat(Math.max(0, slug.split("/").length - 1))',
  },
  {
    // Скрытый блок обратных ссылок имеет bottom = 0, и проводник обрезался до 200px.
    name: "explorer: hidden backlinks are not a height anchor",
    marker: "/*aurelia-bl-visible*/",
    from: "        if (blRef) targetBottom = blRef.getBoundingClientRect().bottom",
    to: "        if (blRef && blRef.offsetHeight) /*aurelia-bl-visible*/ targetBottom = blRef.getBoundingClientRect().bottom",
  },
  {
    // На мобиле аккордеон не должен ставить инлайн max-height/flex, иначе ломает мобильную панель.
    name: "explorer accordion: no fit on mobile",
    marker: "/*aurelia-fit-desktop*/",
    from: "    if (!freeFlow || isCollapsed()) return",
    to: "    if (!freeFlow || isCollapsed() || window.innerWidth <= 800) /*aurelia-fit-desktop*/ return",
  },
  {
    // Смена класса на мобиле не должна запускать десктопный аккордеон.
    name: "explorer accordion: ignore class changes on mobile",
    marker: "/*aurelia-acc-mobile*/",
    from: "    if (collapsed === lastState) return",
    to: "    if (freeFlow && window.innerWidth <= 800) /*aurelia-acc-mobile*/ return\n    if (collapsed === lastState) return",
  },
  {
    // Переход через 800px без перезагрузки: приводим проводник к режиму текущей ширины.
    name: "explorer: sync state when crossing 800px",
    marker: "/*aurelia-bp-sync*/",
    from: "  if (window.innerWidth > 800) aureliaUnlockExplorer()\n  try { aureliaExplorerEnforce() } catch (e) {}\n}, { passive: true })",
    to: `  if (window.innerWidth > 800) aureliaUnlockExplorer()
  try { aureliaExplorerEnforce() } catch (e) {}
}, { passive: true })
/*aurelia-bp-sync*/ ;(function () {
  /* Переход через 800px без перезагрузки: приводим проводник к режиму */
  if (!window.matchMedia) return
  var mq = window.matchMedia("(max-width: 800px)")
  var sync = function () {
    var ex = document.querySelector(".explorer")
    var c = ex && ex.querySelector(".explorer-content")
    if (!ex || !c) return
    AURELIA_EXPLORER_DONE = true
    ex.classList.remove("aurelia-tree-initial")
    aureliaUnlockExplorer()
    window.__aureliaExpUser = false
    document.documentElement.classList.remove("mobile-no-scroll")
    ex.style.removeProperty("max-height")
    ex.style.removeProperty("flex")
    c.style.removeProperty("max-height")
    c.style.removeProperty("overflow")
    c.style.removeProperty("opacity")
    ex.classList.toggle("collapsed", mq.matches)
    ex.setAttribute("aria-expanded", mq.matches ? "false" : "true")
    try { aureliaExplorerEnforce() } catch (e) {}
    if (!mq.matches) {
      try { aureliaInitExplorerAccordion() } catch (e) {}
      if (ex.__aureliaRefit) ex.__aureliaRefit()
    }
  }
  if (mq.addEventListener) mq.addEventListener("change", sync)
  else if (mq.addListener) mq.addListener(sync)
})()`,
  },
  {
    // Ворота: загрузка после 30+ минут без действий на сайте — новый заход (раньше ворота были только в новой вкладке).
    // Активность — клики, клавиши, колёсико; уход со страницы не считается, иначе F5 после перерыва ворота не покажет.
    name: "gate: new visit after 30 min away",
    marker: "/*aurelia-gate-idle*/",
    from: '  try { sessionSeen = sessionStorage.getItem("aurelia-gate-session") === "1" } catch (e) {}',
    to: `  try { sessionSeen = sessionStorage.getItem("aurelia-gate-session") === "1" } catch (e) {}
  /*aurelia-gate-idle*/ try {
    var lastActive = Number(localStorage.getItem("aurelia-last-active")) || 0
    if (sessionSeen && Date.now() - lastActive > 30 * 60 * 1000) sessionSeen = false
    var lastMark = 0, markActive = function () { var n = Date.now(); if (n - lastMark < 5000) return; lastMark = n; try { localStorage.setItem("aurelia-last-active", String(n)) } catch (e) {} }
    markActive()
    ;["pointerdown", "keydown", "wheel"].forEach(function (t) { document.addEventListener(t, markActive, { passive: true }) })
  } catch (e) {}`,
  },
  {
    // Кнопка входа — жест пользователя: музыка стартует и на телефоне (экономный режим здесь не нужен).
    name: "music: gate button starts music on phones",
    marker: "/*aurelia-gate-music-mobile*/",
    from: "  if (aureliaMusicEconomy()) { aureliaMusicLog(",
    to: "  if (false /*aurelia-gate-music-mobile*/) { aureliaMusicLog(",
  },
  {
    // Прокрутка, начатая пальцем на кнопке плей (pointercancel), не должна включать беззвучный режим.
    name: "music: scroll from play button does not mute",
    marker: "/*aurelia-press-cancel*/",
    from: '  btnPlay.addEventListener("pointerup", function () {\n    if (pressTimer) { clearTimeout(pressTimer); pressTimer = null }\n  })',
    to: '  btnPlay.addEventListener("pointerup", function () {\n    if (pressTimer) { clearTimeout(pressTimer); pressTimer = null }\n  })\n  /*aurelia-press-cancel*/ btnPlay.addEventListener("pointercancel", function () {\n    if (pressTimer) { clearTimeout(pressTimer); pressTimer = null }\n  })',
  },
  {
    // Флаг долгого нажатия, после которого браузер не прислал click, не должен съедать следующий тап.
    name: "music: stale long-press flag cleared on next press",
    marker: "/*aurelia-press-stale*/",
    from: '  btnPlay.addEventListener("pointerdown", function () {\n    if (window.innerWidth > 800) return',
    to: '  btnPlay.addEventListener("pointerdown", function () {\n    el.removeAttribute("data-longpress") /*aurelia-press-stale*/\n    if (window.innerWidth > 800) return',
  },
  {
    // Тап «плей» на телефоне всегда со звуком: снимает сохранённый беззвучный режим.
    // Только в ветке запуска — пауза и двойной тап («следующий») мьют не трогают.
    name: "music: phone play tap unmutes",
    marker: "/*aurelia-tap-unmute*/",
    from: "        aureliaMusicLoad(m.cur)\n      }\n      var p = m.audio.play()\n      m.playing = true",
    to: '        aureliaMusicLoad(m.cur)\n      }\n      /*aurelia-tap-unmute*/ if (window.innerWidth <= 800 && m.audio.muted) {\n        m.audio.muted = false\n        el.classList.remove("muted")\n        try { localStorage.setItem("aurelia-music-muted", "0") } catch (e2) {}\n      }\n      var p = m.audio.play()\n      m.playing = true',
  },
  {
    name: "music: gesture start also on click",
    marker: "/*aurelia-gesture-click*/",
    from: 'document.addEventListener("pointerdown", aureliaMusicGestureStart, { capture: true, passive: true })',
    to: 'document.addEventListener("pointerdown", aureliaMusicGestureStart, { capture: true, passive: true })\n/*aurelia-gesture-click*/ document.addEventListener("click", aureliaMusicGestureStart, { capture: true, passive: true })\ndocument.addEventListener("touchend", aureliaMusicGestureStart, { capture: true, passive: true })',
  },
  {
    // Ползунка громкости на телефоне нет (custom.scss прячет его до 800px): громкость задаёт сам телефон.
    name: "music: full volume on phones",
    marker: "/*aurelia-phone-volume*/",
    from: "    } catch (e) { m.audio.volume = 0.3; m.audio.muted = false }\n",
    to: '    } catch (e) { m.audio.volume = 0.3; m.audio.muted = false }\n    /*aurelia-phone-volume*/ try { if (matchMedia("(max-width: 800px) and (hover: none)").matches) m.audio.volume = 1 } catch (e) {}\n',
  },
  {
    // Диагностика музыки на настоящем телефоне: ссылка с ?musiclog показывает внизу экрана
    // состояние плеера и журнал. Без параметра ничего не делает.
    // В вставляемом коде нет обратных слешей: код темы лежит внутри шаблонной строки.
    name: "music: ?musiclog diagnostics overlay",
    marker: "/*aurelia-music-diag*/",
    from: 'document.addEventListener("pointerdown", aureliaMusicGestureStart, { capture: true, passive: true })',
    to: `document.addEventListener("pointerdown", aureliaMusicGestureStart, { capture: true, passive: true })
/*aurelia-music-diag*/ try {
  if (/[?&]musiclog/.test(location.search)) {
    var aureliaDiagPlay = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      var self = this
      var pr = aureliaDiagPlay.apply(this, arguments)
      aureliaMusicLog("play(): muted=" + self.muted + " vol=" + self.volume + " rs=" + self.readyState)
      if (pr && pr.then) pr.then(function () { aureliaMusicLog("play() ок") }, function (er) { aureliaMusicLog("play() отклонён: " + (er && er.name) + " " + (er && er.message)) })
      return pr
    }
    setInterval(function () {
      try {
        if (!document.body) return
        var box = document.getElementById("aurelia-music-diag")
        if (!box) {
          box = document.createElement("pre")
          box.id = "aurelia-music-diag"
          box.style.cssText = "position:fixed;left:0;right:0;bottom:0;max-height:45vh;overflow:hidden;margin:0;padding:6px;font:11px/1.3 monospace;background:rgba(0,0,0,.88);color:#9f9;z-index:2147483647;white-space:pre-wrap;pointer-events:none"
          document.body.appendChild(box)
        }
        var m = AURELIA_MUSIC, a = m.audio, nl = String.fromCharCode(10), st = "аудио нет"
        if (a) st = "paused=" + a.paused + " muted=" + a.muted + " vol=" + a.volume + " t=" + a.currentTime.toFixed(1) + " rs=" + a.readyState + " ns=" + a.networkState + " err=" + (a.error ? a.error.code : "-") + " src=" + decodeURIComponent((a.currentSrc || a.src || "").split("/").pop())
        var sm = "?"
        try { sm = localStorage.getItem("aurelia-music-muted") } catch (e2) {}
        box.textContent = navigator.userAgent + nl + "w=" + window.innerWidth + " economy=" + aureliaMusicEconomy() + " playing=" + m.playing + " touched=" + !!m.__userTouched + " storedMute=" + sm + nl + st + nl + AURELIA_MUSIC_LOG.slice(-14).join(nl)
      } catch (e3) {}
    }, 500)
  }
} catch (e) {}`,
  },
  {
    // Перерисовка по событию (колесо, тема, ресайз) раньше ставила только флаг, который первый же
    // канвас сбрасывал: второй граф (полный) не перерисовывался, пока не сдвинешь мышь
    name: "graph tick: mark dirty window, not one-shot flag",
    marker: "/*aurelia-graph-tick-dirty*/",
    from: `            AURELIA_GRAPH_NEEDS_RENDER = true
            var lists = window.__aureliaGraphApps || []`,
    to: `            aureliaGraphMarkDirty() /*aurelia-graph-tick-dirty*/
            var lists = window.__aureliaGraphApps || []`,
  },
  {
    // Троттлинг вечного цикла графа узнавал его по postscript.js — так скрипты зовутся только на
    // dev-сервере; в сборке для Pages они в static/scripts/script-N-<хэш>.js, и цикл шёл 60 к/с
    name: "graph rAF throttle: production script names",
    marker: "/*aurelia-raf-prod*/",
    from: `if (st.indexOf("postscript.js") === -1) return origRAF(cb)`,
    to: `if (st.indexOf("postscript.js") === -1 && st.indexOf("/static/scripts/script-") === -1 /*aurelia-raf-prod*/) return origRAF(cb)`,
  },
  {
    // Страховочная копия CSS проявления холста графа — те же сроки, что в custom.scss
    name: "graph canvas fade: shorter delay (guard CSS)",
    marker: "aurelia-graph-canvas-late .35s",
    from: "aurelia-graph-canvas-late .8s var(--aurelia-ease,cubic-bezier(.4,0,.2,1)) .3s forwards",
    to: "aurelia-graph-canvas-late .35s var(--aurelia-ease,cubic-bezier(.4,0,.2,1)) .15s forwards",
  },
  {
    // «Открыть» в карточке графа: на Pages сайт лежит в /xdshka/, без базового пути ссылка давала 404
    name: "graph tip link: keep site base path",
    marker: "/*aurelia-tip-base*/",
    from: `return (raw.charAt(0) === "/" ? "" : "/") + raw`,
    to: `return (document.body.dataset.basepath || "") /*aurelia-tip-base*/ + (raw.charAt(0) === "/" ? "" : "/") + raw`,
  },
  {
    // Маркеры карты: y в заметке — проценты сверху (Серые пики y=10, Пепельное море y=91),
    // а в CRS.Simple широта растёт вверх — север и юг были перепутаны
    name: "map markers: y counts from the top",
    marker: "/*aurelia-map-y-top*/",
    from: ".marker([(h * (m.y || 50)) / 100, (w * (m.x || 50)) / 100], {",
    to: ".marker([(h * (100 - (m.y || 50))) / 100 /*aurelia-map-y-top*/, (w * (m.x || 50)) / 100], {",
  },
  {
    // Картинка ниже рамки (телефон) — maxBounds держит её по центру и возвращает после
    // автосдвига, верхние всплывашки обрезались. Пока всплывашка открыта, рамку снимаем.
    name: "map popups: let autopan move the map",
    marker: "/*aurelia-map-popup-pan*/",
    from: "window.L.imageOverlay(imgUrl, bounds).addTo(map)",
    to: 'window.L.imageOverlay(imgUrl, bounds).addTo(map); /*aurelia-map-popup-pan*/ map.on("autopanstart", function () { if (map.options.maxBounds) { map.__aureliaMb = map.options.maxBounds; map.setMaxBounds(null) } }); map.on("popupclose", function () { var b = map.__aureliaMb; map.__aureliaMb = null; if (b) map.setMaxBounds(b) })',
  },
  {
    // Всплывашка не заходит под кнопки зума слева (они выше слоя всплывашек)
    name: "map popups: keep clear of zoom buttons",
    marker: "/*aurelia-map-popup-pad*/",
    from: ".bindPopup(html, { closeButton: false, maxWidth: 260 })",
    to: ".bindPopup(html, { closeButton: false, maxWidth: 260, autoPanPaddingTopLeft: [56, 8] /*aurelia-map-popup-pad*/ })",
  },
  {
    // Пропорции картинки — в CSS-переменную: на телефоне рамка карты берёт их (custom.scss)
    name: "map frame: image ratio for CSS",
    marker: "/*aurelia-map-ratio*/",
    from: "      var w = img.naturalWidth, h = img.naturalHeight",
    to: '      var w = img.naturalWidth, h = img.naturalHeight; el.style.setProperty("--aurelia-map-ratio", w + " / " + h) /*aurelia-map-ratio*/',
  },
]

for (const rel of ["dist/index.js", "dist/components/index.js"]) {
  const file = path.join(root, "node_modules", "@aurelia-wiki", "theme", rel)
  patch(file, `aurelia-theme/${rel}`, themePatches)
}

/* ── 2. Graph: smaller Pixi, sane label textures, load only when visible ─ */

const graphLazy = {
  name: "defer d3/PIXI until graph is visible",
  marker: "__aureliaGraphStarted",
  from: 'Promise.all([e("https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js"),e("https://cdn.jsdelivr.net/npm/pixi.js@8/dist/pixi.min.js")]).then(function(){t()}).catch(function(a){console.error("[Graph] Failed to load libraries:",a);for(var o=document.querySelectorAll(".graph-container"),n=0;n<o.length;n++)o[n].textContent="Graph could not load. Check your network connection.",o[n].style.display="flex",o[n].style.alignItems="center",o[n].style.justifyContent="center",o[n].style.color="var(--gray)",o[n].style.fontSize="0.9rem"});',
  to: 'var __aureliaGraphStarted=false,__aureliaGraphPendingOpen=false,__aureliaGraphScheduled=false,__aureliaGraphIO=null;function __aureliaGraphLoad(){if(__aureliaGraphStarted)return;__aureliaGraphStarted=true;Promise.all([e("https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js"),e("https://cdn.jsdelivr.net/npm/pixi.js@8/dist/pixi.min.js")]).then(function(){t();if(__aureliaGraphPendingOpen){__aureliaGraphPendingOpen=false;var a=document.querySelector(".global-graph-icon");if(a)a.click()}}).catch(function(a){console.error("[Graph] Failed to load libraries:",a);for(var o=document.querySelectorAll(".graph-container"),n=0;n<o.length;n++)o[n].textContent="Graph could not load. Check your network connection.",o[n].style.display="flex",o[n].style.alignItems="center",o[n].style.justifyContent="center",o[n].style.color="var(--gray)",o[n].style.fontSize="0.9rem"})}function __aureliaGraphVisible(){for(var a=document.querySelectorAll(".graph-container"),o=0;o<a.length;o++){if(a[o].getClientRects().length)return a[o]}return null}function __aureliaGraphMaybe(){if(__aureliaGraphStarted)return;var a=__aureliaGraphVisible();if(!a)return;if(matchMedia("(min-width:1200px)").matches){if(__aureliaGraphScheduled)return;__aureliaGraphScheduled=true;var o=function(){__aureliaGraphScheduled=false;__aureliaGraphLoad()};if("requestIdleCallback"in window)requestIdleCallback(o,{timeout:700});else setTimeout(o,300);return}if(!("IntersectionObserver"in window)){__aureliaGraphLoad();return}if(__aureliaGraphIO)__aureliaGraphIO.disconnect();__aureliaGraphIO=new IntersectionObserver(function(n){for(var s=0;s<n.length;s++){if(n[s].isIntersecting){__aureliaGraphIO.disconnect();__aureliaGraphIO=null;__aureliaGraphLoad();return}}},{rootMargin:"300px 0px"});__aureliaGraphIO.observe(a)}function __aureliaGraphIconClick(a){if(__aureliaGraphStarted)return;var o=a.target&&a.target.closest?a.target.closest(".global-graph-icon"):null;if(!o)return;__aureliaGraphPendingOpen=true;__aureliaGraphLoad()}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",__aureliaGraphMaybe);else __aureliaGraphMaybe();document.addEventListener("nav",__aureliaGraphMaybe);document.addEventListener("click",__aureliaGraphIconClick,true);',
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
    marker: "__aureliaGraphRetry",
    from: 'document.addEventListener("nav",__aureliaGraphMaybe);document.addEventListener("click",__aureliaGraphIconClick,true);',
    to: 'document.addEventListener("nav",__aureliaGraphMaybe);document.addEventListener("click",__aureliaGraphIconClick,true);window.addEventListener("load",__aureliaGraphMaybe);setTimeout(__aureliaGraphMaybe,1200);setTimeout(__aureliaGraphMaybe,3000);var __aureliaGraphRetry=true;',
  },
  // Скрипт графа лежит в template literal: во вставках нельзя обратный слеш, обратная кавычка и "${".
  {
    name: "graph: hide service pages (tag pages, empty folder pages)",
    marker: "/*aurelia-graph-filter*/",
    from: "Xu=new Set(eu.keys());",
    to: 'Xu=new Set(eu.keys());/*aurelia-graph-filter*/Xu.forEach(function(k){(k.indexOf("tags/")===0||k.slice(-1)==="/"&&!(eu.get(k).content||"").trim())&&Xu.delete(k)});',
  },
  {
    name: "graph: soft pull to center instead of radial ring",
    marker: "/*aurelia-graph-xy*/",
    from: 'if(Ge){var Tu=Math.min(R,O)/2*.8;au.force("radial",a.forceRadial(Tu).strength(.2))}',
    to: 'if(Ge){/*aurelia-graph-xy*/au.force("x",a.forceX().strength(.05)).force("y",a.forceY().strength(.05))}',
  },
  {
    name: "graph: canvas height = card height",
    marker: "/*aurelia-graph-height*/",
    from: "O=Math.max(d.offsetHeight,250)",
    to: "O=d.offsetHeight||250/*aurelia-graph-height*/",
  },
  {
    name: "graph: label outline",
    marker: 'stroke:{color:He,width:3,join:"round"}',
    from: "style:{fontSize:We*15,fill:ze,fontFamily:Ne}",
    to: 'style:{fontSize:We*15,fill:ze,fontFamily:Ne,stroke:{color:He,width:3,join:"round"}}',
  },
  {
    // Подпись под точкой, не ловит курсор: иначе (даже невидимая) перекрывала соседние узлы для наведения
    name: "graph: label under the node, remember radius",
    marker: "lu.__r=Tu",
    from: "lu.anchor.set(.5,1.2),lu.alpha=0,",
    to: 'lu.anchor.set(.5,0),lu.__r=Tu,lu.alpha=0,lu.eventMode="none",',
  },
  {
    name: "graph: label y offset by node radius",
    marker: "Math.pow(P.k,-.5)+3/P.k",
    from: "l.label&&l.label.position.set(F+R/2,A+O/2)",
    // кружок уменьшен в k^-0.5 (см. qe), отступ подписи — от видимого края
    to: "l.label&&l.label.position.set(F+R/2,A+O/2+(l.label.__r||0)*Math.pow(P.k,-.5)+3/P.k)",
  },
  {
    // Подпись на экране ≈10.5·k^0.22 px в обоих графах (без деления на scale графа: у полного он другой)
    name: "graph: label scale grows slower than zoom",
    marker: "/*aurelia-graph-labelscale*/",
    from: "function qe(){for(var i=1/qu,l=i*1.1,F=0;",
    to: "function qe(){for(var i=1.164*Math.pow(P.k,-.78)/*aurelia-graph-labelscale*/,l=i*1.15,F=0;",
  },
  {
    // Прозрачность подписей целиком задаёт qe() (зум и наведение), здесь не трогаем
    name: "graph: labels always visible",
    marker: "/*aurelia-graph-labels-always*/",
    from: "F=Math.max((l-1)/3.75,0)",
    to: "F=1/*aurelia-graph-labels-always*/",
  },
  {
    // Подписи: только у наведённого кружка, все — при сильном приближении (плавно, зум 2.2–2.8).
    // Кружки растут с зумом как k^0.5 (масштаб узла k^-0.5), а не как k.
    name: "graph: labels on strong zoom or hover, nodes grow slower",
    marker: "/*aurelia-graph-lod*/",
    from: "A.label.scale.set(i)}}function Ke(){",
    to: "A.label.scale.set(i)}for(var kk=P.k,fz=Math.min(1,Math.max(0,(kk-2.2)/.6)),ns=Math.pow(kk,-.5),F=0;F<L.length;F++){L[F].label.alpha=L[F].simulationData.id===_u?1:fz;L[F].gfx.scale.set(ns)}/*aurelia-graph-lod*/}function Ke(){",
  },
  {
    // Связи тоньше и почти не толстеют с зумом: на экране 0.7·k^0.25 px (было k px)
    name: "graph: thin links",
    marker: "width:.7*Math.pow(P.k,-.75)",
    from: "v.gfx.stroke({alpha:v.alpha,width:1,color:v.color})",
    to: "v.gfx.stroke({alpha:v.alpha,width:.7*Math.pow(P.k,-.75),color:v.color})",
  },
  {
    name: "graph: rescale labels on zoom",
    marker: "/*aurelia-graph-zoomlabels*/",
    from: "A.indexOf(j)===-1&&(j.alpha=F)}}",
    to: "A.indexOf(j)===-1&&(j.alpha=F)}qe()/*aurelia-graph-zoomlabels*/}",
  },
  // Полный граф при открытии подгоняется по размеру окна (зум 0.5–2.5); подписи пересчитываются после укладки
  {
    name: "graph: redraw settled layout, fit global graph to view",
    marker: "/*aurelia-graph-redraw*/",
    from: 'return au.on("tick",function(){}),au.restart(),Au(),ce(),',
    to: 'return au.on("tick",function(){}),au.restart(),Au(),ce(),/*aurelia-graph-redraw*/Vu<0&&Le&&setTimeout(function(){if(se)return;for(var x0=1/0,y0=1/0,x1=-1/0,y1=-1/0,i=0;i<nu.length;i++){var n=nu[i];n.x<x0&&(x0=n.x),n.x>x1&&(x1=n.x),n.y<y0&&(y0=n.y),n.y>y1&&(y1=n.y)}if(x1>=x0){var k=Math.max(.5,Math.min(2.5,R/(x1-x0+160),O/(y1-y0+160)));a.select(Z.canvas).call(et.transform,a.zoomIdentity.translate(R/2-k*((x0+x1)/2+R/2),O/2-k*((y0+y1)/2+O/2)).scale(k))}},60),setTimeout(function(){if(se)return;qe();window.__aureliaGraphTick&&window.__aureliaGraphTick()},150),setTimeout(function(){if(se)return;qe();window.__aureliaGraphTick&&window.__aureliaGraphTick()},300),setTimeout(function(){if(se)return;qe();window.__aureliaGraphTick&&window.__aureliaGraphTick()},800),',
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
