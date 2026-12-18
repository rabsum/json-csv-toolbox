# json-csv-toolbox

Useful browser utility: format, validate, convert and diff JSON/CSV entirely client-side.

## Features

- **JSON formatter & validator** — pretty-print (2/4 spaces or tabs), minify, sort keys, and pinpoint syntax errors with line/column highlights.
- **JSON → CSV** — flatten nested objects with dot notation and export clean RFC 4180 CSV.
- **CSV → JSON** — parse CSV/TSV with optional type inference and dot-key unflattening.
- **Table preview** — inspect CSV data as a sortable, searchable table directly in the browser.
- **Side-by-side diff** — compare two JSON or CSV drafts line by line.
- **Offline & zero dependencies** — plain HTML, CSS, and JavaScript with drag-and-drop file open, copy/download actions, dark/light themes, and keyboard shortcuts.

## Live demo

Served from GitHub Pages: https://rabsum.github.io/json-csv-toolbox/

## Development

```bash
test -f index.html && grep -qi '<title>' index.html && for f in *.js; do node --check "$f" || exit 1; done
```

Serve locally with any static server:

```bash
python3 -m http.server 8000
```

## License

MIT
