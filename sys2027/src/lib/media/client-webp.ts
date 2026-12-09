'use client'

export type PreparedUpload = {
  sourceName: string
  fileName: string
  mimeType: string
  dataBase64: string
}

const DEFAULT_MAX_EDGE = 1400
const DEFAULT_JPEG_QUALITY = 0.78
const MAX_PAGES = 12
const CONVERT_TIMEOUT_MS = 45000

export type PrepareUploadOptions = {
  /** Longest edge in px when resizing (default 1400). */
  maxEdge?: number
  /** JPEG quality 0–1 when canvas re-encoding (default 0.78). */
  jpegQuality?: number
  /** Skip canvas compress under this byte size (default 1.5MB). */
  skipCompressUnderBytes?: number
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error(`${label}逾時（${Math.round(ms / 1000)}s）`)), ms)
    promise.then(
      (v) => {
        window.clearTimeout(t)
        resolve(v)
      },
      (err) => {
        window.clearTimeout(t)
        reject(err)
      }
    )
  })
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      if (!result.startsWith('data:')) reject(new Error('讀取檔案失敗'))
      else resolve(result)
    }
    reader.onerror = () => reject(new Error('讀取檔案失敗'))
    reader.readAsDataURL(blob)
  })
}

function dataUrlToPrepared(
  dataUrl: string,
  sourceName: string,
  fileName: string,
  fallbackMime: string
): PreparedUpload {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/)
  if (!m) throw new Error('檔案編碼失敗')
  return {
    sourceName,
    fileName,
    mimeType: m[1] || fallbackMime,
    dataBase64: m[2],
  }
}

function fitSize(width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob || blob.size === 0) reject(new Error('Canvas 無法輸出 JPEG'))
        else resolve(blob)
      },
      'image/jpeg',
      quality
    )
  })
}

async function imageToPrepared(
  file: File,
  opts?: PrepareUploadOptions
): Promise<PreparedUpload> {
  const maxEdge = opts?.maxEdge ?? DEFAULT_MAX_EDGE
  const jpegQuality = opts?.jpegQuality ?? DEFAULT_JPEG_QUALITY
  const skipUnder = opts?.skipCompressUnderBytes ?? 1.5 * 1024 * 1024
  const base = file.name.replace(/\.[^.]+$/, '') || 'drawing'
  // Small enough: skip canvas, just encode — avoids createImageBitmap hangs on some phones
  if (file.size > 0 && file.size <= skipUnder) {
    const dataUrl = await readAsDataUrl(file)
    return dataUrlToPrepared(dataUrl, file.name, file.name, file.type || 'image/jpeg')
  }

  try {
    const bitmap = await createImageBitmap(file)
    const size = fitSize(bitmap.width, bitmap.height, maxEdge)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 不可用')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, size.width, size.height)
    ctx.drawImage(bitmap, 0, 0, size.width, size.height)
    bitmap.close()
    const blob = await canvasToJpegBlob(canvas, jpegQuality)
    const dataUrl = await readAsDataUrl(blob)
    return dataUrlToPrepared(dataUrl, file.name, `${base}.jpg`, 'image/jpeg')
  } catch (err) {
    if (file.size > 6 * 1024 * 1024) {
      const msg = err instanceof Error ? err.message : String(err)
      throw new Error(`圖片轉檔失敗且原檔過大：${msg}`)
    }
    const dataUrl = await readAsDataUrl(file)
    return dataUrlToPrepared(dataUrl, file.name, file.name, file.type || 'image/jpeg')
  }
}

function pdfWorkerSrc(version: string) {
  // CDN instead of vendoring the worker file (secret-scan false positives in minified bundle).
  return `https://cdn.jsdelivr.net/npm/pdfjs-dist@${version}/build/pdf.worker.min.mjs`
}

async function pdfToPrepared(
  file: File,
  onProgress?: (msg: string) => void,
  opts?: PrepareUploadOptions
): Promise<PreparedUpload[]> {
  const maxEdge = opts?.maxEdge ?? DEFAULT_MAX_EDGE
  const jpegQuality = opts?.jpegQuality ?? DEFAULT_JPEG_QUALITY
  onProgress?.('載入 PDF 引擎…')
  const pdfjs = await import('pdfjs-dist/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerSrc(pdfjs.version)

  onProgress?.('解析 PDF…')
  const data = new Uint8Array(await file.arrayBuffer())
  const doc = await pdfjs.getDocument({
    data,
    useSystemFonts: true,
  }).promise

  const pageCount = Math.min(doc.numPages, MAX_PAGES)
  const base = file.name.replace(/\.[^.]+$/, '') || 'drawing'
  const out: PreparedUpload[] = []

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    onProgress?.(`轉檔 PDF 第 ${pageNum}/${pageCount} 頁…`)
    const page = await doc.getPage(pageNum)
    const viewport1 = page.getViewport({ scale: 1 })
    const scale = Math.min(1.6, maxEdge / Math.max(viewport1.width, viewport1.height))
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 不可用')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport, canvas }).promise
    const blob = await canvasToJpegBlob(canvas, jpegQuality)
    const dataUrl = await readAsDataUrl(blob)
    out.push(
      dataUrlToPrepared(
        dataUrl,
        pageCount > 1 ? `${file.name} p.${pageNum}` : file.name,
        pageCount > 1 ? `${base}-p${pageNum}.jpg` : `${base}.jpg`,
        'image/jpeg'
      )
    )
  }

  return out
}

export type PrepareProgress = (message: string) => void

/** Client convert with progress + timeout. Throws labeled convert-stage errors. */
export async function prepareScheduleUploads(
  files: FileList | File[],
  onProgress?: PrepareProgress,
  opts?: PrepareUploadOptions
): Promise<PreparedUpload[]> {
  const list = Array.from(files)
  if (list.length === 0) return []

  const run = async () => {
    const out: PreparedUpload[] = []
    for (let i = 0; i < list.length; i++) {
      const file = list[i]
      const mime = (file.type || '').toLowerCase()
      const name = file.name.toLowerCase()
      const isPdf = mime === 'application/pdf' || name.endsWith('.pdf')
      const isImage = mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(name)

      onProgress?.(`轉檔中（${i + 1}/${list.length}）：${file.name}`)

      if (isPdf) {
        try {
          out.push(
            ...(await pdfToPrepared(
              file,
              (m) => onProgress?.(`${m}（${file.name}）`),
              opts
            ))
          )
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          throw new Error(`【轉檔失敗】PDF：${msg}`)
        }
        continue
      }
      if (isImage) {
        try {
          out.push(await imageToPrepared(file, opts))
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          throw new Error(`【轉檔失敗】圖片：${msg}`)
        }
        continue
      }
      throw new Error(`【轉檔失敗】不支援的檔案：${file.name}（請用 PDF／PNG／JPG）`)
    }

    if (out.length > MAX_PAGES) {
      throw new Error(`【轉檔失敗】一次最多 ${MAX_PAGES} 頁／圖`)
    }
    onProgress?.(`轉檔完成，共 ${out.length} 張，準備上傳…`)
    return out
  }

  return withTimeout(run(), CONVERT_TIMEOUT_MS, '【轉檔失敗】')
}
