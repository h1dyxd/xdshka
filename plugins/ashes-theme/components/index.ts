// Компонент Effects — рендерит служебный слой (канвас искр, прогресс-бар,
// кнопка «наверх») и подключает весь JS темы.
// Рендер через preact h() — строки Quartz экранирует.
import { h } from "preact"
import type { QuartzComponent, QuartzComponentConstructor } from "../../../quartz/components/types"
import effectsScript from "./effects.inline.ts"

const Effects: QuartzComponentConstructor = () => {
  const Effects: QuartzComponent = () => {
    return h("div", { class: "ash-fx" }, [
      h("canvas", { id: "ash-ember-canvas", "aria-hidden": "true" }),
      h(
        "div",
        { class: "ash-scroll-progress", "aria-hidden": "true" },
        h("div", { class: "ash-scroll-progress-bar" }),
      ),
      h(
        "button",
        { class: "ash-top", "aria-label": "Наверх", title: "Наверх" },
        h(
          "svg",
          {
            viewBox: "0 0 24 24",
            width: "18",
            height: "18",
            fill: "none",
            stroke: "currentColor",
            "stroke-width": "2",
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
          },
          h("path", { d: "M12 19V5M5 12l7-7 7 7" }),
        ),
      ),
    ])
  }
  Effects.displayName = "Effects"
  Effects.beforeDOMLoaded = effectsScript
  return Effects
}

export { Effects }
