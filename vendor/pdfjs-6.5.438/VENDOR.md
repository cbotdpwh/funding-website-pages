# PDF.js 6.5.438 (Mozilla), Apache-2.0

Used by the file preview (rotate and zoom, D-133). Loaded only when a PDF preview opens.

- Source: npm package `pdfjs-dist@6.5.438` from registry.npmjs.org,
  sha1 e7f8986ec4ea04057b5d9d2f0e5b63ea94d2303f (matches the registry's `dist.shasum`).
- Kept, unchanged except for the file ending:
  - `legacy/build/pdf.min.mjs` -> `pdf.min.js`
  - `legacy/build/pdf.worker.min.mjs` -> `pdf.worker.min.js`
  (`.js` so every web host serves them as JavaScript; the legacy build adds the
  small helpers older phones and browsers lack.)
  - `wasm/` image decoders for scanned PDFs (JBIG2, JPEG 2000) and colour profiles, with their licences.
    Not kept: `quickjs-eval.*` (runs scripts inside PDFs; we never run them).
  - `standard_fonts/` (Foxit and Liberation fonts, licences inside) and `iccs/`.
  - `LICENSE` (Apache-2.0).
- Not kept: source maps, `cmaps/` (Chinese, Japanese, Korean fonts), the viewer app, the sandbox.
- To update: read the release notes, download the new package, check its shasum against the
  registry, copy the same files into a new `pdfjs-<version>/` folder and change `PDFJS_DIR` in `web/app.js`.
