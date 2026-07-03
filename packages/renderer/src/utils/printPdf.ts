/**
 * Print a generated PDF (data URI) — single source of truth with the export.
 *
 * The PDF is rasterised to page images (see pdfToImages.ts) and those are
 * printed as a plain white HTML document:
 * - Desktop: the HTML is handed to the main process, which loads it in a
 *   hidden window and prints silently to the configured printer.
 * - Web: the HTML goes into a hidden iframe and the browser print dialog
 *   opens on it.
 * Printing the Chromium PDF viewer directly is not reliable — it prints the
 * viewer's gray chrome instead of the document.
 */
import { pdfDataUriToImages, buildPrintHtml } from './pdfToImages'

export async function printPdfDataUri(
  dataUri: string,
  printerName?: string,
): Promise<{ success: boolean; error?: string }> {
  let html: string
  try {
    html = buildPrintHtml(await pdfDataUriToImages(dataUri))
  } catch (err) {
    return { success: false, error: `Failed to render PDF for printing: ${err instanceof Error ? err.message : String(err)}` }
  }

  if (window.api?.printPdfPages) {
    return window.api.printPdfPages(html, printerName)
  }

  return new Promise((resolve) => {
    const iframe = document.createElement('iframe')
    iframe.style.position = 'fixed'
    iframe.style.right = '0'
    iframe.style.bottom = '0'
    iframe.style.width = '1px'
    iframe.style.height = '1px'
    iframe.style.border = '0'
    iframe.style.visibility = 'hidden'
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus()
        iframe.contentWindow?.print()
        // Keep the iframe alive while the print dialog is open
        window.setTimeout(() => iframe.remove(), 60_000)
        resolve({ success: true })
      } catch (err) {
        iframe.remove()
        resolve({ success: false, error: err instanceof Error ? err.message : String(err) })
      }
    }
    iframe.srcdoc = html
    document.body.appendChild(iframe)
  })
}
