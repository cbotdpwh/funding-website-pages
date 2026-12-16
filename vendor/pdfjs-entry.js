// Ours, not part of PDF.js (D-132). app.js stays a plain script that every browser can read, so it
// loads PDF.js through this small module, which leaves the library on window for the file preview.
import * as lib from './pdfjs-6.5.438/pdf.min.js';
window.FW_PDFJS = { lib: lib, base: new URL('./pdfjs-6.5.438/', import.meta.url).href };
