const MAX_EDGE = 1600
const WEBP_QUALITY = 72

export type ConvertedWebp = {
  buffer: Buffer
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png'
  size: number
  width: number
  height: number
}

function dataUrlFrom(buffer: Buffer, mime: string) {
  return `data:${mime};base64,${buffer.toString('base64')}`
}

export function webpDataUrl(buffer: Buffer) {
  return dataUrlFrom(buffer, 'image/webp')
}

export function imageDataUrl(buffer: Buffer, mime: ConvertedWebp['mimeType']) {
  return dataUrlFrom(buffer, mime)
}

export type BufferToWebpOptions = {
  maxEdge?: number
  quality?: number
}

/**
 * Prefer sharp → WebP. If sharp is missing/broken on the host (common on some
 * Railway/Nix builds), fall back to storing the original JPEG/PNG/WebP bytes.
 */
export async function bufferToWebp(
  input: Buffer,
  opts?: BufferToWebpOptions
): Promise<ConvertedWebp> {
  const edge = opts?.maxEdge && opts.maxEdge > 0 ? opts.maxEdge : MAX_EDGE
  const quality =
    opts?.quality && opts.quality > 0 && opts.quality <= 100 ? opts.quality : WEBP_QUALITY
  try {
    const sharpMod = await import('sharp')
    const sharp = sharpMod.default
    const meta = await sharp(input, { failOn: 'none' }).metadata()
    const width = meta.width || edge
    const height = meta.height || edge
    const needsResize = width > edge || height > edge

    let pipeline = sharp(input, { failOn: 'none' }).rotate()
    if (needsResize) {
      pipeline = pipeline.resize({
        width: edge,
        height: edge,
        fit: 'inside',
        withoutEnlargement: true,
      })
    }

    const buffer = await pipeline.webp({ quality, effort: 4 }).toBuffer()
    const outMeta = await sharp(buffer).metadata()
    return {
      buffer,
      mimeType: 'image/webp',
      size: buffer.length,
      width: outMeta.width || width,
      height: outMeta.height || height,
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    // Fall back: accept already-raster uploads without re-encoding
    const head = input.subarray(0, 12)
    const isJpeg = head[0] === 0xff && head[1] === 0xd8
    const isPng =
      head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47
    const isWebp =
      head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP'

    if (isJpeg || isPng || isWebp) {
      return {
        buffer: input,
        mimeType: isJpeg ? 'image/jpeg' : isPng ? 'image/png' : 'image/webp',
        size: input.length,
        width: 0,
        height: 0,
      }
    }

    throw new Error(`圖片處理失敗（sharp／格式）：${msg}`)
  }
}

export function assertUploadableMime(mime: string) {
  const ok = ['image/webp', 'image/jpeg', 'image/jpg', 'image/png', 'application/pdf'].includes(
    mime.toLowerCase()
  )
  if (!ok) throw new Error('只接受 PDF／PNG／JPG／WebP')
}
