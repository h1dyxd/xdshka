// Главный скрипт темы «Пепел Эльдории».
// Выполняется до загрузки DOM (beforeDOMLoaded), поэтому вся инициализация
// защищена проверкой readyState и событием "nav" (SPA-роутер Quartz).
export default `
var ASH = {}
try { if (!localStorage.getItem("theme")) { localStorage.setItem("theme", "dark"); document.documentElement.setAttribute("saved-theme", "dark") } } catch (e) {}
ASH.reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
ASH.fine = !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches)

/* ── Переходы между страницами (View Transitions API) ─────────────── */
function ashPatchTransitions() {
  if (ASH.reduced) return
  if (!document.startViewTransition || !window.spaNavigate || window.spaNavigate.__ash) return
  var orig = window.spaNavigate
  var wrapped = function (url, isBack) {
    return document.startViewTransition(function () { return orig(url, isBack) })
  }
  wrapped.__ash = true
  window.spaNavigate = wrapped
}

/* ── Раскрытие контента при прокрутке ─────────────────────────────── */
var ashRevealObs = null
function ashInitReveals() {
  if (ASH.reduced || !("IntersectionObserver" in window)) return
  if (!ashRevealObs) {
    ashRevealObs = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        var en = entries[i]
        if (!en.isIntersecting) continue
        var el = en.target
        var sibs = el.parentElement ? el.parentElement.querySelectorAll("[data-ash-reveal]:not(.ash-revealed)") : []
        var idx = 0
        for (var j = 0; j < sibs.length; j++) { if (sibs[j] === el) { idx = j; break } }
        el.style.transitionDelay = Math.min(idx, 6) * 60 + "ms"
        el.classList.add("ash-revealed")
        ashRevealObs.unobserve(el)
      }
    }, { threshold: 0.08, rootMargin: "0px 0px -6% 0px" })
  }
  var sel = [".markdown-rendered > *", "li.section-li", ".recent-notes li", ".backlinks li", ".note-properties"].join(",")
  var els = document.querySelectorAll(sel)
  for (var k = 0; k < els.length; k++) {
    var el = els[k]
    if (el.dataset.ashReveal) continue
    if (!el.getClientRects().length) continue
    el.dataset.ashReveal = "1"
    ashRevealObs.observe(el)
  }
}

/* ── Канвас «искры у очага» ───────────────────────────────────────── */
function ashInitEmbers() {
  var canvas = document.getElementById("ash-ember-canvas")
  if (!canvas || canvas.__ashInit) return
  canvas.__ashInit = true
  var ctx = canvas.getContext("2d")
  var DPR = Math.min(2, window.devicePixelRatio || 1)
  var W = 0, H = 0
  var particles = []
  var dark = document.documentElement.getAttribute("saved-theme") !== "light"
  var raf = 0

  function palette() {
    return dark
      ? ["216,168,62", "240,201,106", "138,111,209", "186,143,64"]
      : ["140,106,48", "168,130,64", "196,160,96"]
  }
  function spawn(y) {
    var cols = palette()
    var ember = Math.random() < 0.4
    return {
      x: Math.random() * W,
      y: typeof y === "number" ? y : Math.random() * H,
      r: (ember ? 0.7 : 0.5) + Math.random() * (ember ? 1.7 : 1.1),
      vy: (ember ? 0.1 + Math.random() * 0.28 : 0.015 + Math.random() * 0.045) * DPR,
      sway: 0.35 + Math.random() * 1.05,
      swaySpeed: 0.004 + Math.random() * 0.012,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.1 + Math.random() * 0.32,
      color: cols[(Math.random() * cols.length) | 0],
      ember: ember,
      twinkle: 0.6 + Math.random() * 1.4
    }
  }
  function resize() {
    W = canvas.width = Math.floor(window.innerWidth * DPR)
    H = canvas.height = Math.floor(window.innerHeight * DPR)
    var n = Math.max(22, Math.min(70, Math.round((window.innerWidth * window.innerHeight) / 32000)))
    particles = []
    for (var i = 0; i < n; i++) particles.push(spawn())
  }
  function drawStatic() {
    ctx.clearRect(0, 0, W, H)
    for (var i = 0; i < Math.min(24, particles.length); i++) {
      var p = particles[i]
      ctx.beginPath()
      ctx.fillStyle = "rgba(" + p.color + "," + p.alpha.toFixed(3) + ")"
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  function tick(t) {
    ctx.clearRect(0, 0, W, H)
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i]
      p.y -= p.vy
      p.x += Math.sin(t * p.swaySpeed + p.phase) * p.sway
      if (p.y < -24 || p.x < -24 || p.x > W + 24) {
        particles[i] = p.ember ? spawn(H + 10 + Math.random() * 60) : spawn(-10)
      }
      var a = p.alpha * (p.ember ? 1 : 0.5 + 0.5 * Math.sin(t * 0.001 * p.twinkle + p.phase))
      ctx.beginPath()
      ctx.fillStyle = "rgba(" + p.color + "," + a.toFixed(3) + ")"
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
      ctx.fill()
      if (p.ember) {
        ctx.beginPath()
        ctx.fillStyle = "rgba(" + p.color + "," + (a * 0.25).toFixed(3) + ")"
        ctx.arc(p.x, p.y, p.r * 2.7, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    raf = requestAnimationFrame(tick)
  }
  function start() {
    if (raf) cancelAnimationFrame(raf)
    if (ASH.reduced) { drawStatic(); return }
    raf = requestAnimationFrame(tick)
  }
  resize(); start()
  window.addEventListener("resize", function () { resize(); if (ASH.reduced) drawStatic() })
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { if (raf) cancelAnimationFrame(raf) } else { start() }
  })
  if (window.MutationObserver) {
    new MutationObserver(function () {
      var d = document.documentElement.getAttribute("saved-theme") !== "light"
      if (d !== dark) { dark = d; resize(); start() }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["saved-theme"] })
  }
}

/* ── 3D-наклон карточек ───────────────────────────────────────────── */
var ASH_TILT_SEL = "li.section-li, .recent-notes li.recent-li, .backlinks li"
function ashInitTilt() {
  if (!ASH.fine || ASH.reduced) return
  var els = document.querySelectorAll(ASH_TILT_SEL)
  for (var i = 0; i < els.length; i++) els[i].classList.add("ash-tilt")
}
document.addEventListener("pointermove", function (e) {
  var card = e.target && e.target.closest ? e.target.closest(".ash-tilt") : null
  if (card) {
    var r = card.getBoundingClientRect()
    var px = (e.clientX - r.left) / r.width
    var py = (e.clientY - r.top) / r.height
    var rx = (0.5 - py) * 5
    var ry = (px - 0.5) * 5
    card.style.transform = "perspective(900px) rotateX(" + rx.toFixed(2) + "deg) rotateY(" + ry.toFixed(2) + "deg) translateY(-2px)"
    card.style.setProperty("--gx", (px * 100).toFixed(1) + "%")
    card.style.setProperty("--gy", (py * 100).toFixed(1) + "%")
    card.style.setProperty("--glare", "1")
  }
  var b = e.target && e.target.closest ? e.target.closest(".darkmode, .readermode, .search-button, .mobile-explorer, .title-button") : null
  if (b && ASH.fine && !ASH.reduced) {
    var br = b.getBoundingClientRect()
    var dx = Math.max(-4, Math.min(4, (e.clientX - (br.left + br.width / 2)) * 0.16))
    var dy = Math.max(-4, Math.min(4, (e.clientY - (br.top + br.height / 2)) * 0.2))
    b.classList.add("ash-mag")
    b.style.setProperty("--mx", dx.toFixed(1) + "px")
    b.style.setProperty("--my", dy.toFixed(1) + "px")
  }
})
document.addEventListener("pointerout", function (e) {
  var card = e.target && e.target.closest ? e.target.closest(".ash-tilt") : null
  if (card && !card.contains(e.relatedTarget)) {
    card.style.transform = ""
    card.style.setProperty("--glare", "0")
  }
  var b = e.target && e.target.closest ? e.target.closest(".darkmode, .readermode, .search-button, .mobile-explorer, .title-button") : null
  if (b && !b.contains(e.relatedTarget)) {
    b.classList.remove("ash-mag")
    b.style.setProperty("--mx", "0px")
    b.style.setProperty("--my", "0px")
  }
})

/* ── Скролл-эффекты: шапка, прогресс, кнопка «наверх», параллакс ─── */
var ashTicking = false
function ashOnScroll() {
  var y = window.scrollY || document.documentElement.scrollTop
  document.documentElement.classList.toggle("ash-scrolled", y > 24)
  var max = document.documentElement.scrollHeight - window.innerHeight
  var pct = max > 0 ? Math.min(1, y / max) : 0
  var bar = document.querySelector(".ash-scroll-progress-bar")
  if (bar) bar.style.width = (pct * 100).toFixed(2) + "%"
  var top = document.querySelector(".ash-top")
  if (top) top.classList.toggle("ash-show", y > 600)
  var hero = document.querySelector("img.ash-parallax")
  if (hero) {
    if (y < window.innerHeight && ASH.fine && !ASH.reduced) {
      hero.style.transform = "translateY(" + (y * 0.14).toFixed(1) + "px) scale(1.05)"
    } else {
      hero.style.transform = ""
    }
  }
}
window.addEventListener("scroll", function () {
  if (ashTicking) return
  ashTicking = true
  requestAnimationFrame(function () { ashOnScroll(); ashTicking = false })
}, { passive: true })

function ashInitScrollFx() {
  var heroes = document.querySelectorAll('img[src*="hero-banner"], img[src*="Hero"]')
  for (var i = 0; i < heroes.length; i++) heroes[i].classList.add("ash-parallax")
  ashOnScroll()
}

/* ── Кнопка «наверх» + секретные блоки ГМ ─────────────────────────── */
document.addEventListener("click", function (e) {
  var t = e.target && e.target.closest ? e.target.closest(".ash-top") : null
  if (t) window.scrollTo({ top: 0, behavior: ASH.reduced ? "auto" : "smooth" })
  var sec = e.target && e.target.closest ? e.target.closest('.callout[data-callout="secret"]') : null
  var secTitle = sec && e.target.closest ? e.target.closest(".callout-title") : null
  if (sec && secTitle) sec.classList.toggle("ash-unveiled")
})

/* ── Загрузка ─────────────────────────────────────────────────────── */
function ashBoot() {
  try { ashPatchTransitions() } catch (e) {}
  try { ashInitReveals() } catch (e) {}
  try { ashInitTilt() } catch (e) {}
  try { ashInitScrollFx() } catch (e) {}
  try { ashInitEmbers() } catch (e) {}
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", ashBoot)
} else {
  ashBoot()
}
document.addEventListener("nav", ashBoot)
`
