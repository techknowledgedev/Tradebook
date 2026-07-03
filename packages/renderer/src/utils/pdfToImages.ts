/**
 * Render a generated PDF (data URI) into per-page PNG images with pdf.js.
 *
 * Why images instead of the built-in PDF viewer:
 * - Chromium's <iframe> PDF viewer rejects jsPDF's `;filename=` data URIs and
 *   draws its own dark chrome (the "gray area" bug).
 * - Electron's webContents.print() on a PDF-viewer page prints the viewer UI,
 *   not the document.
 * Rasterised pages preview and print identically everywhere.
 *
 * pdfjs-dist v6 uses the CSS Typed OM API (CSSColorValue.toHex()) which is
 * not available in Electron 33's renderer — it throws "a.toHex is not a
 * function". Using v4.x avoids that dependency entirely.
 */
// pdf.js touches browser-only globals (DOMMatrix) at import time, so it is
// loaded lazily — pages importing this module stay testable under jsdom and
// the library stays out of the initial bundle.
async function loadPdfjs(): Promise<typeof import('pdfjs-dist')> {
  const pdfjs = await import('pdfjs-dist')
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    // Vite turns the worker file into a served asset URL.
    // pdfjs-dist v4 ships pdf.worker.mjs (no .min variant in the build dir).
    // @ts-expect-error — Vite '?url' import has no type declaration
    const workerUrl = (await import('pdfjs-dist/build/pdf.worker.mjs?url')).default as string
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  }
  return pdfjs
}

export interface PdfPageImages {
  /** PNG data URLs, one per page */
  images:    string[]
  /** Page size in millimetres (from the PDF's MediaBox) — drives @page CSS */
  widthMm:   number
  heightMm:  number
}

const PT_TO_MM = 25.4 / 72

/** Rasterise every page of the PDF at ~200 DPI. */
export async function pdfDataUriToImages(dataUri: string): Promise<PdfPageImages> {
  const base64 = dataUri.substring(dataUri.indexOf(',') + 1)
  const bytes  = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))

  const pdfjs = await loadPdfjs()
  const doc = await pdfjs.getDocument({ data: bytes }).promise
  const images: string[] = []
  let widthMm = 210
  let heightMm = 297

  for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
    const page = await doc.getPage(pageNo)
    const base = page.getViewport({ scale: 1 })          // PDF points (72 dpi)
    if (pageNo === 1) {
      widthMm  = base.width * PT_TO_MM
      heightMm = base.height * PT_TO_MM
    }
    const viewport = page.getViewport({ scale: 200 / 72 })  // ~200 DPI raster
    const canvas   = document.createElement('canvas')
    canvas.width   = Math.ceil(viewport.width)
    canvas.height  = Math.ceil(viewport.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable')
    // Paint white first — PDF page background is transparent when rasterised
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    // v4 render: canvas is inferred from canvasContext, no explicit canvas param
    await page.render({ canvasContext: ctx, viewport }).promise
    images.push(canvas.toDataURL('image/png'))
    page.cleanup()
  }
  await doc.cleanup()

  return { images, widthMm, heightMm }
}

/** Minimal print document: one full-bleed image per page, white background. */
export function buildPrintHtml(pages: PdfPageImages): string {
  const { images, widthMm, heightMm } = pages
  const imgs = images
    .map((src) => `<img src="${src}" style="display:block;width:${widthMm}mm;height:${heightMm}mm;page-break-after:always;" />`)
    .join('\n')
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  img:last-child { page-break-after: auto; }
</style>
</head>
<body>${imgs}</body>
</html>`
}
