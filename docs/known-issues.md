# Известные проблемы и грабли

- **`npm run check` падает с самого начала.** `tsc` проходит, но `prettier . --check` находит 25 файлов: контент, `custom.scss`, `quartz.config.yaml`, `plugins/eldoria-footer`, `scripts/apply-perf-patches.mjs`, `quartz/static/leaflet`. В брифах проверять формат только изменённых файлов: `npx prettier --check <файлы>`. Не запускать `npm run format` на весь репо без отдельного решения — перепишет контент и вендорный leaflet.
- **Исходников темы нет в репо.** `@eldoria/ashes-theme` ставится из `eldoria-ashes-theme-1.7.21.tgz`, папка `plugins/ashes-theme/` удалена. Комментарии в `quartz.config.yaml` (строки 4 и 266) всё ещё ссылаются на неё и на tgz 1.0.0.
- **node_modules патчится скриптом.** `scripts/apply-perf-patches.mjs` правит `@eldoria/ashes-theme` и `@quartz-community/graph` после `npm install` и перед `npm run build`. Ручные правки в этих пакетах потеряются. Если патч не лёг, скрипт пишет предупреждение, а не падает — смотреть его вывод.
- **`--serve` не равен проду.** Dev-режим собирает иначе. Результат проверять так: `npm run build`, затем `npm run serve:public`.
- **Windows и кириллица в путях.** `git status` показывает имена восьмеричными кодами; читаемо — `git -c core.quotepath=false status`. Пути с пробелами и кириллицей брать в кавычки.
- **Watch-режим зацикливался** на удалении ассетов (ENOENT/EPERM/EBUSY на Windows). Исправлено в `99114f2`, файл `quartz/plugins/emitters/assets.ts`. Если цикл вернётся — смотреть туда.
- **CI нет.** Воркфлоу в `.github/workflows/` — upstream, запускаются только в `jackyzha0/quartz`. Все проверки — локально.
- **Контент предскрыт до JS-«проявления».** `html.ash-js article .markdown-rendered > *` стартует с `opacity:0` (`custom.scss:2723-2745`), снимается только в `@media (prefers-reduced-motion)` (`custom.scss:2793`). Любой режим «без эффектов» должен снимать предскрытие тоже, иначе страница пустая.
- **Дизеринг фона:** opacity шума в `$ash-dither` выше ~0.015 заметно осветляет тёмный фон (при 0.04 пустой фон стал 20/255 вместо 16).
- **Специфичность `ash-soft`:** правила вида `html.ash-soft .graph` проигрывают `.sidebar.right > .graph`. Писать с тем же контекстом: `html.ash-soft .sidebar.right > .graph`. Проверять computed style в браузере с `?soft=1`.
- **Мобильный проводник:** плагин задаёт контейнеру `flex: 0 0 34px` и `overflow: hidden`. Меняешь размер кнопки-бургера — меняй и контейнер (`custom.scss` ~2998).
- **Скрины в браузерной панели:** если панель скрыта, анимации темы замирают на полпути — сначала показать панель. У копий страниц (`_variant-*.html`) граф показывает одну точку: такого slug нет в индексе.
- **Из сборки исключены** `private/`, `templates/`, `.obsidian` (`ignorePatterns` в `quartz.config.yaml`).
