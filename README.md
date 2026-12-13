# Аурелия

Вики авторского фэнтези-мира «Аурелия» для D&D-кампании.

**Сайт:** https://h1dyxd.github.io/xdshka/

Заметки пишутся в Obsidian (папка `content/`). При каждом push в ветку `aurelia` сайт собирается и публикуется на GitHub Pages.

## Основа

Сделано на [Quartz v5](https://github.com/jackyzha0/quartz) — генераторе сайтов из заметок Obsidian (автор — Jacky Zhao, лицензия MIT, см. `LICENSE.txt`). Оформление — собственная тема «Аурелия».

## Запустить локально

```bash
npm ci
npm run install-plugins
npx quartz build --serve
```
