/**
 * Client-side quote PDF from the print DOM.
 * Avoids browser print headers/footers that leak the app URL.
 */

function isMostlyBlankRow(data: Uint8ClampedArray, width: number, y: number, threshold = 250) {
  const row = y * width * 4
  let dark = 0
  const step = Math.max(1, Math.floor(width / 80))
  for (let x = 0; x < width; x += step) {
    const i = row + x * 4
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    if (r < threshold || g < threshold || b < threshold) dark += 1
    if (dark > 3) return false
  }
  return true
}

/** Prefer cutting on a blank-ish row near the ideal page end (reduces mid-line chops). */
function findBreakY(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  idealY: number,
  searchPx: number
) {
  const maxY = Math.min(height - 1, idealY)
  const minY = Math.max(0, idealY - searchPx)
  for (let y = maxY; y >= minY; y -= 1) {
    if (isMostlyBlankRow(data, width, y)) return y
  }
  return maxY
}

type KeepZone = { top: number; bottom: number }

/** Measure [data-pdf-keep] blocks in canvas pixel space (after html2canvas scale). */
function measureKeepZones(el: HTMLElement, canvasWidth: number, scale: number): KeepZone[] {
  const shellRect = el.getBoundingClientRect()
  const nodes = el.querySelectorAll<HTMLElement>('[data-pdf-keep]')
  const zones: KeepZone[] = []
  // html2canvas width may differ slightly from layout width
  const layoutToCanvas = canvasWidth / Math.max(1, el.offsetWidth)

  for (const node of Array.from(nodes)) {
    const r = node.getBoundingClientRect()
    const top = Math.max(0, Math.floor((r.top - shellRect.top) * layoutToCanvas))
    const bottom = Math.max(
      top + 1,
      Math.ceil((r.bottom - shellRect.top) * layoutToCanvas)
    )
    // Ignore tiny nodes
    if (bottom - top < 8) continue
    zones.push({ top, bottom })
  }

  zones.sort((a, b) => a.top - b.top)
  void scale
  return zones
}

/**
 * Choose a page break that does not cut through keep-together zones when possible.
 * If a zone starts on this page and overflows, break before the zone.
 * If a zone is taller than one page and already started, fall back to blank-row search.
 */
function chooseBreakY(opts: {
  data: Uint8ClampedArray
  width: number
  height: number
  srcY: number
  idealEnd: number
  pageHeightPx: number
  keepZones: KeepZone[]
}) {
  const { data, width, height, srcY, idealEnd, pageHeightPx, keepZones } = opts
  if (idealEnd >= height) return height

  // Zone that would be split by idealEnd
  const split = keepZones.find((z) => z.top < idealEnd && z.bottom > idealEnd)
  if (split) {
    // Whole block fits on the next page → break before it
    if (split.top > srcY && split.bottom - split.top <= pageHeightPx) {
      // Prefer a blank row just above the block
      const before = findBreakY(
        data,
        width,
        height,
        split.top,
        Math.min(40, Math.floor(pageHeightPx * 0.08))
      )
      if (before > srcY + 20) return before
      return split.top
    }
    // Block already started on this page and is taller than remaining space —
    // try blank search inside remaining region only as last resort
  }

  // Also: if idealEnd is inside padding after a keep zone, snap to zone bottom + gap
  const justAfter = keepZones.find(
    (z) => z.bottom <= idealEnd && idealEnd - z.bottom < 24 && z.bottom > srcY
  )
  if (justAfter) {
    const y = Math.min(height, justAfter.bottom + 2)
    if (y > srcY + 20) return y
  }

  return findBreakY(
    data,
    width,
    height,
    idealEnd,
    Math.floor(pageHeightPx * 0.28)
  )
}

/** A4 CSS px at 96dpi — force capture width so mobile portrait cannot squash layout. */
const A4_CAPTURE_WIDTH_PX = 794

export async function downloadQuotePdfFromElement(el: HTMLElement, filename: string) {
  const html2canvas = (await import('html2canvas')).default
  const { jsPDF } = await import('jspdf')

  const prev = {
    width: el.style.width,
    minWidth: el.style.minWidth,
    maxWidth: el.style.maxWidth,
  }
  el.style.width = `${A4_CAPTURE_WIDTH_PX}px`
  el.style.minWidth = `${A4_CAPTURE_WIDTH_PX}px`
  el.style.maxWidth = `${A4_CAPTURE_WIDTH_PX}px`

  // Allow layout to settle after forcing width (esp. on mobile).
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })

  const scale = 2

  try {
    const canvas = await html2canvas(el, {
      scale,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      logging: false,
      width: A4_CAPTURE_WIDTH_PX,
      windowWidth: A4_CAPTURE_WIDTH_PX,
      windowHeight: Math.max(el.scrollHeight, el.offsetHeight),
    })

    const keepZones = measureKeepZones(el, canvas.width, scale)

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
    const pageW = pdf.internal.pageSize.getWidth()
    const pageH = pdf.internal.pageSize.getHeight()
    const margin = 10
    const usableW = pageW - margin * 2
    const usableH = pageH - margin * 2

    const pxPerMm = canvas.width / usableW
    const pageHeightPx = Math.floor(usableH * pxPerMm)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('無法產生 PDF 畫布')
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)

    let srcY = 0
    let page = 0
    while (srcY < canvas.height - 2) {
      const idealEnd = Math.min(canvas.height, srcY + pageHeightPx)
      const breakY = chooseBreakY({
        data: imgData.data,
        width: canvas.width,
        height: canvas.height,
        srcY,
        idealEnd,
        pageHeightPx,
        keepZones,
      })
      const sliceH = Math.max(1, breakY - srcY)

      const pageCanvas = document.createElement('canvas')
      pageCanvas.width = canvas.width
      pageCanvas.height = sliceH
      const pageCtx = pageCanvas.getContext('2d')
      if (!pageCtx) throw new Error('無法產生 PDF 分頁')
      pageCtx.fillStyle = '#ffffff'
      pageCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height)
      pageCtx.drawImage(canvas, 0, srcY, canvas.width, sliceH, 0, 0, canvas.width, sliceH)

      const sliceMmH = sliceH / pxPerMm
      const png = pageCanvas.toDataURL('image/jpeg', 0.92)
      if (page > 0) pdf.addPage()
      pdf.addImage(png, 'JPEG', margin, margin, usableW, sliceMmH)

      srcY = breakY
      page += 1
      if (page > 40) break
    }

    const safeName = filename.replace(/[^\w.\-一-龥]+/g, '_') || 'quote.pdf'
    pdf.save(safeName.endsWith('.pdf') ? safeName : `${safeName}.pdf`)
  } finally {
    el.style.width = prev.width
    el.style.minWidth = prev.minWidth
    el.style.maxWidth = prev.maxWidth
  }
}
