// ═══════════════════════════════════════════════════════════════════
//  ФУТЕР КАМПАНИИ «Пепел Эльдории»
//
//  Раньше здесь было зашитое в плагине @quartz-community/footer
//  «Создано с помощью Quartz v5.0.0 © 2026» — без возможности правки.
//  Теперь это ЛОКАЛЬНЫЙ компонент: текст правится ОДНОЙ строкой ниже
//  (FOOTER_TEXT), год подставляется автоматически. Ссылки футера
//  настраиваются как раньше — в quartz.config.yaml (options.links).
//
//  Стили (центровка, градиент, разделитель ❖, золотые ссылки) берутся
//  из quartz/styles/custom.scss — здесь ничего менять не нужно.
// ═══════════════════════════════════════════════════════════════════
import { h } from "preact"

/** ═══ ТЕКСТ ФУТЕРА — ПРАВИТСЯ ЗДЕСЬ ═══
    Год («© 2026») подставляется сам, его писать не нужно. */
const FOOTER_TEXT = "Навайбкодил Хуйди feat. arena ai"

/** При желании — вторая строка-подпись под основной (пусто = нет). */
const FOOTER_SUBTEXT = ""

// Лёгкая локальная типизация — плагин не зависит от исходников Quartz.
type QuartzComponent = ((props: Record<string, any>) => unknown) & {
  displayName?: string
}
type QuartzComponentConstructor = (opts?: unknown) => QuartzComponent

const Footer: QuartzComponentConstructor = (opts?: any) => {
  const Footer: QuartzComponent = () => {
    const links: Record<string, string> = (opts && opts.links) || {}
    const year = new Date().getFullYear()
    const line = FOOTER_TEXT + " \u00A9 " + year
    return h("footer", {}, [
      h("p", {}, line),
      FOOTER_SUBTEXT ? h("p", { class: "eldoria-footer-sub" }, FOOTER_SUBTEXT) : null,
      h(
        "ul",
        {},
        Object.entries(links).map(([text, href]) =>
          h("li", {}, h("a", { href }, text)),
        ),
      ),
    ])
  }
  Footer.displayName = "Footer"
  return Footer
}

export { Footer }
