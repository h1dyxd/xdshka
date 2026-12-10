# Прогресс

Обновляется в конце каждой сессии. Новое — сверху.

## 2026-12-10 — фиксы лагов 0–3, полировка дизайна, проводник
- Фиксы 0–3 сделаны и проверены в браузере (`?soft=1` / `?soft=0`): класс `html.ash-soft` по детекту `failIfMajorPerformanceCaveat` (патч темы в `scripts/apply-perf-patches.mjs`); граф будится только от мыши над ним или во время drag; градиенты фона перенесены в `body::before` вместо `background-attachment: fixed`; в `ash-soft` скрыты зерно, фоновый слой и граф (Pixi/d3 не грузятся).
- Варианты A «Liquid Glass» и B «Arcane Ember» пользователь отклонил — оставлен оригинальный дизайн, улучшаем точечно.
- Полировка (`custom.scss`): плавный спад градиентов (`ash-fade`), дизеринг `$ash-dither` с opacity 0.012; картинки появляются без `blur`; параллакс hero починен (`fill-mode: backwards`); токены `--ash-dur*`; `:active` scale у кнопок тулбара и плеера; мягче reveal-волна; в `ash-soft` снято предскрытие и тяжёлые анимации.
- Проводник: при наведении строки больше не переносятся (сумма `padding` слева+справа постоянна); бургер на мобиле не обрезается (контейнер 34px → 40px, `custom.scss` ~2998).
- Из аудита не сделано: rAF-стек в простое (п.12), `box-shadow` в transition у части карточек.
- Ничего не закоммичено.

## 2026-12-10 — аудит лагов без GPU и превью дизайна
- Аудит (`engineer`, только чтение): 13 пунктов и 4 бага, ссылки `файл:строка` выборочно проверены. Главное: граф (Pixi) будится от любого движения мыши по странице (`ashes-theme/dist/components/index.js:969-973`), `background-attachment: fixed` на body (`custom.scss:65`), полноэкранное зерно с `feTurbulence` (`custom.scss:83-91`), `filter: blur` в анимации картинок (`custom.scss:414`). Основа почти всех фиксов — класс `html.ash-soft` по детекту `failIfMajorPerformanceCaveat`. Ничего не исправлено.
- Превью дизайна: A «Liquid Glass» и B «Arcane Ember» — `public/_preview/{a,b}.css`, копии страницы Каэля `_variant-a/b.html`, скрины там же. `public/` пересоздаётся сборкой — превью пропадут после `npm run build`.
- Добавлен `.claude/launch.json` (сервер `public` → `npm run serve:public` на 8080) для превью в браузере.
- Дальше: пользователь выбирает, какие фиксы делать и какой вариант дизайна брать.

## 2026-12-10 — настройка оркестратора
- Сделано: CLAUDE.md, docs/progress.md, docs/decisions.md, docs/known-issues.md, агенты scout/builder/engineer/reviewer в `.claude/agents/`, скилл `reflect`.
- Состояние репо: ветка `v5`, последний коммит `99114f2`. Много незакоммиченного: демо-кампания перенесена в `content/Слоп-пример/`, начата `content/Хроники Аурелии/`, тема обновлена до 1.7.21 (tgz в корне), добавлены `plugins/eldoria-footer/`, `scripts/`, `quartz/static/leaflet` и `music`, большие правки `custom.scss`.
- Базовые проверки: `npx tsc --noEmit` — ок; `npm test` — 163/163; `npx prettier . --check` — 25 файлов с замечаниями.
- Дальше: задаёт пользователь.
