# json-csv-toolbox

Useful browser utility: format, validate, convert and diff JSON/CSV entirely client-side.

## Live demo

After publishing, the site is served from GitHub Pages (GitHub Actions source).

## Development

```bash
test -f index.html && grep -qi '<title>' index.html && for f in *.js; do node --check "$f" || exit 1; done
```

## License

MIT
